import { Hono, type Context } from 'hono';
import { AIS, type Ai } from '../shared/ais.ts';
import type { ApiError, ErrorCode } from '../shared/errors.ts';
import { relayChat, toApiError } from './chat.ts';
import { parseModels } from './models.ts';
import { fetchModels, looksLikeKey, parseChatRequest, PROVIDER_URLS, startChat, type ProviderUrls } from './providers.ts';
import { forgetKey, forgetOldSession, readKey, saveKey } from './session.ts';

export interface Env {
  /** Salaisuus, jolla käyttäjän avaimet salataan evästeisiin. */
  appSecret: string;
  /** Julkinen osoite, jos sitä ei voi päätellä pyynnöstä. */
  appUrl?: string;
  /** Vain testejä varten. */
  providerUrls?: ProviderUrls;
}

const MAX_BODY_BYTES = 2_000_000;

const reply = (c: Context, status: 400 | 401 | 403 | 404 | 413 | 500 | 502, error: ApiError) => c.json({ error }, status);
const fail = (c: Context, status: Parameters<typeof reply>[1], code: ErrorCode) => reply(c, status, { code });
const asAi = (value: unknown): Ai | undefined => AIS.find((ai) => ai === value);

export function createApp(env: Env) {
  if (env.appSecret.length < 32) throw new Error('APP_SECRET is missing or too short (at least 32 characters).');

  const app = new Hono().basePath('/api');
  const urls = env.providerUrls ?? PROVIDER_URLS;
  const originOf = (c: Context) => (env.appUrl ? new URL(env.appUrl).origin : new URL(c.req.url).origin);

  app.use(async (c, next) => {
    // Tilaa muuttavat pyynnöt hyväksytään vain sovelluksen omalta sivulta.
    if (c.req.method !== 'GET' && c.req.header('origin') !== originOf(c)) return fail(c, 403, 'forbidden');
    if (Number(c.req.header('content-length') ?? 0) > MAX_BODY_BYTES) return fail(c, 413, 'too_long');
    await next();
    if (!c.res.headers.has('cache-control')) c.header('cache-control', 'no-store');
    c.header('x-content-type-options', 'nosniff');
    c.header('referrer-policy', 'strict-origin-when-cross-origin');
  });

  /** Hakee mallit avaimella. Sama haku kertoo, kelpaako avain. */
  const loadModels = async (ai: Ai, key: string) => {
    const response = await fetchModels(urls, ai, key).catch(() => null);
    if (!response) return { error: { code: 'network' } satisfies ApiError };
    if (!response.ok) return { error: await toApiError(response) };
    return { models: parseModels(ai, await response.json()) };
  };

  /* ---------- Yhteydet: yksi avain jokaiselle tekoälylle ---------- */

  app.get('/auth/status', async (c) => {
    const origin = originOf(c);
    forgetOldSession(c, origin);
    const keys = await Promise.all(AIS.map(async (ai) => [ai, (await readKey(c, origin, env.appSecret, ai))?.slice(-4) ?? null]));
    return c.json({ keys: Object.fromEntries(keys) });
  });

  app.post('/auth/key', async (c) => {
    const body = (await c.req.json().catch(() => null)) as { ai?: unknown; key?: unknown } | null;
    const ai = asAi(body?.ai);
    const key = typeof body?.key === 'string' ? body.key.trim() : '';
    if (!ai) return fail(c, 400, 'bad_request');
    if (!looksLikeKey(ai, key)) return fail(c, 400, 'invalid_key');

    const { models, error } = await loadModels(ai, key);
    if (error) return reply(c, 502, error);
    await saveKey(c, originOf(c), env.appSecret, ai, key);
    return c.json({ keyHint: key.slice(-4), models });
  });

  app.post('/auth/logout', async (c) => {
    const ai = asAi(((await c.req.json().catch(() => null)) as { ai?: unknown } | null)?.ai);
    if (!ai) return fail(c, 400, 'bad_request');
    forgetKey(c, originOf(c), ai);
    return c.json({ ok: true });
  });

  /* ---------- Mallit ja keskustelu ---------- */

  app.get('/models/:ai', async (c) => {
    const ai = asAi(c.req.param('ai'));
    if (!ai) return fail(c, 404, 'bad_request');
    const key = await readKey(c, originOf(c), env.appSecret, ai);
    if (!key) return fail(c, 401, 'not_connected');
    const { models, error } = await loadModels(ai, key);
    return error ? reply(c, 502, error) : c.json({ models });
  });

  app.post('/chat', async (c) => {
    const request = parseChatRequest(await c.req.json().catch(() => null));
    if (!request) return fail(c, 400, 'bad_request');
    const key = await readKey(c, originOf(c), env.appSecret, request.ai);
    if (!key) return fail(c, 401, 'not_connected');
    return relayChat((signal) => startChat(urls, key, request, signal), c.req.raw.signal);
  });

  app.notFound((c) => fail(c, 404, 'bad_request'));
  app.onError((error, c) => {
    console.error('Server error:', error.name); // Ei viestejä tai avaimia lokiin.
    return fail(c, 500, 'server');
  });

  return app;
}
