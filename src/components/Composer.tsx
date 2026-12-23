import { ArrowUp, Mic, Square } from 'lucide-react';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { IN_CLAUDE } from '../lib/claude.ts';
import { useDictation } from '../lib/useDictation.ts';

interface Props {
  value: string;
  onChange: (text: string) => void;
  onSubmit: () => void;
  onStop?: () => void;
  streaming?: boolean;
  disabled?: boolean;
  placeholder: string;
  submitLabel?: string;
  /** Näkyy kentän alareunassa vasemmalla. */
  tools?: ReactNode;
  minRows?: number;
}

const MAX_HEIGHT = 220;

export function Composer({ value, onChange, onSubmit, onStop, streaming, disabled, placeholder, submitLabel, tools, minRows = 1 }: Props) {
  const field = useRef<HTMLTextAreaElement>(null);
  const latest = useRef(value);
  latest.current = value;
  const dictation = useDictation(() => latest.current, onChange);

  useLayoutEffect(() => {
    const element = field.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, MAX_HEIGHT)}px`;
  }, [value]);

  const submit = () => {
    if (streaming || disabled || !value.trim()) return;
    dictation.stop();
    onSubmit();
  };

  return (
    <div className="rounded-2xl border border-line bg-surface transition-colors focus-within:border-accent">
      <textarea
        ref={field}
        rows={minRows}
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          // Puhelimessa Enter tekee rivinvaihdon, tietokoneella se lähettää viestin.
          const touch = window.matchMedia('(pointer: coarse)').matches;
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && !touch) {
            event.preventDefault();
            submit();
          }
        }}
        className="block w-full resize-none bg-transparent px-4 pt-3 pb-1 outline-none placeholder:text-soft max-sm:text-base"
      />
      <div className="flex items-center gap-1.5 p-2">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 pl-2 text-[13px] text-soft">
          {dictation.listening ? (
            <span role="status" className="flex items-center gap-2 text-danger">
              <span className="size-2 animate-pulse rounded-full bg-current" aria-hidden="true" />
              Listening, speak now
            </span>
          ) : (
            tools
          )}
        </div>
        <button
          type="button"
          hidden={IN_CLAUDE && !dictation.supported}
          onClick={dictation.toggle}
          aria-pressed={dictation.listening}
          aria-label={dictation.listening ? 'Stop dictation' : 'Dictate message'}
          title={dictation.listening ? 'Stop dictation' : IN_CLAUDE ? 'Dictate a message' : 'Dictate a message. Your browser may use an online service to recognize speech.'}
          className={`inline-flex size-9 shrink-0 items-center justify-center rounded-full transition-colors [&[hidden]]:hidden ${dictation.listening ? 'bg-danger-tint text-danger' : 'text-soft hover:bg-raised hover:text-ink'}`}
        >
          <Mic size={18} />
        </button>
        {streaming && onStop ? (
          <button
            type="button"
            onClick={onStop}
            aria-label="Stop answer"
            title="Stop answer"
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-ink text-canvas"
          >
            <Square size={13} fill="currentColor" />
          </button>
        ) : (
          <button
            type="button"
            onClick={submit}
            disabled={disabled || !value.trim()}
            aria-label={submitLabel ?? 'Send message'}
            title={submitLabel ?? 'Send message'}
            className={`inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-full bg-accent-fill font-medium text-white transition-[filter,opacity] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 ${submitLabel ? 'px-4' : 'w-9'}`}
          >
            {submitLabel}
            <ArrowUp size={18} />
          </button>
        )}
      </div>
    </div>
  );
}
