/** Ottaa kuvakaappaukset kansioon docs. Vastaukset ovat testipalvelimen esimerkkejä. Aja ensin: npm run build */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { startMock } from './mock-openrouter.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const MOCK_PORT = 20000 + (process.pid % 10000);
const PORT = MOCK_PORT + 10000;
const BASE = `http://localhost:${PORT}`;
const docs = new URL('../../docs/', import.meta.url).pathname;
mkdirSync(docs, { recursive: true });

const mock = await startMock(MOCK_PORT);
const server = spawn('npx', ['tsx', 'server/node.ts'], {
  env: { ...process.env, PORT: String(PORT), APP_SECRET: 'kuvakaappaus-kuvakaappaus-123456', OPENROUTER_URL: `http://127.0.0.1:${MOCK_PORT}`, NODE_ENV: 'production' },
  stdio: 'inherit',
  detached: true,
});
const QUESTION = 'Miten aloitan juoksuharrastuksen?';

try {
  for (let i = 0; i < 50 && !(await fetch(`${BASE}/api/auth/status`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 200));
  const browser = await chromium.launch();
  const sizes = { 1440: { viewport: { width: 1440, height: 900 } }, 375: { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true } };
  await Promise.all(
    Object.entries(sizes).map(async ([size, options]) => {
      const phone = size === '375';
      const context = await browser.newContext({ ...options, deviceScaleFactor: 2, locale: 'fi-FI' });
      const page = await context.newPage();
      const shot = async (name) => {
        await page.waitForTimeout(500);
        await page.screenshot({ path: `${docs}${name}-${size}.png` });
      };
      const click = (name, scope = page) => scope.getByRole('button', { name, exact: true }).first().click();
      const menu = async () => phone && (await click('Avaa valikko'));
      const heard = (scope, n = 0) => scope.getByRole('button', { name: 'Kuuntele', exact: true }).nth(n).waitFor();

      await page.goto(BASE);
      await page.getByText('Mitä haluat kysyä?').waitFor();
      await shot('aloitus');
      await page.getByRole('button', { name: /^Yhdistä( OpenRouter)?$/ }).first().click();
      await shot('yhdistaminen');
      await page.getByRole('link', { name: 'Yhdistä OpenRouter' }).click();
      await page.click('#ok');
      await click('Sulje ilmoitus');

      await page.getByRole('button', { name: /Avaa Claude, GPT ja Gemini rinnakkain/ }).click();
      const panels = page.locator('main section');
      await panels.nth(2).waitFor({ state: 'attached' });
      for (const i of [0, 1, 2]) {
        if (phone) await page.getByRole('group', { name: 'Avoimet chatit' }).getByRole('button').nth(i).click();
        await panels.nth(i).getByRole('textbox').fill(QUESTION);
        await click('Lähetä viesti', panels.nth(i));
        await heard(panels.nth(i));
      }
      if (phone) await page.getByRole('group', { name: 'Avoimet chatit' }).getByRole('button').first().click();
      await shot('rinnakkain');

      await menu();
      await click('Vertailu');
      await click('Uusi vertailu');
      await page.getByRole('textbox', { name: 'Kirjoita kysymys kaikille malleille' }).fill(QUESTION);
      await click('Vertaa');
      const columns = page.locator('section[aria-label^="Vastaus "]');
      for (const i of [0, 1, 2]) await heard(columns.nth(i));
      await shot('vertailu');
      await click('Yhdistä parhaat vastaukset');
      await page.getByRole('button', { name: 'Kopioi yhdistetty vastaus' }).waitFor();
      await shot('yhdistetty');

      await menu();
      await click('Vaalea teema');
      if (phone) await click('Sulje valikko');
      await shot('vaalea');
      await context.close();
    }),
  );
  await browser.close();
} finally {
  mock.close();
  process.kill(-server.pid);
}
