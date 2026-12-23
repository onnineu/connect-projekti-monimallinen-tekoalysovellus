import type { ApiError, ErrorCode } from '../../shared/errors.ts';

export type ErrorAction = 'connect' | 'credits' | 'keys' | 'pickModel' | 'retry';

export interface ErrorText {
  title: string;
  help: string;
  actions: ErrorAction[];
}

const TEXTS: Record<ErrorCode, ErrorText> = {
  not_connected: {
    title: 'OpenRouter isn’t connected',
    help: 'Connect your own OpenRouter account to chat with AI models.',
    actions: ['connect'],
  },
  session_expired: {
    title: 'Your sign-in has expired',
    help: 'OpenRouter no longer accepts this connection. Connect your account again to pick up where you left off.',
    actions: ['connect'],
  },
  invalid_key: {
    title: 'This API key doesn’t work',
    help: 'The key was mistyped, deleted or has expired. Check it in OpenRouter and connect again.',
    actions: ['connect', 'keys'],
  },
  no_credits: {
    title: 'Not enough OpenRouter credits',
    help: 'Add credits in OpenRouter or choose a free model. Once you’ve added credits, try again.',
    actions: ['credits', 'retry'],
  },
  key_limit: {
    title: 'This key has reached its spending limit',
    help: 'Raise the limit in your OpenRouter key settings or wait for it to reset.',
    actions: ['keys', 'retry'],
  },
  budget_busy: {
    title: 'Your credits are briefly reserved for other answers',
    help: 'OpenRouter reserves credits for requests in progress. Wait a moment and try again, or add credits.',
    actions: ['retry', 'credits'],
  },
  too_expensive: {
    title: 'This request costs more than your balance allows',
    help: 'Choose a cheaper model, shorten your message or add credits.',
    actions: ['pickModel', 'credits'],
  },
  model_unavailable: {
    title: 'This model isn’t available right now',
    help: 'Try again in a moment or switch to another model.',
    actions: ['retry', 'pickModel'],
  },
  rate_limited: {
    title: 'Too many requests in a short time',
    help: 'Wait a moment and try again, or switch to another model.',
    actions: ['retry', 'pickModel'],
  },
  too_long: {
    title: 'This chat is too long for the model',
    help: 'Start a new chat, shorten your message or choose a model that can read longer texts.',
    actions: ['pickModel'],
  },
  blocked: {
    title: 'The model won’t answer this message',
    help: 'The provider’s content rules blocked the answer. Rephrase your message or try another model.',
    actions: ['pickModel'],
  },
  forbidden: {
    title: 'Your account can’t use this model',
    help: 'Your OpenRouter settings or the model’s terms block the request. Choose another model or check your account settings.',
    actions: ['pickModel', 'keys'],
  },
  timeout: {
    title: 'The model took too long to answer',
    help: 'The service may be busy. Try again or switch to a faster model.',
    actions: ['retry', 'pickModel'],
  },
  network: {
    title: 'Connection lost',
    help: 'Check your internet connection and try again.',
    actions: ['retry'],
  },
  interrupted: {
    title: 'The answer was cut off',
    help: 'The connection to the model dropped before the answer was finished. Try again and the model will start over.',
    actions: ['retry'],
  },
  empty: {
    title: 'The model returned an empty answer',
    help: 'This can happen when the model is busy. Try again or switch models.',
    actions: ['retry', 'pickModel'],
  },
  bad_request: {
    title: 'The model couldn’t process your message',
    help: 'Try rephrasing it or switch models.',
    actions: ['retry', 'pickModel'],
  },
  server: {
    title: 'There’s a temporary problem with the service',
    help: 'It’s not your device. Try again in a moment.',
    actions: ['retry'],
  },
};

export function describeError(error: ApiError): ErrorText {
  const text = TEXTS[error.code] ?? TEXTS.server;
  if (error.code === 'network' && typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ...text, title: 'You’re offline', help: 'Connect to the internet and try again.' };
  }
  if (error.retryAfter && error.retryAfter <= 600) {
    return { ...text, help: `${text.help} The wait is about ${Math.ceil(error.retryAfter)} seconds.` };
  }
  return text;
}

export const ACTION_LABELS: Record<ErrorAction, string> = {
  connect: 'Connect OpenRouter',
  credits: 'Add credits',
  keys: 'Open key settings',
  pickModel: 'Change model',
  retry: 'Try again',
};

export const ACTION_LINKS: Partial<Record<ErrorAction, string>> = {
  credits: 'https://openrouter.ai/settings/credits',
  keys: 'https://openrouter.ai/settings/keys',
};
