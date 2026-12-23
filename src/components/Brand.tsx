import { useId } from 'react';
import { categoryOf } from '../lib/models.ts';

const BLUE = 'M55.7 0L95.7 0C97.3 0 98.3 1.7 97.4 3L80.3 27.9L56.7 27.9C40.9 27.9 28.2 39.6 28.2 54.6C28.2 67 35.6 75.6 45.7 78.8C46.9 79.2 47.4 80.3 46.8 81.5L38.2 97.4C37.9 97.7 37.4 98 36.8 98C11.3 95.2 0 81.7 0 54.6C0 19.8 28.1 0 55.7 0Z';
const PURPLE = 'M80.3 27.9L89.7 27.9C117.7 27.9 129.4 42.8 129.4 61.4C129.4 88.2 108.9 106.2 82.1 106.2L73.1 106.2C64.1 106.2 58.1 110.6 39.6 117.7C37.7 118.4 36.3 116.9 37.1 114.8C43.5 97 53.1 83.7 68.1 83.7L80.7 83.7C94.5 83.7 104.5 74.6 104.5 63.2C104.5 52.6 95.6 45.9 87.1 45.9L71.3 45.9C69.8 45.9 69 44.3 69.9 42.9Z';

/** Connect AI:n tunnus. Sama kuva on tiedostossa public/icon.svg selaimen välilehteä varten. */
export function Logo({ size = 32 }: { size?: number }) {
  const id = useId();
  const url = (name: string) => `url(#${id}${name})`;
  return (
    <svg width={size} height={size * 0.912} viewBox="0 0 129.4 118" aria-hidden="true" className="shrink-0">
      <defs>
        <linearGradient id={`${id}blue`} gradientUnits="userSpaceOnUse" x1="12" y1="61.3" x2="88.8" y2="-0.2">
          <stop offset="0" stopColor="#0b46e0" />
          <stop offset="0.2" stopColor="#035eee" />
          <stop offset="0.4" stopColor="#026ae9" />
          <stop offset="0.55" stopColor="#0379e5" />
          <stop offset="0.66" stopColor="#0393ea" />
          <stop offset="0.74" stopColor="#02b4f2" />
          <stop offset="0.88" stopColor="#02d3fc" />
          <stop offset="1" stopColor="#03dffe" />
        </linearGradient>
        <linearGradient id={`${id}lower`} gradientUnits="userSpaceOnUse" x1="39" y1="116" x2="107" y2="83">
          <stop offset="0" stopColor="#5060f6" />
          <stop offset="0.3" stopColor="#7f6dfa" />
          <stop offset="0.5" stopColor="#a169fb" />
          <stop offset="1" stopColor="#833bf9" />
        </linearGradient>
        <linearGradient id={`${id}upper`} gradientUnits="userSpaceOnUse" x1="70" y1="44" x2="114" y2="37">
          <stop offset="0" stopColor="#4036e0" />
          <stop offset="0.55" stopColor="#8061f8" />
          <stop offset="1" stopColor="#a879fa" />
        </linearGradient>
        <linearGradient id={`${id}fade`} gradientUnits="userSpaceOnUse" x1="0" y1="40" x2="0" y2="76">
          <stop offset="0" stopColor="#fff" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <mask id={`${id}mask`} maskUnits="userSpaceOnUse" x="0" y="0" width="130" height="118">
          <path fill={url('fade')} d="M0 0h130v118H0z" />
        </mask>
      </defs>
      <path fill={url('lower')} d={PURPLE} />
      <path fill={url('upper')} mask={url('mask')} d={PURPLE} />
      <path fill={url('blue')} d={BLUE} />
      <circle cx="52.8" cy="60.7" r="4.6" fill="var(--logo-dot-1)" />
      <circle cx="67.1" cy="60.7" r="4.6" fill="var(--logo-dot-2)" />
      <circle cx="81.5" cy="60.7" r="4.6" fill="var(--logo-dot-3)" />
    </svg>
  );
}

/** Tunnus ja nimi yhdessä. */
export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`flex items-center gap-2.5 text-xl font-bold tracking-tight ${className}`}>
      <Logo /> Connect AI
    </span>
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
