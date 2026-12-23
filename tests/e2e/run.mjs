/**
 * Selaintestit. Sovellus ja mallilista ovat oikeita, mutta kirjautuminen ja vastaukset
 * tulevat testipalvelimelta (mock-openrouter.mjs). Aja ensin: npm run build
 * Vaatii Playwrightin: npm i -D playwright && npx playwright install chromium
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { startMock } from './mock-openrouter.mjs';
import { scenarios } from './scenarios.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
// Omat portit jokaiselle ajolle, jotta testejä voi ajaa osissa samaan aikaan.
const MOCK_PORT = 20000 + (process.pid % 10000);
const APP_PORT = MOCK_PORT + 10000;
const BASE = `http://localhost:${APP_PORT}`;
const OUTPUT = new URL('./output/', import.meta.url).pathname;
mkdirSync(OUTPUT, { recursive: true });

const only = process.argv.slice(2);
const mock = await startMock(MOCK_PORT);
const server = spawn('npx', ['tsx', 'server/node.ts'], {
  env: { ...process.env, PORT: String(APP_PORT), APP_SECRET: 'testisalaisuus-testisalaisuus-1234', OPENROUTER_URL: `http://127.0.0.1:${MOCK_PORT}`, NODE_ENV: 'production' },
  stdio: ['ignore', 'ignore', 'inherit'],
  detached: true,
});

let failed = 0;
try {
  for (let i = 0; i < 50; i++) {
    if (await fetch(`${BASE}/api/auth/status`).then((r) => r.ok, () => false)) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  const browser = await chromium.launch();
  const queue = Object.entries(scenarios).filter(([name]) => only.length === 0 || only.some((o) => name.includes(o)));

  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [name, { run, ...options }] = next;
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fi-FI', ...options });
      context.setDefaultTimeout(8000);
      const page = await context.newPage();
      const problems = [];
      page.on('pageerror', (e) => problems.push(`Sivuvirhe: ${e.message}`));
      page.on('console', (m) => {
        // Selain kirjaa tahallisesti aiheutetut HTTP-virheet konsoliin. Kaikki muu on oikea ongelma.
        if (['error', 'warning'].includes(m.type()) && !/Failed to load resource/.test(m.text())) problems.push(`Konsoli: ${m.text().slice(0, 300)}`);
      });
      const started = Date.now();
      const checks = [];
      const check = (label, ok) => {
        checks.push(`    ${ok ? '✓' : '✗'} ${label}`);
        if (!ok) problems.push(`Ei toteutunut: ${label}`);
      };
      try {
        await run({ page, context, mock: mock.state, check, base: BASE, shot: (file, o) => page.screenshot({ path: `${OUTPUT}${file}.png`, ...o }) });
      } catch (error) {
        problems.push(error.message.split('\n').slice(0, 6).join('\n      '));
        await page.screenshot({ path: `${OUTPUT}VIRHE-${name.replace(/\W+/g, '-')}.png` }).catch(() => {});
      }
      if (problems.length) failed++;
      console.log(`${problems.length ? '✗' : '✓'} ${name} (${((Date.now() - started) / 1000).toFixed(1)} s)\n${checks.join('\n')}`);
      for (const problem of problems) console.log(`    ! ${problem}`);
      await context.close();
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  await browser.close();
} finally {
  mock.close();
  process.kill(-server.pid);
}
console.log(failed ? `\n${failed} testiä epäonnistui` : '\nKaikki selaintestit menivät läpi');
process.exit(failed ? 1 : 0);
