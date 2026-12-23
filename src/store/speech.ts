import { create } from 'zustand';
import { splitForSpeech, toPlainText } from '../lib/plainText.ts';
import { useUi } from './ui.ts';

/* ---------- Vastauksen lukeminen ääneen ---------- */

interface SpeechState {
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

const isFinnish = (voice: SpeechSynthesisVoice) => /^fi([-_]|$)/i.test(voice.lang);

export const useSpeech = create<SpeechState>()((set, get) => {
  const problem = (title: string, help: string) => useUi.getState().toast({ kind: 'error', title, help });

  const speakFrom = (engine: SpeechSynthesis, voice: SpeechSynthesisVoice | undefined) => {
    const current = ++run;
    const next = () => {
      if (current !== run) return;
      if (position >= parts.length) {
        set({ playing: null, paused: false });
        return;
      }
      const utterance = new SpeechSynthesisUtterance(parts[position]);
      utterance.lang = 'fi-FI';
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
          'Äänen toistaminen ei onnistunut',
          event.error === 'not-allowed'
            ? 'Selain esti äänen. Napsauta sivua ja paina Kuuntele uudelleen.'
            : 'Tarkista laitteen äänet ja yritä uudelleen. Verkkoääni vaatii toimivan internetyhteyden.',
        );
      };
      engine.speak(utterance);
    };
    next();
  };

  return {
    playing: null,
    paused: false,

    play: async (id, markdown) => {
      const engine = synth();
      if (!engine) {
        problem('Selaimesi ei tue ääneen lukemista', 'Kokeile Chromen, Edgen tai Safarin uusinta versiota.');
        return;
      }
      run++;
      engine.cancel();
      parts = splitForSpeech(toPlainText(markdown));
      position = 0;
      if (parts.length === 0) return;
      set({ playing: id, paused: false });

      const requested = run;
      const voices = await loadVoices(engine);
      if (requested !== run) return;
      const finnish = voices.filter(isFinnish);
      if (voices.length > 0 && finnish.length === 0) {
        set({ playing: null, paused: false });
        problem(
          'Laitteessasi ei ole suomenkielistä ääntä',
          'Lisää suomi laitteen puheäänten asetuksista ja lataa sivu uudelleen. Edge-selaimessa suomenkielinen ääni on yleensä valmiina.',
        );
        return;
      }
      speakFrom(engine, finnish.find((v) => v.localService) ?? finnish[0]);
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
      const finnish = engine.getVoices().filter(isFinnish);
      speakFrom(engine, finnish.find((v) => v.localService) ?? finnish[0]);
    },

    stop: () => {
      run++;
      synth()?.cancel();
      set({ playing: null, paused: false });
    },
  };
});
