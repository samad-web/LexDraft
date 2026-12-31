const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * quick-win: "5 min ago", "3 h ago", "yesterday", "4 days ago", then a date
 * ("12 Dec", "12 Dec 2025"). '' for a missing or unreadable time.
 */
export function timeAgo(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return '';
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return '';
  const mins = Math.floor((now.getTime() - t.getTime()) / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  const date = `${t.getDate()} ${MONTHS[t.getMonth()]}`;
  return t.getFullYear() === now.getFullYear() ? date : `${date} ${t.getFullYear()}`;
}

/** When a document was added, as a real time; the stored label only when
 *  there is no timestamp (it said "just now" for ever). */
export function docWhen(d: { createdAt?: string; updated?: string }): string {
  return timeAgo(d.createdAt) || compactAgo(d.updated ?? '');
}

/** The server's older short labels ("36m ago", "4h ago", "3d ago") in the
 *  app's words, until every server sends them that way (walk 14). */
export function compactAgo(label: string): string {
  const m = /^(\d+)(mo|m|h|d|y)\s*ago$/.exec(label.trim());
  if (!m) return label;
  const n = Number(m[1]);
  if (m[2] === 'm') return `${n} min ago`;
  if (m[2] === 'h') return `${n} h ago`;
  if (m[2] === 'd') return n === 1 ? 'yesterday' : `${n} days ago`;
  if (m[2] === 'mo') return n === 1 ? 'a month ago' : `${n} months ago`;
  return n === 1 ? 'a year ago' : `${n} years ago`;
}

/** Server notes that carry a raw "2026-12-30" read "30 Dec" this year and
 *  "8 Jan 2027" otherwise, like timeAgo (walk 16: Home's Needs attention said
 *  "was due 2026-12-30"; walk 17: the year got cut off on an SE). Other text
 *  is kept. */
export function readableDates(text: string, now: Date = new Date()): string {
  return text.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (whole, y: string, m: string, d: string) => {
    const mi = Number(m) - 1;
    const di = Number(d);
    if (!(mi >= 0 && mi < 12 && di >= 1 && di <= 31)) return whole;
    // A no-break space keeps "30 Dec" on one line when the note wraps (walk 18).
    return Number(y) === now.getFullYear() ? `${di}\u00a0${MONTHS[mi]}` : `${di}\u00a0${MONTHS[mi]} ${y}`;
  });
}
