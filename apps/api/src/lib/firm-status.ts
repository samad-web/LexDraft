/**
 * One honest status per firm for the admin (admin polish 2026-12-29): the
 * Firms list, its filter chips and the firm page all read this, so a trial,
 * an unpaid sign-up or a free account never shows as "active".
 *
 * Built on the same rules as every admin number: PAID_NOW / FREE_NOW
 * (lib/paid-now) and the internal / test rule (lib/internal-accounts).
 * First match wins:
 *   internal → paid, plan not updated (lib/payment-not-applied) → no users → suspended → free account → past due (plan_status)
 *   → paying → payment failed (recent, not paid since) → free launch plan
 *   → trial / trial ended / signed up, not paid → cancelled / ended.
 */
import type { FirmCustomerStatus } from '@lexdraft/types';
import type { PendingQuery, Row } from 'postgres';
import type { db } from '../db/client';
import { dateOnly, istDateOnly } from './date-only';
import { isFreeNow, isPaidNow } from './paid-now';
import { paymentNotApplied } from './payment-not-applied';

type Sql = NonNullable<ReturnType<typeof db>>;

export interface FirmStatusInput {
  internal: boolean | null;
  user_count: number | null;
  status: string | null;
  plan_status: string | null;
  free_plan: boolean | null;
  complimentary: boolean | null;
  complimentary_until: Date | string | null;
  complimentary_ended_at: Date | string | null;
  complimentary_note?: string | null;
  renews_at: Date | string | null;
  mrr_inr: number | string | null;
  trial_ends_at: Date | string | null;
  /** When the owner finished onboarding (the 30-minute payment window starts there). */
  owner_onboarded_at?: Date | string | null;
  created_at: Date | string;
  /** A failed / on-hold / wrong-amount payment in 30 days, not paid since (the "Payment problems" bucket rule). */
  payment_problem?: boolean | null;
  /** Paid but the plan was not updated (lib/payment-not-applied: the "Payment not reflected" rule). */
  payment_not_applied?: boolean | null;
}

export interface FirmStatusOut {
  status: FirmCustomerStatus;
  /** For people: "Trial (ends 7 Jan 2027)", "Free account · Partner account". */
  label: string;
  /** The day the status runs to (paid until, free until, trial ends), "YYYY-MM-DD". */
  until: string | null;
}

/** Short status names, also the filter chip names. */
export const FIRM_STATUS_LABELS: Record<FirmCustomerStatus, string> = {
  paying: 'Paying',
  free: 'Free account',
  free_launch: 'Free launch plan',
  trial: 'Trial',
  trial_ended: 'Trial ended',
  past_due: 'Payment failed',
  unpaid: 'Never paid',
  plan_ended: 'Plan ended',
  payment_not_applied: 'Paid · plan not updated',
  suspended: 'Suspended',
  internal: 'Internal / test',
  no_users: 'No users',
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "YYYY-MM-DD" → "7 Jan 2027". */
export function dayText(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return `${d} ${MONTHS[m! - 1]} ${y}`;
}

/** A trial longer than this is a real trial; shorter is the payment window after sign-up (30 minutes). */
const REAL_TRIAL_MS = 24 * 3600_000;

/** "Free account · Partner account": the note is added when it is short (≤ 30 characters). */
export function freeAccountLabel(note: string | null | undefined): string {
  const n = (note ?? '').trim().replace(/\s+/g, ' ');
  return n && n.length <= 30 ? `Free account · ${n}` : 'Free account';
}

const ms = (d: Date | string | null | undefined) => (d == null ? NaN : new Date(d).getTime());

export function firmCustomerStatus(f: FirmStatusInput, now = new Date()): FirmStatusOut {
  const out = (status: FirmCustomerStatus, label = FIRM_STATUS_LABELS[status], until: string | null = null): FirmStatusOut => ({ status, label, until });
  const t = now.getTime();

  if (f.internal) return out('internal');
  // Before everything else: the SQL rule already leaves out internal, suspended, free accounts and
  // firms paying now, so this status and the "Payment not reflected" to-do list the same firms.
  if (f.payment_not_applied) return out('payment_not_applied');
  if (Number(f.user_count ?? 0) === 0) return out('no_users');
  if (f.status === 'suspended') return out('suspended');
  if (isFreeNow(f, now)) {
    const until = istDateOnly(f.complimentary_until);
    return out('free', freeAccountLabel(f.complimentary_note), until);
  }
  if (f.plan_status === 'past_due') return out('past_due');
  if (isPaidNow(f, now)) return out('paying', 'Paying', dateOnly(f.renews_at));
  if (f.payment_problem) return out('past_due');

  const trialEnd = ms(f.trial_ends_at);
  if (f.free_plan) {
    const until = istDateOnly(f.trial_ends_at);
    if (Number.isNaN(trialEnd) || trialEnd > t) return out('free_launch', until ? `Free launch plan (until ${dayText(until)})` : 'Free launch plan', until);
    return out('plan_ended', 'Free launch plan ended', until);
  }

  if (f.plan_status === 'trial') {
    if (Number.isNaN(trialEnd)) return out('unpaid');
    const start = ms(f.owner_onboarded_at ?? null);
    const length = trialEnd - (Number.isNaN(start) ? ms(f.created_at) : start);
    const real = length > REAL_TRIAL_MS;
    const until = istDateOnly(f.trial_ends_at);
    if (real && trialEnd > t) return out('trial', `Trial (ends ${dayText(until!)})`, until);
    if (real) return out('trial_ended', `Trial ended ${dayText(until!)}`, until);
    return out('unpaid');
  }

  if (f.plan_status === 'cancelled') return out('plan_ended', 'Cancelled', dateOnly(f.renews_at));
  if (f.complimentary || f.complimentary_ended_at) {
    const ended = istDateOnly(f.complimentary_ended_at ?? f.complimentary_until);
    return out('plan_ended', ended ? `Free account ended ${dayText(ended)}` : 'Free account ended', ended);
  }
  const renews = ms(f.renews_at);
  if (!Number.isNaN(renews) && renews <= t && Number(f.mrr_inr ?? 0) > 0) {
    const day = dateOnly(f.renews_at)!;
    return out('plan_ended', `Plan ended ${dayText(day)}`, day);
  }
  return out('unpaid');
}

/**
 * "Plan ran out and was not renewed" (admin-accuracy.md, review round 5): the ONE Billing "Ended"
 * rule (the tile, step 6). The firm's status is Plan ended because its PAID plan's renewal day
 * (firms.renews_at) passed: not cancelled, not a free account or the free launch plan ending.
 * Returns that renewal day ("YYYY-MM-DD"), else null.
 */
export function planRanOutDay(f: FirmStatusInput, now = new Date()): string | null {
  const st = firmCustomerStatus(f, now);
  if (st.status !== 'plan_ended' || f.free_plan || f.plan_status === 'cancelled' || f.complimentary || f.complimentary_ended_at) return null;
  return dateOnly(f.renews_at);
}

/**
 * Columns firmCustomerStatus needs beyond the firm row, on `firms f`:
 * user_count (members not deleted), the owner (first Firm Admin, else the
 * first member), payment_problem and payment_not_applied. Add `firmOwnerJoin` to the FROM.
 */
export function firmStatusColumns(sql: Sql): PendingQuery<Row[]> {
  return sql`f.trial_ends_at, f.complimentary, f.complimentary_until, f.complimentary_ended_at, f.complimentary_note,
    (select count(*) from users su where su.firm_id = f.id and su.deleted_at is null)::int as user_count,
    own.id as owner_id, own.name as owner_name, own.email as owner_email, own.phone as owner_phone,
    own.onboarded_at as owner_onboarded_at,
    exists (select 1 from billing_events pe
            where pe.firm_id = f.id and pe.kind in ('payment_failed', 'on_hold', 'payment_mismatch')
              and pe.created_at > now() - interval '30 days'
              and not exists (select 1 from billing_events ps where ps.firm_id = f.id
                              and ps.kind in ('subscription_active', 'renewed', 'plan_changed') and ps.created_at > pe.created_at)) as payment_problem,
    ${paymentNotApplied(sql)} as payment_not_applied`;
}

/** FROM addition for firmStatusColumns: the firm's owner as `own`. */
export function firmOwnerJoin(sql: Sql): PendingQuery<Row[]> {
  return sql`left join lateral (
    select ou.id, ou.name, ou.email, ou.phone, ou.onboarded_at from users ou
    where ou.firm_id = f.id and ou.deleted_at is null
    order by (ou.role = 'Firm Admin') desc, ou.created_at asc limit 1) own on true`;
}

/** SQL boolean on `firms f`: the firm has at least one member. Firms with no
 *  users are left out of firm totals (the list shows them as "No users"). */
export function firmHasUsers(sql: Sql): PendingQuery<Row[]> {
  return sql`exists (select 1 from users hu where hu.firm_id = f.id and hu.deleted_at is null)`;
}
