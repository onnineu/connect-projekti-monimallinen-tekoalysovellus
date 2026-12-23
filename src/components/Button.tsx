import type { ComponentProps, ReactNode } from 'react';

const BASE =
  'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors duration-150 disabled:opacity-45 disabled:cursor-not-allowed select-none';

const VARIANTS = {
  primary: 'bg-accent-fill text-white hover:brightness-110 px-4 h-10',
  secondary: 'border border-line bg-surface text-ink hover:bg-raised px-3.5 h-10',
  quiet: 'text-soft hover:bg-raised hover:text-ink px-2.5 h-8 text-[13px]',
  danger: 'border border-line text-danger hover:bg-danger-tint px-3.5 h-10',
};

export function buttonClass(variant: keyof typeof VARIANTS = 'secondary', extra = ''): string {
  return `${BASE} ${VARIANTS[variant]} ${extra}`;
}

export function Button({
  variant = 'secondary',
  className = '',
  ...props
}: ComponentProps<'button'> & { variant?: keyof typeof VARIANTS }) {
  return <button type="button" className={buttonClass(variant, className)} {...props} />;
}

/** Pelkkä kuvake. label on pakollinen, jotta ruudunlukija ja vihjeteksti kertovat, mitä painike tekee. */
export function IconButton({
  label,
  children,
  className = '',
  ...props
}: Omit<ComponentProps<'button'>, 'aria-label' | 'title'> & { label: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-soft transition-colors duration-150 hover:bg-raised hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
