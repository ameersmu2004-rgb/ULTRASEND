import { IncrementalSha256 } from '../utils/sha256';

interface HashWorkerRequest {
  type: 'init' | 'update' | 'finalize' | 'dispose';
  transferId: string;
  chunk?: ArrayBuffer;
}

const hashers = new Map<string, IncrementalSha256>();

self.onmessage = (event: MessageEvent<HashWorkerRequest>) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'init') {
    hashers.set(msg.transferId, new IncrementalSha256());
    return;
  }

  if (msg.type === 'update') {
    let hasher = hashers.get(msg.transferId);
    if (!hasher) {
      hasher = new IncrementalSha256();
      hashers.set(msg.transferId, hasher);
    }
    if (msg.chunk) {
      hasher.update(new Uint8Array(msg.chunk));
    }
    return;
  }

  if (msg.type === 'finalize') {
    const hasher = hashers.get(msg.transferId);
    const digest = hasher ? hasher.digestHex() : new IncrementalSha256().digestHex();
    hashers.delete(msg.transferId);
    self.postMessage({ type: 'digest', transferId: msg.transferId, sha256: digest });
    return;
  }

  if (msg.type === 'dispose') {
    hashers.delete(msg.transferId);
  }
};
