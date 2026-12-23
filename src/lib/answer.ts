import { toApiError } from './api.ts';
import { streamChat, type Question } from './stream.ts';
import type { Answer } from './types.ts';

export const newAnswer = (model: string): Answer => ({
  model,
  actualModel: null,
  content: '',
  status: 'streaming',
  error: null,
  startedAt: Date.now(),
  ms: null,
  tokens: null,
});

/** Hakee yhden vastauksen ja kertoo sen vaiheista patch-kutsuilla. Ei koskaan heitä virhettä. Palauttaa mahdollisen virheen. */
export async function runAnswer(
  question: Question,
  signal: AbortSignal,
  patch: (change: Partial<Answer>) => void,
): Promise<Answer['error']> {
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);
  try {
    const result = await streamChat(question, signal, patch);
    patch({ ...result, status: 'done', ms: elapsed() });
  } catch (error) {
    if (signal.aborted) patch({ status: 'stopped', ms: elapsed() });
    else {
      const detail = toApiError(error);
      patch({ status: 'error', ms: elapsed(), error: detail });
      return detail;
    }
  }
  return null;
}

/** Sivun sulkeminen katkaisee striimin, joten tallennettu "kesken"-tila tarkoittaa keskeytynyttä vastausta. */
export function settleAnswer<T extends Answer>(answer: T): T {
  return answer.status === 'streaming' ? { ...answer, status: 'error', error: { code: 'interrupted' } } : answer;
}
