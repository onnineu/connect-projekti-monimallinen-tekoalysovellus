/** Kunkin yrityksen striimin tulkinta. Funktio saa yhden tapahtuman ja päivittää vastauksen tilaa. */
import type { BetaRawMessageStreamEvent } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import type OpenAI from 'openai';
import { PREFIX, type Ai } from '../../shared/ais.ts';
import { readUpstreamError, type ApiError, type ErrorCode } from '../../shared/errors.ts';

export interface StreamState {
  content: string;
  actualModel: string | null;
  tokens: number | null;
  truncated: boolean;
  /** Yritys on ilmoittanut vastauksen päättyneen. */
  finished: boolean;
  /** Yrityksen suojaus esti vastauksen. */
  blocked: boolean;
  failure: ApiError | null;
}

type ErrorEvent = { type: 'error'; error: { type: string; message: string } };

function claude(event: BetaRawMessageStreamEvent | ErrorEvent, state: StreamState): void {
  switch (event.type) {
    case 'message_start':
      state.actualModel = PREFIX.claude + event.message.model;
      return;
    case 'content_block_start':
      if (event.content_block.type === 'fallback') state.actualModel = PREFIX.claude + event.content_block.to.model;
      return;
    case 'content_block_delta':
      if (event.delta.type === 'text_delta') state.content += event.delta.text;
      return;
    case 'message_delta': {
      const { stop_reason: reason } = event.delta;
      const usage = event.usage;
      state.blocked = reason === 'refusal';
      state.truncated = reason === 'max_tokens' || reason === 'model_context_window_exceeded';
      state.tokens =
        (usage.input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + usage.output_tokens;
      return;
    }
    case 'message_stop':
      state.finished = true;
      return;
    case 'error':
      state.failure = readUpstreamError(500, event);
  }
}

/** ChatGPT ja Grok käyttävät samaa muotoa. Grok voi päättää vastauksen myös tapahtumaan response.done. */
type ResponseEvent = OpenAI.Responses.ResponseStreamEvent | { type: 'response.done'; response: OpenAI.Responses.Response };

const responses = (prefix: string) => (event: ResponseEvent, state: StreamState): void => {
  switch (event.type) {
    case 'response.created':
      state.actualModel = prefix + event.response.model;
      return;
    case 'response.output_text.delta':
    case 'response.refusal.delta':
      state.content += event.delta;
      return;
    case 'response.done':
    case 'response.completed':
    case 'response.incomplete': {
      const reason = event.response.incomplete_details?.reason;
      state.blocked = reason === 'content_filter';
      state.truncated = reason === 'max_output_tokens';
      state.tokens = event.response.usage?.total_tokens ?? null;
      state.finished = true;
      return;
    }
    case 'response.failed':
      state.failure = readUpstreamError(500, { error: event.response.error });
      return;
    case 'error':
      state.failure = readUpstreamError(500, event);
  }
};

interface GeminiEvent {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  modelVersion?: string;
  usageMetadata?: { totalTokenCount?: number };
  error?: { code?: number };
}

function gemini(event: GeminiEvent, state: StreamState): void {
  if (event.error) state.failure = readUpstreamError(event.error.code ?? 500, event);
  if (event.modelVersion) state.actualModel = PREFIX.gemini + event.modelVersion;
  if (event.usageMetadata?.totalTokenCount) state.tokens = event.usageMetadata.totalTokenCount;
  const candidate = event.candidates?.[0];
  for (const part of candidate?.content?.parts ?? []) {
    if (!part.thought) state.content += part.text ?? '';
  }
  const reason = candidate?.finishReason;
  if (reason) {
    state.finished = true;
    state.truncated = reason === 'MAX_TOKENS';
    state.blocked = !['STOP', 'MAX_TOKENS', 'OTHER', 'FINISH_REASON_UNSPECIFIED'].includes(reason);
  }
  if (event.promptFeedback?.blockReason) state.finished = state.blocked = true;
}

interface CompletionEvent {
  model?: string;
  /** Mistralin päättelevät mallit lähettävät sisällön osina, joista vain text on vastausta. */
  choices?: { delta?: { content?: string | { type: string; text?: string }[] | null }; finish_reason?: string | null }[];
  usage?: { total_tokens?: number } | null;
  error?: object;
  object?: string;
}

/** Syyt, joiden takia vastaus jäi kesken yrityksen päässä. */
const FAILED: Record<string, ErrorCode> = { error: 'server', insufficient_system_resource: 'model_unavailable', aborted: 'interrupted' };

/** Mistral ja DeepSeek käyttävät samaa muotoa. */
const completions = (prefix: string) => (event: CompletionEvent, state: StreamState): void => {
  if (event.error || event.object === 'error') {
    state.failure = readUpstreamError(500, event);
    return;
  }
  if (event.model) state.actualModel = prefix + event.model;
  if (event.usage?.total_tokens) state.tokens = event.usage.total_tokens;
  const choice = event.choices?.[0];
  const content = choice?.delta?.content ?? '';
  state.content += typeof content === 'string' ? content : content.map((part) => (part.type === 'text' ? (part.text ?? '') : '')).join('');
  const reason = choice?.finish_reason;
  if (!reason) return;
  if (FAILED[reason]) state.failure = { code: FAILED[reason] };
  state.finished = true;
  state.truncated = reason === 'length' || reason === 'model_length';
  state.blocked = reason === 'content_filter';
};

export const READERS = {
  claude,
  gpt: responses(PREFIX.gpt),
  gemini,
  grok: responses(PREFIX.grok),
  mistral: completions(PREFIX.mistral),
  deepseek: completions(PREFIX.deepseek),
} as Record<Ai, (event: unknown, state: StreamState) => void>;
