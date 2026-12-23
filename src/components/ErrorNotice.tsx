import { CircleAlert, ExternalLink } from 'lucide-react';
import type { ApiError } from '../../shared/errors.ts';
import { ACTION_LABELS, ACTION_LINKS, describeError } from '../lib/errorTexts.ts';
import { useUi } from '../store/ui.ts';

interface Props {
  error: ApiError;
  onRetry?: () => void;
  onPickModel?: () => void;
}

export function ErrorNotice({ error, onRetry, onPickModel }: Props) {
  const text = describeError(error);
  const handlers = { retry: onRetry, pickModel: onPickModel, connect: () => useUi.getState().setConnect(true) };
  const style = 'inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-[13px] font-medium hover:bg-raised';

  return (
    <div role="alert" className="rounded-xl bg-danger-tint px-4 py-3">
      <p className="flex items-start gap-2 font-semibold">
        <CircleAlert size={17} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
        {text.title}
      </p>
      <p className="mt-1 text-sm">{text.help}</p>
      <div className="mt-3 flex flex-wrap gap-2 empty:hidden">
        {text.actions.map((action) => {
          const link = ACTION_LINKS[action];
          if (link) {
            return (
              <a key={action} href={link} target="_blank" rel="noopener noreferrer" className={style}>
                {ACTION_LABELS[action]}
                <ExternalLink size={13} aria-hidden="true" />
              </a>
            );
          }
          const handler = handlers[action as keyof typeof handlers];
          return (
            handler && (
              <button key={action} type="button" onClick={handler} className={style}>
                {ACTION_LABELS[action]}
              </button>
            )
          );
        })}
      </div>
    </div>
  );
}
