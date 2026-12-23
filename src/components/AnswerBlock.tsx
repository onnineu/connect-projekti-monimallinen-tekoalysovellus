import { Check, Copy, Pause, Play, RotateCcw, Square, Volume2 } from 'lucide-react';
import { memo, useEffect, useState, type ReactNode } from 'react';
import { formatSeconds, formatTokens } from '../lib/format.ts';
import { findModel, modelName } from '../lib/models.ts';
import type { Answer } from '../lib/types.ts';
import { useCopy } from '../lib/useCopy.ts';
import { useModels } from '../store/models.ts';
import { useSpeech } from '../store/speech.ts';
import { ModelMark } from './AiLogo.tsx';
import { Button } from './Button.tsx';
import { ErrorNotice } from './ErrorNotice.tsx';
import { Markdown } from './Markdown.tsx';

function useElapsed(answer: Answer): number | null {
  const [now, setNow] = useState(Date.now);
  const running = answer.status === 'streaming';
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, [running]);
  return running ? Math.max(0, now - answer.startedAt) : answer.ms;
}

/** Kertoo, mikä malli oikeasti vastasi. Jos toinen malli vastasi kysytyn puolesta, sekin kerrotaan. */
export function AnswerModel({ answer }: { answer: Answer }) {
  const models = useModels((s) => s.models);
  const shown = answer.actualModel ?? answer.model;
  const requested = findModel(models, answer.model);
  const swapped = requested?.fallback && !findModel([requested], shown);

  return (
    <div className="flex min-w-0 items-center gap-2">
      <ModelMark model={shown} />
      <span className="min-w-0 truncate text-sm font-semibold" title={shown}>
        {modelName(models, shown)}
      </span>
      {swapped && (
        <span className="min-w-0 truncate text-[13px] text-soft" title={`${requested.name} declined this message, so another model answered.`}>
          instead of {requested.name}
        </span>
      )}
    </div>
  );
}

export function StopButton({ onStop, label }: { onStop: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onStop}
      aria-label={label}
      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-line px-2.5 text-[13px] font-medium hover:bg-raised"
    >
      <Square size={11} fill="currentColor" aria-hidden="true" />
      Stop
    </button>
  );
}

function SpeechControls({ id, text }: { id: string; text: string }) {
  const available = useSpeech((s) => s.available);
  const playing = useSpeech((s) => s.playing === id);
  const paused = useSpeech((s) => s.paused);
  const { play, pause, resume, stop } = useSpeech.getState();

  if (!available) return null;
  if (!playing) {
    return (
      <Button variant="quiet" onClick={() => void play(id, text)}>
        <Volume2 size={15} aria-hidden="true" /> Listen
      </Button>
    );
  }
  return (
    <>
      {paused ? (
        <Button variant="quiet" onClick={resume}>
          <Play size={14} aria-hidden="true" /> Resume
        </Button>
      ) : (
        <Button variant="quiet" onClick={pause}>
          <Pause size={14} aria-hidden="true" /> Pause
        </Button>
      )}
      <Button variant="quiet" onClick={stop}>
        <Square size={12} aria-hidden="true" /> Stop
      </Button>
    </>
  );
}

interface Props {
  id: string;
  answer: Answer;
  /** Näkyy otsikkorivin oikeassa reunassa, esimerkiksi pysäytyspainike. */
  action?: ReactNode;
  onRetry?: () => void;
  onPickModel?: () => void;
  copyLabel?: string;
}

/** Yksi vastaus: malli, sisältö, tila ja toiminnot. Käytössä chatissa, vertailussa ja yhdistämisessä. */
export const AnswerBlock = memo(function AnswerBlock({ id, answer, action, onRetry, onPickModel, copyLabel = 'Copy' }: Props) {
  const elapsed = useElapsed(answer);
  const { copied, copy } = useCopy();
  const streaming = answer.status === 'streaming';
  const hasText = answer.content.trim().length > 0;

  return (
    <article aria-busy={streaming} className="relative min-w-0">
      <header className="flex min-h-8 items-center justify-between gap-3">
        <AnswerModel answer={answer} />
        {action}
      </header>

      <div className="mt-1.5 space-y-3">
        {hasText && <Markdown text={answer.content} />}
        {streaming && !hasText && (
          <p className="flex items-center gap-2 text-soft">
            <span className="thinking flex gap-1" aria-hidden="true">
              <span className="size-1.5 rounded-full bg-current" />
              <span className="size-1.5 rounded-full bg-current" />
              <span className="size-1.5 rounded-full bg-current" />
            </span>
            Waiting for an answer
          </p>
        )}
        {answer.status === 'stopped' && (
          <p className="text-sm text-soft">{hasText ? 'You stopped the answer here.' : 'You stopped the answer before it started.'}</p>
        )}
        {answer.truncated && (
          <p className="text-sm text-soft">The answer hit the model’s length limit. Ask the model to continue.</p>
        )}
        {answer.error && <ErrorNotice error={answer.error} model={answer.model} onRetry={onRetry} onPickModel={onPickModel} />}
      </div>

      <footer className="mt-2 -ml-2.5 flex flex-wrap items-center gap-x-0.5 gap-y-1">
        {hasText && !streaming && (
          <>
            <Button variant="quiet" onClick={() => void copy(answer.content)}>
              {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
              {copied ? 'Copied' : copyLabel}
            </Button>
            <SpeechControls id={id} text={answer.content} />
          </>
        )}
        {!streaming && !answer.error && onRetry && (
          <Button variant="quiet" onClick={onRetry} title="Get a new answer to the same question">
            <RotateCcw size={14} aria-hidden="true" /> Regenerate
          </Button>
        )}
        {elapsed !== null && (hasText || streaming) && (
          <span className="px-2.5 text-[13px] text-soft tabular-nums">
            {formatSeconds(elapsed)}
            {answer.tokens ? ` · ${formatTokens(answer.tokens)}` : ''}
          </span>
        )}
      </footer>
      <span role="status" className="sr-only">
        {streaming ? 'The model is answering' : 'The answer is ready'}
      </span>
    </article>
  );
});
