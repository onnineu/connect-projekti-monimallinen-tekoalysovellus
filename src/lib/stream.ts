import { createParser } from 'eventsource-parser';
import { classifyUpstreamError, type ApiError } from '../../shared/errors.ts';
import { ConnectError, request } from './api.ts';

export interface OutgoingMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface StreamOptions {
  model: string;
  messages: OutgoingMessage[];
  sessionId?: string;
  signal: AbortSignal;
  /** Kutsutaan enintään noin 20 kertaa sekunnissa, jotta usean mallin striimit eivät hidasta sivua. */
  onUpdate: (update: { content: string; actualModel: string | null }) => void;
}

export interface StreamResult {
  content: string;
  actualModel: string | null;
  cost: number | null;
  truncated: boolean;
}

interface Chunk {
  model?: string;
  connect_error?: ApiError;
  error?: { code?: number; message?: string; metadata?: Record<string, unknown> };
  choices?: { delta?: { content?: string | null; refusal?: string | null }; finish_reason?: string | null }[];
  usage?: { cost?: number | null };
}

const UPDATE_INTERVAL_MS = 50;

/** Kysyy mallilta ja lukee vastauksen sitä mukaa kun se syntyy. */
export async function streamChat({ model, messages, sessionId, signal, onUpdate }: StreamOptions): Promise<StreamResult> {
  const response = await request('/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model, messages, sessionId }),
    signal,
  });
  if (!response.body) throw new ConnectError({ code: 'interrupted' });
  return readStream(response.body, signal, onUpdate);
}

export async function readStream(
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
  onUpdate: StreamOptions['onUpdate'],
): Promise<StreamResult> {
  const result: StreamResult = { content: '', actualModel: null, cost: null, truncated: false };
  let finished = false;
  let failure: ApiError | null = null;
  let finishReason: string | null = null;
  let lastUpdate = 0;

  const publish = (force = false) => {
    const now = Date.now();
    if (!force && now - lastUpdate < UPDATE_INTERVAL_MS) return;
    lastUpdate = now;
    onUpdate({ content: result.content, actualModel: result.actualModel });
  };

  // Jäsennin ohittaa kommenttirivit, kuten ": OPENROUTER PROCESSING".
  const parser = createParser({
    onEvent({ data }) {
      if (data === '[DONE]') {
        finished = true;
        return;
      }
      let chunk: Chunk;
      try {
        chunk = JSON.parse(data);
      } catch {
        return;
      }
      if (chunk.connect_error) failure = chunk.connect_error;
      else if (chunk.error) failure = { code: classifyUpstreamError(chunk.error.code ?? 500, chunk.error) };
      if (chunk.model) result.actualModel = chunk.model;
      if (chunk.usage?.cost != null) result.cost = chunk.usage.cost;
      const choice = chunk.choices?.[0];
      result.content += choice?.delta?.content ?? choice?.delta?.refusal ?? '';
      if (choice?.finish_reason) finishReason = choice.finish_reason;
    },
  });

  const reader = body.getReader();
  const decoder = new TextDecoder();
  try {
    while (!finished && !failure) {
      const { done, value } = await reader.read();
      if (done) break;
      parser.feed(decoder.decode(value, { stream: true }));
      publish();
    }
  } catch (error) {
    publish(true);
    if (signal.aborted) throw error;
    throw new ConnectError({ code: result.content ? 'interrupted' : 'network' });
  } finally {
    void reader.cancel().catch(() => {});
  }
  publish(true);

  if (failure) throw new ConnectError(failure);
  if (!finished && !finishReason) throw new ConnectError({ code: 'interrupted' });
  if (!result.content.trim()) throw new ConnectError({ code: finishReason === 'content_filter' ? 'blocked' : 'empty' });
  result.truncated = finishReason === 'length';
  return result;
}
