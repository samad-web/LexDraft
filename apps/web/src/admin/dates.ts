// One date format for the admin pages (admin UX review 2026-12-29), always
// India time: "29 Dec 2026, 8:28 pm" and, date only, "29 Dec 2026".

const IST = 'Asia/Kolkata';
const dateFmt = new Intl.DateTimeFormat('en-IN', { timeZone: IST, day: 'numeric', month: 'short', year: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('en-IN', { timeZone: IST, hour: 'numeric', minute: '2-digit', hour12: true });

function valid(iso: string | Date | null | undefined): Date | null {
  if (!iso) return null;
  const d = iso instanceof Date ? iso : new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "29 Dec 2026", or `empty` when there is no date. */
export function fmtAdminDate(iso: string | Date | null | undefined, empty = '-'): string {
  if (isDateOnly(iso)) return fmtAdminDay(iso, empty);
  const d = valid(iso);
  return d ? dateFmt.format(d) : empty;
}

/** "8:28 pm" (India time). */
export function fmtAdminTime(iso: string | Date | null | undefined, empty = '-'): string {
  const d = valid(iso);
  return d ? timeFmt.format(d).replace(/\s?(AM|PM)$/i, (m) => ` ${m.trim().toLowerCase()}`) : empty;
}

/** "29 Dec 2026, 8:28 pm" (India time), or `empty` when there is no date. */
export function fmtAdminDateTime(iso: string | Date | null | undefined, empty = '-'): string {
  const d = valid(iso);
  return d ? `${fmtAdminDate(d)}, ${fmtAdminTime(d)}` : empty;
}

// ---- date-only values ---------------------------------------------------------
// Some fields are a day, not a moment: firms.renews_at is a DATE column (0003),
// a free account's or trial's end is the last day. The API sends those as
// "YYYY-MM-DD"; shown with a time they read "1 Jan, 5:30 am" (UTC midnight in
// India), which is false. Format them with fmtAdminDay / fmtWhenDay.

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** "2027-01-01" (a calendar day, no time). */
export function isDateOnly(v: unknown): v is string {
  return typeof v === 'string' && DATE_ONLY.test(v);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "1 Jan 2027" for a day: "YYYY-MM-DD" as it is (no time zone shift), a
 *  timestamp as its India date. Never shows a time. */
export function fmtAdminDay(v: string | Date | null | undefined, empty = '-'): string {
  if (isDateOnly(v)) {
    const [y, m, d] = v.split('-').map(Number);
    return m! >= 1 && m! <= 12 ? `${d} ${MONTHS[m! - 1]} ${y}` : empty;
  }
  return fmtAdminDate(v, empty);
}

/** The day activity tracking (sign-ins, active days) started: the API's lib/last-active
 *  ACTIVITY_TRACKING_SINCE. One date for every "tracking started" note (Overview, Users, firm page). */
export const ACTIVITY_TRACKING_SINCE = '2026-12-29';

/** "Activity tracking started 29 Dec 2026; earlier days use AI use only." */
export const activityTrackingNote = (): string =>
  `Activity tracking started ${fmtAdminDay(ACTIVITY_TRACKING_SINCE)}; earlier days use AI use only.`;

/** Last active unknown (review round 5): sign-ins are only tracked since ACTIVITY_TRACKING_SINCE, so for
 *  an account made before then "never" would be wrong: "Not tracked before 29 Dec 2026". An account made
 *  on or after that day with nothing recorded reads "No activity yet". */
export function noActivityText(createdAt?: string | Date | null): string {
  if (createdAt && istDayOf(createdAt) >= ACTIVITY_TRACKING_SINCE) return 'No activity yet';
  return `Not tracked before ${fmtAdminDay(ACTIVITY_TRACKING_SINCE)}`;
}

/** Last active: a day-only record (an active day, no time) shows the day only, never "12:00 am".
 *  Nothing recorded: `empty`, by default noActivityText() ("Not tracked before 29 Dec 2026"). */
export function fmtLastActive(at: string | null | undefined, dayOnly: boolean | null | undefined, empty = noActivityText()): string {
  if (!at) return empty;
  return dayOnly ? fmtAdminDay(at, empty) : fmtAdminDateTime(at, empty);
}

/** The India calendar day of a timestamp, or a "YYYY-MM-DD" as it is. */
export function istDayOf(v: string | Date): string {
  if (isDateOnly(v)) return v;
  const d = valid(v);
  return d ? new Intl.DateTimeFormat('en-CA', { timeZone: IST, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d) : '';
}

/** A day relative to today, no time: "Today", "Tomorrow", "Yesterday",
 *  "4 Jan", or "4 Jan 2028" when it is not this year. */
export function fmtWhenDay(v: string | Date, now = new Date()): string {
  const day = istDayOf(v);
  if (!day) return '-';
  const today = istDayOf(now);
  const diff = Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  const [y, m, d] = day.split('-').map(Number);
  return y === Number(today.slice(0, 4)) ? `${d} ${MONTHS[m! - 1]}` : `${d} ${MONTHS[m! - 1]} ${y}`;
}
