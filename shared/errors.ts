/** Virhekoodit, jotka palvelin ja selain jakavat. Käyttäjälle näkyvät tekstit ovat src/lib/errorTexts.ts:ssä. */
export type ErrorCode =
  | 'not_connected'
  | 'invalid_key'
  | 'no_credits'
  | 'spend_limit'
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
  /** Sekunteina, jos yritys kertoo milloin kannattaa yrittää uudelleen. */
  retryAfter?: number;
}

/** Yritysten omat virhetunnisteet. Ne eivät mene päällekkäin, joten sama taulukko riittää kaikille kolmelle. */
const BY_ID: Record<string, ErrorCode> = {
  // Claude: https://platform.claude.com/docs/en/api/errors
  authentication_error: 'invalid_key',
  billing_error: 'no_credits',
  enforced_spend_limit_reached: 'spend_limit',
  contract_spend_limit_reached: 'spend_limit',
  permission_error: 'forbidden',
  not_found_error: 'model_unavailable',
  request_too_large: 'too_long',
  rate_limit_error: 'rate_limited',
  timeout_error: 'timeout',
  overloaded_error: 'model_unavailable',
  api_error: 'server',
  // ChatGPT
  invalid_api_key: 'invalid_key',
  insufficient_quota: 'no_credits',
  billing_not_active: 'no_credits',
  billing_hard_limit_reached: 'spend_limit',
  model_not_found: 'model_unavailable',
  context_length_exceeded: 'too_long',
  rate_limit_exceeded: 'rate_limited',
  invalid_prompt: 'blocked',
  bio_policy: 'blocked',
  misalignment_policy_violation: 'blocked',
  server_error: 'server',
  // Gemini
  API_KEY_INVALID: 'invalid_key',
  UNAUTHENTICATED: 'invalid_key',
  FAILED_PRECONDITION: 'no_credits', // Laskutusta ei ole otettu käyttöön maassa, jossa ilmaiskäyttöä ei ole.
  PERMISSION_DENIED: 'forbidden',
  NOT_FOUND: 'model_unavailable',
  RESOURCE_EXHAUSTED: 'rate_limited',
  DEADLINE_EXCEEDED: 'timeout',
  UNAVAILABLE: 'model_unavailable',
  INTERNAL: 'server',
};

interface UpstreamError {
  type?: string;
  code?: string | number | null;
  status?: string;
  message?: string;
  /** Claude: olio. Gemini: lista. */
  details?: { error_code?: string } | { reason?: string; retryDelay?: string }[] | null;
}

/** Virhe on Claudella ja Geminillä error-kentässä, ChatGPT:n striimissä suoraan tapahtumassa. */
function unwrap(body: unknown): UpstreamError {
  const outer = (Array.isArray(body) ? body[0] : body) as { error?: UpstreamError } | null | undefined;
  return outer?.error ?? (outer as UpstreamError) ?? {};
}

/** Tulkitsee yrityksen virheen. Kelpaa sekä ennen vastausta tulevaan HTTP-virheeseen että kesken striimin tulevaan. */
export function readUpstreamError(status: number, body: unknown): ApiError {
  const error = unwrap(body);
  const list = Array.isArray(error.details) ? error.details : [];
  const detail = Array.isArray(error.details) ? undefined : error.details?.error_code;
  const retryAfter = parseFloat(list.find((d) => d.retryDelay)?.retryDelay ?? '');
  return {
    code: classify(status, [detail, ...list.map((d) => d.reason), error.code, error.type, error.status], error.message ?? ''),
    ...(retryAfter > 0 ? { retryAfter } : {}),
  };
}

function classify(status: number, ids: unknown[], message: string): ErrorCode {
  for (const id of ids) {
    if (typeof id === 'string' && Object.hasOwn(BY_ID, id)) return BY_ID[id];
  }
  switch (status) {
    case 400:
      // Näille yritykset eivät aina anna omaa tunnistetta.
      if (/credit balance/i.test(message)) return 'no_credits';
      if (/usage limits/i.test(message)) return 'spend_limit';
      return /too long|context (length|window)|maximum.*tokens|token count/i.test(message) ? 'too_long' : 'bad_request';
    case 401:
      return 'invalid_key';
    case 402:
      return 'no_credits';
    case 403:
      return 'forbidden';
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
    case 429:
      return 'rate_limited';
    default:
      return status >= 500 ? 'server' : 'bad_request';
  }
}
