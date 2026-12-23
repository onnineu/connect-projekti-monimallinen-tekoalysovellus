import { useEffect, useRef, useState } from 'react';
import { useUi } from '../store/ui.ts';
import { use, type Dictation } from './claude.ts';

const join = (before: string, spoken: string) => (before && spoken.trim() ? `${before} ${spoken.trim()}` : before + spoken.trim());

/** Mikrofoni kuuntelee yhtä kenttää kerrallaan. */
let release: (() => void) | null = null;

/** Puhe tekstiksi Clauden omalla puheentunnistuksella. */
export function useClaudeDictation(getText: () => string, setText: (text: string) => void) {
  const [dictation, setDictation] = useState<Dictation | null>(null);
  const [listening, setListening] = useState(false);
  const mine = useRef<(() => void) | null>(null);

  useEffect(() => {
    let mounted = true;
    void use('dictation').then((found) => mounted && setDictation(() => found));
    return () => {
      mounted = false;
      mine.current?.();
    };
  }, []);

  const stop = () => {
    if (listening) dictation?.stop().catch(() => {});
  };

  const start = () => {
    if (!dictation) return;
    release?.();
    let settled = getText().trimEnd();
    const handlers = [
      dictation.onFinal(({ text }) => setText((settled = join(settled, text)))),
      dictation.onPartial(({ text }) => setText(join(settled, text))),
      dictation.onState(({ state }) => state === 'idle' && end()),
    ];
    const end = () => {
      for (const unsubscribe of handlers) unsubscribe();
      setListening(false);
      if (release === end) release = null;
      mine.current = null;
    };
    release = end;
    mine.current = end;
    setListening(true);
    // Kutsutaan suoraan painalluksesta: Claude ei muuten avaa mikrofonia.
    dictation.start().catch(({ code }: { code?: string }) => {
      end();
      if (code === 'dismissed' || code === 'stopped') return;
      if (code === 'unavailable') setDictation(null);
      useUi.getState().toast(
        code === 'not_granted'
          ? { kind: 'error', title: 'Microphone access is blocked', help: 'Allow dictation for this page in Claude, or type your message.' }
          : { kind: 'error', title: 'The microphone didn’t start', help: 'Wait a moment and try again, or type your message.' },
      );
    });
  };

  return { listening, supported: dictation !== null, toggle: () => (listening ? stop() : start()), stop };
}
