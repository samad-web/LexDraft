/**
 * Filter parsing and IST date maths for /admin/analytics (admin-analytics.md).
 * Pure: `today` is passed in so tests can pin it.
 */
import { z } from 'zod';
import type { AnalyticsFilter } from '@lexdraft/types';
import { CHANNELS } from './traffic-channel';

const DAY_MS = 86_400_000;
/** The longest period one request may ask for. */
export const MAX_DAYS = 400;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').refine((d) => {
  const t = Date.parse(`${d}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === d;
}, 'Not a real date');

export const AnalyticsQuery = z.object({
  from: isoDate.optional(),
  to: isoDate.optional(),
  compare: z.enum(['previous', 'none']).optional(),
  channel: z.enum(CHANNELS as [string, ...string[]]).optional(),
  platform: z.enum(['web', 'android', 'ios']).optional(),
  device: z.enum(['mobile', 'tablet', 'desktop']).optional(),
}).strict();

/** Today in Asia/Kolkata as YYYY-MM-DD. */
export const istToday = (nowMs = Date.now()): string => new Date(nowMs + 330 * 60_000).toISOString().slice(0, 10);

export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

/** Days from `a` to `b`, both inclusive (1 when a = b). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS) + 1;
}

/** Midnight at the start of an IST day, as an instant. */
export const istMidnight = (day: string): Date => new Date(`${day}T00:00:00+05:30`);

export interface Period {
  filter: AdminFilter;
  days: number;
  /** Comparison period (same length, just before `from`); null when compare = none. */
  prevFrom: string | null;
  prevTo: string | null;
  /** Instants: queries read [start, end); `curStart` splits previous from current. */
  start: Date;
  curStart: Date;
  end: Date;
  /** Every IST day of the current period, oldest first. */
  dates: string[];
}

export type AdminFilter = Required<Pick<AnalyticsFilter, 'from' | 'to' | 'compare'>> & Omit<AnalyticsFilter, 'from' | 'to' | 'compare'>;

/**
 * Query string -> period. Defaults: the 30 days ending today, compared with the
 * 30 before. `to` after today is cut to today; from > to is an error; at most
 * MAX_DAYS days. Throws a ZodError on bad input (the route turns it into 400).
 */
export function parsePeriod(query: unknown, today = istToday()): Period {
  const q = AnalyticsQuery.parse(query);
  let to = q.to ?? today;
  if (to > today) to = today;
  const from = q.from ?? addDays(to, -29);
  if (from > to) throw new z.ZodError([{ code: 'custom', path: ['from'], message: 'from must be on or before to' }]);
  const days = daysBetween(from, to);
  if (days > MAX_DAYS) throw new z.ZodError([{ code: 'custom', path: ['from'], message: `At most ${MAX_DAYS} days` }]);
  const compare = q.compare ?? 'previous';
  const prevTo = compare === 'previous' ? addDays(from, -1) : null;
  const prevFrom = compare === 'previous' ? addDays(from, -days) : null;
  const filter: AdminFilter = { from, to, compare };
  if (q.channel) filter.channel = q.channel as AdminFilter['channel'];
  if (q.platform) filter.platform = q.platform;
  if (q.device) filter.device = q.device;
  const dates: string[] = [];
  for (let i = 0; i < days; i++) dates.push(addDays(from, i));
  return {
    filter, days, prevFrom, prevTo,
    start: istMidnight(prevFrom ?? from),
    curStart: istMidnight(from),
    end: istMidnight(addDays(to, 1)),
    dates,
  };
}

/** 'cur' / 'prev' / null (outside both) for an instant. */
export function periodOfInstant(p: Period, at: Date): 'cur' | 'prev' | null {
  const t = at.getTime();
  if (t >= p.curStart.getTime() && t < p.end.getTime()) return 'cur';
  if (t >= p.start.getTime() && t < p.curStart.getTime()) return 'prev';
  return null;
}
