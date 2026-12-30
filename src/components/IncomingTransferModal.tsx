import { AlertTriangle, FileDown } from 'lucide-react';
import { useState } from 'react';
import type { IncomingTransferOffer, StorageCapabilities, WriterStrategy } from '../types/transfer';
import { formatBytes } from '../utils/format';
import { getStorageWarningForFile } from '../utils/storage';

interface IncomingTransferModalProps {
  offer: IncomingTransferOffer;
  storageCaps: StorageCapabilities | null;
  onAccept: (transferId: string, strategy?: WriterStrategy) => void;
  onReject: (transferId: string) => void;
}

function friendlySaveLabel(strategy: WriterStrategy): string {
  if (strategy === 'fs-access') return 'Save directly to disk (best for large files)';
  if (strategy === 'opfs') return 'Temporary browser storage (then download)';
  return 'Download when finished';
}

export function IncomingTransferModal({
  offer,
  storageCaps,
  onAccept,
  onReject,
}: IncomingTransferModalProps) {
  const [strategy, setStrategy] = useState<WriterStrategy>(
    storageCaps?.recommendedStrategy ?? 'blob-memory'
  );

  const warning = storageCaps ? getStorageWarningForFile(offer.size, storageCaps) : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="incoming-transfer-title"
        className="animate-fade-up w-full max-w-md rounded-2xl border border-[#E6E6E1] bg-white p-6 dark:border-[#2E2E2B] dark:bg-[#1C1C1A]"
      >
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F4F4F2] text-[#141413] dark:bg-[#252522] dark:text-[#F2F2EE]">
            <FileDown className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2
              id="incoming-transfer-title"
              className="text-base font-semibold text-[#141413] dark:text-[#F2F2EE]"
            >
              Incoming file
            </h2>
            <p className="mt-0.5 text-xs text-[#787872] dark:text-[#808078]">
              From {offer.senderName}
            </p>
          </div>
        </div>

        <dl className="mt-5 space-y-2.5 rounded-xl bg-[#F4F4F2] p-4 text-xs dark:bg-[#252522]">
          <div className="flex items-start justify-between gap-4">
            <dt className="text-[#787872] dark:text-[#808078]">File</dt>
            <dd className="max-w-[230px] break-all text-right font-medium text-[#141413] dark:text-[#F2F2EE]">
              {offer.name}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4">
            <dt className="text-[#787872] dark:text-[#808078]">Size</dt>
            <dd className="font-mono font-medium tabular-nums text-[#141413] dark:text-[#F2F2EE]">
              {formatBytes(offer.size)}
            </dd>
          </div>
          {offer.resumeFromChunk > 0 && (
            <div className="flex items-center justify-between gap-4">
              <dt className="text-[#787872] dark:text-[#808078]">Resume</dt>
              <dd className="font-medium text-emerald-700 dark:text-emerald-400">
                Continuing where it paused
              </dd>
            </div>
          )}
        </dl>

        {storageCaps && (storageCaps.hasFileSystemAccess || storageCaps.hasOpfs) && (
          <div className="mt-4">
            <label
              htmlFor="writer-strategy-select"
              className="block text-xs font-medium text-[#575752] dark:text-[#A8A8A0]"
            >
              How to save
            </label>
            <select
              id="writer-strategy-select"
              value={strategy}
              onChange={(e) => setStrategy(e.target.value as WriterStrategy)}
              className="mt-1.5 w-full rounded-lg border border-[#D4D4CE] bg-white px-3 py-2 text-xs text-[#141413] focus:border-[#141413] focus:outline-none dark:border-[#40403C] dark:bg-[#141413] dark:text-[#F2F2EE] dark:focus:border-[#F2F2EE]"
            >
              {storageCaps.hasFileSystemAccess && (
                <option value="fs-access">{friendlySaveLabel('fs-access')}</option>
              )}
              {storageCaps.hasOpfs && (
                <option value="opfs">{friendlySaveLabel('opfs')}</option>
              )}
              <option value="blob-memory">{friendlySaveLabel('blob-memory')}</option>
            </select>
          </div>
        )}

        {warning && (
          <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/35 dark:bg-[#2A2316] dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="leading-relaxed">{warning}</p>
          </div>
        )}

        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => onReject(offer.transferId)}
            className="cursor-pointer rounded-lg border border-[#E6E6E1] bg-white py-2.5 text-sm font-medium text-[#141413] transition-colors hover:bg-[#F4F4F2] dark:border-[#2E2E2B] dark:bg-[#252522] dark:text-[#F2F2EE] dark:hover:bg-[#2E2E2B]"
          >
            Decline
          </button>
          <button
            type="button"
            onClick={() => onAccept(offer.transferId, strategy)}
            className="cursor-pointer rounded-lg bg-[#141413] py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#2C2C29] dark:bg-[#F2F2EE] dark:text-[#141413] dark:hover:bg-[#E0E0DA]"
          >
            Accept &amp; save
          </button>
        </div>
      </div>
    </div>
  );
}
