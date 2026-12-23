import { Columns2, Link2, Menu as MenuIcon, TriangleAlert } from 'lucide-react';
import { formatMoney } from '../lib/format.ts';
import { useAuth } from '../store/auth.ts';
import { isStreaming, MAX_PANELS, useChats } from '../store/chats.ts';
import { useUi } from '../store/ui.ts';
import { IconButton } from './Button.tsx';
import { ModelButton } from './ModelButton.tsx';

export function TopBar() {
  const view = useUi((s) => s.view);
  return (
    <header className="flex h-14 shrink-0 items-center gap-1.5 border-b border-line px-2 sm:px-3">
      <IconButton label="Avaa valikko" className="lg:hidden" onClick={() => useUi.getState().setSidebar(true)}>
        <MenuIcon size={20} />
      </IconButton>
      {view === 'chat' ? <ChatControls /> : <h1 className="flex-1 px-2 font-semibold">Mallien vertailu</h1>}
      <ConnectionButton />
    </header>
  );
}

function ChatControls() {
  const active = useChats((s) => (s.active ? s.chats[s.active] : undefined));
  const panelCount = useChats((s) => s.open.length);
  const { create, setModel } = useChats.getState();
  return (
    <>
      <div className="flex min-w-0 flex-1 items-center">
        {active && (
          <ModelButton
            model={active.model}
            disabled={isStreaming(active)}
            onPick={(model) => setModel(active.id, model)}
            label="Vaihda aktiivisen chatin mallia"
            className={panelCount > 1 ? 'md:hidden' : ''}
          />
        )}
        {/* Rinnakkain jokaisella chatilla on oma mallivalinta otsikossaan. */}
        {panelCount > 1 && <h1 className="px-2 font-semibold max-md:hidden">{panelCount} chattia rinnakkain</h1>}
      </div>
      <button
        type="button"
        disabled={panelCount >= MAX_PANELS}
        title={panelCount >= MAX_PANELS ? `Enintään ${MAX_PANELS} chattia voi olla auki rinnakkain` : 'Avaa toinen chat nykyisen rinnalle'}
        aria-label="Avaa chat rinnalle"
        onClick={() => create({ beside: true })}
        className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg px-2.5 text-sm font-medium text-soft transition-colors hover:bg-raised hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Columns2 size={17} aria-hidden="true" />
        <span className="max-sm:hidden">Avaa rinnalle</span>
      </button>
    </>
  );
}

function ConnectionButton() {
  const { phase, status } = useAuth();
  const open = () => useUi.getState().setConnect(true);

  if (phase === 'loading') return <span className="h-9 w-28 shrink-0 max-sm:w-9" />;

  if (phase === 'connected') {
    const money = status?.balance != null ? formatMoney(status.balance) : null;
    return (
      <button
        type="button"
        onClick={open}
        aria-label={`OpenRouter yhdistetty${money ? `, saldo ${money}` : ''}. Avaa tilin tiedot`}
        className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg px-2.5 text-sm font-medium transition-colors hover:bg-raised"
      >
        <span className="size-2 rounded-full bg-ok" aria-hidden="true" />
        <span className="max-sm:hidden">Yhdistetty</span>
        {money && <span className="text-soft tabular-nums max-sm:text-[13px]">{money}</span>}
      </button>
    );
  }

  if (phase === 'offline') {
    return (
      <button
        type="button"
        onClick={() => void useAuth.getState().refresh()}
        className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg px-2.5 text-sm font-medium text-danger hover:bg-raised"
      >
        <TriangleAlert size={16} aria-hidden="true" />
        Ei yhteyttä<span className="max-sm:hidden">, yritä uudelleen</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={open}
      className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg bg-accent-fill px-3 text-sm font-medium text-white transition-[filter] hover:brightness-110"
    >
      <Link2 size={16} aria-hidden="true" />
      {phase === 'expired' ? 'Yhdistä uudelleen' : <span>Yhdistä<span className="max-sm:hidden"> OpenRouter</span></span>}
    </button>
  );
}
