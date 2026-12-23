import { create, type StateCreator } from 'zustand';
import { IN_CLAUDE } from '../lib/claude.ts';
import { splitForSpeech, toPlainText } from '../lib/plainText.ts';
import { languageName, pickVoice, speechLanguage } from '../lib/speechLanguage.ts';
import { claudeSpeech } from './claudeSpeech.ts';
import { useUi } from './ui.ts';

/* ---------- Vastauksen lukeminen ääneen ---------- */

export interface SpeechState {
  /** false = lukemista ei ole tässä näkymässä, joten painiketta ei näytetä. */
  available: boolean;
  /** Vastaus, jota luetaan. Vain yksi kerrallaan. */
  playing: string | null;
  paused: boolean;
  play: (id: string, markdown: string) => Promise<void>;
  pause: () => void;
  resume: () => void;
  stop: () => void;
}

let parts: string[] = [];
let position = 0;
let language = 'en-US';
/** Kasvaa jokaisella komennolla. Vanhentuneiden puheiden tapahtumat tunnistetaan sen avulla. */
let run = 0;

const synth = () => (typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null);

/** Osa selaimista lataa äänet vasta hetken päästä. */
async function loadVoices(engine: SpeechSynthesis): Promise<SpeechSynthesisVoice[]> {
  const ready = engine.getVoices();
  if (ready.length > 0) return ready;
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      engine.removeEventListener('voiceschanged', done);
      resolve(engine.getVoices());
    };
    const timer = setTimeout(done, 1500);
    engine.addEventListener('voiceschanged', done);
  });
}

const browserSpeech: StateCreator<SpeechState> = (set, get) => {
  const problem = (title: string, help: string) => useUi.getState().toast({ kind: 'error', title, help });

  const speakFrom = (engine: SpeechSynthesis) => {
    const current = ++run;
    const voice = pickVoice(engine.getVoices(), language);
    const next = () => {
      if (current !== run) return;
      if (position >= parts.length) {
        set({ playing: null, paused: false });
        return;
      }
      const utterance = new SpeechSynthesisUtterance(parts[position]);
      utterance.lang = voice?.lang ?? language;
      if (voice) utterance.voice = voice;
      utterance.onend = () => {
        if (current !== run) return;
        position++;
        next();
      };
      utterance.onerror = (event) => {
        if (current !== run || event.error === 'interrupted' || event.error === 'canceled') return;
        get().stop();
        problem(
          'Couldn’t play the audio',
          event.error === 'not-allowed'
            ? 'Your browser blocked the sound. Click the page and press Listen again.'
            : 'Check your device’s sound and try again. Online voices need an internet connection.',
        );
      };
      engine.speak(utterance);
    };
    next();
  };

  return {
    available: true,
    playing: null,
    paused: false,

    play: async (id, markdown) => {
      const engine = synth();
      if (!engine) {
        problem('Your browser can’t read aloud', 'Try the latest version of Chrome, Edge or Safari.');
        return;
      }
      run++;
      engine.cancel();
      const text = toPlainText(markdown);
      parts = splitForSpeech(text);
      language = speechLanguage(text, navigator.languages);
      position = 0;
      if (parts.length === 0) return;
      set({ playing: id, paused: false });

      const requested = run;
      const voices = await loadVoices(engine);
      if (requested !== run) return;
      if (voices.length > 0 && !pickVoice(voices, language)) {
        set({ playing: null, paused: false });
        problem(
          `Your device has no voice for ${languageName(language)}`,
          'Add the language in your device’s text-to-speech settings and reload the page. Microsoft Edge comes with voices for many languages.',
        );
        return;
      }
      speakFrom(engine);
    },

    // Selainten oma pause() ei toimi kaikilla puhelimilla, joten tauko muistaa kohdan ja jatko aloittaa samasta virkkeestä.
    pause: () => {
      if (!get().playing) return;
      run++;
      synth()?.cancel();
      set({ paused: true });
    },

    resume: () => {
      const engine = synth();
      if (!engine || !get().playing) return;
      set({ paused: false });
      speakFrom(engine);
    },

    stop: () => {
      run++;
      synth()?.cancel();
      set({ playing: null, paused: false });
    },
  };
};

export const useSpeech = create<SpeechState>()(IN_CLAUDE ? claudeSpeech : browserSpeech);
