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
  ok: { kind: 'success', title: 'OpenRouter is connected', help: 'You can now chat with all models.' },
  canceled: { kind: 'info', title: 'Connection canceled', help: 'Your account wasn’t connected. You can try again at any time.' },
  expired: { kind: 'error', title: 'Sign-in timed out', help: 'The permission is valid for 10 minutes. Start connecting again.' },
  error: { kind: 'error', title: 'Couldn’t connect', help: 'OpenRouter didn’t confirm the sign-in. Try again in a moment.' },
} as const;

/** Lukee OpenRouterista palaamisen tuloksen osoiteriviltä ja siivoaa sen pois. */
function readLoginResult(): void {
  const url = new URL(window.location.href);
  const result = url.searchParams.get('connection');
  if (!result) return;
  url.searchParams.delete('connection');
  window.history.replaceState(null, '', url);
  if (result in LOGIN_RESULTS) useUi.getState().toast(LOGIN_RESULTS[result as keyof typeof LOGIN_RESULTS]);
}

/** Käynnistää sovelluksen kerran, ennen ensimmäistä piirtoa. */
export function startApp(): void {
  readLoginResult();
  setSaveErrorHandler(() =>
    useUi.getState().toast({
      kind: 'error',
      title: 'Couldn’t save this chat',
      help: 'Your browser storage may be full. Delete old chats and try again.',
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
