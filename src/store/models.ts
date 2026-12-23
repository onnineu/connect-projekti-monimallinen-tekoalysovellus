import { create } from 'zustand';
import { AIS, type Ai, type ModelInfo } from '../../shared/ais.ts';
import { getModels } from '../lib/api.ts';
import { IN_CLAUDE } from '../lib/claude.ts';
import { CLAUDE_MODELS } from '../lib/claudeModels.ts';
import { db } from '../lib/db.ts';

interface ModelList {
  models: ModelInfo[];
  fetchedAt: number;
}

interface ModelsState {
  lists: Partial<Record<Ai, ModelList>>;
  /** Kaikkien yhdistettyjen tekoälyjen mallit. */
  models: ModelInfo[];
  loading: Partial<Record<Ai, boolean>>;
  /** Lukee edellisellä kerralla haetut listat selaimesta. */
  init: () => Promise<void>;
  put: (ai: Ai, models: ModelInfo[]) => void;
  forget: (ai: Ai) => void;
  /** Hakee tuoreen listan. Heittää ConnectErrorin, jos haku ei onnistu. */
  refresh: (ai: Ai) => Promise<void>;
}

const MAX_AGE_MS = 60 * 60 * 1000;
const cacheKey = (ai: Ai) => `models-${ai}`;
const flatten = (lists: ModelsState['lists']) => AIS.flatMap((ai) => lists[ai]?.models ?? []);

export const isStale = (ai: Ai) => Date.now() - (useModels.getState().lists[ai]?.fetchedAt ?? 0) > MAX_AGE_MS;

export const useModels = create<ModelsState>()((set, get) => {
  const setList = (ai: Ai, list: ModelList | undefined) => {
    const lists = { ...get().lists, [ai]: list };
    set({ lists, models: flatten(lists) });
  };

  return {
    lists: IN_CLAUDE ? { claude: { models: CLAUDE_MODELS, fetchedAt: Date.now() } } : {},
    models: IN_CLAUDE ? CLAUDE_MODELS : [],
    loading: {},

    init: async () => {
      if (IN_CLAUDE) return;
      try {
        const database = await db();
        void database.delete('cache', 'models-en'); // OpenRouterin lista, jota ei enää käytetä.
        for (const ai of AIS) {
          const saved = await database.get('cache', cacheKey(ai));
          if (saved && !get().lists[ai]) setList(ai, saved);
        }
      } catch {
        /* Listat haetaan verkosta. */
      }
    },

    put: (ai, models) => {
      const list = { models, fetchedAt: Date.now() };
      setList(ai, list);
      db()
        .then((database) => database.put('cache', list, cacheKey(ai)))
        .catch(() => {});
    },

    forget: (ai) => {
      setList(ai, undefined);
      db()
        .then((database) => database.delete('cache', cacheKey(ai)))
        .catch(() => {});
    },

    refresh: async (ai) => {
      if (get().loading[ai]) return;
      set({ loading: { ...get().loading, [ai]: true } });
      try {
        get().put(ai, await getModels(ai));
      } finally {
        set({ loading: { ...get().loading, [ai]: false } });
      }
    },
  };
});
