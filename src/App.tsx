import { AiRail } from './components/AiRail.tsx';
import { ChatView } from './components/ChatView.tsx';
import { CompareView } from './components/CompareView.tsx';
import { ConnectDialog } from './components/ConnectDialog.tsx';
import { ModelPicker } from './components/ModelPicker.tsx';
import { ConfirmDialog, RenameDialog, Toasts } from './components/Overlays.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { TopBar } from './components/TopBar.tsx';
import { IN_CLAUDE, keepTyped } from './lib/claude.ts';
import { setSaveErrorHandler } from './lib/db.ts';
import { useAuth } from './store/auth.ts';
import { useChats } from './store/chats.ts';
import { useCompare } from './store/compare.ts';
import { useModels } from './store/models.ts';
import { useSpeech } from './store/speech.ts';
import { useUi, writeSetting } from './store/ui.ts';

export function App() {
  const view = useUi((s) => s.view);
  const ready = useChats((s) => s.ready);
  return (
    <div className="flex h-dvh overflow-hidden">
      <AiRail />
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

/** Käynnistää sovelluksen kerran, ennen ensimmäistä piirtoa. */
export function startApp(): void {
  writeSetting('connectedBefore', null); // Merkintä OpenRouter-yhteydestä, jota ei enää ole.
  setSaveErrorHandler(() =>
    useUi.getState().toast({
      kind: 'error',
      title: 'Couldn’t save this chat',
      help: 'Your browser storage may be full. Delete old chats and try again.',
    }),
  );
  // Ensin edelliset mallilistat selaimesta, sitten yhteyksien tila ja vanhentuneet listat verkosta.
  void useModels
    .getState()
    .init()
    .then(() => useAuth.getState().refresh());
  void useCompare
    .getState()
    .init()
    .then(() => useChats.getState().init());

  if (IN_CLAUDE) {
    keepTyped(
      () => ({ question: useCompare.getState().question, drafts: useChats.getState().drafts }),
      ({ question, drafts }) => {
        if (question) useCompare.setState({ question });
        if (drafts) useChats.setState((s) => ({ drafts: { ...drafts, ...s.drafts } }));
      },
    );
  }

  window.addEventListener('online', () => void useAuth.getState().refresh());
  // Yhteys on voinut muuttua toisessa välilehdessä.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void useAuth.getState().refresh();
  });
  window.addEventListener('pagehide', () => useSpeech.getState().stop());
}
