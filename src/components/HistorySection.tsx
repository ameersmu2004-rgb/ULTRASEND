import { ArrowDownLeft, ArrowUpRight, CheckCircle2, Trash2 } from 'lucide-react';
import type { HistoryRecord } from '../types/transfer';
import { formatBytes, formatTimestamp } from '../utils/format';

interface HistorySectionProps {
  history: HistoryRecord[];
  onClearAll: () => void;
}

export function HistorySection({ history, onClearAll }: HistorySectionProps) {
  if (history.length === 0) return null;

  return (
    <section
      aria-label="Recent transfers"
      className="rounded-2xl border border-[#E6E6E1] bg-white p-5 sm:p-6 dark:border-[#2E2E2B] dark:bg-[#1C1C1A]"
    >
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-sm font-semibold text-[#141413] dark:text-[#F2F2EE]">
          Recent
        </h2>
        <button
          type="button"
          onClick={onClearAll}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-[#787872] transition-colors hover:bg-[#F4F4F2] hover:text-[#141413] dark:text-[#808078] dark:hover:bg-[#252522] dark:hover:text-[#F2F2EE]"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Clear
        </button>
      </div>

      <ul className="mt-3 divide-y divide-[#E6E6E1] dark:divide-[#2E2E2B]">
        {history.map((record) => (
          <li
            key={record.id}
            className="flex items-center justify-between gap-3 py-3 text-xs"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              {record.direction === 'send' ? (
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#787872] dark:text-[#808078]" />
              ) : (
                <ArrowDownLeft className="h-3.5 w-3.5 shrink-0 text-[#141413] dark:text-[#F2F2EE]" />
              )}
              <div className="min-w-0">
                <p className="truncate font-medium text-[#141413] dark:text-[#F2F2EE]">
                  {record.name}
                </p>
                <p className="mt-0.5 text-[11px] text-[#787872] dark:text-[#808078]">
                  {record.peerName} · {formatBytes(record.size)} · {formatTimestamp(record.timestamp)}
                </p>
              </div>
            </div>

            <span className="inline-flex shrink-0 items-center gap-1 capitalize text-[#575752] dark:text-[#A8A8A0]">
              {record.status === 'completed' && (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
              )}
              {record.status}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
