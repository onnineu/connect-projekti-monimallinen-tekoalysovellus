import type { StateCreator } from 'zustand';
import { use, type ReadAloud } from '../lib/claude.ts';
import { splitForSpeech, toPlainText } from '../lib/plainText.ts';
import type { SpeechState } from './speech.ts';
import { useUi } from './ui.ts';

/** Clauden ääni lukee enintään 100 kappaletta, joissa on enintään 2000 merkkiä. */
const LINE_LENGTH = 1500;
const MAX_LINES = 100;

const PROBLEMS: Record<string, { title: string; help: string }> = {
  busy: { title: 'The microphone is in use', help: 'Stop dictating and press Listen again.' },
  rate_limited: { title: 'You’ve listened a lot for now', help: 'Wait a while and try again.' },
};

/** Vastauksen lukeminen Clauden äänellä. */
export const claudeSpeech: StateCreator<SpeechState> = (set, get) => {
  let voice: ReadAloud | null = null;
  let run = 0;

  void use('tts').then((found) => {
    voice = found;
    set({ available: found !== null });
    found?.onState(({ state }) => state !== 'idle' && set({ paused: state === 'paused' }));
  });

  return {
    available: false,
    playing: null,
    paused: false,

    play: async (id, markdown) => {
      const lines = splitForSpeech(toPlainText(markdown), LINE_LENGTH).slice(0, MAX_LINES);
      if (!voice || lines.length === 0) return;
      const current = ++run;
      set({ playing: id, paused: false });
      try {
        await voice.speak(lines.map((text) => ({ text })));
      } catch (error) {
        const { code = '' } = (error ?? {}) as { code?: string };
        if (code === 'not_granted') set({ available: false });
        else if (code !== 'stopped' && current === run) {
          useUi.getState().toast({
            kind: 'error',
            ...(PROBLEMS[code] ?? { title: 'Couldn’t play the audio', help: 'Check your device’s sound and try again.' }),
          });
        }
      }
      if (current === run) set({ playing: null, paused: false });
    },
    pause: () => void voice?.pause().catch(() => {}),
    resume: () => void voice?.resume().catch(() => {}),
    stop: () => {
      if (get().playing) voice?.stop().catch(() => {});
    },
  };
};
