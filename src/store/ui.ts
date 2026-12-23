import { create } from 'zustand';
import type { Ai } from '../../shared/ais.ts';

export type View = 'chat' | 'compare';
export type Theme = 'dark' | 'light';

export interface Toast {
  id: number;
  kind: 'info' | 'error' | 'success';
  title: string;
  help?: string;
}

export interface Confirmation {
  title: string;
  help: string;
  confirmLabel: string;
  onConfirm: () => void;
}

interface UiState {
  view: View;
  theme: Theme;
  sidebarOpen: boolean;
  /** Tekoäly, jonka yhdistämisikkuna on auki. */
  connecting: Ai | null;
  /** Mallivalikko: nykyinen valinta ja mitä valinnalla tehdään. */
  picker: { current: string; onPick: (id: string) => void } | null;
  confirmation: Confirmation | null;
  renaming: { title: string; onSave: (title: string) => void } | null;
  toasts: Toast[];
  setView: (view: View) => void;
  setTheme: (theme: Theme) => void;
  setSidebar: (open: boolean) => void;
  setConnect: (ai: Ai | null) => void;
  openPicker: (current: string, onPick: (id: string) => void) => void;
  closePicker: () => void;
  confirm: (confirmation: Confirmation | null) => void;
  rename: (renaming: UiState['renaming']) => void;
  toast: (toast: Omit<Toast, 'id'>) => void;
  dismiss: (id: number) => void;
}

/** Vain käyttöliittymän asetuksia. Avaimia ei tallenneta selaimen muistiin missään muodossa. */
export function readSetting(name: string): string | null {
  try {
    return localStorage.getItem(`connect.${name}`);
  } catch {
    return null;
  }
}

export function writeSetting(name: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(`connect.${name}`);
    else localStorage.setItem(`connect.${name}`, value);
  } catch {
    /* Yksityinen selaus voi estää tallennuksen. Asetus on silloin voimassa vain tämän käynnin. */
  }
}

let nextToast = 1;

export const useUi = create<UiState>()((set, get) => ({
  view: readSetting('view') === 'compare' ? 'compare' : 'chat',
  theme: readSetting('theme') === 'light' ? 'light' : 'dark',
  sidebarOpen: false,
  connecting: null,
  picker: null,
  confirmation: null,
  renaming: null,
  toasts: [],
  setView: (view) => {
    writeSetting('view', view);
    set({ view });
  },
  setTheme: (theme) => {
    writeSetting('theme', theme);
    document.documentElement.dataset.theme = theme;
    set({ theme });
  },
  setSidebar: (sidebarOpen) => set({ sidebarOpen }),
  setConnect: (connecting) => set({ connecting }),
  openPicker: (current, onPick) => set({ picker: { current, onPick } }),
  closePicker: () => set({ picker: null }),
  confirm: (confirmation) => set({ confirmation }),
  rename: (renaming) => set({ renaming }),
  toast: (toast) => {
    // Sama ilmoitus ei kasaudu päällekkäin.
    const others = get().toasts.filter((t) => t.title !== toast.title);
    const id = nextToast++;
    set({ toasts: [...others, { ...toast, id }].slice(-3) });
    setTimeout(() => get().dismiss(id), toast.kind === 'error' ? 9000 : 4000);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}));
