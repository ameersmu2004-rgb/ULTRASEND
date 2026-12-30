export interface LocationLike {
  protocol: string;
  host: string;
}

export interface EndpointEnv {
  signalingUrl?: string;
  apiUrl?: string;
}

function normalizeWsUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:') parsed.protocol = 'ws:';
    else if (parsed.protocol === 'https:') parsed.protocol = 'wss:';
    else if (parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') return null;

    if (!parsed.pathname || parsed.pathname === '/') {
      parsed.pathname = '/ws';
    }
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export function resolveSignalingUrl(location: LocationLike, env: EndpointEnv = {}): string {
  const configured = env.signalingUrl ? normalizeWsUrl(env.signalingUrl) : null;
  if (configured) return configured;

  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${location.host}/ws`;
}

export function resolveApiBaseUrl(location: LocationLike, env: EndpointEnv = {}): string {
  const explicitApi = env.apiUrl?.trim().replace(/\/+$/, '');
  if (explicitApi) return explicitApi;

  const configuredWs = env.signalingUrl ? normalizeWsUrl(env.signalingUrl) : null;
  if (configuredWs) {
    try {
      const parsed = new URL(configuredWs);
      const httpProtocol = parsed.protocol === 'wss:' ? 'https:' : 'http:';
      return `${httpProtocol}//${parsed.host}`;
    } catch {
      return '';
    }
  }

  // Same-origin relative path
  void location;
  return '';
}

export function getRuntimeEndpointEnv(): EndpointEnv {
  return {
    signalingUrl: import.meta.env.VITE_SIGNALING_URL as string | undefined,
    apiUrl: import.meta.env.VITE_API_URL as string | undefined,
  };
}
