import type { StorageCapabilities, WriterStrategy } from '../types/transfer';

const DEFAULT_DESKTOP_BLOB_LIMIT = 512 * 1024 * 1024; // 512 MB safe in-memory warning threshold
const DEFAULT_MOBILE_BLOB_LIMIT = 150 * 1024 * 1024; // 150 MB safe mobile RAM threshold

export async function detectStorageCapabilities(): Promise<StorageCapabilities> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      hasFileSystemAccess: false,
      hasOpfs: false,
      recommendedStrategy: 'blob-memory',
      quotaBytes: null,
      usageBytes: null,
      availableBytes: null,
      isMobile: false,
      isSafari: false,
      maxSafeBlobBytes: DEFAULT_DESKTOP_BLOB_LIMIT,
    };
  }

  const ua = navigator.userAgent;
  const isMobile = /iPhone|iPad|iPod|Android/i.test(ua);
  const isSafari = /Safari/i.test(ua) && !/Chrome|Chromium|Edg/i.test(ua);

  const hasFileSystemAccess = typeof (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker === 'function';
  const hasOpfs =
    typeof navigator.storage !== 'undefined' && typeof navigator.storage.getDirectory === 'function';

  let quotaBytes: number | null = null;
  let usageBytes: number | null = null;
  let availableBytes: number | null = null;

  if (typeof navigator.storage !== 'undefined' && typeof navigator.storage.estimate === 'function') {
    try {
      const est = await navigator.storage.estimate();
      if (typeof est.quota === 'number') quotaBytes = est.quota;
      if (typeof est.usage === 'number') usageBytes = est.usage;
      if (quotaBytes !== null && usageBytes !== null) {
        availableBytes = Math.max(0, quotaBytes - usageBytes);
      }
    } catch {
      // Storage estimation may be blocked in private browsing
    }
  }

  let recommendedStrategy: WriterStrategy = 'blob-memory';
  if (hasFileSystemAccess) {
    recommendedStrategy = 'fs-access';
  } else if (hasOpfs) {
    recommendedStrategy = 'opfs';
  }

  return {
    hasFileSystemAccess,
    hasOpfs,
    recommendedStrategy,
    quotaBytes,
    usageBytes,
    availableBytes,
    isMobile,
    isSafari,
    maxSafeBlobBytes: isMobile ? DEFAULT_MOBILE_BLOB_LIMIT : DEFAULT_DESKTOP_BLOB_LIMIT,
  };
}

export function getStorageWarningForFile(
  fileSize: number,
  capabilities: StorageCapabilities
): string | null {
  if (capabilities.availableBytes !== null && capabilities.recommendedStrategy !== 'fs-access') {
    if (fileSize > capabilities.availableBytes) {
      return 'Estimated browser storage appears smaller than this file. Free up space or use a Chromium desktop browser for direct-to-disk saving.';
    }
  }

  if (capabilities.recommendedStrategy === 'blob-memory' && fileSize > capabilities.maxSafeBlobBytes) {
    return capabilities.isMobile
      ? 'This browser buffers downloads in memory without direct-to-disk streaming. Very large files may fail on mobile memory limits.'
      : 'Direct-to-disk streaming is unavailable in this browser. Large files over 512 MB may hit browser memory limits.';
  }

  if (capabilities.recommendedStrategy === 'opfs' && fileSize > 2 * 1024 * 1024 * 1024) {
    return 'This browser will stream into private browser storage (OPFS) before saving. Ensure sufficient free disk space before accepting.';
  }

  return null;
}

export function describeWriterStrategy(strategy: WriterStrategy): string {
  switch (strategy) {
    case 'fs-access':
      return 'Direct-to-disk stream';
    case 'opfs':
      return 'Browser OPFS stream';
    case 'blob-memory':
      return 'In-memory buffer (fallback)';
  }
}
