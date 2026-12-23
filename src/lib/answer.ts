import { ConnectError } from './api.ts';
import { streamChat, type OutgoingMessage } from './stream.ts';
import type { Answer } from './types.ts';

export const newAnswer = (model: string): Answer => ({
  model,
  actualModel: null,
  content: '',
  status: 'streaming',
  error: null,
  startedAt: Date.now(),
  ms: null,
  cost: null,
});

/** Hakee yhden vastauksen ja kertoo sen vaiheista patch-kutsuilla. Ei koskaan heitä virhettä. */
export async function runAnswer(
  options: { model: string; messages: OutgoingMessage[]; sessionId?: string; signal: AbortSignal },
  patch: (change: Partial<Answer>) => void,
): Promise<void> {
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);
  try {
    const result = await streamChat({ ...options, onUpdate: patch });
    patch({ ...result, status: 'done', ms: elapsed() });
  } catch (error) {
    if (options.signal.aborted) patch({ status: 'stopped', ms: elapsed() });
    else patch({ status: 'error', ms: elapsed(), error: error instanceof ConnectError ? error.detail : { code: 'server' } });
  }
}

/** Sivun sulkeminen katkaisee striimin, joten tallennettu "kesken"-tila tarkoittaa keskeytynyttä vastausta. */
export function settleAnswer<T extends Answer>(answer: T): T {
  return answer.status === 'streaming' ? { ...answer, status: 'error', error: { code: 'interrupted' } } : answer;
}
