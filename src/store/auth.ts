import { create } from 'zustand';
import type { ApiError } from '../../shared/errors.ts';
import { connectWithKey, ConnectError, disconnect, getStatus, type AuthStatus } from '../lib/api.ts';
import { describeError } from '../lib/errorTexts.ts';
import { readSetting, useUi, writeSetting } from './ui.ts';

interface AuthState {
  /** loading = tarkistetaan, expired = oli yhdistetty mutta ei ole enää, offline = tilaa ei saatu tarkistettua. */
  phase: 'loading' | 'connected' | 'disconnected' | 'expired' | 'offline';
  status: AuthStatus | null;
  refresh: () => Promise<void>;
  useKey: (key: string) => Promise<ApiError | null>;
  logout: () => Promise<void>;
  markExpired: () => void;
}

export const useAuth = create<AuthState>()((set, get) => ({
  phase: 'loading',
  status: null,

  refresh: async () => {
    try {
      const status = await getStatus();
      if (status.connected) {
        writeSetting('connectedBefore', '1');
        set({ phase: 'connected', status });
      } else {
        const expired = Boolean(status.reason) || readSetting('connectedBefore') === '1';
        set({ phase: expired ? 'expired' : 'disconnected', status: null });
      }
    } catch {
      // Verkkokatko ei irrota tiliä: säilytetään viimeisin tieto.
      if (get().phase !== 'connected') set({ phase: 'offline' });
    }
  },

  useKey: async (key) => {
    try {
      await connectWithKey(key);
    } catch (error) {
      return error instanceof ConnectError ? error.detail : { code: 'server' };
    }
    await get().refresh();
    return null;
  },

  logout: async () => {
    try {
      await disconnect();
    } catch (error) {
      const text = describeError(error instanceof ConnectError ? error.detail : { code: 'server' });
      useUi.getState().toast({ kind: 'error', title: 'Tilin irrottaminen ei onnistunut', help: text.help });
      return;
    }
    writeSetting('connectedBefore', null);
    set({ phase: 'disconnected', status: null });
    useUi.getState().toast({ kind: 'success', title: 'Tili on irrotettu tästä sovelluksesta' });
  },

  markExpired: () => set({ phase: 'expired', status: null }),
}));

/** Avaa yhdistämisikkunan, jos tiliä ei ole yhdistetty. Palauttaa true, kun viestin voi lähettää. */
export function ensureConnected(): boolean {
  const { phase } = useAuth.getState();
  if (phase === 'connected' || phase === 'offline' || phase === 'loading') return true;
  useUi.getState().setConnect(true);
  return false;
}

/** Vastausten jälkeen: päivittää saldon ja huomaa vanhentuneen yhteyden. */
export function noteAnswer(error: ApiError | null | undefined): void {
  if (error && ['session_expired', 'invalid_key', 'not_connected'].includes(error.code)) useAuth.getState().markExpired();
  else scheduleRefresh();
}

let refreshTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => void useAuth.getState().refresh(), 2500);
}
