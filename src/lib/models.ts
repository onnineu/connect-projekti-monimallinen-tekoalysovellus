import type { Category, ModelInfo } from './types.ts';

export const AUTO_MODEL = 'openrouter/auto';
const MODELS_URL = 'https://openrouter.ai/api/v1/models';

export const CATEGORIES: { id: Category; label: string; maker: string }[] = [
  { id: 'claude', label: 'Claude', maker: 'Anthropic' },
  { id: 'gpt', label: 'GPT', maker: 'OpenAI' },
  { id: 'gemini', label: 'Gemini', maker: 'Google' },
  { id: 'auto', label: 'Automaattinen', maker: 'OpenRouter' },
];

/** OpenRouterin mallirajapinnan kentät, joita sovellus käyttää. */
export interface ApiModel {
  id: string;
  canonical_slug?: string;
  name: string;
  context_length?: number | null;
  architecture?: { output_modalities?: string[] };
  pricing?: { prompt?: string; completion?: string };
  supported_parameters?: string[];
  expiration_date?: string | null;
  alias_target?: { slug?: string; name?: string } | null;
  endpoints?: string[] | null;
}

export function categoryOf(id: string): Category | null {
  const plain = id.replace(/^~/, '');
  if (plain === AUTO_MODEL) return 'auto';
  if (plain.startsWith('anthropic/claude')) return 'claude';
  if (plain.startsWith('openai/gpt')) return 'gpt';
  if (plain.startsWith('google/gemini')) return 'gemini';
  return null;
}

/** "Anthropic: Claude Sonnet 5" → "Claude Sonnet 5" */
const stripMaker = (name: string) => name.replace(/^[^:]{1,30}:\s+/, '').trim();

function perMillion(price: string | undefined): number | null {
  const value = Number(price);
  return price === undefined || !Number.isFinite(value) || value < 0 ? null : value * 1_000_000;
}

function isChatModel(model: ApiModel, today: string): boolean {
  if (model.id.replace(/^~/, '') === AUTO_MODEL) return true;
  if (model.id.includes(':batch')) return false; // Eräajo ei sovi keskusteluun.
  const outputs = model.architecture?.output_modalities ?? ['text'];
  if (outputs.some((kind) => kind !== 'text')) return false;
  if (model.endpoints && !model.endpoints.some((path) => path.endsWith('/chat/completions'))) return false;
  return !model.expiration_date || model.expiration_date >= today;
}

export function parseModels(models: ApiModel[], today = new Date().toISOString().slice(0, 10)): ModelInfo[] {
  return models.flatMap((model) => {
    const category = categoryOf(model.id);
    if (!category || !isChatModel(model, today)) return [];
    return [
      {
        id: model.id,
        slug: model.canonical_slug ?? model.id,
        name: category === 'auto' ? 'Automaattinen valinta' : stripMaker(model.name),
        maker: CATEGORIES.find((c) => c.id === category)!.maker,
        category,
        contextLength: model.context_length ?? null,
        promptPrice: perMillion(model.pricing?.prompt),
        completionPrice: perMillion(model.pricing?.completion),
        reasoning: model.supported_parameters?.includes('reasoning') ?? false,
        expires: model.expiration_date ?? null,
        aliasOf: model.alias_target?.name ? stripMaker(model.alias_target.name) : null,
      },
    ];
  });
}

/** Mallilista haetaan selaimesta suoraan OpenRouterin julkisesta rajapinnasta ilman avainta. */
export async function fetchModels(signal?: AbortSignal): Promise<ModelInfo[]> {
  const response = await fetch(MODELS_URL, { signal, credentials: 'omit' });
  if (!response.ok) throw new Error(`Mallilista: ${response.status}`);
  const { data } = (await response.json()) as { data: ApiModel[] };
  const models = parseModels(data);
  if (models.length === 0) throw new Error('Mallilista on tyhjä');
  return models;
}

/**
 * Oletusmalli kategorialle. Suositaan OpenRouterin "uusin"-aliaksia, koska ne eivät vanhene,
 * mutta vain jos alias on oikeasti listalla. Muuten valitaan listan ensimmäinen eli uusin malli.
 */
export function defaultModel(models: ModelInfo[], category: Category): string {
  if (category === 'auto') return AUTO_MODEL;
  const inCategory = models.filter((m) => m.category === category);
  const preferred = { claude: /claude-sonnet-latest$/, gpt: /gpt-sol-latest$/, gemini: /gemini-pro-latest$/ }[category];
  const pick = inCategory.find((m) => preferred.test(m.id)) ?? inCategory.find((m) => m.aliasOf) ?? inCategory[0];
  return pick?.id ?? AUTO_MODEL;
}

export function findModel(models: ModelInfo[], id: string | null): ModelInfo | undefined {
  if (!id) return undefined;
  return models.find((m) => m.id === id) ?? models.find((m) => m.slug === id);
}

export function modelName(models: ModelInfo[], id: string | null): string {
  if (!id) return 'Tuntematon malli';
  if (id === AUTO_MODEL) return 'Automaattinen valinta';
  return findModel(models, id)?.name ?? id;
}

export function searchModels(models: ModelInfo[], query: string): ModelInfo[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return models.filter((m) => {
    const text = `${m.name} ${m.id} ${m.maker} ${m.aliasOf ?? ''}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}
