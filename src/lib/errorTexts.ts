import type { ApiError, ErrorCode } from '../../shared/errors.ts';

export type ErrorAction = 'connect' | 'credits' | 'keys' | 'pickModel' | 'retry';

export interface ErrorText {
  title: string;
  help: string;
  actions: ErrorAction[];
}

const TEXTS: Record<ErrorCode, ErrorText> = {
  not_connected: {
    title: 'OpenRouter ei ole yhdistetty',
    help: 'Yhdistä oma OpenRouter-tilisi, niin voit keskustella tekoälymallien kanssa.',
    actions: ['connect'],
  },
  session_expired: {
    title: 'Kirjautuminen on vanhentunut',
    help: 'OpenRouter ei enää hyväksy yhteyttä. Yhdistä tilisi uudelleen, niin voit jatkaa samasta kohdasta.',
    actions: ['connect'],
  },
  invalid_key: {
    title: 'API-avain ei kelpaa',
    help: 'Avain on kirjoitettu väärin, poistettu tai vanhentunut. Tarkista avain OpenRouterista ja yhdistä uudelleen.',
    actions: ['connect', 'keys'],
  },
  no_credits: {
    title: 'OpenRouter-tilisi saldo ei riitä',
    help: 'Lisää saldoa OpenRouterissa tai valitse ilmainen malli. Lisäyksen jälkeen voit yrittää uudelleen.',
    actions: ['credits', 'retry'],
  },
  key_limit: {
    title: 'Avaimen kuluraja on täynnä',
    help: 'Yhteydelle asetettu kuluraja on käytetty. Nosta rajaa OpenRouterin avainasetuksissa tai odota, että raja nollautuu.',
    actions: ['keys', 'retry'],
  },
  budget_busy: {
    title: 'Saldosi on hetken varattu muille vastauksille',
    help: 'OpenRouter varaa saldoa käynnissä oleville pyynnöille. Odota hetki ja yritä uudelleen tai lisää saldoa.',
    actions: ['retry', 'credits'],
  },
  too_expensive: {
    title: 'Pyyntö on liian kallis saldoosi nähden',
    help: 'Valitse edullisempi malli, lyhennä viestiä tai lisää saldoa.',
    actions: ['pickModel', 'credits'],
  },
  model_unavailable: {
    title: 'Malli ei ole juuri nyt saatavilla',
    help: 'Yritä hetken päästä uudelleen tai vaihda toiseen malliin.',
    actions: ['retry', 'pickModel'],
  },
  rate_limited: {
    title: 'Liian monta pyyntöä lyhyessä ajassa',
    help: 'Odota hetki ja yritä uudelleen, tai vaihda toiseen malliin.',
    actions: ['retry', 'pickModel'],
  },
  too_long: {
    title: 'Keskustelu on mallille liian pitkä',
    help: 'Aloita uusi keskustelu, lyhennä viestiä tai valitse malli, joka lukee pidempiä tekstejä.',
    actions: ['pickModel'],
  },
  blocked: {
    title: 'Malli ei vastaa tähän viestiin',
    help: 'Palveluntarjoajan sisältösäännöt estivät vastauksen. Muotoile viesti toisin tai kokeile toista mallia.',
    actions: ['pickModel'],
  },
  forbidden: {
    title: 'Tililläsi ei ole oikeutta tähän malliin',
    help: 'OpenRouter-tilisi asetukset tai mallin käyttöehdot estävät pyynnön. Valitse toinen malli tai tarkista tilisi asetukset.',
    actions: ['pickModel', 'keys'],
  },
  timeout: {
    title: 'Malli ei vastannut ajoissa',
    help: 'Palvelu voi olla ruuhkainen. Yritä uudelleen tai vaihda nopeampaan malliin.',
    actions: ['retry', 'pickModel'],
  },
  network: {
    title: 'Yhteys katkesi',
    help: 'Tarkista verkkoyhteytesi ja yritä uudelleen.',
    actions: ['retry'],
  },
  interrupted: {
    title: 'Vastaus jäi kesken',
    help: 'Yhteys malliin katkesi ennen kuin vastaus oli valmis. Yritä uudelleen, niin malli vastaa alusta.',
    actions: ['retry'],
  },
  empty: {
    title: 'Malli palautti tyhjän vastauksen',
    help: 'Näin voi käydä, kun malli on ruuhkainen. Yritä uudelleen tai vaihda mallia.',
    actions: ['retry', 'pickModel'],
  },
  bad_request: {
    title: 'Malli ei pystynyt käsittelemään viestiä',
    help: 'Kokeile muotoilla viesti toisin tai vaihda mallia.',
    actions: ['retry', 'pickModel'],
  },
  server: {
    title: 'Palvelussa on tilapäinen häiriö',
    help: 'Vika ei ole sinun laitteessasi. Yritä hetken päästä uudelleen.',
    actions: ['retry'],
  },
};

export function describeError(error: ApiError): ErrorText {
  const text = TEXTS[error.code] ?? TEXTS.server;
  if (error.code === 'network' && typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ...text, title: 'Laitteesi ei ole verkossa', help: 'Yhdistä internetiin ja yritä uudelleen.' };
  }
  if (error.retryAfter && error.retryAfter <= 600) {
    return { ...text, help: `${text.help} Odotusaika on noin ${Math.ceil(error.retryAfter)} sekuntia.` };
  }
  return text;
}

export const ACTION_LABELS: Record<ErrorAction, string> = {
  connect: 'Yhdistä OpenRouter',
  credits: 'Lisää saldoa',
  keys: 'Avaa avainasetukset',
  pickModel: 'Vaihda mallia',
  retry: 'Yritä uudelleen',
};

export const ACTION_LINKS: Partial<Record<ErrorAction, string>> = {
  credits: 'https://openrouter.ai/settings/credits',
  keys: 'https://openrouter.ai/settings/keys',
};
