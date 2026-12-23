import { useEffect, useRef, useState } from 'react';
import { useUi } from '../store/ui.ts';

export function useCopy() {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      useUi.getState().toast({
        kind: 'error',
        title: 'Kopiointi ei onnistunut',
        help: 'Selain esti leikepöydän käytön. Valitse teksti ja kopioi se itse.',
      });
    }
  };
  return { copied, copy };
}
