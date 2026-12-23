import { useEffect, useRef, useState } from 'react';
import { useUi } from '../store/ui.ts';
import { IN_CLAUDE } from './claude.ts';
import { useClaudeDictation } from './useClaudeDictation.ts';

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
    title: 'Microphone access is blocked',
    help: 'Allow the microphone in your browser’s site settings, next to the address bar, and try again.',
  },
  'service-not-allowed': {
    title: 'Your browser blocked speech recognition',
    help: 'Check the speech recognition settings of your browser and device, or type your message.',
  },
  'audio-capture': {
    title: 'No microphone found',
    help: 'Check that a microphone is connected and that no other app is using it.',
  },
  network: {
    title: 'Speech recognition couldn’t connect',
    help: 'Your browser recognizes speech with an online service. Check your connection or try Chrome, Edge or Safari.',
  },
  'language-not-supported': {
    title: 'Your browser can’t recognize speech in this language',
    help: 'Dictation uses your browser’s language. Try another browser or type your message.',
  },
  'no-speech': { title: 'No speech heard', help: 'Press the microphone again and speak closer to your device.' },
};

let activeStop: (() => void) | null = null;

/** Puhe tekstiksi. Tunnistettu teksti lisätään luonnoksen perään, jossa sitä voi muokata ennen lähettämistä. */
function useBrowserDictation(getText: () => string, setText: (text: string) => void) {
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
        title: 'Your browser doesn’t support speech recognition',
        help: 'Use Chrome, Edge or Safari, or type your message.',
      });
      return;
    }
    activeStop?.(); // Mikrofoni kuuntelee yhtä kenttää kerrallaan.

    const instance = new Recognition();
    const before = getText().trimEnd();
    instance.lang = navigator.language || 'en-US';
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
        title: 'The microphone isn’t working',
        help: 'Try again or type your message.',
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
      toast({ kind: 'error', title: 'The microphone didn’t start', help: 'Wait a moment and try again.' });
    }
  };

  return { listening, supported: Boolean(getRecognition()), toggle: () => (listening ? stop() : start()), stop };
}

export const useDictation = IN_CLAUDE ? useClaudeDictation : useBrowserDictation;
