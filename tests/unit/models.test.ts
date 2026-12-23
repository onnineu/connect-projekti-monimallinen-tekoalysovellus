import { describe, expect, it } from 'vitest';
import { parseModels } from '../../server/models.ts';
import { AIS, aiOf, nameFromId, type ModelInfo } from '../../shared/ais.ts';
import { anyModel, defaultModel, findModel, modelName, nextAi, nextModel, resolveModel, searchModels, suggestAis } from '../../src/lib/models.ts';

const info = (id: string, name = id): ModelInfo => ({ id, name, contextLength: null, maxOutput: null, reasoning: false });

describe('yritysten mallilistat', () => {
  it('Claude: järjestää uusimmat ensin ja jättää käytöstä poistuneet pois', () => {
    const model = (id: string, created_at: string, extra = {}) => ({ id, display_name: id, created_at, lifecycle: 'active', max_input_tokens: 5, max_tokens: 3, capabilities: { thinking: { supported: true } }, allowed_fallback_models: [], ...extra });
    const list = parseModels('claude', {
      data: [model('claude-a', '2026-01-01T00:00:00Z'), model('claude-b', '2026-05-01T00:00:00Z', { allowed_fallback_models: ['claude-a'] }), model('claude-c', '2026-06-01T00:00:00Z', { lifecycle: 'retired' })],
    });
    expect(list).toEqual([
      { id: 'anthropic/claude-b', name: 'claude-b', contextLength: 5, maxOutput: 3, reasoning: true, fallback: true },
      { id: 'anthropic/claude-a', name: 'claude-a', contextLength: 5, maxOutput: 3, reasoning: true },
    ]);
  });

  it('ChatGPT: ottaa vain keskustelumallit ja tekee nimen tunnisteesta', () => {
    const ids = ['gpt-6-luna', 'gpt-6.2-sol', 'gpt-6.2-sol-2026-10-05', 'gpt-audio-2', 'gpt-5.1-codex', 'gpt-4o-search-preview', 'text-embedding-3-large', 'whisper-1'];
    const list = parseModels('gpt', { data: ids.map((id, created) => ({ id, created, object: 'model', owned_by: 'openai' })) });
    expect(list.map((m) => m.name)).toEqual(['GPT-6.2 Sol', 'GPT-6 Luna']);
  });

  it('Gemini: ottaa vain keskustelumallit, uusin versio ensin', () => {
    const model = (id: string, method = 'generateContent') => ({ name: `models/${id}`, displayName: id, supportedGenerationMethods: [method] });
    const list = parseModels('gemini', { models: [model('gemini-3-pro'), model('gemini-4-pro'), model('gemini-4-flash-image'), model('gemini-embedding-2', 'embedContent'), model('gemma-4')] });
    expect(list.map((m) => m.id)).toEqual(['google/gemini-4-pro', 'google/gemini-3-pro']);
  });

  it('Grok: ottaa vain tekstimallit, uusin ensin', () => {
    const model = (id: string, created: number, output = ['text']) => ({ id, created, output_modalities: output });
    const list = parseModels('grok', { models: [model('grok-4-1', 1), model('grok-4.7', 3), model('grok-imagine-image', 4, ['image'])] });
    expect(list.map((m) => [m.id, m.name])).toEqual([['x-ai/grok-4.7', 'Grok 4.7'], ['x-ai/grok-4-1', 'Grok 4.1']]);
  });

  it('Mistral: näyttää jokaisen mallin kerran ja jättää poistuneet pois', () => {
    const model = (id: string, aliases: string[] = [], extra = {}) => ({ id, aliases, capabilities: { completion_chat: true, reasoning: true }, max_context_length: 9, released_at: '2026-01-01', ...extra });
    const medium = ['mistral-medium-2604', 'mistral-vibe-cli-latest', 'mistral-medium-latest'];
    const list = parseModels('mistral', {
      data: [
        ...medium.map((id) => model(id, medium.filter((other) => other !== id))),
        model('mistral-medium-3-5', [], { released_at: '2026-06-01', deprecation: '2999-01-01T00:00:00Z' }),
        model('open-mistral-7b', [], { deprecation: '2025-03-30T00:00:00Z' }),
        model('mistral-embed', [], { capabilities: { completion_chat: false } }),
        model('ft:mistral-small:oma', []),
      ],
    });
    expect(list).toEqual([
      { id: 'mistralai/mistral-medium-3-5', name: 'Mistral Medium 3.5', contextLength: 9, maxOutput: null, reasoning: true },
      { id: 'mistralai/mistral-medium-latest', name: 'Mistral Medium', contextLength: 9, maxOutput: null, reasoning: true },
    ]);
  });

  it('DeepSeek: käyttää yrityksen omaa nimeä ja kestää puuttuvat tiedot', () => {
    const list = parseModels('deepseek', { data: [{ id: 'deepseek-flash', name: 'DeepSeek-V4.1-Flash', context_window: 5, max_output_tokens: 3 }, { id: 'deepseek-v4-pro' }] });
    expect(list).toEqual([
      { id: 'deepseek/deepseek-flash', name: 'DeepSeek-V4.1-Flash', contextLength: 5, maxOutput: 3, reasoning: false },
      { id: 'deepseek/deepseek-v4-pro', name: 'DeepSeek V4 Pro', contextLength: null, maxOutput: null, reasoning: false },
    ]);
  });

  it('kestää tyhjän tai oudon vastauksen', () => {
    for (const ai of AIS) expect(parseModels(ai, {})).toEqual([]);
  });
});

describe('mallin valinta', () => {
  const models = [info('anthropic/claude-opus-5-6', 'Claude Opus 5.6'), info('anthropic/claude-sonnet-5-6', 'Claude Sonnet 5.6'), info('openai/gpt-6-luna'), info('openai/gpt-6.2-sol', 'GPT-6.2 Sol')];

  it('valitsee oletusmallin vain listalta', () => {
    expect(defaultModel(models, 'claude')).toBe('anthropic/claude-sonnet-5-6');
    expect(defaultModel(models, 'gpt')).toBe('openai/gpt-6.2-sol');
    expect(defaultModel(models, 'gemini')).toBe('google/');
  });

  it('muuntaa OpenRouterin aikaiset tunnisteet', () => {
    expect(resolveModel(models, 'anthropic/claude-opus-5.6')).toBe('anthropic/claude-opus-5-6');
    expect(resolveModel(models, '~anthropic/claude-sonnet-latest')).toBe('anthropic/claude-sonnet-5-6');
    expect(resolveModel(models, 'openai/gpt-6.2-sol')).toBe('openai/gpt-6.2-sol');
    expect(resolveModel(models, 'openrouter/auto', 'gpt')).toBe('openai/gpt-6.2-sol');
    expect(resolveModel(models, 'anthropic/claude-poistunut')).toBe('anthropic/claude-sonnet-5-6');
  });

  it('näyttää aina siistin nimen', () => {
    expect(modelName(models, anyModel('gpt'))).toBe('ChatGPT');
    expect(modelName(models, 'openai/gpt-6.2-sol-2026-10-05')).toBe('GPT-6.2 Sol');
    expect(modelName([], '~anthropic/claude-sonnet-5.6')).toBe('Claude Sonnet 5.6');
    expect(nameFromId('anthropic/claude-opus-4-8')).toBe('Claude Opus 4.8');
    expect(nameFromId('google/gemini-3.1-flash-lite')).toBe('Gemini 3.1 Flash Lite');
  });

  it('löytää mallin julkaisupäivästä riippumatta ja hakusanoilla', () => {
    expect(findModel(models, 'anthropic/claude-opus-5-6-20261201')?.name).toBe('Claude Opus 5.6');
    expect(searchModels(models, 'claude  sonnet')).toHaveLength(1);
    expect(searchModels(models, 'gemini')).toHaveLength(0);
  });

  it('tarjoaa rinnalle tekoälyä, joka ei ole vielä käytössä', () => {
    expect(nextAi([], [])).toBe('claude');
    expect(nextAi(['gemini'], [])).toBe('gemini');
    expect(nextAi(['claude', 'gemini'], ['claude'])).toBe('gemini');
    expect(nextAi(['claude'], ['claude'])).toBe('gpt');
    expect(aiOf('openrouter/auto')).toBeNull();
  });

  it('tarjoaa saman tekoälyn toista mallia, kun kaikki tekoälyt ovat jo käytössä', () => {
    const list = [info('anthropic/a'), info('anthropic/b'), info('openai/c')];
    const all = ['anthropic/a', 'openai/c', 'google/d', 'x-ai/e', 'mistralai/f', 'deepseek/g'];
    expect(nextModel(list, ['claude'], ['anthropic/a'])).toBe(anyModel('gpt'));
    expect(nextModel(list, ['claude'], all)).toBe('anthropic/b');
    expect(nextModel(list, ['claude'], [...all, 'anthropic/b'])).toBe(anyModel('claude'));
  });

  it('ehdottaa vertailuun ensin yhdistettyjä, palkin järjestyksessä', () => {
    expect(suggestAis([], 3)).toEqual(['claude', 'gpt', 'gemini']);
    expect(suggestAis(['deepseek'], 3)).toEqual(['claude', 'gpt', 'deepseek']);
    expect(suggestAis(['gemini', 'grok', 'mistral', 'deepseek'], 3)).toEqual(['gemini', 'grok', 'mistral']);
  });

  it('jatkaa vanhaa OpenRouterin aikaista Grok-keskustelua Grokilla', () => {
    expect(resolveModel([info('x-ai/grok-4.7')], 'x-ai/grok-4')).toBe('x-ai/grok-4.7');
  });
});
