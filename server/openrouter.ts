/** Kutsut OpenRouterin rajapintaan. Avain annetaan aina parametrina: palvelimella ei ole omaa avainta. */

export interface KeyInfo {
  label?: string;
  limit: number | null;
  limit_remaining: number | null;
  usage: number;
  usage_monthly?: number;
  is_free_tier?: boolean;
  is_management_key?: boolean;
  expires_at?: string | null;
}

export class OpenRouter {
  constructor(private readonly baseUrl = 'https://openrouter.ai') {}

  authorizeUrl(params: { callbackUrl: string; challenge: string; state: string }): string {
    const url = new URL('/auth', this.baseUrl);
    url.searchParams.set('callback_url', params.callbackUrl);
    url.searchParams.set('code_challenge', params.challenge);
    url.searchParams.set('code_challenge_method', 'S256');
    url.searchParams.set('state', params.state);
    url.searchParams.set('key_label', 'Connect AI');
    url.searchParams.set('expiration', '90-days');
    return url.toString();
  }

  exchangeCode(code: string, verifier: string): Promise<Response> {
    return fetch(`${this.baseUrl}/api/v1/auth/keys`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: 'S256' }),
      signal: AbortSignal.timeout(20_000),
    });
  }

  keyInfo(key: string): Promise<Response> {
    return this.get('/api/v1/key', key);
  }

  credits(key: string): Promise<Response> {
    return this.get('/api/v1/credits', key);
  }

  chat(key: string, body: object, appUrl: string, signal: AbortSignal): Promise<Response> {
    return fetch(`${this.baseUrl}/api/v1/chat/completions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${key}`,
        'content-type': 'application/json',
        'http-referer': appUrl,
        'x-openrouter-title': 'Connect AI',
      },
      body: JSON.stringify(body),
      signal,
    });
  }

  private get(path: string, key: string): Promise<Response> {
    return fetch(this.baseUrl + path, {
      headers: { authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(15_000),
    });
  }
}
