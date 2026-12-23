# Connect AI

Claude, GPT ja Gemini samassa sovelluksessa. Käyttöliittymä on englanniksi, ja malleille voi kirjoittaa millä tahansa kielellä. Keskustele mallien kanssa rinnakkain, vertaa vastauksia ja yhdistä ne yhdeksi. Jokainen käyttäjä yhdistää oman OpenRouter-tilinsä ja maksaa vain omasta käytöstään.

![Yhdistetty vastaus ja kolmen mallin vertailu](docs/yhdistetty-1440.png)

*Kuvien vastaukset, hinnat ja saldo ovat testipalvelimen esimerkkejä. Lisää kuvia on kansiossa `docs`.*

Julkaistu versio: <https://connect-tekoaly.netlify.app>

## Käynnistys

Tarvitset Node.js:n version 22 tai uudemman.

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

### Netlify

Asetukset ovat valmiina tiedostossa `netlify.toml`. Lisää projektille ympäristömuuttuja `APP_SECRET` (vähintään 32 satunnaista merkkiä). Jos vaihdat sen, kaikki käyttäjät yhdistävät tilinsä uudelleen.

## OpenRouterin yhdistäminen

**Kirjautumalla (suositus).** Paina *Connect OpenRouter*, kirjaudu OpenRouterin sivulla ja hyväksy lupa. Samalla voit asettaa kulurajan ja voimassaolon. Oletus on 90 päivää.

**Omalla API-avaimella.** Luo avain osoitteessa <https://openrouter.ai/settings/keys>, paina *Use your own API key* ja liitä avain.

Tilin voi irrottaa yläkulman tilavalikosta. Avain jää silti OpenRouteriin, kunnes poistat sen siellä. Valikossa on suora linkki.

## Miten avain ja keskustelut käsitellään

- OpenRouterin kirjautuminen (OAuth PKCE S256) palauttaa API-avaimen. Se salataan AES-256-GCM:llä HttpOnly-evästeeseen, jota sivun JavaScript ei voi lukea. Palvelimella ei ole tietokantaa eikä omaa avainta.
- Viestit kulkevat palvelinosan läpi OpenRouteriin. Niitä ei tallenneta eikä kirjata lokiin.
- Keskustelut ja vertailut ovat vain selaimen IndexedDB:ssä. Selaintietojen tyhjennys poistaa ne.
- Mallilista haetaan selaimesta suoraan OpenRouterin julkisesta rajapinnasta.

## Rakenne

| Kansio | Sisältö |
|---|---|
| `src/components` | Käyttöliittymän osat |
| `src/store` | Sovelluksen tila: yhteys, mallit, chatit, vertailu, puhe |
| `src/lib` | Striimaus, mallilista, tallennus, virhetekstit |
| `server` | Kirjautuminen ja vastausten välitys (Hono) |
| `shared` | Palvelimen ja selaimen yhteinen virheiden tulkinta |
| `netlify/edge-functions` | Sama palvelinosa Netlifyssa |
| `tests` | Yksikkö- ja selaintestit |

Uuden malliryhmän voi lisätä tiedostossa `src/lib/models.ts` (`CATEGORIES` ja `categoryOf`).

## Testit

```bash
npm run typecheck
npm test                          # yksikkötestit
npm run build && npm run test:e2e # selaintestit, vaatii Playwrightin
```

Selaintesteissä mallilista on oikea, mutta kirjautuminen ja vastaukset tulevat testipalvelimelta `tests/e2e/mock-openrouter.mjs`.

## Tunnetut rajoitukset

- **Pysäytys ja hinta:** pysäytys katkaisee laskutuksen OpenAI:lla ja Anthropicilla, mutta [ei Googlella](https://openrouter.ai/docs/api/reference/streaming). Pysäytetty Gemini-vastaus voi maksaa täyden hinnan.
- **Puheentunnistus** käyttää selaimen kieltä ja riippuu selaimesta. Osa selaimista lähettää äänen omaan verkkopalveluunsa.
- **Ääneen lukeminen** valitsee äänen vastauksen kielen mukaan. Laitteessa tai selaimessa on oltava ääni sille kielelle. Kieli arvataan kirjaimista, englannin yleisistä sanoista ja selaimen kielistä, joten se voi joskus mennä väärin.
- **Saldo** näkyy vain, jos OpenRouter antaa sen kyseiselle avaimelle.
- Keskustelut eivät siirry laitteiden välillä.
- **Netlifyn oma skripti:** ilmaistaso lisää sivulle skriptin, jonka sivun suojausasetus (CSP) estää osittain. Siksi selaimen konsolissa näkyy yksi virhe. Se ei vaikuta sovelluksen toimintaan.
