import { useEffect, useRef, useState } from 'react';
import { useUi } from '../store/ui.ts';

/* Puheentunnistuksen tyypit puuttuvat TypeScriptin DOM-kirjastosta. */
interface RecognitionResult {
  readonly isFinal: boolean;
  readonly 0: { readonly transcript: string };
}
interface Recognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<RecognitionResult> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionClass = new () => Recognition;

const getRecognition = (): RecognitionClass | undefined => {
  const scope = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
};

const PROBLEMS: Record<string, { title: string; help: string }> = {
  'not-allowed': {
    title: 'Mikrofonin käyttö on estetty',
    help: 'Salli mikrofoni selaimen osoiterivin lukkokuvakkeesta ja yritä uudelleen.',
  },
  'service-not-allowed': {
    title: 'Selain esti puheentunnistuksen',
    help: 'Tarkista selaimen ja laitteen puheentunnistuksen asetukset tai kirjoita viesti näppäimistöllä.',
  },
  'audio-capture': {
    title: 'Mikrofonia ei löytynyt',
    help: 'Tarkista, että mikrofoni on kytketty eikä toinen sovellus käytä sitä.',
  },
  network: {
    title: 'Puheentunnistus ei saanut yhteyttä',
    help: 'Selaimesi tunnistaa puheen verkkopalvelussa. Tarkista yhteys tai kokeile Chromea, Edgeä tai Safaria.',
  },
  'language-not-supported': {
    title: 'Selaimesi ei tunnista suomenkielistä puhetta',
    help: 'Kokeile toista selainta tai kirjoita viesti näppäimistöllä.',
  },
  'no-speech': { title: 'Puhetta ei kuulunut', help: 'Paina mikrofonia uudelleen ja puhu lähempänä laitetta.' },
};

let activeStop: (() => void) | null = null;

/** Puhe tekstiksi. Tunnistettu teksti lisätään luonnoksen perään, jossa sitä voi muokata ennen lähettämistä. */
export function useDictation(getText: () => string, setText: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const recognition = useRef<Recognition | null>(null);

  useEffect(() => () => recognition.current?.abort(), []);

  const stop = () => recognition.current?.stop();

  const start = () => {
    const { toast } = useUi.getState();
    const Recognition = getRecognition();
    if (!Recognition) {
      toast({
        kind: 'error',
        title: 'Selaimesi ei tue puheentunnistusta',
        help: 'Käytä Chromea, Edgeä tai Safaria, tai kirjoita viesti näppäimistöllä.',
      });
      return;
    }
    activeStop?.(); // Mikrofoni kuuntelee yhtä kenttää kerrallaan.

    const instance = new Recognition();
    const before = getText().trimEnd();
    instance.lang = 'fi-FI';
    instance.continuous = true;
    instance.interimResults = true;
    instance.onresult = ({ results }) => {
      const spoken = Array.from(results, (result) => result[0].transcript.trim())
        .filter(Boolean)
        .join(' ');
      setText(before && spoken ? `${before} ${spoken}` : before || spoken);
    };
    instance.onerror = ({ error }) => {
      if (error === 'aborted') return;
      const problem = PROBLEMS[error] ?? {
        title: 'Mikrofoni ei toimi',
        help: 'Yritä uudelleen tai kirjoita viesti näppäimistöllä.',
      };
      toast({ kind: error === 'no-speech' ? 'info' : 'error', ...problem });
    };
    instance.onend = () => {
      setListening(false);
      if (recognition.current === instance) recognition.current = null;
      if (activeStop === stop) activeStop = null;
    };
    try {
      instance.start();
      recognition.current = instance;
      activeStop = stop;
      setListening(true);
    } catch {
      toast({ kind: 'error', title: 'Mikrofoni ei käynnistynyt', help: 'Odota hetki ja yritä uudelleen.' });
    }
  };

  return { listening, supported: Boolean(getRecognition()), toggle: () => (listening ? stop() : start()), stop };
}
