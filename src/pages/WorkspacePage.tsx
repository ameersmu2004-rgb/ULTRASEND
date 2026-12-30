import { Trash2 } from 'lucide-react';
import { DiagnosticsPanel } from '../components/DiagnosticsPanel';
import { FileDropZone } from '../components/FileDropZone';
import { HistorySection } from '../components/HistorySection';
import { IncomingTransferModal } from '../components/IncomingTransferModal';
import { PairingPanel } from '../components/PairingPanel';
import { TransferItemRow } from '../components/TransferItemRow';
import type {
  ConnectionDiagnostics,
  HistoryRecord,
  IncomingTransferOffer,
  PeerInfo,
  SignalingState,
  StorageCapabilities,
  TransferItem,
  WriterStrategy,
} from '../types/transfer';
import type { LocalDeviceProfile } from '../utils/device';

interface WorkspacePageProps {
  localDevice: LocalDeviceProfile;
  onUpdateDeviceName: (name: string) => void;
  signalingState: SignalingState;
  roomCode: string | null;
  roomExpiresAt: number | null;
  remotePeer: PeerInfo | null;
  channelOpen: boolean;
  pairingError: string | null;
  transfers: TransferItem[];
  incomingOffers: IncomingTransferOffer[];
  history: HistoryRecord[];
  diagnostics: ConnectionDiagnostics;
  storageCaps: StorageCapabilities | null;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onRefreshCode: () => void;
  onLeaveRoom: () => void;
  onSendFiles: (files: File[]) => void;
  onAcceptOffer: (transferId: string, strategy?: WriterStrategy) => void;
  onRejectOffer: (transferId: string) => void;
  onPauseTransfer: (id: string) => void;
  onResumeTransfer: (id: string) => void;
  onCancelTransfer: (id: string) => void;
  onRetryTransfer: (id: string) => void;
  onClearCompletedTransfers: () => void;
  onRunDiagnostics: () => Promise<ConnectionDiagnostics | null>;
  onReconnect: () => void;
  onClearHistory: () => void;
}

export function WorkspacePage(props: WorkspacePageProps) {
  const hasCompleted = props.transfers.some((t) =>
    ['completed', 'cancelled', 'rejected', 'failed'].includes(t.status)
  );

  const activeOffer = props.incomingOffers[0] ?? null;

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-[#141413] dark:text-[#F2F2EE]">
          Send &amp; receive
        </h1>
        <p className="mt-1 text-sm text-[#575752] dark:text-[#A8A8A0]">
          {props.channelOpen && props.remotePeer
            ? `Connected to ${props.remotePeer.name}`
            : props.remotePeer
              ? `Connecting to ${props.remotePeer.name}…`
              : 'Pair two devices to start sharing files.'}
        </p>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <PairingPanel
            localDevice={props.localDevice}
            onUpdateDeviceName={props.onUpdateDeviceName}
            signalingState={props.signalingState}
            roomCode={props.roomCode}
            roomExpiresAt={props.roomExpiresAt}
            remotePeer={props.remotePeer}
            channelOpen={props.channelOpen}
            pairingError={props.pairingError}
            onCreateRoom={props.onCreateRoom}
            onJoinRoom={props.onJoinRoom}
            onRefreshCode={props.onRefreshCode}
            onLeaveRoom={props.onLeaveRoom}
          />
        </div>

        <div className="space-y-6 lg:col-span-8">
          <FileDropZone
            connected={props.channelOpen}
            peerName={props.remotePeer?.name ?? null}
            onSendFiles={props.onSendFiles}
          />

          {props.transfers.length > 0 && (
            <section aria-label="Transfers" className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#141413] dark:text-[#F2F2EE]">
                  Transfers
                </h2>
                {hasCompleted && (
                  <button
                    type="button"
                    onClick={props.onClearCompletedTransfers}
                    className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[#787872] transition-colors hover:text-[#141413] dark:text-[#808078] dark:hover:text-[#F2F2EE]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear finished
                  </button>
                )}
              </div>

              <div className="space-y-3">
                {props.transfers.map((item) => (
                  <TransferItemRow
                    key={item.id}
                    item={item}
                    onPause={props.onPauseTransfer}
                    onResume={props.onResumeTransfer}
                    onCancel={props.onCancelTransfer}
                    onRetry={props.onRetryTransfer}
                  />
                ))}
              </div>
            </section>
          )}

          <HistorySection history={props.history} onClearAll={props.onClearHistory} />

          <DiagnosticsPanel
            diagnostics={props.diagnostics}
            storageCaps={props.storageCaps}
            onRunDiagnostics={props.onRunDiagnostics}
            onReconnect={props.onReconnect}
          />
        </div>
      </div>

      {activeOffer && (
        <IncomingTransferModal
          offer={activeOffer}
          storageCaps={props.storageCaps}
          onAccept={props.onAcceptOffer}
          onReject={props.onRejectOffer}
        />
      )}
    </main>
  );
}
