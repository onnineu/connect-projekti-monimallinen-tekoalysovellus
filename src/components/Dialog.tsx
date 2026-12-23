import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useReveal } from '../lib/motion.ts';
import { IconButton } from './Button.tsx';

/** Selaimen oma dialog-elementti hoitaa kohdistuksen, Esc-näppäimen ja taustan lukituksen. */
export function Dialog({
  title,
  onClose,
  children,
  className = 'max-w-md',
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useReveal<HTMLDivElement>({ y: 14 });
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => {
        if (event.target === dialog.current) onClose();
      }}
      className={`m-auto w-full bg-transparent p-0 max-sm:mb-0 max-sm:max-w-none ${className}`}
    >
      <div
        ref={panel}
        className="flex max-h-[90dvh] flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-float max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0"
      >
        <header className="flex items-center justify-between gap-3 py-3 pr-3 pl-5">
          <h2 id={titleId} className="text-[17px] font-semibold">
            {title}
          </h2>
          <IconButton label="Sulje" onClick={onClose}>
            <X size={18} />
          </IconButton>
        </header>
        {children}
      </div>
    </dialog>
  );
}
