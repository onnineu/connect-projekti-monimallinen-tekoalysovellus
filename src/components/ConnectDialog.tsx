import { ArrowRight, ExternalLink, KeyRound } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import type { ApiError } from '../../shared/errors.ts';
import { LOGIN_URL } from '../lib/api.ts';
import { formatDate, formatMoney } from '../lib/format.ts';
import { useAuth } from '../store/auth.ts';
import { useUi } from '../store/ui.ts';
import { Button, buttonClass } from './Button.tsx';
import { Dialog } from './Dialog.tsx';
import { ErrorNotice } from './ErrorNotice.tsx';

export function ConnectDialog() {
  const open = useUi((s) => s.connectOpen);
  const setOpen = useUi((s) => s.setConnect);
  const connected = useAuth((s) => s.phase === 'connected');
  if (!open) return null;
  return (
    <Dialog title={connected ? 'Your OpenRouter account' : 'Connect OpenRouter'} onClose={() => setOpen(false)}>
      <div className="overflow-y-auto px-5 pb-5">{connected ? <Account /> : <ConnectOptions />}</div>
    </Dialog>
  );
}

function ConnectOptions() {
  const phase = useAuth((s) => s.phase);
  return (
    <>
      {phase === 'expired' && (
        <div className="mb-4 rounded-xl bg-danger-tint px-4 py-3 text-sm">
          <p className="font-semibold">Your sign-in has expired</p>
          <p className="mt-1">Connect your account again. Your chats are still saved in this browser.</p>
        </div>
      )}
      <p>
        Connect AI uses AI models through OpenRouter. You pay OpenRouter directly, only for what you use, and you don’t need
        separate accounts for Claude, ChatGPT or Gemini.
      </p>
      <a href={LOGIN_URL} className={buttonClass('primary', 'mt-4 h-11 w-full')}>
        Connect OpenRouter
        <ArrowRight size={17} aria-hidden="true" />
      </a>
      <p className="mt-2 text-sm text-soft">
        You sign in on OpenRouter’s own page and then come back here. Connect AI never sees your password.
      </p>
      <KeyForm />
    </>
  );
}

function KeyForm() {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const field = useId();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!key.trim() || busy) return;
    setBusy(true);
    setError(null);
    const problem = await useAuth.getState().useKey(key);
    setBusy(false);
    if (problem) {
      setError(problem);
      return;
    }
    setKey('');
    useUi.getState().setConnect(false);
    useUi.getState().toast({ kind: 'success', title: 'API key connected' });
  };

  if (!open) {
    return (
      <div className="mt-5 border-t border-line pt-4">
        <Button className="w-full" onClick={() => setOpen(true)}>
          <KeyRound size={16} aria-hidden="true" />
          Use your own API key
        </Button>
        <p className="mt-2 text-sm text-soft">An alternative if you’ve already created a key in OpenRouter.</p>
      </div>
    );
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="mt-5 border-t border-line pt-4">
      <label htmlFor={field} className="font-semibold">
        OpenRouter API key
      </label>
      <input
        id={field}
        type="password"
        autoFocus
        autoComplete="off"
        spellCheck={false}
        value={key}
        onChange={(event) => setKey(event.target.value)}
        placeholder="sk-or-…"
        className="mt-1.5 block h-11 w-full rounded-lg border border-line bg-canvas px-3 font-mono text-sm outline-none focus:border-accent max-sm:text-base"
      />
      <p className="mt-2 text-sm text-soft">
        The key is encrypted in a cookie that the page’s code can’t read. It’s never shown in full again.{' '}
        <a href="https://openrouter.ai/settings/keys" target="_blank" rel="noopener noreferrer" className="text-accent underline underline-offset-2">
          Create a key in OpenRouter
        </a>
      </p>
      {error && (
        <div className="mt-3">
          <ErrorNotice error={error.code === 'forbidden' ? { code: 'server' } : error} />
        </div>
      )}
      <Button type="submit" variant="primary" disabled={!key.trim() || busy} className="mt-4 w-full">
        {busy ? 'Checking the key' : 'Connect with key'}
      </Button>
    </form>
  );
}

function Account() {
  const status = useAuth((s) => s.status);
  const [busy, setBusy] = useState(false);
  if (!status) return null;

  const rows: [string, string][] = [
    ['Connected with', status.method === 'oauth' ? 'OpenRouter sign-in' : 'Your own API key'],
    ['Key', `ends in ${status.keyHint}`],
  ];
  if (status.balance != null) rows.push(['Balance', formatMoney(status.balance)]);
  if (status.usage != null) rows.push(['Used with this key', formatMoney(status.usage)]);
  if (status.limit != null) {
    rows.push(['Spending limit', `${formatMoney(status.limit)}, ${formatMoney(Math.max(0, status.limitRemaining ?? 0))} left`]);
  }
  if (status.expiresAt) rows.push(['Valid until', formatDate(status.expiresAt)]);

  return (
    <>
      <dl className="divide-y divide-line">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 py-2.5">
            <dt className="text-soft">{label}</dt>
            <dd className="text-right font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {!status.verified && <p className="mt-2 text-sm text-soft">Couldn’t get your account details from OpenRouter right now.</p>}
      {status.verified && status.balance == null && (
        <p className="mt-2 text-sm text-soft">OpenRouter doesn’t share the account balance with this key. You can see it on OpenRouter’s site.</p>
      )}
      <a
        href="https://openrouter.ai/settings/credits"
        target="_blank"
        rel="noopener noreferrer"
        className={buttonClass('secondary', 'mt-4 w-full')}
      >
        Add credits in OpenRouter
        <ExternalLink size={15} aria-hidden="true" />
      </a>
      <div className="mt-5 border-t border-line pt-4">
        <Button
          variant="danger"
          className="w-full"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await useAuth.getState().logout();
            setBusy(false);
          }}
        >
          Disconnect account
        </Button>
        <p className="mt-2 text-sm text-soft">
          Connect AI forgets the key right away, and your chats stay in your browser. The key still exists in OpenRouter until{' '}
          <a href={status.keyUrl} target="_blank" rel="noopener noreferrer" className="text-accent underline underline-offset-2">
            you delete it there
          </a>
          .
        </p>
      </div>
    </>
  );
}
