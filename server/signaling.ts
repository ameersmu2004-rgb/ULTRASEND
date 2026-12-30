import crypto from 'node:crypto';
import type { IncomingMessage, Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';

export interface PeerInfo {
  id: string;
  name: string;
  deviceType: 'mobile' | 'desktop' | 'tablet';
  platform: string;
  role: 'host' | 'guest';
}

interface RoomPeer extends PeerInfo {
  token: string;
  ws: WebSocket;
  connected: boolean;
  disconnectedAt?: number;
}

interface RoomRecord {
  id: string;
  code: string;
  createdAt: number;
  expiresAt: number;
  lastActivityAt: number;
  peers: Map<string, RoomPeer>;
}

export interface SignalingOptions {
  roomTtlMs?: number;
  cleanupIntervalMs?: number;
  reconnectGraceMs?: number;
  maxMessageBytes?: number;
  maxFailedJoinsPerWindow?: number;
  failedJoinWindowMs?: number;
}

export interface SignalingMetrics {
  activeRooms: number;
  connectedPeers: number;
}

export interface SignalingController {
  wss: WebSocketServer;
  getMetrics: () => SignalingMetrics;
  close: () => void;
  cleanupExpiredRooms: (now?: number) => number;
}

const VALID_DEVICE_TYPES = new Set(['mobile', 'desktop', 'tablet']);
const PAIRING_CODE_REGEX = /^\d{6}$/;

export function sanitizeDisplayName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Unknown Device';
  const cleaned = raw.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 48);
  return cleaned || 'Unknown Device';
}

export function sanitizePlatform(raw: unknown): string {
  if (typeof raw !== 'string') return 'Browser';
  const cleaned = raw.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 32);
  return cleaned || 'Browser';
}

export function sanitizeDeviceType(raw: unknown): 'mobile' | 'desktop' | 'tablet' {
  if (typeof raw === 'string' && VALID_DEVICE_TYPES.has(raw)) {
    return raw as 'mobile' | 'desktop' | 'tablet';
  }
  return 'desktop';
}

export function generatePairingCode(existingCodes: Set<string>): string {
  for (let i = 0; i < 100; i++) {
    const code = String(crypto.randomInt(100000, 1000000));
    if (!existingCodes.has(code)) return code;
  }
  throw new Error('Unable to allocate unique pairing code');
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function toPublicPeer(peer: RoomPeer): PeerInfo {
  return {
    id: peer.id,
    name: peer.name,
    deviceType: peer.deviceType,
    platform: peer.platform,
    role: peer.role,
  };
}

function getClientKey(req: IncomingMessage): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress ?? 'unknown';
}

export function isOriginAllowed(origin: string | undefined, host: string | undefined): boolean {
  if (!origin) return true; // Non-browser clients / local tests
  const envAllowed = process.env.ALLOWED_ORIGINS?.trim();
  if (envAllowed) {
    const allowSet = new Set(
      envAllowed
        .split(',')
        .map((o) => o.trim().replace(/\/+$/, ''))
        .filter(Boolean)
    );
    if (allowSet.has('*')) return true;
    return allowSet.has(origin.replace(/\/+$/, ''));
  }
  if (!host) return true;
  try {
    const parsed = new URL(origin);
    return parsed.host === host || parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

/**
 * Attaches an ephemeral WebSocket signaling server to an existing HTTP server.
 * The server strictly forwards SDP/ICE/room metadata and never handles file data.
 */
export function attachSignalingServer(
  server: HttpServer,
  path = '/ws',
  options: SignalingOptions = {}
): SignalingController {
  const roomTtlMs = options.roomTtlMs ?? Number.parseInt(process.env.ROOM_TTL_MS ?? '900000', 10);
  const cleanupIntervalMs = options.cleanupIntervalMs ?? 60_000;
  const reconnectGraceMs = options.reconnectGraceMs ?? 120_000;
  const maxMessageBytes = options.maxMessageBytes ?? 64 * 1024;
  const maxFailedJoinsPerWindow = options.maxFailedJoinsPerWindow ?? 12;
  const failedJoinWindowMs = options.failedJoinWindowMs ?? 60_000;

  const roomsById = new Map<string, RoomRecord>();
  const roomIdByCode = new Map<string, string>();
  const failedJoins = new Map<string, { count: number; resetAt: number }>();

  const wss = new WebSocketServer({
    server,
    path,
    maxPayload: maxMessageBytes,
    verifyClient: (info, cb) => {
      const origin = info.req.headers.origin;
      const host = (info.req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0].trim() || info.req.headers.host;
      if (!isOriginAllowed(origin, host)) {
        cb(false, 403, 'Origin not allowed');
        return;
      }
      cb(true);
    },
  });

  const cleanupExpiredRooms = (now = Date.now()): number => {
    let removed = 0;
    for (const [roomId, room] of roomsById.entries()) {
      let hasConnectedPeer = false;
      for (const peer of room.peers.values()) {
        if (peer.connected) {
          hasConnectedPeer = true;
        } else if (peer.disconnectedAt && now - peer.disconnectedAt > reconnectGraceMs) {
          room.peers.delete(peer.id);
        }
      }

      if (now >= room.expiresAt || (room.peers.size === 0 && now - room.lastActivityAt > 5_000)) {
        for (const peer of room.peers.values()) {
          sendJson(peer.ws, { type: 'room_expired', roomId: room.id });
          peer.ws.close(1000, 'Room expired');
        }
        roomIdByCode.delete(room.code);
        roomsById.delete(roomId);
        removed++;
      } else if (!hasConnectedPeer && now - room.lastActivityAt > reconnectGraceMs) {
        roomIdByCode.delete(room.code);
        roomsById.delete(roomId);
        removed++;
      }
    }

    for (const [key, entry] of failedJoins.entries()) {
      if (now >= entry.resetAt) failedJoins.delete(key);
    }

    return removed;
  };

  const cleanupTimer = setInterval(() => cleanupExpiredRooms(), cleanupIntervalMs);
  cleanupTimer.unref();

  const recordFailedJoin = (clientKey: string): boolean => {
    const now = Date.now();
    const existing = failedJoins.get(clientKey);
    if (!existing || now >= existing.resetAt) {
      failedJoins.set(clientKey, { count: 1, resetAt: now + failedJoinWindowMs });
      return false;
    }
    existing.count += 1;
    return existing.count > maxFailedJoinsPerWindow;
  };

  const isJoinRateLimited = (clientKey: string): boolean => {
    const existing = failedJoins.get(clientKey);
    if (!existing) return false;
    if (Date.now() >= existing.resetAt) {
      failedJoins.delete(clientKey);
      return false;
    }
    return existing.count >= maxFailedJoinsPerWindow;
  };

  wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    const clientKey = getClientKey(req);
    let currentRoomId: string | null = null;
    let currentPeerId: string | null = null;
    let msgWindowStart = Date.now();
    let msgCount = 0;

    const detachCurrent = (notifyDisconnect: boolean) => {
      if (!currentRoomId || !currentPeerId) return;
      const room = roomsById.get(currentRoomId);
      if (room) {
        const peer = room.peers.get(currentPeerId);
        if (peer && peer.ws === ws) {
          peer.connected = false;
          peer.disconnectedAt = Date.now();
          room.lastActivityAt = Date.now();
          if (notifyDisconnect) {
            for (const other of room.peers.values()) {
              if (other.id !== currentPeerId && other.connected) {
                sendJson(other.ws, {
                  type: 'peer_disconnected',
                  peerId: currentPeerId,
                  graceMs: reconnectGraceMs,
                });
              }
            }
          }
        }
      }
      currentRoomId = null;
      currentPeerId = null;
    };

    const removeCurrent = () => {
      if (!currentRoomId || !currentPeerId) return;
      const room = roomsById.get(currentRoomId);
      if (room) {
        room.peers.delete(currentPeerId);
        room.lastActivityAt = Date.now();
        for (const other of room.peers.values()) {
          if (other.connected) {
            sendJson(other.ws, {
              type: 'peer_left',
              peerId: currentPeerId,
            });
          }
        }
        if (room.peers.size === 0) {
          roomIdByCode.delete(room.code);
          roomsById.delete(room.id);
        }
      }
      currentRoomId = null;
      currentPeerId = null;
    };

    ws.on('message', (data, isBinary) => {
      if (isBinary) {
        // Signaling server strictly rejects binary data so user files never touch backend.
        sendJson(ws, { type: 'error', code: 'binary_forbidden', message: 'File contents must transfer directly via WebRTC DataChannel.' });
        return;
      }

      const now = Date.now();
      if (now - msgWindowStart > 10_000) {
        msgWindowStart = now;
        msgCount = 0;
      }
      msgCount += 1;
      if (msgCount > 120) {
        sendJson(ws, { type: 'error', code: 'rate_limited', message: 'Too many signaling messages. Please slow down.' });
        return;
      }

      let msg: Record<string, unknown>;
      try {
        const parsed: unknown = JSON.parse(data.toString('utf8'));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('Invalid JSON object');
        }
        msg = parsed as Record<string, unknown>;
      } catch {
        sendJson(ws, { type: 'error', code: 'invalid_json', message: 'Malformed signaling message.' });
        return;
      }

      const type = msg.type;
      if (typeof type !== 'string') {
        sendJson(ws, { type: 'error', code: 'missing_type', message: 'Message type is required.' });
        return;
      }

      if (type === 'ping') {
        sendJson(ws, { type: 'pong', ts: now });
        return;
      }

      if (type === 'create_room') {
        removeCurrent();
        const existingCodes = new Set(roomIdByCode.keys());
        const code = generatePairingCode(existingCodes);
        const roomId = crypto.randomBytes(16).toString('base64url');
        const peerId = crypto.randomBytes(12).toString('base64url');
        const token = crypto.randomBytes(24).toString('base64url');

        const peer: RoomPeer = {
          id: peerId,
          token,
          name: sanitizeDisplayName(msg.name),
          deviceType: sanitizeDeviceType(msg.deviceType),
          platform: sanitizePlatform(msg.platform),
          role: 'host',
          ws,
          connected: true,
        };

        const room: RoomRecord = {
          id: roomId,
          code,
          createdAt: now,
          expiresAt: now + roomTtlMs,
          lastActivityAt: now,
          peers: new Map([[peerId, peer]]),
        };

        roomsById.set(roomId, room);
        roomIdByCode.set(code, roomId);
        currentRoomId = roomId;
        currentPeerId = peerId;

        sendJson(ws, {
          type: 'room_created',
          roomId,
          code,
          peerId,
          sessionToken: token,
          expiresAt: room.expiresAt,
          self: toPublicPeer(peer),
        });
        return;
      }

      if (type === 'join_room') {
        const rawCode = typeof msg.code === 'string' ? msg.code.replace(/\s+/g, '') : '';
        if (!PAIRING_CODE_REGEX.test(rawCode)) {
          sendJson(ws, { type: 'error', code: 'invalid_code', message: 'Enter a valid 6-digit pairing code.' });
          return;
        }
        if (isJoinRateLimited(clientKey)) {
          sendJson(ws, { type: 'error', code: 'rate_limited', message: 'Too many failed attempts. Please wait a minute and try again.' });
          return;
        }

        const roomId = roomIdByCode.get(rawCode);
        const room = roomId ? roomsById.get(roomId) : undefined;
        if (!room || now >= room.expiresAt) {
          recordFailedJoin(clientKey);
          sendJson(ws, { type: 'error', code: 'room_not_found', message: 'Pairing code not found or expired.' });
          return;
        }

        // Check reconnect token if resuming an existing session
        const providedToken = typeof msg.sessionToken === 'string' ? msg.sessionToken : '';
        if (providedToken) {
          const matchingPeer = Array.from(room.peers.values()).find((p) => {
            const a = Buffer.from(p.token);
            const b = Buffer.from(providedToken);
            return a.length === b.length && crypto.timingSafeEqual(a, b);
          });
          if (matchingPeer) {
            matchingPeer.ws = ws;
            matchingPeer.connected = true;
            matchingPeer.disconnectedAt = undefined;
            currentRoomId = room.id;
            currentPeerId = matchingPeer.id;
            room.lastActivityAt = now;
            room.expiresAt = Math.max(room.expiresAt, now + roomTtlMs);

            const others = Array.from(room.peers.values())
              .filter((p) => p.id !== matchingPeer.id && p.connected)
              .map(toPublicPeer);

            sendJson(ws, {
              type: 'room_joined',
              roomId: room.id,
              code: room.code,
              peerId: matchingPeer.id,
              sessionToken: matchingPeer.token,
              expiresAt: room.expiresAt,
              self: toPublicPeer(matchingPeer),
              peers: others,
              reconnected: true,
            });

            for (const other of room.peers.values()) {
              if (other.id !== matchingPeer.id && other.connected) {
                sendJson(other.ws, {
                  type: 'peer_reconnected',
                  peer: toPublicPeer(matchingPeer),
                });
              }
            }
            return;
          }
        }

        // Strict 2-peer room isolation
        if (room.peers.size >= 2) {
          sendJson(ws, { type: 'error', code: 'room_full', message: 'This pairing session already has two connected devices.' });
          return;
        }

        removeCurrent();
        const peerId = crypto.randomBytes(12).toString('base64url');
        const token = crypto.randomBytes(24).toString('base64url');
        const peer: RoomPeer = {
          id: peerId,
          token,
          name: sanitizeDisplayName(msg.name),
          deviceType: sanitizeDeviceType(msg.deviceType),
          platform: sanitizePlatform(msg.platform),
          role: 'guest',
          ws,
          connected: true,
        };

        room.peers.set(peerId, peer);
        room.lastActivityAt = now;
        room.expiresAt = now + roomTtlMs;
        currentRoomId = room.id;
        currentPeerId = peerId;

        const others = Array.from(room.peers.values())
          .filter((p) => p.id !== peerId)
          .map(toPublicPeer);

        sendJson(ws, {
          type: 'room_joined',
          roomId: room.id,
          code: room.code,
          peerId,
          sessionToken: token,
          expiresAt: room.expiresAt,
          self: toPublicPeer(peer),
          peers: others,
          reconnected: false,
        });

        for (const other of room.peers.values()) {
          if (other.id !== peerId && other.connected) {
            sendJson(other.ws, {
              type: 'peer_joined',
              peer: toPublicPeer(peer),
            });
          }
        }
        return;
      }

      if (type === 'leave_room') {
        removeCurrent();
        sendJson(ws, { type: 'room_left' });
        return;
      }

      if (type === 'refresh_code') {
        if (!currentRoomId || !currentPeerId) {
          sendJson(ws, { type: 'error', code: 'not_in_room', message: 'Not currently in a pairing room.' });
          return;
        }
        const room = roomsById.get(currentRoomId);
        if (!room) return;
        const self = room.peers.get(currentPeerId);
        if (!self || self.role !== 'host') {
          sendJson(ws, { type: 'error', code: 'forbidden', message: 'Only the room host can refresh the pairing code.' });
          return;
        }
        roomIdByCode.delete(room.code);
        const newCode = generatePairingCode(new Set(roomIdByCode.keys()));
        room.code = newCode;
        room.expiresAt = now + roomTtlMs;
        room.lastActivityAt = now;
        roomIdByCode.set(newCode, room.id);

        for (const peer of room.peers.values()) {
          if (peer.connected) {
            sendJson(peer.ws, { type: 'code_refreshed', code: newCode, expiresAt: room.expiresAt });
          }
        }
        return;
      }

      if (type === 'signal') {
        if (!currentRoomId || !currentPeerId) {
          sendJson(ws, { type: 'error', code: 'not_in_room', message: 'Join a pairing room before exchanging signals.' });
          return;
        }
        const room = roomsById.get(currentRoomId);
        if (!room) return;
        const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
        const target = targetId
          ? room.peers.get(targetId)
          : Array.from(room.peers.values()).find((p) => p.id !== currentPeerId);

        if (!target || target.id === currentPeerId || !target.connected) {
          sendJson(ws, { type: 'error', code: 'peer_unavailable', message: 'The other device is currently offline.' });
          return;
        }

        room.lastActivityAt = now;
        room.expiresAt = now + roomTtlMs;
        sendJson(target.ws, {
          type: 'signal',
          fromId: currentPeerId,
          payload: msg.payload,
        });
        return;
      }

      if (type === 'update_profile') {
        if (!currentRoomId || !currentPeerId) return;
        const room = roomsById.get(currentRoomId);
        const self = room?.peers.get(currentPeerId);
        if (!room || !self) return;
        self.name = sanitizeDisplayName(msg.name);
        for (const other of room.peers.values()) {
          if (other.id !== currentPeerId && other.connected) {
            sendJson(other.ws, { type: 'peer_updated', peer: toPublicPeer(self) });
          }
        }
        return;
      }

      sendJson(ws, { type: 'error', code: 'unknown_type', message: 'Unsupported signaling message type.' });
    });

    ws.on('close', () => {
      detachCurrent(true);
    });

    ws.on('error', () => {
      detachCurrent(true);
    });
  });

  const getMetrics = (): SignalingMetrics => {
    let connectedPeers = 0;
    for (const room of roomsById.values()) {
      for (const peer of room.peers.values()) {
        if (peer.connected) connectedPeers += 1;
      }
    }
    return { activeRooms: roomsById.size, connectedPeers };
  };

  const close = () => {
    clearInterval(cleanupTimer);
    for (const client of wss.clients) {
      client.close(1001, 'Server shutting down');
    }
    wss.close();
  };

  return { wss, getMetrics, close, cleanupExpiredRooms };
}
