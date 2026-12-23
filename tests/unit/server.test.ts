import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../server/app.ts';
import { createChallenge, seal, unseal } from '../../server/crypto.ts';

const SECRET = 'salaisuus-joka-on-tarpeeksi-pitka-testiin';
const ORIGIN = 'https://connect.example';
const app = createApp({ appSecret: SECRET });
const call = (path: string, init?: RequestInit) => app.fetch(new Request(ORIGIN + path, init));
const cookiesOf = (response: Response) => response.headers.getSetCookie();
const asCookie = (header: string) => header.split(';')[0];

afterEach(() => vi.unstubAllGlobals());

describe('salaus', () => {
  it('avaa vain oikealla salaisuudella, käyttötarkoituksella ja ajoissa', async () => {
    const token = await seal(SECRET, 'session', { key: 'sk-or-x' }, 60);
    expect(token).not.toContain('sk-or');
    expect(await unseal(SECRET, 'session', token)).toEqual({ key: 'sk-or-x' });
    expect(await unseal(SECRET, 'login', token)).toBeNull();
    expect(await unseal(`${SECRET}2`, 'session', token)).toBeNull();
    expect(await unseal(SECRET, 'session', `${token.slice(0, -2)}AA`)).toBeNull();
    expect(await unseal(SECRET, 'session', await seal(SECRET, 'session', {}, -1))).toBeNull();
  });

  it('laskee PKCE-haasteen RFC 7636:n esimerkin mukaan', async () => {
    expect(await createChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  });
});

describe('kirjautuminen', () => {
  it('ohjaa OpenRouteriin S256-haasteella ja suojatulla evästeellä', async () => {
    const response = await call('/api/auth/login');
    const url = new URL(response.headers.get('location')!);
    expect(url.origin + url.pathname).toBe('https://openrouter.ai/auth');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('callback_url')).toBe(`${ORIGIN}/api/auth/callback`);
    const cookie = cookiesOf(response)[0];
    expect(cookie).toMatch(/^__Host-connect_login=/);
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) expect(cookie).toContain(flag);
  });

  it('hylkää väärän state-arvon eikä vaihda koodia', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const cookie = asCookie(cookiesOf(await call('/api/auth/login'))[0]);
    const response = await call('/api/auth/callback?code=abc&state=vaara', { headers: { cookie } });
    expect(response.headers.get('location')).toBe(`${ORIGIN}/?connection=error`);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('ei hyväksy POST-pyyntöjä muilta sivuilta', async () => {
    expect((await call('/api/auth/logout', { method: 'POST', headers: { origin: 'https://paha.example' } })).status).toBe(403);
    expect((await call('/api/auth/logout', { method: 'POST' })).status).toBe(403);
    expect((await call('/api/auth/logout', { method: 'POST', headers: { origin: ORIGIN } })).status).toBe(200);
  });
});

describe('chat', () => {
  it('vaatii yhdistetyn tilin ja kelvollisen pyynnön', async () => {
    const headers = { origin: ORIGIN, 'content-type': 'application/json' };
    const body = JSON.stringify({ model: 'openrouter/auto', messages: [{ role: 'user', content: 'hei' }] });
    expect((await call('/api/chat', { method: 'POST', headers, body })).status).toBe(401);
    const cookie = `__Host-connect_session=${await seal(SECRET, 'session', { key: 'sk-or-v1-x', method: 'oauth' }, 60)}`;
    const bad = await call('/api/chat', { method: 'POST', headers: { ...headers, cookie }, body: JSON.stringify({ model: '../key', messages: [] }) });
    expect(bad.status).toBe(400);
  });

  it('antaa hitaalle mallille odotusstriimin ennen Netlifyn 40 sekunnin rajaa', async () => {
    vi.useFakeTimers();
    let answer!: (response: Response) => void;
    let signal!: AbortSignal;
    vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
      signal = init.signal!;
      return new Promise<Response>((resolve) => (answer = resolve));
    });
    const cookie = `__Host-connect_session=${await seal(SECRET, 'session', { key: 'sk-or-v1-x', method: 'oauth' }, 600)}`;
    const pending = call('/api/chat', {
      method: 'POST',
      headers: { origin: ORIGIN, cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'a/b', messages: [{ role: 'user', content: 'hei' }] }),
    });
    await vi.waitFor(() => expect(answer).toBeTypeOf('function'));
    await vi.advanceTimersByTimeAsync(20_500);
    const response = await pending;
    vi.useRealTimers();
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    answer(new Response('data: valmis\n\n'));
    const text = await response.text();
    expect(text).toContain(': waiting for the model');
    expect(text).toContain('data: valmis');
    expect(signal.aborted).toBe(false); // Vaihto odotuksesta vastaukseen ei saa katkaista pyyntöä.
  });
});
