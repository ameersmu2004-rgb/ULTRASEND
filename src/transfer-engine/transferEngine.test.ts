import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { ControlMessage, HistoryRecord, IncomingTransferOffer, TransferItem } from '../types/transfer';
import { encodeChunkFrame } from '../utils/protocol';
import { TransferEngine } from './transferEngine';

function installBrowserStubs(options?: { failWriteError?: string }) {
  const store = new Map<string, string>();
  const writtenChunks: Uint8Array[] = [];
  let aborted = false;
  let closed = false;

  const originalWindow = (globalThis as Record<string, unknown>).window;
  const originalDocument = (globalThis as Record<string, unknown>).document;
  const originalLocalStorage = (globalThis as Record<string, unknown>).localStorage;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  const mockWindow = {
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    setInterval: globalThis.setInterval.bind(globalThis),
    clearInterval: globalThis.clearInterval.bind(globalThis),
    showSaveFilePicker: async () => ({
      createWritable: async () => ({
        seek: async () => undefined,
        write: async (buf: ArrayBuffer) => {
          if (options?.failWriteError) {
            throw new Error(options.failWriteError);
          }
          writtenChunks.push(new Uint8Array(buf.slice(0)));
        },
        close: async () => {
          closed = true;
        },
        abort: async () => {
          aborted = true;
        },
      }),
    }),
  };

  (globalThis as Record<string, unknown>).window = mockWindow;
  (globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };
  (globalThis as Record<string, unknown>).document = {
    createElement: () => ({
      href: '',
      download: '',
      rel: '',
      click: () => undefined,
      remove: () => undefined,
    }),
    body: {
      appendChild: () => undefined,
    },
  };
  URL.createObjectURL = () => 'blob:mock';
  URL.revokeObjectURL = () => undefined;

  return {
    writtenChunks,
    isAborted: () => aborted,
    isClosed: () => closed,
    restore: () => {
      (globalThis as Record<string, unknown>).window = originalWindow;
      (globalThis as Record<string, unknown>).document = originalDocument;
      (globalThis as Record<string, unknown>).localStorage = originalLocalStorage;
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
    },
  };
}

function createHarness() {
  const sent: ControlMessage[] = [];
  const offers: IncomingTransferOffer[] = [];
  const history: HistoryRecord[] = [];
  let latest: TransferItem[] = [];

  const engine = new TransferEngine({
    sendControl: (msg) => {
      sent.push(msg);
      return true;
    },
    getDataChannel: () => null,
    getMaxMessageSize: () => 65536,
    getPeerName: () => 'Test Peer',
    getRoute: () => 'direct',
    onTransfersChange: (items) => {
      latest = items;
    },
    onIncomingOffer: (offer) => {
      offers.push(offer);
    },
    onHistoryAdd: (record) => {
      history.push(record);
    },
    onNotify: () => undefined,
  });

  return {
    engine,
    sent,
    offers,
    history,
    getLatest: () => latest,
  };
}

async function flushAsync() {
  for (let i = 0; i < 8; i++) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.byteLength;
  }
  return out;
}

test('TransferEngine waits for all chunks when transfer_eof arrives before final chunk', async () => {
  const stubs = installBrowserStubs();
  try {
    const { engine, sent, getLatest } = createHarness();
    const payload = crypto.randomBytes(250_000);
    const chunkSize = 64_512;
    const totalChunks = Math.ceil(payload.byteLength / chunkSize);
    const expectedSha = crypto.createHash('sha256').update(payload).digest('hex');

    engine.handleControlMessage(
      JSON.stringify({
        type: 'file_offer',
        transferId: 'tx_race_1',
        numericId: 1,
        name: 'photo.jpg',
        mimeType: 'image/jpeg',
        size: payload.byteLength,
        chunkSize,
        totalChunks,
        resumeFromChunk: 0,
        compressed: false,
      } satisfies ControlMessage)
    );

    await engine.acceptIncomingOffer('tx_race_1', 'fs-access');

    // Deliver all chunks except the final one
    for (let i = 0; i < totalChunks - 1; i++) {
      const slice = payload.subarray(i * chunkSize, Math.min(payload.byteLength, (i + 1) * chunkSize));
      engine.handleDataMessage(encodeChunkFrame(1, i, slice, 0));
    }

    // Simulate cross-channel reordering: transfer_eof arrives BEFORE the last chunk!
    engine.handleControlMessage(
      JSON.stringify({
        type: 'transfer_eof',
        transferId: 'tx_race_1',
        sha256: expectedSha,
        totalBytes: payload.byteLength,
        totalChunks,
      } satisfies ControlMessage)
    );

    await flushAsync();
    assert.equal(
      sent.some((m) => m.type === 'transfer_verified'),
      false,
      'Must not finalize before final data chunk arrives'
    );

    // Now deliver the final chunk
    const lastIdx = totalChunks - 1;
    const lastSlice = payload.subarray(lastIdx * chunkSize, payload.byteLength);
    engine.handleDataMessage(encodeChunkFrame(1, lastIdx, lastSlice, 0));

    await flushAsync();

    const verifiedMsg = sent.find((m) => m.type === 'transfer_verified');
    assert.ok(verifiedMsg && verifiedMsg.type === 'transfer_verified');
    assert.equal(verifiedMsg.verified, true);
    assert.equal(verifiedMsg.sha256, expectedSha);
    assert.equal(stubs.isClosed(), true);
    assert.equal(stubs.isAborted(), false);
    assert.deepEqual(Buffer.from(concatBytes(stubs.writtenChunks)), payload);
    assert.equal(getLatest()[0]?.status, 'completed');
    assert.equal(getLatest()[0]?.integrityVerified, true);
    engine.dispose();
  } finally {
    stubs.restore();
  }
});

test('TransferEngine waits for all chunks when transfer_eof arrives before ANY chunk', async () => {
  const stubs = installBrowserStubs();
  try {
    const { engine, sent } = createHarness();
    const payload = crypto.randomBytes(120_000);
    const chunkSize = 64_512;
    const totalChunks = Math.ceil(payload.byteLength / chunkSize);
    const expectedSha = crypto.createHash('sha256').update(payload).digest('hex');

    engine.handleControlMessage(
      JSON.stringify({
        type: 'file_offer',
        transferId: 'tx_race_early',
        numericId: 2,
        name: 'clip.mp4',
        mimeType: 'video/mp4',
        size: payload.byteLength,
        chunkSize,
        totalChunks,
        resumeFromChunk: 0,
        compressed: false,
      } satisfies ControlMessage)
    );

    await engine.acceptIncomingOffer('tx_race_early', 'fs-access');

    // EOF arrives completely ahead of all chunks
    engine.handleControlMessage(
      JSON.stringify({
        type: 'transfer_eof',
        transferId: 'tx_race_early',
        sha256: expectedSha,
        totalBytes: payload.byteLength,
        totalChunks,
      } satisfies ControlMessage)
    );

    await flushAsync();
    assert.equal(sent.some((m) => m.type === 'transfer_verified'), false);

    for (let i = 0; i < totalChunks; i++) {
      const slice = payload.subarray(i * chunkSize, Math.min(payload.byteLength, (i + 1) * chunkSize));
      engine.handleDataMessage(encodeChunkFrame(2, i, slice, 0));
    }

    await flushAsync();
    const verifiedMsg = sent.find((m) => m.type === 'transfer_verified');
    assert.ok(verifiedMsg && verifiedMsg.type === 'transfer_verified');
    assert.equal(verifiedMsg.verified, true);
    assert.equal(verifiedMsg.sha256, expectedSha);
    engine.dispose();
  } finally {
    stubs.restore();
  }
});

test('TransferEngine surfaces disk write errors instead of checksum mismatch', async () => {
  const stubs = installBrowserStubs({ failWriteError: 'Disk quota exceeded' });
  try {
    const { engine, sent, getLatest } = createHarness();
    const payload = crypto.randomBytes(32_000);
    const expectedSha = crypto.createHash('sha256').update(payload).digest('hex');

    engine.handleControlMessage(
      JSON.stringify({
        type: 'file_offer',
        transferId: 'tx_write_err',
        numericId: 3,
        name: 'archive.zip',
        mimeType: 'application/zip',
        size: payload.byteLength,
        chunkSize: 64_512,
        totalChunks: 1,
        resumeFromChunk: 0,
        compressed: false,
      } satisfies ControlMessage)
    );

    await engine.acceptIncomingOffer('tx_write_err', 'fs-access');
    engine.handleDataMessage(encodeChunkFrame(3, 0, payload, 0));
    engine.handleControlMessage(
      JSON.stringify({
        type: 'transfer_eof',
        transferId: 'tx_write_err',
        sha256: expectedSha,
        totalBytes: payload.byteLength,
        totalChunks: 1,
      } satisfies ControlMessage)
    );

    await flushAsync();

    const verifiedMsg = sent.find((m) => m.type === 'transfer_verified');
    assert.ok(verifiedMsg && verifiedMsg.type === 'transfer_verified');
    assert.equal(verifiedMsg.verified, false);
    assert.equal(stubs.isAborted(), true);
    assert.equal(getLatest()[0]?.status, 'failed');
    assert.match(getLatest()[0]?.errorMessage ?? '', /Disk quota exceeded/);
    engine.dispose();
  } finally {
    stubs.restore();
  }
});

test('TransferEngine retryTransfer resets state and receiver cleans stale numericId mapping', async () => {
  const stubs = installBrowserStubs();
  try {
    const { engine, sent, getLatest } = createHarness();
    const payload = crypto.randomBytes(100_000);
    const file = new File([payload], 'retry.jpg', { type: 'image/jpeg' });
    const [created] = engine.enqueueFiles([file]);

    // Simulate failed verification after 100% progress
    engine.handleControlMessage(
      JSON.stringify({
        type: 'chunk_ack',
        transferId: created.id,
        ackedChunk: 0,
        receivedBytes: payload.byteLength,
      } satisfies ControlMessage)
    );
    engine.handleControlMessage(
      JSON.stringify({
        type: 'transfer_verified',
        transferId: created.id,
        verified: false,
        sha256: 'deadbeef',
      } satisfies ControlMessage)
    );

    assert.equal(getLatest()[0]?.status, 'failed');
    const oldNumericId = getLatest()[0]?.numericId;

    engine.retryTransfer(created.id);

    const retried = getLatest()[0];
    assert.equal(retried?.status, 'awaiting-approval');
    assert.equal(retried?.transferredBytes, 0);
    assert.equal(retried?.verifiedBytes, 0);
    assert.equal(retried?.lastAckedChunk, -1);
    assert.equal(retried?.errorMessage, null);
    assert.notEqual(retried?.numericId, oldNumericId);

    const reoffer = [...sent].reverse().find((m) => m.type === 'file_offer');
    assert.ok(reoffer && reoffer.type === 'file_offer');
    assert.equal(reoffer.resumeFromChunk, 0);
    assert.equal(reoffer.numericId, retried?.numericId);

    // Receiver accepts retry for same transferId with a new numericId
    const receiver = createHarness();
    receiver.engine.handleControlMessage(
      JSON.stringify({
        type: 'file_offer',
        transferId: 'tx_rx_retry',
        numericId: 10,
        name: 'retry.jpg',
        mimeType: 'image/jpeg',
        size: payload.byteLength,
        chunkSize: 64_512,
        totalChunks: 2,
        resumeFromChunk: 0,
        compressed: false,
      } satisfies ControlMessage)
    );
    await receiver.engine.acceptIncomingOffer('tx_rx_retry', 'fs-access');

    receiver.engine.handleControlMessage(
      JSON.stringify({
        type: 'file_offer',
        transferId: 'tx_rx_retry',
        numericId: 11,
        name: 'retry.jpg',
        mimeType: 'image/jpeg',
        size: payload.byteLength,
        chunkSize: 64_512,
        totalChunks: 2,
        resumeFromChunk: 0,
        compressed: false,
      } satisfies ControlMessage)
    );
    await receiver.engine.acceptIncomingOffer('tx_rx_retry', 'fs-access');

    // Stale numericId 10 must be ignored
    const chunk0 = payload.subarray(0, 64_512);
    receiver.engine.handleDataMessage(encodeChunkFrame(10, 0, chunk0, 0));
    assert.equal(receiver.getLatest()[0]?.transferredBytes, 0);

    // New numericId 11 completes cleanly
    const expectedSha = crypto.createHash('sha256').update(payload).digest('hex');
    receiver.engine.handleDataMessage(encodeChunkFrame(11, 0, chunk0, 0));
    receiver.engine.handleDataMessage(encodeChunkFrame(11, 1, payload.subarray(64_512), 0));
    receiver.engine.handleControlMessage(
      JSON.stringify({
        type: 'transfer_eof',
        transferId: 'tx_rx_retry',
        sha256: expectedSha,
        totalBytes: payload.byteLength,
        totalChunks: 2,
      } satisfies ControlMessage)
    );

    await flushAsync();
    const verified = receiver.sent.find((m) => m.type === 'transfer_verified');
    assert.ok(verified && verified.type === 'transfer_verified');
    assert.equal(verified.verified, true);
    engine.dispose();
    receiver.engine.dispose();
  } finally {
    stubs.restore();
  }
});

test('TransferEngine completes zero-byte file immediately on transfer_eof', async () => {
  const stubs = installBrowserStubs();
  try {
    const { engine, sent } = createHarness();
    const expectedSha = crypto.createHash('sha256').update(Buffer.alloc(0)).digest('hex');

    engine.handleControlMessage(
      JSON.stringify({
        type: 'file_offer',
        transferId: 'tx_empty',
        numericId: 99,
        name: 'empty.txt',
        mimeType: 'text/plain',
        size: 0,
        chunkSize: 64_512,
        totalChunks: 0,
        resumeFromChunk: 0,
        compressed: false,
      } satisfies ControlMessage)
    );

    await engine.acceptIncomingOffer('tx_empty', 'fs-access');
    engine.handleControlMessage(
      JSON.stringify({
        type: 'transfer_eof',
        transferId: 'tx_empty',
        sha256: expectedSha,
        totalBytes: 0,
        totalChunks: 0,
      } satisfies ControlMessage)
    );

    await flushAsync();
    const verified = sent.find((m) => m.type === 'transfer_verified');
    assert.ok(verified && verified.type === 'transfer_verified');
    assert.equal(verified.verified, true);
    assert.equal(verified.sha256, expectedSha);
    engine.dispose();
  } finally {
    stubs.restore();
  }
});
