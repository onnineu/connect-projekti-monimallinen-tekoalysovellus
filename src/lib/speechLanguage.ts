/** Kirjoitusjärjestelmät ja kieli, jota käytetään, jos mikään selaimen kielistä ei käytä samaa kirjoitusta. */
const SCRIPTS: { letters: RegExp; codes: string[]; fallback: string }[] = [
  // Japani ennen kiinaa, koska japanissa on myös kiinalaisia merkkejä.
  { letters: /[\p{Script=Hiragana}\p{Script=Katakana}]/gu, codes: ['Jpan'], fallback: 'ja-JP' },
  { letters: /\p{Script=Hangul}/gu, codes: ['Kore'], fallback: 'ko-KR' },
  { letters: /\p{Script=Han}/gu, codes: ['Hans', 'Hant'], fallback: 'zh-CN' },
  { letters: /\p{Script=Cyrillic}/gu, codes: ['Cyrl'], fallback: 'ru-RU' },
  { letters: /\p{Script=Arabic}/gu, codes: ['Arab'], fallback: 'ar-SA' },
  { letters: /\p{Script=Devanagari}/gu, codes: ['Deva'], fallback: 'hi-IN' },
  { letters: /\p{Script=Bengali}/gu, codes: ['Beng'], fallback: 'bn-BD' },
  { letters: /\p{Script=Tamil}/gu, codes: ['Taml'], fallback: 'ta-IN' },
  { letters: /\p{Script=Thai}/gu, codes: ['Thai'], fallback: 'th-TH' },
  { letters: /\p{Script=Greek}/gu, codes: ['Grek'], fallback: 'el-GR' },
  { letters: /\p{Script=Hebrew}/gu, codes: ['Hebr'], fallback: 'he-IL' },
];

const ENGLISH_WORDS = /\b(the|and|you|your|with|this|that|are|from|have)\b/gi;

const primary = (tag: string) => tag.toLowerCase().split(/[-_]/)[0];

function scriptOf(tag: string): string | undefined {
  try {
    return new Intl.Locale(tag).maximize().script;
  } catch {
    return undefined;
  }
}

/**
 * Arvaa, millä kielellä teksti luetaan ääneen. Kirjoitusjärjestelmä erottaa esimerkiksi venäjän ja japanin.
 * Latinalaisista kielistä tunnistetaan englanti, ja muuten luotetaan selaimen kieliin.
 */
export function speechLanguage(text: string, preferred: readonly string[]): string {
  const letterCount = text.match(/\p{L}/gu)?.length ?? 0;
  for (const { letters, codes, fallback } of SCRIPTS) {
    if ((text.match(letters)?.length ?? 0) > letterCount * 0.2) {
      return preferred.find((tag) => codes.includes(scriptOf(tag) ?? '')) ?? fallback;
    }
  }
  const latin = preferred.filter((tag) => scriptOf(tag) === 'Latn');
  const english = latin.find((tag) => primary(tag) === 'en') ?? 'en-US';
  const wordCount = text.match(/\p{L}+/gu)?.length ?? 0;
  if ((text.match(ENGLISH_WORDS)?.length ?? 0) >= Math.max(1, wordCount * 0.04)) return english;
  return latin.find((tag) => primary(tag) !== 'en') ?? english;
}

/** Paras ääni kielelle: sama maa ensin, ja laitteen oma ääni ennen verkkoääntä. */
export function pickVoice<V extends { lang: string; localService: boolean }>(voices: V[], language: string): V | undefined {
  const score = (voice: V) =>
    Number(voice.lang.replace('_', '-').toLowerCase() === language.toLowerCase()) * 2 + Number(voice.localService);
  return voices.filter((voice) => primary(voice.lang) === primary(language)).sort((a, b) => score(b) - score(a))[0];
}

/** "fi-FI" → "Finnish" */
export function languageName(tag: string): string {
  return new Intl.DisplayNames(['en'], { type: 'language' }).of(primary(tag)) ?? tag;
}
