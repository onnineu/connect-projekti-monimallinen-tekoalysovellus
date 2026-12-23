import { Check, RefreshCw, Search } from 'lucide-react';
import { useState } from 'react';
import { AIS, aiOf, type Ai, type ModelInfo } from '../../shared/ais.ts';
import { AI_INFO } from '../lib/ais.ts';
import { IN_CLAUDE } from '../lib/claude.ts';
import { formatDate, formatTokens } from '../lib/format.ts';
import { searchModels } from '../lib/models.ts';
import { useAuth, useConnection } from '../store/auth.ts';
import { useModels } from '../store/models.ts';
import { useUi } from '../store/ui.ts';
import { AiLogo, ModelMark } from './AiLogo.tsx';
import { Button } from './Button.tsx';
import { Dialog } from './Dialog.tsx';

export function ModelPicker() {
  const picker = useUi((s) => s.picker);
  return picker && <PickerDialog key={picker.current} {...picker} />;
}

function PickerDialog({ current, onPick }: { current: string; onPick: (id: string) => void }) {
  const models = useModels((s) => s.models);
  const [ai, setAi] = useState<Ai>(aiOf(current) ?? 'claude');
  const [query, setQuery] = useState('');
  const close = useUi((s) => s.closePicker);

  const searching = query.trim().length > 0;
  const found = searching ? searchModels(models, query) : models.filter((m) => aiOf(m.id) === ai);

  return (
    <Dialog title="Choose a model" onClose={close} className="max-w-xl">
      <div className="px-5" hidden={IN_CLAUDE}>
        <label className="flex h-10 items-center gap-2.5 rounded-lg border border-line bg-canvas px-3 focus-within:border-accent">
          <Search size={16} className="text-soft" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by model name"
            aria-label="Search models"
            className="h-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-soft max-sm:text-base"
          />
        </label>
        <div role="group" aria-label="AI" className="mt-3 flex border-b border-line">
          {AIS.map((id) => {
            const selected = !searching && ai === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  setAi(id);
                  setQuery('');
                }}
                className={`-mb-px flex h-10 flex-auto items-center justify-center gap-1.5 border-b-2 px-1 text-sm font-medium transition-colors ${selected ? 'border-accent text-ink' : 'border-transparent text-soft hover:text-ink'}`}
              >
                <AiLogo ai={id} size={16} />
                {/* Puhelimella kaikki kuusi mahtuvat, kun vain valitun nimi näkyy. */}
                <span className={selected ? '' : 'max-sm:sr-only'}>{AI_INFO[id].name}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className={`${IN_CLAUDE ? 'max-h-[60dvh]' : 'h-[min(26rem,52dvh)]'} overflow-y-auto p-2`}>
        {found.map((model) => (
          <ModelRow
            key={model.id}
            model={model}
            selected={model.id === current}
            onPick={() => {
              close();
              onPick(model.id);
            }}
          />
        ))}
        {found.length === 0 &&
          (searching ? (
            <p className="px-3 py-10 text-center text-soft">No models match "{query.trim()}". The search covers the AIs you’ve connected.</p>
          ) : (
            <EmptyList ai={ai} />
          ))}
      </div>
      {!IN_CLAUDE && !searching && found.length > 0 && <ListFooter ai={ai} />}
    </Dialog>
  );
}

function EmptyList({ ai }: { ai: Ai }) {
  const { name } = AI_INFO[ai];
  const connection = useConnection(ai);
  const loading = useModels((s) => s.loading[ai]);
  if (connection === 'none' || connection === 'rejected') {
    return (
      <div className="flex flex-col items-center gap-4 px-3 py-10 text-center">
        <p className="text-soft">You’ll see {name}’s models here once you connect it.</p>
        <Button
          variant="primary"
          onClick={() => {
            useUi.getState().closePicker();
            useUi.getState().setConnect(ai);
          }}
        >
          Connect {name}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-4 px-3 py-10 text-center text-soft">
      <p>{loading ? `Loading ${name}’s models` : `Couldn’t load ${name}’s models.`}</p>
      {!loading && <Button onClick={() => void useAuth.getState().refreshModels(ai)}>Try again</Button>}
    </div>
  );
}

function ListFooter({ ai }: { ai: Ai }) {
  const list = useModels((s) => s.lists[ai]);
  const loading = useModels((s) => s.loading[ai]);
  const [failed, setFailed] = useState(false);
  return (
    <footer className="flex items-center justify-between gap-4 border-t border-line py-2.5 pr-3 pl-5 text-[13px] text-soft">
      <p>{failed ? 'Couldn’t refresh. Showing the previous list.' : list && `List updated ${formatDate(list.fetchedAt, true)}`}</p>
      <Button
        variant="quiet"
        disabled={loading}
        className="shrink-0"
        onClick={async () => setFailed((await useAuth.getState().refreshModels(ai)) !== null)}
      >
        <RefreshCw size={14} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
        Refresh list
      </Button>
    </footer>
  );
}

function ModelRow({ model, selected, onPick }: { model: ModelInfo; selected: boolean; onPick: () => void }) {
  const facts = [model.about, model.contextLength && `Reads up to ${formatTokens(model.contextLength)}`, model.reasoning && 'Reasoning'].filter(Boolean);
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onPick}
      className={`block w-full rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-raised ${selected ? 'bg-accent-tint' : ''}`}
    >
      <span className="flex items-center gap-2 font-semibold">
        <ModelMark model={model.id} />
        <span className="truncate">{model.name}</span>
        {selected && <Check size={15} className="shrink-0 text-accent" aria-label="Selected" />}
      </span>
      {facts.length > 0 && <span className="mt-0.5 block pl-5.75 text-[13px] text-soft">{facts.join(' · ')}</span>}
    </button>
  );
}
