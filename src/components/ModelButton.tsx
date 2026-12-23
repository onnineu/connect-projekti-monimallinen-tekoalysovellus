import { ChevronDown } from 'lucide-react';
import { modelName } from '../lib/models.ts';
import { useCurrentModel } from '../store/auth.ts';
import { useModels } from '../store/models.ts';
import { useUi } from '../store/ui.ts';
import { ModelMark } from './AiLogo.tsx';

export function ModelButton({
  model,
  onPick,
  className = '',
  label = 'Change model',
  disabled,
}: {
  model: string;
  onPick: (id: string) => void;
  className?: string;
  label?: string;
  disabled?: boolean;
}) {
  const models = useModels((s) => s.models);
  const current = useCurrentModel(model);
  const name = modelName(models, current);
  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={`${label}. Selected: ${name}`}
      onClick={() => useUi.getState().openPicker(current, onPick)}
      className={`inline-flex h-9 min-w-0 items-center gap-2 rounded-lg px-2.5 text-sm font-semibold transition-colors hover:bg-raised disabled:opacity-50 ${className}`}
    >
      <ModelMark model={current} />
      <span className="truncate">{name}</span>
      <ChevronDown size={15} className="shrink-0 text-soft" aria-hidden="true" />
    </button>
  );
}
