/**
 * Selaintestit Claudessa julkaistavalle versiolle. Clauden sivulle tarjoamat toiminnot (window.claude) korvataan
 * testitoisinnoilla. Aja ensin: npm run build:claude
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const html = readFileSync(new URL('../../dist-claude/index.html', import.meta.url));
const OUTPUT = new URL('./output/', import.meta.url).pathname;
mkdirSync(OUTPUT, { recursive: true });
const server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(html));
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;

/** Ajetaan sivulla ennen sovellusta. Viestissä oleva [koodi] käynnistää virheen tai muun erikoistilanteen. */
function fakeClaude({ without = [] }) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const calls = (window.__calls = []);
  const sample = async (input, options) => {
    const question = input.at(-1).content;
    calls.push({ input, model: options.model, modelTier: options.modelTier, cache: options.cache });
    const [, trigger] = /\[(\w+)\]/.exec(question) ?? [];
    const merging = question.includes('<answer number');
    const answer = merging ? 'The **capital** is Helsinki.' : trigger === 'md' ? '**Bold** <img src=x onerror="window.__xss=1">' : `Answer from ${options.model}. ${'word '.repeat(trigger === 'long' ? 300 : 12)}`.trim();
    let text = '';
    for (const word of answer.split(/(?<= )/)) {
      await wait(15);
      if (options.signal.aborted) throw { code: 'cancelled', message: '', text };
      if (['not_granted', 'sampling_disabled', 'session_expired', 'prompt_too_large'].includes(trigger)) throw { code: trigger, message: '' };
      if (trigger === 'usage') throw { code: 'rate_limited', reason: 'usage_limit', message: '' };
      if (text.length > 30 && trigger === 'refused') throw { code: 'refused', message: '' };
      if (text.length > 30 && trigger === 'cut') throw { code: 'upstream_error', message: '', text };
      text += word;
      options.onText({ text, delta: word });
    }
    return { text, truncated: false, modelTierApplied: options.modelTier, ...(trigger === 'swap' ? {} : { modelApplied: options.model }) };
  };
  const emitter = () => {
    const handlers = new Set();
    return { on: (h) => (handlers.add(h), () => handlers.delete(h)), emit: (e) => [...handlers].forEach((h) => h(e)) };
  };
  const [partial, final, dictationState, ttsState] = [emitter(), emitter(), emitter(), emitter()];
  const dictation = {
    start: async () => {
      dictationState.emit({ state: 'listening' });
      partial.emit({ text: 'hello wor' });
      await wait(150);
      final.emit({ text: 'hello world' });
      partial.emit({ text: '' });
    },
    stop: async () => dictationState.emit({ state: 'idle', reason: 'stopped' }),
    onPartial: partial.on,
    onFinal: final.on,
    onState: dictationState.on,
  };
  let endReading;
  const tts = {
    speak: (lines) => ((window.__spoken = lines), ttsState.emit({ state: 'speaking' }), new Promise((_, reject) => (endReading = reject))),
    stop: async () => (ttsState.emit({ state: 'idle', reason: 'stopped' }), endReading?.({ code: 'stopped' })),
    pause: async () => ttsState.emit({ state: 'paused' }),
    resume: async () => ttsState.emit({ state: 'speaking' }),
    onState: ttsState.on,
  };
  const all = { sample, dictation, tts };
  window.claude = {
    use: async (name) => (without.includes(name) ? null : (all[name] ?? null)),
    hot: { snapshot: (read) => (window.__typed = read), ready: (start) => start({ question: 'Kept question' }) },
  };
}

const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const rail = (page) => page.getByRole('navigation', { name: 'AIs' });
const sees = (locator) => locator.first().waitFor({ timeout: 4000 }).then(() => true, () => false);
const calls = (page) => page.evaluate(() => window.__calls);
async function ask(page, text, panel = page) {
  await panel.getByRole('textbox', { name: 'Type a message' }).fill(text);
  await button(panel, 'Send message').click();
}
const settled = (page) => page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'));

const scenarios = {
  'Chat Claudessa': {
    async run({ page, check, shot }) {
      const claude = button(rail(page), 'Chat with Claude');
      check('Aukeaa suoraan chattiin ja Claude on valmiiksi yhdistetty', (await sees(claude)) && (await sees(page.getByText('Claude Sonnet 5.6 answers through your own Claude account.'))));
      check('Logot ovat vasemmalla', (await rail(page).getByRole('listitem').allInnerTexts()).join() === 'Claude,ChatGPT,Gemini' && (await rail(page).boundingBox()).x === 0);
      await shot('aloitus');
      for (const [name, company] of [['ChatGPT', 'OpenAI'], ['Gemini', 'Google']]) {
        await button(rail(page), `${name} isn’t available here`).click();
        check(`${name}: kerrotaan, ettei se toimi täällä`, await sees(page.getByRole('dialog', { name: `${name} isn’t available here` }).getByText(`blocks connections to ${company}`)));
        await page.keyboard.press('Escape');
      }
      check('Avainta ei pyydetä missään', (await page.locator('input[type=password]').count()) === 0);
      await claude.click();
      await ask(page, 'First [long]');
      check('Vastaus näkyy sitä mukaa kun se syntyy', await sees(page.locator('[aria-busy="true"] .answer').getByText('word word')));
      await button(page, 'Stop answer').click();
      check('Pysäytys säilyttää tekstin', (await sees(page.getByText('You stopped the answer here.'))) && (await page.locator('.answer').innerText()).startsWith('Answer from'));
      await ask(page, 'Second');
      await settled(page);
      const [, second] = await calls(page);
      check('Historia ja malli lähetetään', second.input.map((m) => m.role).join() === 'user,assistant,user' && second.model === 'claude-sonnet-5-6' && second.modelTier === 'default' && second.cache === false);
      check('Vastanneen mallin nimi näkyy', await sees(page.getByRole('article').last().getByText('Claude Sonnet 5.6', { exact: true })));
      await page.waitForTimeout(500);
      await page.reload();
      check('Keskustelu säilyy latauksen yli', await sees(page.getByRole('article').last().getByText('Answer from claude-sonnet-5-6')));
      await ask(page, 'Markup [md]');
      await settled(page);
      check('Vastauksen HTML ei suoritu', (await page.evaluate(() => window.__xss)) === undefined && (await sees(page.locator('.answer strong').getByText('Bold'))));
      await shot('chat');
    },
  },
  'Mallit ja vertailu Claudessa': {
    async run({ page, check, shot }) {
      await page.locator('header').getByRole('button', { name: /Change the active chat’s model/ }).click();
      const picker = page.getByRole('dialog', { name: 'Choose a model' });
      check('Valikossa on neljä Claude-mallia kuvauksineen', (await picker.locator('button[aria-pressed]:visible').count()) === 4 && (await sees(picker.getByText('For harder questions'))));
      await page.waitForTimeout(300);
      await shot('mallit');
      await picker.getByRole('button', { name: /Claude Opus 5\.6/ }).click();
      await ask(page, 'Swap [swap]');
      await settled(page);
      check('Jos toinen malli vastasi, se kerrotaan', await sees(page.getByText('instead of Claude Opus 5.6')));
      await button(page, 'Open side by side').click();
      const panels = page.locator('main section');
      await panels.nth(1).waitFor();
      check('Rinnalle avautuu eri malli', await sees(panels.nth(1).getByText('Claude Sonnet 5.6').first()));

      await button(page, 'Compare').click();
      const question = page.getByRole('textbox', { name: 'Type a question for all models' });
      check('Kirjoitettu kysymys säilyy, kun sivusta julkaistaan uusi versio', (await question.inputValue()) === 'Kept question');
      await question.fill('What is the capital of Finland?');
      check('Kirjoitettu teksti annetaan Claudelle säilytettäväksi', (await page.evaluate(() => window.__typed().question)) === 'What is the capital of Finland?');
      await shot('vertailu-lomake');
      await button(page, 'Ask all').click();
      await settled(page);
      const asked = (await calls(page)).slice(1).map((c) => c.model);
      check('Kysymys menee kolmelle eri mallille', asked.join() === 'claude-sonnet-5-6,claude-opus-5-6,claude-haiku-5-5');
      await button(page, 'Combine the best answers').click();
      await sees(button(page, 'Copy combined answer'));
      const merge = (await calls(page)).at(-1).input;
      check('Yhdistäminen saa ohjeen ja kolme vastausta', merge.length === 2 && merge.every((m) => m.role === 'user') && merge[0].content.startsWith('You are a careful editor') && merge[1].content.match(/<answer /g).length === 3);
      await shot('yhdistetty');
    },
  },
  'Virheet Claudessa': {
    async run({ page, check, shot }) {
      const cases = [
        ['usage', 'You’ve reached your Claude usage limit'],
        ['refused', 'The model won’t answer this message'],
        ['cut', 'The answer was cut off'],
        ['prompt_too_large', 'This chat is too long for the model'],
        ['not_granted', 'Connect AI isn’t allowed to use Claude'],
      ];
      for (const [trigger, text] of cases) {
        await button(page, 'New chat').first().click();
        await ask(page, `Try [${trigger}]`);
        check(`${trigger}: "${text}"`, await sees(page.getByRole('alert').getByText(text)));
        if (trigger === 'refused') check('Kielletty teksti poistetaan', (await page.locator('.answer').count()) === 0);
        if (trigger === 'cut') check('Jo tullut teksti säilyy', (await page.locator('.answer').innerText()).startsWith('Answer from'));
        if (trigger === 'usage') await shot('virhe');
      }
      check('Kiellon jälkeen logo kertoo siitä', await sees(button(rail(page), 'Reconnect Claude')));
      await button(rail(page), 'Reconnect Claude').click();
      check('Ohje kertoo, miten luvan voi antaa', await sees(page.getByRole('dialog', { name: 'Claude isn’t allowed yet' })));
      check('Virheissä ei puhuta avaimista', !/\bkey\b/i.test(await page.locator('main').innerText()));
    },
  },
  'Puhe Claudessa': {
    async run({ page, check }) {
      const field = page.getByRole('textbox', { name: 'Type a message' });
      await field.fill('Say');
      await button(page, 'Dictate message').click();
      check('Sanelu lisää tekstin luonnoksen perään', await page.waitForFunction(() => document.querySelector('textarea').value === 'Say hello world').then(() => true, () => false));
      await button(page, 'Stop dictation').click();
      check('Sanelu pysähtyy', await sees(button(page, 'Dictate message')));
      await button(page, 'Send message').click();
      await settled(page);
      await button(page, 'Listen').click();
      check('Vastaus luetaan ääneen', (await sees(button(page, 'Pause'))) && (await page.evaluate(() => window.__spoken[0].text)).startsWith('Answer from'));
      await button(page, 'Pause').click();
      check('Lukemisen voi keskeyttää ja jatkaa', await sees(button(page, 'Resume')));
      await button(page, 'Resume').click();
      await button(page, 'Stop').click();
      check('Lukemisen voi lopettaa', await sees(button(page, 'Listen')));
    },
  },
  'Ilman Clauden toimintoja': {
    without: ['sample', 'dictation', 'tts'],
    async run({ page, check }) {
      check('Kerrotaan, miten Clauden saa käyttöön', await sees(page.getByText('Open this page in Claude to get answers.')));
      check('Mikrofonia ei näytetä turhaan', (await button(page, 'Dictate message').count()) === 0);
      await ask(page, 'Hello');
      check('Viesti säilyy ja ohje avautuu', (await sees(page.getByRole('dialog', { name: 'Claude isn’t connected' }))) && (await page.getByRole('textbox').inputValue()) === 'Hello');
    },
  },
  'Puhelin Claudessa': {
    viewport: { width: 375, height: 740 },
    isMobile: true,
    hasTouch: true,
    async run({ page, check, shot }) {
      const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
      await sees(button(rail(page), 'Chat with Claude'));
      check('Aloitus mahtuu', await fits());
      await shot('aloitus-375');
      await ask(page, 'Hello');
      await settled(page);
      await button(page, 'Open menu').click();
      await page.waitForTimeout(300);
      await button(page, 'Compare').click();
      await button(page, 'New comparison').click();
      await page.getByRole('textbox', { name: 'Type a question for all models' }).fill('Hello');
      await button(page, 'Ask all').click();
      await settled(page);
      check('Vertailu mahtuu', await fits());
      await shot('vertailu-375');
    },
  },
};

const browser = await chromium.launch();
let failed = 0;
await Promise.all(
  Object.entries(scenarios).map(async ([name, { run, without = [], ...options }]) => {
    const context = await browser.newContext({ viewport: { width: 1200, height: 760 }, locale: 'en-US', ...options });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const checks = [];
    const check = (text, ok) => checks.push([text, Boolean(ok)]);
    const problems = [];
    page.on('pageerror', (error) => problems.push(String(error)));
    page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
    page.on('request', (request) => !request.url().startsWith(BASE) && !request.url().startsWith('data:') && problems.push(`ulkoinen pyyntö: ${request.url()}`));
    await page.addInitScript(fakeClaude, { without });
    try {
      await page.goto(BASE);
      await run({ page, check, shot: (file) => page.screenshot({ path: `${OUTPUT}claude-${file}.png` }) });
      check(`Ei virheitä konsolissa ${problems.join(' | ').slice(0, 300)}`, problems.filter((p) => !p.includes('favicon')).length === 0);
    } catch (error) {
      check(String(error).split('\n').slice(0, 4).join(' '), false);
    }
    const ok = checks.every(([, good]) => good);
    if (!ok) failed++;
    console.log(`${ok ? '✓' : '✗'} ${name}\n${checks.map(([text, good]) => `    ${good ? '✓' : '✗'} ${text}`).join('\n')}`);
    await context.close();
  }),
);
await browser.close();
server.close();
console.log(failed ? `\n${failed} testiä epäonnistui` : '\nKaikki Claude-version testit menivät läpi');
process.exitCode = failed ? 1 : 0;
