// DifAi's own demo booking form (owner 2026-12-27, modelled on NUSI's):
// helpers for the day strip, words count and IST labels. Slots come from GET /api/demo/slots as ISO instants grouped by
// their IST date (YYYY-MM-DD). Times always show in IST: demos are run from
// India for Indian advocates.

export interface DemoSlots { minutes: number; timeZone: 'Asia/Kolkata'; days: Array<{ date: string; slots: string[] }> }
export interface DemoVerifyStart { challengeId: string; expiresAt: string; resendAfterSeconds: number; emailedTo: string | null; whatsappSent: boolean }
export interface DemoVerified { verifyToken: string; phone: string; phoneVerified: boolean }
export interface DemoBooked { start: string; end: string; minutes: number; meetUrl: string | null; when: string }

const TZ = 'Asia/Kolkata';
const timeFmt = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: TZ });
const longDateFmt = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ });
const isoDateFmt = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: TZ });

/** "4:30 pm" in IST. */
export const slotTime = (iso: string) => timeFmt.format(new Date(iso)).replace(/\s?([ap])\.?m\.?/i, ' $1m').toLowerCase();
/** "Monday, 28 December" for an IST date string. */
export const longDate = (date: string) => longDateFmt.format(new Date(`${date}T12:00:00+05:30`));
/** Today's date in IST, YYYY-MM-DD. */
export const todayIst = (now = new Date()) => isoDateFmt.format(now);

const dayFmt = new Intl.DateTimeFormat('en-IN', { weekday: 'short', timeZone: TZ });
const dayNumFmt = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', timeZone: TZ });
/** Day card label for an IST date: { day: "MON", date: "28 Dec" }. */
export function dayCard(date: string): { day: string; date: string } {
  const d = new Date(`${date}T12:00:00+05:30`);
  return { day: dayFmt.format(d).toUpperCase(), date: dayNumFmt.format(d) };
}

/** Words typed, for "0 / 10 words minimum". */
export const wordCount = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;
export const MIN_PURPOSE_WORDS = 10;
