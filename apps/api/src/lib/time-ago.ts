// "35 min ago", "3 h ago", "yesterday", "4 days ago", then "12 Dec" - the
// same words as the web's lib/time-ago.ts. The documents list and the
// dashboard said "36m ago" / "2h ago" beside the app's "1 h ago" (iPhone
// walk 13). Dates are India time.
const DAY_FMT = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
const YEAR_FMT = new Intl.DateTimeFormat('en-IN', { year: 'numeric', timeZone: 'Asia/Kolkata' });

export function relativeFromIso(iso: string, now: Date = new Date()): string {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return '-';
  const mins = Math.floor((now.getTime() - t.getTime()) / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  const date = DAY_FMT.format(t);
  return YEAR_FMT.format(t) === YEAR_FMT.format(now) ? date : `${date} ${YEAR_FMT.format(t)}`;
}
