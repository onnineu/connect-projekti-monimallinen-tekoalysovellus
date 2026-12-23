import { Columns2, TriangleAlert } from 'lucide-react';
import { aiOf } from '../../shared/ais.ts';
import { AI_INFO } from '../lib/ais.ts';
import { useAuth, useConnection, useCurrentModel } from '../store/auth.ts';
import { isStreaming, MAX_PANELS, useChats } from '../store/chats.ts';
import { useUi } from '../store/ui.ts';
import { ModelButton } from './ModelButton.tsx';

export function TopBar() {
  const view = useUi((s) => s.view);
  return (
    <header className="flex h-14 shrink-0 items-center gap-1.5 border-b border-line px-2 sm:px-3">
      {view === 'chat' ? (
        <>
          <ChatControls />
          <ConnectionButton />
        </>
      ) : (
        <h1 className="flex-1 px-2 font-semibold">Compare models</h1>
      )}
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
            label="Change the active chat’s model"
            className={panelCount > 1 ? 'md:hidden' : ''}
          />
        )}
        {/* Rinnakkain jokaisella chatilla on oma mallivalinta otsikossaan. */}
        {panelCount > 1 && <h1 className="px-2 font-semibold max-md:hidden">{panelCount} chats side by side</h1>}
      </div>
      <button
        type="button"
        disabled={panelCount >= MAX_PANELS}
        title={panelCount >= MAX_PANELS ? `You can have up to ${MAX_PANELS} chats open side by side` : 'Open another chat next to this one'}
        aria-label="Open side by side"
        onClick={() => create({ beside: true })}
        className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg px-2.5 text-sm font-medium text-soft transition-colors hover:bg-raised hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Columns2 size={17} aria-hidden="true" />
        <span className="max-sm:hidden">Open side by side</span>
      </button>
    </>
  );
}

/** Aktiivisen chatin tekoälyn yhteys. Tästä pääsee myös irrottamaan sen. */
function ConnectionButton() {
  const model = useCurrentModel(useChats((s) => (s.active ? s.chats[s.active]?.model : '') ?? ''));
  const ai = aiOf(model) ?? 'claude';
  const { name } = AI_INFO[ai];
  const connection = useConnection(ai);
  const offline = useAuth((s) => s.phase === 'offline');
  const open = () => useUi.getState().setConnect(ai);

  if (connection === 'connected') {
    return (
      <button
        type="button"
        onClick={open}
        aria-label={`${name} connected. Open connection details`}
        className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg px-2.5 text-sm font-medium transition-colors hover:bg-raised"
      >
        <span className="size-2 rounded-full bg-ok" aria-hidden="true" />
        <span className="max-sm:hidden">Connected</span>
      </button>
    );
  }

  if (connection === 'unknown' || connection === 'unreachable') {
    if (!offline) return null;
    return (
      <button
        type="button"
        onClick={() => void useAuth.getState().refresh()}
        className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg px-2.5 text-sm font-medium text-danger hover:bg-raised"
      >
        <TriangleAlert size={16} aria-hidden="true" />
        Offline<span className="max-sm:hidden">, try again</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={open}
      aria-label={`${connection === 'rejected' ? 'Reconnect' : 'Connect'} ${name}`}
      className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg bg-accent-fill px-3 text-sm font-medium text-white transition-[filter] hover:brightness-110"
    >
      <span>
        {connection === 'rejected' ? 'Reconnect' : 'Connect'}
        <span className="max-sm:hidden"> {name}</span>
      </span>
    </button>
  );
}
