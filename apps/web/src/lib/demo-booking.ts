// DifAi's own demo booker (owner 2026-12-27): helpers for the month grid and
// IST labels. Slots come from GET /api/demo/slots as ISO instants grouped by
// their IST date (YYYY-MM-DD). Times always show in IST: demos are run from
// India for Indian advocates.

export interface DemoSlots { minutes: number; timeZone: 'Asia/Kolkata'; days: Array<{ date: string; slots: string[] }> }
export interface DemoBooked { start: string; end: string; minutes: number; meetUrl: string | null; when: string }

const TZ = 'Asia/Kolkata';
const timeFmt = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: TZ });
const longDateFmt = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ });
const monthFmt = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const isoDateFmt = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: TZ });

/** "4:30 pm" in IST. */
export const slotTime = (iso: string) => timeFmt.format(new Date(iso)).replace(/\s?([ap])\.?m\.?/i, ' $1m').toLowerCase();
/** "Monday, 28 December" for an IST date string. */
export const longDate = (date: string) => longDateFmt.format(new Date(`${date}T12:00:00+05:30`));
/** "December 2026" for "2026-12". */
export const monthLabel = (ym: string) => monthFmt.format(new Date(`${ym}-01T00:00:00Z`));
/** Today's date in IST, YYYY-MM-DD. */
export const todayIst = (now = new Date()) => isoDateFmt.format(now);

/** "2026-12" -> "2027-01" (step = +1 / -1). */
export function shiftMonth(ym: string, step: number): string {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + step, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** The month as weeks of 7 cells (Sunday first); null = padding. */
export function monthGrid(ym: string): Array<Array<string | null>> {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: Array<string | null> = Array.from({ length: first }, () => null);
  for (let d = 1; d <= count; d++) cells.push(`${ym}-${String(d).padStart(2, '0')}`);
  while (cells.length % 7) cells.push(null);
  const weeks: Array<Array<string | null>> = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** Morning / afternoon / evening buckets for the time list (IST). */
export function partOfDay(iso: string): 'Morning' | 'Afternoon' | 'Evening' {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: TZ }).format(new Date(iso)));
  return h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : 'Evening';
}
