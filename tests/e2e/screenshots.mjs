/** Ottaa kuvakaappaukset kansioon docs. Vastaukset ovat testipalvelimen esimerkkejä. Aja ensin: npm run build */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { KEYS, startMock } from './mock-providers.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const MOCK_PORT = 20000 + (process.pid % 10000);
const PORT = MOCK_PORT + 10000;
const BASE = `http://localhost:${PORT}`;
const docs = new URL('../../docs/', import.meta.url).pathname;
mkdirSync(docs, { recursive: true });

const mock = await startMock(MOCK_PORT);
const server = spawn('npx', ['tsx', 'server/node.ts'], {
  env: { ...process.env, PORT: String(PORT), APP_SECRET: 'kuvakaappaus-kuvakaappaus-123456', TEST_PROVIDER_URL: `http://127.0.0.1:${MOCK_PORT}`, NODE_ENV: 'production' },
  stdio: 'inherit',
  detached: true,
});
const QUESTION = 'How do I start running?';

try {
  for (let i = 0; i < 50 && !(await fetch(`${BASE}/api/auth/status`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 200));
  const browser = await chromium.launch();
  const sizes = { 1440: { viewport: { width: 1440, height: 900 } }, 375: { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true } };
  await Promise.all(
    Object.entries(sizes).map(async ([size, options]) => {
      const phone = size === '375';
      const context = await browser.newContext({ ...options, deviceScaleFactor: 2, locale: 'en-US' });
      const page = await context.newPage();
      const shot = async (name) => {
        await page.waitForTimeout(500);
        await page.screenshot({ path: `${docs}${name}-${size}.png` });
      };
      const click = (name, scope = page) => scope.getByRole('button', { name, exact: true }).first().click();
      const menu = async () => phone && (await click('Open menu'));
      const heard = (scope, n = 0) => scope.getByRole('button', { name: 'Listen', exact: true }).nth(n).waitFor();

      await page.goto(BASE);
      await page.getByText('What do you want to ask?').waitFor();
      await shot('aloitus');
      const names = { claude: 'Claude', gpt: 'ChatGPT', gemini: 'Gemini', grok: 'Grok', mistral: 'Mistral', deepseek: 'DeepSeek' };
      for (const [ai, name] of Object.entries(names)) {
        await click(`Connect ${name}`, page.getByRole('navigation', { name: 'AIs' }));
        if (ai === 'claude') await shot('yhdistaminen');
        const dialog = page.getByRole('dialog', { name: `Connect ${name}` });
        await dialog.getByLabel('2. Paste the key here').fill(KEYS[ai]);
        await click(`Connect ${name}`, dialog);
        await page.getByRole('button', { name: `Chat with ${name}`, exact: true }).waitFor();
      }
      await click('Chat with Claude');
      await page.waitForFunction(() => !document.querySelector('[aria-label="Close notification"]')); // Ilmoitukset sulkeutuvat itse.

      await click('Open side by side');
      await click('Open side by side');
      const panels = page.locator('main section');
      await panels.nth(2).waitFor({ state: 'attached' });
      for (const i of [0, 1, 2]) {
        if (phone) await page.getByRole('group', { name: 'Open chats' }).getByRole('button').nth(i).click();
        await panels.nth(i).getByRole('textbox').fill(QUESTION);
        await click('Send message', panels.nth(i));
        await heard(panels.nth(i));
      }
      if (phone) await page.getByRole('group', { name: 'Open chats' }).getByRole('button').first().click();
      await shot('rinnakkain');

      await menu();
      await click('Compare');
      await click('New comparison');
      await page.getByRole('textbox', { name: 'Type a question for all models' }).fill(QUESTION);
      await click('Ask all');
      const columns = page.locator('section[aria-label^="Answer "]');
      for (const i of [0, 1, 2]) await heard(columns.nth(i));
      await shot('vertailu');
      await click('Combine the best answers');
      await page.getByRole('button', { name: 'Copy combined answer' }).waitFor();
      await shot('yhdistetty');

      await menu();
      await click('Light theme');
      if (phone) await click('Close menu');
      await shot('vaalea');
      await context.close();
    }),
  );
  await browser.close();
} finally {
  mock.close();
  process.kill(-server.pid);
}
