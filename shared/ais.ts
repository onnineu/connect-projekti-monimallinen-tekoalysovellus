/** Tekoälyt, jotka käyttäjä voi yhdistää. Jaettu palvelimen ja selaimen kesken. */
export const AIS = ['claude', 'gpt', 'gemini', 'grok', 'mistral', 'deepseek'] as const;
export type Ai = (typeof AIS)[number];

/**
 * Mallin tunniste sovelluksessa on muotoa "anthropic/claude-sonnet-5-6": alkuosa kertoo, kenen malli on kyseessä,
 * ja loppuosa on yrityksen oma tunniste sellaisenaan.
 */
export const PREFIX: Record<Ai, string> = {
  claude: 'anthropic/',
  gpt: 'openai/',
  gemini: 'google/',
  grok: 'x-ai/',
  mistral: 'mistralai/',
  deepseek: 'deepseek/',
};

export function aiOf(model: string | null | undefined): Ai | null {
  // Vanhoissa OpenRouter-ajan tunnisteissa voi olla alussa ~.
  const plain = (model ?? '').replace(/^~/, '');
  return AIS.find((ai) => plain.startsWith(PREFIX[ai])) ?? null;
}

export interface ModelInfo {
  id: string;
  name: string;
  /** Kuinka monta tokenia malli voi lukea. null = yritys ei kerro sitä. */
  contextLength: number | null;
  /** Vastauksen enimmäispituus tokeneina. */
  maxOutput: number | null;
  reasoning: boolean;
  /** Lyhyt kuvaus mallivalikkoon. */
  about?: string;
  /** Jos malli kieltäytyy, toinen saman yrityksen malli voi vastata sen puolesta (vain Claude). */
  fallback?: boolean;
}

const SPELLING: Record<string, string> = { gpt: 'GPT', deepseek: 'DeepSeek' };

/** Nimi tunnisteesta, kun yritys ei anna erillistä nimeä: "gpt-6.2-sol" → "GPT-6.2 Sol", "claude-opus-4-8" → "Claude Opus 4.8". */
export function nameFromId(id: string): string {
  const words = id
    .replace(/^~?[^/]*\//, '')
    .replace(/-latest$/, '')
    .replace(/(\d)-(\d{1,2})(?=-|$)/g, '$1.$2')
    .split('-')
    .map((word) => SPELLING[word] ?? word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
  return words.replace(/^GPT (?=\d)/, 'GPT-');
}
