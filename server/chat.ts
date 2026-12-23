import { readUpstreamError, type ApiError } from '../shared/errors.ts';

/** Netlify Edge vaatii vastauksen otsakkeet 40 sekunnissa. Tätä hitaampi malli saa odotusstriimin. */
const HEADER_DEADLINE_MS = 20_000;
const HEARTBEAT_MS = 10_000;

const SSE_HEADERS = {
  'content-type': 'text/event-stream; charset=utf-8',
  'cache-control': 'no-store, no-transform',
  'x-accel-buffering': 'no',
};

export async function toApiError(response: Response): Promise<ApiError> {
  const error = readUpstreamError(response.status, await response.json().catch(() => null));
  const retryAfter = Number(response.headers.get('retry-after'));
  return retryAfter > 0 ? { ...error, retryAfter } : error;
}

type Outcome = { response: Response } | { failure: true };

/**
 * Välittää yrityksen striimin selaimeen koskematta sisältöön: selain tulkitsee sen itse (src/lib/stream.ts).
 * Kun selain katkaisee yhteyden, myös pyyntö yritykselle katkeaa.
 */
export async function relayChat(
  start: (signal: AbortSignal) => Promise<Response>,
  clientSignal: AbortSignal,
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
    return Response.json({ error: await toApiError(first.response) }, { status: 502 });
  }

  return new Response(waitingStream(pending, abort), { headers: SSE_HEADERS });
}

function waitingStream(pending: Promise<Outcome>, abort: AbortController): ReadableStream<Uint8Array> {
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
      const error: ApiError = 'response' in outcome ? await toApiError(outcome.response) : { code: 'network' };
      await writer.write(encoder.encode(`data: ${JSON.stringify({ connect_error: error })}\n\n`));
      await writer.close();
    } catch {
      abort.abort();
    }
  })();
  return readable;
}
