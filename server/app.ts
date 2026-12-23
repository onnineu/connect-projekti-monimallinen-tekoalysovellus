import { Hono, type Context } from 'hono';
import type { ApiError, ErrorCode } from '../shared/errors.ts';
import { parseChatRequest, relayChat, toApiError } from './chat.ts';
import { createChallenge, randomToken, sha256Hex } from './crypto.ts';
import { OpenRouter, type KeyInfo } from './openrouter.ts';
import { clearSession, readSession, saveLogin, saveSession, takeLogin, type Session } from './session.ts';

export interface Env {
  /** Salaisuus, jolla käyttäjän avain salataan evästeeseen. */
  appSecret: string;
  /** Julkinen osoite, jos sitä ei voi päätellä pyynnöstä. */
  appUrl?: string;
  /** Vain testejä varten. */
  openRouterUrl?: string;
}

const MAX_BODY_BYTES = 2_000_000;

const fail = (c: Context, status: 400 | 401 | 402 | 403 | 413 | 502, code: ErrorCode) =>
  c.json({ error: { code } satisfies ApiError }, status);

export function createApp(env: Env) {
  if (env.appSecret.length < 32) throw new Error('APP_SECRET puuttuu tai on liian lyhyt (vähintään 32 merkkiä).');

  const app = new Hono().basePath('/api');
  const openRouter = new OpenRouter(env.openRouterUrl);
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

  /* ---------- Yhdistäminen OpenRouter-kirjautumisella (OAuth PKCE S256) ---------- */

  app.get('/auth/login', async (c) => {
    const origin = originOf(c);
    const login = { verifier: randomToken(), state: randomToken(16) };
    await saveLogin(c, origin, env.appSecret, login);
    return c.redirect(
      openRouter.authorizeUrl({
        callbackUrl: `${origin}/api/auth/callback`,
        challenge: await createChallenge(login.verifier),
        state: login.state,
      }),
    );
  });

  app.get('/auth/callback', async (c) => {
    const origin = originOf(c);
    const back = (result: string) => c.redirect(`${origin}/?yhdistys=${result}`);
    const login = await takeLogin(c, origin, env.appSecret);
    const code = c.req.query('code');

    if (!code) return back('peruttu'); // OpenRouter ei palauta koodia, jos käyttäjä kieltää luvan.
    if (!login) return back('vanhentunut');
    if (c.req.query('state') !== login.state) return back('virhe');

    try {
      const response = await openRouter.exchangeCode(code, login.verifier);
      if (!response.ok) return back(response.status < 500 ? 'vanhentunut' : 'virhe');
      const { key } = (await response.json()) as { key?: string };
      if (!key) return back('virhe');
      await saveSession(c, origin, env.appSecret, { key, method: 'oauth' });
      return back('ok');
    } catch {
      return back('virhe');
    }
  });

  /* ---------- Yhdistäminen omalla API-avaimella ---------- */

  app.post('/auth/key', async (c) => {
    const body = (await c.req.json().catch(() => null)) as { key?: unknown } | null;
    const key = typeof body?.key === 'string' ? body.key.trim() : '';
    if (!/^sk-or-[\w-]{8,300}$/.test(key)) return fail(c, 400, 'invalid_key');

    const response = await openRouter.keyInfo(key).catch(() => null);
    if (!response || response.status >= 500) return fail(c, 502, 'network');
    if (!response.ok) return fail(c, 401, 'invalid_key');
    const { data } = (await response.json()) as { data: KeyInfo };
    if (data.is_management_key) return fail(c, 400, 'invalid_key'); // Hallinta-avaimella ei voi keskustella.

    await saveSession(c, originOf(c), env.appSecret, { key, method: 'api_key' });
    return c.json({ ok: true });
  });

  /* ---------- Yhteyden tila ja irrottaminen ---------- */

  app.get('/auth/status', async (c) => {
    const origin = originOf(c);
    const session = await readSession(c, origin, env.appSecret);
    if (!session) return c.json({ connected: false });

    const [keyResponse, creditResponse] = await Promise.all([
      openRouter.keyInfo(session.key).catch(() => null),
      openRouter.credits(session.key).catch(() => null),
    ]);

    if (keyResponse?.status === 401) {
      clearSession(c, origin);
      return c.json({ connected: false, reason: session.method === 'oauth' ? 'session_expired' : 'invalid_key' });
    }

    const base = {
      connected: true,
      method: session.method,
      keyHint: session.key.slice(-4),
      keyUrl: `https://openrouter.ai/keys/${await sha256Hex(session.key)}`,
    };
    if (!keyResponse?.ok) return c.json({ ...base, verified: false });

    const { data } = (await keyResponse.json()) as { data: KeyInfo };
    // Saldo kuuluu tilin omistajalle: OpenRouter voi vastata 403, jolloin sitä ei näytetä.
    const credits = creditResponse?.ok
      ? ((await creditResponse.json()) as { data?: { total_credits: number; total_usage: number } }).data
      : undefined;

    return c.json({
      ...base,
      verified: true,
      balance: credits ? credits.total_credits - credits.total_usage : null,
      usage: data.usage ?? null,
      limit: data.limit ?? null,
      limitRemaining: data.limit_remaining ?? null,
      expiresAt: data.expires_at ?? null,
    });
  });

  app.post('/auth/logout', (c) => {
    clearSession(c, originOf(c));
    return c.json({ ok: true });
  });

  /* ---------- Keskustelu ---------- */

  app.post('/chat', async (c) => {
    const origin = originOf(c);
    const session = await readSession(c, origin, env.appSecret);
    if (!session) return fail(c, 401, 'not_connected');

    const request = parseChatRequest(await c.req.json().catch(() => null));
    if (!request) return fail(c, 400, 'bad_request');

    const body = {
      model: request.model,
      messages: request.messages,
      stream: true,
      ...(request.sessionId ? { session_id: request.sessionId } : {}),
    };
    return relayChat(
      (signal) => openRouter.chat(session.key, body, origin, signal),
      c.req.raw.signal,
      (response) => describeChatError(response, session),
    );
  });

  app.notFound((c) => c.json({ error: { code: 'bad_request' } satisfies ApiError }, 404));
  app.onError((error, c) => {
    console.error('Palvelinvirhe:', error.name); // Ei viestejä tai avaimia lokiin.
    return c.json({ error: { code: 'server' } satisfies ApiError }, 500);
  });

  return app;
}

async function describeChatError(response: Response, session: Session) {
  const error = await toApiError(response);
  if (error.code === 'session_expired' && session.method === 'api_key') error.code = 'invalid_key';
  return { error, status: response.status };
}
