/**
 * Anthropicia, OpenAI:ta ja Googlea jäljittelevä testipalvelin. Vastausmuodot noudattavat niiden dokumentaatiota.
 * Viestissä oleva [koodi] käynnistää virhetilanteen, esim. [saldo] tai [kesken].
 */
import { createServer } from 'node:http';

/** Esimerkkivastaukset kuvakaappauksia varten. */
const DEMO = {
  claude: 'Start slowly and let your body adjust.\n\n**The first four weeks**\n\n1. Walk for 5 minutes to warm up.\n2. Alternate: run for 1 minute, walk for 2 minutes. Repeat 8 times.\n3. Train three times a week with rest days in between.\n\nThe pace is right when you can still talk.',
  gpt: 'What matters most is regularity, not speed.\n\n- **Shoes:** get running shoes with good cushioning.\n- **Amount:** 2–3 runs a week, 20–30 minutes each.\n- **Goal:** 5 kilometers without stopping in about 8–10 weeks.\n\nIncrease your weekly distance by no more than 10 percent at a time.',
  gemini: 'Start with a clear plan.\n\n| Week | Run | Walk |\n|---|---|---|\n| 1–2 | 1 min | 2 min |\n| 3–4 | 2 min | 2 min |\n| 5–6 | 5 min | 1 min |\n\nAdd strength training for your legs and core twice a week. It lowers the risk of overuse injuries.',
  merge: 'Start by alternating running and walking three times a week, with rest days in between.\n\n1. **Warm up** by walking for 5 minutes.\n2. **Weeks 1–2:** run for 1 minute and walk for 2 minutes, 8 times.\n3. **Weeks 3–6:** gradually extend the running parts to 5 minutes.\n4. **Support your training** with cushioned shoes and strength training twice a week.\n\nThe pace is right when you can still talk. Increase your weekly distance by no more than 10 percent at a time.\n\n## Disagreements\n\nThe models recommend a different number of runs: one says three, another two to three. Two is enough at first if you recover slowly.',
};

/** Testiavaimet. Oikeita avaimia ei käytetä testeissä missään. */
export const KEYS = {
  claude: 'sk-ant-api03-testiavain-claude-1234',
  gpt: 'sk-proj-testiavain-chatgpt-5678',
  gemini: 'AIzaTestiavainGeminille-00009012',
};

const claudeModel = (id, display_name, created_at, fallbacks = []) => ({
  type: 'model', id, display_name, created_at, lifecycle: 'active', line: id.split('-')[1], max_input_tokens: 1_000_000, max_tokens: 128_000,
  allowed_fallback_models: fallbacks, capabilities: { thinking: { supported: true } },
});
const gptModel = (id, created) => ({ id, object: 'model', created, owned_by: 'openai' });
const geminiModel = (id, displayName, methods = ['generateContent', 'countTokens']) => ({
  name: `models/${id}`, displayName, inputTokenLimit: 1_048_576, outputTokenLimit: 65_536, supportedGenerationMethods: methods, thinking: true,
});

const MODELS = {
  claude: { has_more: false, data: [
    claudeModel('claude-haiku-5-5', 'Claude Haiku 5.5', '2026-10-01T00:00:00Z'),
    claudeModel('claude-opus-5-6', 'Claude Opus 5.6', '2026-12-01T00:00:00Z', ['claude-opus-4-8']),
    claudeModel('claude-sonnet-5-6', 'Claude Sonnet 5.6', '2026-12-02T00:00:00Z', ['claude-sonnet-5']),
    claudeModel('claude-opus-4-8', 'Claude Opus 4.8', '2026-03-01T00:00:00Z'),
  ] },
  gpt: { object: 'list', data: [
    gptModel('gpt-6-luna', 1_780_000_000), gptModel('gpt-6.2-sol', 1_790_000_000), gptModel('gpt-6.2-sol-2026-10-05', 1_790_000_000),
    gptModel('gpt-6.1-terra', 1_785_000_000), gptModel('gpt-audio-2', 1_791_000_000), gptModel('text-embedding-3-large', 1_700_000_000),
  ] },
  gemini: { models: [
    geminiModel('gemini-3-flash', 'Gemini 3 Flash'), geminiModel('gemini-4-pro', 'Gemini 4 Pro'), geminiModel('gemini-4-flash', 'Gemini 4 Flash'),
    geminiModel('gemini-4-flash-image', 'Gemini 4 Flash Image'), geminiModel('gemini-embedding-2', 'Gemini Embedding 2', ['embedContent']),
  ] },
};

/** Yritysten virheet omissa muodoissaan: [HTTP-tila, runko, otsakkeet]. */
const claudeError = (status, type, message, details) => [status, { type: 'error', error: { type, message, ...(details ? { details } : {}) } }];
const gptError = (status, code, type, message) => [status, { error: { message, type, param: null, code } }];
const geminiError = (code, status, details = []) => [code, { error: { code, message: status, status, details } }];
const ERRORS = {
  claude: {
    avain: claudeError(401, 'authentication_error', 'invalid x-api-key'),
    saldo: claudeError(400, 'invalid_request_error', 'Your credit balance is too low to access the Anthropic API.'),
    kuluraja: claudeError(429, 'rate_limit_error', 'You have reached your API usage limits.', { error_code: 'enforced_spend_limit_reached' }),
    ruuhka: [...claudeError(429, 'rate_limit_error', 'Rate limited'), { 'retry-after': '12' }],
    poissa: claudeError(529, 'overloaded_error', 'Overloaded'),
  },
  gpt: {
    avain: gptError(401, 'invalid_api_key', 'invalid_request_error', 'Incorrect API key provided'),
    saldo: gptError(429, 'insufficient_quota', 'insufficient_quota', 'You exceeded your current quota'),
    kielto: gptError(403, null, 'invalid_request_error', 'Missing scopes'),
    pitkahistoria: gptError(400, 'context_length_exceeded', 'invalid_request_error', 'Too long'),
  },
  gemini: {
    avain: geminiError(400, 'INVALID_ARGUMENT', [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID' }]),
    saldo: geminiError(400, 'FAILED_PRECONDITION'),
    ruuhka: geminiError(429, 'RESOURCE_EXHAUSTED', [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '12s' }]),
  },
};

const LOREM = (count) => Array.from({ length: count }, (_, i) => `sana${i}`).join(' ');
const MARKDOWN = '# Otsikko\n\nTeksti, jossa on **lihavointi** ja `koodi`.\n\n```js\nconst vastaus = 42; // ' + 'pitkä rivi '.repeat(12) + '\n```\n\n| Malli | Hinta | Nopeus | Laatu |\n|---|---|---|---|\n| A | 1 € | nopea | hyvä |\n\n<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>\n\n![kuva](https://example.com/a.png)';
const MERGED = 'The **capital** of Finland is Helsinki.\n\n- It has about 690,000 residents.\n- It was founded in 1550.\n\n## Disagreements\n\nThe models gave different populations.';

function answerFor({ ai, model, system, question, trigger }) {
  if (question.includes('How do I start running')) return DEMO[system ? 'merge' : ai];
  if (system) return MERGED;
  if (trigger === 'pitka') return LOREM(400);
  if (trigger === 'keski') return LOREM(60);
  if (trigger === 'md') return MARKDOWN;
  return `Answer from ${model}: ${question.replace(/\[\w+\]/, '').slice(0, 60)} Helsinki is the capital of Finland. It is on the coast of the Gulf of Finland.`;
}

/** Striimit yritysten omissa muodoissa: alku, yksi sana, loppu ja kesken tuleva virhe. */
const FORMATS = {
  claude: {
    start: ({ model, trigger, body }) => {
      // Suojaus esti viestin, ja varamalli vastaa sen puolesta.
      const swapped = trigger === 'vara' && body.fallbacks === 'default' ? 'claude-sonnet-5' : model;
      return [
        ['message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: swapped, content: [], usage: { input_tokens: 10, output_tokens: 1 } } }],
        ['content_block_start', { index: 0, content_block: { type: 'thinking', thinking: '' } }],
        ['content_block_stop', { index: 0 }],
        ['content_block_start', { index: 1, content_block: { type: 'text', text: '' } }],
        ['ping', {}],
      ];
    },
    word: (text) => [['content_block_delta', { index: 1, delta: { type: 'text_delta', text } }]],
    end: ({ trigger }) => [
      ['content_block_stop', { index: 1 }],
      ['message_delta', { delta: { stop_reason: trigger === 'esto' ? 'refusal' : 'end_turn' }, usage: { input_tokens: 10, output_tokens: 32 } }],
      ['message_stop', {}],
    ],
    fail: () => [['error', { error: { type: 'overloaded_error', message: 'Overloaded' } }]],
  },
  gpt: {
    start: ({ model }) => [['response.created', { response: { id: 'resp_1', model: `${model}-2026-10-05`, status: 'in_progress' } }]],
    word: (delta) => [['response.output_text.delta', { delta, output_index: 0, content_index: 0 }]],
    end: ({ model }) => [['response.completed', { response: { id: 'resp_1', model, status: 'completed', incomplete_details: null, usage: { input_tokens: 10, output_tokens: 32, total_tokens: 42 } } }]],
    fail: () => [['response.failed', { response: { id: 'resp_1', status: 'failed', error: { code: 'server_error', message: 'x' } } }]],
  },
  gemini: {
    start: () => [],
    word: (text, { model }) => [[null, { candidates: [{ content: { role: 'model', parts: [{ text }] }, index: 0 }], modelVersion: model }]],
    end: ({ model }) => [[null, { candidates: [{ content: { role: 'model', parts: [{ text: '' }] }, finishReason: 'STOP', index: 0 }], modelVersion: model, usageMetadata: { totalTokenCount: 42 } }]],
    fail: () => [[null, { error: { code: 503, message: 'x', status: 'UNAVAILABLE' } }]],
  },
};

const keyOf = (req) => req.headers['x-goog-api-key'] ?? (req.headers.authorization ?? '').replace('Bearer ', '');

/** Purkaa pyynnön yhteen muotoon ja tarkistaa samalla, että se on tehty yrityksen omalla tavalla. */
function readQuestion(ai, path, body) {
  if (ai === 'claude' && path === '/v1/messages' && body.stream && body.max_tokens > 0) {
    return { model: body.model, system: body.system, messages: body.messages };
  }
  if (ai === 'gpt' && path === '/v1/responses' && body.stream && body.store === false) {
    return { model: body.model, system: body.instructions, messages: body.input };
  }
  const model = /^\/v1beta\/models\/([\w.-]+):streamGenerateContent$/.exec(path)?.[1];
  if (ai === 'gemini' && model) {
    const messages = body.contents.map((c) => ({ role: c.role === 'model' ? 'assistant' : c.role, content: c.parts[0].text }));
    return { model, system: body.systemInstruction?.parts[0].text, messages };
  }
  return null;
}

export function startMock(port) {
  const state = { requests: [], keys: { ...KEYS } };
  const json = (res, status, body, headers = {}) => {
    res.writeHead(status, { 'content-type': 'application/json', ...headers });
    res.end(JSON.stringify(body));
  };

  const server = createServer(async (req, res) => {
    const { pathname } = new URL(req.url, `http://localhost:${port}`);
    const [, ai, path] = /^\/(claude|gpt|gemini)(\/.*)$/.exec(pathname) ?? [];
    if (!ai) return json(res, 404, {});
    if (keyOf(req) !== state.keys[ai]) return json(res, ...ERRORS[ai].avain);
    if (req.method === 'GET') return path.endsWith('/models') ? json(res, 200, MODELS[ai]) : json(res, 404, {});

    let text = '';
    for await (const part of req) text += part;
    const body = JSON.parse(text);
    const asked = readQuestion(ai, path, body);
    if (!asked) return json(res, 400, { error: { message: `Unexpected request: ${path}` } });

    const question = asked.messages.at(-1).content;
    const entry = { ai, ...asked, body, headers: req.headers, aborted: false, done: false };
    state.requests.push(entry);
    res.on('close', () => {
      if (!entry.done) entry.aborted = true;
    });

    const trigger = /\[(\w+)\]/.exec(question)?.[1];
    if (ERRORS[ai][trigger]) {
      entry.done = true;
      return json(res, ...ERRORS[ai][trigger]);
    }

    const context = { ai, question, trigger, ...asked, body };
    const format = FORMATS[ai];
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const send = (events) => {
      for (const [type, data] of events) res.write(`${type ? `event: ${type}\n` : ''}data: ${JSON.stringify(type ? { type, ...data } : data)}\n\n`);
    };
    send(format.start(context));
    for (const [index, word] of answerFor(context).split(/(?<= )/).entries()) {
      if (res.destroyed || entry.aborted) return;
      if (index === 5 && (trigger === 'kesken' || trigger === 'katko')) {
        entry.done = true;
        if (trigger === 'katko') return res.destroy();
        send(format.fail());
        return res.end();
      }
      send(format.word(word, context));
      await new Promise((r) => setTimeout(r, 25));
    }
    send(format.end(context));
    entry.done = true;
    res.end();
  });

  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve({ state, close: () => server.close() })));
}
