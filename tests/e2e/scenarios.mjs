const PHONE = { viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 };

const composer = (scope) => scope.getByRole('textbox', { name: 'Kirjoita viesti' });
const button = (scope, name, exact = true) => scope.getByRole('button', { name, exact });
const sees = (locator, timeout = 8000) => locator.first().waitFor({ state: 'visible', timeout }).then(() => true, () => false);
const gone = (locator, timeout = 5000) => locator.first().waitFor({ state: 'hidden', timeout }).then(() => true, () => false);

/** Yhdistää tilin painikkeista kuten käyttäjä. */
async function connect(page, base) {
  await page.goto(base);
  await page.getByRole('button', { name: /^Yhdistä( OpenRouter)?$/ }).first().click();
  await page.getByRole('link', { name: 'Yhdistä OpenRouter' }).click();
  await page.click('#ok');
  await page.getByText('OpenRouter on yhdistetty').waitFor();
}
async function ask(scope, text) {
  await composer(scope).fill(text);
  await button(scope, 'Lähetä viesti').click();
}
const settled = (scope) => button(scope, 'Kuuntele').last().waitFor();
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const findRequest = (mock, text) => mock.requests.find((r) => r.messages.at(-1).content.includes(text));

export const scenarios = {
  'OpenRouter-kirjautuminen (PKCE)': {
    async run({ page, context, mock, check, base }) {
      await connect(page, base);
      const q = mock.lastAuthQuery;
      check('Haaste lähetetään S256-menetelmällä', q.code_challenge_method === 'S256' && q.code_challenge.length === 43);
      check('Osoiterivi siivotaan paluun jälkeen', page.url() === `${base}/`);
      const cookie = (await context.cookies()).find((c) => c.name === 'connect_session');
      check('Avain on HttpOnly-evästeessä salattuna', cookie?.httpOnly === true && !cookie.value.includes('sk-or'));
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
      check('Avain ei ole selaimen muistissa eikä sivulla', !stored.includes('sk-or-v1'));
      await page.getByRole('button', { name: /OpenRouter yhdistetty/ }).click();
      check('Tilin tiedot näkyvät', (await sees(page.getByText('OpenRouter-kirjautumisella'))) && (await sees(page.getByText('8,50 $').last())));
      await button(page, 'Irrota tili').click();
      check('Tilin irrottaminen toimii', await sees(page.getByText('Tili on irrotettu tästä sovelluksesta')));
      check('Eväste poistuu', !(await context.cookies()).some((c) => c.name === 'connect_session'));
      await page.goto(`${base}/api/auth/login`);
      await page.click('#no');
      check('Luvan kieltäminen kerrotaan', await sees(page.getByText('Yhdistäminen peruttiin')));
      await page.goto(`${base}/api/auth/callback?code=x&state=y`);
      check('Vanha paluuosoite ei kelpaa', await sees(page.getByText('Kirjautuminen vanheni')));
    },
  },

  'Oma API-avain': {
    async run({ page, check, base }) {
      await page.goto(base);
      await button(page.locator('header'), 'Yhdistä OpenRouter').click();
      await button(page, 'Yhdistä omalla API-avaimella').click();
      const field = page.getByLabel('OpenRouter API-avain');
      check('Avainkenttä peittää merkit', (await field.getAttribute('type')) === 'password');
      await field.fill('sk-or-v1-vaaraavain999');
      await button(page, 'Yhdistä avaimella').click();
      check('Väärä avain hylätään selkeästi', await sees(page.getByText('API-avain ei kelpaa')));
      await field.fill('sk-or-v1-testiavain1234');
      await button(page, 'Yhdistä avaimella').click();
      check('Oikea avain yhdistyy', await sees(page.getByText('API-avain on yhdistetty')));
      await page.getByRole('button', { name: /OpenRouter yhdistetty/ }).click();
      check('Tapa erottuu kirjautumisesta', await sees(page.getByText('Omalla API-avaimella')));
      check('Avaimesta näkyy vain loppu', (await sees(page.getByText('päättyy 1234'))) && !(await page.content()).includes('testiavain1234'));
    },
  },

  'Chat, striimaus ja paikallinen tallennus': {
    async run({ page, mock, check, base }) {
      await page.goto(base);
      await ask(page, 'Mikä on Suomen pääkaupunki?');
      check('Ilman tiliä avautuu yhdistäminen', await sees(page.getByRole('dialog', { name: 'Yhdistä OpenRouter' })));
      await page.getByRole('link', { name: 'Yhdistä OpenRouter' }).click();
      await page.click('#ok');
      check('Kirjoitettu viesti säilyy kirjautumisen yli', (await composer(page).inputValue()) === 'Mikä on Suomen pääkaupunki?');
      await button(page, 'Lähetä viesti').click();
      const answer = page.getByRole('article').last();
      await answer.locator('.answer').waitFor();
      const early = (await answer.locator('.answer').innerText()).length;
      check('Pysäytyspainike näkyy vastauksen aikana', await sees(button(page, 'Pysäytä vastaus')));
      await settled(page);
      check('Vastaus kasvaa reaaliajassa', early > 0 && (await answer.locator('.answer').innerText()).length > early);
      check('Automaattisen valinnan toteutunut malli näkyy', (await sees(answer.getByText('Claude Haiku 5.5', { exact: true }))) && (await sees(answer.getByText('automaattisesti valittu'))));
      check('Aika ja hinta näkyvät', /\d,\d s · 0,0012 \$/.test(await answer.innerText()));
      await ask(page, 'Entä Ruotsin?');
      await page.getByRole('article').nth(1).waitFor();
      await settled(page.getByRole('article').nth(1));
      check('Historia lähtee mukana', findRequest(mock, 'Entä Ruotsin?').messages.length === 3);
      await page.waitForTimeout(500);
      await page.reload();
      check('Keskustelu säilyy uudelleenlatauksessa', (await sees(page.getByRole('article').nth(1))) && (await page.getByRole('article').count()) === 2);

      const list = page.getByRole('list', { name: 'Keskustelut' });
      check('Nimi tulee ensimmäisestä viestistä', await sees(list.getByText('Mikä on Suomen pääkaupunki?')));
      await list.getByRole('listitem').first().hover();
      await list.getByRole('button', { name: /^Toiminnot/ }).first().click();
      await button(page, 'Nimeä uudelleen').click();
      await page.getByLabel('Nimi', { exact: true }).fill('Pääkaupungit');
      await button(page, 'Tallenna nimi').click();
      check('Nimeäminen toimii', await sees(list.getByText('Pääkaupungit')));

      await button(page, 'Uusi keskustelu').first().click();
      check('Uusi keskustelu avautuu tyhjänä', await sees(page.getByText('Mitä haluat kysyä?')));
      await list.getByText('Pääkaupungit').click();
      check('Vanha keskustelu avautuu', (await sees(page.getByRole('article').nth(1))));
      await list.getByRole('button', { name: 'Toiminnot: Pääkaupungit' }).click();
      await button(page, 'Poista').click();
      await button(page, 'Poista keskustelu').click();
      check('Yksittäinen poisto toimii', await gone(list.getByText('Pääkaupungit')));

      await ask(page, 'Toinen aihe');
      await settled(page);
      await button(page, 'Poista kaikki keskustelut').click();
      await button(page, 'Poista kaikki').click();
      await gone(list.getByText('Toinen aihe'));
      await page.waitForTimeout(500);
      await page.reload();
      await page.getByText('Mitä haluat kysyä?').waitFor();
      check('Kaikkien poisto säilyy latauksen jälkeen', (await list.getByText('Toinen aihe').count()) === 0);
    },
  },

  'Mallivalikko': {
    async run({ page, check, base, shot }) {
      await page.goto(base);
      const trigger = page.locator('header').getByRole('button', { name: /Vaihda aktiivisen chatin mallia/ });
      await trigger.click();
      const dialog = page.getByRole('dialog', { name: 'Valitse malli' });
      check('Automaattinen valinta käyttää tunnistetta openrouter/auto', await sees(dialog.getByText('openrouter/auto', { exact: true })));
      const rows = dialog.locator('button[aria-pressed]:has(.font-mono)');
      const counts = {};
      for (const group of ['Claude', 'GPT', 'Gemini']) {
        await button(dialog, group).click();
        await rows.first().waitFor();
        counts[group] = await rows.count();
      }
      check(`Oikeat mallit OpenRouterista: ${JSON.stringify(counts)}`, Object.values(counts).every((n) => n > 5));
      check('Eräajomalleja ei näytetä', !(await dialog.innerText()).includes(':batch'));
      await button(dialog, 'Claude').click();
      check('Hinta ja muisti näkyvät', /\d,\d\d \$ \/ \d+,\d\d \$/.test(await rows.first().innerText()) && (await rows.first().innerText()).includes('Muisti'));
      await shot('mallivalikko-1440');
      await dialog.getByLabel('Hae mallia').fill('gemini flash');
      await page.waitForTimeout(100);
      const found = await rows.allInnerTexts();
      check('Haku löytää mallit ryhmästä riippumatta', found.length > 0 && found.every((t) => /gemini/i.test(t) && /flash/i.test(t)));
      const refreshed = page.waitForResponse((r) => r.url() === 'https://openrouter.ai/api/v1/models');
      await button(dialog, 'Päivitä lista').click();
      check('Listan voi päivittää', (await refreshed).ok());
      const name = (await rows.first().locator('.truncate').first().innerText()).trim();
      await rows.first().click();
      check('Valinta vaihtuu yläpalkkiin', (await trigger.innerText()).includes(name));
      await page.keyboard.press('Tab');
      await trigger.click();
      await page.keyboard.press('Escape');
      check('Valikko sulkeutuu Esc-näppäimellä', await gone(dialog));
    },
  },

  'Kolme chattia rinnakkain': {
    async run({ page, mock, check, base, shot }) {
      await connect(page, base);
      await page.getByRole('button', { name: /Avaa Claude, GPT ja Gemini rinnakkain/ }).click();
      const panels = page.locator('main section');
      await panels.nth(2).waitFor();
      check('Kolme paneelia aukeaa', (await panels.count()) === 3);
      await ask(panels.nth(0), 'RIN-A kerro kissoista [pitka]');
      await ask(panels.nth(1), 'RIN-B kerro koirista [keski]');
      await ask(panels.nth(2), 'RIN-C kerro linnuista [pitka]');
      await page.waitForTimeout(400);
      const streaming = await button(page, 'Pysäytä vastaus').count();
      check('Kaikki kolme vastaavat yhtä aikaa', streaming === 3);
      const models = ['RIN-A', 'RIN-B', 'RIN-C'].map((t) => findRequest(mock, t).model);
      check(`Jokaisella oma malli: ${models.join(', ')}`, /claude/.test(models[0]) && /gpt/.test(models[1]) && /gemini/.test(models[2]));
      await button(panels.nth(0), 'Pysäytä vastaus').click();
      check('Pysäytys kerrotaan', await sees(panels.nth(0).getByText('Pysäytit vastauksen tähän.')));
      const before = (await panels.nth(2).locator('.answer').innerText()).length;
      await page.waitForTimeout(500);
      const after = (await panels.nth(2).locator('.answer').innerText()).length;
      check('Muut jatkavat, kun yksi pysäytetään', after > before);
      check('Pysäytys katkaisee pyynnön myös OpenRouteriin', findRequest(mock, 'RIN-A').aborted === true && !findRequest(mock, 'RIN-C').aborted);
      await settled(panels.nth(1));
      await shot('rinnakkain-1440');
      await ask(panels.nth(1), 'RIN-B2 jatko');
      await page.waitForTimeout(300);
      check('Historiat pysyvät erillään', findRequest(mock, 'RIN-B2').messages.every((m) => !m.content.includes('RIN-A')));
      await button(panels.nth(2), 'Sulje paneeli. Keskustelu säilyy.').click();
      check('Paneelin voi sulkea', (await panels.count()) === 2);
      await button(page, 'Avaa chat rinnalle').click();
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
      await connect(page, base);
      await button(page, 'Vertailu').click();
      const slots = page.getByRole('list', { name: 'Vertailtavat mallit' });
      await slots.getByRole('listitem').nth(2).waitFor();
      check('Lomakkeella on kolme mallia', (await slots.getByRole('button', { name: /^Vaihda malli/ }).count()) === 3);
      await button(slots, 'Poista malli vertailusta').first().click();
      check('Malleja voi olla kaksi', (await slots.getByRole('button', { name: /^Vaihda malli/ }).count()) === 2 && (await button(slots, 'Poista malli vertailusta').count()) === 0);
      await button(slots, 'Lisää malli').click();
      await slots.getByRole('button', { name: /^Vaihda malli 3/ }).click();
      await page.getByRole('dialog').getByLabel('Hae mallia').fill('claude opus latest');
      await page.getByRole('dialog').locator('button[aria-pressed]:has(.font-mono)').first().click();
      await shot('vertailu-lomake-1440');
      await page.getByRole('textbox', { name: 'Kirjoita kysymys kaikille malleille' }).fill('VER mikä on Suomen pääkaupunki?');
      await button(page, 'Vertaa').click();
      const columns = page.locator('section[aria-label^="Vastaus "]');
      await columns.nth(2).locator('.answer').waitFor();
      check('Vastaukset tulevat vierekkäin', (await columns.count()) === 3 && (await columns.nth(0).boundingBox()).y === (await columns.nth(2).boundingBox()).y);
      check('Yhdistäminen odottaa vastauksia', await button(page, 'Yhdistä parhaat vastaukset').isDisabled());
      await button(page, 'Pysäytä vastaus 2').click();
      check('Yhden voi keskeyttää', await sees(columns.nth(1).getByText('Pysäytit vastauksen tähän.')));
      await settled(columns.nth(0));
      await settled(columns.nth(2));
      check('Muut vastaavat loppuun', (await columns.nth(2).innerText()).includes('Suomenlahden rannalla'));
      check('Vastausajat näkyvät', /\d,\d s/.test(await columns.nth(0).innerText()));
      await columns.nth(1).getByLabel('Mukaan').uncheck();
      check('Vastauksen voi jättää pois', await sees(page.getByText('Yhdistetään 2 vastausta')));
      await button(page, 'Yhdistä parhaat vastaukset').click();
      const merged = page.locator('section[aria-label="Yhdistetty vastaus"]');
      await button(merged, 'Kopioi yhdistetty vastaus').waitFor();
      check('Yhdistetty vastaus näkyy omana tuloksena', (await merged.innerText()).includes('Ristiriidat'));
      const request = mock.requests.find((r) => r.messages[0].role === 'system' && r.messages[1].content.includes('VER mikä'));
      check('Yhdistäjä saa vain valitut vastaukset', (request.messages[1].content.match(/<vastaus /g) ?? []).length === 2 && /suomeksi/.test(request.messages[0].content));
      await button(merged, 'Kopioi yhdistetty vastaus').click();
      await sees(merged.getByText('Kopioitu'));
      check('Kopiointi toimii', (await page.evaluate(() => navigator.clipboard.readText())).startsWith('Suomen **pääkaupunki**'));
      await shot('vertailu-1440');
      await page.waitForTimeout(500);
      await page.reload();
      check('Vertailu säilyy latauksen jälkeen', await sees(merged.getByText('Ristiriidat')));
    },
  },

  'Virheilmoitukset': {
    async run({ page, context, mock, check, base, shot }) {
      await connect(page, base);
      const cases = [
        ['402', 'OpenRouter-tilisi saldo ei riitä'],
        ['varattu', 'Saldosi on hetken varattu muille vastauksille'],
        ['kuluraja', 'Avaimen kuluraja on täynnä'],
        ['404', 'Malli ei ole juuri nyt saatavilla'],
        ['429', 'Odotusaika on noin 12 sekuntia'],
        ['kesken', 'Malli ei ole juuri nyt saatavilla'],
        ['katko', 'Vastaus jäi kesken'],
      ];
      for (const [trigger, text] of cases) {
        await button(page, 'Uusi keskustelu').first().click();
        await ask(page, `Kokeilu [${trigger}]`);
        check(`${trigger}: "${text}"`, await sees(page.getByRole('alert').getByText(text)));
        if (trigger === '402') await shot('virhe-1440');
        if (trigger === 'kesken' || trigger === 'katko') check(`${trigger}: jo tullut teksti säilyy`, (await page.locator('.answer').innerText()).startsWith('Vastaus mallilta'));
      }
      const before = mock.requests.filter((r) => r.messages.at(-1).content === 'Kokeilu [katko]').length;
      await button(page.getByRole('alert'), 'Yritä uudelleen').click();
      await gone(page.getByRole('alert'));
      await sees(page.getByRole('alert'));
      check('Yritä uudelleen lähettää pyynnön', mock.requests.filter((r) => r.messages.at(-1).content === 'Kokeilu [katko]').length === before + 1);

      await button(page, 'Uusi keskustelu').first().click();
      await context.setOffline(true);
      await ask(page, 'Ilman verkkoa');
      check('Verkkokatko', await sees(page.getByRole('alert').getByText('Laitteesi ei ole verkossa')));
      await context.setOffline(false);
      await button(page.getByRole('alert'), 'Yritä uudelleen').click();
      await settled(page);
      check('Verkon palattua sama viesti onnistuu', true);

      await ask(page, 'Vanhentunut [401]');
      check('Vanhentunut kirjautuminen', await sees(page.getByRole('alert').getByText('Kirjautuminen on vanhentunut')));
      check('Yläpalkki tarjoaa uudelleenkirjautumista', await sees(button(page.locator('header'), 'Yhdistä uudelleen')));
      await button(page.getByRole('alert'), 'Yhdistä OpenRouter').click();
      await page.getByRole('link', { name: 'Yhdistä OpenRouter' }).click();
      await page.click('#ok');
      check('Uudelleenkirjautuminen onnistuu', await sees(page.getByText('OpenRouter on yhdistetty')));

      await page.route('**/api/auth/status', (r) => r.fulfill({ json: { connected: false, reason: 'session_expired' } }));
      await page.reload();
      check('Vanhentuminen huomataan myös sivua avattaessa', await sees(button(page.locator('header'), 'Yhdistä uudelleen')));
    },
  },

  'Puhe': {
    async run({ page, check, base }) {
      await page.addInitScript(() => {
        window.__voices = [{ lang: 'en-US', name: 'Eng', localService: true }];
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
      await connect(page, base);
      await button(page, 'Sanele viesti').click();
      check('Puuttuva puheentunnistus kerrotaan', await sees(page.getByText('Selaimesi ei tue puheentunnistusta')));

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
      await button(page, 'Sanele viesti').click();
      check('Estetty mikrofoni kerrotaan', await sees(page.getByText('Mikrofonin käyttö on estetty')));
      await page.evaluate(() => (window.__deny = false));
      await composer(page).fill('Hei!');
      await button(page, 'Sanele viesti').click();
      check('Kuuntelu näkyy', await sees(page.getByText('Kuuntelen, puhu suomeksi')));
      check('Kieli on suomi', (await page.evaluate(() => window.__mic.lang)) === 'fi-FI');
      await page.evaluate(() => window.__mic.onresult({ results: [{ isFinal: false, 0: { transcript: 'mikä on' } }] }));
      await page.evaluate(() => window.__mic.onresult({ results: [{ isFinal: true, 0: { transcript: 'mikä on Suomen pääkaupunki' } }] }));
      check('Puhe tulee viestikenttään ennen lähetystä', (await composer(page).inputValue()) === 'Hei! mikä on Suomen pääkaupunki');
      await button(page, 'Lopeta sanelu').click();
      await sees(button(page, 'Sanele viesti'));
      await composer(page).press('End');
      await composer(page).pressSequentially('?');
      check('Tekstiä voi muokata', (await composer(page).inputValue()).endsWith('pääkaupunki?'));
      await button(page, 'Lähetä viesti').click();
      await settled(page);

      await button(page, 'Kuuntele').click();
      check('Puuttuva suomenkielinen ääni kerrotaan', await sees(page.getByText('Laitteessasi ei ole suomenkielistä ääntä')));
      await page.evaluate(() => { window.__voices.push({ lang: 'fi-FI', name: 'Suomi', localService: true }); window.__speed = 60000; });
      await button(page, 'Kuuntele').click();
      await button(page, 'Keskeytä').click();
      const first = await page.evaluate(() => window.__spoken.length);
      await button(page, 'Jatka').click();
      const spoken = await page.evaluate(() => window.__spoken);
      check('Toisto käyttää suomenkielistä ääntä', spoken[0].voice === 'Suomi' && spoken[0].lang === 'fi-FI');
      check('Jatka alkaa samasta virkkeestä', spoken.length === first + 1 && spoken.at(-1).text === spoken[0].text);
      await button(page, 'Lopeta').click();
      check('Lopeta palauttaa Kuuntele-painikkeen', await sees(button(page, 'Kuuntele')));
      await page.evaluate(() => { window.__spoken.length = 0; window.__speed = 20; });
      await button(page, 'Kuuntele').click();
      await page.waitForTimeout(600);
      const all = (await page.evaluate(() => window.__spoken.map((s) => s.text))).join(' ');
      check('Koko vastaus luetaan loppuun', all.includes('Suomenlahden rannalla') && (await sees(button(page, 'Kuuntele'))));
    },
  },

  'Vastauksen turvallinen näyttäminen': {
    async run({ page, check, base, shot }) {
      await connect(page, base);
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
      await page.getByText('Mitä haluat kysyä?').waitFor();
      check('Aloitus mahtuu ruudulle', (await overflow(page)) <= 0);
      await shot('aloitus-375');
      await connect(page, base);
      await page.waitForTimeout(4300);
      await ask(page, 'Kerro Helsingistä [md]');
      await settled(page);
      check('Vastaus, koodi ja taulukko mahtuvat', (await overflow(page)) <= 0);
      await shot('chat-375');
      await button(page, 'Avaa valikko').click();
      await sees(button(page, 'Uusi keskustelu'));
      await page.waitForTimeout(300);
      await shot('valikko-375');
      await button(page, 'Uusi keskustelu').first().click();
      await page.getByRole('button', { name: /Avaa Claude, GPT ja Gemini rinnakkain/ }).click();
      const tabs = page.getByRole('group', { name: 'Avoimet chatit' }).getByRole('button');
      check('Chatit vaihtuvat välilehdistä', (await tabs.count()) === 3);
      const panel = page.locator('main section:visible');
      await ask(panel, 'PUH-1 [pitka]');
      await tabs.nth(1).click();
      check('Yksi chat näkyy kerrallaan', (await panel.count()) === 1);
      await ask(panel, 'PUH-2 toinen');
      await settled(panel);
      await tabs.nth(0).click();
      check('Taustalla oleva chat jatkaa vastaamista', (await panel.locator('.answer').innerText()).length > 200);
      await shot('rinnakkain-375');
      await button(panel, 'Pysäytä vastaus').click();
      await page.locator('header').getByRole('button', { name: /Vaihda aktiivisen chatin mallia/ }).click();
      await page.getByRole('dialog', { name: 'Valitse malli' }).waitFor();
      await page.waitForTimeout(350);
      check('Mallivalikko mahtuu', (await overflow(page)) <= 0);
      await shot('mallivalikko-375');
      await button(page, 'Sulje').click();
      await button(page, 'Avaa valikko').click();
      await button(page, 'Vertailu').click();
      await button(page, 'Uusi vertailu').click();
      await page.getByRole('textbox', { name: 'Kirjoita kysymys kaikille malleille' }).fill('PUH mikä on Suomen pääkaupunki?');
      await shot('vertailu-lomake-375');
      await button(page, 'Vertaa').click();
      const columns = page.locator('section[aria-label^="Vastaus "]');
      for (const i of [0, 1, 2]) await settled(columns.nth(i));
      await button(page, 'Yhdistä parhaat vastaukset').click();
      await button(page, 'Kopioi yhdistetty vastaus').waitFor();
      check('Vertailu mahtuu ruudulle', (await overflow(page)) <= 0);
      await page.waitForTimeout(500);
      await shot('vertailu-375');
    },
  },

  'Teema ja 1440 px': {
    async run({ page, check, base, shot }) {
      await connect(page, base);
      const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
      const dark = await background();
      check('Nimi on Connect AI', (await page.title()).startsWith('Connect AI') && (await page.getByText('Connect AI', { exact: true }).filter({ visible: true }).count()) === 1);
      check('Tumma on oletus', dark === 'rgb(15, 18, 24)');
      await ask(page, 'Mikä on Suomen pääkaupunki?');
      await settled(page);
      await page.waitForTimeout(4000);
      await shot('chat-1440');
      await button(page, 'Vaalea teema').click();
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
