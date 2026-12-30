import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { IncrementalSha256, sha256BytesHex } from './sha256';

test('IncrementalSha256 matches Node crypto for empty, small, and multi-chunk binary payloads', () => {
  const vectors = [
    Buffer.alloc(0),
    Buffer.from('abc'),
    Buffer.from('ULTRASEND direct peer-to-peer large file transfer engine'),
    crypto.randomBytes(64 * 1024 + 137),
  ];

  for (const buf of vectors) {
    const expected = crypto.createHash('sha256').update(buf).digest('hex');
    assert.equal(sha256BytesHex(new Uint8Array(buf)), expected);

    const stream = new IncrementalSha256();
    let offset = 0;
    while (offset < buf.length) {
      const step = Math.min(4099, buf.length - offset);
      stream.update(new Uint8Array(buf.subarray(offset, offset + step)));
      offset += step;
    }
    assert.equal(stream.digestHex(), expected);
  }
});
