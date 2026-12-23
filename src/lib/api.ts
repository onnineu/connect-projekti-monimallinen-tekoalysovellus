import type { ApiError } from '../../shared/errors.ts';

export class ConnectError extends Error {
  constructor(readonly detail: ApiError) {
    super(detail.code);
  }
}

export interface AuthStatus {
  connected: boolean;
  reason?: 'session_expired' | 'invalid_key';
  method?: 'oauth' | 'api_key';
  verified?: boolean;
  keyHint?: string;
  keyUrl?: string;
  balance?: number | null;
  usage?: number | null;
  limit?: number | null;
  limitRemaining?: number | null;
  expiresAt?: string | null;
}

/** Tekee pyynnön omalle palvelimelle ja muuttaa kaikki virheet ConnectErroriksi. Keskeytys menee läpi sellaisenaan. */
export async function request(path: string, init?: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch (error) {
    if (init?.signal?.aborted) throw error;
    throw new ConnectError({ code: 'network' });
  }
  if (response.ok) return response;
  const body = (await response.json().catch(() => null)) as { error?: ApiError } | null;
  throw new ConnectError(body?.error?.code ? body.error : { code: 'server' });
}

const post = (path: string, body: object) =>
  request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export const LOGIN_URL = '/api/auth/login';
export const getStatus = async () => (await request('/api/auth/status')).json() as Promise<AuthStatus>;
export const connectWithKey = (key: string) => post('/api/auth/key', { key });
export const disconnect = () => post('/api/auth/logout', {});
