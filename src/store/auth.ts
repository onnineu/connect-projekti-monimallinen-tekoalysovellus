import { create } from 'zustand';
import { AIS, aiOf, type Ai } from '../../shared/ais.ts';
import type { ApiError } from '../../shared/errors.ts';
import { AI_INFO } from '../lib/ais.ts';
import { forgetKey, getKeys, saveKey, toApiError, type KeyHints } from '../lib/api.ts';
import { IN_CLAUDE, use } from '../lib/claude.ts';
import { describeError } from '../lib/errorTexts.ts';
import { anyModel, findModel, isExact, REACHABLE, resolveModel } from '../lib/models.ts';
import type { Question } from '../lib/stream.ts';
import { isStale, useModels } from './models.ts';
import { useUi } from './ui.ts';

/**
 * none = ei yhdistetty, rejected = yritys ei enää hyväksy avainta, unknown = tilaa ei ole vielä saatu selville,
 * unreachable = tästä versiosta ei saa yhteyttä tähän tekoälyyn.
 */
export type Connection = 'unreachable' | 'unknown' | 'none' | 'connected' | 'rejected';

interface AuthState {
  /** offline = tilaa ei saatu tarkistettua, mutta viestejä voi silti yrittää lähettää. */
  phase: 'loading' | 'ready' | 'offline';
  keys: KeyHints;
  rejected: Partial<Record<Ai, boolean>>;
  refresh: () => Promise<void>;
  refreshModels: (ai: Ai) => Promise<ApiError | null>;
  connect: (ai: Ai, key: string) => Promise<ApiError | null>;
  disconnect: (ai: Ai) => Promise<void>;
}

export const useAuth = create<AuthState>()((set, get) => ({
  phase: 'loading',
  keys: Object.fromEntries(AIS.map((ai) => [ai, null])) as KeyHints,
  rejected: {},

  refresh: async () => {
    if (IN_CLAUDE) {
      const claude = (await use('sample')) ? 'account' : null;
      set({ phase: 'ready', keys: { ...get().keys, claude } });
      return;
    }
    try {
      const keys = await getKeys();
      set({ phase: 'ready', keys });
      for (const ai of AIS) {
        if (keys[ai] && isStale(ai)) void get().refreshModels(ai);
      }
    } catch {
      set({ phase: 'offline' });
    }
  },

  refreshModels: async (ai) => {
    try {
      await useModels.getState().refresh(ai);
      return null;
    } catch (error) {
      const detail = toApiError(error);
      noteError(ai, detail);
      return detail;
    }
  },

  connect: async (ai, key) => {
    try {
      const { keyHint, models } = await saveKey(ai, key);
      useModels.getState().put(ai, models);
      set({ phase: 'ready', keys: { ...get().keys, [ai]: keyHint }, rejected: { ...get().rejected, [ai]: false } });
      return null;
    } catch (error) {
      return toApiError(error);
    }
  },

  disconnect: async (ai) => {
    const { name } = AI_INFO[ai];
    try {
      await forgetKey(ai);
    } catch (error) {
      const { help } = describeError(toApiError(error), anyModel(ai));
      useUi.getState().toast({ kind: 'error', title: `Couldn’t disconnect ${name}`, help });
      return;
    }
    useModels.getState().forget(ai);
    set({ keys: { ...get().keys, [ai]: null }, rejected: { ...get().rejected, [ai]: false } });
    useUi.getState().toast({ kind: 'success', title: `${name} disconnected` });
  },
}));

function connectionOf({ phase, keys, rejected }: AuthState, ai: Ai): Connection {
  if (!REACHABLE.includes(ai)) return 'unreachable';
  if (rejected[ai]) return 'rejected';
  if (keys[ai]) return 'connected';
  return phase === 'ready' ? 'none' : 'unknown';
}

export const useConnection = (ai: Ai) => useAuth((s) => connectionOf(s, ai));
export const connectedAis = () => AIS.filter((ai) => connectionOf(useAuth.getState(), ai) === 'connected');
const firstAi = () => connectedAis()[0] ?? 'claude';

/** Malli, jolta tallennettu valinta tarkoittaa kysyä juuri nyt. */
export const currentModel = (id: string) => resolveModel(useModels.getState().models, id, firstAi());

export function useCurrentModel(id: string): string {
  const models = useModels((s) => s.models);
  const preferred = useAuth((s) => AIS.find((ai) => connectionOf(s, ai) === 'connected') ?? 'claude');
  return resolveModel(models, id, preferred);
}

/** Avaa yhdistämisikkunan, jos jokin tarvittava tekoäly puuttuu. Palauttaa true, kun viestit voi lähettää. */
export function ensureReady(models: string[]): boolean {
  for (const model of models) {
    const ai = aiOf(model) ?? firstAi();
    const connection = connectionOf(useAuth.getState(), ai);
    if (connection !== 'connected' && connection !== 'unknown') {
      useUi.getState().setConnect(ai);
      return false;
    }
    if (!isExact(model)) {
      // Mallilista ei ole vielä ehtinyt latautua.
      const { name } = AI_INFO[ai];
      useUi.getState().toast({ kind: 'info', title: `Loading ${name}’s models`, help: 'Send your message again in a moment.' });
      void useAuth.getState().refresh();
      return false;
    }
  }
  return true;
}

/** Kysymys mallin tiedoilla täydennettynä. */
export function questionFor(model: string, messages: Question['messages']): Question {
  const info = findModel(useModels.getState().models, model);
  return { model, messages, maxOutput: info?.maxOutput, fallback: info?.fallback };
}

/** Huomaa virheestä, jos avain on lakannut toimimasta tai yhteys on poistunut. */
export function noteError(ai: Ai | null, error: ApiError | null): void {
  if (!ai || !error) return;
  // Claude ei kysy kieltäytyneeltä lupaa uudelleen ennen kuin sivu ladataan uudelleen.
  if (error.code === 'invalid_key' || (IN_CLAUDE && error.code === 'forbidden')) useAuth.setState((s) => ({ rejected: { ...s.rejected, [ai]: true } }));
  else if (error.code === 'not_connected') useAuth.setState((s) => ({ keys: { ...s.keys, [ai]: null } }));
}
