import { describe, expect, it } from 'vitest';
import { classifyUpstreamError } from '../../shared/errors.ts';
import { ConnectError } from '../../src/lib/api.ts';
import { readStream } from '../../src/lib/stream.ts';

/** Pilkkoo tekstin pieniin paloihin, jotta myös kesken merkin katkeavat palat tulevat testatuiksi. */
function body(text: string, size = 7): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream({
    start(controller) {
      for (let i = 0; i < bytes.length; i += size) controller.enqueue(bytes.slice(i, i + size));
      controller.close();
    },
  });
}
const event = (data: unknown) => `data: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`;
const delta = (content: string, finish_reason: string | null = null) => ({ model: 'a/b', choices: [{ delta: { content }, finish_reason }] });
const signal = new AbortController().signal;
const codeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => 'ok',
    (error) => (error instanceof ConnectError ? error.detail.code : 'muu'),
  );

describe('striimin luku', () => {
  it('kokoaa vastauksen, ohittaa kommentit ja lukee mallin ja hinnan', async () => {
    const updates: string[] = [];
    const result = await readStream(
      body(': OPENROUTER PROCESSING\n\n' + event(delta('Hyvää ')) + event(delta('päivää')) + event({ ...delta('', 'stop'), usage: { cost: 0.002 } }) + event('[DONE]')),
      signal,
      (u) => updates.push(u.content),
    );
    expect(result).toEqual({ content: 'Hyvää päivää', actualModel: 'a/b', cost: 0.002, truncated: false });
    expect(updates.at(-1)).toBe('Hyvää päivää');
  });

  it('kertoo kesken striimin tulleesta virheestä', async () => {
    const error = { ...delta('', 'error'), error: { code: 429, message: 'x', metadata: { error_type: 'rate_limit_exceeded' } } };
    expect(await codeOf(readStream(body(event(delta('Alku')) + event(error)), signal, () => {}))).toBe('rate_limited');
  });

  it('huomaa katkenneen, tyhjän ja liian pitkän vastauksen', async () => {
    expect(await codeOf(readStream(body(event(delta('Alku'))), signal, () => {}))).toBe('interrupted');
    expect(await codeOf(readStream(body(event(delta('', 'stop')) + event('[DONE]')), signal, () => {}))).toBe('empty');
    const cut = await readStream(body(event(delta('Alku', 'length')) + event('[DONE]')), signal, () => {});
    expect(cut.truncated).toBe(true);
  });
});

describe('OpenRouterin virheiden tulkinta', () => {
  it.each([
    [401, {}, 'session_expired'],
    [402, {}, 'no_credits'],
    [402, { metadata: { limit_source: 'openrouter_in_flight_budget' } }, 'budget_busy'],
    [402, { metadata: { limit_source: 'openrouter_credits', reason: 'weight_exceeds_budget' } }, 'too_expensive'],
    [403, { metadata: { limit_source: 'openrouter_key_limit' } }, 'key_limit'],
    [403, { metadata: { error_type: 'content_policy_violation' } }, 'blocked'],
    [400, { metadata: { error_type: 'context_length_exceeded' } }, 'too_long'],
    [404, {}, 'model_unavailable'],
    [429, {}, 'rate_limited'],
    [503, {}, 'model_unavailable'],
    [504, {}, 'timeout'],
    [500, {}, 'server'],
  ] as const)('%s %j → %s', (status, error, code) => {
    expect(classifyUpstreamError(status, error)).toBe(code);
  });
});
