import { ChevronDown } from 'lucide-react';
import { modelName } from '../lib/models.ts';
import { useModels } from '../store/models.ts';
import { useUi } from '../store/ui.ts';
import { ModelMark } from './Brand.tsx';

export function ModelButton({
  model,
  onPick,
  className = '',
  label = 'Vaihda mallia',
  disabled,
}: {
  model: string;
  onPick: (id: string) => void;
  className?: string;
  label?: string;
  disabled?: boolean;
}) {
  const models = useModels((s) => s.models);
  const name = modelName(models, model);
  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={`${label}. Nyt valittu: ${name}`}
      onClick={() => useUi.getState().openPicker(model, onPick)}
      className={`inline-flex h-9 min-w-0 items-center gap-2 rounded-lg px-2.5 text-sm font-semibold transition-colors hover:bg-raised disabled:opacity-50 ${className}`}
    >
      <ModelMark model={model} />
      <span className="truncate">{name}</span>
      <ChevronDown size={15} className="shrink-0 text-soft" aria-hidden="true" />
    </button>
  );
}
