/** Sama palvelinosa Cloudflare Workers -ympäristössä. Sivun tiedostot Cloudflare jakaa suoraan kansiosta dist. */
import { createApp } from './app.ts';
import { testProviders } from './providers.ts';

interface Bindings {
  APP_SECRET: string;
  APP_URL?: string;
  TEST_PROVIDER_URL?: string;
}

let app: ReturnType<typeof createApp> | undefined;

export default {
  fetch(request: Request, env: Bindings) {
    app ??= createApp({ appSecret: env.APP_SECRET ?? '', appUrl: env.APP_URL, providerUrls: testProviders(env.TEST_PROVIDER_URL) });
    return app.fetch(request);
  },
};
