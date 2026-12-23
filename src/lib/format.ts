const LOCALE = 'en-US';

const dollars = (value: number, digits: number) =>
  new Intl.NumberFormat(LOCALE, { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: digits }).format(value);

export function formatMoney(value: number): string {
  if (value > 0 && value < 0.0001) return 'less than $0.0001';
  return dollars(value, Math.abs(value) < 1 ? 4 : 2);
}

export function formatPrice(prompt: number | null, completion: number | null): string {
  if (prompt === null || completion === null) return 'Price varies';
  if (prompt === 0 && completion === 0) return 'Free';
  return `${dollars(prompt, 2)} / ${dollars(completion, 2)}`;
}

export function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

export function formatContext(tokens: number): string {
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
