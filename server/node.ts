/** Paikallinen palvelin: rajapinta ja tuotantokäytössä myös valmiit sivut kansiosta dist. */
import { existsSync } from 'node:fs';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { AIS } from '../shared/ais.ts';
import { createApp } from './app.ts';
import { randomToken } from './crypto.ts';
import type { ProviderUrls } from './providers.ts';

if (existsSync('.env')) process.loadEnvFile('.env');

const production = process.env.NODE_ENV === 'production';
let appSecret = process.env.APP_SECRET ?? '';
if (!appSecret && !production) {
  appSecret = randomToken();
  console.warn('APP_SECRET is missing: using a temporary one. Connected accounts are disconnected when the server restarts.');
}

const server = new Hono();
// Testeissä kaikki yritykset korvataan yhdellä testipalvelimella.
const testUrl = process.env.TEST_PROVIDER_URL;
const providerUrls = testUrl ? (Object.fromEntries(AIS.map((ai) => [ai, `${testUrl}/${ai}`])) as ProviderUrls) : undefined;
server.route('/', createApp({ appSecret, appUrl: process.env.APP_URL, providerUrls }));

if (existsSync('dist')) {
  server.use(async (c, next) => {
    await next();
    c.header('content-security-policy', CONTENT_SECURITY_POLICY);
    c.header('x-content-type-options', 'nosniff');
    c.header('referrer-policy', 'strict-origin-when-cross-origin');
  });
  server.use(serveStatic({ root: 'dist' }));
}

const CONTENT_SECURITY_POLICY =
  "default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; " +
  "object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

const port = Number(process.env.PORT ?? 8787);
/** Kun selain tai malli katkaisee striimin, se on tavallinen tilanne eikä kuulu virhelokiin. Selain huomaa katkoksen itse. */
function endQuietly(response: Response): Response {
  if (!response.body || !response.headers.get('content-type')?.startsWith('text/event-stream')) return response;
  const reader = response.body.getReader();
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const part = await reader.read().catch(() => ({ done: true as const, value: undefined }));
      if (part.done) controller.close();
      else controller.enqueue(part.value);
    },
    cancel: () => reader.cancel().catch(() => {}),
  });
  return new Response(body, response);
}

serve({ fetch: async (request) => endQuietly(await server.fetch(request)), port }, () => console.log(`Connect AI server: http://localhost:${port}`));
