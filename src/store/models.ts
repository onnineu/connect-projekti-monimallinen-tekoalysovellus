import { create } from 'zustand';
import { db } from '../lib/db.ts';
import { fetchModels } from '../lib/models.ts';
import type { ModelInfo } from '../lib/types.ts';

interface ModelsState {
  models: ModelInfo[];
  fetchedAt: number | null;
  loading: boolean;
  failed: boolean;
  /** Näyttää ensin edellisen listan ja hakee sitten tuoreen. */
  init: () => Promise<void>;
  refresh: () => Promise<boolean>;
  /** Palauttaa mallit ja odottaa tarvittaessa, että lista latautuu. Tyhjä lista = haku ei onnistunut. */
  ensure: () => Promise<ModelInfo[]>;
}

const MAX_AGE_MS = 60 * 60 * 1000;
/** Vaihda, kun mallien tallennusmuoto tai sovelluksen antamat nimet muuttuvat. */
const CACHE_KEY = 'models-en';

/** Käynnissä oleva haku, jotta samaa listaa ei haeta kahdesti yhtä aikaa. */
let pending: Promise<boolean> | null = null;

export const useModels = create<ModelsState>()((set, get) => ({
  models: [],
  fetchedAt: null,
  loading: false,
  failed: false,

  init: async () => {
    const cached = await db()
      .then((database) => database.get('cache', CACHE_KEY))
      .catch(() => undefined);
    if (cached) set({ models: cached.models, fetchedAt: cached.fetchedAt });
    if (!cached || Date.now() - cached.fetchedAt > MAX_AGE_MS) await get().refresh();
  },

  refresh: () => {
    pending ??= load(set).finally(() => (pending = null));
    return pending;
  },

  ensure: async () => {
    if (get().models.length === 0) await get().refresh();
    return get().models;
  },
}));

async function load(set: (state: Partial<ModelsState>) => void): Promise<boolean> {
  set({ loading: true, failed: false });
  try {
    const models = await fetchModels(AbortSignal.timeout(20_000));
    const fetchedAt = Date.now();
    set({ models, fetchedAt, loading: false });
    void db()
      .then((database) => database.put('cache', { models, fetchedAt }, CACHE_KEY))
      .catch(() => {});
    return true;
  } catch {
    set({ loading: false, failed: true });
    return false;
  }
}
