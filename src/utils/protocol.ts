/**
 * Binary transfer framing protocol for WebRTC DataChannel.
 * Zero Base64 overhead — raw ArrayBuffer frames with a compact 16-byte header:
 *
 * Byte 0-1: Magic bytes 0x55 0x53 ("US")
 * Byte 2:   Protocol version (1)
 * Byte 3:   Flags (bit 0 = compressed)
 * Byte 4-7: Numeric transfer ID (uint32 BE)
 * Byte 8-11: Chunk index (uint32 BE)
 * Byte 12-15: Payload byte length (uint32 BE)
 * Byte 16+: Raw binary payload
 */

export const FRAME_MAGIC_0 = 0x55;
export const FRAME_MAGIC_1 = 0x53;
export const PROTOCOL_VERSION = 1;
export const HEADER_BYTES = 16;

export const MIN_CHUNK_SIZE = 16 * 1024; // 16 KB (safe floor)
export const SAFE_INTEROP_CHUNK_SIZE = 64 * 1024; // 64 KB (universal SCTP floor)
export const DEFAULT_CHUNK_SIZE = 256 * 1024; // 256 KB (high-throughput target)
export const MAX_CHUNK_SIZE = 1024 * 1024; // 1 MB (when negotiated maxMessageSize permits)

export const DEFAULT_HIGH_WATER_MARK = 4 * 1024 * 1024; // 4 MB buffer cap
export const DEFAULT_LOW_WATER_MARK = 1 * 1024 * 1024; // 1 MB resume threshold

export interface DecodedChunkFrame {
  version: number;
  flags: number;
  transferNumericId: number;
  chunkIndex: number;
  payloadLength: number;
  payload: Uint8Array;
}

export function encodeChunkFrame(
  transferNumericId: number,
  chunkIndex: number,
  payload: Uint8Array,
  flags = 0
): ArrayBuffer {
  const out = new ArrayBuffer(HEADER_BYTES + payload.byteLength);
  const view = new DataView(out);
  view.setUint8(0, FRAME_MAGIC_0);
  view.setUint8(1, FRAME_MAGIC_1);
  view.setUint8(2, PROTOCOL_VERSION);
  view.setUint8(3, flags & 0xff);
  view.setUint32(4, transferNumericId >>> 0, false);
  view.setUint32(8, chunkIndex >>> 0, false);
  view.setUint32(12, payload.byteLength >>> 0, false);
  new Uint8Array(out, HEADER_BYTES).set(payload);
  return out;
}

export function decodeChunkFrame(buffer: ArrayBuffer): DecodedChunkFrame {
  if (buffer.byteLength < HEADER_BYTES) {
    throw new Error('Chunk frame shorter than protocol header.');
  }
  const view = new DataView(buffer);
  if (view.getUint8(0) !== FRAME_MAGIC_0 || view.getUint8(1) !== FRAME_MAGIC_1) {
    throw new Error('Invalid chunk frame magic bytes.');
  }
  const version = view.getUint8(2);
  if (version !== PROTOCOL_VERSION) {
    throw new Error(`Unsupported chunk protocol version: ${version}`);
  }
  const flags = view.getUint8(3);
  const transferNumericId = view.getUint32(4, false);
  const chunkIndex = view.getUint32(8, false);
  const payloadLength = view.getUint32(12, false);
  if (HEADER_BYTES + payloadLength !== buffer.byteLength) {
    throw new Error('Chunk frame length mismatch.');
  }
  const payload = new Uint8Array(buffer, HEADER_BYTES, payloadLength);
  return {
    version,
    flags,
    transferNumericId,
    chunkIndex,
    payloadLength,
    payload,
  };
}

/**
 * Selects the safest high-throughput chunk size given SCTP negotiated maxMessageSize.
 * Always reserves room for our 16-byte binary header.
 */
export function selectInitialChunkSize(maxMessageSize: number | null | undefined, fileSize: number): number {
  const effectiveMax =
    maxMessageSize && Number.isFinite(maxMessageSize) && maxMessageSize > HEADER_BYTES + MIN_CHUNK_SIZE
      ? Math.min(MAX_CHUNK_SIZE, Math.floor((maxMessageSize - HEADER_BYTES) / 1024) * 1024)
      : SAFE_INTEROP_CHUNK_SIZE;

  const preferred = fileSize >= 50 * 1024 * 1024 ? DEFAULT_CHUNK_SIZE : Math.min(DEFAULT_CHUNK_SIZE, 128 * 1024);
  return Math.max(MIN_CHUNK_SIZE, Math.min(preferred, effectiveMax));
}

/**
 * Adaptive chunk size tuning based on observed throughput and negotiated SCTP ceiling.
 * Steps upward on sustained fast links to reduce per-chunk header/callback overhead,
 * and steps downward on slow or congested links to keep flow control snappy.
 */
export function tuneChunkSize(
  currentChunkSize: number,
  observedSpeedBps: number,
  maxMessageSize: number | null | undefined
): number {
  const ceiling =
    maxMessageSize && Number.isFinite(maxMessageSize) && maxMessageSize > HEADER_BYTES + MIN_CHUNK_SIZE
      ? Math.min(MAX_CHUNK_SIZE, Math.floor((maxMessageSize - HEADER_BYTES) / 1024) * 1024)
      : SAFE_INTEROP_CHUNK_SIZE;

  let next = currentChunkSize;
  if (observedSpeedBps > 40 * 1024 * 1024 && currentChunkSize < ceiling) {
    next = Math.min(ceiling, currentChunkSize * 2);
  } else if (observedSpeedBps > 15 * 1024 * 1024 && currentChunkSize < Math.min(ceiling, DEFAULT_CHUNK_SIZE)) {
    next = Math.min(ceiling, Math.max(DEFAULT_CHUNK_SIZE, currentChunkSize * 2));
  } else if (observedSpeedBps > 0 && observedSpeedBps < 1.5 * 1024 * 1024 && currentChunkSize > 64 * 1024) {
    next = Math.max(64 * 1024, Math.floor(currentChunkSize / 2));
  }

  return Math.max(MIN_CHUNK_SIZE, Math.min(next, ceiling));
}

export function smoothSpeedEwma(previousBps: number, sampleBps: number, alpha = 0.25): number {
  if (!Number.isFinite(sampleBps) || sampleBps < 0) return previousBps;
  if (previousBps <= 0) return sampleBps;
  return previousBps * (1 - alpha) + sampleBps * alpha;
}

const INCOMPRESSIBLE_EXTENSIONS = new Set([
  'mp4', 'mkv', 'mov', 'avi', 'webm', 'm4v', 'flv', 'wmv',
  'zip', 'rar', '7z', 'gz', 'tgz', 'bz2', 'xz', 'zst', 'iso', 'dmg',
  'jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif', 'avif',
  'mp3', 'aac', 'm4a', 'ogg', 'opus', 'flac', 'wma',
  'pdf', 'docx', 'xlsx', 'pptx', 'apk', 'ipa', 'deb', 'rpm',
]);

export function shouldSkipCompression(fileName: string, mimeType: string): boolean {
  const lower = fileName.toLowerCase();
  const ext = lower.includes('.') ? lower.slice(lower.lastIndexOf('.') + 1) : '';
  if (INCOMPRESSIBLE_EXTENSIONS.has(ext)) return true;
  if (mimeType.startsWith('video/') || mimeType.startsWith('audio/') || mimeType.startsWith('image/')) {
    return mimeType !== 'image/svg+xml' && mimeType !== 'image/bmp';
  }
  return false;
}

export function computeTotalChunks(fileSize: number, chunkSize: number): number {
  if (fileSize <= 0) return 0;
  return Math.ceil(fileSize / chunkSize);
}
