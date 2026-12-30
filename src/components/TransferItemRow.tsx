import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Pause,
  Play,
  RotateCcw,
  X,
} from 'lucide-react';
import type { TransferItem } from '../types/transfer';
import { formatBytes, formatEta, formatSpeed } from '../utils/format';

interface TransferItemRowProps {
  item: TransferItem;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onCancel: (id: string) => void;
  onRetry: (id: string) => void;
}

function statusText(item: TransferItem): string {
  switch (item.status) {
    case 'queued':
      return 'Waiting';
    case 'awaiting-approval':
      return 'Waiting for approval';
    case 'preparing':
      return 'Preparing…';
    case 'transferring':
      return item.direction === 'send' ? `Sending to ${item.peerName}` : `Receiving from ${item.peerName}`;
    case 'paused':
      return 'Paused';
    case 'verifying':
      return 'Checking file…';
    case 'completed':
      return item.direction === 'send' ? `Sent to ${item.peerName}` : `Saved from ${item.peerName}`;
    case 'rejected':
      return 'Declined';
    case 'cancelled':
      return 'Cancelled';
    case 'failed':
      return 'Failed';
  }
}

export function TransferItemRow({
  item,
  onPause,
  onResume,
  onCancel,
  onRetry,
}: TransferItemRowProps) {
  const pct = item.size > 0 ? Math.min(100, Math.round((item.transferredBytes / item.size) * 100)) : 100;
  const isActive = item.status === 'transferring' || item.status === 'verifying';
  const canPause = item.status === 'transferring';
  const canResume = item.status === 'paused' && item.canResume;
  const canCancel = ['queued', 'awaiting-approval', 'preparing', 'transferring', 'paused'].includes(
    item.status
  );
  const canRetry = item.direction === 'send' && ['failed', 'rejected', 'cancelled'].includes(item.status);

  return (
    <article className="rounded-xl border border-[#E6E6E1] bg-white p-4 dark:border-[#2E2E2B] dark:bg-[#1C1C1A]">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F4F4F2] text-[#575752] dark:bg-[#252522] dark:text-[#A8A8A0]">
            {item.direction === 'send' ? (
              <ArrowUpRight className="h-4 w-4" />
            ) : (
              <ArrowDownLeft className="h-4 w-4" />
            )}
          </div>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-[#141413] dark:text-[#F2F2EE]">
              {item.name}
            </h3>
            <p className="mt-0.5 truncate text-xs text-[#787872] dark:text-[#808078]">
              {statusText(item)}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {canPause && (
            <button
              type="button"
              onClick={() => onPause(item.id)}
              aria-label={`Pause ${item.name}`}
              title="Pause"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#E6E6E1] text-[#575752] transition-colors hover:bg-[#F4F4F2] hover:text-[#141413] dark:border-[#2E2E2B] dark:text-[#A8A8A0] dark:hover:bg-[#252522] dark:hover:text-[#F2F2EE]"
            >
              <Pause className="h-3.5 w-3.5" />
            </button>
          )}
          {canResume && (
            <button
              type="button"
              onClick={() => onResume(item.id)}
              aria-label={`Resume ${item.name}`}
              title="Resume"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#E6E6E1] text-[#141413] transition-colors hover:bg-[#F4F4F2] dark:border-[#2E2E2B] dark:text-[#F2F2EE] dark:hover:bg-[#252522]"
            >
              <Play className="h-3.5 w-3.5" />
            </button>
          )}
          {canRetry && (
            <button
              type="button"
              onClick={() => onRetry(item.id)}
              aria-label={`Retry ${item.name}`}
              title="Retry"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#E6E6E1] text-[#575752] transition-colors hover:bg-[#F4F4F2] hover:text-[#141413] dark:border-[#2E2E2B] dark:text-[#A8A8A0] dark:hover:bg-[#252522] dark:hover:text-[#F2F2EE]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
          {canCancel && (
            <button
              type="button"
              onClick={() => onCancel(item.id)}
              aria-label={`Cancel ${item.name}`}
              title="Cancel"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#E6E6E1] text-[#787872] transition-colors hover:bg-rose-50 hover:text-rose-700 dark:border-[#2E2E2B] dark:text-[#808078] dark:hover:bg-[#2A191B] dark:hover:text-rose-300"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Slim progress bar */}
      <div className="relative mt-4 h-1.5 w-full overflow-hidden rounded-full bg-[#EFEFEC] dark:bg-[#2E2E2B]">
        <div
          className={`relative h-full origin-left overflow-hidden rounded-full transition-transform duration-150 ease-out ${
            item.status === 'completed'
              ? 'bg-emerald-600 dark:bg-emerald-400'
              : item.status === 'failed' || item.status === 'rejected'
                ? 'bg-rose-600 dark:bg-rose-400'
                : item.status === 'paused'
                  ? 'bg-amber-500'
                  : 'bg-[#141413] dark:bg-[#F2F2EE]'
          }`}
          style={{ width: '100%', transform: `scaleX(${pct / 100})` }}
        >
          {isActive && (
            <div className="animate-progress-sheen absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent" />
          )}
        </div>
      </div>

      {/* Calm single-row summary */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
        <span className="whitespace-nowrap font-mono tabular-nums text-[#575752] dark:text-[#A8A8A0]">
          <span className="font-medium text-[#141413] dark:text-[#F2F2EE]">{pct}%</span>
          {' · '}
          {formatBytes(item.transferredBytes)} of {formatBytes(item.size)}
        </span>

        {item.status === 'completed' ? (
          <span className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Done
          </span>
        ) : item.status === 'transferring' ? (
          <span className="whitespace-nowrap font-mono tabular-nums text-[#575752] dark:text-[#A8A8A0]">
            {formatSpeed(item.speedBps)}
            {item.etaSeconds !== null && item.etaSeconds > 0 ? ` · ${formatEta(item.etaSeconds)} left` : ''}
          </span>
        ) : item.status === 'verifying' ? (
          <span className="whitespace-nowrap text-[#575752] dark:text-[#A8A8A0]">Verifying…</span>
        ) : null}
      </div>

      {item.errorMessage && (
        <p className="mt-2.5 text-xs text-rose-700 dark:text-rose-300">{item.errorMessage}</p>
      )}
    </article>
  );
}
