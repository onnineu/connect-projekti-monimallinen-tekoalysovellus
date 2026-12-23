import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { useState } from 'react';
import { useReveal } from '../lib/motion.ts';
import { useUi, type Toast } from '../store/ui.ts';
import { Button, IconButton } from './Button.tsx';
import { Dialog } from './Dialog.tsx';

export function ConfirmDialog() {
  const confirmation = useUi((s) => s.confirmation);
  const close = () => useUi.getState().confirm(null);
  if (!confirmation) return null;
  return (
    <Dialog title={confirmation.title} onClose={close}>
      <div className="px-5 pb-5">
        <p>{confirmation.help}</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button onClick={close}>Peruuta</Button>
          <Button
            variant="danger"
            onClick={() => {
              confirmation.onConfirm();
              close();
            }}
          >
            {confirmation.confirmLabel}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

export function RenameDialog() {
  const renaming = useUi((s) => s.renaming);
  return renaming && <RenameForm {...renaming} />;
}

function RenameForm({ title, onSave }: { title: string; onSave: (title: string) => void }) {
  const [value, setValue] = useState(title);
  const close = () => useUi.getState().rename(null);
  return (
    <Dialog title="Nimeä uudelleen" onClose={close}>
      <form
        className="px-5 pb-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (!value.trim()) return;
          onSave(value);
          close();
        }}
      >
        <input
          autoFocus
          aria-label="Nimi"
          value={value}
          maxLength={100}
          onChange={(event) => setValue(event.target.value)}
          onFocus={(event) => event.target.select()}
          className="block h-11 w-full rounded-lg border border-line bg-canvas px-3 outline-none focus:border-accent max-sm:text-base"
        />
        <div className="mt-5 flex justify-end gap-2">
          <Button onClick={close}>Peruuta</Button>
          <Button type="submit" variant="primary" disabled={!value.trim()}>
            Tallenna nimi
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function Toasts() {
  const toasts = useUi((s) => s.toasts);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-3 top-16 z-50 flex flex-col items-center gap-2 sm:left-auto sm:w-96 sm:items-stretch">
      {toasts.map((toast) => (
        <ToastCard key={toast.id} toast={toast} />
      ))}
    </div>
  );
}

const ICONS = {
  info: <Info size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />,
  error: <CircleAlert size={18} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />,
  success: <CircleCheck size={18} className="mt-0.5 shrink-0 text-ok" aria-hidden="true" />,
};

function ToastCard({ toast }: { toast: Toast }) {
  const card = useReveal<HTMLDivElement>({ y: -8 });
  return (
    <div ref={card} className="pointer-events-auto flex w-full items-start gap-2.5 rounded-xl border border-line bg-surface py-2.5 pr-1.5 pl-3.5 shadow-float">
      {ICONS[toast.kind]}
      <div className="min-w-0 flex-1 py-0.5 text-sm">
        <p className="font-semibold">{toast.title}</p>
        {toast.help && <p className="mt-0.5 text-soft">{toast.help}</p>}
      </div>
      <IconButton label="Sulje ilmoitus" className="size-8!" onClick={() => useUi.getState().dismiss(toast.id)}>
        <X size={15} />
      </IconButton>
    </div>
  );
}
