/**
 * The DifAi team answers WhatsApp Monday to Saturday, 10:00-19:00 IST
 * (whatsapp-nurture-v2.md). Used for "someone will reply here by ...". Pure.
 */
import { formatTime } from './rules';

const IST_MS = 5.5 * 3_600_000;
export const WORK = { from: 10, to: 19, days: [1, 2, 3, 4, 5, 6] } as const;

const istParts = (t: number) => {
  const d = new Date(t + IST_MS);
  const midnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - IST_MS;
  return { midnight, day: d.getUTCDay() };
};

/** `minutes` of working time after `now` (the clock stops outside working hours). */
export function addWorkingMinutes(now: Date, minutes: number): Date {
  let t = now.getTime();
  let left = minutes * 60_000;
  for (let guard = 0; guard < 30; guard++) {
    const { midnight, day } = istParts(t);
    const open = midnight + WORK.from * 3_600_000;
    const close = midnight + WORK.to * 3_600_000;
    if (!(WORK.days as readonly number[]).includes(day) || t >= close) { t = midnight + 86_400_000 + WORK.from * 3_600_000; continue; }
    if (t < open) t = open;
    const use = Math.min(left, close - t);
    t += use;
    left -= use;
    if (left <= 0) return new Date(t);
  }
  return new Date(t);
}

/** "today 4:30 pm", "tomorrow 11:00 am", "Monday 11:00 am". */
export function formatReplyBy(at: Date, now: Date): string {
  const days = Math.round((istParts(at.getTime()).midnight - istParts(now.getTime()).midnight) / 86_400_000);
  const day = days <= 0 ? 'today' : days === 1 ? 'tomorrow'
    : new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long' }).format(at);
  return `${day} ${formatTime(at)}`;
}

/** When a person will have answered: two working hours from now. */
export const replyBy = (now: Date) => formatReplyBy(addWorkingMinutes(now, 120), now);
