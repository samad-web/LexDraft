/**
 * "Demos needing action" (admin-accuracy.md, review round 5): one rule for the
 * Overview to-do bucket and the badges on the Demo requests page.
 *
 *   not_scheduled = a demo request with no booked time, still "new", sent in
 *                   more than 24 hours ago (nobody has picked it up);
 *   time_passed   = a booked demo whose time passed more than 1 hour ago and
 *                   is still "new" or "contacted": no outcome recorded
 *                   (done, won, lost or missed).
 *
 * Internal / test bookings (lib/internal-accounts internalDemo) are left out.
 */
import type { PendingQuery, Row } from 'postgres';
import type { db } from '../db/client';

type Sql = NonNullable<ReturnType<typeof db>>;
type Frag = PendingQuery<Row[]>;

export type DemoActionReason = 'time_passed' | 'not_scheduled';

export const DEMO_ACTION_LABELS: Record<DemoActionReason, string> = {
  time_passed: 'Time passed: mark the outcome',
  not_scheduled: 'Not scheduled yet',
};

/** Hours after the booked time before a demo with no outcome needs action. */
export const DEMO_OUTCOME_GRACE_HOURS = 1;
/** Hours after a request with no booked time before it needs action. */
export const DEMO_UNSCHEDULED_HOURS = 24;

/** SQL text ('time_passed' | 'not_scheduled' | null) on demo_requests (alias, e.g. 'd'). The caller leaves internal rows out. */
export function demoActionReasonSql(sql: Sql, alias = 'd'): Frag {
  const a = sql(alias);
  return sql`(case
    when ${a}.scheduled_at is not null and ${a}.scheduled_at < now() - make_interval(hours => ${DEMO_OUTCOME_GRACE_HOURS})
         and ${a}.status in ('new', 'contacted') then 'time_passed'
    when ${a}.scheduled_at is null and ${a}.status = 'new'
         and ${a}.submitted_at < now() - make_interval(hours => ${DEMO_UNSCHEDULED_HOURS}) then 'not_scheduled'
    end)`;
}

/** The same rule in code (rows already read, unit tests). Internal rows never need action here. */
export function demoActionReason(d: {
  scheduledAt: string | Date | null; submittedAt: string | Date; status: string; internal?: boolean | null;
}, now = new Date()): DemoActionReason | null {
  if (d.internal) return null;
  const t = now.getTime();
  if (d.scheduledAt != null) {
    return new Date(d.scheduledAt).getTime() < t - DEMO_OUTCOME_GRACE_HOURS * 3600_000 && (d.status === 'new' || d.status === 'contacted')
      ? 'time_passed' : null;
  }
  return d.status === 'new' && new Date(d.submittedAt).getTime() < t - DEMO_UNSCHEDULED_HOURS * 3600_000 ? 'not_scheduled' : null;
}
