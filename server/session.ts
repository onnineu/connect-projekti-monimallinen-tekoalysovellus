import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { Ai } from '../shared/ais.ts';
import { seal, unseal } from './crypto.ts';

/** Yhteys pysyy vuoden, ellei käyttäjä katkaise sitä tai avain lakkaa toimimasta. */
const KEY_TTL = 365 * 24 * 60 * 60;
/** Evästeet ajalta, jolloin sovellus käytti OpenRouteria. */
const OLD_COOKIES = ['connect_session', 'connect_login'];

const isSecure = (origin: string) => origin.startsWith('https://');
const cookieName = (origin: string, name: string) => (isSecure(origin) ? `__Host-${name}` : name);
const keyCookie = (origin: string, ai: Ai) => cookieName(origin, `connect_key_${ai}`);

/** Jokaisella tekoälyllä on oma evästeensä. HttpOnly: sivun JavaScript ei voi lukea sitä. */
export async function saveKey(c: Context, origin: string, secret: string, ai: Ai, key: string): Promise<void> {
  setCookie(c, keyCookie(origin, ai), await seal(secret, `key-${ai}`, { key }, KEY_TTL), {
    path: '/',
    httpOnly: true,
    secure: isSecure(origin),
    sameSite: 'Strict',
    maxAge: KEY_TTL,
  });
}

export async function readKey(c: Context, origin: string, secret: string, ai: Ai): Promise<string | null> {
  return (await unseal<{ key: string }>(secret, `key-${ai}`, getCookie(c, keyCookie(origin, ai))))?.key ?? null;
}

export function forgetKey(c: Context, origin: string, ai: Ai): void {
  deleteCookie(c, keyCookie(origin, ai), { path: '/', secure: isSecure(origin) });
}

/** Poistaa selaimesta vanhan OpenRouter-avaimen, jota ei enää käytetä. */
export function forgetOldSession(c: Context, origin: string): void {
  for (const old of OLD_COOKIES) {
    const name = cookieName(origin, old);
    if (getCookie(c, name) !== undefined) deleteCookie(c, name, { path: '/', secure: isSecure(origin) });
  }
}
