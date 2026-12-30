import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { WebSocket } from 'ws';
import { attachSignalingServer, generatePairingCode, sanitizeDisplayName } from './signaling';
import { buildIceConfig } from './iceConfig';

function waitForMessage(ws: WebSocket, expectedType?: string): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${expectedType ?? 'message'}`)), 4000);
    const handler = (raw: WebSocket.RawData) => {
      const msg = JSON.parse(raw.toString('utf8')) as Record<string, unknown>;
      if (!expectedType || msg.type === expectedType) {
        clearTimeout(timer);
        ws.off('message', handler);
        resolve(msg);
      }
    };
    ws.on('message', handler);
    ws.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

function openWs(url: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
}

test('generatePairingCode produces unique 6-digit numeric strings', () => {
  const existing = new Set<string>(['123456', '654321']);
  const code = generatePairingCode(existing);
  assert.match(code, /^\d{6}$/);
  assert.equal(existing.has(code), false);
});

test('sanitizeDisplayName strips control characters and angle brackets', () => {
  assert.equal(sanitizeDisplayName('<script>Mac\nBook</script>'), 'scriptMacBook/script');
  assert.equal(sanitizeDisplayName('   '), 'Unknown Device');
});

test('buildIceConfig mints HMAC TURN credentials without exposing TURN_SECRET', () => {
  const cfg = buildIceConfig({
    STUN_URLS: 'stun:stun.example.com:3478',
    TURN_URLS: 'turn:turn.example.com:3478',
    TURN_SECRET: 'super-secret-value',
    TURN_CREDENTIAL_TTL_SEC: '1800',
  });
  assert.equal(cfg.turnConfigured, true);
  assert.equal(cfg.turnCredentialType, 'ephemeral-hmac');
  assert.equal(cfg.credentialTtlSec, 1800);
  const serialized = JSON.stringify(cfg);
  assert.equal(serialized.includes('super-secret-value'), false);
});

test('buildIceConfig reports turnConfigured false when TURN is unset', () => {
  const cfg = buildIceConfig({});
  assert.equal(cfg.turnConfigured, false);
  assert.equal(cfg.turnCredentialType, 'none');
  assert.ok(cfg.iceServers.length >= 1);
});

test('signaling server pairs two peers, enforces room isolation, relays SDP, and rejects binary', async () => {
  const server = http.createServer();
  const signaling = attachSignalingServer(server, '/ws', { roomTtlMs: 60_000, cleanupIntervalMs: 60_000 });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const url = `ws://127.0.0.1:${addr.port}/ws`;

  const host = await openWs(url);
  const guest = await openWs(url);
  const intruder = await openWs(url);

  try {
    host.send(JSON.stringify({ type: 'create_room', name: 'Laptop', deviceType: 'desktop', platform: 'macOS' }));
    const created = await waitForMessage(host, 'room_created');
    const code = created.code as string;
    assert.match(code, /^\d{6}$/);

    const hostJoinedPromise = waitForMessage(host, 'peer_joined');
    guest.send(JSON.stringify({ type: 'join_room', code, name: 'Phone', deviceType: 'mobile', platform: 'Android' }));
    const guestJoined = await waitForMessage(guest, 'room_joined');
    const hostJoined = await hostJoinedPromise;

    assert.equal((hostJoined.peer as Record<string, unknown>).name, 'Phone');
    assert.equal(((guestJoined.peers as Array<Record<string, unknown>>)[0]).name, 'Laptop');

    // Third unauthorized peer is rejected
    intruder.send(JSON.stringify({ type: 'join_room', code, name: 'Intruder' }));
    const fullErr = await waitForMessage(intruder, 'error');
    assert.equal(fullErr.code, 'room_full');

    // Signal relay works strictly within room
    const signalPromise = waitForMessage(guest, 'signal');
    host.send(JSON.stringify({ type: 'signal', payload: { kind: 'offer', sdp: 'v=0...' } }));
    const relayed = await signalPromise;
    assert.deepEqual(relayed.payload, { kind: 'offer', sdp: 'v=0...' });

    // Binary file data is strictly rejected by signaling backend
    host.send(Buffer.from([1, 2, 3, 4]));
    const binErr = await waitForMessage(host, 'error');
    assert.equal(binErr.code, 'binary_forbidden');

    // Reconnect token works after drop
    const guestToken = guestJoined.sessionToken as string;
    guest.close();
    await new Promise((r) => setTimeout(r, 50));
    const guest2 = await openWs(url);
    const reconPromise = waitForMessage(host, 'peer_reconnected');
    guest2.send(JSON.stringify({ type: 'join_room', code, name: 'Phone', sessionToken: guestToken }));
    const reconJoined = await waitForMessage(guest2, 'room_joined');
    assert.equal(reconJoined.reconnected, true);
    await reconPromise;
    guest2.close();
  } finally {
    host.close();
    guest.close();
    intruder.close();
    signaling.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
