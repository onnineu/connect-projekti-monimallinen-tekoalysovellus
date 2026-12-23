import { CircleAlert, ExternalLink } from 'lucide-react';
import { aiOf } from '../../shared/ais.ts';
import type { ApiError } from '../../shared/errors.ts';
import { AI_INFO } from '../lib/ais.ts';
import { describeError, type ErrorAction } from '../lib/errorTexts.ts';
import { useUi } from '../store/ui.ts';

interface Props {
  error: ApiError;
  /** Malli, jota virhe koskee. */
  model: string;
  onRetry?: () => void;
  onPickModel?: () => void;
}

export function ErrorNotice({ error, model, onRetry, onPickModel }: Props) {
  const text = describeError(error, model);
  const ai = aiOf(model);
  const info = ai && AI_INFO[ai];
  const actions: Record<ErrorAction, { label: string; href?: string; onClick?: () => void } | null> = {
    connect: ai && { label: `Connect ${AI_INFO[ai].name}`, onClick: () => useUi.getState().setConnect(ai) },
    billing: info && { label: `Open ${info.company} billing`, href: info.billingUrl },
    keys: info && { label: `Open ${info.company} keys`, href: info.keysUrl },
    retry: { label: 'Try again', onClick: onRetry },
    pickModel: { label: 'Change model', onClick: onPickModel },
  };
  const style = 'inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-[13px] font-medium hover:bg-raised';

  return (
    <ErrorBox title={text.title} help={text.help}>
      {text.actions.map((name) => {
        const action = actions[name];
        if (action?.href) {
          return (
            <a key={name} href={action.href} target="_blank" rel="noopener noreferrer" className={style}>
              {action.label}
              <ExternalLink size={13} aria-hidden="true" />
            </a>
          );
        }
        return (
          action?.onClick && (
            <button key={name} type="button" onClick={action.onClick} className={style}>
              {action.label}
            </button>
          )
        );
      })}
    </ErrorBox>
  );
}

export function ErrorBox({ title, help, children }: { title: string; help: string; children?: React.ReactNode }) {
  return (
    <div role="alert" className="rounded-xl bg-danger-tint px-4 py-3">
      <p className="flex items-start gap-2 font-semibold">
        <CircleAlert size={17} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
        {title}
      </p>
      <p className="mt-1 text-sm">{help}</p>
      <div className="mt-3 flex flex-wrap gap-2 empty:hidden">{children}</div>
    </div>
  );
}
