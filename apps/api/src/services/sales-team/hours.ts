/**
 * Working hours and days off for sales staff (sales-team.md Phase 2,
 * migration 0172). Pure: no database here, so the rules are unit tested.
 *
 * Everything is India time (IST, no daylight saving). A person's hours are
 * sales_staff.work_hours, or the company's (Mon-Sat 10:00-19:00) when null.
 * Time off is whole days, both ends included.
 */
import type { SalesWorkHours } from '@lexdraft/types';
import { WORK } from '../../lib/sales/working-hours';

const IST_MS = 5.5 * 3_600_000;
const DAY_MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, '0');

export const COMPANY_HOURS: SalesWorkHours = {
  days: [...WORK.days],
  from: `${pad(WORK.from)}:00`,
  to: `${pad(WORK.to)}:00`,
};

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "10:30" -> 630. */
export const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Why these hours can't be saved, or null when they are fine. */
export function hoursProblem(h: SalesWorkHours): string | null {
  if (!Array.isArray(h.days) || !h.days.length) return 'Choose at least one working day.';
  if (h.days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) return 'Days must be 0 (Sunday) to 6 (Saturday).';
  if (new Set(h.days).size !== h.days.length) return 'Each day can be chosen only once.';
  if (!HHMM.test(h.from) || !HHMM.test(h.to)) return 'Use 24-hour times like 09:30.';
  if (toMinutes(h.from) >= toMinutes(h.to)) return 'The start time must be before the end time.';
  return null;
}

/** sales_staff.work_hours as stored (jsonb), or null for company hours (also when it is broken). */
export function parseWorkHours(raw: unknown): SalesWorkHours | null {
  let v = raw;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return null; } }
  if (!v || typeof v !== 'object') return null;
  const o = v as Partial<SalesWorkHours>;
  const h = { days: Array.isArray(o.days) ? [...o.days].map(Number) : [], from: String(o.from ?? ''), to: String(o.to ?? '') };
  return hoursProblem(h) ? null : { ...h, days: [...h.days].sort((a, b) => a - b) };
}

export const hoursOrCompany = (raw: unknown): SalesWorkHours => parseWorkHours(raw) ?? COMPANY_HOURS;

// ---- IST dates --------------------------------------------------------------

/** YYYY-MM-DD in India time. */
export function istDate(d: Date): string {
  const t = new Date(d.getTime() + IST_MS);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}
/** 0 = Sunday ... 6 = Saturday, in India time. */
export const istWeekday = (d: Date) => new Date(d.getTime() + IST_MS).getUTCDay();
/** Minutes since midnight, India time. */
export function istMinuteOfDay(d: Date): number {
  const t = new Date(d.getTime() + IST_MS);
  return t.getUTCHours() * 60 + t.getUTCMinutes();
}
/** 00:00 IST of a YYYY-MM-DD date, as an instant. */
export const istMidnightOf = (ymd: string) => new Date(Date.parse(`${ymd}T00:00:00Z`) - IST_MS);

export function isYmd(s: string): boolean {
  if (!YMD.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
export const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
/** b - a, in days. */
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);

// ---- time off ---------------------------------------------------------------

export interface DayRange { startsOn: string; endsOn: string }

export const isOffOn = (timeOff: DayRange[], ymd: string) => timeOff.some((t) => t.startsOn <= ymd && ymd <= t.endsOn);

/** Why this time off can't be saved, or null. `today` is the IST date. */
export function timeOffProblem(t: DayRange, today: string): string | null {
  if (!isYmd(t.startsOn) || !isYmd(t.endsOn)) return 'Use dates like 2027-01-02.';
  if (t.endsOn < t.startsOn) return 'The last day must be on or after the first day.';
  if (daysBetween(t.startsOn, t.endsOn) > 90) return 'Time off can be at most 90 days at once.';
  if (t.endsOn < today) return 'That time off is already over.';
  return null;
}

/** "2 Jan", "2–3 Jan", "30 Dec – 2 Jan". */
export function dayRangeLabel(t: DayRange): string {
  const [, am, ad] = t.startsOn.split('-').map(Number) as [number, number, number];
  const [, bm, bd] = t.endsOn.split('-').map(Number) as [number, number, number];
  if (t.startsOn === t.endsOn) return `${ad} ${MONTHS[am - 1]}`;
  if (am === bm) return `${ad}–${bd} ${MONTHS[am - 1]}`;
  return `${ad} ${MONTHS[am - 1]} – ${bd} ${MONTHS[bm - 1]}`;
}

// ---- inside the hours? ------------------------------------------------------

/** "Mon–Sat, 10:00–19:00", "Mon, Wed, Fri, 09:00–13:00". */
export function hoursLabel(h: SalesWorkHours): string {
  const days = [...h.days].sort((a, b) => a - b);
  const run = days.length > 2 && days.every((d, i) => i === 0 || d === days[i - 1]! + 1);
  const dayText = days.length === 7 ? 'Every day' : run ? `${DAY_NAMES[days[0]!]}–${DAY_NAMES[days[days.length - 1]!]}` : days.map((d) => DAY_NAMES[d]).join(', ');
  return `${dayText}, ${h.from}–${h.to}`;
}

/** The whole of [start, end] is inside the hours on one working day (end defaults to start). */
export function insideHours(h: SalesWorkHours, start: Date, end: Date = start): boolean {
  if (!h.days.includes(istWeekday(start))) return false;
  const from = toMinutes(h.from);
  const to = toMinutes(h.to);
  const s = istMinuteOfDay(start);
  if (s < from || s >= to) return false;
  // Ends by the end time (so on the same day too).
  return s + Math.max(0, end.getTime() - start.getTime()) / 60_000 <= to;
}

export interface PersonHours { name: string; workHours: SalesWorkHours; timeOff: DayRange[] }

/**
 * Why a meeting at this time can't go to this person, or null when it can:
 * "Priya is off that day", "That is outside Priya's working hours (10:00–19:00)".
 */
export function awayReason(p: PersonHours, start: Date, end: Date = start): string | null {
  if (isOffOn(p.timeOff, istDate(start))) return `${p.name} is off that day`;
  if (!insideHours(p.workHours, start, end)) {
    const h = p.workHours;
    const range = `${h.from}–${h.to}`;
    return h.days.includes(istWeekday(start))
      ? `That is outside ${p.name}'s working hours (${range})`
      : `That is outside ${p.name}'s working hours (${hoursLabel(h)})`;
  }
  return null;
}

/** Inside the hours now and not off today (the "available" switch is checked by the caller). */
export const isWorkingAt = (h: SalesWorkHours, timeOff: DayRange[], at: Date) => !isOffOn(timeOff, istDate(at)) && insideHours(h, at);

/**
 * How soon a person can take a new lead: 0 = working now; otherwise 1 + the
 * days until their next working day that is not off (1 = later today,
 * 2 = tomorrow...). Infinity when there is none in the next `horizon` days.
 * Round-robin gives a lead to the lowest tier, so night and Sunday leads go
 * to whoever works first next.
 */
export function readinessTier(h: SalesWorkHours, timeOff: DayRange[], now: Date, horizon = 14): number {
  if (isWorkingAt(h, timeOff, now)) return 0;
  const today = istDate(now);
  const nowMin = istMinuteOfDay(now);
  for (let i = 0; i <= horizon; i++) {
    const ymd = addDays(today, i);
    const weekday = new Date(`${ymd}T00:00:00Z`).getUTCDay();
    if (!h.days.includes(weekday) || isOffOn(timeOff, ymd)) continue;
    if (i === 0 && nowMin >= toMinutes(h.from)) continue; // today's hours are over (or now is inside them, handled above)
    return 1 + i;
  }
  return Infinity;
}

// ---- city and language ------------------------------------------------------

const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();
export const cityMatches = (leadCity: string | null | undefined, staffCity: string | null | undefined) =>
  !!norm(leadCity) && norm(leadCity) === norm(staffCity);
export const languageMatches = (leadLanguage: string | null | undefined, staffLanguages: string[] | null | undefined) =>
  !!norm(leadLanguage) && (staffLanguages ?? []).some((l) => norm(l) === norm(leadLanguage));

export interface Candidate {
  id: string;
  workHours: SalesWorkHours;
  timeOff: DayRange[];
  city: string | null;
  languages: string[];
  /** Their last new lead (manual, round-robin, demo booking); null = never. */
  lastAssignedAt: Date | null;
  createdAt: Date;
}

export const byFairness = (a: Candidate, b: Candidate) => {
  const la = a.lastAssignedAt?.getTime() ?? -Infinity;
  const lb = b.lastAssignedAt?.getTime() ?? -Infinity;
  if (la !== lb) return la - lb;
  if (a.createdAt.getTime() !== b.createdAt.getTime()) return a.createdAt.getTime() - b.createdAt.getTime();
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
};

/** City match first, then language match (when on), then the fairness order. Never drops anyone. */
export function matchOrder<T extends Candidate>(cands: T[], lead: { city: string | null; language: string | null }, match: boolean, tie: (a: T, b: T) => number = byFairness): T[] {
  return [...cands].sort((a, b) => {
    if (match) {
      const c = Number(cityMatches(lead.city, b.city)) - Number(cityMatches(lead.city, a.city));
      if (c) return c;
      const l = Number(languageMatches(lead.language, b.languages)) - Number(languageMatches(lead.language, a.languages));
      if (l) return l;
    }
    return tie(a, b);
  });
}

/**
 * Round-robin's pick: people working now; when nobody is (night, Sunday, a
 * Saturday with a Mon-Fri team, everyone off today) the people who start
 * first next, so the lead is waiting when they begin (their accept clock
 * starts then too: addOwnWorkingMinutes). Nobody works in the next 14 days:
 * null. Among those, the best city/language match, then the one
 * whose last new lead is the oldest. Null only when there is nobody, or
 * nobody works in the next 14 days; never because nobody matches or nobody
 * is working now.
 */
export function pickRoundRobin(cands: Candidate[], lead: { city: string | null; language: string | null }, now: Date, match: boolean): Candidate | null {
  if (!cands.length) return null;
  const tiers = cands.map((c) => ({ c, tier: readinessTier(c.workHours, c.timeOff, now) }));
  const best = Math.min(...tiers.map((t) => t.tier));
  // Nobody works in the next 14 days (everyone on long leave): no pick. The lead
  // stays in Unassigned (managers see it in Missed) rather than wait weeks for an accept.
  if (!Number.isFinite(best)) return null;
  const pool = tiers.filter((t) => t.tier === best).map((t) => t.c);
  return matchOrder(pool, lead, match)[0] ?? null;
}

/**
 * `minutes` of this person's own working time after `now`: the clock stops
 * outside their hours and on their days off. With company hours and no time
 * off this is the same as working-hours.ts addWorkingMinutes. Used for the
 * accept deadline, so a rep starting at 14:00 is not timed out at 10:10.
 */
export function addOwnWorkingMinutes(h: SalesWorkHours, timeOff: DayRange[], now: Date, minutes: number): Date {
  const from = toMinutes(h.from) * 60_000;
  const to = toMinutes(h.to) * 60_000;
  let t = now.getTime();
  let left = minutes * 60_000;
  // A year of days at most (time off is at most 90 days at a time).
  for (let guard = 0; guard < 400; guard++) {
    const ymd = istDate(new Date(t));
    const midnight = istMidnightOf(ymd).getTime();
    const open = midnight + from;
    const close = midnight + to;
    if (!h.days.includes(istWeekday(new Date(t))) || isOffOn(timeOff, ymd) || t >= close) {
      t = istMidnightOf(addDays(ymd, 1)).getTime();
      continue;
    }
    if (t < open) t = open;
    const use = Math.min(left, close - t);
    t += use;
    left -= use;
    if (left <= 0) return new Date(t);
  }
  return new Date(t);
}
