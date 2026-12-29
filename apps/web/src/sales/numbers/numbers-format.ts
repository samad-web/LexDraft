// Formatting and periods for the numbers pages (Phase 2). Days are India
// time (IST), as on the server: the period picker sends YYYY-MM-DD days.

import { dayKey } from '../format';

const DAY_MS = 86_400_000;

/** "Under 1 min", "4 min", "1 h 20 min", "2 h", "1 d 3 h". Null = "—" (nothing to measure). */
export function fmtMinutes(min: number | null | undefined): string {
  if (min == null || !Number.isFinite(min)) return '—';
  if (min < 1) return 'Under 1 min';
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  if (m < 24 * 60) {
    const h = Math.floor(m / 60);
    const r = m % 60;
    return r ? `${h} h ${r} min` : `${h} h`;
  }
  const totalH = Math.round(m / 60);
  const d = Math.floor(totalH / 24);
  const h = totalH % 24;
  return h ? `${d} d ${h} h` : `${d} d`;
}

/** 0.4 → "40%", no decimals. Null = "—". */
export function fmtPercent(x: number | null | undefined): string {
  if (x == null || !Number.isFinite(x)) return '—';
  return `${Math.round(x * 100)}%`;
}

/** Indian grouping: 123456 → "1,23,456". Whole rupees. */
export function groupIndian(n: number): string {
  const neg = n < 0;
  const s = String(Math.round(Math.abs(n)));
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3);
  const grouped = rest ? `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${last3}` : last3;
  return `${neg ? '-' : ''}${grouped}`;
}

/** "₹1,23,456". */
export const fmtInr = (n: number | null | undefined) => `₹${groupIndian(Number(n ?? 0))}`;

// ---- periods ----------------------------------------------------------------

export type PeriodKey = 'week' | 'month' | 'last_month';
export const PERIODS: Array<{ key: PeriodKey; label: string }> = [
  { key: 'week', label: 'This week' },
  { key: 'month', label: 'This month' },
  { key: 'last_month', label: 'Last month' },
];

const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

/** The days (IST, both included) for a period, as of `now`. A week starts on Monday. */
export function periodRange(key: PeriodKey, now = new Date()): { from: string; to: string } {
  const today = dayKey(now);
  if (key === 'week') {
    const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
    return { from: addDays(today, -dow), to: today };
  }
  const first = `${today.slice(0, 7)}-01`;
  if (key === 'month') return { from: first, to: today };
  const lastDay = addDays(first, -1);
  return { from: `${lastDay.slice(0, 7)}-01`, to: lastDay };
}

const dayFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' });
/** "1 Dec – 30 Dec" (or one day). */
export function fmtRange(from: string, to: string): string {
  const f = dayFmt.format(new Date(`${from}T00:00:00Z`));
  const t = dayFmt.format(new Date(`${to}T00:00:00Z`));
  return from === to ? f : `${f} – ${t}`;
}
