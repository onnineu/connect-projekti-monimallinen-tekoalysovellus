import { describe, expect, it } from 'vitest';
import { AIS, type Ai } from '../../shared/ais.ts';
import { readUpstreamError } from '../../shared/errors.ts';
import { ConnectError } from '../../src/lib/api.ts';
import { describeError } from '../../src/lib/errorTexts.ts';
import { readStream } from '../../src/lib/stream.ts';

/** Pilkkoo tekstin pieniin paloihin, jotta myös kesken merkin katkeavat palat tulevat testatuiksi. */
function body(events: unknown[], size = 7): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(': waiting for the model\n\n' + events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''));
  return new ReadableStream({
    start(controller) {
      for (let i = 0; i < bytes.length; i += size) controller.enqueue(bytes.slice(i, i + size));
      controller.close();
    },
  });
}
const signal = new AbortController().signal;
const read = (ai: Ai, events: unknown[], onUpdate = () => {}) => readStream(ai, body(events), signal, onUpdate);
const codeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => 'ok',
    (error) => (error instanceof ConnectError ? error.detail.code : 'muu'),
  );

const choice = (delta: object, finish_reason: string | null = null) => ({ choices: [{ index: 0, delta, finish_reason }] });

const STREAMS = {
  claude: {
    start: [{ type: 'message_start', message: { model: 'claude-x' } }, { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'mietin' } }],
    text: (text: string) => ({ type: 'content_block_delta', delta: { type: 'text_delta', text } }),
    end: (stop_reason = 'end_turn') => [{ type: 'message_delta', delta: { stop_reason }, usage: { input_tokens: 10, output_tokens: 32 } }, { type: 'message_stop' }],
    cut: 'max_tokens',
    blocked: 'refusal',
    error: { type: 'error', error: { type: 'overloaded_error', message: 'x' } },
  },
  gpt: {
    start: [{ type: 'response.created', response: { model: 'gpt-x' } }],
    text: (delta: string) => ({ type: 'response.output_text.delta', delta }),
    end: (reason?: string) => [{ type: reason ? 'response.incomplete' : 'response.completed', response: { incomplete_details: reason ? { reason } : null, usage: { total_tokens: 42 } } }],
    cut: 'max_output_tokens',
    blocked: 'content_filter',
    error: { type: 'error', code: 'server_overloaded_unknown', message: 'x' },
  },
  gemini: {
    start: [{ candidates: [{ content: { parts: [{ text: 'mietin', thought: true }] } }], modelVersion: 'gemini-x' }],
    text: (text: string) => ({ candidates: [{ content: { parts: [{ text }] } }] }),
    end: (finishReason = 'STOP') => [{ candidates: [{ finishReason }], usageMetadata: { totalTokenCount: 42 } }],
    cut: 'MAX_TOKENS',
    blocked: 'SAFETY',
    error: { error: { code: 503, status: 'UNAVAILABLE', message: 'x' } },
  },
  grok: {
    start: [{ type: 'response.created', response: { model: 'grok-x' } }, { type: 'response.reasoning_summary_text.delta', delta: 'mietin' }],
    text: (delta: string) => ({ type: 'response.output_text.delta', delta }),
    end: (reason?: string) => [{ type: reason ? 'response.incomplete' : 'response.done', response: { incomplete_details: reason ? { reason } : null, usage: { total_tokens: 42 } } }],
    cut: 'max_output_tokens',
    blocked: 'content_filter',
    error: { type: 'error', code: 'jokin', message: 'x' },
  },
  mistral: {
    start: [{ model: 'mistral-x', ...choice({ role: 'assistant', content: [{ type: 'thinking', thinking: [{ type: 'text', text: 'mietin' }] }] }) }],
    text: (text: string) => choice({ content: [{ type: 'text', text }] }),
    end: (reason = 'stop') => [{ ...choice({ content: '' }, reason), usage: { total_tokens: 42 } }],
    cut: 'model_length',
    blocked: 'content_filter',
    error: choice({ content: '' }, 'error'),
  },
  deepseek: {
    start: [{ model: 'deepseek-x', ...choice({ role: 'assistant', content: null, reasoning_content: 'mietin' }) }],
    text: (content: string) => choice({ content }),
    // Tokenit tulevat vasta vastauksen päättymisen jälkeen.
    end: (reason = 'stop') => [choice({ content: '' }, reason), { choices: [], usage: { total_tokens: 42 } }],
    cut: 'length',
    blocked: 'content_filter',
    error: choice({ content: '' }, 'insufficient_system_resource'),
  },
};
const PREFIXES = { claude: 'anthropic/claude-x', gpt: 'openai/gpt-x', gemini: 'google/gemini-x', grok: 'x-ai/grok-x', mistral: 'mistralai/mistral-x', deepseek: 'deepseek/deepseek-x' };

describe.each(AIS)('striimin luku: %s', (ai) => {
  const s = STREAMS[ai];

  it('kokoaa vastauksen ja lukee mallin ja tokenit, mutta ei näytä mallin mietintää', async () => {
    const result = await read(ai, [...s.start, s.text('Hyvää '), s.text('päivää'), ...s.end()]);
    expect(result).toEqual({ content: 'Hyvää päivää', actualModel: PREFIXES[ai], tokens: 42, truncated: false });
  });

  it('tunnistaa katkenneen, tyhjän, liian pitkän ja estetyn vastauksen', async () => {
    expect(await codeOf(read(ai, [...s.start, s.text('Alku')]))).toBe('interrupted');
    expect(await codeOf(read(ai, [...s.start, ...s.end()]))).toBe('empty');
    expect((await read(ai, [...s.start, s.text('Alku'), ...s.end(s.cut)])).truncated).toBe(true);
    expect(await codeOf(read(ai, [...s.start, ...s.end(s.blocked)]))).toBe('blocked');
  });

  it('kertoo kesken tulleesta virheestä', async () => {
    expect(await codeOf(read(ai, [...s.start, s.text('Alku'), s.error]))).toBe(ai === 'gpt' || ai === 'grok' || ai === 'mistral' ? 'server' : 'model_unavailable');
    expect(await codeOf(read(ai, [{ connect_error: { code: 'rate_limited' } }]))).toBe('rate_limited');
  });
});

describe('Clauden varamalli', () => {
  it('kertoo, mikä malli vastasi loppuun', async () => {
    const s = STREAMS.claude;
    const swap = { type: 'content_block_start', content_block: { type: 'fallback', from: { model: 'claude-x' }, to: { model: 'claude-y' } } };
    expect((await read('claude', [...s.start, swap, s.text('Hei'), ...s.end()])).actualModel).toBe('anthropic/claude-y');
  });
});

describe('yritysten virheiden tulkinta', () => {
  const claude = (type: string, message = '', details?: object) => ({ type: 'error', error: { type, message, details } });
  const gpt = (code: string | null, type = 'invalid_request_error', message = '') => ({ error: { code, type, message } });
  const gemini = (status: string, details: object[] = []) => ({ error: { status, message: '', details } });
  const mistral = (type: string, code: string) => ({ object: 'error', message: '', type, param: null, code });
  it.each([
    [401, claude('authentication_error'), 'invalid_key'],
    [402, claude('billing_error'), 'no_credits'],
    [400, claude('invalid_request_error', 'Your credit balance is too low'), 'no_credits'],
    [400, claude('invalid_request_error', 'You have reached your specified API usage limits.'), 'spend_limit'],
    [400, claude('invalid_request_error', 'prompt is too long: 2000000 tokens'), 'too_long'],
    [400, claude('invalid_request_error', 'jotain muuta'), 'bad_request'],
    [429, claude('rate_limit_error'), 'rate_limited'],
    [429, claude('rate_limit_error', '', { error_code: 'enforced_spend_limit_reached' }), 'spend_limit'],
    [529, claude('overloaded_error'), 'model_unavailable'],
    [401, gpt('invalid_api_key'), 'invalid_key'],
    [429, gpt('insufficient_quota', 'insufficient_quota'), 'no_credits'],
    [429, gpt('rate_limit_exceeded', 'requests'), 'rate_limited'],
    [404, gpt('model_not_found'), 'model_unavailable'],
    [400, gpt('context_length_exceeded'), 'too_long'],
    [400, gemini('INVALID_ARGUMENT', [{ reason: 'API_KEY_INVALID' }]), 'invalid_key'],
    [400, gemini('FAILED_PRECONDITION'), 'no_credits'],
    [403, gemini('PERMISSION_DENIED'), 'forbidden'],
    [503, gemini('UNAVAILABLE'), 'model_unavailable'],
    [400, { code: 'invalid-argument', error: 'Incorrect API key provided: xa***56.' }, 'invalid_key'],
    [400, { code: 'invalid-argument', error: 'Invalid request' }, 'bad_request'],
    [403, { code: 'permission-denied', error: 'Your team has either used all available credits or reached its monthly spending limit.' }, 'no_credits'],
    [403, { code: 'permission-denied', error: 'You cannot use this model' }, 'forbidden'],
    [401, { detail: 'Invalid API Key' }, 'invalid_key'],
    [402, mistral('billing_wallet_depleted', '2308'), 'no_credits'],
    [402, mistral('jokin', '2310'), 'spend_limit'],
    [400, mistral('invalid_model', '1500'), 'model_unavailable'],
    [400, mistral('invalid_request_prompt_too_long', '3059'), 'too_long'],
    [402, gpt('invalid_request_error', 'unknown_error', 'Insufficient Balance'), 'no_credits'],
    [400, gpt('invalid_request_error', 'invalid_request_error', 'Content Exists Risk'), 'blocked'],
    [422, gpt('invalid_request_error', 'invalid_request_error', 'x'), 'bad_request'],
    [502, null, 'model_unavailable'],
    [504, '<html>', 'timeout'],
    [500, null, 'server'],
  ] as const)('%s %j → %s', (status, error, code) => {
    expect(readUpstreamError(status, error).code).toBe(code);
  });

  it('lukee Googlen ilmoittaman odotusajan', () => {
    expect(readUpstreamError(429, gemini('RESOURCE_EXHAUSTED', [{ retryDelay: '12.4s' }]))).toEqual({ code: 'rate_limited', retryAfter: 12.4 });
  });

  it('näyttää virheen oikean yrityksen nimellä ja kestää vanhat virhekoodit', () => {
    expect(describeError({ code: 'no_credits' }, 'openai/gpt-x').title).toBe('Your OpenAI account has no credits');
    expect(describeError({ code: 'key_limit' as never }, 'openrouter/auto').title).toContain('temporary problem');
  });
});
