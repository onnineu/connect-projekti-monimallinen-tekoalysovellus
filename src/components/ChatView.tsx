import { ArrowDown, ArrowRight, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { modelName } from '../lib/models.ts';
import { useReveal } from '../lib/motion.ts';
import type { Chat } from '../lib/types.ts';
import { useAuth } from '../store/auth.ts';
import { isStreaming, useChats } from '../store/chats.ts';
import { useModels } from '../store/models.ts';
import { useUi } from '../store/ui.ts';
import { AnswerBlock } from './AnswerBlock.tsx';
import { ModelMark, Wordmark } from './Brand.tsx';
import { IconButton } from './Button.tsx';
import { Composer } from './Composer.tsx';
import { Menu } from './Menu.tsx';
import { ModelButton } from './ModelButton.tsx';
import { chatActions } from './Sidebar.tsx';

export function ChatView() {
  const open = useChats((s) => s.open);
  const chats = useChats((s) => s.chats);
  const active = useChats((s) => s.active);
  const models = useModels((s) => s.models);
  const { setActive } = useChats.getState();
  const several = open.length > 1;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {several && (
        <div role="group" aria-label="Open chats" className="flex shrink-0 gap-1 overflow-x-auto border-b border-line px-2 py-1.5 md:hidden">
          {open.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === active}
              onClick={() => setActive(id)}
              className={`flex h-8 max-w-44 shrink-0 items-center gap-2 rounded-lg px-2.5 text-[13px] font-medium ${id === active ? 'bg-raised text-ink' : 'text-soft'} ${isStreaming(chats[id]) ? 'animate-pulse' : ''}`}
            >
              <ModelMark model={chats[id].model} size={10} />
              <span className="truncate">{modelName(models, chats[id].model)}</span>
            </button>
          ))}
        </div>
      )}
      <div className="flex min-h-0 flex-1 overflow-x-auto">
        {open.map((id) => chats[id] && <ChatPanel key={id} chat={chats[id]} several={several} active={id === active} />)}
      </div>
    </div>
  );
}

function ChatPanel({ chat, several, active }: { chat: Chat; several: boolean; active: boolean }) {
  const panel = useReveal<HTMLElement>({ y: 0, x: several ? 16 : 0 });
  const draft = useChats((s) => s.drafts[chat.id] ?? '');
  const { setDraft, send, stop, retry, setModel, setActive, closePanel } = useChats.getState();
  const streaming = isStreaming(chat);
  const { scroller, atEnd, toEnd } = useStickToEnd(chat);
  const width = several ? 'max-w-3xl' : 'mx-auto max-w-3xl';

  const changeModelAndRetry = () =>
    useUi.getState().openPicker(chat.model, (model) => {
      setModel(chat.id, model);
      retry(chat.id);
    });

  return (
    <section
      ref={panel}
      aria-label={chat.title}
      onFocusCapture={() => setActive(chat.id)}
      onPointerDownCapture={() => setActive(chat.id)}
      className={`relative flex min-w-0 flex-1 flex-col ${several ? 'border-line not-first:border-l md:min-w-80' : ''} ${active ? '' : 'max-md:hidden'}`}
    >
      {several && (
        <div className={`flex h-12 shrink-0 items-center gap-1 border-b pr-1.5 pl-1.5 max-md:hidden ${active ? 'border-accent' : 'border-line'}`}>
          <ModelButton
            model={chat.model}
            disabled={streaming}
            onPick={(model) => setModel(chat.id, model)}
            className="flex-1 justify-start"
          />
          <Menu label={`Actions: ${chat.title}`} items={chatActions(chat.id)} />
          <IconButton label="Close panel. The chat is kept." onClick={() => closePanel(chat.id)}>
            <X size={17} />
          </IconButton>
        </div>
      )}

      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {chat.messages.length === 0 ? (
          <EmptyChat model={chat.model} compact={several} />
        ) : (
          <div role="log" aria-label="Messages" className={`space-y-6 px-4 py-6 sm:px-5 ${width}`}>
            {chat.messages.map((message, index) => {
              const last = index === chat.messages.length - 1;
              return message.role === 'user' ? (
                <div key={message.id} className="ml-auto w-fit max-w-[88%] rounded-2xl rounded-br-md bg-raised px-4 py-2.5 wrap-anywhere whitespace-pre-wrap">
                  {message.content}
                </div>
              ) : (
                <AnswerBlock
                  key={message.id}
                  id={message.id}
                  answer={message}
                  onRetry={last ? () => retry(chat.id) : undefined}
                  onPickModel={last ? changeModelAndRetry : undefined}
                />
              );
            })}
          </div>
        )}
      </div>

      <div className={`relative w-full px-3 pt-1 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-4 ${width}`}>
        {!atEnd && chat.messages.length > 0 && (
          <button
            type="button"
            onClick={toEnd}
            aria-label="Go to the latest message"
            title="Go to the latest message"
            className="absolute -top-11 left-1/2 inline-flex size-9 -translate-x-1/2 items-center justify-center rounded-full border border-line bg-surface shadow-float hover:bg-raised"
          >
            <ArrowDown size={17} />
          </button>
        )}
        <Composer
          value={draft}
          onChange={(text) => setDraft(chat.id, text)}
          onSubmit={() => {
            send(chat.id, draft);
            toEnd();
          }}
          onStop={() => stop(chat.id)}
          streaming={streaming}
          placeholder="Type a message"
        />
      </div>
    </section>
  );
}

/** Seuraa vastausta loppuun, mutta ei vedä käyttäjää pois, jos hän lukee aiempaa kohtaa. */
function useStickToEnd(chat: Chat) {
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const [atEnd, setAtEnd] = useState(true);

  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const onScroll = () => {
      stick.current = element.scrollHeight - element.scrollTop - element.clientHeight < 60;
      setAtEnd(stick.current);
    };
    element.addEventListener('scroll', onScroll, { passive: true });
    return () => element.removeEventListener('scroll', onScroll);
  }, []);

  useLayoutEffect(() => {
    if (stick.current && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
  }, [chat.messages]);

  const toEnd = () => {
    stick.current = true;
    setAtEnd(true);
    requestAnimationFrame(() => scroller.current?.scrollTo({ top: scroller.current.scrollHeight }));
  };
  return { scroller, atEnd, toEnd };
}

function EmptyChat({ model, compact }: { model: string; compact: boolean }) {
  const models = useModels((s) => s.models);
  const phase = useAuth((s) => s.phase);
  const needsAccount = phase === 'disconnected' || phase === 'expired';

  if (compact) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <ModelMark model={model} size={26} />
        <p className="text-lg font-semibold">{modelName(models, model)}</p>
        <p className="max-w-60 text-sm text-soft">This chat has its own model and its own history.</p>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-full max-w-xl flex-col justify-center px-6 py-10">
      {/* Leveällä näytöllä nimi on jo sivupalkissa. */}
      <Wordmark className="mb-6 lg:hidden" />
      <h1 className="text-[28px] leading-tight font-bold tracking-tight text-balance sm:text-4xl">What do you want to ask?</h1>
      <p className="mt-3 text-soft sm:text-base">
        Type a message below. You can switch models at the top at any time and keep the same chat going.
      </p>
      <div className="mt-7 divide-y divide-line border-y border-line">
        {needsAccount && (
          <StartRow
            title={phase === 'expired' ? 'Reconnect OpenRouter' : 'Connect OpenRouter'}
            help="You need your own account to pay for using the models."
            onClick={() => useUi.getState().setConnect(true)}
          />
        )}
        <StartRow
          title="Open Claude, GPT and Gemini side by side"
          help="Three separate chats next to each other. Ask each one something different."
          onClick={() => void useChats.getState().openTrio()}
        />
        <StartRow
          title="Compare models with the same question"
          help="Ask once, read the answers side by side and combine the best."
          onClick={() => useUi.getState().setView('compare')}
        />
      </div>
    </div>
  );
}

function StartRow({ title, help, onClick }: { title: string; help: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="group flex w-full items-center gap-4 py-3.5 text-left">
      <span className="min-w-0 flex-1">
        <span className="block font-semibold group-hover:text-accent">{title}</span>
        <span className="block text-sm text-soft">{help}</span>
      </span>
      <ArrowRight size={18} className="shrink-0 text-soft transition-transform group-hover:translate-x-0.5 group-hover:text-accent" aria-hidden="true" />
    </button>
  );
}

