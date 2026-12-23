import { aiOf } from '../../shared/ais.ts';
import type { ApiError, ErrorCode } from '../../shared/errors.ts';
import { AI_INFO } from './ais.ts';
import { IN_CLAUDE } from './claude.ts';

export type ErrorAction = 'connect' | 'billing' | 'keys' | 'pickModel' | 'retry';

export interface ErrorText {
  title: string;
  help: string;
  actions: ErrorAction[];
}

/** {ai} ja {company} korvataan sen tekoälyn nimillä, jota virhe koskee. */
const TEXTS: Record<ErrorCode, ErrorText> = {
  not_connected: {
    title: '{ai} isn’t connected',
    help: 'Connect {ai} to get an answer. Your message is still here.',
    actions: ['connect'],
  },
  invalid_key: {
    title: '{company} doesn’t accept your key',
    help: 'The key was mistyped, deleted or has expired. Check that you copied all of it, or create a new one.',
    actions: ['connect', 'keys'],
  },
  no_credits: {
    title: 'Your {company} account has no credits',
    help: 'Add credits or turn on billing at {company}, then try again.',
    actions: ['billing', 'retry'],
  },
  spend_limit: {
    title: 'You’ve reached your {company} spending limit',
    help: 'Raise the limit at {company} or wait for it to reset.',
    actions: ['billing', 'retry'],
  },
  model_unavailable: {
    title: 'This model isn’t available right now',
    help: 'Try again in a moment or switch to another model.',
    actions: ['retry', 'pickModel'],
  },
  rate_limited: {
    title: 'You’ve hit {company}’s usage limit',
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
    help: '{company}’s content rules blocked the answer. Rephrase your message or try another model.',
    actions: ['pickModel'],
  },
  forbidden: {
    title: 'Your key can’t use this model',
    help: 'Your {company} account or the key’s settings don’t allow it. Choose another model or check the key.',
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

/** Claudessa julkaistussa versiossa ei ole avaimia, joten osa virheistä tarkoittaa eri asiaa. */
const TEXTS_IN_CLAUDE: Partial<Record<ErrorCode, ErrorText>> = {
  not_connected: {
    title: 'Claude isn’t connected',
    help: 'Open this page on claude.ai or in the Claude app, sign in and reload the page.',
    actions: ['retry'],
  },
  forbidden: {
    title: 'Connect AI isn’t allowed to use Claude',
    help: 'Reload the page, send your message again and allow it when Claude asks. Some organizations don’t allow this.',
    actions: [],
  },
  spend_limit: {
    title: 'You’ve reached your Claude usage limit',
    help: 'Wait for the limit to reset or switch to a lighter model.',
    actions: ['retry', 'pickModel'],
  },
  rate_limited: {
    title: 'Too many questions at once',
    help: 'Wait a moment and try again.',
    actions: ['retry'],
  },
};

export function describeError(error: ApiError, model: string): ErrorText {
  const ai = aiOf(model);
  const { name, company } = ai ? AI_INFO[ai] : { name: 'This AI', company: 'the provider' };
  const fill = (text: string) => text.replaceAll('{ai}', name).replaceAll('{company}', company);

  // Vanhoissa keskusteluissa voi olla virhekoodeja, joita ei enää käytetä.
  const text = (IN_CLAUDE && TEXTS_IN_CLAUDE[error.code]) || (TEXTS[error.code] ?? TEXTS.server);
  let help = fill(text.help);
  if (error.code === 'network' && typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ...text, title: 'You’re offline', help: 'Connect to the internet and try again.' };
  }
  if (error.retryAfter && error.retryAfter <= 600) help += ` The wait is about ${Math.ceil(error.retryAfter)} seconds.`;
  return { ...text, title: fill(text.title), help };
}
