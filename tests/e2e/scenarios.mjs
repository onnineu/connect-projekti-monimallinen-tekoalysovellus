import { KEYS } from './mock-providers.mjs';

const PHONE = { viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 };

const composer = (scope) => scope.getByRole('textbox', { name: 'Type a message' });
const button = (scope, name, exact = true) => scope.getByRole('button', { name, exact });
const sees = (locator, timeout = 8000) => locator.first().waitFor({ state: 'visible', timeout }).then(() => true, () => false);
const gone = (locator, timeout = 5000) => locator.first().waitFor({ state: 'hidden', timeout }).then(() => true, () => false);

const rail = (page) => page.getByRole('navigation', { name: 'AIs' });
const railButton = (page, name) => rail(page).getByRole('button', { name, exact: true });
/** Mallivalikon kuusi välilehteä mahtuvat vierekkäin leikkautumatta. */
const tabsFit = (dialog) =>
  dialog.getByRole('group', { name: 'AI', exact: true }).evaluate((group) => {
    const { left, right } = group.getBoundingClientRect();
    const tabs = [...group.children].map((tab) => tab.getBoundingClientRect());
    return tabs.length === 6 && group.scrollWidth <= group.clientWidth && tabs.every((t) => t.left >= left - 1 && t.right <= right + 1 && t.width >= 36);
  });

const NAMES = { claude: 'Claude', gpt: 'ChatGPT', gemini: 'Gemini', grok: 'Grok', mistral: 'Mistral', deepseek: 'DeepSeek' };

/** Liittää avaimen avoinna olevaan yhdistämisikkunaan kuten käyttäjä. */
async function pasteKey(page, ai, key = KEYS[ai]) {
  const dialog = page.getByRole('dialog', { name: `Connect ${NAMES[ai]}` });
  await dialog.getByLabel('2. Paste the key here').fill(key);
  await button(dialog, `Connect ${NAMES[ai]}`).click();
}
/** Avaa sovelluksen niin, että tekoälyt on jo yhdistetty. */
async function openConnected(page, base, ais = ['claude', 'gpt', 'gemini']) {
  await page.goto(base);
  await page.evaluate(async (keys) => {
    for (const [ai, key] of keys) {
      const response = await fetch('/api/auth/key', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ai, key }) });
      if (!response.ok) throw new Error(`${ai}: ${response.status}`);
    }
  }, ais.map((ai) => [ai, KEYS[ai]]));
  await page.reload();
  for (const ai of ais) await railButton(page, `Chat with ${NAMES[ai]}`).waitFor();
  await modelReady(page);
}
/** Mallilista on latautunut, kun yläpalkissa on tarkan mallin nimi. */
const modelReady = (page) => page.getByRole('button', { name: /Change the active chat’s model\. Selected: .*\d/ }).waitFor({ state: 'attached' });
async function ask(scope, text) {
  await composer(scope).fill(text);
  await button(scope, 'Send message').click();
}
const settled = (scope) => button(scope, 'Listen').last().waitFor();
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const findRequest = (mock, text) => mock.requests.find((r) => r.messages.at(-1).content.includes(text));

export const scenarios = {
  'Logopalkki ja yhdistäminen': {
    async run({ page, context, check, base, shot }) {
      await page.goto(base);
      check('Sovellus aukeaa suoraan chattiin', (await sees(composer(page))) && (await page.evaluate(() => document.activeElement?.tagName)) === 'TEXTAREA');
      const logos = rail(page).getByRole('listitem');
      check('Vasemmassa reunassa ovat kaikki kuusi tekoälyä', (await logos.allInnerTexts()).join() === Object.values(NAMES).join() && (await rail(page).boundingBox()).x === 0);
      check('Yhdistämättömät kertovat sen', (await rail(page).getByRole('button', { name: /^Connect / }).count()) === 6);
      await shot('aloitus-1440');

      await railButton(page, 'Connect ChatGPT').click();
      const dialog = page.getByRole('dialog', { name: 'Connect ChatGPT' });
      const field = dialog.getByLabel('2. Paste the key here');
      check('Avainkenttä peittää merkit', (await field.getAttribute('type')) === 'password');
      check('Ohje vie OpenAI:n omalle avainsivulle', (await dialog.getByRole('link', { name: 'Open OpenAI' }).getAttribute('href')) === 'https://platform.openai.com/api-keys');
      await page.waitForTimeout(300);
      await shot('yhdistaminen-1440');
      await pasteKey(page, 'gpt', KEYS.claude);
      check('Toisen yrityksen avain hylätään', await sees(dialog.getByText('OpenAI doesn’t accept your key')));
      await pasteKey(page, 'gpt', 'sk-proj-vaara-avain-000000');
      check('Väärä avain hylätään', await sees(dialog.getByText('OpenAI doesn’t accept your key')));
      await pasteKey(page, 'gpt');
      check('Oikea avain yhdistyy', (await sees(page.getByText('ChatGPT connected', { exact: true }))) && (await sees(railButton(page, 'Chat with ChatGPT'))));
      check('Chat vaihtuu yhdistettyyn tekoälyyn', await sees(page.getByRole('button', { name: /Selected: GPT-6\.2 Sol/ })));

      const cookies = await context.cookies();
      const cookie = cookies.find((c) => c.name === 'connect_key_gpt');
      check('Avain on HttpOnly-evästeessä salattuna', cookies.length === 1 && cookie?.httpOnly === true && !cookie.value.includes('testiavain'));
      const stored = await page.evaluate(async () => {
        const dump = [JSON.stringify(localStorage), JSON.stringify(sessionStorage), document.cookie, document.documentElement.outerHTML];
        for (const { name } of await indexedDB.databases()) {
          const db = await new Promise((r) => { const q = indexedDB.open(name); q.onsuccess = () => r(q.result); });
          for (const store of db.objectStoreNames) {
            dump.push(JSON.stringify(await new Promise((r) => { const q = db.transaction(store).objectStore(store).getAll(); q.onsuccess = () => r(q.result); })));
          }
          db.close();
        }
        return dump.join('');
      });
      check('Avain ei ole selaimen muistissa eikä sivulla', !stored.includes('testiavain'));

      await railButton(page, 'Connect Gemini').click();
      await pasteKey(page, 'gemini');
      check('Toisen voi yhdistää rinnalle', (await sees(railButton(page, 'Chat with Gemini'))) && (await sees(page.getByRole('button', { name: /Selected: Gemini 4 Pro/ }))));
      await page.waitForTimeout(500);
      await page.reload();
      check('Yhteydet säilyvät latauksen jälkeen', (await sees(railButton(page, 'Chat with ChatGPT'))) && (await sees(railButton(page, 'Chat with Gemini'))) && (await sees(railButton(page, 'Connect Claude'))));

      await button(page, 'Gemini connected. Open connection details').click();
      const details = page.getByRole('dialog', { name: 'Gemini is connected' });
      check('Avaimesta näkyy vain loppu', (await sees(details.getByText('ends in 9012'))) && !(await page.content()).includes('Testiavain'));
      await button(details, 'Disconnect Gemini').click();
      check('Yhden irrottaminen ei koske muita', (await sees(page.getByText('Gemini disconnected'))) && (await sees(railButton(page, 'Chat with ChatGPT'))));
      check('Eväste poistuu', (await context.cookies()).map((c) => c.name).join() === 'connect_key_gpt');
    },
  },

  'Tekoälyn vaihto logosta': {
    async run({ page, mock, check, base }) {
      await openConnected(page, base);
      await ask(page, 'LOGO-1 hei');
      await settled(page);
      await railButton(page, 'Chat with Gemini').click();
      check('Aloitettu keskustelu jää talteen ja uusi avautuu', (await sees(page.getByText('What do you want to ask?'))) && (await sees(page.getByRole('list', { name: 'Chats' }).getByText('LOGO-1 hei'))));
      check('Kohdistin on heti viestikentässä', await page.waitForFunction(() => document.activeElement?.tagName === 'TEXTAREA', null, { timeout: 2000 }).then(() => true, () => false));
      await railButton(page, 'Chat with ChatGPT').click();
      check('Tyhjässä chatissa vaihtuu vain tekoäly', (await sees(page.getByRole('button', { name: /Selected: GPT-6\.2 Sol/ }))) && (await page.getByRole('list', { name: 'Chats' }).getByRole('listitem').count()) === 2);
      await ask(page, 'LOGO-2 hei');
      await settled(page);
      check('Viesti menee valitulle tekoälylle', findRequest(mock, 'LOGO-2').ai === 'gpt' && findRequest(mock, 'LOGO-2').messages.length === 1);
      await railButton(page, 'Chat with ChatGPT').click();
      check('Saman logon painaminen ei hylkää keskustelua', await sees(page.getByRole('article')));
    },
  },

  'Chat, striimaus ja paikallinen tallennus': {
    async run({ page, mock, check, base }) {
      await page.goto(base);
      await ask(page, 'What is the capital of Finland?');
      check('Ilman yhteyttä avautuu yhdistäminen', await sees(page.getByRole('dialog', { name: 'Connect Claude' })));
      await pasteKey(page, 'claude');
      await sees(railButton(page, 'Chat with Claude'));
      check('Kirjoitettu viesti säilyy yhdistämisen yli', (await composer(page).inputValue()) === 'What is the capital of Finland?');
      await button(page, 'Send message').click();
      const answer = page.getByRole('article').last();
      await answer.locator('.answer').waitFor();
      const early = (await answer.locator('.answer').innerText()).length;
      check('Pysäytyspainike näkyy vastauksen aikana', await sees(button(page, 'Stop answer')));
      await settled(page);
      check('Vastaus kasvaa reaaliajassa', early > 0 && (await answer.locator('.answer').innerText()).length > early);
      check('Vastanneen mallin nimi näkyy', await sees(answer.getByText('Claude Sonnet 5.6', { exact: true })));
      check('Aika ja tokenit näkyvät', /\d\.\d s · 42 tokens/.test(await answer.innerText()));
      await ask(page, 'What about Sweden?');
      await page.getByRole('article').nth(1).waitFor();
      await settled(page.getByRole('article').nth(1));
      check('Historia lähtee mukana', findRequest(mock, 'What about Sweden?').messages.length === 3);
      await page.waitForTimeout(500);
      await page.reload();
      check('Keskustelu säilyy uudelleenlatauksessa', (await sees(page.getByRole('article').nth(1))) && (await page.getByRole('article').count()) === 2);

      const list = page.getByRole('list', { name: 'Chats' });
      check('Nimi tulee ensimmäisestä viestistä', await sees(list.getByText('What is the capital of Finland?')));
      await list.getByRole('listitem').first().hover();
      await list.getByRole('button', { name: /^Actions/ }).first().click();
      await button(page, 'Rename').click();
      await page.getByLabel('Name', { exact: true }).fill('Capitals');
      await button(page, 'Save name').click();
      check('Nimeäminen toimii', await sees(list.getByText('Capitals')));

      await button(page, 'New chat').first().click();
      check('Uusi keskustelu avautuu tyhjänä', await sees(page.getByText('What do you want to ask?')));
      await list.getByText('Capitals').click();
      check('Vanha keskustelu avautuu', (await sees(page.getByRole('article').nth(1))));
      await list.getByRole('button', { name: 'Actions: Capitals' }).click();
      await button(page, 'Delete').click();
      await button(page, 'Delete chat').click();
      check('Yksittäinen poisto toimii', await gone(list.getByText('Capitals')));

      await ask(page, 'Another topic');
      await settled(page);
      await button(page, 'Delete all chats').click();
      await button(page, 'Delete all').click();
      await gone(list.getByText('Another topic'));
      await page.waitForTimeout(500);
      await page.reload();
      await page.getByText('What do you want to ask?').waitFor();
      check('Kaikkien poisto säilyy latauksen jälkeen', (await list.getByText('Another topic').count()) === 0);

      // Ennen käännöstä tallennettu tyhjä keskustelu ja oikea keskustelu
      await page.evaluate(async () => {
        const db = await new Promise((r) => { const q = indexedDB.open('connect'); q.onsuccess = () => r(q.result); });
        const store = db.transaction('chats', 'readwrite').objectStore('chats');
        const all = await new Promise((r) => { const q = store.getAll(); q.onsuccess = () => r(q.result); });
        for (const chat of all) store.put({ ...chat, title: 'Uusi keskustelu' });
        const old = { id: 'm2', role: 'assistant', model: 'openrouter/auto', actualModel: 'openai/gpt-5.9-sol-20260901', content: 'Vanha vastaus', status: 'done', error: null, startedAt: 1, ms: 900, cost: 0.0012 };
        const failed = { ...old, id: 'm3', actualModel: null, content: '', status: 'error', error: { code: 'key_limit' } };
        store.put({ ...all[0], id: 'vanha', title: 'Vanha aihe', model: '~anthropic/claude-sonnet-latest', messages: [{ id: 'm1', role: 'user', content: 'Moi', createdAt: 1 }, old, failed] });
        await new Promise((r) => (store.transaction.oncomplete = r));
        db.close();
      });
      await page.reload();
      check('Suomenkielisen version keskustelut säilyvät', (await sees(list.getByText('Vanha aihe'))) && (await sees(list.getByText('New chat'))) && (await list.getByText('Uusi keskustelu').count()) === 0);
      await list.getByText('Vanha aihe').click();
      check('OpenRouterin aikainen vastaus näkyy siististi', (await sees(page.getByText('GPT-5.9 Sol', { exact: true }))) && (await sees(page.getByText('Vanha vastaus'))) && (await sees(page.getByRole('alert'))));
      await ask(page, 'VANHA jatko');
      await settled(page);
      check('Vanhaa keskustelua voi jatkaa', findRequest(mock, 'VANHA jatko').model === 'claude-sonnet-5-6' && findRequest(mock, 'VANHA jatko').messages.length === 3);
    },
  },

  'Grok, Mistral ja DeepSeek': {
    async run({ page, context, mock, check, base, shot }) {
      await page.goto(base);
      const cases = [
        { ai: 'grok', wrong: 'xai-vaara-avain-0000000000', model: 'Grok 4.7', company: 'xAI', path: '/v1/responses', keys: 'https://console.x.ai', billing: 'https://console.x.ai' },
        { ai: 'mistral', wrong: 'VaaraAvainVaaraAvainVaaraAvain00', model: 'Mistral Large', company: 'Mistral', keys: 'https://console.mistral.ai/api-keys', billing: 'https://admin.mistral.ai/organization/billing' },
        { ai: 'deepseek', wrong: 'sk-ffffffffffffffffffffffffffffffff', model: 'DeepSeek V4 Pro', company: 'DeepSeek', keys: 'https://platform.deepseek.com/api_keys', billing: 'https://platform.deepseek.com/top_up' },
      ];
      for (const { ai, wrong, model, company, keys, billing } of cases) {
        const name = NAMES[ai];
        await railButton(page, `Connect ${name}`).click();
        const dialog = page.getByRole('dialog', { name: `Connect ${name}` });
        check(`${name}: ohje vie oikealle avainsivulle`, (await dialog.getByRole('link', { name: `Open ${company}` }).getAttribute('href')) === keys);
        if (ai === 'mistral') {
          await page.waitForTimeout(300);
          await shot('yhdistaminen-mistral-1440');
        }
        await pasteKey(page, ai, KEYS.claude);
        check(`${name}: toisen yrityksen avainta ei lähetetä`, await sees(dialog.getByText(`${company} doesn’t accept your key`)));
        await pasteKey(page, ai, wrong);
        await page.waitForTimeout(300);
        check(`${name}: väärä avain hylätään`, await sees(dialog.getByText(`${company} doesn’t accept your key`)));
        await pasteKey(page, ai);
        check(`${name}: yhdistyy ja valitsee mallin ${model}`, (await sees(railButton(page, `Chat with ${name}`))) && (await sees(page.getByRole('button', { name: new RegExp(`Selected: ${model}$`) }))));

        await ask(page, `UUSI-${ai} hei`);
        await settled(page);
        const answer = page.getByRole('article').last();
        check(`${name}: vastaus, malli ja tokenit näkyvät`, (await answer.innerText()).includes('Helsinki is the capital') && (await sees(answer.getByText(model, { exact: true }))) && /42 tokens/.test(await answer.innerText()));
        check(`${name}: mietintää ei näytetä vastauksena`, !(await answer.innerText()).includes('MIETINTÄ'));
        await ask(page, `UUSI-${ai} jatko`);
        await page.getByRole('article').nth(1).waitFor();
        await settled(page.getByRole('article').nth(1));
        check(`${name}: historia lähtee mukana oikealle yritykselle`, findRequest(mock, `UUSI-${ai} jatko`).ai === ai && findRequest(mock, `UUSI-${ai} jatko`).messages.length === 3);

        await button(page, 'New chat').first().click();
        await ask(page, 'Kokeilu [saldo]');
        check(`${name}: puuttuva saldo kerrotaan ja linkki vie maksusivulle`, (await sees(page.getByRole('alert').getByText(`Your ${company} account has no credits`))) && (await page.getByRole('link', { name: `Open ${company} billing` }).getAttribute('href')) === billing);
        await button(page, 'New chat').first().click();
        await ask(page, 'Kokeilu [kesken]');
        const text = ai === 'deepseek' ? 'This model isn’t available right now' : 'There’s a temporary problem with the service';
        check(`${name}: kesken jäänyt vastaus säilyy ja syy kerrotaan`, (await sees(page.getByRole('alert').getByText(text))) && (await page.locator('.answer').innerText()).startsWith('Answer from'));
        await button(page, 'New chat').first().click();
      }
      check('Avaimet ovat HttpOnly-evästeissä', (await context.cookies()).filter((c) => c.httpOnly).map((c) => c.name).sort().join() === 'connect_key_deepseek,connect_key_grok,connect_key_mistral');

      await railButton(page, 'Chat with Mistral').click();
      await page.locator('header').getByRole('button', { name: /Change the active chat’s model/ }).click();
      const picker = page.getByRole('dialog', { name: 'Choose a model' });
      const rows = picker.locator('.overflow-y-auto button[aria-pressed]');
      const names = async () => (await rows.allInnerTexts()).map((t) => t.split('\n')[0]).join();
      check('Mistralin rinnakkaisnimet, poistuneet ja muut kuin keskustelumallit jäävät pois', (await names()) === 'Mistral Large,Mistral Small');
      await page.waitForTimeout(300);
      await shot('mallivalikko-mistral-1440');
      await button(picker, 'Grok').click();
      check('Grokin kuvamallit jäävät pois, uusin ensin', (await names()) === 'Grok 4.7,Grok 4.5,Grok 4.20 Non Reasoning');
      await page.keyboard.press('Escape');

      await button(page, 'Compare').click();
      const slots = page.getByRole('list', { name: 'Models to compare' });
      check('Vertailu ehdottaa yhdistettyjä tekoälyjä', (await slots.getByRole('button', { name: /^Change model/ }).allInnerTexts()).join() === 'Grok 4.7,Mistral Large,DeepSeek V4 Pro');
      await page.getByRole('textbox', { name: 'Type a question for all models' }).fill('UUSI-vertailu');
      await button(page, 'Ask all').click();
      const columns = page.locator('section[aria-label^="Answer "]');
      for (const i of [0, 1, 2]) await settled(columns.nth(i));
      await button(page, 'Combine the best answers').click();
      await button(page, 'Copy combined answer').waitFor();
      const merge = mock.requests.at(-1);
      check('Yhdistäminen toimii uusilla tekoälyillä', merge.ai === 'grok' && /careful editor/.test(merge.system) && (merge.messages[0].content.match(/<answer /g) ?? []).length === 3);
      await shot('vertailu-uudet-1440');
    },
  },

  'Mallivalikko': {
    async run({ page, check, base, shot }) {
      await openConnected(page, base, ['claude', 'gemini']);
      const trigger = page.locator('header').getByRole('button', { name: /Change the active chat’s model/ });
      await trigger.click();
      const dialog = page.getByRole('dialog', { name: 'Choose a model' });
      const rows = dialog.locator('.overflow-y-auto button[aria-pressed]');
      check('Clauden mallit, uusin ensin', (await rows.allInnerTexts()).map((t) => t.split('\n')[0]).join() === 'Claude Sonnet 5.6,Claude Opus 5.6,Claude Haiku 5.5,Claude Opus 4.8');
      check('Muisti näkyy', (await rows.first().innerText()).includes('Reads up to 1M tokens'));
      await page.waitForTimeout(300);
      await shot('mallivalikko-1440');
      check('Kaikki kuusi välilehteä näkyvät', await tabsFit(dialog));
      await button(dialog, 'Gemini').click();
      check('Vain keskustelumallit näytetään', (await rows.count()) === 3);
      await dialog.getByLabel('Search models').fill('flash');
      check('Haku löytää mallit', await page.waitForFunction(() => document.querySelectorAll('dialog .overflow-y-auto button[aria-pressed]').length === 2).then(() => true, () => false));
      await button(dialog, 'Claude').click();
      const refreshed = page.waitForResponse((r) => r.url().endsWith('/api/models/claude'));
      await button(dialog, 'Refresh list').click();
      check('Listan voi päivittää', (await refreshed).ok());
      await rows.nth(1).click();
      check('Valinta vaihtuu yläpalkkiin', (await trigger.innerText()).includes('Claude Opus 5.6'));
      await trigger.click();
      await button(dialog, 'ChatGPT').click();
      await button(dialog, 'Connect ChatGPT').click();
      check('Yhdistämättömän voi yhdistää suoraan valikosta', await sees(page.getByRole('dialog', { name: 'Connect ChatGPT' })));
      await page.keyboard.press('Escape');
      await trigger.click();
      await page.keyboard.press('Escape');
      check('Valikko sulkeutuu Esc-näppäimellä', await gone(dialog));
    },
  },

  'Kolme chattia rinnakkain': {
    async run({ page, mock, check, base, shot }) {
      await openConnected(page, base);
      const panels = page.locator('main section');
      await button(page, 'Open side by side').click();
      await button(page, 'Open side by side').click();
      await panels.nth(2).waitFor();
      check('Kolme paneelia aukeaa, jokaiselle eri tekoäly', (await panels.count()) === 3);
      await ask(panels.nth(0), 'RIN-A kerro kissoista [pitka]');
      await ask(panels.nth(1), 'RIN-B kerro koirista [keski]');
      await ask(panels.nth(2), 'RIN-C kerro linnuista [pitka]');
      await page.waitForTimeout(400);
      const streaming = await button(page, 'Stop answer').count();
      check('Kaikki kolme vastaavat yhtä aikaa', streaming === 3);
      const models = ['RIN-A', 'RIN-B', 'RIN-C'].map((t) => findRequest(mock, t).model);
      check(`Jokaisella oma malli: ${models.join(', ')}`, /claude/.test(models[0]) && /gpt/.test(models[1]) && /gemini/.test(models[2]));
      await button(panels.nth(0), 'Stop answer').click();
      check('Pysäytys kerrotaan', await sees(panels.nth(0).getByText('You stopped the answer here.')));
      const before = (await panels.nth(2).locator('.answer').innerText()).length;
      await page.waitForTimeout(500);
      const after = (await panels.nth(2).locator('.answer').innerText()).length;
      check('Muut jatkavat, kun yksi pysäytetään', after > before);
      check('Pysäytys katkaisee pyynnön myös yritykselle', findRequest(mock, 'RIN-A').aborted === true && !findRequest(mock, 'RIN-C').aborted);
      await settled(panels.nth(1));
      await shot('rinnakkain-1440');
      await ask(panels.nth(1), 'RIN-B2 jatko');
      await page.waitForTimeout(300);
      check('Historiat pysyvät erillään', findRequest(mock, 'RIN-B2').messages.every((m) => !m.content.includes('RIN-A')));
      await button(panels.nth(2), 'Close panel. The chat is kept.').click();
      check('Paneelin voi sulkea', (await panels.count()) === 2);
      await button(page, 'Open side by side').click();
      check('Uuden voi avata rinnalle', (await panels.count()) === 3);
      await page.waitForTimeout(500);
      await page.reload();
      await panels.nth(2).waitFor();
      check('Paneelit palautuvat latauksen jälkeen', (await panels.count()) === 3);
    },
  },

  'Vertailu ja yhdistäminen': {
    async run({ page, context, mock, check, base, shot }) {
      await context.grantPermissions(['clipboard-read', 'clipboard-write']);
      await openConnected(page, base);
      await button(page, 'Compare').click();
      const slots = page.getByRole('list', { name: 'Models to compare' });
      await slots.getByRole('listitem').nth(2).waitFor();
      check('Lomakkeella on kolme mallia', (await slots.getByRole('button', { name: /^Change model/ }).count()) === 3);
      await button(slots, 'Remove model from comparison').first().click();
      check('Malleja voi olla kaksi', (await slots.getByRole('button', { name: /^Change model/ }).count()) === 2 && (await button(slots, 'Remove model from comparison').count()) === 0);
      await button(slots, 'Add model').click();
      await slots.getByRole('button', { name: /^Change model 3/ }).click();
      await page.getByRole('dialog').getByLabel('Search models').fill('claude opus');
      await page.getByRole('dialog').getByRole('button', { name: /Claude Opus 5\.6/ }).click();
      await shot('vertailu-lomake-1440');
      await page.getByRole('textbox', { name: 'Type a question for all models' }).fill('CMP what is the capital of Finland?');
      await button(page, 'Ask all').click();
      const columns = page.locator('section[aria-label^="Answer "]');
      await columns.nth(2).locator('.answer').waitFor();
      check('Vastaukset tulevat vierekkäin', (await columns.count()) === 3 && (await columns.nth(0).boundingBox()).y === (await columns.nth(2).boundingBox()).y);
      check('Yhdistäminen odottaa vastauksia', await button(page, 'Combine the best answers').isDisabled());
      await button(page, 'Stop answer 2').click();
      check('Yhden voi keskeyttää', await sees(columns.nth(1).getByText('You stopped the answer here.')));
      await settled(columns.nth(0));
      await settled(columns.nth(2));
      check('Muut vastaavat loppuun', (await columns.nth(2).innerText()).includes('the Gulf of Finland'));
      check('Vastausajat näkyvät', /\d\.\d s/.test(await columns.nth(0).innerText()));
      await columns.nth(1).getByLabel('Include').uncheck();
      check('Vastauksen voi jättää pois', await sees(page.getByText('Combines 2 answers')));
      await button(page, 'Combine the best answers').click();
      const merged = page.locator('section[aria-label="Combined answer"]');
      await button(merged, 'Copy combined answer').waitFor();
      check('Yhdistetty vastaus näkyy omana tuloksena', (await merged.innerText()).includes('Disagreements'));
      const request = mock.requests.find((r) => r.system && r.messages[0].content.includes('CMP what'));
      check('Yhdistäjä saa vain valitut vastaukset', (request.messages[0].content.match(/<answer /g) ?? []).length === 2 && /same language as the user's question/.test(request.system));
      await button(merged, 'Copy combined answer').click();
      await sees(merged.getByText('Copied'));
      check('Kopiointi toimii', (await page.evaluate(() => navigator.clipboard.readText())).startsWith('The **capital** of Finland'));
      await shot('vertailu-1440');
      await page.waitForTimeout(500);
      await page.reload();
      check('Vertailu säilyy latauksen jälkeen', await sees(merged.getByText('Disagreements')));
    },
  },

  'Virheilmoitukset': {
    async run({ page, context, mock, check, base, shot }) {
      await openConnected(page, base);
      const cases = [
        ['Claude', 'saldo', 'Your Anthropic account has no credits'],
        ['Claude', 'kuluraja', 'You’ve reached your Anthropic spending limit'],
        ['Claude', 'ruuhka', 'The wait is about 12 seconds'],
        ['Claude', 'poissa', 'This model isn’t available right now'],
        ['Claude', 'kesken', 'This model isn’t available right now'],
        ['Claude', 'esto', 'The model won’t answer this message'],
        ['ChatGPT', 'saldo', 'Your OpenAI account has no credits'],
        ['ChatGPT', 'kielto', 'Your key can’t use this model'],
        ['ChatGPT', 'pitkahistoria', 'This chat is too long for the model'],
        ['ChatGPT', 'kesken', 'There’s a temporary problem with the service'],
        ['ChatGPT', 'katko', 'The answer was cut off'],
        ['Gemini', 'saldo', 'Your Google account has no credits'],
        ['Gemini', 'ruuhka', 'The wait is about 12 seconds'],
        ['Gemini', 'kesken', 'This model isn’t available right now'],
      ];
      for (const [name, trigger, text] of cases) {
        await button(page, 'New chat').first().click();
        await railButton(page, `Chat with ${name}`).click();
        await ask(page, `Kokeilu [${trigger}]`);
        check(`${name} ${trigger}: "${text}"`, await sees(page.getByRole('alert').getByText(text)));
        if (name === 'Claude' && trigger === 'saldo') {
          check('Saldo-ohje vie Anthropicin sivulle', (await page.getByRole('link', { name: 'Open Anthropic billing' }).getAttribute('href')) === 'https://platform.claude.com/spending/billing');
          await shot('virhe-1440');
        }
        if (trigger === 'kesken' || trigger === 'katko') check(`${name} ${trigger}: jo tullut teksti säilyy`, (await page.locator('.answer').innerText()).startsWith('Answer from'));
      }
      const count = () => mock.requests.filter((r) => r.messages.at(-1).content === 'Kokeilu [kesken]').length;
      const before = count();
      await button(page.getByRole('alert'), 'Try again').click();
      await page.waitForTimeout(700);
      check('Yritä uudelleen lähettää pyynnön', (await sees(page.getByRole('alert'))) && count() === before + 1);

      await button(page, 'New chat').first().click();
      await railButton(page, 'Chat with Claude').click();
      await ask(page, 'Varamalli [vara]');
      await settled(page);
      check('Varamallin vastaus kerrotaan', (await sees(page.getByText('Claude Sonnet 5', { exact: true }))) && (await sees(page.getByText('instead of Claude Sonnet 5.6'))));

      await button(page, 'New chat').first().click();
      await context.setOffline(true);
      await ask(page, 'Ilman verkkoa');
      check('Verkkokatko', await sees(page.getByRole('alert').getByText('You’re offline')));
      await context.setOffline(false);
      await button(page.getByRole('alert'), 'Try again').click();
      await settled(page);
      check('Verkon palattua sama viesti onnistuu', true);

      await ask(page, 'Poistettu avain [avain]');
      check('Avain, jota ei enää hyväksytä', await sees(page.getByRole('alert').getByText('Anthropic doesn’t accept your key')));
      check('Logo ja yläpalkki pyytävät yhdistämään uudelleen', (await sees(railButton(page, 'Reconnect Claude'))) && (await sees(button(page.locator('header'), 'Reconnect Claude'))) && (await sees(railButton(page, 'Chat with ChatGPT'))));
      await button(page.getByRole('alert'), 'Connect Claude').click();
      await pasteKey(page, 'claude');
      check('Uudelleen yhdistäminen onnistuu ja keskustelu säilyy', (await sees(railButton(page, 'Chat with Claude'))) && (await sees(page.getByText('Ilman verkkoa').last())));

      await context.clearCookies();
      await ask(page, 'Eväste poistettu');
      check('Kadonnut yhteys kerrotaan', await sees(page.getByRole('alert').getByText('Claude isn’t connected')));
      check('Logo näyttää, ettei yhteyttä ole', await sees(railButton(page, 'Connect Claude')));
    },
  },

  'Puhe': {
    async run({ page, check, base }) {
      await page.addInitScript(() => {
        window.__voices = [{ lang: 'de-DE', name: 'Deutsch', localService: true }];
        window.__spoken = [];
        const synth = Object.assign(new EventTarget(), {
          current: null,
          getVoices: () => window.__voices,
          speak(u) { window.__spoken.push({ text: u.text, lang: u.lang, voice: u.voice?.name }); this.current = setTimeout(() => u.onend?.(), window.__speed ?? 300); },
          cancel() { clearTimeout(this.current); },
        });
        Object.defineProperty(window, 'speechSynthesis', { value: synth });
        window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
        delete window.SpeechRecognition;
        delete window.webkitSpeechRecognition;
      });
      await openConnected(page, base);
      await button(page, 'Dictate message').click();
      check('Puuttuva puheentunnistus kerrotaan', await sees(page.getByText('Your browser doesn’t support speech recognition')));

      await page.evaluate(() => {
        window.webkitSpeechRecognition = class {
          start() {
            window.__mic = this;
            if (window.__deny) setTimeout(() => { this.onerror({ error: 'not-allowed' }); this.onend(); }, 50);
          }
          stop() { setTimeout(() => this.onend(), 20); }
          abort() {}
        };
        window.__deny = true;
      });
      await button(page, 'Dictate message').click();
      check('Estetty mikrofoni kerrotaan', await sees(page.getByText('Microphone access is blocked')));
      await page.evaluate(() => (window.__deny = false));
      await composer(page).fill('Hi!');
      await button(page, 'Dictate message').click();
      check('Kuuntelu näkyy', await sees(page.getByText('Listening, speak now')));
      check('Sanelu käyttää selaimen kieltä', (await page.evaluate(() => window.__mic.lang)) === 'en-US');
      await page.evaluate(() => window.__mic.onresult({ results: [{ isFinal: false, 0: { transcript: 'what is' } }] }));
      await page.evaluate(() => window.__mic.onresult({ results: [{ isFinal: true, 0: { transcript: 'what is the capital of Finland' } }] }));
      check('Puhe tulee viestikenttään ennen lähetystä', (await composer(page).inputValue()) === 'Hi! what is the capital of Finland');
      await button(page, 'Stop dictation').click();
      await sees(button(page, 'Dictate message'));
      await composer(page).press('End');
      await composer(page).pressSequentially('?');
      check('Tekstiä voi muokata', (await composer(page).inputValue()).endsWith('Finland?'));
      await button(page, 'Send message').click();
      await settled(page);

      await button(page, 'Listen').click();
      check('Puuttuva ääni kerrotaan', await sees(page.getByText('Your device has no voice for English')));
      await page.evaluate(() => { window.__voices.push({ lang: 'en-US', name: 'English', localService: true }); window.__speed = 60000; });
      await button(page, 'Listen').click();
      await button(page, 'Pause').click();
      const first = await page.evaluate(() => window.__spoken.length);
      await button(page, 'Resume').click();
      const spoken = await page.evaluate(() => window.__spoken);
      check('Toisto valitsee äänen vastauksen kielen mukaan', spoken[0].voice === 'English' && spoken[0].lang === 'en-US');
      check('Jatka alkaa samasta virkkeestä', spoken.length === first + 1 && spoken.at(-1).text === spoken[0].text);
      await button(page, 'Stop').click();
      check('Lopeta palauttaa Kuuntele-painikkeen', await sees(button(page, 'Listen')));
      await page.evaluate(() => { window.__spoken.length = 0; window.__speed = 20; });
      await button(page, 'Listen').click();
      await page.waitForTimeout(600);
      const all = (await page.evaluate(() => window.__spoken.map((s) => s.text))).join(' ');
      check('Koko vastaus luetaan loppuun', all.includes('the Gulf of Finland') && (await sees(button(page, 'Listen'))));
    },
  },

  'Vastauksen turvallinen näyttäminen': {
    async run({ page, check, base, shot }) {
      await openConnected(page, base);
      await ask(page, 'Näytä muotoilu [md]');
      await settled(page);
      check('Otsikot, koodi ja taulukot muotoillaan', (await page.locator('.answer h1').count()) === 1 && (await page.locator('.answer pre code').count()) === 1 && (await page.locator('.answer table').count()) === 1);
      check('Vastauksen HTML ei suoritu', (await page.evaluate(() => window.__xss)) === undefined && (await page.locator('.answer script, .answer img').count()) === 0);
      await shot('muotoilu-1440');
    },
  },

  'Puhelin 375 px': {
    ...PHONE,
    async run({ page, check, base, shot }) {
      await page.goto(base);
      await page.getByText('What do you want to ask?').waitFor();
      check('Aloitus ja logopalkki mahtuvat ruudulle', (await overflow(page)) <= 0 && (await sees(railButton(page, 'Connect Gemini'))));
      await shot('aloitus-375');
      const size = page.viewportSize();
      await page.setViewportSize({ width: size.width, height: 420 });
      await railButton(page, 'Connect DeepSeek').click();
      check('Matalalla ruudulla logopalkkia voi vierittää', await sees(page.getByRole('dialog', { name: 'Connect DeepSeek' })));
      await button(page, 'Close').click();
      await page.setViewportSize(size);
      await railButton(page, 'Connect Claude').click();
      await page.waitForTimeout(350);
      check('Yhdistämisikkuna mahtuu', (await overflow(page)) <= 0);
      await shot('yhdistaminen-375');
      await openConnected(page, base);
      await ask(page, 'Kerro Helsingistä [md]');
      await settled(page);
      check('Vastaus, koodi ja taulukko mahtuvat', (await overflow(page)) <= 0);
      await shot('chat-375');
      await button(page, 'Open menu').click();
      await sees(button(page, 'New chat'));
      await page.waitForTimeout(300);
      await shot('valikko-375');
      await button(page, 'New chat').first().click();
      await button(page, 'Open side by side').click();
      await button(page, 'Open side by side').click();
      const tabs = page.getByRole('group', { name: 'Open chats' }).getByRole('button');
      check('Chatit vaihtuvat välilehdistä', (await tabs.count()) === 3);
      await tabs.nth(0).click();
      const panel = page.locator('main section:visible');
      await ask(panel, 'PUH-1 [pitka]');
      await tabs.nth(1).click();
      check('Yksi chat näkyy kerrallaan', (await panel.count()) === 1);
      await ask(panel, 'PUH-2 toinen');
      await settled(panel);
      await tabs.nth(0).click();
      check('Taustalla oleva chat jatkaa vastaamista', (await panel.locator('.answer').innerText()).length > 200);
      await shot('rinnakkain-375');
      await button(panel, 'Stop answer').click();
      await page.locator('header').getByRole('button', { name: /Change the active chat’s model/ }).click();
      await page.getByRole('dialog', { name: 'Choose a model' }).waitFor();
      await page.waitForTimeout(350);
      check('Mallivalikko mahtuu', (await overflow(page)) <= 0);
      await shot('mallivalikko-375');
      check('Kaikki kuusi välilehteä näkyvät', await tabsFit(page.getByRole('dialog', { name: 'Choose a model' })));
      await button(page, 'Close').click();
      await button(page, 'Open menu').click();
      await button(page, 'Compare').click();
      await button(page, 'New comparison').click();
      await page.getByRole('textbox', { name: 'Type a question for all models' }).fill('PHONE what is the capital of Finland?');
      await shot('vertailu-lomake-375');
      await button(page, 'Ask all').click();
      const columns = page.locator('section[aria-label^="Answer "]');
      for (const i of [0, 1, 2]) await settled(columns.nth(i));
      await button(page, 'Combine the best answers').click();
      await button(page, 'Copy combined answer').waitFor();
      check('Vertailu mahtuu ruudulle', (await overflow(page)) <= 0);
      await page.waitForTimeout(500);
      await shot('vertailu-375');
    },
  },

  'Teema ja 1440 px': {
    async run({ page, check, base, shot }) {
      await openConnected(page, base);
      const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
      const dark = await background();
      check('Nimi on Connect AI', (await page.title()).startsWith('Connect AI') && (await page.getByText('Connect AI', { exact: true }).filter({ visible: true }).count()) === 1);
      check('Tumma on oletus', dark === 'rgb(15, 18, 24)');
      await ask(page, 'What is the capital of Finland?');
      await settled(page);
      await page.waitForTimeout(4000);
      await shot('chat-1440');
      await button(page, 'Light theme').click();
      check('Vaalea vaihtuu', (await background()) !== dark);
      await page.reload();
      await page.getByRole('article').waitFor();
      check('Valinta säilyy', (await background()) === 'rgb(247, 248, 250)');
      await page.waitForTimeout(300);
      await shot('chat-vaalea-1440');
      check('Sivu mahtuu leveyteen', (await overflow(page)) <= 0);
    },
  },
};
