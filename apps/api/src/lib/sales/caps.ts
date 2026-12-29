/**
 * Marketing caps per lead (whatsapp-nurture-v2.md): automated MARKETING
 * messages only, counted from the lead's earlier marketing sends. Pure.
 *
 *   at most 1 per IST calendar day
 *   at most 3 in any rolling 7 days
 *   at least 40 hours between two
 */
import { istDate } from './send-window';

export const CAPS = { perDay: 1, per7Days: 3, minGapHours: 40 } as const;
/** A flow step held by the caps for longer than this is skipped. */
export const MAX_CAP_DEFERRAL_MS = 3 * 86_400_000;

const IST_MS = 5.5 * 3_600_000;
const DAY_MS = 86_400_000;

const nextIstMidnight = (d: Date) => {
  const ist = new Date(d.getTime() + IST_MS);
  return Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + 1) - IST_MS;
};

/**
 * When the next marketing message may go, given the earlier ones (any order).
 * Null = it may go now. Later sends never make an earlier "allowed" untrue, so
 * the answer holds until another marketing message is sent.
 */
export function capFreeAt(sentAt: readonly Date[], now: Date): Date | null {
  const sent = sentAt.map((d) => d.getTime()).filter((t) => t <= now.getTime()).sort((a, b) => b - a);
  if (!sent.length) return null;
  let t = now.getTime();
  for (let i = 0; i < 6; i++) {
    let next = t;
    // 1 per IST day.
    const today = istDate(new Date(t));
    if (sent.filter((s) => istDate(new Date(s)) === today).length >= CAPS.perDay) next = Math.max(next, nextIstMidnight(new Date(t)));
    // 3 per rolling 7 days: wait until the oldest of the last three is a week old.
    const inWeek = sent.filter((s) => s > t - 7 * DAY_MS);
    if (inWeek.length >= CAPS.per7Days) next = Math.max(next, inWeek[CAPS.per7Days - 1]! + 7 * DAY_MS);
    // 40 h gap.
    next = Math.max(next, sent[0]! + CAPS.minGapHours * 3_600_000);
    if (next === t) break;
    t = next;
  }
  return t === now.getTime() ? null : new Date(t);
}
