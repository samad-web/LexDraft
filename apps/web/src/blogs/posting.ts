import type { GuideIndex, GuideIndexEntry } from '@lexdraft/types';
import { addDays, dayKey, isSunday } from './format';

// How many blogs went out each day, morning and evening, from /guide-index.json.

/** The morning / evening field exists on guides from this day on (packages/types blog-manager.ts). */
export const SLOT_START = '2027-01-01';

export interface PostingDay {
  day: string;
  sunday: boolean;
  today: boolean;
  /** False for days before the morning / evening field: only the total is known. */
  slots: boolean;
  morning: number;
  evening: number;
  /** Posted on a day with the field, but without it. */
  unknown: number;
  total: number;
  guides: GuideIndexEntry[];
}

export function postingDays(index: GuideIndex, today: string): PostingDay[] {
  const byDay = new Map<string, GuideIndexEntry[]>();
  let start = SLOT_START;
  let first = today;
  for (const g of index.guides) {
    const day = dayKey(g.published);
    if (!day || day > today) continue;
    byDay.set(day, [...(byDay.get(day) ?? []), g]);
    if (g.slot && day < start) start = day;
    if (day < first) first = day;
  }
  const out: PostingDay[] = [];
  for (let day = today; day >= first; day = addDays(day, -1)) {
    const guides = byDay.get(day) ?? [];
    const slots = day >= start;
    const morning = guides.filter((g) => g.slot === 'morning').length;
    const evening = guides.filter((g) => g.slot === 'evening').length;
    out.push({ day, sunday: isSunday(day), today: day === today, slots, morning, evening, unknown: slots ? guides.length - morning - evening : 0, total: guides.length, guides });
  }
  return out;
}

/** "3 of 3", "2 of 3 (1 short)", today "2 of 3 so far"; a Sunday has no target. */
export function slotText(n: number, target: number, d: Pick<PostingDay, 'sunday' | 'today'>): string {
  if (d.sunday || !(target > 0)) return String(n);
  if (n >= target) return `${n} of ${target}`;
  return d.today ? `${n} of ${target} so far` : `${n} of ${target} (${target - n} short)`;
}
