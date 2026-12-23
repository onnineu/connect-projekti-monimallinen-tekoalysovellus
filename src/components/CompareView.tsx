import { Merge, Plus, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useReveal } from '../lib/motion.ts';
import type { Comparison } from '../lib/types.ts';
import { MAX_MODELS, mergeable, MIN_MODELS, useCompare } from '../store/compare.ts';
import { useModels } from '../store/models.ts';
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
  const { question, models, setQuestion, setModelAt, addModel, removeModelAt, run, fillModels } = useCompare();
  const available = useModels((s) => s.models.length);
  const failed = useModels((s) => s.failed);
  const content = useReveal<HTMLDivElement>();
  useEffect(fillModels, [available, fillModels]);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div ref={content} className="mx-auto flex min-h-full max-w-2xl flex-col justify-center px-4 py-10 sm:px-6">
        <h2 className="text-[28px] leading-tight font-bold tracking-tight text-balance sm:text-4xl">Kysy samaa usealta mallilta</h2>
        <p className="mt-3 text-soft sm:text-base">
          Näet vastaukset vierekkäin ja voit yhdistää niistä parhaat yhdeksi. Jokainen malli laskutetaan erikseen.
        </p>

        <ul aria-label="Vertailtavat mallit" className="mt-7 flex flex-wrap gap-2">
          {models.map((model, index) => (
            <li key={index} className="flex max-w-full items-center rounded-lg border border-line bg-surface">
              <ModelButton model={model} onPick={(id) => setModelAt(index, id)} label={`Vaihda malli ${index + 1}`} />
              {models.length > MIN_MODELS && (
                <IconButton label="Poista malli vertailusta" className="size-8!" onClick={() => removeModelAt(index)}>
                  <X size={15} />
                </IconButton>
              )}
            </li>
          ))}
          {models.length > 0 && models.length < MAX_MODELS && (
            <li>
              <Button onClick={addModel} className="h-9.5! border-dashed">
                <Plus size={16} aria-hidden="true" /> Lisää malli
              </Button>
            </li>
          )}
          {models.length === 0 && (
            <li className="flex items-center gap-3 text-sm text-soft">
              {failed ? 'Mallilistaa ei saatu haettua. Tarkista verkkoyhteys.' : 'Haetaan malleja OpenRouterista'}
              {failed && <Button onClick={() => void useModels.getState().refresh()}>Hae uudelleen</Button>}
            </li>
          )}
        </ul>

        <div className="mt-3">
          <Composer
            value={question}
            onChange={setQuestion}
            onSubmit={run}
            disabled={models.length < MIN_MODELS}
            placeholder="Kirjoita kysymys kaikille malleille"
            submitLabel="Vertaa"
            minRows={3}
          />
        </div>
      </div>
    </div>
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
            <span className="max-sm:sr-only">Uusi vertailu</span>
          </Button>
        </div>

        {comparison.merged && (
          <Merged>
            <AnswerBlock
              id={`${comparison.id}:merge`}
              answer={comparison.merged}
              copyLabel="Kopioi yhdistetty vastaus"
              action={merging ? <StopButton label="Pysäytä yhdistäminen" onStop={() => stopMerge(comparison.id)} /> : undefined}
              onRetry={startMerge}
              onPickModel={() =>
                useUi.getState().openPicker(mergeModel, (model) => {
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
              aria-label={`Vastaus ${index + 1}`}
              className="min-w-0 snap-start border-line px-4 pt-3 pb-6 not-first:border-l sm:px-6"
            >
              <AnswerBlock
                id={answer.id}
                answer={answer}
                action={
                  answer.status === 'streaming' ? (
                    <StopButton label={`Pysäytä vastaus ${index + 1}`} onStop={() => stop(comparison.id, answer.id)} />
                  ) : answer.content.trim() ? (
                    <label className="flex h-8 shrink-0 cursor-pointer items-center gap-2 text-[13px] text-soft">
                      <input
                        type="checkbox"
                        checked={answer.included}
                        onChange={() => toggleIncluded(comparison.id, answer.id)}
                        className="size-4 accent-accent-fill"
                      />
                      Mukaan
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
            ? 'Voit yhdistää, kun vastaukset ovat valmiit.'
            : chosen < 2
              ? 'Valitse vähintään kaksi vastausta yhdistettäväksi.'
              : `Yhdistetään ${chosen} vastausta. Tämä on erillinen maksullinen pyyntö.`}
        </p>
        <ModelButton model={mergeModel} onPick={setMergeModel} label="Vaihda yhdistävää mallia" disabled={merging} className="max-sm:basis-full max-sm:justify-start max-sm:border max-sm:border-line" />
        <Button variant="primary" disabled={waiting || merging || chosen < 2} onClick={startMerge} className="whitespace-nowrap max-sm:basis-full">
          <Merge size={16} aria-hidden="true" />
          {merging ? 'Yhdistetään' : 'Yhdistä parhaat vastaukset'}
        </Button>
      </div>
    </div>
  );
}

function Merged({ children }: { children: React.ReactNode }) {
  const box = useReveal<HTMLElement>({ y: 12 });
  return (
    <section ref={box} aria-label="Yhdistetty vastaus" className="mx-3 mb-6 rounded-2xl border border-accent/40 bg-accent-tint px-4 py-4 sm:mx-6 sm:px-6">
      <div className="max-w-3xl">
        <h3 className="mb-1 text-lg font-bold">Yhdistetty vastaus</h3>
        {children}
      </div>
    </section>
  );
}
