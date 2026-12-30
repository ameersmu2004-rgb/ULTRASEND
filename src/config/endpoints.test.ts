import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveApiBaseUrl, resolveSignalingUrl } from './endpoints';

const vercelLoc = { protocol: 'https:', host: 'ultrasend-iota.vercel.app' };
const localLoc = { protocol: 'http:', host: 'localhost:3000' };

test('resolveSignalingUrl defaults to same-origin /ws when env is unset', () => {
  assert.equal(resolveSignalingUrl(vercelLoc, {}), 'wss://ultrasend-iota.vercel.app/ws');
  assert.equal(resolveSignalingUrl(localLoc, {}), 'ws://localhost:3000/ws');
});

test('resolveSignalingUrl normalizes external wss, https, http, and bare hosts', () => {
  assert.equal(
    resolveSignalingUrl(vercelLoc, { signalingUrl: 'wss://api.example.com/ws' }),
    'wss://api.example.com/ws'
  );
  assert.equal(
    resolveSignalingUrl(vercelLoc, { signalingUrl: 'wss://api.example.com/' }),
    'wss://api.example.com/ws'
  );
  assert.equal(
    resolveSignalingUrl(vercelLoc, { signalingUrl: 'https://api.example.com' }),
    'wss://api.example.com/ws'
  );
  assert.equal(
    resolveSignalingUrl(vercelLoc, { signalingUrl: 'http://localhost:4000' }),
    'ws://localhost:4000/ws'
  );
  assert.equal(
    resolveSignalingUrl(vercelLoc, { signalingUrl: 'not a url' }),
    'wss://ultrasend-iota.vercel.app/ws'
  );
});

test('resolveApiBaseUrl derives origin from VITE_SIGNALING_URL or uses explicit VITE_API_URL', () => {
  assert.equal(resolveApiBaseUrl(vercelLoc, {}), '');
  assert.equal(
    resolveApiBaseUrl(vercelLoc, { signalingUrl: 'wss://api.example.com/ws' }),
    'https://api.example.com'
  );
  assert.equal(
    resolveApiBaseUrl(vercelLoc, { signalingUrl: 'ws://localhost:4000/ws' }),
    'http://localhost:4000'
  );
  assert.equal(
    resolveApiBaseUrl(vercelLoc, {
      signalingUrl: 'wss://ws.example.com/ws',
      apiUrl: 'https://api.example.com///',
    }),
    'https://api.example.com'
  );
});
