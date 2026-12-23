const dollars = (digits: number) =>
  new Intl.NumberFormat('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: digits });

export function formatMoney(value: number): string {
  if (value > 0 && value < 0.0001) return 'alle 0,0001 $';
  return `${dollars(Math.abs(value) < 1 ? 4 : 2).format(value)} $`;
}

export function formatPrice(prompt: number | null, completion: number | null): string {
  if (prompt === null || completion === null) return 'Hinta vaihtelee';
  if (prompt === 0 && completion === 0) return 'Ilmainen';
  const f = dollars(2);
  return `${f.format(prompt)} $ / ${f.format(completion)} $`;
}

export function formatSeconds(ms: number): string {
  return `${new Intl.NumberFormat('fi-FI', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(ms / 1000)} s`;
}

export function formatContext(tokens: number): string {
  return tokens >= 1_000_000
    ? `${new Intl.NumberFormat('fi-FI', { maximumFractionDigits: 1 }).format(tokens / 1_000_000)} milj. tokenia`
    : `${Math.round(tokens / 1000)} 000 tokenia`;
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('fi-FI').format(new Date(iso));
}

export function titleFrom(text: string): string {
  const line = text.trim().replace(/\s+/g, ' ');
  if (line.length <= 48) return line;
  const cut = line.slice(0, 48);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 24))}…`;
}
