import type { Ai } from '../../shared/ais.ts';

export interface AiInfo {
  name: string;
  company: string;
  keysUrl: string;
  billingUrl: string;
  keyPlaceholder: string;
  /** Mitä käyttäjän on hyvä tietää ennen yhdistämistä. */
  note: string;
}

export const AI_INFO: Record<Ai, AiInfo> = {
  claude: {
    name: 'Claude',
    company: 'Anthropic',
    keysUrl: 'https://platform.claude.com/keys/api-keys',
    billingUrl: 'https://platform.claude.com/spending/billing',
    keyPlaceholder: 'sk-ant-…',
    note: 'Anthropic charges you for what you use, starting with $5 of credits. A Claude Pro subscription doesn’t cover it.',
  },
  gpt: {
    name: 'ChatGPT',
    company: 'OpenAI',
    keysUrl: 'https://platform.openai.com/api-keys',
    billingUrl: 'https://platform.openai.com/settings/organization/billing/overview',
    keyPlaceholder: 'sk-…',
    note: 'OpenAI charges you for what you use, starting with $5 of credits. A ChatGPT Plus subscription doesn’t cover it.',
  },
  gemini: {
    name: 'Gemini',
    company: 'Google',
    keysUrl: 'https://aistudio.google.com/app/apikey',
    billingUrl: 'https://aistudio.google.com/app/apikey',
    keyPlaceholder: 'AIza…',
    note: 'Google allows Gemini keys only for people aged 18 or over. In Europe you also need to turn on billing.',
  },
};
