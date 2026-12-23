import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../server/app.ts';
import { seal, unseal } from '../../server/crypto.ts';
import { looksLikeKey } from '../../server/providers.ts';
import { AIS, type Ai } from '../../shared/ais.ts';

const SECRET = 'salaisuus-joka-on-tarpeeksi-pitka-testiin';
const ORIGIN = 'https://connect.example';
const KEYS = { claude: 'sk-ant-api03-testiavain-1234', gpt: 'sk-proj-testiavain-0000-5678', gemini: 'AIzaTestiavain-0000-9012', grok: 'xai-testiavain-0000-3456', mistral: 'Testiavain'.padEnd(28, '0') + '7890', deepseek: 'sk-' + '0'.repeat(28) + '2468' };
const HEADERS = { origin: ORIGIN, 'content-type': 'application/json' };
const app = createApp({ appSecret: SECRET });
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  app.fetch(new Request(ORIGIN + path, { method: 'POST', headers: { ...HEADERS, ...headers }, body: JSON.stringify(body) }));
const get = (path: string, cookie = '') => app.fetch(new Request(ORIGIN + path, { headers: { cookie } }));
const cookieFor = async (ai: Ai) => `__Host-connect_key_${ai}=${await seal(SECRET, `key-${ai}`, { key: KEYS[ai] }, 600)}`;

/** Korvaa verkon ja ottaa talteen, mitä yritykselle lähetettiin. */
function stubFetch(answer: () => Response | Promise<Response>) {
  const calls: { url: string; headers: Headers; body: Record<string, unknown>; signal: AbortSignal }[] = [];
  vi.stubGlobal('fetch', async (url: string | URL, init: RequestInit = {}) => {
    calls.push({ url: String(url), headers: new Headers(init.headers), body: init.body ? JSON.parse(String(init.body)) : {}, signal: init.signal! });
    return answer();
  });
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('salaus', () => {
  it('avaa vain oikealla salaisuudella, käyttötarkoituksella ja ajoissa', async () => {
    const token = await seal(SECRET, 'key-claude', { key: 'sk-ant-x' }, 60);
    expect(token).not.toContain('sk-ant');
    expect(await unseal(SECRET, 'key-claude', token)).toEqual({ key: 'sk-ant-x' });
    expect(await unseal(SECRET, 'key-gpt', token)).toBeNull();
    expect(await unseal(`${SECRET}2`, 'key-claude', token)).toBeNull();
    expect(await unseal(SECRET, 'key-claude', `${token.slice(0, -2)}AA`)).toBeNull();
    expect(await unseal(SECRET, 'key-claude', await seal(SECRET, 'key-claude', {}, -1))).toBeNull();
  });
});

describe('avaimet', () => {
  it('ei lähetä toisen yrityksen avainta tai hallinta-avainta väärään paikkaan', () => {
    for (const ai of AIS) {
      for (const [owner, key] of Object.entries(KEYS)) expect(looksLikeKey(ai, key)).toBe(owner === ai);
    }
    expect(looksLikeKey('claude', 'sk-ant-admin01-testiavain-1234')).toBe(false);
    expect(looksLikeKey('gpt', 'sk-or-v1-testiavain-0000-1234')).toBe(false);
    expect(looksLikeKey('gemini', 'AIza avain jossa on välejä')).toBe(false);
  });

  it('tarkistaa avaimen ja tallentaa sen vain salattuun evästeeseen', async () => {
    const calls = stubFetch(() => Response.json({ data: [] }));
    const response = await post('/api/auth/key', { ai: 'gpt', key: ` ${KEYS.gpt} ` });
    expect(calls[0].url).toBe('https://api.openai.com/v1/models');
    expect(await response.json()).toEqual({ keyHint: '5678', models: [] });
    const [cookie] = response.headers.getSetCookie();
    expect(cookie).toMatch(/^__Host-connect_key_gpt=/);
    expect(cookie).not.toContain('testiavain');
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/']) expect(cookie).toContain(flag);
    expect(await (await get('/api/auth/status', cookie.split(';')[0])).json()).toEqual({ keys: { claude: null, gpt: '5678', gemini: null, grok: null, mistral: null, deepseek: null } });
  });

  it('ei tallenna avainta, jota yritys ei hyväksy', async () => {
    stubFetch(() => Response.json({ type: 'error', error: { type: 'authentication_error', message: 'x' } }, { status: 401 }));
    const response = await post('/api/auth/key', { ai: 'claude', key: KEYS.claude });
    expect(await response.json()).toEqual({ error: { code: 'invalid_key' } });
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it('poistaa vain pyydetyn avaimen ja siivoaa vanhan OpenRouter-evästeen', async () => {
    const out = await post('/api/auth/logout', { ai: 'claude' });
    expect(out.headers.getSetCookie()).toEqual([expect.stringMatching(/^__Host-connect_key_claude=;.*Max-Age=0/)]);
    const status = await get('/api/auth/status', '__Host-connect_session=vanha');
    expect(status.headers.getSetCookie()).toEqual([expect.stringMatching(/^__Host-connect_session=;.*Max-Age=0/)]);
  });

  it('ei hyväksy pyyntöjä muilta sivuilta', async () => {
    expect((await post('/api/auth/logout', { ai: 'gpt' }, { origin: 'https://paha.example' })).status).toBe(403);
    expect((await app.fetch(new Request(`${ORIGIN}/api/auth/logout`, { method: 'POST' }))).status).toBe(403);
  });
});

describe('chat', () => {
  const messages = [{ role: 'system', content: 'Ohje' }, { role: 'user', content: 'hei' }];

  it('vaatii yhdistetyn tekoälyn ja kelvollisen pyynnön', async () => {
    const response = await post('/api/chat', { model: 'google/gemini-x', messages }, { cookie: await cookieFor('claude') });
    expect(response.status).toBe(401);
    for (const model of ['openai/../key', 'openai/', 'openrouter/auto', 'x/y']) {
      expect((await post('/api/chat', { model, messages }, { cookie: await cookieFor('gpt') })).status).toBe(400);
    }
  });

  it('lähettää pyynnön kullekin yritykselle sen omassa muodossa', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'sk-ant-palvelimen-oma');
    vi.stubEnv('ANTHROPIC_AUTH_TOKEN', 'palvelimen-oma');
    const calls = stubFetch(() => new Response('data: {}\n\n', { headers: { 'content-type': 'text/event-stream' } }));
    const cookie = (await Promise.all(AIS.map(cookieFor))).join('; ');
    for (const model of ['anthropic/claude-x', 'openai/gpt-x', 'google/gemini-x', 'x-ai/grok-x', 'mistralai/mistral-x', 'deepseek/deepseek-x']) {
      const response = await post('/api/chat', { model, messages, maxOutput: 500_000, fallback: true }, { cookie });
      expect(await response.text()).toBe('data: {}\n\n');
    }
    const [claude, gpt, gemini, grok, mistral, deepseek] = calls;

    expect(new URL(claude.url).pathname).toBe('/v1/messages');
    expect(claude.headers.get('authorization') ?? claude.headers.get('x-api-key')).toContain(KEYS.claude);
    expect(JSON.stringify([...claude.headers])).not.toContain('palvelimen-oma');
    expect(claude.headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01');
    expect(claude.body).toEqual({ model: 'claude-x', max_tokens: 64_000, system: 'Ohje', messages: [{ role: 'user', content: 'hei' }], stream: true, fallbacks: 'default' });

    expect(gpt.url).toBe('https://api.openai.com/v1/responses');
    expect(gpt.headers.get('authorization')).toBe(`Bearer ${KEYS.gpt}`);
    expect(gpt.body).toEqual({ model: 'gpt-x', instructions: 'Ohje', input: [{ role: 'user', content: 'hei' }], stream: true, store: false });

    expect(gemini.url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-x:streamGenerateContent?alt=sse');
    expect(gemini.headers.get('x-goog-api-key')).toBe(KEYS.gemini);
    expect(gemini.body).toEqual({ contents: [{ role: 'user', parts: [{ text: 'hei' }] }], systemInstruction: { parts: [{ text: 'Ohje' }] } });

    expect(grok.url).toBe('https://api.x.ai/v1/responses');
    expect(grok.headers.get('authorization')).toBe(`Bearer ${KEYS.grok}`);
    expect(grok.body).toEqual({ model: 'grok-x', input: messages, stream: true, store: false });

    expect(mistral.url).toBe('https://api.mistral.ai/v1/chat/completions');
    expect(mistral.headers.get('authorization')).toBe(`Bearer ${KEYS.mistral}`);
    expect(mistral.body).toEqual({ model: 'mistral-x', messages, stream: true });

    expect(deepseek.url).toBe('https://api.deepseek.com/chat/completions');
    expect(deepseek.headers.get('authorization')).toBe(`Bearer ${KEYS.deepseek}`);
    expect(deepseek.body).toEqual({ model: 'deepseek-x', messages, stream: true });
  });

  it('kertoo Clauden virheen ja odotusajan', async () => {
    stubFetch(() => Response.json({ type: 'error', error: { type: 'rate_limit_error', message: 'x' } }, { status: 429, headers: { 'retry-after': '12' } }));
    const response = await post('/api/chat', { model: 'anthropic/claude-x', messages }, { cookie: await cookieFor('claude') });
    expect(await response.json()).toEqual({ error: { code: 'rate_limited', retryAfter: 12 } });
  });

  it.each(['anthropic/claude-x', 'openai/gpt-x'])('antaa hitaalle mallille odotusstriimin ennen Netlifyn 40 sekunnin rajaa: %s', async (model) => {
    const cookie = [await cookieFor('claude'), await cookieFor('gpt')].join('; ');
    vi.useFakeTimers();
    let answer!: (response: Response) => void;
    const calls = stubFetch(() => new Promise<Response>((resolve) => (answer = resolve)));
    const pending = post('/api/chat', { model, messages }, { cookie });
    await vi.waitFor(() => expect(answer).toBeTypeOf('function'));
    await vi.advanceTimersByTimeAsync(20_500);
    const response = await pending;
    vi.useRealTimers();
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    answer(new Response('data: valmis\n\n', { headers: { 'content-type': 'text/event-stream' } }));
    const text = await response.text();
    expect(text).toContain(': waiting for the model');
    expect(text).toContain('data: valmis');
    expect(calls[0].signal.aborted).toBe(false); // Vaihto odotuksesta vastaukseen ei saa katkaista pyyntöä.
  });
});
