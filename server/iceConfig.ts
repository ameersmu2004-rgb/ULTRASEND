import crypto from 'node:crypto';

export interface IceServerEntry {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface IceConfigResponse {
  iceServers: IceServerEntry[];
  turnConfigured: boolean;
  turnCredentialType: 'ephemeral-hmac' | 'static' | 'none';
  credentialTtlSec: number | null;
}

const DEFAULT_STUN_URLS = [
  'stun:stun.l.google.com:19302',
  'stun:stun1.l.google.com:19302',
];

function parseUrlList(raw: string | undefined, fallback: string[]): string[] {
  if (!raw || !raw.trim()) return fallback;
  return raw
    .split(',')
    .map((u) => u.trim())
    .filter((u) => /^(stuns?|turns?):/i.test(u));
}

/**
 * Generates server-side ICE configuration.
 * TURN secrets stay exclusively on the server; when TURN_SECRET is set,
 * temporary HMAC-SHA1 credentials (coturn REST API format) are minted per request.
 */
export function buildIceConfig(env: NodeJS.ProcessEnv = process.env): IceConfigResponse {
  const stunUrls = parseUrlList(env.STUN_URLS, DEFAULT_STUN_URLS);
  const iceServers: IceServerEntry[] = stunUrls.map((url) => ({ urls: url }));

  const turnUrls = parseUrlList(env.TURN_URLS, []);
  const turnSecret = env.TURN_SECRET?.trim();
  const staticUser = env.TURN_USERNAME?.trim();
  const staticCred = env.TURN_CREDENTIAL?.trim();

  if (turnUrls.length > 0 && turnSecret) {
    const parsedTtl = Number.parseInt(env.TURN_CREDENTIAL_TTL_SEC ?? '3600', 10);
    const ttlSec = Number.isFinite(parsedTtl) && parsedTtl >= 60 && parsedTtl <= 86400 ? parsedTtl : 3600;
    const expiry = Math.floor(Date.now() / 1000) + ttlSec;
    const nonce = crypto.randomBytes(6).toString('hex');
    const username = `${expiry}:${nonce}`;
    const credential = crypto.createHmac('sha1', turnSecret).update(username).digest('base64');

    iceServers.push({
      urls: turnUrls,
      username,
      credential,
    });

    return {
      iceServers,
      turnConfigured: true,
      turnCredentialType: 'ephemeral-hmac',
      credentialTtlSec: ttlSec,
    };
  }

  if (turnUrls.length > 0 && staticUser && staticCred) {
    iceServers.push({
      urls: turnUrls,
      username: staticUser,
      credential: staticCred,
    });

    return {
      iceServers,
      turnConfigured: true,
      turnCredentialType: 'static',
      credentialTtlSec: null,
    };
  }

  return {
    iceServers,
    turnConfigured: false,
    turnCredentialType: 'none',
    credentialTtlSec: null,
  };
}
