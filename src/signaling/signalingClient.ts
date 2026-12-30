import { getRuntimeEndpointEnv, resolveSignalingUrl } from '../config/endpoints';
import type { PeerInfo, SignalingState } from '../types/transfer';
import type { LocalDeviceProfile } from '../utils/device';

export interface SignalPayload {
  kind: 'offer' | 'answer' | 'ice';
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit | null;
}

export type SignalingEvent =
  | { type: 'state'; state: SignalingState }
  | { type: 'room_created'; roomId: string; code: string; peerId: string; expiresAt: number; self: PeerInfo }
  | { type: 'room_joined'; roomId: string; code: string; peerId: string; expiresAt: number; self: PeerInfo; peers: PeerInfo[]; reconnected: boolean }
  | { type: 'room_left' }
  | { type: 'room_expired' }
  | { type: 'code_refreshed'; code: string; expiresAt: number }
  | { type: 'peer_joined'; peer: PeerInfo }
  | { type: 'peer_reconnected'; peer: PeerInfo }
  | { type: 'peer_updated'; peer: PeerInfo }
  | { type: 'peer_disconnected'; peerId: string; graceMs: number }
  | { type: 'peer_left'; peerId: string }
  | { type: 'signal'; fromId: string; payload: SignalPayload }
  | { type: 'error'; code: string; message: string };

type EventListener = (event: SignalingEvent) => void;

export class SignalingClient {
  private ws: WebSocket | null = null;
  private listeners = new Set<EventListener>();
  private state: SignalingState = 'disconnected';
  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private manualClose = false;

  private activeCode: string | null = null;
  private sessionToken: string | null = null;
  private profile: LocalDeviceProfile;

  constructor(profile: LocalDeviceProfile) {
    this.profile = profile;
  }

  private getWsUrl(): string {
    return resolveSignalingUrl(window.location, getRuntimeEndpointEnv());
  }

  on(listener: EventListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(event: SignalingEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  private setState(next: SignalingState): void {
    this.state = next;
    this.emit({ type: 'state', state: next });
  }

  getState(): SignalingState {
    return this.state;
  }

  updateProfile(profile: LocalDeviceProfile): void {
    this.profile = profile;
    if (this.ws?.readyState === WebSocket.OPEN && this.activeCode) {
      this.send({ type: 'update_profile', name: profile.name });
    }
  }

  connect(): Promise<void> {
    if (this.ws?.readyState === WebSocket.OPEN) {
      return Promise.resolve();
    }
    this.manualClose = false;
    this.setState(this.reconnectAttempts > 0 ? 'reconnecting' : 'connecting');

    return new Promise((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(this.getWsUrl());
      this.ws = ws;

      ws.onopen = () => {
        this.reconnectAttempts = 0;
        this.setState('connected');
        this.startHeartbeat();

        // Automatically rejoin room if we have an active code + reconnect token
        if (this.activeCode && this.sessionToken) {
          this.send({
            type: 'join_room',
            code: this.activeCode,
            sessionToken: this.sessionToken,
            name: this.profile.name,
            deviceType: this.profile.deviceType,
            platform: this.profile.platform,
          });
        }

        if (!settled) {
          settled = true;
          resolve();
        }
      };

      ws.onmessage = (event) => {
        if (typeof event.data !== 'string') return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(event.data) as Record<string, unknown>;
        } catch {
          return;
        }
        const type = msg.type;
        if (type === 'pong') return;

        if (type === 'room_created') {
          this.activeCode = String(msg.code ?? '');
          this.sessionToken = String(msg.sessionToken ?? '');
          this.emit({
            type: 'room_created',
            roomId: String(msg.roomId),
            code: this.activeCode,
            peerId: String(msg.peerId),
            expiresAt: Number(msg.expiresAt),
            self: msg.self as PeerInfo,
          });
          return;
        }

        if (type === 'room_joined') {
          this.activeCode = String(msg.code ?? '');
          this.sessionToken = String(msg.sessionToken ?? '');
          this.emit({
            type: 'room_joined',
            roomId: String(msg.roomId),
            code: this.activeCode,
            peerId: String(msg.peerId),
            expiresAt: Number(msg.expiresAt),
            self: msg.self as PeerInfo,
            peers: (msg.peers as PeerInfo[]) ?? [],
            reconnected: Boolean(msg.reconnected),
          });
          return;
        }

        if (type === 'code_refreshed') {
          this.activeCode = String(msg.code ?? '');
          this.emit({
            type: 'code_refreshed',
            code: this.activeCode,
            expiresAt: Number(msg.expiresAt),
          });
          return;
        }

        if (type === 'room_left') {
          this.activeCode = null;
          this.sessionToken = null;
          this.emit({ type: 'room_left' });
          return;
        }

        if (type === 'room_expired') {
          this.activeCode = null;
          this.sessionToken = null;
          this.emit({ type: 'room_expired' });
          return;
        }

        if (type === 'peer_joined') {
          this.emit({ type: 'peer_joined', peer: msg.peer as PeerInfo });
          return;
        }

        if (type === 'peer_reconnected') {
          this.emit({ type: 'peer_reconnected', peer: msg.peer as PeerInfo });
          return;
        }

        if (type === 'peer_updated') {
          this.emit({ type: 'peer_updated', peer: msg.peer as PeerInfo });
          return;
        }

        if (type === 'peer_disconnected') {
          this.emit({
            type: 'peer_disconnected',
            peerId: String(msg.peerId),
            graceMs: Number(msg.graceMs ?? 120000),
          });
          return;
        }

        if (type === 'peer_left') {
          this.emit({ type: 'peer_left', peerId: String(msg.peerId) });
          return;
        }

        if (type === 'signal') {
          this.emit({
            type: 'signal',
            fromId: String(msg.fromId),
            payload: msg.payload as SignalPayload,
          });
          return;
        }

        if (type === 'error') {
          this.emit({
            type: 'error',
            code: String(msg.code ?? 'error'),
            message: String(msg.message ?? 'Signaling error.'),
          });
        }
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          this.setState('error');
          reject(
            new Error(
              'Unable to reach signaling server. Static hosts like Vercel cannot run WebSockets — deploy server.ts separately and set VITE_SIGNALING_URL.'
            )
          );
        }
      };

      ws.onclose = () => {
        this.stopHeartbeat();
        if (this.ws === ws) this.ws = null;
        if (!this.manualClose) {
          this.scheduleReconnect();
        } else {
          this.setState('disconnected');
        }
      };
    });
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.pingTimer = window.setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.send({ type: 'ping' });
      }
    }, 25_000);
  }

  private stopHeartbeat(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null) return;
    this.reconnectAttempts += 1;
    const delay = Math.min(10_000, 800 * Math.pow(1.6, Math.min(this.reconnectAttempts, 6)));
    this.setState('reconnecting');
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect().catch(() => {
        // onclose will reschedule
      });
    }, delay);
  }

  private send(payload: Record<string, unknown>): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  async createRoom(): Promise<void> {
    await this.connect();
    this.send({
      type: 'create_room',
      name: this.profile.name,
      deviceType: this.profile.deviceType,
      platform: this.profile.platform,
    });
  }

  async joinRoom(code: string): Promise<void> {
    const cleaned = code.replace(/\D/g, '').slice(0, 6);
    await this.connect();
    this.send({
      type: 'join_room',
      code: cleaned,
      name: this.profile.name,
      deviceType: this.profile.deviceType,
      platform: this.profile.platform,
    });
  }

  refreshCode(): void {
    this.send({ type: 'refresh_code' });
  }

  leaveRoom(): void {
    this.activeCode = null;
    this.sessionToken = null;
    this.send({ type: 'leave_room' });
  }

  sendSignal(targetId: string | undefined, payload: SignalPayload): void {
    this.send({ type: 'signal', targetId, payload });
  }

  close(): void {
    this.manualClose = true;
    this.stopHeartbeat();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.activeCode = null;
    this.sessionToken = null;
    this.ws?.close(1000, 'Client closed');
    this.ws = null;
    this.setState('disconnected');
  }
}
