import { PREFIX } from '../../shared/ais.ts';
import type { ErrorCode } from '../../shared/errors.ts';
import { ConnectError } from './api.ts';
import { use } from './claude.ts';
import { tierOf } from './claudeModels.ts';
import { anyModel } from './models.ts';
import type { OnUpdate, Question, StreamResult } from './stream.ts';

/** Clauden virhekoodit sovelluksen omiksi. Muut ovat tilapäisiä häiriöitä. */
const CODES: Record<string, ErrorCode> = {
  not_granted: 'forbidden',
  sampling_disabled: 'forbidden',
  not_declared: 'forbidden',
  capability_disabled: 'forbidden',
  capability_removed: 'forbidden',
  session_expired: 'not_connected',
  rate_limited: 'rate_limited',
  queue_overflow: 'rate_limited',
  prompt_too_large: 'too_long',
  refused: 'blocked',
  empty_completion: 'empty',
  invalid_request: 'bad_request',
  transform_error: 'bad_request',
};

/** Kysyy Claudelta katsojan omalla Claude-tilillä. */
export async function askClaude({ model, messages }: Question, signal: AbortSignal, onUpdate: OnUpdate): Promise<StreamResult> {
  const stopped = new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  const sample = await Promise.race([use('sample'), stopped]);
  if (!sample) throw new ConnectError({ code: 'not_connected' });

  const id = model.slice(PREFIX.claude.length);
  // Ohjeilla ei ole omaa roolia, joten ne lähetetään käyttäjän ensimmäisenä viestinä.
  const input = messages.map(({ role, content }) => ({ role: role === 'assistant' ? role : ('user' as const), content }));
  try {
    const { text, truncated, modelApplied } = await sample(input, {
      signal,
      cache: false,
      model: id,
      modelTier: tierOf(id),
      onText: (update) => onUpdate({ content: update.text, actualModel: null }),
    });
    // Ilman modelApplied-tietoa jokin muu Claude-malli vastasi, eikä sen nimeä kerrota.
    return { content: text, truncated, tokens: null, actualModel: modelApplied ? model : anyModel('claude') };
  } catch (error) {
    if (signal.aborted) throw error;
    const { code = '', reason, text = '' } = (error ?? {}) as { code?: string; reason?: string; text?: string };
    onUpdate({ content: text, actualModel: null });
    if (reason === 'usage_limit') throw new ConnectError({ code: 'spend_limit' });
    throw new ConnectError({ code: CODES[code] ?? (text ? 'interrupted' : 'server') });
  }
}
