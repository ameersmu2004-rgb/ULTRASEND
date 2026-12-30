import { useCallback, useEffect, useRef, useState } from 'react';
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
import { detectLocalDevice, saveDeviceName, type LocalDeviceProfile } from '../utils/device';
import { detectStorageCapabilities } from '../utils/storage';
import { SignalingClient } from '../signaling/signalingClient';
import { createInitialDiagnostics } from '../webrtc/iceDiagnostics';
import { PeerConnectionManager } from '../webrtc/peerConnection';
import { TransferEngine } from '../transfer-engine/transferEngine';
import { clearSessionHistory, loadSessionHistory, saveSessionHistory } from '../services/sessionHistory';

export interface ToastNotification {
  id: number;
  message: string;
  tone: 'info' | 'success' | 'error';
}

export function useUltraSend() {
  const [localDevice, setLocalDevice] = useState<LocalDeviceProfile>(() => detectLocalDevice());
  const [signalingState, setSignalingState] = useState<SignalingState>('disconnected');
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [roomExpiresAt, setRoomExpiresAt] = useState<number | null>(null);
  const [selfPeer, setSelfPeer] = useState<PeerInfo | null>(null);
  const [remotePeer, setRemotePeer] = useState<PeerInfo | null>(null);
  const [channelOpen, setChannelOpen] = useState(false);
  const [pairingError, setPairingError] = useState<string | null>(null);
  const [transfers, setTransfers] = useState<TransferItem[]>([]);
  const [incomingOffers, setIncomingOffers] = useState<IncomingTransferOffer[]>([]);
  const [history, setHistory] = useState<HistoryRecord[]>(() => loadSessionHistory());
  const [diagnostics, setDiagnostics] = useState<ConnectionDiagnostics>(() => createInitialDiagnostics());
  const [storageCaps, setStorageCaps] = useState<StorageCapabilities | null>(null);
  const [toasts, setToasts] = useState<ToastNotification[]>([]);

  const remotePeerRef = useRef<PeerInfo | null>(null);
  const selfPeerRef = useRef<PeerInfo | null>(null);
  const signalingRef = useRef<SignalingClient | null>(null);
  const pcRef = useRef<PeerConnectionManager | null>(null);
  const engineRef = useRef<TransferEngine | null>(null);
  const toastIdRef = useRef(1);

  const pushToast = useCallback((message: string, tone: ToastNotification['tone'] = 'info') => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    remotePeerRef.current = remotePeer;
  }, [remotePeer]);

  useEffect(() => {
    selfPeerRef.current = selfPeer;
  }, [selfPeer]);

  useEffect(() => {
    let active = true;
    void detectStorageCapabilities().then((caps) => {
      if (!active) return;
      setStorageCaps(caps);
      engineRef.current?.setStorageCapabilities(caps);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const signaling = new SignalingClient(detectLocalDevice());
    signalingRef.current = signaling;

    const engine = new TransferEngine({
      sendControl: (msg) => pcRef.current?.sendControl(JSON.stringify(msg)) ?? false,
      getDataChannel: () => pcRef.current?.getDataChannel() ?? null,
      getMaxMessageSize: () => pcRef.current?.getMaxMessageSize() ?? null,
      getPeerName: () => remotePeerRef.current?.name ?? 'Connected Device',
      getRoute: () => pcRef.current?.getDiagnostics().route ?? 'unknown',
      onTransfersChange: (items) => setTransfers(items),
      onIncomingOffer: (offer) => {
        setIncomingOffers((prev) => {
          if (prev.some((o) => o.transferId === offer.transferId)) return prev;
          return [...prev, offer];
        });
        pushToast(`Incoming file: ${offer.name}`, 'info');
      },
      onHistoryAdd: (record) => {
        setHistory((prev) => {
          const next = [record, ...prev.filter((r) => r.id !== record.id)].slice(0, 100);
          saveSessionHistory(next);
          return next;
        });
      },
      onNotify: (msg, tone) => pushToast(msg, tone),
    });
    engineRef.current = engine;

    const pcManager = new PeerConnectionManager(
      false,
      {
        onSignal: (payload) => signaling.sendSignal(remotePeerRef.current?.id, payload),
        onControlMessage: (raw) => engine.handleControlMessage(raw),
        onDataMessage: (buf) => engine.handleDataMessage(buf),
        onDataChannelOpen: () => {
          setChannelOpen(true);
          pushToast('Direct encrypted channel established.', 'success');
        },
        onDataChannelClose: () => {
          setChannelOpen(false);
          engine.handleConnectionLost();
        },
        onDiagnostics: (diag) => setDiagnostics(diag),
        onError: (msg) => pushToast(msg, 'error'),
      },
      () => engine.getActiveSpeedBps(),
      () => engine.getCurrentChunkSize()
    );
    pcRef.current = pcManager;

    // Load server ICE configuration upfront so diagnostics reflect TURN status immediately
    void pcManager.fetchIceConfig();

    const unsubscribe = signaling.on((event) => {
      switch (event.type) {
        case 'state':
          setSignalingState(event.state);
          break;
        case 'room_created':
          setPairingError(null);
          setRoomCode(event.code);
          setRoomExpiresAt(event.expiresAt);
          selfPeerRef.current = event.self;
          remotePeerRef.current = null;
          setSelfPeer(event.self);
          setRemotePeer(null);
          setChannelOpen(false);
          pcManager.setPolite(false);
          break;
        case 'room_joined': {
          setPairingError(null);
          setRoomCode(event.code);
          setRoomExpiresAt(event.expiresAt);
          selfPeerRef.current = event.self;
          setSelfPeer(event.self);
          pcManager.setPolite(event.self.role === 'guest');
          const other = event.peers[0] ?? null;
          remotePeerRef.current = other;
          setRemotePeer(other);
          if (other && !event.reconnected) {
            void pcManager.init(false);
          } else if (other && event.reconnected && !pcManager.isOpen()) {
            pcManager.restartIce();
          }
          break;
        }
        case 'code_refreshed':
          setRoomCode(event.code);
          setRoomExpiresAt(event.expiresAt);
          pushToast('New pairing code generated.', 'info');
          break;
        case 'peer_joined':
          remotePeerRef.current = event.peer;
          setRemotePeer(event.peer);
          pushToast(`${event.peer.name} joined. Connecting directly...`, 'info');
          if (selfPeerRef.current?.role === 'host') {
            void pcManager.init(true);
          }
          break;
        case 'peer_reconnected':
          remotePeerRef.current = event.peer;
          setRemotePeer(event.peer);
          pushToast(`${event.peer.name} reconnected.`, 'success');
          if (selfPeerRef.current?.role === 'host') {
            void pcManager.init(true);
          }
          break;
        case 'peer_updated':
          remotePeerRef.current = event.peer;
          setRemotePeer(event.peer);
          break;
        case 'peer_disconnected':
          setChannelOpen(false);
          engine.handleConnectionLost();
          pushToast('Peer temporarily disconnected. Holding session for reconnect.', 'info');
          break;
        case 'peer_left':
          remotePeerRef.current = null;
          setRemotePeer(null);
          setChannelOpen(false);
          engine.handleConnectionLost();
          pcManager.close();
          pushToast('Connected device left the session.', 'info');
          break;
        case 'room_left':
          remotePeerRef.current = null;
          setRoomCode(null);
          setRoomExpiresAt(null);
          setRemotePeer(null);
          setChannelOpen(false);
          pcManager.close();
          break;
        case 'room_expired':
          remotePeerRef.current = null;
          setRoomCode(null);
          setRoomExpiresAt(null);
          setRemotePeer(null);
          setChannelOpen(false);
          pcManager.close();
          setPairingError('This pairing session expired. Generate a new code to continue.');
          break;
        case 'signal':
          void pcManager.handleSignal(event.payload);
          break;
        case 'error':
          setPairingError(event.message);
          pushToast(event.message, 'error');
          break;
      }
    });

    return () => {
      unsubscribe();
      engine.dispose();
      pcManager.close();
      signaling.close();
    };
  }, [pushToast]);

  const createRoom = useCallback(async () => {
    setPairingError(null);
    try {
      await signalingRef.current?.createRoom();
    } catch (err) {
      setPairingError(err instanceof Error ? err.message : 'Unable to start pairing room.');
    }
  }, []);

  const joinRoom = useCallback(async (code: string) => {
    const digits = code.replace(/\D/g, '');
    if (digits.length !== 6) {
      setPairingError('Please enter a 6-digit pairing code.');
      return;
    }
    setPairingError(null);
    try {
      await signalingRef.current?.joinRoom(digits);
    } catch (err) {
      setPairingError(err instanceof Error ? err.message : 'Unable to join pairing room.');
    }
  }, []);

  const refreshCode = useCallback(() => {
    signalingRef.current?.refreshCode();
  }, []);

  const leaveRoom = useCallback(() => {
    signalingRef.current?.leaveRoom();
    setRoomCode(null);
    setRoomExpiresAt(null);
    setRemotePeer(null);
    setChannelOpen(false);
    setPairingError(null);
    pcRef.current?.close();
  }, []);

  const updateDeviceName = useCallback((name: string) => {
    const trimmed = name.trim().slice(0, 48);
    if (!trimmed) return;
    saveDeviceName(trimmed);
    setLocalDevice((prev) => {
      const next = { ...prev, name: trimmed };
      signalingRef.current?.updateProfile(next);
      return next;
    });
  }, []);

  const sendFiles = useCallback((files: File[]) => {
    if (!files.length) return;
    if (!channelOpen) {
      pushToast('Connect a second device before sending files.', 'error');
      return;
    }
    engineRef.current?.enqueueFiles(files);
  }, [channelOpen, pushToast]);

  const acceptOffer = useCallback(async (transferId: string, strategy?: WriterStrategy) => {
    setIncomingOffers((prev) => prev.filter((o) => o.transferId !== transferId));
    await engineRef.current?.acceptIncomingOffer(transferId, strategy);
  }, []);

  const rejectOffer = useCallback((transferId: string) => {
    setIncomingOffers((prev) => prev.filter((o) => o.transferId !== transferId));
    engineRef.current?.rejectIncomingOffer(transferId);
  }, []);

  const pauseTransfer = useCallback((id: string) => engineRef.current?.pauseTransfer(id), []);
  const resumeTransfer = useCallback((id: string) => engineRef.current?.resumeTransfer(id), []);
  const cancelTransfer = useCallback((id: string) => engineRef.current?.cancelTransfer(id), []);
  const retryTransfer = useCallback((id: string) => engineRef.current?.retryTransfer(id), []);
  const clearCompletedTransfers = useCallback(() => engineRef.current?.clearCompleted(), []);
  const runDiagnostics = useCallback(async () => {
    return (await pcRef.current?.pollStats()) ?? null;
  }, []);
  const reconnectPeer = useCallback(() => {
    if (pcRef.current) {
      pcRef.current.restartIce();
      pushToast('Refreshing peer-to-peer route...', 'info');
    }
  }, [pushToast]);

  const clearHistory = useCallback(() => {
    clearSessionHistory();
    setHistory([]);
    pushToast('Session history cleared.', 'info');
  }, [pushToast]);

  return {
    localDevice,
    updateDeviceName,
    signalingState,
    roomCode,
    roomExpiresAt,
    selfPeer,
    remotePeer,
    channelOpen,
    pairingError,
    setPairingError,
    transfers,
    incomingOffers,
    history,
    diagnostics,
    storageCaps,
    toasts,
    dismissToast,
    createRoom,
    joinRoom,
    refreshCode,
    leaveRoom,
    sendFiles,
    acceptOffer,
    rejectOffer,
    pauseTransfer,
    resumeTransfer,
    cancelTransfer,
    retryTransfer,
    clearCompletedTransfers,
    runDiagnostics,
    reconnectPeer,
    clearHistory,
  };
}
