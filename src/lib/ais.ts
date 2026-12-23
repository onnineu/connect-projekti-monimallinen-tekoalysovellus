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
  grok: {
    name: 'Grok',
    company: 'xAI',
    keysUrl: 'https://console.x.ai',
    billingUrl: 'https://console.x.ai',
    keyPlaceholder: 'xai-…',
    note: 'xAI charges you for what you use. Buy credits there before you send your first message.',
  },
  mistral: {
    name: 'Mistral',
    company: 'Mistral',
    keysUrl: 'https://console.mistral.ai/api-keys',
    billingUrl: 'https://admin.mistral.ai/organization/billing',
    keyPlaceholder: '32 letters and numbers',
    note: 'Mistral’s free mode doesn’t cover messages sent with a key. Turn on pay-as-you-go and buy credits, or use a Pro or Team plan.',
  },
  deepseek: {
    name: 'DeepSeek',
    company: 'DeepSeek',
    keysUrl: 'https://platform.deepseek.com/api_keys',
    billingUrl: 'https://platform.deepseek.com/top_up',
    keyPlaceholder: 'sk-…',
    note: 'DeepSeek charges you for what you use. Top up your balance before you send your first message. DeepSeek processes and stores data in China.',
  },
};
