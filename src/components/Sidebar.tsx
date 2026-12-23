import { Columns2, Columns3, MessageSquare, Moon, Pencil, Plus, Sun, Trash2, X } from 'lucide-react';
import { gsap } from 'gsap';
import { useEffect, useRef, type ReactNode } from 'react';
import { isStreaming, MAX_PANELS, useChats } from '../store/chats.ts';
import { useCompare } from '../store/compare.ts';
import { useUi, type View } from '../store/ui.ts';
import { Logo, ModelMark } from './Brand.tsx';
import { Button, IconButton } from './Button.tsx';
import { Menu, type MenuItem } from './Menu.tsx';

export function Sidebar() {
  const open = useUi((s) => s.sidebarOpen);
  const setOpen = useUi((s) => s.setSidebar);
  const drawer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduced) gsap.fromTo(drawer.current, { x: -24, opacity: 0 }, { x: 0, opacity: 1, duration: 0.22, ease: 'power2.out', clearProps: 'all' });
    drawer.current?.querySelector('button')?.focus();
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  return (
    <>
      {open && <div className="fixed inset-0 z-30 bg-black/55 lg:hidden" onClick={() => setOpen(false)} aria-hidden="true" />}
      <div
        ref={drawer}
        className={`z-40 flex w-72 shrink-0 flex-col border-r border-line bg-surface max-lg:fixed max-lg:inset-y-0 max-lg:left-0 max-lg:w-[min(19rem,86vw)] ${open ? '' : 'max-lg:hidden'}`}
      >
        <SidebarContent close={() => setOpen(false)} />
      </div>
    </>
  );
}

function SidebarContent({ close }: { close: () => void }) {
  const view = useUi((s) => s.view);
  const setView = useUi((s) => s.setView);
  const theme = useUi((s) => s.theme);
  const setTheme = useUi((s) => s.setTheme);
  const createChat = useChats((s) => s.create);
  const startNew = useCompare((s) => s.startNew);

  return (
    <>
      <div className="flex h-14 items-center justify-between pr-2.5 pl-4">
        <span className="flex items-center gap-2.5 text-lg font-bold tracking-tight">
          <Logo /> Connect
        </span>
        <IconButton label="Sulje valikko" className="lg:hidden" onClick={close}>
          <X size={18} />
        </IconButton>
      </div>

      <nav aria-label="Näkymä" className="mx-3 mt-1 grid grid-cols-2 gap-1 rounded-xl bg-canvas p-1">
        <ViewTab view="chat" current={view} onSelect={setView} icon={<MessageSquare size={15} aria-hidden="true" />}>
          Chat
        </ViewTab>
        <ViewTab view="compare" current={view} onSelect={setView} icon={<Columns3 size={15} aria-hidden="true" />}>
          Vertailu
        </ViewTab>
      </nav>

      <div className="px-3 pt-3 pb-2">
        <Button
          variant="primary"
          className="w-full"
          onClick={() => {
            if (view === 'chat') createChat();
            else startNew();
            close();
          }}
        >
          <Plus size={17} aria-hidden="true" />
          {view === 'chat' ? 'Uusi keskustelu' : 'Uusi vertailu'}
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {view === 'chat' ? <ChatList close={close} /> : <ComparisonList close={close} />}
      </div>

      <div className="border-t border-line p-2">
        <DeleteAll />
        <button
          type="button"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          className="flex h-9.5 w-full items-center gap-2.5 rounded-lg px-2.5 text-sm text-soft hover:bg-raised hover:text-ink"
        >
          {theme === 'dark' ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
          {theme === 'dark' ? 'Vaalea teema' : 'Tumma teema'}
        </button>
        <p className="px-2.5 pt-1.5 pb-1 text-xs text-soft">Keskustelut tallentuvat vain tähän selaimeen.</p>
      </div>
    </>
  );
}

function ViewTab({
  view,
  current,
  onSelect,
  icon,
  children,
}: {
  view: View;
  current: View;
  onSelect: (view: View) => void;
  icon: ReactNode;
  children: ReactNode;
}) {
  const selected = view === current;
  return (
    <button
      type="button"
      aria-current={selected ? 'page' : undefined}
      onClick={() => onSelect(view)}
      className={`flex h-9 items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors ${selected ? 'bg-raised text-ink' : 'text-soft hover:text-ink'}`}
    >
      {icon}
      {children}
    </button>
  );
}

function ListItem({
  title,
  marks,
  selected,
  busy,
  onOpen,
  items,
}: {
  title: string;
  marks: string[];
  selected: boolean;
  busy: boolean;
  onOpen: () => void;
  items: MenuItem[];
}) {
  return (
    <li className={`group flex items-center rounded-lg pr-0.5 transition-colors hover:bg-raised ${selected ? 'bg-raised' : ''}`}>
      <button
        type="button"
        onClick={onOpen}
        aria-current={selected ? 'true' : undefined}
        className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-lg pl-2.5 text-left text-sm"
      >
        <span className={`flex shrink-0 -space-x-0.5 ${busy ? 'animate-pulse' : ''}`}>
          {marks.map((model, index) => (
            <ModelMark key={`${model}-${index}`} model={model} size={10} />
          ))}
        </span>
        <span className="truncate">{title}</span>
        {busy && <span className="sr-only">, vastaus kesken</span>}
      </button>
      <Menu label={`Toiminnot: ${title}`} items={items} className="size-8! lg:opacity-0 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100" />
    </li>
  );
}

function ChatList({ close }: { close: () => void }) {
  const { chats, open, active, show } = useChats();
  const list = Object.values(chats).sort((a, b) => b.updatedAt - a.updatedAt);
  return (
    <ul aria-label="Keskustelut" className="space-y-0.5">
      {list.map((chat) => (
        <ListItem
          key={chat.id}
          title={chat.title}
          marks={[chat.model]}
          selected={open.includes(chat.id)}
          busy={isStreaming(chat)}
          onOpen={() => {
            show(chat.id);
            close();
          }}
          items={[
            {
              label: 'Avaa rinnalle',
              icon: <Columns2 size={15} />,
              disabled: open.includes(chat.id) || open.length >= MAX_PANELS || !active,
              onSelect: () => {
                show(chat.id, { beside: true });
                close();
              },
            },
            ...chatActions(chat.id),
          ]}
        />
      ))}
    </ul>
  );
}

/** Nimeä ja poista. Samat toiminnot sivupalkissa ja chatin otsikossa. */
export function chatActions(id: string): MenuItem[] {
  const { chats, rename, remove } = useChats.getState();
  const title = chats[id]?.title ?? '';
  const ui = useUi.getState();
  return [
    { label: 'Nimeä uudelleen', icon: <Pencil size={15} />, onSelect: () => ui.rename({ title, onSave: (next) => rename(id, next) }) },
    {
      label: 'Poista',
      icon: <Trash2 size={15} />,
      danger: true,
      onSelect: () =>
        ui.confirm({
          title: 'Poistetaanko keskustelu?',
          help: `"${title}" poistetaan tästä selaimesta pysyvästi.`,
          confirmLabel: 'Poista keskustelu',
          onConfirm: () => remove(id),
        }),
    },
  ];
}

function ComparisonList({ close }: { close: () => void }) {
  const { comparisons, current, show, rename, remove } = useCompare();
  const ui = useUi.getState();
  const list = Object.values(comparisons).sort((a, b) => b.updatedAt - a.updatedAt);
  if (list.length === 0) return <p className="px-2.5 py-3 text-sm text-soft">Tekemäsi vertailut tulevat tähän.</p>;
  return (
    <ul aria-label="Vertailut" className="space-y-0.5">
      {list.map((comparison) => (
        <ListItem
          key={comparison.id}
          title={comparison.title}
          marks={comparison.answers.map((a) => a.model)}
          selected={comparison.id === current}
          busy={[...comparison.answers, comparison.merged].some((a) => a?.status === 'streaming')}
          onOpen={() => {
            show(comparison.id);
            close();
          }}
          items={[
            {
              label: 'Nimeä uudelleen',
              icon: <Pencil size={15} />,
              onSelect: () => ui.rename({ title: comparison.title, onSave: (next) => rename(comparison.id, next) }),
            },
            {
              label: 'Poista',
              icon: <Trash2 size={15} />,
              danger: true,
              onSelect: () =>
                ui.confirm({
                  title: 'Poistetaanko vertailu?',
                  help: `"${comparison.title}" poistetaan tästä selaimesta pysyvästi.`,
                  confirmLabel: 'Poista vertailu',
                  onConfirm: () => remove(comparison.id),
                }),
            },
          ]}
        />
      ))}
    </ul>
  );
}

function DeleteAll() {
  const chatCount = useChats((s) => Object.values(s.chats).filter((c) => c.messages.length > 0).length);
  const compareCount = useCompare((s) => Object.keys(s.comparisons).length);
  if (chatCount + compareCount === 0) return null;
  return (
    <button
      type="button"
      onClick={() =>
        useUi.getState().confirm({
          title: 'Poistetaanko kaikki keskustelut?',
          help: `Tästä selaimesta poistetaan pysyvästi kaikki keskustelut (${chatCount}) ja vertailut (${compareCount}). Tätä ei voi perua.`,
          confirmLabel: 'Poista kaikki',
          onConfirm: () => {
            void useCompare.getState().removeAll();
            void useChats.getState().removeAll();
          },
        })
      }
      className="flex h-9.5 w-full items-center gap-2.5 rounded-lg px-2.5 text-sm text-soft hover:bg-raised hover:text-ink"
    >
      <Trash2 size={16} aria-hidden="true" />
      Poista kaikki keskustelut
    </button>
  );
}
