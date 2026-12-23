/** Virhekoodit, jotka palvelin ja selain jakavat. Käyttäjälle näkyvät tekstit ovat src/lib/errorTexts.ts:ssä. */
export type ErrorCode =
  | 'not_connected'
  | 'session_expired'
  | 'invalid_key'
  | 'no_credits'
  | 'key_limit'
  | 'budget_busy'
  | 'too_expensive'
  | 'model_unavailable'
  | 'rate_limited'
  | 'too_long'
  | 'blocked'
  | 'forbidden'
  | 'timeout'
  | 'network'
  | 'interrupted'
  | 'empty'
  | 'bad_request'
  | 'server';

export interface ApiError {
  code: ErrorCode;
  /** Sekunteina, jos OpenRouter kertoo milloin kannattaa yrittää uudelleen. */
  retryAfter?: number;
}

interface UpstreamError {
  code?: number | string;
  message?: string;
  metadata?: { error_type?: string; limit_source?: string; reason?: string } & Record<string, unknown>;
}

const BY_TYPE: Record<string, ErrorCode> = {
  context_length_exceeded: 'too_long',
  token_limit_exceeded: 'too_long',
  string_too_long: 'too_long',
  payload_too_large: 'too_long',
  payment_required: 'no_credits',
  rate_limit_exceeded: 'rate_limited',
  provider_overloaded: 'model_unavailable',
  provider_unavailable: 'model_unavailable',
  not_found: 'model_unavailable',
  content_policy_violation: 'blocked',
  refusal: 'blocked',
  timeout: 'timeout',
};

/**
 * Tulkitsee OpenRouterin virheen. Sama logiikka kelpaa sekä ennen striimiä tulevaan
 * HTTP-virheeseen että kesken striimin tulevaan virheeseen.
 * https://openrouter.ai/docs/api_reference/errors-and-debugging
 */
export function classifyUpstreamError(status: number, error?: UpstreamError | null): ErrorCode {
  const meta = error?.metadata ?? {};
  const source = meta.limit_source;

  if (status === 401) return 'session_expired';
  if (source === 'openrouter_in_flight_budget') return 'budget_busy';
  if (source === 'openrouter_key_limit' || source === 'openrouter_guardrail_budget' || source === 'openrouter_workspace_budget') {
    return 'key_limit';
  }
  if (meta.reason === 'weight_exceeds_budget') return 'too_expensive';

  const byType = meta.error_type ? BY_TYPE[meta.error_type] : undefined;
  if (byType) return byType;

  switch (status) {
    case 400:
      return /context|too long|maximum.*tokens/i.test(error?.message ?? '') ? 'too_long' : 'bad_request';
    case 402:
      return 'no_credits';
    case 403:
      return /limit exceeded/i.test(error?.message ?? '') ? 'key_limit' : 'forbidden';
    case 404:
    case 502:
    case 503:
    case 529:
      return 'model_unavailable';
    case 408:
    case 504:
    case 524:
      return 'timeout';
    case 413:
      return 'too_long';
    case 422:
      return 'bad_request';
    case 429:
      return 'rate_limited';
    default:
      return status >= 500 ? 'server' : 'bad_request';
  }
}
