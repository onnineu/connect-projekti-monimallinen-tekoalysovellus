import { describe, expect, it } from 'vitest';
import { AUTO_MODEL, categoryOf, defaultModel, findModel, parseModels, searchModels, type ApiModel } from '../../src/lib/models.ts';

const api = (id: string, extra: Partial<ApiModel> = {}): ApiModel => ({
  id,
  name: `Valmistaja: ${id}`,
  architecture: { output_modalities: ['text'] },
  pricing: { prompt: '0.000002', completion: '0.00001' },
  ...extra,
});

describe('mallilista', () => {
  it('luokittelee mallit neljään ryhmään', () => {
    expect(categoryOf('anthropic/claude-x')).toBe('claude');
    expect(categoryOf('~openai/gpt-sol-latest')).toBe('gpt');
    expect(categoryOf('google/gemini-x')).toBe('gemini');
    expect(categoryOf('google/gemma-x')).toBeNull();
    expect(categoryOf(AUTO_MODEL)).toBe('auto');
  });

  it('jättää pois mallit, joiden kanssa ei voi keskustella', () => {
    const models = parseModels(
      [
        api('anthropic/claude-a'),
        api('anthropic/claude-a:batch'),
        api('google/gemini-image', { architecture: { output_modalities: ['image', 'text'] } }),
        api('openai/gpt-old', { expiration_date: '2020-01-01' }),
        api('openai/gpt-responses-only', { endpoints: ['/api/v1/responses'] }),
        api('meta/llama'),
        api(AUTO_MODEL, { architecture: { output_modalities: ['text', 'image'] }, pricing: { prompt: '-1', completion: '-1' } }),
      ],
      '2026-12-23',
    );
    expect(models.map((m) => m.id)).toEqual(['anthropic/claude-a', AUTO_MODEL]);
  });

  it('muuntaa hinnan miljoonaa tokenia kohden ja tunnistaa vaihtelevan hinnan', () => {
    const [claude, auto] = parseModels([api('anthropic/claude-a'), api(AUTO_MODEL, { pricing: { prompt: '-1', completion: '-1' } })]);
    expect(claude.promptPrice).toBeCloseTo(2);
    expect(claude.completionPrice).toBeCloseTo(10);
    expect(auto.promptPrice).toBeNull();
  });

  it('valitsee oletusmallin vain listalta', () => {
    const models = parseModels([api('openai/gpt-uusi'), api('openai/gpt-vanha')]);
    expect(defaultModel(models, 'gpt')).toBe('openai/gpt-uusi');
    expect(defaultModel(models, 'claude')).toBe(AUTO_MODEL);
  });

  it('löytää mallin myös pysyvällä tunnisteella ja hakusanoilla', () => {
    const models = parseModels([api('anthropic/claude-a', { canonical_slug: 'anthropic/claude-a-20261221', name: 'Anthropic: Claude A' })]);
    expect(findModel(models, 'anthropic/claude-a-20261221')?.name).toBe('Claude A');
    expect(searchModels(models, 'claude  a')).toHaveLength(1);
    expect(searchModels(models, 'gpt')).toHaveLength(0);
  });
});
