/**
 * When a flow message may go out (whatsapp-nurture-v2.md), in IST. Pure.
 *
 *   instant  07:30-21:00 every day: the answer to something the lead just did
 *            (one 21:00 end for marketing and utility: no marketing late at night)
 *   evening  19:00-20:45 Monday to Saturday: scheduled marketing, after court;
 *            never on a skip date (platform_settings 'sales_skip_dates')
 *   utility  09:00-21:00 every day: their demo, their payment
 *
 * A window's end is exclusive: 20:45 is already outside 'evening'.
 */

export type SendWindow = 'instant' | 'evening' | 'utility';

const IST_MS = 5.5 * 3_600_000;
const DAY_MS = 86_400_000;

interface WindowDef { from: number; to: number; days: readonly number[]; skipDates: boolean }
/** Minutes after IST midnight; days are 0 = Sunday ... 6 = Saturday. */
export const WINDOWS: Record<SendWindow, WindowDef> = {
  instant: { from: 7 * 60 + 30, to: 21 * 60, days: [0, 1, 2, 3, 4, 5, 6], skipDates: false },
  evening: { from: 19 * 60, to: 20 * 60 + 45, days: [1, 2, 3, 4, 5, 6], skipDates: true },
  utility: { from: 9 * 60, to: 21 * 60, days: [0, 1, 2, 3, 4, 5, 6], skipDates: false },
};

export const isSendWindow = (v: unknown): v is SendWindow => typeof v === 'string' && Object.prototype.hasOwnProperty.call(WINDOWS, v);

/** IST calendar date of an instant, 'YYYY-MM-DD'. */
export const istDate = (d: Date) => new Date(d.getTime() + IST_MS).toISOString().slice(0, 10);

/** platform_settings 'sales_skip_dates': an array of 'YYYY-MM-DD' (anything else is ignored). */
export function parseSkipDates(value: unknown): string[] {
  const list = Array.isArray(value) ? value : value && typeof value === 'object' && Array.isArray((value as { dates?: unknown }).dates) ? (value as { dates: unknown[] }).dates : [];
  return list.filter((v): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v));
}

/**
 * The first moment at or after `now` inside the window: `now` itself when it
 * is already inside. Looks up to 60 days ahead (a long run of skip dates).
 */
export function nextAllowed(window: SendWindow, now: Date, skipDates: readonly string[] = []): Date {
  const w = WINDOWS[window];
  const skip = new Set(w.skipDates ? skipDates : []);
  const ist = new Date(now.getTime() + IST_MS);
  const midnight = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - IST_MS;
  for (let day = 0; day < 60; day++) {
    const dayStart = midnight + day * DAY_MS;
    const istDay = new Date(dayStart + IST_MS);
    if (!w.days.includes(istDay.getUTCDay()) || skip.has(istDay.toISOString().slice(0, 10))) continue;
    const start = dayStart + w.from * 60_000;
    const end = dayStart + w.to * 60_000;
    if (now.getTime() >= end) continue;
    return new Date(Math.max(start, now.getTime()));
  }
  return new Date(midnight + 60 * DAY_MS + w.from * 60_000);
}

export const inWindow = (window: SendWindow, now: Date, skipDates: readonly string[] = []) =>
  nextAllowed(window, now, skipDates).getTime() === now.getTime();
