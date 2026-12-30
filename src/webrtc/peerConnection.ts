import { getRuntimeEndpointEnv, resolveApiBaseUrl } from '../config/endpoints';
import type { ConnectionDiagnostics } from '../types/transfer';
import type { SignalPayload } from '../signaling/signalingClient';
import { createInitialDiagnostics, readPeerDiagnostics } from './iceDiagnostics';

export interface IceConfigResponse {
  iceServers: RTCIceServer[];
  turnConfigured: boolean;
  turnCredentialType: 'ephemeral-hmac' | 'static' | 'none';
  credentialTtlSec: number | null;
}

export interface PeerConnectionCallbacks {
  onSignal: (payload: SignalPayload) => void;
  onControlMessage: (raw: string) => void;
  onDataMessage: (data: ArrayBuffer) => void;
  onDataChannelOpen: () => void;
  onDataChannelClose: () => void;
  onDiagnostics: (diagnostics: ConnectionDiagnostics) => void;
  onError: (message: string) => void;
}

const DEFAULT_FALLBACK_ICE: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

export class PeerConnectionManager {
  private pc: RTCPeerConnection | null = null;
  private initPromise: Promise<void> | null = null;
  private signalQueue: Promise<void> = Promise.resolve();
  private controlChannel: RTCDataChannel | null = null;
  private dataChannel: RTCDataChannel | null = null;
  private polite: boolean;
  private makingOffer = false;
  private ignoreOffer = false;
  private pendingCandidates: RTCIceCandidateInit[] = [];
  private iceConfig: IceConfigResponse = {
    iceServers: DEFAULT_FALLBACK_ICE,
    turnConfigured: false,
    turnCredentialType: 'none',
    credentialTtlSec: null,
  };
  private diagnostics: ConnectionDiagnostics = createInitialDiagnostics();
  private statsTimer: number | null = null;
  private callbacks: PeerConnectionCallbacks;
  private activeSpeedGetter: () => number;
  private chunkSizeGetter: () => number;

  constructor(
    polite: boolean,
    callbacks: PeerConnectionCallbacks,
    activeSpeedGetter: () => number,
    chunkSizeGetter: () => number
  ) {
    this.polite = polite;
    this.callbacks = callbacks;
    this.activeSpeedGetter = activeSpeedGetter;
    this.chunkSizeGetter = chunkSizeGetter;
  }

  setPolite(polite: boolean): void {
    this.polite = polite;
  }

  async fetchIceConfig(): Promise<IceConfigResponse> {
    try {
      const apiBase = resolveApiBaseUrl(window.location, getRuntimeEndpointEnv());
      const res = await fetch(`${apiBase}/api/ice-config`, { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as IceConfigResponse;
        this.iceConfig = data;
      }
    } catch {
      // Fallback to public STUN servers when offline/unreachable
    }
    this.diagnostics = {
      ...this.diagnostics,
      turnConfigured: this.iceConfig.turnConfigured,
      turnCredentialType: this.iceConfig.turnCredentialType,
    };
    this.callbacks.onDiagnostics(this.diagnostics);
    return this.iceConfig;
  }

  init(initiator: boolean): Promise<void> {
    if (this.initPromise) {
      return this.initPromise;
    }
    if (this.pc && this.pc.connectionState !== 'closed' && this.pc.connectionState !== 'failed') {
      return Promise.resolve();
    }

    const promise = (async () => {
      this.closeInternal();
      await this.fetchIceConfig();

      const pc = new RTCPeerConnection({
        iceServers: this.iceConfig.iceServers,
        iceCandidatePoolSize: 4,
      });
      this.pc = pc;

      pc.onicecandidate = ({ candidate }) => {
        this.callbacks.onSignal({
          kind: 'ice',
          candidate: candidate ? candidate.toJSON() : null,
        });
      };

      pc.onnegotiationneeded = async () => {
        try {
          this.makingOffer = true;
          await pc.setLocalDescription();
          if (pc.localDescription) {
            this.callbacks.onSignal({ kind: 'offer', sdp: pc.localDescription.toJSON() });
          }
        } catch (err) {
          this.callbacks.onError(err instanceof Error ? err.message : 'Negotiation failed.');
        } finally {
          this.makingOffer = false;
        }
      };

      pc.oniceconnectionstatechange = () => {
        this.diagnostics = {
          ...this.diagnostics,
          iceConnectionState: pc.iceConnectionState,
        };
        this.callbacks.onDiagnostics(this.diagnostics);
        if (pc.iceConnectionState === 'failed') {
          this.restartIce();
        }
      };

      pc.onconnectionstatechange = () => {
        this.diagnostics = {
          ...this.diagnostics,
          peerConnectionState: pc.connectionState,
        };
        this.callbacks.onDiagnostics(this.diagnostics);
        if (pc.connectionState === 'connected') {
          void this.pollStats();
        }
      };

      pc.ondatachannel = (event) => {
        this.attachChannel(event.channel);
      };

      if (initiator) {
        const ctrl = pc.createDataChannel('ultrasend-control', { ordered: true });
        const data = pc.createDataChannel('ultrasend-data', { ordered: true });
        this.attachChannel(ctrl);
        this.attachChannel(data);
      }

      this.startStatsPolling();
    })();

    this.initPromise = promise.finally(() => {
      this.initPromise = null;
    });
    return this.initPromise;
  }

  private attachChannel(channel: RTCDataChannel): void {
    if (channel.label === 'ultrasend-control') {
      this.controlChannel = channel;
      channel.onopen = () => {
        this.updateChannelStates();
        this.maybeNotifyReady();
      };
      channel.onclose = () => {
        this.updateChannelStates();
        this.callbacks.onDataChannelClose();
      };
      channel.onerror = () => {
        this.callbacks.onError('Control DataChannel encountered an error.');
      };
      channel.onmessage = (event) => {
        if (typeof event.data === 'string') {
          this.callbacks.onControlMessage(event.data);
        }
      };
    } else if (channel.label === 'ultrasend-data') {
      this.dataChannel = channel;
      channel.binaryType = 'arraybuffer';
      channel.onopen = () => {
        this.updateChannelStates();
        this.maybeNotifyReady();
      };
      channel.onclose = () => {
        this.updateChannelStates();
        this.callbacks.onDataChannelClose();
      };
      channel.onerror = () => {
        this.callbacks.onError('Data transfer channel encountered an error.');
      };
      channel.onmessage = (event) => {
        if (event.data instanceof ArrayBuffer) {
          this.callbacks.onDataMessage(event.data);
        } else if (event.data instanceof Blob) {
          void event.data.arrayBuffer().then((buf) => this.callbacks.onDataMessage(buf));
        }
      };
    }
    this.updateChannelStates();
  }

  private maybeNotifyReady(): void {
    if (this.controlChannel?.readyState === 'open' && this.dataChannel?.readyState === 'open') {
      void this.pollStats();
      this.callbacks.onDataChannelOpen();
    }
  }

  private updateChannelStates(): void {
    this.diagnostics = {
      ...this.diagnostics,
      controlChannelState: this.controlChannel?.readyState ?? 'closed',
      dataChannelState: this.dataChannel?.readyState ?? 'closed',
      maxMessageSize: this.pc?.sctp?.maxMessageSize ?? this.diagnostics.maxMessageSize,
      bufferedAmount: this.dataChannel?.bufferedAmount ?? 0,
      currentChunkSize: this.chunkSizeGetter(),
    };
    this.callbacks.onDiagnostics(this.diagnostics);
  }

  handleSignal(payload: SignalPayload): Promise<void> {
    this.signalQueue = this.signalQueue
      .then(() => this.processSignal(payload))
      .catch(() => undefined);
    return this.signalQueue;
  }

  private async processSignal(payload: SignalPayload): Promise<void> {
    if (this.initPromise) {
      await this.initPromise;
    }
    if (!this.pc) {
      await this.init(false);
    }
    const pc = this.pc;
    if (!pc) return;

    try {
      if (payload.kind === 'offer' && payload.sdp) {
        const offerCollision = this.makingOffer || pc.signalingState !== 'stable';
        this.ignoreOffer = !this.polite && offerCollision;
        if (this.ignoreOffer) return;

        await pc.setRemoteDescription(payload.sdp);
        await this.flushCandidates();
        await pc.setLocalDescription();
        if (pc.localDescription) {
          this.callbacks.onSignal({ kind: 'answer', sdp: pc.localDescription.toJSON() });
        }
      } else if (payload.kind === 'answer' && payload.sdp) {
        if (pc.signalingState === 'have-local-offer') {
          await pc.setRemoteDescription(payload.sdp);
          await this.flushCandidates();
        }
      } else if (payload.kind === 'ice') {
        if (this.ignoreOffer) return;
        if (!payload.candidate) return;
        if (pc.remoteDescription) {
          await pc.addIceCandidate(payload.candidate);
        } else {
          this.pendingCandidates.push(payload.candidate);
        }
      }
    } catch (err) {
      if (!this.ignoreOffer) {
        this.callbacks.onError(err instanceof Error ? err.message : 'Failed to process connection signal.');
      }
    }
  }

  private async flushCandidates(): Promise<void> {
    if (!this.pc) return;
    while (this.pendingCandidates.length > 0) {
      const cand = this.pendingCandidates.shift();
      if (cand) {
        try {
          await this.pc.addIceCandidate(cand);
        } catch {
          // Ignore stale candidates
        }
      }
    }
  }

  restartIce(): void {
    if (!this.pc || this.pc.connectionState === 'closed') return;
    try {
      this.pc.restartIce();
    } catch {
      // Some browsers restrict restartIce during unstable states
    }
  }

  sendControl(data: string): boolean {
    if (this.controlChannel?.readyState !== 'open') return false;
    this.controlChannel.send(data);
    return true;
  }

  getDataChannel(): RTCDataChannel | null {
    return this.dataChannel;
  }

  getMaxMessageSize(): number | null {
    return this.pc?.sctp?.maxMessageSize ?? null;
  }

  isOpen(): boolean {
    return this.controlChannel?.readyState === 'open' && this.dataChannel?.readyState === 'open';
  }

  getDiagnostics(): ConnectionDiagnostics {
    return this.diagnostics;
  }

  private startStatsPolling(): void {
    this.stopStatsPolling();
    this.statsTimer = window.setInterval(() => {
      void this.pollStats();
    }, 1500);
  }

  private stopStatsPolling(): void {
    if (this.statsTimer !== null) {
      window.clearInterval(this.statsTimer);
      this.statsTimer = null;
    }
  }

  async pollStats(): Promise<ConnectionDiagnostics | null> {
    if (!this.pc) return null;
    try {
      const base: ConnectionDiagnostics = {
        ...this.diagnostics,
        controlChannelState: this.controlChannel?.readyState ?? 'closed',
        dataChannelState: this.dataChannel?.readyState ?? 'closed',
        bufferedAmount: this.dataChannel?.bufferedAmount ?? 0,
        currentChunkSize: this.chunkSizeGetter(),
      };
      const updated = await readPeerDiagnostics(this.pc, base, this.activeSpeedGetter());
      this.diagnostics = updated;
      this.callbacks.onDiagnostics(updated);
      return updated;
    } catch {
      return null;
    }
  }

  close(): void {
    this.initPromise = null;
    this.closeInternal();
  }

  private closeInternal(): void {
    this.stopStatsPolling();
    this.pendingCandidates = [];
    if (this.controlChannel) {
      this.controlChannel.onopen = null;
      this.controlChannel.onclose = null;
      this.controlChannel.onmessage = null;
      this.controlChannel.close();
      this.controlChannel = null;
    }
    if (this.dataChannel) {
      this.dataChannel.onopen = null;
      this.dataChannel.onclose = null;
      this.dataChannel.onmessage = null;
      this.dataChannel.close();
      this.dataChannel = null;
    }
    if (this.pc) {
      this.pc.onicecandidate = null;
      this.pc.onnegotiationneeded = null;
      this.pc.oniceconnectionstatechange = null;
      this.pc.onconnectionstatechange = null;
      this.pc.ondatachannel = null;
      this.pc.close();
      this.pc = null;
    }
    this.diagnostics = {
      ...createInitialDiagnostics(),
      turnConfigured: this.iceConfig.turnConfigured,
      turnCredentialType: this.iceConfig.turnCredentialType,
    };
    this.callbacks.onDiagnostics(this.diagnostics);
  }
}
