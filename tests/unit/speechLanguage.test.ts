import { describe, expect, it } from 'vitest';
import { languageName, pickVoice, speechLanguage } from '../../src/lib/speechLanguage.ts';

describe('ääneen lukemisen kieli', () => {
  it('tunnistaa englannin, vaikka selain on muunkielinen', () => {
    expect(speechLanguage('Helsinki is the capital of Finland and it is on the coast.', ['fi-FI', 'fi'])).toBe('en-US');
    expect(speechLanguage('This is the answer.', ['fi-FI', 'en-GB'])).toBe('en-GB');
  });

  it('käyttää selaimen kieltä muille latinalaisille kielille', () => {
    expect(speechLanguage('Helsinki on Suomen pääkaupunki ja sijaitsee rannalla.', ['fi-FI', 'en-US'])).toBe('fi-FI');
    expect(speechLanguage('Helsinki on Suomen pääkaupunki.', ['en-US', 'fi-FI'])).toBe('fi-FI');
    expect(speechLanguage('42', ['en-US'])).toBe('en-US');
  });

  it('tunnistaa kirjoitusjärjestelmän', () => {
    expect(speechLanguage('東京は日本の首都です。', ['en-US'])).toBe('ja-JP');
    expect(speechLanguage('北京是中国的首都。', ['en-US'])).toBe('zh-CN');
    expect(speechLanguage('Москва — столица России.', ['en-US'])).toBe('ru-RU');
    expect(speechLanguage('Київ — столиця України.', ['uk-UA', 'en-US'])).toBe('uk-UA');
    expect(speechLanguage('القاهرة هي عاصمة مصر', ['ar-EG'])).toBe('ar-EG');
  });

  it('valitsee parhaan äänen eikä vaihda väärään kieleen', () => {
    const voice = (lang: string, localService: boolean) => ({ lang, localService });
    expect(pickVoice([voice('en-GB', true), voice('en_US', false)], 'en-US')?.lang).toBe('en_US');
    expect(pickVoice([voice('fi-FI', false), voice('fi-FI', true)], 'fi')?.localService).toBe(true);
    expect(pickVoice([voice('de-DE', true)], 'fi-FI')).toBeUndefined();
    expect(languageName('fi-FI')).toBe('Finnish');
  });
});
