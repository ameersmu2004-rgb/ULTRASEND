import { ChevronDown, ChevronUp, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import type { ConnectionDiagnostics, StorageCapabilities } from '../types/transfer';
import { formatBytes } from '../utils/format';

interface DiagnosticsPanelProps {
  diagnostics: ConnectionDiagnostics;
  storageCaps: StorageCapabilities | null;
  onRunDiagnostics: () => Promise<ConnectionDiagnostics | null>;
  onReconnect: () => void;
}

export function DiagnosticsPanel({
  diagnostics,
  storageCaps,
  onRunDiagnostics,
  onReconnect,
}: DiagnosticsPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [running, setRunning] = useState(false);

  const handleRun = async () => {
    setRunning(true);
    try {
      await onRunDiagnostics();
    } finally {
      setRunning(false);
    }
  };

  const routeLabel =
    diagnostics.route === 'direct'
      ? 'Direct'
      : diagnostics.route === 'relayed'
        ? 'Relay server'
        : 'Not connected';

  return (
    <section
      aria-label="Connection details"
      className="rounded-xl border border-[#E6E6E1] bg-transparent dark:border-[#2E2E2B]"
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="flex w-full cursor-pointer items-center justify-between gap-4 px-4 py-3 text-left text-xs text-[#787872] transition-colors hover:text-[#141413] dark:text-[#808078] dark:hover:text-[#F2F2EE]"
      >
        <span>Connection details</span>
        {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
      </button>

      {expanded && (
        <div className="space-y-4 border-t border-[#E6E6E1] px-4 pt-4 pb-4 dark:border-[#2E2E2B]">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-xs sm:grid-cols-3">
            <div>
              <dt className="text-[11px] text-[#787872] dark:text-[#808078]">Connection</dt>
              <dd className="mt-0.5 font-medium text-[#141413] dark:text-[#F2F2EE]">{routeLabel}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-[#787872] dark:text-[#808078]">Quality</dt>
              <dd className="mt-0.5 font-medium capitalize text-[#141413] dark:text-[#F2F2EE]">
                {diagnostics.quality === 'unknown' ? 'Waiting' : diagnostics.quality}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[#787872] dark:text-[#808078]">Latency</dt>
              <dd className="mt-0.5 font-mono tabular-nums text-[#141413] dark:text-[#F2F2EE]">
                {diagnostics.rttMs !== null ? `${diagnostics.rttMs} ms` : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[#787872] dark:text-[#808078]">Fallback relay</dt>
              <dd className="mt-0.5 text-[#141413] dark:text-[#F2F2EE]">
                {diagnostics.turnConfigured ? 'Enabled' : 'Same network / direct'}
              </dd>
            </div>
            {storageCaps && storageCaps.availableBytes !== null && (
              <div>
                <dt className="text-[11px] text-[#787872] dark:text-[#808078]">Free browser space</dt>
                <dd className="mt-0.5 font-mono tabular-nums text-[#141413] dark:text-[#F2F2EE]">
                  {formatBytes(storageCaps.availableBytes)}
                </dd>
              </div>
            )}
          </dl>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleRun()}
              disabled={running}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E6E6E1] bg-white px-3 py-1.5 text-xs font-medium text-[#141413] transition-colors hover:bg-[#F4F4F2] disabled:opacity-50 dark:border-[#2E2E2B] dark:bg-[#252522] dark:text-[#F2F2EE] dark:hover:bg-[#2E2E2B]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${running ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {diagnostics.peerConnectionState !== 'new' && (
              <button
                type="button"
                onClick={onReconnect}
                className="cursor-pointer rounded-lg border border-[#E6E6E1] bg-white px-3 py-1.5 text-xs font-medium text-[#575752] transition-colors hover:bg-[#F4F4F2] hover:text-[#141413] dark:border-[#2E2E2B] dark:bg-[#252522] dark:text-[#A8A8A0] dark:hover:bg-[#2E2E2B] dark:hover:text-[#F2F2EE]"
              >
                Reconnect
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
