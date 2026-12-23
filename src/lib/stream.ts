import { createParser } from 'eventsource-parser';
import { aiOf, type Ai } from '../../shared/ais.ts';
import type { ApiError } from '../../shared/errors.ts';
import { ConnectError, post } from './api.ts';
import { askClaude } from './askClaude.ts';
import { IN_CLAUDE } from './claude.ts';
import { READERS, type StreamState } from './streamFormats.ts';

export interface OutgoingMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface Question {
  model: string;
  messages: OutgoingMessage[];
  /** Mallin tiedot listalta: vastauksen enimmäispituus ja voiko toinen malli vastata sen puolesta. */
  maxOutput?: number | null;
  fallback?: boolean;
}

/** Kutsutaan enintään noin 20 kertaa sekunnissa, jotta usean mallin striimit eivät hidasta sivua. */
export type OnUpdate = (update: { content: string; actualModel: string | null }) => void;
export type StreamResult = Pick<StreamState, 'content' | 'actualModel' | 'tokens' | 'truncated'>;

const UPDATE_INTERVAL_MS = 50;

/** Kysyy mallilta ja lukee vastauksen sitä mukaa kun se syntyy. */
export async function streamChat(question: Question, signal: AbortSignal, onUpdate: OnUpdate): Promise<StreamResult> {
  if (IN_CLAUDE) return askClaude(question, signal, onUpdate);
  const ai = aiOf(question.model);
  if (!ai) throw new ConnectError({ code: 'bad_request' });
  const response = await post('/api/chat', question, signal);
  if (!response.body) throw new ConnectError({ code: 'interrupted' });
  return readStream(ai, response.body, signal, onUpdate);
}

export async function readStream(ai: Ai, body: ReadableStream<Uint8Array>, signal: AbortSignal, onUpdate: OnUpdate): Promise<StreamResult> {
  const state: StreamState = { content: '', actualModel: null, tokens: null, truncated: false, finished: false, blocked: false, failure: null };
  let lastUpdate = 0;

  const publish = (force = false) => {
    const now = Date.now();
    if (!force && now - lastUpdate < UPDATE_INTERVAL_MS) return;
    lastUpdate = now;
    onUpdate({ content: state.content, actualModel: state.actualModel });
  };

  // Jäsennin ohittaa kommenttirivit, kuten palvelimen odotusviestin.
  const parser = createParser({
    onEvent({ data }) {
      let event: { connect_error?: ApiError };
      try {
        event = JSON.parse(data);
      } catch {
        return;
      }
      if (event.connect_error) state.failure = event.connect_error;
      else READERS[ai](event, state);
    },
  });

  const reader = body.getReader();
  const decoder = new TextDecoder();
  try {
    // Tokenit voivat tulla vasta vastauksen päättymisen jälkeen, joten niitä odotetaan striimin loppuun.
    while (!state.failure && !(state.finished && state.tokens !== null)) {
      const { done, value } = await reader.read();
      if (done) break;
      parser.feed(decoder.decode(value, { stream: true }));
      publish();
    }
  } catch (error) {
    publish(true);
    if (signal.aborted) throw error;
    if (!state.finished) throw new ConnectError({ code: state.content ? 'interrupted' : 'network' });
  } finally {
    void reader.cancel().catch(() => {});
  }
  publish(true);

  if (state.failure) throw new ConnectError(state.failure);
  if (!state.finished) throw new ConnectError({ code: 'interrupted' });
  if (state.blocked) throw new ConnectError({ code: 'blocked' });
  if (!state.content.trim()) throw new ConnectError({ code: 'empty' });
  const { content, actualModel, tokens, truncated } = state;
  return { content, actualModel, tokens, truncated };
}
