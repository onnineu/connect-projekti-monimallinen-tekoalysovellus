import { classifyUpstreamError, type ApiError } from '../shared/errors.ts';

/** Netlify Edge vaatii vastauksen otsakkeet 40 sekunnissa. Tätä hitaampi malli saa odotusstriimin. */
const HEADER_DEADLINE_MS = 20_000;
const HEARTBEAT_MS = 10_000;

const SSE_HEADERS = {
  'content-type': 'text/event-stream; charset=utf-8',
  'cache-control': 'no-store, no-transform',
  'x-accel-buffering': 'no',
};

export interface ChatRequest {
  model: string;
  messages: { role: 'user' | 'assistant' | 'system'; content: string }[];
  sessionId?: string;
}

const ROLES = new Set(['user', 'assistant', 'system']);

export function parseChatRequest(input: unknown): ChatRequest | null {
  if (!input || typeof input !== 'object') return null;
  const { model, messages, sessionId } = input as Record<string, unknown>;
  if (typeof model !== 'string' || !/^~?[\w.-]+\/[\w.:-]+$/.test(model)) return null;
  if (!Array.isArray(messages) || messages.length === 0) return null;
  const valid = messages.every((m) => m && ROLES.has(m.role) && typeof m.content === 'string' && m.content.length > 0);
  if (!valid) return null;
  return {
    model,
    messages: messages.map((m) => ({ role: m.role, content: m.content })),
    sessionId: typeof sessionId === 'string' && sessionId.length <= 128 ? sessionId : undefined,
  };
}

export async function toApiError(response: Response): Promise<ApiError> {
  const body = (await response.json().catch(() => null)) as { error?: Parameters<typeof classifyUpstreamError>[1] } | null;
  const retryAfter = Number(response.headers.get('retry-after'));
  return {
    code: classifyUpstreamError(response.status, body?.error),
    ...(retryAfter > 0 ? { retryAfter } : {}),
  };
}

type Outcome = { response: Response } | { failure: true };

/**
 * Välittää OpenRouterin striimin selaimeen koskematta sisältöön.
 * Kun selain katkaisee yhteyden, myös pyyntö OpenRouteriin katkeaa.
 */
export async function relayChat(
  start: (signal: AbortSignal) => Promise<Response>,
  clientSignal: AbortSignal,
  describe: (response: Response) => Promise<{ error: ApiError; status: number }>,
): Promise<Response> {
  const abort = new AbortController();
  if (clientSignal.aborted) abort.abort();
  clientSignal.addEventListener('abort', () => abort.abort(), { once: true });

  const pending: Promise<Outcome> = start(abort.signal).then(
    (response) => ({ response }),
    () => ({ failure: true as const }),
  );

  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), HEADER_DEADLINE_MS);
  });
  const first = await Promise.race([pending, deadline]);
  clearTimeout(timer);

  if (first) {
    if ('failure' in first) return Response.json({ error: { code: 'network' } satisfies ApiError }, { status: 502 });
    if (first.response.ok) return new Response(first.response.body, { headers: SSE_HEADERS });
    const { error, status } = await describe(first.response);
    return Response.json({ error }, { status });
  }

  return new Response(waitingStream(pending, abort, describe), { headers: SSE_HEADERS });
}

function waitingStream(
  pending: Promise<Outcome>,
  abort: AbortController,
  describe: (response: Response) => Promise<{ error: ApiError }>,
): ReadableStream<Uint8Array> {
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const encoder = new TextEncoder();
  void (async () => {
    const writer = writable.getWriter();
    // Jos selain sulkee yhteyden odotuksen aikana, mallia ei enää odoteta.
    // releaseLock() hylkää closed-lupauksen myös onnistuneessa vaihdossa, joten se erotetaan lipulla.
    let waiting = true;
    writer.closed.catch(() => {
      if (waiting) abort.abort();
    });
    const beat = setInterval(() => void writer.write(encoder.encode(': waiting for the model\n\n')).catch(() => {}), HEARTBEAT_MS);
    void writer.write(encoder.encode(': waiting for the model\n\n')).catch(() => {});
    const outcome = await pending;
    clearInterval(beat);
    try {
      if ('response' in outcome && outcome.response.ok && outcome.response.body) {
        waiting = false;
        writer.releaseLock();
        await outcome.response.body.pipeTo(writable);
        return;
      }
      const error: ApiError = 'response' in outcome ? (await describe(outcome.response)).error : { code: 'network' };
      await writer.write(encoder.encode(`data: ${JSON.stringify({ connect_error: error })}\n\n`));
      await writer.close();
    } catch {
      abort.abort();
    }
  })();
  return readable;
}
