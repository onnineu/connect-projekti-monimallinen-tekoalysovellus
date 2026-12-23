const LOCALE = 'en-US';

export function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

export function formatTokens(tokens: number): string {
  return `${new Intl.NumberFormat(LOCALE, { notation: 'compact', maximumFractionDigits: 1 }).format(tokens)} tokens`;
}

/** Kuukausi kirjoitetaan sanana, koska 03/04 luetaan eri maissa eri tavoin. */
export function formatDate(date: string | number, time = false): string {
  return new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium', timeStyle: time ? 'short' : undefined }).format(new Date(date));
}

export function titleFrom(text: string): string {
  const line = text.trim().replace(/\s+/g, ' ');
  if (line.length <= 48) return line;
  const cut = line.slice(0, 48);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 24))}…`;
}
