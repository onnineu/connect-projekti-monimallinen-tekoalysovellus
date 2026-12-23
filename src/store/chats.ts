import { create } from 'zustand';
import { newAnswer, runAnswer, settleAnswer } from '../lib/answer.ts';
import { cancelSave, db, saveSoon } from '../lib/db.ts';
import { titleFrom } from '../lib/format.ts';
import { AUTO_MODEL, defaultModel } from '../lib/models.ts';
import type { OutgoingMessage } from '../lib/stream.ts';
import type { AssistantMessage, Category, Chat, Message } from '../lib/types.ts';
import { ensureConnected, noteAnswer } from './auth.ts';
import { useModels } from './models.ts';
import { readSetting, useUi, writeSetting } from './ui.ts';

export const MAX_PANELS = 4;
export const NEW_TITLE = 'New chat';
/** Oletusnimi ennen kuin sovellus käännettiin englanniksi. Selaimiin on voinut jäädä sillä tallennettuja keskusteluja. */
const OLD_TITLE = 'Uusi keskustelu';

interface ChatsState {
  chats: Record<string, Chat>;
  /** Rinnakkain auki olevat chatit vasemmalta oikealle. */
  open: string[];
  active: string | null;
  drafts: Record<string, string>;
  ready: boolean;
  init: () => Promise<void>;
  create: (options?: { model?: string; beside?: boolean }) => string;
  /** Avaa Claude-, GPT- ja Gemini-chatit rinnakkain. */
  openTrio: () => Promise<void>;
  show: (id: string, options?: { beside?: boolean }) => void;
  closePanel: (id: string) => void;
  setActive: (id: string) => void;
  setDraft: (id: string, text: string) => void;
  rename: (id: string, title: string) => void;
  setModel: (id: string, model: string) => void;
  remove: (id: string) => void;
  removeAll: () => Promise<void>;
  send: (id: string, text: string) => void;
  retry: (id: string) => void;
  stop: (id: string) => void;
}

/** Jokaisella chatilla on oma keskeytys, joten yhden pysäytys ei vaikuta muihin. */
const running = new Map<string, AbortController>();

export const isStreaming = (chat: Chat | undefined) => {
  const last = chat?.messages.at(-1);
  return last?.role === 'assistant' && last.status === 'streaming';
};

/** Mallille lähetettävä historia. Tyhjiksi jääneet vastaukset jätetään pois. */
export function toOutgoing(messages: Message[]): OutgoingMessage[] {
  return messages.filter((m) => m.content.trim()).map(({ role, content }) => ({ role, content }));
}

function readDrafts(): Record<string, string> {
  try {
    return JSON.parse(sessionStorage.getItem('connect.drafts') ?? '{}');
  } catch {
    return {};
  }
}

export const useChats = create<ChatsState>()((set, get) => {
  const persistPanels = () => writeSetting('panels', JSON.stringify({ open: get().open, active: get().active }));

  const setPanels = (open: string[], active: string | null) => {
    set({ open, active });
    persistPanels();
  };

  const update = (id: string, change: (chat: Chat) => Chat) => {
    const chat = get().chats[id];
    if (!chat) return;
    set({ chats: { ...get().chats, [id]: change(chat) } });
    saveSoon('chats', id, () => get().chats[id]);
  };

  /** Pyytää vastauksen chatin viimeisimpään viestiin. */
  const answer = async (id: string) => {
    const chat = get().chats[id];
    if (!chat) return;
    const message: AssistantMessage = { ...newAnswer(chat.model), id: crypto.randomUUID(), role: 'assistant' };
    const abort = new AbortController();
    running.set(id, abort);
    update(id, (c) => ({ ...c, messages: [...c.messages, message], updatedAt: Date.now() }));

    let failure: AssistantMessage['error'] = null;
    await runAnswer(
      { model: chat.model, messages: toOutgoing(chat.messages), sessionId: id, signal: abort.signal },
      (change) => {
        failure = change.error ?? failure;
        update(id, (c) => ({
          ...c,
          messages: c.messages.map((m) => (m.id === message.id ? ({ ...m, ...change } as AssistantMessage) : m)),
        }));
      },
    );
    if (running.get(id) === abort) running.delete(id);
    noteAnswer(failure);
  };

  return {
    chats: {},
    open: [],
    active: null,
    drafts: readDrafts(),
    ready: false,

    init: async () => {
      let saved: Chat[] = [];
      try {
        saved = await (await db()).getAll('chats');
      } catch {
        useUi.getState().toast({
          kind: 'error',
          title: 'Chats can’t be saved in this browser',
          help: 'Private browsing or your browser settings block saving. You can still chat during this visit.',
        });
      }
      const panels = (() => {
        try {
          return JSON.parse(readSetting('panels') ?? '{}') as { open?: string[]; active?: string | null };
        } catch {
          return {};
        }
      })();

      const chats: Record<string, Chat> = {};
      for (const chat of saved) {
        if (chat.title === OLD_TITLE) chat.title = NEW_TITLE;
        // Tyhjiksi jääneet keskustelut siivotaan, elleivät ne ole auki.
        if (chat.messages.length === 0 && chat.title === NEW_TITLE && !panels.open?.includes(chat.id)) {
          void db().then((database) => database.delete('chats', chat.id));
          continue;
        }
        chats[chat.id] = { ...chat, messages: chat.messages.map((m) => (m.role === 'assistant' ? settleAnswer(m) : m)) };
      }
      const open = (panels.open ?? []).filter((id) => chats[id]).slice(0, MAX_PANELS);
      set({ chats, ready: true, open, active: open.includes(panels.active ?? '') ? panels.active! : (open[0] ?? null) });
      if (open.length === 0) get().create();
    },

    create: ({ model, beside = false } = {}) => {
      const { open, active, chats } = get();
      const current = active ? chats[active] : undefined;
      // Tyhjä keskustelu on jo auki: käytetään sitä.
      if (!beside && !model && current && current.messages.length === 0) return current.id;

      const now = Date.now();
      const chat: Chat = {
        id: crypto.randomUUID(),
        title: NEW_TITLE,
        model: model ?? current?.model ?? AUTO_MODEL,
        messages: [],
        createdAt: now,
        updatedAt: now,
      };
      set({ chats: { ...chats, [chat.id]: chat } });
      saveSoon('chats', chat.id, () => get().chats[chat.id]);
      setPanels(beside ? [...open, chat.id].slice(-MAX_PANELS) : replaceActive(open, active, chat.id), chat.id);
      return chat.id;
    },

    openTrio: async () => {
      const models = await useModels.getState().ensure();
      if (models.length === 0) {
        useUi.getState().toast({
          kind: 'error',
          title: 'Couldn’t load the model list',
          help: 'Check your internet connection and try again.',
        });
        return;
      }
      const now = Date.now();
      const trio = (['claude', 'gpt', 'gemini'] satisfies Category[]).map((category, index): Chat => ({
        id: crypto.randomUUID(),
        title: NEW_TITLE,
        model: defaultModel(models, category),
        messages: [],
        createdAt: now - index,
        updatedAt: now - index,
      }));
      set({ chats: { ...get().chats, ...Object.fromEntries(trio.map((chat) => [chat.id, chat])) } });
      for (const chat of trio) saveSoon('chats', chat.id, () => get().chats[chat.id]);
      setPanels(trio.map((chat) => chat.id), trio[0].id);
    },

    show: (id, { beside = false } = {}) => {
      const { open, active } = get();
      if (open.includes(id)) return setPanels(open, id);
      setPanels(beside ? [...open, id].slice(-MAX_PANELS) : replaceActive(open, active, id), id);
    },

    closePanel: (id) => {
      const { open, active } = get();
      const rest = open.filter((other) => other !== id);
      setPanels(rest, active === id ? (rest[Math.max(open.indexOf(id) - 1, 0)] ?? null) : active);
      if (rest.length === 0) get().create();
    },

    setActive: (id) => {
      if (get().active !== id) setPanels(get().open, id);
    },

    setDraft: (id, text) => {
      const drafts = { ...get().drafts, [id]: text };
      if (!text) delete drafts[id];
      set({ drafts });
      try {
        // Luonnos säilyy OpenRouterin kirjautumissivulla käynnin yli.
        sessionStorage.setItem('connect.drafts', JSON.stringify(drafts));
      } catch {
        /* Luonnos säilyy silti muistissa. */
      }
    },

    rename: (id, title) => {
      const clean = title.trim().slice(0, 100);
      if (clean) update(id, (chat) => ({ ...chat, title: clean }));
    },

    setModel: (id, model) => update(id, (chat) => ({ ...chat, model })),

    remove: (id) => {
      get().stop(id);
      cancelSave(id);
      const chats = { ...get().chats };
      delete chats[id];
      set({ chats });
      get().setDraft(id, '');
      if (get().open.includes(id)) get().closePanel(id);
      db()
        .then((database) => database.delete('chats', id))
        .catch(() => {});
    },

    removeAll: async () => {
      for (const id of Object.keys(get().chats)) {
        get().stop(id);
        cancelSave(id);
      }
      set({ chats: {}, open: [], active: null, drafts: {} });
      try {
        sessionStorage.removeItem('connect.drafts');
      } catch {
        /* ei tallennettuja luonnoksia */
      }
      await db()
        .then((database) => database.clear('chats'))
        .catch(() => {});
      get().create();
    },

    send: (id, text) => {
      const chat = get().chats[id];
      const content = text.trim();
      if (!chat || !content || isStreaming(chat) || !ensureConnected()) return;
      get().setDraft(id, '');
      update(id, (c) => ({
        ...c,
        title: c.messages.length === 0 && c.title === NEW_TITLE ? titleFrom(content) : c.title,
        messages: [...c.messages, { id: crypto.randomUUID(), role: 'user', content }],
      }));
      void answer(id);
    },

    retry: (id) => {
      const chat = get().chats[id];
      if (!chat || isStreaming(chat) || !ensureConnected()) return;
      const last = chat.messages.at(-1);
      if (last?.role === 'assistant') update(id, (c) => ({ ...c, messages: c.messages.slice(0, -1) }));
      if (get().chats[id].messages.length > 0) void answer(id);
    },

    stop: (id) => {
      running.get(id)?.abort();
      running.delete(id);
    },
  };
});

function replaceActive(open: string[], active: string | null, id: string): string[] {
  if (!active || !open.includes(active)) return [id];
  return open.map((other) => (other === active ? id : other));
}
