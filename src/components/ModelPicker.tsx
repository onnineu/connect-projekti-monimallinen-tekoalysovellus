import { Check, RefreshCw, Search } from 'lucide-react';
import { useState } from 'react';
import { formatContext, formatDate, formatPrice } from '../lib/format.ts';
import { AUTO_MODEL, CATEGORIES, categoryOf, searchModels } from '../lib/models.ts';
import type { Category, ModelInfo } from '../lib/types.ts';
import { useModels } from '../store/models.ts';
import { useUi } from '../store/ui.ts';
import { ModelMark } from './Brand.tsx';
import { Button } from './Button.tsx';
import { Dialog } from './Dialog.tsx';

export function ModelPicker() {
  const picker = useUi((s) => s.picker);
  return picker && <PickerDialog key={picker.current} {...picker} />;
}

function PickerDialog({ current, onPick }: { current: string; onPick: (id: string) => void }) {
  const { models, fetchedAt, loading, failed, refresh } = useModels();
  const [category, setCategory] = useState<Category>(categoryOf(current) ?? 'claude');
  const [query, setQuery] = useState('');
  const close = useUi((s) => s.closePicker);

  const searching = query.trim().length > 0;
  const found = searching ? searchModels(models, query) : models.filter((m) => m.category === category);

  const pick = (id: string) => {
    close();
    onPick(id);
  };

  return (
    <Dialog title="Valitse malli" onClose={close} className="max-w-2xl">
      <div className="px-5">
        <label className="flex h-10 items-center gap-2.5 rounded-lg border border-line bg-canvas px-3 focus-within:border-accent">
          <Search size={16} className="text-soft" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Hae mallin nimellä"
            aria-label="Hae mallia"
            className="h-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-soft max-sm:text-base"
          />
        </label>
        <div role="group" aria-label="Mallin tyyppi" className="mt-3 flex gap-1 overflow-x-auto border-b border-line">
          {CATEGORIES.map(({ id, label }) => {
            const selected = !searching && category === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  setCategory(id);
                  setQuery('');
                }}
                className={`-mb-px flex h-10 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-medium transition-colors ${selected ? 'border-accent text-ink' : 'border-transparent text-soft hover:text-ink'}`}
              >
                <ModelMark model={id === 'auto' ? AUTO_MODEL : { claude: 'anthropic/claude', gpt: 'openai/gpt', gemini: 'google/gemini' }[id]} size={10} />
                {label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="h-[min(26rem,52dvh)] overflow-y-auto p-2">
        {found.map((model) => (
          <ModelRow key={model.id} model={model} selected={model.id === current} onPick={pick} />
        ))}
        {found.length === 0 && (
          <div className="px-3 py-10 text-center text-soft">
            {loading && models.length === 0 && <p>Haetaan malleja OpenRouterista</p>}
            {!loading && models.length === 0 && (
              <>
                <p className="font-semibold text-ink">Mallilistaa ei saatu haettua</p>
                <p className="mt-1">Tarkista verkkoyhteys ja päivitä lista.</p>
              </>
            )}
            {models.length > 0 && <p>{searching ? `Haulla "${query.trim()}" ei löytynyt malleja.` : 'Tässä ryhmässä ei ole nyt malleja.'}</p>}
          </div>
        )}
      </div>

      <footer className="flex items-center justify-between gap-4 border-t border-line py-2.5 pr-3 pl-5 text-[13px] text-soft">
        <p>
          Hinta on kysymys / vastaus miljoonaa tokenia kohden. Token on sanan osa.
          <br />
          {failed && models.length > 0
            ? 'Päivitys ei onnistunut. Näkyvissä on edellinen lista.'
            : fetchedAt && `Lista haettu ${new Intl.DateTimeFormat('fi-FI', { dateStyle: 'short', timeStyle: 'short' }).format(fetchedAt)}`}
        </p>
        <Button variant="quiet" onClick={() => void refresh()} disabled={loading} className="shrink-0">
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
          Päivitä lista
        </Button>
      </footer>
    </Dialog>
  );
}

function ModelRow({ model, selected, onPick }: { model: ModelInfo; selected: boolean; onPick: (id: string) => void }) {
  const auto = model.category === 'auto';
  const facts = [
    model.contextLength && !auto && `Muisti ${formatContext(model.contextLength)}`,
    model.reasoning && !auto && 'Päättelevä',
    model.expires && `Poistuu ${formatDate(model.expires)}`,
  ].filter(Boolean);

  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={() => onPick(model.id)}
      className={`grid w-full grid-cols-[1fr_auto] items-start gap-x-4 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-raised ${selected ? 'bg-accent-tint' : ''}`}
    >
      <span className="min-w-0">
        <span className="flex items-center gap-2 font-semibold">
          <ModelMark model={model.id} />
          <span className="truncate">{model.name}</span>
          {selected && <Check size={15} className="shrink-0 text-accent" aria-label="Valittu" />}
        </span>
        <span className="mt-0.5 block truncate font-mono text-xs text-soft">{model.id}</span>
        {auto && (
          <span className="mt-1.5 block text-sm text-soft">
            OpenRouter valitsee jokaiseen viestiin sopivan mallin. Näet vastauksen yhteydessä, mikä malli vastasi.
          </span>
        )}
        {model.aliasOf && <span className="mt-1 block text-[13px] text-soft">Aina uusin versio, nyt {model.aliasOf}</span>}
        {facts.length > 0 && <span className="mt-1 block text-[13px] text-soft">{facts.join(' · ')}</span>}
      </span>
      <span className="text-right text-[13px] whitespace-nowrap tabular-nums">
        {formatPrice(model.promptPrice, model.completionPrice)}
        <span className="block text-soft max-sm:hidden">{model.maker}</span>
      </span>
    </button>
  );
}
