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
  return timeAgo(d.createdAt) || (d.updated ?? '');
}
