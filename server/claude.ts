/**
 * Clauden kutsut Anthropicin virallisella kirjastolla. Kirjastosta otetaan vain viestit ja mallilista:
 * koko kirjaston lataus veisi lähes kaiken suoritinajan, jonka Netlify Edge antaa yhdelle pyynnölle (50 ms).
 */
import { BaseAnthropic } from '@anthropic-ai/sdk/client';
import { APIError } from '@anthropic-ai/sdk/error';
import { Messages } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { Models } from '@anthropic-ai/sdk/resources/beta/models';
import type { ChatRequest } from './providers.ts';
import { splitMessages } from './providers.ts';

/** Jos Clauden suojaus estää viestin, Anthropic antaa toisen Claude-mallin vastata. Sovellus näyttää, kumpi vastasi. */
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
const MAX_OUTPUT = 64_000;

const connect = (baseURL: string, apiKey: string) =>
  new BaseAnthropic({
    apiKey,
    baseURL,
    authToken: null, // Vain käyttäjän avain. Palvelimen ympäristömuuttujia ei käytetä.
    maxRetries: 0, // Käyttäjä näkee virheen heti ja päättää itse, yritetäänkö uudelleen.
  });

/** Kirjasto heittää virheen, mutta muu sovellus käsittelee vastauksia. Muoto on sama kuin Anthropicin alkuperäisessä. */
function asResponse(error: unknown): Response {
  if (error instanceof APIError && error.status) {
    return Response.json(error.error ?? null, { status: error.status, headers: { 'retry-after': error.headers?.get('retry-after') ?? '' } });
  }
  throw error;
}

export function fetchClaudeModels(baseURL: string, key: string): Promise<Response> {
  return new Models(connect(baseURL, key))
    .list({ limit: 1000, betas: [FALLBACK_BETA] }, { timeout: 15_000 })
    .asResponse()
    .catch(asResponse);
}

export function startClaudeChat(baseURL: string, key: string, request: ChatRequest, signal: AbortSignal): Promise<Response> {
  const { system, turns } = splitMessages(request.messages);
  return new Messages(connect(baseURL, key))
    .create(
      {
        model: request.model,
        max_tokens: Math.min(request.maxOutput ?? 16_000, MAX_OUTPUT),
        system,
        messages: turns,
        stream: true,
        // Pitkässä keskustelussa aiempi osa luetaan välimuistista, mikä on käyttäjälle halvempaa.
        ...(turns.length > 1 ? { cache_control: { type: 'ephemeral' as const } } : {}),
        ...(request.fallback ? { fallbacks: 'default' as const, betas: [FALLBACK_BETA] } : {}),
      },
      { signal },
    )
    .asResponse()
    .catch(asResponse);
}
