import { ChatView } from './components/ChatView.tsx';
import { CompareView } from './components/CompareView.tsx';
import { ConnectDialog } from './components/ConnectDialog.tsx';
import { ModelPicker } from './components/ModelPicker.tsx';
import { ConfirmDialog, RenameDialog, Toasts } from './components/Overlays.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { TopBar } from './components/TopBar.tsx';
import { setSaveErrorHandler } from './lib/db.ts';
import { useAuth } from './store/auth.ts';
import { useChats } from './store/chats.ts';
import { useCompare } from './store/compare.ts';
import { useModels } from './store/models.ts';
import { useSpeech } from './store/speech.ts';
import { useUi } from './store/ui.ts';

export function App() {
  const view = useUi((s) => s.view);
  const ready = useChats((s) => s.ready);
  return (
    <div className="flex h-dvh overflow-hidden">
      <Sidebar />
      <main className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        {ready && (view === 'chat' ? <ChatView /> : <CompareView />)}
      </main>
      <ModelPicker />
      <ConnectDialog />
      <ConfirmDialog />
      <RenameDialog />
      <Toasts />
    </div>
  );
}

const LOGIN_RESULTS = {
  ok: { kind: 'success', title: 'OpenRouter on yhdistetty', help: 'Voit nyt keskustella kaikkien mallien kanssa.' },
  peruttu: { kind: 'info', title: 'Yhdistäminen peruttiin', help: 'Tiliä ei yhdistetty. Voit yrittää uudelleen milloin tahansa.' },
  vanhentunut: { kind: 'error', title: 'Kirjautuminen vanheni', help: 'Lupa on voimassa 10 minuuttia. Aloita yhdistäminen alusta.' },
  virhe: { kind: 'error', title: 'Yhdistäminen ei onnistunut', help: 'OpenRouter ei vahvistanut kirjautumista. Yritä hetken päästä uudelleen.' },
} as const;

/** Lukee OpenRouterista palaamisen tuloksen osoiteriviltä ja siivoaa sen pois. */
function readLoginResult(): void {
  const url = new URL(window.location.href);
  const result = url.searchParams.get('yhdistys');
  if (!result) return;
  url.searchParams.delete('yhdistys');
  window.history.replaceState(null, '', url);
  if (result in LOGIN_RESULTS) useUi.getState().toast(LOGIN_RESULTS[result as keyof typeof LOGIN_RESULTS]);
}

/** Käynnistää sovelluksen kerran, ennen ensimmäistä piirtoa. */
export function startApp(): void {
  readLoginResult();
  setSaveErrorHandler(() =>
    useUi.getState().toast({
      kind: 'error',
      title: 'Keskustelua ei voitu tallentaa',
      help: 'Selaimen tallennustila voi olla täynnä. Poista vanhoja keskusteluja ja yritä uudelleen.',
    }),
  );
  void useAuth.getState().refresh();
  void useModels.getState().init();
  void useCompare
    .getState()
    .init()
    .then(() => useChats.getState().init());

  window.addEventListener('online', () => void useAuth.getState().refresh());
  // Kun käyttäjä palaa välilehdelle, saldo ja yhteyden tila tarkistetaan uudelleen.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void useAuth.getState().refresh();
  });
  window.addEventListener('pagehide', () => useSpeech.getState().stop());
}
