import { categoryOf } from '../lib/models.ts';

export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <rect width="32" height="32" rx="8" className="fill-accent-fill" />
      <g fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round">
        <path d="M9 8.5c6 0 5 7.5 12.5 7.5M9 16h12.5M9 23.5c6 0 5-7.5 12.5-7.5" />
      </g>
      <g fill="#fff">
        <circle cx="8.5" cy="8.5" r="2.4" />
        <circle cx="8.5" cy="16" r="2.4" />
        <circle cx="8.5" cy="23.5" r="2.4" />
        <circle cx="23" cy="16" r="3.6" />
      </g>
    </svg>
  );
}

/** Mallin tunnusmerkki. Muoto ja väri yhdessä, jotta mallit erottaa myös ilman värejä. */
export function ModelMark({ model, size = 12 }: { model: string | null; size?: number }) {
  const category = categoryOf(model ?? '');
  const color = category ? `var(--${category})` : 'var(--auto)';
  return (
    <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden="true" className="shrink-0">
      {category === 'claude' && <circle cx="6" cy="6" r="5" fill={color} />}
      {category === 'gpt' && <rect x="1.2" y="1.2" width="9.6" height="9.6" rx="2.4" fill={color} />}
      {category === 'gemini' && <path d="M6 0.4 11.6 6 6 11.6 0.4 6Z" fill={color} />}
      {(category === 'auto' || !category) && <circle cx="6" cy="6" r="4" fill="none" stroke={color} strokeWidth="2.4" />}
    </svg>
  );
}
