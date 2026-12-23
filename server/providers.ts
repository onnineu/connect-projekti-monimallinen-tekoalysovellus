/** Kutsut tekoäly-yritysten rajapintoihin. Avain annetaan aina parametrina: palvelimella ei ole omaa avainta. */
import type OpenAI from 'openai';
import { AIS, PREFIX, type Ai } from '../shared/ais.ts';
import { fetchClaudeModels, startClaudeChat } from './claude.ts';

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface ChatRequest {
  ai: Ai;
  /** Yrityksen oma mallitunniste ilman alkuosaa. */
  model: string;
  messages: ChatMessage[];
  maxOutput?: number;
  /** Mallille on olemassa varamalli (vain Claude). */
  fallback: boolean;
}

export type ProviderUrls = Record<Ai, string>;

export const PROVIDER_URLS: ProviderUrls = {
  claude: 'https://api.anthropic.com',
  gpt: 'https://api.openai.com',
  gemini: 'https://generativelanguage.googleapis.com',
  grok: 'https://api.x.ai',
  mistral: 'https://api.mistral.ai',
  deepseek: 'https://api.deepseek.com',
};

/** Testeissä kaikki yritykset korvataan yhdellä testipalvelimella. */
export const testProviders = (url: string | undefined) =>
  url ? (Object.fromEntries(AIS.map((ai) => [ai, `${url}/${ai}`])) as ProviderUrls) : undefined;

/** Tarkistaa avaimen muodon, jotta yhden yrityksen avainta ei lähetetä vahingossa toiselle. */
export function looksLikeKey(ai: Ai, key: string): boolean {
  if (!/^[\w.-]{20,400}$/.test(key)) return false;
  // Hallinta-avaimilla (admin) ei voi keskustella.
  if (ai === 'claude') return /^sk-ant-(?!admin)/.test(key);
  if (ai === 'grok') return key.startsWith('xai-');
  // DeepSeekin avain alkaa kuten OpenAI:n, mutta loppuosa on 32 heksamerkkiä.
  if (ai === 'gpt') return /^sk-(?!ant-|or-|admin-|[0-9a-f]{32}$)/.test(key);
  // Mistralin avaimessa on 32 merkkiä eikä tunnistettavaa alkua.
  if (ai === 'deepseek') return /^(?!sk-(ant|or|admin|proj|svcacct)-|xai-|AIza|[A-Za-z0-9]{32}$)/.test(key);
  if (ai === 'gemini') return /^(?!sk-|xai-|[A-Za-z0-9]{32}$)/.test(key);
  return /^(?!sk-|xai-|AIza)/.test(key);
}

/** Muut kuin Claude ja Gemini ottavat avaimen samassa otsakkeessa. */
const bearer = (key: string) => ({ authorization: `Bearer ${key}` });

export function fetchModels(urls: ProviderUrls, ai: Ai, key: string): Promise<Response> {
  const signal = AbortSignal.timeout(15_000);
  if (ai === 'claude') return fetchClaudeModels(urls.claude, key);
  if (ai === 'gemini') return fetch(`${urls.gemini}/v1beta/models?pageSize=1000`, { headers: { 'x-goog-api-key': key }, signal });
  return fetch(urls[ai] + MODEL_PATHS[ai], { headers: bearer(key), signal });
}

/** xAI:n /v1/models sisältää myös kuvamallit, joten sieltä haetaan pelkät kielimallit. */
const MODEL_PATHS = { gpt: '/v1/models', grok: '/v1/language-models', mistral: '/v1/models', deepseek: '/models' };

export function startChat(urls: ProviderUrls, key: string, request: ChatRequest, signal: AbortSignal): Promise<Response> {
  switch (request.ai) {
    case 'claude':
      return startClaudeChat(urls.claude, key, request, signal);
    case 'gemini': {
      const url = `${urls.gemini}/v1beta/models/${encodeURIComponent(request.model)}:streamGenerateContent?alt=sse`;
      return post(url, { 'x-goog-api-key': key }, geminiBody(request), signal);
    }
    case 'gpt':
      return post(`${urls.gpt}/v1/responses`, bearer(key), gptBody(request), signal);
    case 'grok':
      return post(`${urls.grok}/v1/responses`, bearer(key), grokBody(request), signal);
    case 'mistral':
      return post(`${urls.mistral}/v1/chat/completions`, bearer(key), completionsBody(request), signal);
    case 'deepseek':
      return post(`${urls.deepseek}/chat/completions`, bearer(key), completionsBody(request), signal);
  }
}

const post = (url: string, headers: Record<string, string>, body: object, signal: AbortSignal) =>
  fetch(url, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body), signal });

/** Claude, ChatGPT ja Gemini ottavat yleisohjeen erillään keskustelun viesteistä. */
export function splitMessages(messages: ChatMessage[]) {
  return {
    system: messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n') || undefined,
    turns: messages.flatMap(({ role, content }) => (role === 'system' ? [] : [{ role, content }])),
  };
}

function gptBody({ model, messages }: ChatRequest) {
  const { system, turns } = splitMessages(messages);
  return {
    model,
    instructions: system,
    input: turns,
    stream: true,
    store: false, // Keskustelua ei jätetä OpenAI:n vastauslokiin.
  } satisfies OpenAI.Responses.ResponseCreateParamsStreaming;
}

/** Sama rajapinta kuin OpenAI:lla, mutta yleisohje annetaan viestinä. Keskustelua ei jätetä xAI:n vastauslokiin. */
const grokBody = ({ model, messages }: ChatRequest) => ({ model, input: messages, stream: true, store: false });

const completionsBody = ({ model, messages }: ChatRequest) => ({ model, messages, stream: true });

function geminiBody({ messages }: ChatRequest) {
  const { system, turns } = splitMessages(messages);
  return {
    contents: turns.map(({ role, content }) => ({ role: role === 'assistant' ? 'model' : 'user', parts: [{ text: content }] })),
    ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
  };
}

const ROLES = new Set(['user', 'assistant', 'system']);

export function parseChatRequest(input: unknown): ChatRequest | null {
  if (!input || typeof input !== 'object') return null;
  const { model, messages, maxOutput, fallback } = input as Record<string, unknown>;
  if (typeof model !== 'string') return null;
  const ai = AIS.find((id) => model.startsWith(PREFIX[id]));
  if (!ai) return null;
  const name = model.slice(PREFIX[ai].length);
  if (!/^[a-z0-9][\w.-]{0,199}$/i.test(name)) return null;
  if (!Array.isArray(messages) || messages.length === 0) return null;
  const valid = messages.every((m) => m && ROLES.has(m.role) && typeof m.content === 'string' && m.content.length > 0);
  if (!valid) return null;
  return {
    ai,
    model: name,
    messages: messages.map((m) => ({ role: m.role, content: m.content })),
    maxOutput: Number.isInteger(maxOutput) && (maxOutput as number) > 0 ? (maxOutput as number) : undefined,
    fallback: fallback === true,
  };
}
