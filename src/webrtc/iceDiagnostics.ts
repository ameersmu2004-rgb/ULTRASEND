import type { ConnectionDiagnostics, ConnectionQuality, ConnectionRoute } from '../types/transfer';

export function createInitialDiagnostics(): ConnectionDiagnostics {
  return {
    iceConnectionState: 'new',
    peerConnectionState: 'new',
    controlChannelState: 'closed',
    dataChannelState: 'closed',
    route: 'unknown',
    localCandidateType: 'Unknown',
    remoteCandidateType: 'Unknown',
    protocol: 'Unknown',
    rttMs: null,
    availableOutgoingBitrateBps: null,
    bytesSent: 0,
    bytesReceived: 0,
    dtlsCipher: null,
    maxMessageSize: null,
    currentChunkSize: 64 * 1024,
    bufferedAmount: 0,
    quality: 'unknown',
    turnConfigured: false,
    turnCredentialType: 'none',
    diagnosticTips: [],
    lastUpdated: null,
  };
}

function humanCandidateType(type: string | undefined): string {
  switch (type) {
    case 'host':
      return 'Local network (host)';
    case 'srflx':
      return 'Direct NAT (STUN)';
    case 'prflx':
      return 'Peer reflexive (direct)';
    case 'relay':
      return 'TURN relay';
    default:
      return 'Unknown';
  }
}

export function classifyConnectionQuality(
  route: ConnectionRoute,
  rttMs: number | null,
  speedBps: number
): ConnectionQuality {
  if (route === 'unknown' && rttMs === null) return 'unknown';
  if (rttMs !== null) {
    if (route === 'direct' && rttMs < 20) return 'excellent';
    if (rttMs < 60 && route === 'direct') return 'good';
    if (rttMs < 140) return 'fair';
    return 'poor';
  }
  if (speedBps > 25 * 1024 * 1024) return 'excellent';
  if (speedBps > 8 * 1024 * 1024) return 'good';
  if (speedBps > 1 * 1024 * 1024) return 'fair';
  return 'poor';
}

export function buildDiagnosticTips(d: ConnectionDiagnostics): string[] {
  const tips: string[] = [];

  if (d.route === 'relayed') {
    tips.push('Traffic is relayed through a TURN server because a direct peer-to-peer path was blocked. Connect both devices to the same Wi-Fi network for faster local speeds.');
  }

  if (d.route === 'direct' && d.localCandidateType.includes('STUN')) {
    tips.push('Devices are connected directly across NAT. If both devices are on the same router, ensure client/AP isolation is disabled for maximum LAN speed.');
  }

  if (d.rttMs !== null && d.rttMs > 120) {
    tips.push('High round-trip latency detected. Weak Wi-Fi signal, cellular hops, or background downloads may limit throughput.');
  }

  if (d.iceConnectionState === 'failed' || d.peerConnectionState === 'failed') {
    tips.push(
      d.turnConfigured
        ? 'ICE negotiation failed. Check corporate firewalls or retry pairing.'
        : 'ICE negotiation failed. Symmetric NAT or strict firewalls require a TURN server configured in server environment variables.'
    );
  }

  if (d.route === 'direct' && d.maxMessageSize !== null && d.maxMessageSize <= 65536) {
    tips.push('This browser pair negotiated a 64 KB SCTP message ceiling. Keeping both browsers updated improves peak throughput.');
  }

  if (tips.length === 0 && d.dataChannelState === 'open' && d.route === 'direct') {
    tips.push('Direct encrypted peer-to-peer path is active with no relay overhead.');
  }

  return tips;
}

/**
 * Parses WebRTC getStats() report without exposing unnecessary private IP addresses.
 */
export async function readPeerDiagnostics(
  pc: RTCPeerConnection,
  base: ConnectionDiagnostics,
  activeSpeedBps: number
): Promise<ConnectionDiagnostics> {
  const report = await pc.getStats();

  let selectedPair: Record<string, unknown> | null = null;
  const candidates = new Map<string, Record<string, unknown>>();
  let dtlsCipher: string | null = base.dtlsCipher;
  let bytesSent = base.bytesSent;
  let bytesReceived = base.bytesReceived;

  report.forEach((stat) => {
    const rec = stat as unknown as Record<string, unknown>;
    if (rec.type === 'local-candidate' || rec.type === 'remote-candidate') {
      candidates.set(String(rec.id), rec);
    } else if (rec.type === 'transport') {
      if (typeof rec.dtlsCipher === 'string') {
        dtlsCipher = rec.dtlsCipher;
      }
      if (typeof rec.selectedCandidatePairId === 'string') {
        const pair = report.get(rec.selectedCandidatePairId) as unknown as Record<string, unknown> | undefined;
        if (pair) selectedPair = pair;
      }
    } else if (rec.type === 'candidate-pair') {
      if (rec.selected === true || (rec.nominated === true && rec.state === 'succeeded')) {
        if (!selectedPair) selectedPair = rec;
      }
    } else if (rec.type === 'data-channel') {
      if (typeof rec.bytesSent === 'number') bytesSent = Math.max(bytesSent, rec.bytesSent);
      if (typeof rec.bytesReceived === 'number') bytesReceived = Math.max(bytesReceived, rec.bytesReceived);
    }
  });

  let route: ConnectionRoute = 'unknown';
  let localCandidateType = 'Unknown';
  let remoteCandidateType = 'Unknown';
  let protocol = 'Unknown';
  let rttMs: number | null = null;
  let availableOutgoingBitrateBps: number | null = null;

  if (selectedPair) {
    const pair = selectedPair as Record<string, unknown>;
    const localCand = typeof pair.localCandidateId === 'string' ? candidates.get(pair.localCandidateId) : undefined;
    const remoteCand = typeof pair.remoteCandidateId === 'string' ? candidates.get(pair.remoteCandidateId) : undefined;

    const localType = typeof localCand?.candidateType === 'string' ? localCand.candidateType : undefined;
    const remoteType = typeof remoteCand?.candidateType === 'string' ? remoteCand.candidateType : undefined;

    localCandidateType = humanCandidateType(localType);
    remoteCandidateType = humanCandidateType(remoteType);

    if (localType === 'relay' || remoteType === 'relay') {
      route = 'relayed';
    } else if (localType || remoteType) {
      route = 'direct';
    }

    if (typeof localCand?.protocol === 'string') {
      protocol = localCand.protocol.toUpperCase();
    }
    if (typeof pair.currentRoundTripTime === 'number' && Number.isFinite(pair.currentRoundTripTime)) {
      rttMs = Math.round(pair.currentRoundTripTime * 1000);
    }
    if (typeof pair.availableOutgoingBitrate === 'number' && Number.isFinite(pair.availableOutgoingBitrate)) {
      availableOutgoingBitrateBps = pair.availableOutgoingBitrate;
    }
    if (typeof pair.bytesSent === 'number') bytesSent = Math.max(bytesSent, pair.bytesSent);
    if (typeof pair.bytesReceived === 'number') bytesReceived = Math.max(bytesReceived, pair.bytesReceived);
  }

  const next: ConnectionDiagnostics = {
    ...base,
    iceConnectionState: pc.iceConnectionState,
    peerConnectionState: pc.connectionState,
    route,
    localCandidateType,
    remoteCandidateType,
    protocol,
    rttMs,
    availableOutgoingBitrateBps,
    bytesSent,
    bytesReceived,
    dtlsCipher,
    maxMessageSize: pc.sctp?.maxMessageSize ?? base.maxMessageSize,
    quality: classifyConnectionQuality(route, rttMs, activeSpeedBps),
    lastUpdated: Date.now(),
  };

  next.diagnosticTips = buildDiagnosticTips(next);
  return next;
}
