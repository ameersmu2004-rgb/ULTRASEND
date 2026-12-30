export type DeviceType = 'mobile' | 'desktop' | 'tablet';

export interface PeerInfo {
  id: string;
  name: string;
  deviceType: DeviceType;
  platform: string;
  role: 'host' | 'guest';
}

export type SignalingState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export type ConnectionRoute = 'unknown' | 'direct' | 'relayed';

export type ConnectionQuality = 'unknown' | 'excellent' | 'good' | 'fair' | 'poor';

export interface ConnectionDiagnostics {
  iceConnectionState: RTCIceConnectionState | 'new';
  peerConnectionState: RTCPeerConnectionState | 'new';
  controlChannelState: RTCDataChannelState | 'closed';
  dataChannelState: RTCDataChannelState | 'closed';
  route: ConnectionRoute;
  localCandidateType: string;
  remoteCandidateType: string;
  protocol: string;
  rttMs: number | null;
  availableOutgoingBitrateBps: number | null;
  bytesSent: number;
  bytesReceived: number;
  dtlsCipher: string | null;
  maxMessageSize: number | null;
  currentChunkSize: number;
  bufferedAmount: number;
  quality: ConnectionQuality;
  turnConfigured: boolean;
  turnCredentialType: 'ephemeral-hmac' | 'static' | 'none';
  diagnosticTips: string[];
  lastUpdated: number | null;
}

export type TransferDirection = 'send' | 'receive';

export type TransferStatus =
  | 'queued'
  | 'awaiting-approval'
  | 'preparing'
  | 'transferring'
  | 'paused'
  | 'verifying'
  | 'completed'
  | 'rejected'
  | 'cancelled'
  | 'failed';

export type WriterStrategy = 'fs-access' | 'opfs' | 'blob-memory';

export interface TransferItem {
  id: string;
  numericId: number;
  direction: TransferDirection;
  name: string;
  relativePath?: string;
  mimeType: string;
  size: number;
  transferredBytes: number;
  verifiedBytes: number;
  chunkSize: number;
  totalChunks: number;
  lastAckedChunk: number;
  status: TransferStatus;
  speedBps: number;
  avgSpeedBps: number;
  etaSeconds: number | null;
  startedAt: number | null;
  completedAt: number | null;
  errorMessage: string | null;
  sha256Expected: string | null;
  sha256Actual: string | null;
  integrityVerified: boolean;
  compressed: boolean;
  writerStrategy?: WriterStrategy;
  canResume: boolean;
  peerName: string;
}

export interface IncomingTransferOffer {
  transferId: string;
  numericId: number;
  name: string;
  relativePath?: string;
  mimeType: string;
  size: number;
  chunkSize: number;
  totalChunks: number;
  senderName: string;
  resumeFromChunk: number;
  compressed: boolean;
}

export interface StorageCapabilities {
  hasFileSystemAccess: boolean;
  hasOpfs: boolean;
  recommendedStrategy: WriterStrategy;
  quotaBytes: number | null;
  usageBytes: number | null;
  availableBytes: number | null;
  isMobile: boolean;
  isSafari: boolean;
  maxSafeBlobBytes: number;
}

export interface HistoryRecord {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  direction: TransferDirection;
  peerName: string;
  status: 'completed' | 'failed' | 'cancelled' | 'rejected';
  avgSpeedBps: number;
  integrityVerified: boolean;
  sha256: string | null;
  route: ConnectionRoute;
  timestamp: number;
}

export interface ResumeMetadata {
  transferId: string;
  name: string;
  size: number;
  mimeType: string;
  chunkSize: number;
  totalChunks: number;
  nextChunkIndex: number;
  updatedAt: number;
  direction: TransferDirection;
  peerName: string;
}

export type ControlMessage =
  | {
      type: 'file_offer';
      transferId: string;
      numericId: number;
      name: string;
      relativePath?: string;
      mimeType: string;
      size: number;
      chunkSize: number;
      totalChunks: number;
      resumeFromChunk: number;
      compressed: boolean;
    }
  | {
      type: 'file_accept';
      transferId: string;
      resumeFromChunk: number;
      writerStrategy: WriterStrategy;
    }
  | {
      type: 'file_reject';
      transferId: string;
      reason?: string;
    }
  | {
      type: 'transfer_pause';
      transferId: string;
    }
  | {
      type: 'transfer_resume';
      transferId: string;
      fromChunk: number;
    }
  | {
      type: 'transfer_cancel';
      transferId: string;
      reason?: string;
    }
  | {
      type: 'chunk_ack';
      transferId: string;
      ackedChunk: number;
      receivedBytes: number;
    }
  | {
      type: 'transfer_eof';
      transferId: string;
      sha256: string;
      totalBytes: number;
      totalChunks: number;
    }
  | {
      type: 'transfer_verified';
      transferId: string;
      verified: boolean;
      sha256: string;
    }
  | {
      type: 'resume_query';
      transferId: string;
      name: string;
      size: number;
    }
  | {
      type: 'resume_response';
      transferId: string;
      canResume: boolean;
      nextChunkIndex: number;
    }
  | {
      type: 'channel_capabilities';
      maxMessageSize: number;
      hasFsAccess: boolean;
    };
