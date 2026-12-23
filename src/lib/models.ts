import { AIS, aiOf, nameFromId, PREFIX, type Ai, type ModelInfo } from '../../shared/ais.ts';
import { AI_INFO } from './ais.ts';
import { IN_CLAUDE } from './claude.ts';

/** Vastauksessa mallin nimen perässä voi olla julkaisuaika: "gpt-6.2-sol-2026-10-05". Kyse on samasta mallista. */
const withoutDate = (id: string) => id.replace(/-(\d{8}|\d{4}-\d{2}-\d{2}|\d{2}-\d{4})$/, '');

export function findModel(models: ModelInfo[], id: string | null | undefined): ModelInfo | undefined {
  if (!id) return undefined;
  return models.find((m) => m.id === id) ?? models.find((m) => withoutDate(m.id) === withoutDate(id));
}

/** Tekoälyt, joihin tästä versiosta saa yhteyden. */
export const REACHABLE: readonly Ai[] = IN_CLAUDE ? ['claude'] : AIS;

/** Vasemman palkin logot. Claudessa julkaistu versio esittelee vain kolme ensimmäistä. */
export const RAIL: readonly Ai[] = IN_CLAUDE ? ['claude', 'gpt', 'gemini'] : AIS;

/** Tekoäly ilman tarkkaa mallia, esim. "anthropic/". Käytössä, kunnes mallilista on saatu. */
export const anyModel = (ai: Ai) => PREFIX[ai];
export const isExact = (id: string) => aiOf(id) !== null && !id.endsWith('/');

/** Suositaan yleiskäyttöistä mallia. Lista on järjestetty uusimmasta vanhimpaan. */
const PREFERRED: Record<Ai, RegExp> = {
  claude: /sonnet/,
  gpt: /^openai\/gpt-[\d.]+-sol$/,
  gemini: /-pro(-|$)/,
  grok: /^x-ai\/grok-[\d.]+$/,
  mistral: /\/mistral-large/,
  deepseek: /-pro$/,
};

export function defaultModel(models: ModelInfo[], ai: Ai): string {
  const own = models.filter((m) => aiOf(m.id) === ai);
  return (own.find((m) => PREFERRED[ai].test(m.id)) ?? own[0])?.id ?? anyModel(ai);
}

/**
 * Tallennetusta mallista se, jolta oikeasti kysytään. Jos mallia ei enää ole, käytetään saman tekoälyn oletusmallia.
 * Tunnistaa myös keskustelut ajalta, jolloin sovellus käytti OpenRouteria, esim. "~anthropic/claude-sonnet-latest".
 */
export function resolveModel(models: ModelInfo[], id: string, preferred: Ai = 'claude'): string {
  const ai = aiOf(id);
  if (!ai) return defaultModel(models, preferred);
  const plain = id.replace(/^~/, '');
  const native = ai === 'claude' ? plain.replaceAll('.', '-') : plain;
  return findModel(models, native)?.id ?? defaultModel(models, ai);
}

export function modelName(models: ModelInfo[], id: string | null): string {
  if (!id) return 'Unknown model';
  const ai = aiOf(id);
  if (ai && !isExact(id)) return AI_INFO[ai].name;
  return findModel(models, id)?.name ?? nameFromId(withoutDate(id));
}

export function searchModels(models: ModelInfo[], query: string): ModelInfo[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return models.filter((m) => {
    const text = `${m.name} ${m.id}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/** Tekoäly, jota tarjotaan seuraavaksi: ensin yhdistetyt ja sellaiset, jotka eivät vielä ole käytössä. */
export function nextAi(connected: Ai[], used: (Ai | null)[]): Ai {
  return [...connected, ...REACHABLE].find((ai) => !used.includes(ai)) ?? connected[0] ?? 'claude';
}

/** Rinnalle avattava malli: ensin uusi tekoäly, ja kun kaikki ovat jo käytössä, saman tekoälyn toinen malli. */
export function nextModel(models: ModelInfo[], connected: Ai[], used: string[]): string {
  const ai = nextAi(connected, used.map(aiOf));
  if (!used.some((id) => aiOf(id) === ai)) return anyModel(ai);
  return models.find((m) => aiOf(m.id) === ai && !used.includes(m.id))?.id ?? anyModel(ai);
}

/** Vertailuun valmiiksi tarjottavat tekoälyt: ensin yhdistetyt, aina palkin järjestyksessä. */
export function suggestAis(connected: Ai[], count: number): Ai[] {
  const chosen = [...new Set([...connected, ...REACHABLE])].slice(0, count);
  return REACHABLE.filter((ai) => chosen.includes(ai));
}
