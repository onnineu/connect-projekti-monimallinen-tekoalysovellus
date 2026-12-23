import { Merge, Plus, X } from 'lucide-react';
import { useRef } from 'react';
import { aiOf } from '../../shared/ais.ts';
import { AI_INFO } from '../lib/ais.ts';
import { IN_CLAUDE } from '../lib/claude.ts';
import { useReveal } from '../lib/motion.ts';
import type { Comparison } from '../lib/types.ts';
import { useConnection, useCurrentModel } from '../store/auth.ts';
import { MAX_MODELS, mergeable, MIN_MODELS, useChosenModels, useCompare } from '../store/compare.ts';
import { useUi } from '../store/ui.ts';
import { AnswerBlock, StopButton } from './AnswerBlock.tsx';
import { Button, IconButton } from './Button.tsx';
import { Composer } from './Composer.tsx';
import { ModelButton } from './ModelButton.tsx';

export function CompareView() {
  const comparison = useCompare((s) => (s.current ? s.comparisons[s.current] : undefined));
  return comparison ? <Results key={comparison.id} comparison={comparison} /> : <NewComparison />;
}

function NewComparison() {
  const models = useChosenModels();
  const { question, setQuestion, setModelAt, addModel, removeModelAt, run } = useCompare();
  const content = useReveal<HTMLDivElement>();

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div ref={content} className="mx-auto flex min-h-full max-w-2xl flex-col justify-center px-4 py-10 sm:px-6">
        <h2 className="text-[28px] leading-tight font-bold tracking-tight text-balance sm:text-4xl">Ask several models the same thing</h2>
        <p className="mt-3 text-soft sm:text-base">
          See the answers side by side and combine the best parts into one.{' '}
          {IN_CLAUDE ? 'Every answer counts toward your Claude usage limits.' : 'Each answer uses that AI’s own key.'}
        </p>

        <ul aria-label="Models to compare" className="mt-7 flex flex-wrap gap-2">
          {models.map((model, index) => (
            <li key={index} className="flex max-w-full items-center rounded-lg border border-line bg-surface">
              <ModelButton model={model} onPick={(id) => setModelAt(index, id)} label={`Change model ${index + 1}`} />
              <ConnectHint model={model} />
              {models.length > MIN_MODELS && (
                <IconButton label="Remove model from comparison" className="size-8!" onClick={() => removeModelAt(index)}>
                  <X size={15} />
                </IconButton>
              )}
            </li>
          ))}
          {models.length < MAX_MODELS && (
            <li>
              <Button onClick={addModel} className="h-9.5! border-dashed">
                <Plus size={16} aria-hidden="true" /> Add model
              </Button>
            </li>
          )}
        </ul>

        <div className="mt-3">
          <Composer
            value={question}
            onChange={setQuestion}
            onSubmit={run}
            placeholder="Type a question for all models"
            submitLabel="Ask all"
            minRows={3}
          />
        </div>
      </div>
    </div>
  );
}

/** Valitun mallin tekoälyä ei ole vielä yhdistetty. */
function ConnectHint({ model }: { model: string }) {
  const ai = aiOf(useCurrentModel(model)) ?? 'claude';
  const connection = useConnection(ai);
  if (connection === 'connected' || connection === 'unknown') return null;
  return (
    <Button variant="quiet" className="mr-1 text-accent!" aria-label={`Connect ${AI_INFO[ai].name}`} onClick={() => useUi.getState().setConnect(ai)}>
      Connect
    </Button>
  );
}

const COLUMNS: Record<number, string> = { 2: 'md:grid-cols-2', 3: 'md:grid-cols-3' };

function Results({ comparison }: { comparison: Comparison }) {
  const { retry, stop, toggleIncluded, merge, stopMerge, mergeModel, setMergeModel, startNew } = useCompare();
  const page = useRef<HTMLDivElement>(null);
  const chosen = comparison.answers.filter(mergeable).length;
  const waiting = comparison.answers.some((a) => a.status === 'streaming');
  const merging = comparison.merged?.status === 'streaming';

  const startMerge = () => {
    merge(comparison.id);
    page.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={page} className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex items-start gap-4 px-4 pt-5 pb-4 sm:px-6">
          <h2 className="max-h-40 min-w-0 flex-1 overflow-y-auto text-lg font-semibold wrap-anywhere whitespace-pre-wrap">{comparison.question}</h2>
          <Button onClick={startNew} className="h-9! shrink-0">
            <Plus size={16} aria-hidden="true" />
            <span className="max-sm:sr-only">New comparison</span>
          </Button>
        </div>

        {comparison.merged && (
          <Merged>
            <AnswerBlock
              id={`${comparison.id}:merge`}
              answer={comparison.merged}
              copyLabel="Copy combined answer"
              action={merging ? <StopButton label="Stop combining" onStop={() => stopMerge(comparison.id)} /> : undefined}
              onRetry={startMerge}
              onPickModel={() =>
                useUi.getState().openPicker(comparison.merged?.model ?? '', (model) => {
                  setMergeModel(model);
                  startMerge();
                })
              }
            />
          </Merged>
        )}

        <div
          className={`grid border-t border-line max-md:snap-x max-md:snap-mandatory max-md:auto-cols-[88%] max-md:grid-flow-col max-md:overflow-x-auto ${COLUMNS[comparison.answers.length] ?? ''}`}
        >
          {comparison.answers.map((answer, index) => (
            <section
              key={answer.id}
              aria-label={`Answer ${index + 1}`}
              className="min-w-0 snap-start border-line px-4 pt-3 pb-6 not-first:border-l sm:px-6"
            >
              <AnswerBlock
                id={answer.id}
                answer={answer}
                action={
                  answer.status === 'streaming' ? (
                    <StopButton label={`Stop answer ${index + 1}`} onStop={() => stop(comparison.id, answer.id)} />
                  ) : answer.content.trim() ? (
                    <label className="flex h-8 shrink-0 cursor-pointer items-center gap-2 text-[13px] text-soft">
                      <input
                        type="checkbox"
                        checked={answer.included}
                        onChange={() => toggleIncluded(comparison.id, answer.id)}
                        className="size-4 accent-accent-fill"
                      />
                      Include
                    </label>
                  ) : undefined
                }
                onRetry={() => retry(comparison.id, answer.id)}
                onPickModel={() => useUi.getState().openPicker(answer.model, (model) => retry(comparison.id, answer.id, model))}
              />
            </section>
          ))}
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-end gap-x-3 gap-y-2 border-t border-line bg-surface px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:px-5">
        <p className="min-w-0 flex-1 text-sm text-soft max-sm:basis-full max-sm:px-1">
          {waiting
            ? 'You can combine them once the answers are ready.'
            : chosen < 2
              ? 'Choose at least two answers to combine.'
              : `Combines ${chosen} answers. ${IN_CLAUDE ? 'This also uses your Claude limits.' : 'You pay for this answer too.'}`}
        </p>
        <ModelButton model={mergeModel ?? ''} onPick={setMergeModel} label="Change the model that combines" disabled={merging} className="max-sm:basis-full max-sm:justify-start max-sm:border max-sm:border-line" />
        <Button variant="primary" disabled={waiting || merging || chosen < 2} onClick={startMerge} className="whitespace-nowrap max-sm:basis-full">
          <Merge size={16} aria-hidden="true" />
          {merging ? 'Combining' : 'Combine the best answers'}
        </Button>
      </div>
    </div>
  );
}

function Merged({ children }: { children: React.ReactNode }) {
  const box = useReveal<HTMLElement>({ y: 12 });
  return (
    <section ref={box} aria-label="Combined answer" className="mx-3 mb-6 rounded-2xl border border-accent/40 bg-accent-tint px-4 py-4 sm:mx-6 sm:px-6">
      <div className="max-w-3xl">
        <h3 className="mb-1 text-lg font-bold">Combined answer</h3>
        {children}
      </div>
    </section>
  );
}
