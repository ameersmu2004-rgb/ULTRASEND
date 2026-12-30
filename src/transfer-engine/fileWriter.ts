import type { WriterStrategy } from '../types/transfer';
import {
  buildSavePickerTypes,
  ensureFileExtension,
  resolveMimeType,
  sanitizeFilename,
} from '../utils/format';

export interface StreamingFileWriter {
  readonly strategy: WriterStrategy;
  writeAt(offset: number, data: Uint8Array): Promise<void>;
  close(): Promise<void>;
  abort(): Promise<void>;
}

interface PickerWindow extends Window {
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
    types?: Array<{ description: string; accept: Record<string, string[]> }>;
  }) => Promise<FileSystemFileHandle>;
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Opens a streaming destination writer without ever buffering multi-GB files in JS RAM
 * when File System Access API or OPFS is supported by the browser.
 */
export async function createStreamingWriter(
  rawFilename: string,
  mimeType: string,
  preferredStrategy: WriterStrategy,
  fileSize: number,
  transferId: string
): Promise<StreamingFileWriter> {
  const filename = ensureFileExtension(sanitizeFilename(rawFilename), mimeType);
  const resolvedMime = resolveMimeType(filename, mimeType);
  const win = window as PickerWindow;

  // 1. Direct-to-disk streaming (Chromium Desktop: Chrome, Edge, Opera, Brave)
  if (preferredStrategy === 'fs-access' && typeof win.showSaveFilePicker === 'function') {
    const types = buildSavePickerTypes(filename, resolvedMime);
    let handle: FileSystemFileHandle;
    try {
      handle = await win.showSaveFilePicker(
        types ? { suggestedName: filename, types } : { suggestedName: filename }
      );
    } catch (err) {
      // Only fall back on TypeError (e.g. strict browser MIME/extension validation);
      // never swallow user cancellation (AbortError).
      if (types && err instanceof TypeError) {
        handle = await win.showSaveFilePicker({ suggestedName: filename });
      } else {
        throw err;
      }
    }
    const writable = await handle.createWritable({ keepExistingData: true });
    let cursor = 0;

    return {
      strategy: 'fs-access',
      async writeAt(offset: number, data: Uint8Array) {
        if (offset !== cursor) {
          await writable.seek(offset);
        }
        await writable.write(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer);
        cursor = offset + data.byteLength;
      },
      async close() {
        await writable.close();
      },
      async abort() {
        try {
          await writable.abort();
        } catch {
          // ignore
        }
      },
    };
  }

  // 2. Origin Private File System streaming (Firefox, Safari 15.2+, Android Chrome fallback)
  if (
    (preferredStrategy === 'opfs' || preferredStrategy === 'fs-access') &&
    typeof navigator.storage?.getDirectory === 'function'
  ) {
    try {
      const root = await navigator.storage.getDirectory();
      const tempName = `ultrasend_${transferId.replace(/[^a-zA-Z0-9_-]/g, '')}_${filename}`;
      const handle = await root.getFileHandle(tempName, { create: true });
      const writable = await handle.createWritable({ keepExistingData: true });
      let cursor = 0;

      return {
        strategy: 'opfs',
        async writeAt(offset: number, data: Uint8Array) {
          if (offset !== cursor) {
            await writable.seek(offset);
          }
          await writable.write(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer);
          cursor = offset + data.byteLength;
        },
        async close() {
          await writable.close();
          const savedFile = await handle.getFile();
          const typedBlob = savedFile.slice(0, savedFile.size, resolvedMime);
          triggerBrowserDownload(typedBlob, filename);
          // Clean up temporary OPFS file after download begins
          window.setTimeout(() => {
            void root.removeEntry(tempName).catch(() => undefined);
          }, 30_000);
        },
        async abort() {
          try {
            await writable.abort();
          } catch {
            // ignore
          }
          try {
            await root.removeEntry(tempName);
          } catch {
            // ignore
          }
        },
      };
    } catch {
      // Fall through to Blob fallback if OPFS creation fails
    }
  }

  // 3. In-memory chunk Blob fallback (last resort — UI warns before accepting large files)
  if (fileSize > 1.5 * 1024 * 1024 * 1024) {
    throw new Error('This browser cannot stream files larger than 1.5 GB without direct disk access or OPFS.');
  }
  const chunks: BlobPart[] = [];
  return {
    strategy: 'blob-memory',
    async writeAt(_offset: number, data: Uint8Array) {
      const copy = new Uint8Array(data.byteLength);
      copy.set(data);
      chunks.push(copy);
    },
    async close() {
      const blob = new Blob(chunks, { type: resolvedMime });
      chunks.length = 0;
      triggerBrowserDownload(blob, filename);
    },
    async abort() {
      chunks.length = 0;
    },
  };
}
