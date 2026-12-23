import { Lock, Menu as MenuIcon, Plus, Share, TriangleAlert } from 'lucide-react';
import { aiOf, type Ai } from '../../shared/ais.ts';
import { AI_INFO } from '../lib/ais.ts';
import { IN_CLAUDE } from '../lib/claude.ts';
import { RAIL } from '../lib/models.ts';
import { useConnection, useCurrentModel, type Connection } from '../store/auth.ts';
import { useChats } from '../store/chats.ts';
import { useUi } from '../store/ui.ts';
import { AiLogo } from './AiLogo.tsx';
import { IconButton } from './Button.tsx';
import { focusMessage } from './ChatView.tsx';

/** Vasemman reunan palkki: painallus yhdistää tekoälyn tai aloittaa keskustelun sen kanssa. */
export function AiRail() {
  const view = useUi((s) => s.view);
  const model = useCurrentModel(useChats((s) => (s.active ? s.chats[s.active]?.model : '') ?? ''));
  const active = view === 'chat' ? aiOf(model) : null;
  return (
    <nav aria-label="AIs" className="flex w-14 shrink-0 flex-col items-center overflow-y-auto border-r border-line bg-surface [scrollbar-width:none] sm:w-19">
      <div className="flex h-14 shrink-0 items-center lg:hidden">
        <IconButton label="Open menu" onClick={() => useUi.getState().setSidebar(true)}>
          <MenuIcon size={20} />
        </IconButton>
      </div>
      <ul className="flex w-full flex-col gap-1 py-1.5 lg:py-3">
        {RAIL.map((ai) => (
          <RailItem key={ai} ai={ai} active={ai === active} />
        ))}
      </ul>
      {IN_CLAUDE && <ShareButton />}
    </nav>
  );
}

/** Claude avaa oman jakovalikkonsa tästä. Painike näkyy vain niille, jotka saavat jakaa sivun. */
function ShareButton() {
  return (
    <claude-share hidden className="mt-auto mb-3">
      <button type="button" className="flex flex-col items-center gap-1 text-soft hover:text-ink">
        <span className="flex size-10 items-center justify-center rounded-xl hover:bg-raised">
          <Share size={18} aria-hidden="true" />
        </span>
        <span className="text-[11px] leading-none font-medium sm:text-xs sm:leading-none">Share</span>
      </button>
    </claude-share>
  );
}

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'claude-share': React.HTMLAttributes<HTMLElement>;
    }
  }
}

const HINTS: Record<Connection, (name: string) => string> = {
  unreachable: (name) => `${name} isn’t available here`,
  unknown: (name) => name,
  none: (name) => `Connect ${name}`,
  rejected: (name) => `Reconnect ${name}`,
  connected: (name) => `Chat with ${name}`,
};

function RailItem({ ai, active }: { ai: Ai; active: boolean }) {
  const { name } = AI_INFO[ai];
  const connection = useConnection(ai);
  const hint = HINTS[connection](name);

  const onClick = () => {
    if (connection !== 'connected' && connection !== 'unknown') {
      useUi.getState().setConnect(ai);
      return;
    }
    useChats.getState().talkTo(ai);
    focusMessage();
  };

  return (
    <li className="relative">
      {active && <span aria-hidden="true" className="absolute inset-y-2 left-0 w-0.75 rounded-r-full bg-accent" />}
      <button
        type="button"
        onClick={onClick}
        title={hint}
        aria-label={hint}
        aria-current={active ? 'true' : undefined}
        className="group flex w-full flex-col items-center gap-1 py-1.5"
      >
        <span className={`relative flex size-11 items-center justify-center rounded-xl transition-colors group-hover:bg-raised ${active ? 'bg-raised' : ''}`}>
          <span className={connection === 'none' || connection === 'unreachable' ? 'opacity-55 transition-opacity group-hover:opacity-100' : ''}>
            <AiLogo ai={ai} size={26} />
          </span>
          <Badge connection={connection} />
        </span>
        <span className={`text-[11px] leading-none font-medium sm:text-xs sm:leading-none ${active ? 'text-ink' : 'text-soft'}`}>{name}</span>
      </button>
    </li>
  );
}

function Badge({ connection }: { connection: Connection }) {
  const style = 'absolute -right-0.5 -bottom-0.5 flex items-center justify-center rounded-full border-2 border-surface';
  if (connection === 'connected') return <span className={`${style} size-3.5 bg-ok`} />;
  if (connection === 'none') {
    return (
      <span className={`${style} size-5 bg-accent-fill text-white`}>
        <Plus size={12} strokeWidth={3} aria-hidden="true" />
      </span>
    );
  }
  if (connection === 'unreachable') {
    return (
      <span className={`${style} size-5 bg-raised text-soft`}>
        <Lock size={10} strokeWidth={3} aria-hidden="true" />
      </span>
    );
  }
  if (connection === 'rejected') {
    return (
      <span className={`${style} size-5 bg-danger text-surface`}>
        <TriangleAlert size={10} strokeWidth={3} aria-hidden="true" />
      </span>
    );
  }
  return null;
}
