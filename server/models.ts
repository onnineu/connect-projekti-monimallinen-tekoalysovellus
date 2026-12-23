/** Muuttaa yritysten mallilistat yhteen muotoon, uusimmat ensin. Listalle otetaan vain mallit, joiden kanssa voi keskustella. */
import type { BetaModelInfo } from '@anthropic-ai/sdk/resources/beta/models';
import type OpenAI from 'openai';
import { nameFromId, PREFIX, type Ai, type ModelInfo } from '../shared/ais.ts';

/** Googlen rajapinnan kentät, joita sovellus käyttää. */
interface GeminiModel {
  name: string;
  displayName?: string;
  inputTokenLimit?: number;
  outputTokenLimit?: number;
  supportedGenerationMethods?: string[];
  thinking?: boolean;
}

const NOT_CHAT = /audio|realtime|image|tts|transcribe|translate|search|instruct|embedding|moderation|live|robotics|computer-use|codex/;
/** Päivätyt versiot ovat samoja malleja kuin päiväämättömät, joten ne vain pidentäisivät listaa. */
const DATED = /-\d{4}-\d{2}-\d{2}$|-\d{4}$|-00\d$/;

export function parseModels(ai: Ai, body: unknown): ModelInfo[] {
  if (ai === 'claude') return claudeModels((body as { data?: BetaModelInfo[] })?.data ?? []);
  if (ai === 'gpt') return gptModels((body as { data?: OpenAI.Model[] })?.data ?? []);
  return geminiModels((body as { models?: GeminiModel[] })?.models ?? []);
}

const claudeModels = (models: BetaModelInfo[]): ModelInfo[] =>
  models
    .filter((m) => m.lifecycle !== 'retired')
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .map((m) => ({
      id: PREFIX.claude + m.id,
      name: m.display_name,
      contextLength: m.max_input_tokens ?? null,
      maxOutput: m.max_tokens ?? null,
      reasoning: m.capabilities?.thinking?.supported ?? false,
      ...(m.allowed_fallback_models?.length ? { fallback: true } : {}),
    }));

/** OpenAI kertoo malleista vain tunnisteen, joten nimi tehdään siitä ja muut tiedot jäävät pois. */
const gptModels = (models: OpenAI.Model[]): ModelInfo[] =>
  models
    .filter((m) => /^gpt-\d/.test(m.id) && !NOT_CHAT.test(m.id) && !DATED.test(m.id))
    .sort((a, b) => b.created - a.created)
    .map((m) => ({ id: PREFIX.gpt + m.id, name: nameFromId(m.id), contextLength: null, maxOutput: null, reasoning: false }));

const versionOf = (id: string) => (id.endsWith('-latest') ? Infinity : Number(/^gemini-(\d+(?:\.\d+)?)/.exec(id)?.[1] ?? 0));

const geminiModels = (models: GeminiModel[]): ModelInfo[] =>
  models
    .map((m) => ({ ...m, id: m.name.replace(/^models\//, '') }))
    .filter((m) => m.id.startsWith('gemini-') && !NOT_CHAT.test(m.id) && !DATED.test(m.id))
    .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
    .sort((a, b) => (versionOf(b.id) === versionOf(a.id) ? 0 : versionOf(b.id) - versionOf(a.id)))
    .map((m) => ({
      id: PREFIX.gemini + m.id,
      name: m.displayName ?? nameFromId(m.id),
      contextLength: m.inputTokenLimit ?? null,
      maxOutput: m.outputTokenLimit ?? null,
      reasoning: m.thinking ?? false,
    }));
