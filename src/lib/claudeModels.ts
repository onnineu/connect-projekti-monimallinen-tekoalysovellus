import type { ModelInfo } from '../../shared/ais.ts';
import type { ModelTier } from './claude.ts';

const model = (id: string, name: string, about: string): ModelInfo => ({
  id: `anthropic/${id}`,
  name,
  about,
  contextLength: null,
  maxOutput: null,
  reasoning: false,
  fallback: true,
});

/** Claudessa julkaistu sivu ei saa mallilistaa, joten mallit luetellaan tässä. */
export const CLAUDE_MODELS: ModelInfo[] = [
  model('claude-sonnet-5-6', 'Claude Sonnet 5.6', 'For everyday questions'),
  model('claude-opus-5-6', 'Claude Opus 5.6', 'For harder questions'),
  model('claude-haiku-5-5', 'Claude Haiku 5.5', 'The fastest'),
  model('claude-fable-5-2', 'Claude Fable 5.2', 'The most capable. Uses your limits the fastest.'),
];

/** Malliluokka, josta vastaus tulee, jos valittu malli ei kuulu katsojan Claude-tilaukseen. */
export const tierOf = (id: string): ModelTier => (id.includes('haiku') ? 'quick' : id.includes('sonnet') ? 'default' : 'complex');
