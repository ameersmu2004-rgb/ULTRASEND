import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CHUNK_SIZE,
  HEADER_BYTES,
  SAFE_INTEROP_CHUNK_SIZE,
  computeTotalChunks,
  decodeChunkFrame,
  encodeChunkFrame,
  selectInitialChunkSize,
  shouldSkipCompression,
  smoothSpeedEwma,
  tuneChunkSize,
} from './protocol';

test('encodeChunkFrame and decodeChunkFrame round-trip raw binary payload', () => {
  const payload = new Uint8Array([0, 127, 255, 42, 99, 1, 2, 3]);
  const frame = encodeChunkFrame(7, 42, payload, 1);
  assert.equal(frame.byteLength, HEADER_BYTES + payload.byteLength);

  const decoded = decodeChunkFrame(frame);
  assert.equal(decoded.transferNumericId, 7);
  assert.equal(decoded.chunkIndex, 42);
  assert.equal(decoded.flags, 1);
  assert.deepEqual(Array.from(decoded.payload), Array.from(payload));
});

test('decodeChunkFrame rejects corrupted magic bytes and truncated frames', () => {
  assert.throws(() => decodeChunkFrame(new ArrayBuffer(4)));
  const bad = new Uint8Array(HEADER_BYTES);
  bad[0] = 0x00;
  assert.throws(() => decodeChunkFrame(bad.buffer));
});

test('selectInitialChunkSize respects SCTP maxMessageSize ceiling', () => {
  assert.equal(selectInitialChunkSize(65536, 1024 * 1024 * 1024), 64512);
  assert.equal(selectInitialChunkSize(null, 1024 * 1024 * 1024), SAFE_INTEROP_CHUNK_SIZE);
  assert.equal(selectInitialChunkSize(1024 * 1024, 1024 * 1024 * 1024), DEFAULT_CHUNK_SIZE);
});

test('tuneChunkSize scales up on fast links and down on slow links within bounds', () => {
  assert.equal(tuneChunkSize(256 * 1024, 60 * 1024 * 1024, 1024 * 1024), 512 * 1024);
  assert.equal(tuneChunkSize(256 * 1024, 512 * 1024, 1024 * 1024), 128 * 1024);
  assert.equal(tuneChunkSize(64 * 1024, 100 * 1024, 65536), 64512);
});

test('smoothSpeedEwma and computeTotalChunks handle edge cases cleanly', () => {
  assert.equal(smoothSpeedEwma(0, 1000), 1000);
  assert.equal(smoothSpeedEwma(1000, 2000, 0.5), 1500);
  assert.equal(computeTotalChunks(0, 256 * 1024), 0);
  assert.equal(computeTotalChunks(256 * 1024 + 1, 256 * 1024), 2);
});

test('shouldSkipCompression avoids wasted CPU on already-compressed media', () => {
  assert.equal(shouldSkipCompression('vacation_video.mp4', 'video/mp4'), true);
  assert.equal(shouldSkipCompression('archive.zip', 'application/zip'), true);
  assert.equal(shouldSkipCompression('photo.jpg', 'image/jpeg'), true);
  assert.equal(shouldSkipCompression('server.log', 'text/plain'), false);
});
