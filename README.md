# Connect AI

Claude, ChatGPT, Gemini, Grok, Mistral ja DeepSeek samassa sovelluksessa. Keskustele niiden kanssa rinnakkain, vertaa vastauksia ja yhdistä ne yhdeksi. Käyttöliittymä on englanniksi, ja tekoälyille voi kirjoittaa millä tahansa kielellä. Jokainen käyttäjä yhdistää omat avaimensa ja maksaa vain omasta käytöstään.

![Kolme tekoälyä rinnakkain](docs/rinnakkain-1440.png)

*Kuvien vastaukset ovat testipalvelimen esimerkkejä. Lisää kuvia on kansiossa `docs`.*

Julkaistu versio: <https://connect-ai.connectai.workers.dev>

## Tekoälyn yhdistäminen

Sovellus aukeaa suoraan chattiin. Vasemmassa reunassa ovat tekoälyjen logot.

1. Paina logoa.
2. Luo avain yrityksen omalla sivulla. Ikkunassa on suora linkki.
3. Liitä avain ja paina *Connect*.

| Tekoäly | Avain luodaan täällä | Maksaminen |
|---|---|---|
| Claude | [Anthropic](https://platform.claude.com/keys/api-keys) | Käytön mukaan. Claude Pro -tilaus ei kata tätä. |
| ChatGPT | [OpenAI](https://platform.openai.com/api-keys) | Käytön mukaan. ChatGPT Plus -tilaus ei kata tätä. |
| Gemini | [Google AI Studio](https://aistudio.google.com/app/apikey) | Käytön mukaan. Googlen ehdot vaativat 18 vuoden iän. |
| Grok | [xAI](https://console.x.ai) | Krediitit ostetaan etukäteen. |
| Mistral | [Mistral](https://console.mistral.ai/api-keys) | Krediitit ostetaan etukäteen, tai Pro- tai Team-tilaus. Ilmainen käyttö ei kata avaimella lähetettyjä viestejä. |
| DeepSeek | [DeepSeek](https://platform.deepseek.com/api_keys) | Saldo ladataan etukäteen. Tiedot käsitellään Kiinassa. |

Kun tekoäly on yhdistetty, logossa on vihreä piste, ja logon painaminen aloittaa chatin sen kanssa. Yhteyden voi irrottaa yläkulman painikkeesta *Connected*. Avain on silti voimassa, kunnes poistat sen yrityksen sivulla.

**Miksi avain eikä kirjautuminen?** Clauden, ChatGPT:n ja Geminin omia tilejä ei saa käyttää tällaisen verkkosivun kautta. API-avain on yritysten tarjoama tapa, ja se toimii kaikissa kuudessa samalla tavalla.

## Käynnistys

Tarvitset Node.js:n version 22.19 tai uudemman.

```bash
npm install
npm run dev        # avaa http://localhost:5173
```

Tuotantokäyttö omalla koneella tai palvelimella:

```bash
cp .env.example .env   # täytä APP_SECRET tiedoston ohjeen mukaan
npm run build
npm start              # avaa http://localhost:8787
```

### Julkaisu Cloudflareen

Ilmainen taso riittää aloittamiseen: 100 000 pyyntöä päivässä, eikä sivun tiedostojen lataamista lasketa mukaan.

Sovellus on julkaistu tilille Workerina `connect-ai`. GitHubia ei ole vielä yhdistetty, joten `main`-haaran muutokset eivät päivity sivulle itsestään. Automaattisen julkaisun saa käyttöön Workerin kohdasta *Settings* › *Builds* › *Connect*: valitse tämä repositorio ja kirjoita kohtaan *Deploy command* `npm run deploy`.

Uudelle tilille julkaisu tehdään näin:

1. Luo tili osoitteessa <https://dash.cloudflare.com/sign-up> ja vahvista sähköpostisi.
2. Avaa [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages), paina *Create application* ja valitse *GitHub*.
3. Anna Cloudflarelle lupa vain tähän repositorioon ja valitse se.
4. Kirjoita nimeksi `connect-ai` ja kohtaan *Deploy command* `npm run deploy`. Paina *Save and Deploy*.

Osoite on muotoa `connect-ai.<alidomain>.workers.dev`. Alidomain voi sisältää oman nimesi, joten tarkista se ja vaihda tarvittaessa kohdasta *Your subdomain*. Sen jälkeen jokainen `main`-haaran muutos julkaistaan automaattisesti.

`npm run deploy` luo ensimmäisellä kerralla satunnaisen salaisuuden `APP_SECRET` suoraan Cloudflareen. Jos vaihdat sen, kaikki käyttäjät yhdistävät tekoälynsä uudelleen. Asetukset ovat tiedostossa `wrangler.jsonc`.

### Julkaisu Netlifyyn

Osoitteessa <https://connect-tekoaly.netlify.app> on vielä sovelluksen vanha versio.

Asetukset ovat valmiina tiedostoissa `netlify.toml` ja `public/_headers`. Lisää projektille ympäristömuuttuja `APP_SECRET` (vähintään 32 satunnaista merkkiä). Jos vaihdat sen, kaikki käyttäjät yhdistävät tekoälynsä uudelleen.

### Versio Claudeen

`npm run build:claude` kokoaa sovelluksen yhdeksi tiedostoksi `dist-claude/index.html`, jonka voi julkaista Claudessa artefaktina. Se kysyy Claudelta katsojan omalla Claude-tilillä, joten avainta ei tarvita ja vastaukset kuluttavat hänen Claude-käyttörajojaan. Muut tekoälyt eivät toimi siinä, koska Claude estää yhteydet muihin yrityksiin. Artefaktille määritellään ominaisuudet `sample`, `dictation`, `tts` ja `ui`.

Eroavat kohdat löytyvät koodista haulla `IN_CLAUDE`. Mallien nimet ovat tiedostossa `src/lib/claudeModels.ts`, ja ne päivitetään käsin.

## Miten avaimet ja keskustelut käsitellään

- Jokainen avain salataan AES-256-GCM:llä omaan HttpOnly-evästeeseensä, jota sivun JavaScript ei voi lukea. Palvelimella ei ole tietokantaa eikä omia avaimia.
- Viestit kulkevat palvelinosan läpi suoraan valitulle yritykselle. Palvelinosa ei tallenna niitä eikä kirjaa niitä lokiin. Yrityksillä on omat ehtonsa niiden käsittelystä.
- Keskustelut ja vertailut ovat vain selaimen IndexedDB:ssä. Selaintietojen tyhjennys poistaa ne.
- Mallilistat haetaan yrityksiltä käyttäjän omalla avaimella.

## Rakenne

| Kansio | Sisältö |
|---|---|
| `src/components` | Käyttöliittymän osat, esimerkiksi logopalkki `AiRail.tsx` |
| `src/store` | Sovelluksen tila: yhteydet, mallit, chatit, vertailu, puhe |
| `src/lib` | Striimaus, mallien valinta, tallennus, virhetekstit |
| `server` | Avainten käsittely ja vastausten välitys (Hono) |
| `shared` | Palvelimen ja selaimen yhteiset tekoälyt ja virheiden tulkinta |
| `tests` | Yksikkö- ja selaintestit |

`npm run build` kokoaa palvelinosan Netlifya varten yhdeksi tiedostoksi `dist-edge/api.js`.

**Uuden tekoälyn lisääminen:** lisää se ensin tiedostoon `shared/ais.ts` ja aja `npm run typecheck`, joka näyttää osan täydennettävistä kohdista. Käy lisäksi läpi `server/providers.ts` (osoite, avaimen muoto, pyyntö), `server/models.ts` (mallilista), `src/lib/streamFormats.ts` (vastauksen luku) ja `src/components/AiLogo.tsx` (logo).

## Testit

```bash
npm run typecheck
npm test                          # yksikkötestit
npm run build && npm run test:e2e # selaintestit, vaatii Playwrightin
npm run build && npm run test:cloudflare   # samat selaintestit Cloudflaren ajoympäristössä
npm run build:claude && npm run test:claude # Claudessa julkaistavan version selaintestit
```

Selaintesteissä yritysten tilalla on testipalvelin `tests/e2e/mock-providers.mjs`. Grokia, Mistralia ja DeepSeekiä ei ole vielä kokeiltu oikeilla avaimilla, vaan niiden muodot on tehty yritysten ohjeiden ja kirjastojen mukaan.

## Tunnetut rajoitukset

- **Hinnat:** yritykset eivät kerro hintaa vastauksen mukana, joten sovellus näyttää vain ajan ja tokenit. Kulut näkyvät yritysten omilla sivuilla.
- **Pysäytetty vastaus** voi silti maksaa.
- **Clauden varamalli:** jos Clauden suojaus estää viestin, Anthropic voi antaa vastauksen toisella Claude-mallilla. Sovellus näyttää silloin tekstin *instead of* ja valitun mallin nimen.
- **Puheentunnistus** käyttää selaimen kieltä ja riippuu selaimesta. Osa selaimista lähettää äänen omaan verkkopalveluunsa.
- **Ääneen lukeminen** valitsee äänen vastauksen kielen mukaan. Laitteessa tai selaimessa on oltava ääni sille kielelle. Kieli arvataan kirjaimista, englannin yleisistä sanoista ja selaimen kielistä, joten se voi joskus mennä väärin.
- Keskustelut eivät siirry laitteiden välillä.
- **Netlifyn oma skripti:** ilmaistaso lisää sivulle skriptin, jonka sivun suojausasetus (CSP) estää osittain. Siksi selaimen konsolissa näkyy yksi virhe. Se ei vaikuta sovelluksen toimintaan.

Tekoälyjen logot: [LobeHub Icons](https://github.com/lobehub/lobe-icons) (MIT). Tavaramerkit kuuluvat omistajilleen.
