import {
  Check,
  Copy,
  Laptop,
  Link2,
  LogOut,
  Pencil,
  RefreshCw,
  Smartphone,
  Tablet,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState, type FormEvent } from 'react';
import type { PeerInfo, SignalingState } from '../types/transfer';
import type { LocalDeviceProfile } from '../utils/device';
import { formatDurationRemaining, formatPairingCode, isValidSafeShareUrl } from '../utils/format';

interface PairingPanelProps {
  localDevice: LocalDeviceProfile;
  onUpdateDeviceName: (name: string) => void;
  signalingState: SignalingState;
  roomCode: string | null;
  roomExpiresAt: number | null;
  remotePeer: PeerInfo | null;
  channelOpen: boolean;
  pairingError: string | null;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onRefreshCode: () => void;
  onLeaveRoom: () => void;
}

function DeviceGlyph({ type }: { type: 'mobile' | 'desktop' | 'tablet' }) {
  if (type === 'mobile') return <Smartphone className="h-5 w-5 stroke-[1.6]" />;
  if (type === 'tablet') return <Tablet className="h-5 w-5 stroke-[1.6]" />;
  return <Laptop className="h-5 w-5 stroke-[1.6]" />;
}

export function PairingPanel({
  localDevice,
  onUpdateDeviceName,
  signalingState,
  roomCode,
  roomExpiresAt,
  remotePeer,
  channelOpen,
  pairingError,
  onCreateRoom,
  onJoinRoom,
  onRefreshCode,
  onLeaveRoom,
}: PairingPanelProps) {
  const [joinInput, setJoinInput] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<'code' | 'link' | null>(null);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(localDevice.name);
  const [countdown, setCountdown] = useState('');
  const [pairTab, setPairTab] = useState<'receive' | 'join'>('receive');

  const shareUrl = roomCode
    ? `${window.location.origin}/?join=${encodeURIComponent(roomCode)}`
    : '';

  useEffect(() => {
    setNameDraft(localDevice.name);
  }, [localDevice.name]);

  useEffect(() => {
    if (!roomExpiresAt) {
      setCountdown('');
      return;
    }
    const update = () => setCountdown(formatDurationRemaining(roomExpiresAt));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [roomExpiresAt]);

  useEffect(() => {
    if (!roomCode || !isValidSafeShareUrl(shareUrl)) {
      setQrDataUrl(null);
      return;
    }
    let active = true;
    void QRCode.toDataURL(shareUrl, {
      width: 240,
      margin: 1,
      color: { dark: '#141413', light: '#FFFFFF' },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [roomCode, shareUrl]);

  const copyText = async (value: string, field: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Clipboard API may be blocked in restricted contexts
    }
  };

  const handleJoinSubmit = (e: FormEvent) => {
    e.preventDefault();
    onJoinRoom(joinInput);
  };

  const handleNameSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (nameDraft.trim()) {
      onUpdateDeviceName(nameDraft.trim());
    }
    setEditingName(false);
  };

  const localSubtitle =
    signalingState === 'reconnecting'
      ? 'Reconnecting…'
      : signalingState === 'error'
        ? 'Connection unavailable'
        : 'This device';

  return (
    <section
      aria-label="Device pairing"
      className="rounded-2xl border border-[#E6E6E1] bg-white p-5 sm:p-6 dark:border-[#2E2E2B] dark:bg-[#1C1C1A]"
    >
      {/* Local device identity */}
      <div className="flex items-start justify-between gap-3 border-b border-[#E6E6E1] pb-4 dark:border-[#2E2E2B]">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F4F4F2] text-[#141413] dark:bg-[#252522] dark:text-[#F2F2EE]">
            <DeviceGlyph type={localDevice.deviceType} />
          </div>
          <div className="min-w-0 flex-1">
            {editingName ? (
              <form onSubmit={handleNameSubmit} className="flex items-center gap-2">
                <label htmlFor="device-name-input" className="sr-only">
                  Device name
                </label>
                <input
                  id="device-name-input"
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  maxLength={48}
                  autoFocus
                  className="w-full rounded-md border border-[#D4D4CE] bg-white px-2.5 py-1 text-sm text-[#141413] focus:border-[#141413] focus:outline-none dark:border-[#40403C] dark:bg-[#141413] dark:text-[#F2F2EE] dark:focus:border-[#F2F2EE]"
                />
                <button
                  type="submit"
                  className="cursor-pointer rounded-md bg-[#141413] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#2C2C29] dark:bg-[#F2F2EE] dark:text-[#141413] dark:hover:bg-[#E0E0DA]"
                >
                  Save
                </button>
              </form>
            ) : (
              <div className="flex items-center gap-1.5">
                <h2 className="truncate text-sm font-semibold text-[#141413] dark:text-[#F2F2EE]">
                  {localDevice.name}
                </h2>
                <button
                  type="button"
                  onClick={() => setEditingName(true)}
                  aria-label="Edit device name"
                  className="shrink-0 cursor-pointer rounded p-1 text-[#787872] transition-colors hover:bg-[#F4F4F2] hover:text-[#141413] dark:text-[#808078] dark:hover:bg-[#252522] dark:hover:text-[#F2F2EE]"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            <p className="text-xs text-[#787872] dark:text-[#808078]">{localSubtitle}</p>
          </div>
        </div>

        {roomCode && (
          <button
            type="button"
            onClick={onLeaveRoom}
            aria-label="Leave pairing room"
            title="Disconnect"
            className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#575752] transition-colors hover:bg-[#F4F4F2] hover:text-[#141413] dark:text-[#A8A8A0] dark:hover:bg-[#252522] dark:hover:text-[#F2F2EE]"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Disconnect</span>
          </button>
        )}
      </div>

      {/* Connected peer */}
      {remotePeer ? (
        <div className="mt-5">
          <div className="flex items-center gap-3.5 rounded-xl bg-[#F4F4F2] p-4 dark:bg-[#252522]">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-[#141413] dark:bg-[#1C1C1A] dark:text-[#F2F2EE]">
              <DeviceGlyph type={remotePeer.deviceType} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-[#141413] dark:text-[#F2F2EE]">
                {remotePeer.name}
              </p>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[#575752] dark:text-[#A8A8A0]">
                <span
                  className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${
                    channelOpen ? 'bg-emerald-600 dark:bg-emerald-400' : 'bg-amber-500'
                  }`}
                />
                <span className="truncate">
                  {channelOpen ? 'Connected' : 'Connecting…'}
                </span>
              </p>
            </div>
          </div>

          {roomCode && (
            <p className="mt-3 text-center font-mono text-xs tabular-nums text-[#787872] dark:text-[#808078]">
              Room {formatPairingCode(roomCode)}
            </p>
          )}
        </div>
      ) : (
        <div className="mt-5 space-y-5">
          <div
            role="tablist"
            aria-label="Pairing method"
            className="grid grid-cols-2 gap-1 rounded-lg bg-[#F4F4F2] p-1 dark:bg-[#252522]"
          >
            <button
              role="tab"
              type="button"
              aria-selected={pairTab === 'receive'}
              onClick={() => setPairTab('receive')}
              className={`cursor-pointer rounded-md px-3 py-2 text-xs font-medium transition-colors ${
                pairTab === 'receive'
                  ? 'bg-white text-[#141413] shadow-xs dark:bg-[#141413] dark:text-[#F2F2EE]'
                  : 'text-[#575752] hover:text-[#141413] dark:text-[#A8A8A0] dark:hover:text-[#F2F2EE]'
              }`}
            >
              Show code
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={pairTab === 'join'}
              onClick={() => setPairTab('join')}
              className={`cursor-pointer rounded-md px-3 py-2 text-xs font-medium transition-colors ${
                pairTab === 'join'
                  ? 'bg-white text-[#141413] shadow-xs dark:bg-[#141413] dark:text-[#F2F2EE]'
                  : 'text-[#575752] hover:text-[#141413] dark:text-[#A8A8A0] dark:hover:text-[#F2F2EE]'
              }`}
            >
              Enter code
            </button>
          </div>

          {pairTab === 'receive' ? (
            roomCode ? (
              <div className="space-y-4">
                <div className="flex flex-col items-center rounded-xl bg-[#F4F4F2] p-5 text-center dark:bg-[#252522]">
                  {qrDataUrl && (
                    <div className="rounded-xl border border-[#E6E6E1] bg-white p-2.5 dark:border-[#2E2E2B]">
                      <img
                        src={qrDataUrl}
                        alt={`QR code to pair with code ${roomCode}`}
                        className="h-40 w-40 object-contain"
                      />
                    </div>
                  )}

                  <p className="mt-4 text-xs text-[#575752] dark:text-[#A8A8A0]">
                    Scan on another device or type this code
                  </p>
                  <p
                    data-testid="pairing-code"
                    className="mt-1 font-mono text-3xl font-semibold tracking-wider tabular-nums text-[#141413] dark:text-[#F2F2EE]"
                  >
                    {formatPairingCode(roomCode)}
                  </p>
                  {countdown && (
                    <p className="mt-1 font-mono text-[11px] tabular-nums text-[#787872] dark:text-[#808078]">
                      Expires in {countdown}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void copyText(roomCode, 'code')}
                    className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#E6E6E1] bg-white px-3 py-2.5 text-xs font-medium text-[#141413] transition-colors hover:bg-[#F4F4F2] dark:border-[#2E2E2B] dark:bg-[#252522] dark:text-[#F2F2EE] dark:hover:bg-[#2E2E2B]"
                  >
                    {copiedField === 'code' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedField === 'code' ? 'Copied' : 'Copy code'}
                  </button>

                  <button
                    type="button"
                    onClick={() => void copyText(shareUrl, 'link')}
                    className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#E6E6E1] bg-white px-3 py-2.5 text-xs font-medium text-[#141413] transition-colors hover:bg-[#F4F4F2] dark:border-[#2E2E2B] dark:bg-[#252522] dark:text-[#F2F2EE] dark:hover:bg-[#2E2E2B]"
                  >
                    {copiedField === 'link' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                    ) : (
                      <Link2 className="h-3.5 w-3.5" />
                    )}
                    {copiedField === 'link' ? 'Copied' : 'Copy link'}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onRefreshCode}
                  className="flex w-full cursor-pointer items-center justify-center gap-1.5 py-1.5 text-xs text-[#787872] transition-colors hover:text-[#141413] dark:text-[#808078] dark:hover:text-[#F2F2EE]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  New code
                </button>
              </div>
            ) : (
              <div className="space-y-4 rounded-xl bg-[#F4F4F2] p-6 text-center dark:bg-[#252522]">
                <p className="text-sm text-[#575752] dark:text-[#A8A8A0]">
                  Get a QR code and 6-digit code to pair your other device.
                </p>
                <button
                  type="button"
                  onClick={onCreateRoom}
                  className="w-full cursor-pointer rounded-lg bg-[#141413] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#2C2C29] dark:bg-[#F2F2EE] dark:text-[#141413] dark:hover:bg-[#E0E0DA]"
                >
                  Get pairing code
                </button>
              </div>
            )
          ) : (
            <form onSubmit={handleJoinSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="join-code-input"
                  className="block text-xs font-medium text-[#575752] dark:text-[#A8A8A0]"
                >
                  Enter the 6-digit code
                </label>
                <input
                  id="join-code-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="482 910"
                  value={joinInput}
                  onChange={(e) => setJoinInput(e.target.value.replace(/[^\d\s]/g, '').slice(0, 7))}
                  className="mt-1.5 w-full rounded-xl border border-[#D4D4CE] bg-white px-4 py-3 text-center font-mono text-2xl font-semibold tracking-[0.2em] tabular-nums text-[#141413] placeholder:text-[#A8A8A0] focus:border-[#141413] focus:outline-none dark:border-[#40403C] dark:bg-[#141413] dark:text-[#F2F2EE] dark:placeholder:text-[#575752] dark:focus:border-[#F2F2EE]"
                />
              </div>
              <button
                type="submit"
                disabled={joinInput.replace(/\D/g, '').length !== 6}
                className="w-full cursor-pointer rounded-lg bg-[#141413] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#2C2C29] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#F2F2EE] dark:text-[#141413] dark:hover:bg-[#E0E0DA]"
              >
                Connect
              </button>
            </form>
          )}
        </div>
      )}

      {pairingError && (
        <p
          role="alert"
          className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-[#2A191B] dark:text-rose-200"
        >
          {pairingError}
        </p>
      )}
    </section>
  );
}
