// Dates, numbers and plain wording for the blog manager app. Days are Indian days, whatever the
// phone's clock says.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const IST_MS = 5.5 * 3_600_000;
const DAY_MS = 86_400_000;

/** YYYY-MM-DD in India. A plain date stays as it is. '' when it is not a date. */
export function dayKey(v: string | Date): string {
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const t = new Date(v).getTime();
  return Number.isNaN(t) ? '' : new Date(t + IST_MS).toISOString().slice(0, 10);
}
export const todayKey = (now = new Date()) => dayKey(now);
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
export const weekday = (day: string) => WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()] ?? '';
export const isSunday = (day: string) => weekday(day) === 'Sunday';

/** "31 Dec 2026" */
export function fmtDay(v: string): string {
  const k = dayKey(v);
  if (!k) return 'Date not known';
  const [y, m, d] = k.split('-').map(Number);
  return `${d} ${MONTHS[m! - 1]} ${y}`;
}
/** "31 Dec": only where the year is already on the screen (chart ends). */
export const fmtDayShort = (day: string) => fmtDay(day).replace(/ \d{4}$/, '');
/** "31 Dec 2026, 6:20 pm" */
export function fmtWhen(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return 'Date not known';
  const d = new Date(t + IST_MS);
  const h = d.getUTCHours();
  return `${fmtDay(iso)}, ${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

const nf = new Intl.NumberFormat('en-IN');
export const num = (n: number | null | undefined) => nf.format(Number.isFinite(n) ? Number(n) : 0);
export const plural = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
/** Whole percent; "under 1%" instead of 0% when there is something. */
export function share(n: number, total: number): string {
  if (!(total > 0) || !(n > 0)) return '0%';
  const p = (n / total) * 100;
  return p < 1 ? 'under 1%' : `${Math.round(p)}%`;
}
export const barWidth = (n: number, max: number) => (max > 0 && n > 0 ? Math.max(1, Math.min(100, (n / max) * 100)) : 0);

/** The change against the period before, as an arrow and words. */
export function change(now: number, before: number): { dir: 'up' | 'down' | 'same'; text: string } {
  if (now === before) return { dir: 'same', text: 'Same as before' };
  if (before === 0) return { dir: 'up', text: 'None before' };
  const pct = Math.round((Math.abs(now - before) / before) * 100);
  const dir = now > before ? 'up' : 'down';
  return { dir, text: `${dir === 'up' ? 'Up' : 'Down'} ${pct < 1 ? 'under 1' : num(pct)}% from ${num(before)}` };
}
