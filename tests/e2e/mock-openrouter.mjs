/**
 * OpenRouteria jäljittelevä testipalvelin. Vastausmuodot noudattavat OpenRouterin dokumentaatiota.
 * Viestissä oleva [koodi] käynnistää virhetilanteen, esim. [402] tai [kesken].
 */
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';

/** Esimerkkivastaukset kuvakaappauksia varten. */
const DEMO = {
  anthropic: 'Aloita rauhallisesti ja anna kehon tottua.\n\n**Ensimmäiset neljä viikkoa**\n\n1. Kävele 5 minuuttia lämmittelyksi.\n2. Vuorottele: juokse 1 minuutti, kävele 2 minuuttia. Toista 8 kertaa.\n3. Harjoittele kolmesti viikossa ja pidä välipäivät.\n\nVauhti on sopiva, kun pystyt puhumaan samalla.',
  openai: 'Tärkeintä on säännöllisyys, ei vauhti.\n\n- **Kengät:** hanki juoksukengät, joissa on hyvä vaimennus.\n- **Määrä:** 2–3 lenkkiä viikossa, 20–30 minuuttia kerrallaan.\n- **Tavoite:** 5 kilometriä yhtäjaksoisesti noin 8–10 viikossa.\n\nLisää viikkomäärää enintään 10 prosenttia kerrallaan.',
  google: 'Tee aluksi selkeä suunnitelma.\n\n| Viikko | Juoksu | Kävely |\n|---|---|---|\n| 1–2 | 1 min | 2 min |\n| 3–4 | 2 min | 2 min |\n| 5–6 | 5 min | 1 min |\n\nLisää kahdesti viikossa lihaskuntoa jaloille ja keskivartalolle. Se vähentää rasitusvammoja.',
  merge: 'Aloita juoksun ja kävelyn vuorottelulla kolmesti viikossa ja pidä välipäivät.\n\n1. **Lämmittele** kävelemällä 5 minuuttia.\n2. **Viikot 1–2:** juokse 1 minuutti ja kävele 2 minuuttia, 8 kertaa.\n3. **Viikot 3–6:** pidennä juoksuosuuksia vähitellen 5 minuuttiin.\n4. **Tue harjoittelua** vaimentavilla kengillä ja lihaskunnolla kahdesti viikossa.\n\nVauhti on sopiva, kun pystyt puhumaan. Lisää viikkomäärää enintään 10 prosenttia kerrallaan.\n\n## Ristiriidat\n\nMallit suosittelevat eri määrää lenkkejä: yksi kolmea, toinen kahdesta kolmeen. Kaksi riittää alkuun, jos palautuminen tuntuu hitaalta.',
};

export function startMock(port) {
  const codes = new Map();
  const validKeys = new Set(['sk-or-v1-testiavain1234']);
  const state = { requests: [], validKeys, lastAuthQuery: null };

  const json = (res, status, body, headers = {}) => {
    res.writeHead(status, { 'content-type': 'application/json', ...headers });
    res.end(JSON.stringify(body));
  };
  const read = async (req) => {
    let text = '';
    for await (const part of req) text += part;
    return JSON.parse(text || '{}');
  };
  const keyOf = (req) => (req.headers.authorization ?? '').replace('Bearer ', '');
  const HTTP_ERRORS = {
    401: { code: 401, message: 'User not found.' },
    402: { code: 402, message: 'Insufficient credits', metadata: { limit_source: 'openrouter_credits' } },
    varattu: { code: 402, message: 'In-flight', metadata: { limit_source: 'openrouter_in_flight_budget', reason: 'in_flight_budget_exhausted' } },
    kuluraja: { code: 403, message: 'Key limit exceeded', metadata: { limit_source: 'openrouter_key_limit' } },
    404: { code: 404, message: 'No endpoints found' },
    429: { code: 429, message: 'Rate limit exceeded', metadata: { error_type: 'rate_limit_exceeded' } },
    503: { code: 503, message: 'No provider' },
  };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${port}`);
    const route = `${req.method} ${url.pathname}`;

    if (route === 'GET /auth') {
      const q = Object.fromEntries(url.searchParams);
      state.lastAuthQuery = q;
      const code = randomBytes(12).toString('hex');
      codes.set(code, q.code_challenge);
      const back = new URL(q.callback_url);
      back.searchParams.set('code', code);
      back.searchParams.set('state', q.state);
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(`<h1>Testi-OpenRouter</h1><a id="ok" href="${back}">Hyväksy</a> <a id="no" href="${q.callback_url}">Kiellä</a>`);
      return;
    }
    if (route === 'POST /api/v1/auth/keys') {
      const { code, code_verifier, code_challenge_method } = await read(req);
      const challenge = createHash('sha256').update(code_verifier ?? '').digest('base64url');
      if (code_challenge_method !== 'S256' || !codes.has(code) || codes.get(code) !== challenge) {
        return json(res, 403, { error: { code: 403, message: 'Invalid code or code_verifier' } });
      }
      codes.delete(code);
      const key = `sk-or-v1-${randomBytes(16).toString('hex')}`;
      validKeys.add(key);
      return json(res, 200, { key, user_id: 'user_test' });
    }
    if (!validKeys.has(keyOf(req))) return json(res, 401, { error: { code: 401, message: 'User not found.' } });
    if (route === 'GET /api/v1/key') {
      return json(res, 200, { data: { label: 'Connect AI', limit: 2, limit_remaining: 1.75, usage: 0.25, expires_at: '2027-03-23T00:00:00Z' } });
    }
    if (route === 'GET /api/v1/credits') return json(res, 200, { data: { total_credits: 10, total_usage: 1.5 } });
    if (route !== 'POST /api/v1/chat/completions') return json(res, 404, { error: { code: 404, message: 'Not found' } });

    const body = await read(req);
    const question = body.messages.at(-1).content;
    const entry = { model: body.model, messages: body.messages, session: body.session_id, title: req.headers['x-openrouter-title'], aborted: false, done: false };
    state.requests.push(entry);
    res.on('close', () => {
      if (!entry.done) entry.aborted = true;
    });

    const trigger = /\[(\w+)\]/.exec(question)?.[1];
    if (trigger && HTTP_ERRORS[trigger]) {
      const error = HTTP_ERRORS[trigger];
      return json(res, error.code, { error }, trigger === '429' || trigger === 'varattu' ? { 'retry-after': '12' } : {});
    }

    const ACTUAL = { 'openrouter/auto': 'anthropic/claude-haiku-5.5' };
    // Aliaksen tilalle palautetaan todellinen malli, kuten OpenRouter tekee.
    const ALIASES = { '~anthropic/claude-sonnet-latest': 'anthropic/claude-sonnet-5.6-20261221', '~openai/gpt-sol-latest': 'openai/gpt-6.2-sol', '~google/gemini-pro-latest': 'google/gemini-4-carbon' };
    const model = ACTUAL[body.model] ?? ALIASES[body.model] ?? body.model.replace('~', '');
    const merging = body.messages[0].role === 'system';
    const text = question.includes('juoksuharrastu')
      ? DEMO[merging ? 'merge' : model.replace('~', '').split('/')[0]]
      : merging
      ? 'Suomen **pääkaupunki** on Helsinki.\n\n- Asukkaita on noin 690 000.\n- Se perustettiin vuonna 1550.\n\n## Ristiriidat\n\nMallit antoivat eri väkiluvun.'
      : trigger === 'pitka' || trigger === 'keski'
        ? Array.from({ length: trigger === 'pitka' ? 400 : 60 }, (_, i) => `sana${i}`).join(' ')
        : trigger === 'md'
          ? '# Otsikko\n\nTeksti, jossa on **lihavointi** ja `koodi`.\n\n```js\nconst vastaus = 42; // ' + 'pitkä rivi '.repeat(12) + '\n```\n\n| Malli | Hinta | Nopeus | Laatu |\n|---|---|---|---|\n| A | 1 € | nopea | hyvä |\n\n<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>\n\n![kuva](https://example.com/a.png)'
          : `Vastaus mallilta ${model}: ${question.replace(/\[\w+\]/, '').slice(0, 60)} Helsinki on Suomen pääkaupunki. Se sijaitsee Suomenlahden rannalla.`;

    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const send = (data) => res.write(`data: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`);
    const chunk = (delta, finish_reason = null) => ({ id: 'gen-1', object: 'chat.completion.chunk', model, choices: [{ index: 0, delta, finish_reason }] });
    res.write(': OPENROUTER PROCESSING\n\n');

    const words = text.split(/(?<= )/);
    for (const [index, word] of words.entries()) {
      if (res.destroyed || entry.aborted) return;
      if (index === 5 && trigger === 'kesken') {
        entry.done = true;
        send({ ...chunk({ content: '' }, 'error'), error: { code: 502, message: 'Provider disconnected', metadata: { error_type: 'provider_unavailable' } } });
        return res.end();
      }
      if (index === 5 && trigger === 'katko') {
        entry.done = true;
        return res.destroy();
      }
      send(chunk({ role: 'assistant', content: word }));
      await new Promise((r) => setTimeout(r, 25));
    }
    send(chunk({}, 'stop'));
    send({ ...chunk({}, 'stop'), usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30, cost: 0.0012 } });
    send('[DONE]');
    entry.done = true;
    res.end();
  });

  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve({ state, close: () => server.close() })));
}
