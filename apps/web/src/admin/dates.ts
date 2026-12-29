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
