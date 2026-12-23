import { ExternalLink } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { aiOf, type Ai } from '../../shared/ais.ts';
import type { ApiError } from '../../shared/errors.ts';
import { AI_INFO } from '../lib/ais.ts';
import { describeError } from '../lib/errorTexts.ts';
import { anyModel } from '../lib/models.ts';
import { useAuth, useConnection } from '../store/auth.ts';
import { useChats } from '../store/chats.ts';
import { useModels } from '../store/models.ts';
import { useUi } from '../store/ui.ts';
import { Button, buttonClass } from './Button.tsx';
import { focusMessage } from './ChatView.tsx';
import { Dialog } from './Dialog.tsx';
import { ErrorBox } from './ErrorNotice.tsx';

export function ConnectDialog() {
  const ai = useUi((s) => s.connecting);
  return ai && <ConnectionDialog key={ai} ai={ai} />;
}

function ConnectionDialog({ ai }: { ai: Ai }) {
  const connected = useConnection(ai) === 'connected';
  const { name } = AI_INFO[ai];
  return (
    <Dialog title={connected ? `${name} is connected` : `Connect ${name}`} onClose={() => useUi.getState().setConnect(null)}>
      <div className="overflow-y-auto px-5 pb-5">{connected ? <Connected ai={ai} /> : <KeyForm ai={ai} />}</div>
    </Dialog>
  );
}

function KeyForm({ ai }: { ai: Ai }) {
  const { name, company, keysUrl, keyPlaceholder, note } = AI_INFO[ai];
  const rejected = useConnection(ai) === 'rejected';
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(rejected ? { code: 'invalid_key' } : null);
  const field = useId();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!key.trim() || busy) return;
    setBusy(true);
    setError(null);
    const problem = await useAuth.getState().connect(ai, key);
    setBusy(false);
    if (problem) {
      setError(problem);
      return;
    }
    const ui = useUi.getState();
    ui.setConnect(null);
    ui.toast({ kind: 'success', title: `${name} connected` });
    if (ui.view === 'chat') {
      // Rinnakkaisista chateista mikään ei saa vaihtua, jos tekoäly on jo niissä.
      const { chats, open, talkTo } = useChats.getState();
      if (!open.some((id) => aiOf(chats[id]?.model) === ai)) talkTo(ai);
      focusMessage();
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)}>
      {error && (
        <div className="mb-4">
          <ErrorBox {...connectProblem(error, ai)} />
        </div>
      )}
      <ol className="space-y-5">
        <li>
          <p className="font-semibold">1. Create a key at {company}</p>
          <p className="mt-0.5 text-sm text-soft">Sign in with your own account, create a key and copy it.</p>
          <a href={keysUrl} target="_blank" rel="noopener noreferrer" className={buttonClass('secondary', 'mt-2.5 w-full')}>
            Open {company}
            <ExternalLink size={15} aria-hidden="true" />
          </a>
        </li>
        <li>
          <label htmlFor={field} className="font-semibold">
            2. Paste the key here
          </label>
          <input
            id={field}
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={key}
            onChange={(event) => setKey(event.target.value)}
            placeholder={keyPlaceholder}
            className="mt-2 block h-11 w-full rounded-lg border border-line bg-canvas px-3 font-mono text-sm outline-none focus:border-accent max-sm:text-base"
          />
          <p className="mt-2 text-sm text-soft">
            The key is encrypted and saved only in this browser. Never type your {company} password here.
          </p>
        </li>
      </ol>
      <Button type="submit" variant="primary" disabled={!key.trim() || busy} className="mt-5 h-11! w-full">
        {busy ? 'Checking the key' : `Connect ${name}`}
      </Button>
      <p className="mt-4 border-t border-line pt-4 text-sm text-soft">{note}</p>
    </form>
  );
}

/** Yhdistettäessä sama virhe tarkoittaa osin eri asiaa kuin keskustelussa. */
function connectProblem(error: ApiError, ai: Ai): { title: string; help: string } {
  if (error.code === 'forbidden') {
    return { title: 'This key has too few permissions', help: `Create a key at ${AI_INFO[ai].company} without restrictions and paste it here.` };
  }
  return describeError(error, anyModel(ai));
}

function Connected({ ai }: { ai: Ai }) {
  const { name, company, keysUrl, billingUrl } = AI_INFO[ai];
  const hint = useAuth((s) => s.keys[ai]);
  const count = useModels((s) => s.lists[ai]?.models.length ?? 0);
  const [busy, setBusy] = useState(false);

  return (
    <>
      <dl className="divide-y divide-line">
        <Row label="Your key" value={`ends in ${hint}`} />
        {count > 0 && <Row label="Models you can use" value={String(count)} />}
      </dl>
      <a href={billingUrl} target="_blank" rel="noopener noreferrer" className={buttonClass('secondary', 'mt-4 w-full')}>
        See costs at {company}
        <ExternalLink size={15} aria-hidden="true" />
      </a>
      <Button
        variant="danger"
        className="mt-2.5 w-full"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await useAuth.getState().disconnect(ai);
          setBusy(false);
        }}
      >
        Disconnect {name}
      </Button>
      <p className="mt-3 text-sm text-soft">
        Disconnecting removes the key from this browser. Your chats stay. The key itself keeps working until{' '}
        <a href={keysUrl} target="_blank" rel="noopener noreferrer" className="text-accent underline underline-offset-2">
          you delete it at {company}
        </a>
        .
      </p>
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 py-2.5">
      <dt className="text-soft">{label}</dt>
      <dd className="text-right font-medium tabular-nums">{value}</dd>
    </div>
  );
}
