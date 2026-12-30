import type {
  ControlMessage,
  HistoryRecord,
  IncomingTransferOffer,
  ResumeMetadata,
  StorageCapabilities,
  TransferItem,
  WriterStrategy,
} from '../types/transfer';
import {
  DEFAULT_HIGH_WATER_MARK,
  DEFAULT_LOW_WATER_MARK,
  computeTotalChunks,
  decodeChunkFrame,
  encodeChunkFrame,
  selectInitialChunkSize,
  shouldSkipCompression,
  smoothSpeedEwma,
  tuneChunkSize,
} from '../utils/protocol';
import { calculateEtaSeconds } from '../utils/format';
import { IncrementalSha256 } from '../utils/sha256';
import { createStreamingWriter, type StreamingFileWriter } from './fileWriter';
import { loadResumeMetadata, removeResumeMetadata, saveResumeMetadata } from '../services/sessionHistory';

interface HashHandle {
  update(chunk: Uint8Array): void;
  finalize(): Promise<string>;
  dispose(): void;
}

class IncrementalHashController {
  private worker: Worker | null = null;
  private pendingFinalizers = new Map<string, (hex: string) => void>();

  constructor() {
    try {
      this.worker = new Worker(new URL('../workers/hash.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (event: MessageEvent<{ type: string; transferId: string; sha256: string }>) => {
        if (event.data?.type === 'digest') {
          const resolve = this.pendingFinalizers.get(event.data.transferId);
          if (resolve) {
            this.pendingFinalizers.delete(event.data.transferId);
            resolve(event.data.sha256);
          }
        }
      };
    } catch {
      this.worker = null;
    }
  }

  create(transferId: string): HashHandle {
    if (this.worker) {
      const worker = this.worker;
      worker.postMessage({ type: 'init', transferId });
      return {
        update: (chunk: Uint8Array) => {
          const copy = chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength) as ArrayBuffer;
          worker.postMessage({ type: 'update', transferId, chunk: copy }, [copy]);
        },
        finalize: () =>
          new Promise<string>((resolve) => {
            this.pendingFinalizers.set(transferId, resolve);
            worker.postMessage({ type: 'finalize', transferId });
          }),
        dispose: () => {
          this.pendingFinalizers.delete(transferId);
          worker.postMessage({ type: 'dispose', transferId });
        },
      };
    }

    const local = new IncrementalSha256();
    return {
      update: (chunk: Uint8Array) => local.update(chunk),
      finalize: async () => local.digestHex(),
      dispose: () => undefined,
    };
  }

  terminate(): void {
    this.worker?.terminate();
    this.worker = null;
  }
}

interface OutgoingTask {
  item: TransferItem;
  file: File;
  paused: boolean;
  cancelled: boolean;
  running: boolean;
  resumeFromChunk: number;
  accepted: boolean;
  hashHandle: HashHandle | null;
  speedSamplesBytes: number;
  speedWindowStart: number;
  lastChunkTuneAt: number;
}

interface IncomingTask {
  item: TransferItem;
  writer: StreamingFileWriter;
  hashHandle: HashHandle;
  writeChain: Promise<void>;
  writeError: string | null;
  nextExpectedChunk: number;
  receivedBytes: number;
  receivedChunks: number;
  pendingEof: { sha256: string; totalBytes: number; totalChunks: number } | null;
  finalizing: boolean;
  lastAckSentAt: number;
  lastAckedChunk: number;
  speedSamplesBytes: number;
  speedWindowStart: number;
  cancelled: boolean;
  paused: boolean;
}

export interface TransferEngineCallbacks {
  sendControl: (msg: ControlMessage) => boolean;
  getDataChannel: () => RTCDataChannel | null;
  getMaxMessageSize: () => number | null;
  getPeerName: () => string;
  getRoute: () => 'unknown' | 'direct' | 'relayed';
  onTransfersChange: (items: TransferItem[]) => void;
  onIncomingOffer: (offer: IncomingTransferOffer) => void;
  onHistoryAdd: (record: HistoryRecord) => void;
  onNotify: (message: string, tone: 'info' | 'success' | 'error') => void;
}

export class TransferEngine {
  private callbacks: TransferEngineCallbacks;
  private hasher = new IncrementalHashController();
  private outgoing = new Map<string, OutgoingTask>();
  private incoming = new Map<string, IncomingTask>();
  private incomingByNumericId = new Map<number, IncomingTask>();
  private pendingOffers = new Map<string, IncomingTransferOffer>();
  private numericCounter = 1;
  private currentChunkSize = 64 * 1024;
  private emitTimer: number | null = null;
  private storageCaps: StorageCapabilities | null = null;

  constructor(callbacks: TransferEngineCallbacks) {
    this.callbacks = callbacks;
  }

  setStorageCapabilities(caps: StorageCapabilities): void {
    this.storageCaps = caps;
  }

  getCurrentChunkSize(): number {
    return this.currentChunkSize;
  }

  getActiveSpeedBps(): number {
    let total = 0;
    for (const task of this.outgoing.values()) {
      if (task.item.status === 'transferring') total += task.item.speedBps;
    }
    for (const task of this.incoming.values()) {
      if (task.item.status === 'transferring') total += task.item.speedBps;
    }
    return total;
  }

  getItems(): TransferItem[] {
    const out = Array.from(this.outgoing.values()).map((t) => ({ ...t.item }));
    const inc = Array.from(this.incoming.values()).map((t) => ({ ...t.item }));
    return [...out, ...inc].sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0));
  }

  private scheduleEmit(immediate = false): void {
    if (immediate) {
      if (this.emitTimer !== null) {
        window.clearTimeout(this.emitTimer);
        this.emitTimer = null;
      }
      this.callbacks.onTransfersChange(this.getItems());
      return;
    }
    if (this.emitTimer !== null) return;
    this.emitTimer = window.setTimeout(() => {
      this.emitTimer = null;
      this.callbacks.onTransfersChange(this.getItems());
    }, 80);
  }

  enqueueFiles(files: File[]): TransferItem[] {
    const peerName = this.callbacks.getPeerName();
    const maxMsg = this.callbacks.getMaxMessageSize();
    const created: TransferItem[] = [];

    for (const file of files) {
      const id = `tx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      const numericId = this.numericCounter++;
      const chunkSize = selectInitialChunkSize(maxMsg, file.size);
      this.currentChunkSize = chunkSize;
      const totalChunks = computeTotalChunks(file.size, chunkSize);
      const relativePath = (file as File & { webkitRelativePath?: string }).webkitRelativePath || undefined;

      const item: TransferItem = {
        id,
        numericId,
        direction: 'send',
        name: file.name,
        relativePath,
        mimeType: file.type || 'application/octet-stream',
        size: file.size,
        transferredBytes: 0,
        verifiedBytes: 0,
        chunkSize,
        totalChunks,
        lastAckedChunk: -1,
        status: 'awaiting-approval',
        speedBps: 0,
        avgSpeedBps: 0,
        etaSeconds: null,
        startedAt: Date.now(),
        completedAt: null,
        errorMessage: null,
        sha256Expected: null,
        sha256Actual: null,
        integrityVerified: false,
        compressed: !shouldSkipCompression(file.name, file.type) && false,
        canResume: true,
        peerName,
      };

      const task: OutgoingTask = {
        item,
        file,
        paused: false,
        cancelled: false,
        running: false,
        resumeFromChunk: 0,
        accepted: false,
        hashHandle: null,
        speedSamplesBytes: 0,
        speedWindowStart: Date.now(),
        lastChunkTuneAt: Date.now(),
      };

      this.outgoing.set(id, task);
      created.push({ ...item });

      const sent = this.callbacks.sendControl({
        type: 'file_offer',
        transferId: id,
        numericId,
        name: file.name,
        relativePath,
        mimeType: item.mimeType,
        size: file.size,
        chunkSize,
        totalChunks,
        resumeFromChunk: 0,
        compressed: false,
      });

      if (!sent) {
        item.status = 'failed';
        item.errorMessage = 'Connection is not ready yet. Pair with a device first.';
      }
    }

    this.scheduleEmit(true);
    return created;
  }

  async acceptIncomingOffer(transferId: string, strategy?: WriterStrategy): Promise<void> {
    const offer = this.pendingOffers.get(transferId);
    if (!offer) return;
    this.pendingOffers.delete(transferId);

    const chosenStrategy: WriterStrategy =
      strategy ?? this.storageCaps?.recommendedStrategy ?? 'blob-memory';

    try {
      const writer = await createStreamingWriter(
        offer.name,
        offer.mimeType,
        chosenStrategy,
        offer.size,
        transferId
      );

      const resumeFromChunk = Math.max(0, offer.resumeFromChunk);
      const item: TransferItem = {
        id: offer.transferId,
        numericId: offer.numericId,
        direction: 'receive',
        name: offer.name,
        relativePath: offer.relativePath,
        mimeType: offer.mimeType,
        size: offer.size,
        transferredBytes: Math.min(offer.size, resumeFromChunk * offer.chunkSize),
        verifiedBytes: Math.min(offer.size, resumeFromChunk * offer.chunkSize),
        chunkSize: offer.chunkSize,
        totalChunks: offer.totalChunks,
        lastAckedChunk: resumeFromChunk - 1,
        status: 'transferring',
        speedBps: 0,
        avgSpeedBps: 0,
        etaSeconds: null,
        startedAt: Date.now(),
        completedAt: null,
        errorMessage: null,
        sha256Expected: null,
        sha256Actual: null,
        integrityVerified: false,
        compressed: offer.compressed,
        writerStrategy: writer.strategy,
        canResume: writer.strategy !== 'blob-memory',
        peerName: offer.senderName,
      };

      const task: IncomingTask = {
        item,
        writer,
        hashHandle: this.hasher.create(transferId),
        writeChain: Promise.resolve(),
        writeError: null,
        nextExpectedChunk: resumeFromChunk,
        receivedBytes: item.transferredBytes,
        receivedChunks: resumeFromChunk,
        pendingEof: null,
        finalizing: false,
        lastAckSentAt: Date.now(),
        lastAckedChunk: resumeFromChunk - 1,
        speedSamplesBytes: 0,
        speedWindowStart: Date.now(),
        cancelled: false,
        paused: false,
      };

      const previous = this.incoming.get(transferId);
      if (previous) {
        previous.cancelled = true;
        previous.hashHandle.dispose();
        this.incomingByNumericId.delete(previous.item.numericId);
        void previous.writer.abort().catch(() => undefined);
      }

      this.incoming.set(transferId, task);
      this.incomingByNumericId.set(offer.numericId, task);

      this.callbacks.sendControl({
        type: 'file_accept',
        transferId,
        resumeFromChunk,
        writerStrategy: writer.strategy,
      });

      this.scheduleEmit(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to open save destination.';
      this.callbacks.sendControl({ type: 'file_reject', transferId, reason: message });
      this.callbacks.onNotify(message, 'error');
    }
  }

  rejectIncomingOffer(transferId: string): void {
    const offer = this.pendingOffers.get(transferId);
    if (!offer) return;
    this.pendingOffers.delete(transferId);
    this.callbacks.sendControl({ type: 'file_reject', transferId, reason: 'Declined by receiver.' });
    this.callbacks.onHistoryAdd({
      id: offer.transferId,
      name: offer.name,
      size: offer.size,
      mimeType: offer.mimeType,
      direction: 'receive',
      peerName: offer.senderName,
      status: 'rejected',
      avgSpeedBps: 0,
      integrityVerified: false,
      sha256: null,
      route: this.callbacks.getRoute(),
      timestamp: Date.now(),
    });
  }

  pauseTransfer(transferId: string): void {
    const outTask = this.outgoing.get(transferId);
    if (outTask && outTask.item.status === 'transferring') {
      outTask.paused = true;
      outTask.item.status = 'paused';
      outTask.item.speedBps = 0;
      this.callbacks.sendControl({ type: 'transfer_pause', transferId });
      this.scheduleEmit(true);
      return;
    }

    const inTask = this.incoming.get(transferId);
    if (inTask && inTask.item.status === 'transferring') {
      inTask.paused = true;
      inTask.item.status = 'paused';
      inTask.item.speedBps = 0;
      this.callbacks.sendControl({ type: 'transfer_pause', transferId });
      this.scheduleEmit(true);
    }
  }

  resumeTransfer(transferId: string): void {
    const outTask = this.outgoing.get(transferId);
    if (outTask && (outTask.item.status === 'paused' || outTask.item.status === 'failed')) {
      outTask.paused = false;
      outTask.item.status = 'transferring';
      outTask.item.errorMessage = null;
      this.callbacks.sendControl({
        type: 'transfer_resume',
        transferId,
        fromChunk: outTask.resumeFromChunk,
      });
      void this.pumpOutgoingQueue();
      this.scheduleEmit(true);
      return;
    }

    const inTask = this.incoming.get(transferId);
    if (inTask && inTask.item.status === 'paused') {
      inTask.paused = false;
      inTask.item.status = 'transferring';
      this.callbacks.sendControl({
        type: 'transfer_resume',
        transferId,
        fromChunk: inTask.nextExpectedChunk,
      });
      this.scheduleEmit(true);
    }
  }

  retryTransfer(transferId: string): void {
    const outTask = this.outgoing.get(transferId);
    if (!outTask) return;
    outTask.hashHandle?.dispose();
    outTask.hashHandle = null;
    outTask.cancelled = false;
    outTask.paused = false;
    outTask.accepted = false;
    outTask.resumeFromChunk = 0;
    outTask.item.lastAckedChunk = -1;
    outTask.item.transferredBytes = 0;
    outTask.item.verifiedBytes = 0;
    outTask.item.speedBps = 0;
    outTask.item.avgSpeedBps = 0;
    outTask.item.etaSeconds = null;
    outTask.item.sha256Expected = null;
    outTask.item.sha256Actual = null;
    outTask.item.integrityVerified = false;
    outTask.item.status = 'awaiting-approval';
    outTask.item.errorMessage = null;
    outTask.item.numericId = this.numericCounter++;
    this.callbacks.sendControl({
      type: 'file_offer',
      transferId: outTask.item.id,
      numericId: outTask.item.numericId,
      name: outTask.item.name,
      relativePath: outTask.item.relativePath,
      mimeType: outTask.item.mimeType,
      size: outTask.item.size,
      chunkSize: outTask.item.chunkSize,
      totalChunks: outTask.item.totalChunks,
      resumeFromChunk: 0,
      compressed: false,
    });
    this.scheduleEmit(true);
  }

  cancelTransfer(transferId: string): void {
    const outTask = this.outgoing.get(transferId);
    if (outTask) {
      outTask.cancelled = true;
      outTask.paused = false;
      outTask.hashHandle?.dispose();
      outTask.hashHandle = null;
      outTask.item.status = 'cancelled';
      outTask.item.speedBps = 0;
      outTask.item.completedAt = Date.now();
      this.callbacks.sendControl({ type: 'transfer_cancel', transferId });
      removeResumeMetadata(transferId);
      this.recordHistory(outTask.item, 'cancelled');
      this.scheduleEmit(true);
      return;
    }

    const inTask = this.incoming.get(transferId);
    if (inTask) {
      inTask.cancelled = true;
      inTask.hashHandle.dispose();
      void inTask.writer.abort();
      inTask.item.status = 'cancelled';
      inTask.item.speedBps = 0;
      inTask.item.completedAt = Date.now();
      this.callbacks.sendControl({ type: 'transfer_cancel', transferId });
      removeResumeMetadata(transferId);
      this.recordHistory(inTask.item, 'cancelled');
      this.scheduleEmit(true);
    }
  }

  handleControlMessage(raw: string): void {
    let msg: ControlMessage;
    try {
      msg = JSON.parse(raw) as ControlMessage;
    } catch {
      return;
    }

    switch (msg.type) {
      case 'file_offer': {
        const saved = loadResumeMetadata(msg.transferId);
        const resumeFromChunk =
          msg.resumeFromChunk > 0
            ? msg.resumeFromChunk
            : saved && saved.size === msg.size && saved.chunkSize === msg.chunkSize
              ? saved.nextChunkIndex
              : 0;

        const offer: IncomingTransferOffer = {
          transferId: msg.transferId,
          numericId: msg.numericId,
          name: msg.name,
          relativePath: msg.relativePath,
          mimeType: msg.mimeType,
          size: msg.size,
          chunkSize: msg.chunkSize,
          totalChunks: msg.totalChunks,
          senderName: this.callbacks.getPeerName(),
          resumeFromChunk,
          compressed: msg.compressed,
        };
        this.pendingOffers.set(offer.transferId, offer);
        this.callbacks.onIncomingOffer(offer);
        break;
      }

      case 'file_accept': {
        const task = this.outgoing.get(msg.transferId);
        if (!task) return;
        task.accepted = true;
        task.resumeFromChunk = msg.resumeFromChunk;
        task.item.writerStrategy = msg.writerStrategy;
        task.item.status = 'transferring';
        task.item.startedAt = Date.now();
        task.speedWindowStart = Date.now();
        task.speedSamplesBytes = 0;
        this.scheduleEmit(true);
        void this.pumpOutgoingQueue();
        break;
      }

      case 'file_reject': {
        const task = this.outgoing.get(msg.transferId);
        if (!task) return;
        task.cancelled = true;
        task.item.status = 'rejected';
        task.item.errorMessage = msg.reason ?? 'Transfer declined by receiver.';
        task.item.completedAt = Date.now();
        this.recordHistory(task.item, 'rejected');
        this.callbacks.onNotify(`${task.item.name} was declined.`, 'info');
        this.scheduleEmit(true);
        break;
      }

      case 'transfer_pause': {
        const inTask = this.incoming.get(msg.transferId);
        if (inTask && inTask.item.status === 'transferring') {
          inTask.paused = true;
          inTask.item.status = 'paused';
          inTask.item.speedBps = 0;
          this.scheduleEmit(true);
        }
        const outTask = this.outgoing.get(msg.transferId);
        if (outTask && outTask.item.status === 'transferring') {
          outTask.paused = true;
          outTask.item.status = 'paused';
          outTask.item.speedBps = 0;
          this.scheduleEmit(true);
        }
        break;
      }

      case 'transfer_resume': {
        const outTask = this.outgoing.get(msg.transferId);
        if (outTask && outTask.item.status === 'paused') {
          outTask.paused = false;
          outTask.resumeFromChunk = msg.fromChunk;
          outTask.item.status = 'transferring';
          void this.pumpOutgoingQueue();
          this.scheduleEmit(true);
        }
        const inTask = this.incoming.get(msg.transferId);
        if (inTask && inTask.item.status === 'paused') {
          inTask.paused = false;
          inTask.item.status = 'transferring';
          this.scheduleEmit(true);
        }
        break;
      }

      case 'transfer_cancel': {
        const inTask = this.incoming.get(msg.transferId);
        if (inTask) {
          inTask.cancelled = true;
          inTask.hashHandle.dispose();
          void inTask.writer.abort();
          inTask.item.status = 'cancelled';
          inTask.item.speedBps = 0;
          inTask.item.completedAt = Date.now();
          this.recordHistory(inTask.item, 'cancelled');
          this.scheduleEmit(true);
        }
        const outTask = this.outgoing.get(msg.transferId);
        if (outTask) {
          outTask.cancelled = true;
          outTask.hashHandle?.dispose();
          outTask.item.status = 'cancelled';
          outTask.item.speedBps = 0;
          outTask.item.completedAt = Date.now();
          this.recordHistory(outTask.item, 'cancelled');
          this.scheduleEmit(true);
        }
        break;
      }

      case 'chunk_ack': {
        const outTask = this.outgoing.get(msg.transferId);
        if (!outTask) return;
        outTask.item.lastAckedChunk = Math.max(outTask.item.lastAckedChunk, msg.ackedChunk);
        outTask.item.verifiedBytes = Math.max(outTask.item.verifiedBytes, msg.receivedBytes);
        this.scheduleEmit();
        break;
      }

      case 'transfer_eof': {
        const inTask = this.incoming.get(msg.transferId);
        if (!inTask || inTask.cancelled) return;
        inTask.item.sha256Expected = msg.sha256;
        inTask.pendingEof = {
          sha256: msg.sha256,
          totalBytes: msg.totalBytes,
          totalChunks: msg.totalChunks,
        };
        this.maybeFinalizeIncoming(inTask);
        break;
      }

      case 'transfer_verified': {
        const outTask = this.outgoing.get(msg.transferId);
        if (!outTask) return;
        outTask.item.sha256Actual = msg.sha256;
        outTask.item.integrityVerified = msg.verified;
        outTask.item.completedAt = Date.now();
        outTask.item.etaSeconds = 0;
        outTask.item.speedBps = 0;
        const elapsedSec = Math.max(0.05, ((outTask.item.completedAt - (outTask.item.startedAt ?? outTask.item.completedAt)) / 1000));
        outTask.item.avgSpeedBps = outTask.item.size / elapsedSec;
        outTask.item.status = msg.verified ? 'completed' : 'failed';
        outTask.item.errorMessage = msg.verified ? null : 'Receiver reported checksum mismatch.';
        removeResumeMetadata(outTask.item.id);
        this.recordHistory(outTask.item, msg.verified ? 'completed' : 'failed');
        this.callbacks.onNotify(
          msg.verified
            ? `${outTask.item.name} delivered and verified.`
            : `${outTask.item.name} checksum mismatch on receiver.`,
          msg.verified ? 'success' : 'error'
        );
        this.scheduleEmit(true);
        break;
      }

      case 'resume_query': {
        const saved = loadResumeMetadata(msg.transferId);
        const canResume = Boolean(saved && saved.size === msg.size && saved.nextChunkIndex > 0);
        this.callbacks.sendControl({
          type: 'resume_response',
          transferId: msg.transferId,
          canResume,
          nextChunkIndex: canResume && saved ? saved.nextChunkIndex : 0,
        });
        break;
      }

      case 'resume_response': {
        const task = this.outgoing.get(msg.transferId);
        if (task && msg.canResume && msg.nextChunkIndex > 0) {
          task.resumeFromChunk = msg.nextChunkIndex;
          task.item.transferredBytes = Math.min(task.item.size, msg.nextChunkIndex * task.item.chunkSize);
          this.scheduleEmit(true);
        }
        break;
      }

      case 'channel_capabilities':
        break;
    }
  }

  handleDataMessage(buffer: ArrayBuffer): void {
    let frame;
    try {
      frame = decodeChunkFrame(buffer);
    } catch {
      return;
    }

    const task = this.incomingByNumericId.get(frame.transferNumericId);
    if (!task || task.cancelled) return;

    const offset = frame.chunkIndex * task.item.chunkSize;
    const chunkBytes = frame.payload;
    const now = Date.now();

    task.receivedBytes += chunkBytes.byteLength;
    task.receivedChunks += 1;
    task.nextExpectedChunk = Math.max(task.nextExpectedChunk, frame.chunkIndex + 1);
    task.item.transferredBytes = Math.min(task.item.size, task.receivedBytes);
    task.item.lastAckedChunk = frame.chunkIndex;

    task.speedSamplesBytes += chunkBytes.byteLength;
    const dtSec = (now - task.speedWindowStart) / 1000;
    if (dtSec >= 0.4) {
      const sampleBps = task.speedSamplesBytes / dtSec;
      task.item.speedBps = smoothSpeedEwma(task.item.speedBps, sampleBps);
      const elapsedSec = Math.max(0.05, (now - (task.item.startedAt ?? now)) / 1000);
      task.item.avgSpeedBps = task.receivedBytes / elapsedSec;
      task.item.etaSeconds = calculateEtaSeconds(task.item.size - task.receivedBytes, task.item.speedBps);
      task.speedSamplesBytes = 0;
      task.speedWindowStart = now;
    }

    // Queue sequential streaming disk write + incremental SHA-256 update
    // Copy slice immediately so downstream async writes never read mutated views
    const chunkCopy = new Uint8Array(chunkBytes.byteLength);
    chunkCopy.set(chunkBytes);
    task.writeChain = task.writeChain
      .then(async () => {
        if (task.cancelled || task.writeError) return;
        task.hashHandle.update(chunkCopy);
        await task.writer.writeAt(offset, chunkCopy);
        task.item.verifiedBytes = Math.min(task.item.size, offset + chunkCopy.byteLength);
      })
      .catch((err) => {
        if (!task.writeError) {
          task.writeError = err instanceof Error ? err.message : 'Failed to write incoming chunk to disk.';
        }
      });

    // Periodic cumulative ACK + lightweight resume metadata persistence
    if (now - task.lastAckSentAt >= 350 || frame.chunkIndex === task.item.totalChunks - 1) {
      task.lastAckSentAt = now;
      task.lastAckedChunk = frame.chunkIndex;
      this.callbacks.sendControl({
        type: 'chunk_ack',
        transferId: task.item.id,
        ackedChunk: frame.chunkIndex,
        receivedBytes: task.receivedBytes,
      });

      if (task.item.canResume) {
        const meta: ResumeMetadata = {
          transferId: task.item.id,
          name: task.item.name,
          size: task.item.size,
          mimeType: task.item.mimeType,
          chunkSize: task.item.chunkSize,
          totalChunks: task.item.totalChunks,
          nextChunkIndex: task.nextExpectedChunk,
          updatedAt: now,
          direction: 'receive',
          peerName: task.item.peerName,
        };
        saveResumeMetadata(meta);
      }
    }

    // If transfer_eof arrived earlier on the separate control channel, finalize now that chunks caught up
    if (task.pendingEof) {
      this.maybeFinalizeIncoming(task);
    }

    this.scheduleEmit();
  }

  /**
   * Finalizes an incoming file strictly AFTER both:
   * 1. transfer_eof has arrived on the control channel, AND
   * 2. all expected bytes & chunks have arrived on the data channel.
   * This prevents WebRTC cross-channel reordering from hashing a partial file.
   */
  private maybeFinalizeIncoming(inTask: IncomingTask): void {
    const eof = inTask.pendingEof;
    if (!eof || inTask.finalizing || inTask.cancelled) return;
    if (inTask.receivedBytes < eof.totalBytes || inTask.receivedChunks < eof.totalChunks) {
      // Wait for the remaining in-flight chunks on ultrasend-data
      return;
    }

    inTask.finalizing = true;
    inTask.item.status = 'verifying';
    inTask.item.speedBps = 0;
    this.scheduleEmit(true);

    inTask.writeChain = inTask.writeChain.then(async () => {
      try {
        if (inTask.writeError) {
          throw new Error(inTask.writeError);
        }

        const actualDigest = await inTask.hashHandle.finalize();
        inTask.item.sha256Actual = actualDigest;
        const sizeMatches = inTask.receivedBytes === eof.totalBytes;
        const digestMatches = actualDigest === eof.sha256;
        const verified = sizeMatches && digestMatches;
        inTask.item.integrityVerified = verified;

        if (verified) {
          await inTask.writer.close();
        } else {
          await inTask.writer.abort();
        }
        removeResumeMetadata(inTask.item.id);

        inTask.item.completedAt = Date.now();
        const elapsedSec = Math.max(
          0.05,
          (inTask.item.completedAt - (inTask.item.startedAt ?? inTask.item.completedAt)) / 1000
        );
        inTask.item.avgSpeedBps = inTask.receivedBytes / elapsedSec;
        inTask.item.etaSeconds = 0;
        inTask.item.status = verified ? 'completed' : 'failed';
        inTask.item.errorMessage = verified
          ? null
          : !sizeMatches
            ? `Received ${inTask.receivedBytes} bytes, expected ${eof.totalBytes} bytes.`
            : 'SHA-256 verification mismatch. Please retry the transfer.';

        this.callbacks.sendControl({
          type: 'transfer_verified',
          transferId: inTask.item.id,
          verified,
          sha256: actualDigest,
        });

        this.recordHistory(inTask.item, verified ? 'completed' : 'failed');
        this.callbacks.onNotify(
          verified
            ? `${inTask.item.name} saved and verified.`
            : `${inTask.item.name} failed integrity verification.`,
          verified ? 'success' : 'error'
        );
        this.scheduleEmit(true);
      } catch (err) {
        try {
          await inTask.writer.abort();
        } catch {
          // ignore abort failure so the underlying error is preserved
        }
        removeResumeMetadata(inTask.item.id);
        inTask.item.status = 'failed';
        inTask.item.errorMessage = err instanceof Error ? err.message : 'Failed to finalize received file.';
        this.callbacks.sendControl({
          type: 'transfer_verified',
          transferId: inTask.item.id,
          verified: false,
          sha256: '',
        });
        this.recordHistory(inTask.item, 'failed');
        this.scheduleEmit(true);
      }
    });
  }

  private async pumpOutgoingQueue(): Promise<void> {
    for (const task of this.outgoing.values()) {
      if (task.running || task.cancelled || task.paused || !task.accepted) continue;
      if (task.item.status !== 'transferring') continue;
      await this.runOutgoingTask(task);
    }
  }

  private async waitForBufferDrain(
    channel: RTCDataChannel,
    cancelledCheck: () => boolean,
    targetLow = DEFAULT_LOW_WATER_MARK
  ): Promise<void> {
    if (channel.bufferedAmount <= targetLow) return;
    channel.bufferedAmountLowThreshold = targetLow;

    await new Promise<void>((resolve) => {
      let resolved = false;
      let timer: number | null = null;
      const done = () => {
        if (resolved) return;
        resolved = true;
        if (timer !== null) {
          window.clearInterval(timer);
          timer = null;
        }
        channel.removeEventListener('bufferedamountlow', onLow);
        channel.removeEventListener('close', done);
        resolve();
      };
      const onLow = () => done();
      channel.addEventListener('bufferedamountlow', onLow);
      channel.addEventListener('close', done);
      timer = window.setInterval(() => {
        if (cancelledCheck() || channel.readyState !== 'open' || channel.bufferedAmount <= targetLow) {
          done();
        }
      }, 60);
    });
  }

  private async runOutgoingTask(task: OutgoingTask): Promise<void> {
    const channel = this.callbacks.getDataChannel();
    if (!channel || channel.readyState !== 'open') {
      task.item.status = 'paused';
      task.item.errorMessage = 'DataChannel is not open. Reconnecting...';
      this.scheduleEmit(true);
      return;
    }

    task.running = true;
    const chunkSize = task.item.chunkSize;
    const file = task.file;
    const totalChunks = task.item.totalChunks;

    if (!task.hashHandle) {
      task.hashHandle = this.hasher.create(task.item.id);
      // If resuming mid-file, feed prior verified prefix into SHA-256 incrementally without loading full file into RAM
      if (task.resumeFromChunk > 0) {
        const prefixEnd = Math.min(file.size, task.resumeFromChunk * chunkSize);
        let pos = 0;
        const hashSlice = 512 * 1024;
        while (pos < prefixEnd && !task.cancelled) {
          const end = Math.min(prefixEnd, pos + hashSlice);
          const buf = new Uint8Array(await file.slice(pos, end).arrayBuffer());
          task.hashHandle.update(buf);
          pos = end;
        }
      }
    }

    try {
      let chunkIndex = task.resumeFromChunk;
      task.item.transferredBytes = Math.min(file.size, chunkIndex * chunkSize);

      while (chunkIndex < totalChunks) {
        if (task.cancelled) return;
        if (task.paused) {
          task.resumeFromChunk = chunkIndex;
          return;
        }
        if (channel.readyState !== 'open') {
          task.resumeFromChunk = chunkIndex;
          task.item.status = 'paused';
          task.item.errorMessage = 'Connection interrupted. Ready to resume from verified chunk.';
          this.scheduleEmit(true);
          return;
        }

        // Strict WebRTC backpressure control
        if (channel.bufferedAmount >= DEFAULT_HIGH_WATER_MARK) {
          await this.waitForBufferDrain(channel, () => task.cancelled || task.paused, DEFAULT_LOW_WATER_MARK);
        }
        if (task.cancelled || task.paused || channel.readyState !== 'open') {
          task.resumeFromChunk = chunkIndex;
          return;
        }

        const start = chunkIndex * chunkSize;
        const end = Math.min(file.size, start + chunkSize);
        const sliceBuffer = await file.slice(start, end).arrayBuffer();
        const bytes = new Uint8Array(sliceBuffer);

        // Update incremental SHA-256 on sender stream
        task.hashHandle.update(bytes);

        // Encode pure binary frame (zero Base64)
        const frame = encodeChunkFrame(task.item.numericId, chunkIndex, bytes, 0);
        channel.send(frame);

        chunkIndex += 1;
        task.resumeFromChunk = chunkIndex;
        task.item.transferredBytes = end;
        task.speedSamplesBytes += bytes.byteLength;

        const now = Date.now();
        const dtSec = (now - task.speedWindowStart) / 1000;
        if (dtSec >= 0.35 || chunkIndex === totalChunks) {
          const sampleBps = dtSec > 0 ? task.speedSamplesBytes / dtSec : 0;
          task.item.speedBps = smoothSpeedEwma(task.item.speedBps, sampleBps);
          const elapsedSec = Math.max(0.05, (now - (task.item.startedAt ?? now)) / 1000);
          task.item.avgSpeedBps = end / elapsedSec;
          task.item.etaSeconds = calculateEtaSeconds(file.size - end, task.item.speedBps);
          task.speedSamplesBytes = 0;
          task.speedWindowStart = now;

          // Observe adaptive chunk recommendation for subsequent queued files
          if (now - task.lastChunkTuneAt >= 1500) {
            this.currentChunkSize = tuneChunkSize(
              this.currentChunkSize,
              task.item.speedBps,
              this.callbacks.getMaxMessageSize()
            );
            task.lastChunkTuneAt = now;
          }
          this.scheduleEmit();
        }
      }

      // Wait for data channel buffer to flush completely before sending transfer_eof
      await this.waitForBufferDrain(channel, () => task.cancelled || task.paused, 0);

      // All chunks sent — finalize sender SHA-256 and emit EOF
      task.item.status = 'verifying';
      task.item.speedBps = 0;
      this.scheduleEmit(true);

      const sha256 = await task.hashHandle.finalize();
      task.hashHandle.dispose();
      task.hashHandle = null;
      task.item.sha256Expected = sha256;

      this.callbacks.sendControl({
        type: 'transfer_eof',
        transferId: task.item.id,
        sha256,
        totalBytes: file.size,
        totalChunks,
      });
      this.scheduleEmit(true);
    } catch (err) {
      task.item.status = 'failed';
      task.item.errorMessage = err instanceof Error ? err.message : 'Transfer interrupted unexpectedly.';
      task.item.speedBps = 0;
      this.recordHistory(task.item, 'failed');
      this.scheduleEmit(true);
    } finally {
      task.running = false;
    }
  }

  handleConnectionLost(): void {
    for (const task of this.outgoing.values()) {
      if (task.item.status === 'transferring') {
        task.paused = true;
        task.item.status = 'paused';
        task.item.speedBps = 0;
        task.item.errorMessage = 'Connection paused. Resume once peer reconnects.';
      }
    }
    for (const task of this.incoming.values()) {
      if (task.item.status === 'transferring') {
        task.paused = true;
        task.item.status = 'paused';
        task.item.speedBps = 0;
        task.item.errorMessage = 'Connection paused. Waiting for sender to resume.';
      }
    }
    this.scheduleEmit(true);
  }

  private recordHistory(item: TransferItem, status: HistoryRecord['status']): void {
    this.callbacks.onHistoryAdd({
      id: `${item.id}_${Date.now()}`,
      name: item.name,
      size: item.size,
      mimeType: item.mimeType,
      direction: item.direction,
      peerName: item.peerName,
      status,
      avgSpeedBps: item.avgSpeedBps,
      integrityVerified: item.integrityVerified,
      sha256: item.sha256Actual ?? item.sha256Expected,
      route: this.callbacks.getRoute(),
      timestamp: Date.now(),
    });
  }

  clearCompleted(): void {
    for (const [id, task] of this.outgoing.entries()) {
      if (['completed', 'cancelled', 'rejected', 'failed'].includes(task.item.status)) {
        this.outgoing.delete(id);
      }
    }
    for (const [id, task] of this.incoming.entries()) {
      if (['completed', 'cancelled', 'rejected', 'failed'].includes(task.item.status)) {
        this.incomingByNumericId.delete(task.item.numericId);
        this.incoming.delete(id);
      }
    }
    this.scheduleEmit(true);
  }

  dispose(): void {
    if (this.emitTimer !== null) {
      window.clearTimeout(this.emitTimer);
      this.emitTimer = null;
    }
    for (const task of this.outgoing.values()) {
      task.cancelled = true;
      task.hashHandle?.dispose();
    }
    for (const task of this.incoming.values()) {
      task.cancelled = true;
      task.hashHandle.dispose();
      void task.writer.abort();
    }
    this.hasher.terminate();
  }
}
