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
    <Dialog title={connected ? 'OpenRouter-tilisi' : 'Yhdistä OpenRouter'} onClose={() => setOpen(false)}>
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
          <p className="font-semibold">Kirjautuminen on vanhentunut</p>
          <p className="mt-1">Yhdistä tilisi uudelleen. Keskustelusi ovat tallessa tässä selaimessa.</p>
        </div>
      )}
      <p>
        Connect AI käyttää tekoälymalleja OpenRouter-palvelun kautta. Maksat vain omasta käytöstäsi suoraan OpenRouterille, etkä
        tarvitse erillisiä tilejä Claudeen, ChatGPT:hen tai Geminiin.
      </p>
      <a href={LOGIN_URL} className={buttonClass('primary', 'mt-4 h-11 w-full')}>
        Yhdistä OpenRouter
        <ArrowRight size={17} aria-hidden="true" />
      </a>
      <p className="mt-2 text-sm text-soft">
        Kirjaudut OpenRouterin omalla sivulla ja palaat sitten tänne. Connect AI ei näe salasanaasi.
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
    useUi.getState().toast({ kind: 'success', title: 'API-avain on yhdistetty' });
  };

  if (!open) {
    return (
      <div className="mt-5 border-t border-line pt-4">
        <Button className="w-full" onClick={() => setOpen(true)}>
          <KeyRound size={16} aria-hidden="true" />
          Yhdistä omalla API-avaimella
        </Button>
        <p className="mt-2 text-sm text-soft">Vaihtoehto, jos olet jo luonut avaimen OpenRouterissa.</p>
      </div>
    );
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="mt-5 border-t border-line pt-4">
      <label htmlFor={field} className="font-semibold">
        OpenRouter API-avain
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
        Avain salataan evästeeseen, jota sivun koodi ei voi lukea. Sitä ei näytetä enää kokonaan.{' '}
        <a href="https://openrouter.ai/settings/keys" target="_blank" rel="noopener noreferrer" className="text-accent underline underline-offset-2">
          Luo avain OpenRouterissa
        </a>
      </p>
      {error && (
        <div className="mt-3">
          <ErrorNotice error={error.code === 'forbidden' ? { code: 'server' } : error} />
        </div>
      )}
      <Button type="submit" variant="primary" disabled={!key.trim() || busy} className="mt-4 w-full">
        {busy ? 'Tarkistetaan avainta' : 'Yhdistä avaimella'}
      </Button>
    </form>
  );
}

function Account() {
  const status = useAuth((s) => s.status);
  const [busy, setBusy] = useState(false);
  if (!status) return null;

  const rows: [string, string][] = [
    ['Yhdistetty', status.method === 'oauth' ? 'OpenRouter-kirjautumisella' : 'Omalla API-avaimella'],
    ['Avain', `päättyy ${status.keyHint}`],
  ];
  if (status.balance != null) rows.push(['Saldo', formatMoney(status.balance)]);
  if (status.usage != null) rows.push(['Tällä avaimella käytetty', formatMoney(status.usage)]);
  if (status.limit != null) {
    rows.push(['Kuluraja', `${formatMoney(status.limit)}, jäljellä ${formatMoney(Math.max(0, status.limitRemaining ?? 0))}`]);
  }
  if (status.expiresAt) rows.push(['Voimassa', `${formatDate(status.expiresAt)} asti`]);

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
      {!status.verified && <p className="mt-2 text-sm text-soft">Tilin tietoja ei saatu juuri nyt OpenRouterista.</p>}
      {status.verified && status.balance == null && (
        <p className="mt-2 text-sm text-soft">OpenRouter ei anna tilin saldoa tälle avaimelle. Näet sen OpenRouterin sivulta.</p>
      )}
      <a
        href="https://openrouter.ai/settings/credits"
        target="_blank"
        rel="noopener noreferrer"
        className={buttonClass('secondary', 'mt-4 w-full')}
      >
        Lisää saldoa OpenRouterissa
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
          Irrota tili
        </Button>
        <p className="mt-2 text-sm text-soft">
          Connect AI unohtaa avaimen heti, ja keskustelut jäävät selaimeesi. Avain on silti olemassa OpenRouterissa, kunnes{' '}
          <a href={status.keyUrl} target="_blank" rel="noopener noreferrer" className="text-accent underline underline-offset-2">
            poistat sen siellä
          </a>
          .
        </p>
      </div>
    </>
  );
}
