import { describe, expect, it } from 'vitest';
import { splitForSpeech, toPlainText } from '../../src/lib/plainText.ts';

describe('ääneen luettava teksti', () => {
  it('poistaa Markdown-merkinnät', () => {
    const text = toPlainText('# Otsikko\n\nTeksti on **vahva** ja [linkki](https://a.fi).\n\n- eka\n- toka\n\n```js\nkoodi()\n```');
    expect(text).toContain('Otsikko.');
    expect(text).toContain('Teksti on vahva ja linkki.');
    expect(text).toContain('eka.');
    expect(text).not.toMatch(/[#*`[\]]|koodi\(\)/);
  });

  it('jakaa pitkän tekstin paloihin kadottamatta sanoja', () => {
    const text = Array.from({ length: 120 }, (_, i) => `sana${i}`).join(' ');
    const parts = splitForSpeech(text);
    expect(parts.every((p) => p.length <= 200)).toBe(true);
    expect(parts.join(' ')).toBe(text);
  });
});
