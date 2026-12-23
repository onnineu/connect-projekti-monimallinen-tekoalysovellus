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

/** xAI:n kielimallit (/v1/language-models). */
interface GrokModel {
  id: string;
  created?: number;
  output_modalities?: string[];
}

/** Mistral luettelee saman mallin jokaisella rinnakkaisnimellä erikseen. */
interface MistralModel {
  id: string;
  aliases?: string[];
  capabilities?: { completion_chat?: boolean; reasoning?: boolean };
  max_context_length?: number;
  archived?: boolean;
  /** Päivä, jona malli poistuu käytöstä. */
  deprecation?: string | null;
  released_at?: string | null;
}

/** DeepSeek jättää kentän pois, jos tieto puuttuu. */
interface DeepSeekModel {
  id: string;
  name?: string;
  context_window?: number;
  max_output_tokens?: number;
}

const NOT_CHAT = /audio|realtime|image|tts|transcribe|translate|search|instruct|embedding|moderation|live|robotics|computer-use|codex/;
/** Päivätyt versiot ovat samoja malleja kuin päiväämättömät, joten ne vain pidentäisivät listaa. */
const DATED = /-\d{4}-\d{2}-\d{2}$|-\d{4}$|-00\d$/;

export function parseModels(ai: Ai, body: unknown): ModelInfo[] {
  if (ai === 'claude') return claudeModels((body as { data?: BetaModelInfo[] })?.data ?? []);
  if (ai === 'gpt') return gptModels((body as { data?: OpenAI.Model[] })?.data ?? []);
  if (ai === 'grok') return grokModels((body as { models?: GrokModel[] })?.models ?? []);
  if (ai === 'mistral') return mistralModels((body as { data?: MistralModel[] })?.data ?? []);
  if (ai === 'deepseek') return deepseekModels((body as { data?: DeepSeekModel[] })?.data ?? []);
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

const grokModels = (models: GrokModel[]): ModelInfo[] =>
  models
    .filter((m) => m.output_modalities?.includes('text') ?? true)
    .sort((a, b) => (b.created ?? 0) - (a.created ?? 0))
    .map((m) => ({ id: PREFIX.grok + m.id, name: nameFromId(m.id), contextLength: null, maxOutput: null, reasoning: false }));

/** Rinnakkaisnimistä valitaan lyhin -latest-nimi, jotta tallennettu valinta pysyy uusimmassa versiossa. */
function mistralModels(models: MistralModel[]): ModelInfo[] {
  const rank = ({ id }: MistralModel) => (id.endsWith('-latest') ? 0 : 1000) + id.length;
  const seen = new Set<string>();
  return models
    .filter((m) => m.capabilities?.completion_chat && !m.archived && /^[\w.-]+$/.test(m.id))
    .filter((m) => !(Date.parse(m.deprecation ?? '') < Date.now()))
    .sort((a, b) => rank(a) - rank(b))
    .filter((m) => {
      if (seen.has(m.id)) return false;
      for (const id of [m.id, ...(m.aliases ?? [])]) seen.add(id);
      return true;
    })
    .sort((a, b) => (b.released_at ?? '').localeCompare(a.released_at ?? ''))
    .map((m) => ({
      id: PREFIX.mistral + m.id,
      name: nameFromId(m.id),
      contextLength: m.max_context_length ?? null,
      maxOutput: null,
      reasoning: m.capabilities?.reasoning ?? false,
    }));
}

const deepseekModels = (models: DeepSeekModel[]): ModelInfo[] =>
  models
    .filter((m) => !NOT_CHAT.test(m.id))
    .map((m) => ({
      id: PREFIX.deepseek + m.id,
      name: m.name ?? nameFromId(m.id),
      contextLength: m.context_window ?? null,
      maxOutput: m.max_output_tokens ?? null,
      reasoning: false,
    }));
