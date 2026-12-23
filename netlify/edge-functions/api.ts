/** Sama palvelinosa Netlify Edge Functions -ympäristössä. */
import type { Config } from '@netlify/edge-functions';
import { createApp } from '../../server/app.ts';

declare const Netlify: { env: { get(name: string): string | undefined } };

const app = createApp({
  appSecret: Netlify.env.get('APP_SECRET') ?? '',
  appUrl: Netlify.env.get('APP_URL'),
});

export default (request: Request) => app.fetch(request);

export const config: Config = { path: '/api/*' };
