/**
 * Days, not moments (admin polish 2026-12-29). firms.renews_at is a `date`
 * column (0003): postgres-js reads it as UTC midnight, so sent as a full ISO
 * timestamp the admin showed "1 Jan, 5:30 am" (midnight UTC in India), a time
 * nobody set. Send such fields as "YYYY-MM-DD" and the web shows the day only.
 */

/** A `date` column value → "YYYY-MM-DD" (its UTC calendar day, which is the stored day). */
export function dateOnly(d: Date | string | null | undefined): string | null {
  if (d == null) return null;
  if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  const t = new Date(d);
  return Number.isNaN(t.getTime()) ? null : t.toISOString().slice(0, 10);
}

const IST_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });

/** A timestamp that stands for a day (a free account's last day, a trial's
 *  end) → its India calendar day, "YYYY-MM-DD". */
export function istDateOnly(d: Date | string | null | undefined): string | null {
  if (d == null) return null;
  if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  const t = new Date(d);
  return Number.isNaN(t.getTime()) ? null : IST_DAY.format(t);
}
