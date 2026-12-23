import type { Ai, ModelInfo } from '../../shared/ais.ts';
import type { ApiError } from '../../shared/errors.ts';

export class ConnectError extends Error {
  constructor(readonly detail: ApiError) {
    super(detail.code);
  }
}

export const toApiError = (error: unknown): ApiError => (error instanceof ConnectError ? error.detail : { code: 'server' });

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

export const post = (path: string, body: object, signal?: AbortSignal) =>
  request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal });

/** Avaimista selain saa vain neljä viimeistä merkkiä. null = tekoälyä ei ole yhdistetty. */
export type KeyHints = Record<Ai, string | null>;

export const getKeys = async () => ((await (await request('/api/auth/status')).json()) as { keys: KeyHints }).keys;
export const saveKey = async (ai: Ai, key: string) =>
  (await post('/api/auth/key', { ai, key })).json() as Promise<{ keyHint: string; models: ModelInfo[] }>;
export const forgetKey = (ai: Ai) => post('/api/auth/logout', { ai });
export const getModels = async (ai: Ai) => ((await (await request(`/api/models/${ai}`)).json()) as { models: ModelInfo[] }).models;
