import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { seal, unseal } from './crypto.ts';

export type ConnectMethod = 'oauth' | 'api_key';

export interface Session {
  key: string;
  method: ConnectMethod;
}

export interface PendingLogin {
  verifier: string;
  state: string;
}

export const SESSION_DAYS = 90;
const SESSION_TTL = SESSION_DAYS * 24 * 60 * 60;
/** OpenRouterin valtuutuskoodi vanhenee 10 minuutissa; kirjautumiseen itsessään annetaan hieman enemmän aikaa. */
const LOGIN_TTL = 30 * 60;

const isSecure = (origin: string) => origin.startsWith('https://');
const cookieName = (origin: string, name: string) => (isSecure(origin) ? `__Host-${name}` : name);

/** HttpOnly: sivun JavaScript ei voi lukea evästettä. Lax: paluu OpenRouterista toimii, vieraiden sivujen POSTit eivät. */
const cookieOptions = (origin: string, maxAge: number) =>
  ({ path: '/', httpOnly: true, secure: isSecure(origin), sameSite: 'Lax', maxAge }) as const;

export async function saveSession(c: Context, origin: string, secret: string, session: Session): Promise<void> {
  setCookie(c, cookieName(origin, 'connect_session'), await seal(secret, 'session', session, SESSION_TTL), cookieOptions(origin, SESSION_TTL));
}

export function readSession(c: Context, origin: string, secret: string): Promise<Session | null> {
  return unseal<Session>(secret, 'session', getCookie(c, cookieName(origin, 'connect_session')));
}

export function clearSession(c: Context, origin: string): void {
  deleteCookie(c, cookieName(origin, 'connect_session'), { path: '/', secure: isSecure(origin) });
}

export async function saveLogin(c: Context, origin: string, secret: string, login: PendingLogin): Promise<void> {
  setCookie(c, cookieName(origin, 'connect_login'), await seal(secret, 'login', login, LOGIN_TTL), cookieOptions(origin, LOGIN_TTL));
}

/** Kirjautumistieto on kertakäyttöinen: se poistetaan aina luettaessa. */
export async function takeLogin(c: Context, origin: string, secret: string): Promise<PendingLogin | null> {
  const name = cookieName(origin, 'connect_login');
  const login = await unseal<PendingLogin>(secret, 'login', getCookie(c, name));
  deleteCookie(c, name, { path: '/', secure: isSecure(origin) });
  return login;
}
