/**
 * "Paid, but the plan was not updated" (admin-accuracy.md, review round 5c): ONE rule for
 * the Overview urgent to-do "Payment not reflected", Billing `?focus=payment_not_reflected`
 * and the firm status `payment_not_applied` ("Paid · plan not updated") on the Firms list,
 * the firm page and the status chips. Such a firm is not "Plan ended" and not in
 * "Ran out, not renewed" (lib/plans-ended): it paid. It is not paying either (PAID_NOW, so
 * MRR is honest) until the owner fixes the plan.
 *
 * The rule, on `firms f`: the firm's latest real payment (a real plan payment event,
 * realPlanPayment, or a real GST invoice, realInvoice) in the last 35 India days, and
 *   - the firm is real (not internal / test) and not counted as paying now (PAID_NOW);
 *   - not suspended and not a free account running now (FREE_NOW): owner decisions;
 *   - the plan did not simply run its course after the payment (renews_at after the
 *     payment and already passed);
 *   - no cancelled / expired event after the payment.
 * Expected 0: it catches a payment hook that did not set the plan / mrr_inr / renews_at.
 */
import type { PendingQuery, Row } from 'postgres';
import type { db } from '../db/client';
import { FREE_NOW, PAID_NOW } from './paid-now';
import { internalFirm, internalLists, realInvoice, realPlanPayment, type InternalLists } from './internal-accounts';
import { istLastDays } from './signups';

type Sql = NonNullable<ReturnType<typeof db>>;

/** How far back a payment counts (India calendar days, today included). */
export const PAYMENT_NOT_APPLIED_DAYS = 35;

/** Subquery on `firms f` (use as a lateral): the firm's latest real payment in the window,
 *  one row (`at`, `paise`) or none. */
function latestRealPayment(sql: Sql, since: Date, l: InternalLists): PendingQuery<Row[]> {
  return sql`(select p.at, p.paise from (
      select e.created_at as at, coalesce(e.amount_paise, e.amount_inr * 100)::bigint as paise
      from billing_events e
      where e.firm_id = f.id and e.created_at >= ${since} and ${realPlanPayment(sql, 'e', 'f', l)}
      union all
      select i.issued_at, i.total_paise::bigint from subscription_invoices i
      where i.firm_id = f.id and i.issued_at >= ${since} and ${realInvoice(sql, 'i')}
    ) p order by p.at desc limit 1)`;
}

/** The rule's conditions on `firms f`, given the latest payment as `pna` (pna.at). */
function notApplied(sql: Sql, l: InternalLists): PendingQuery<Row[]> {
  return sql`(not ${internalFirm(sql, 'f', l)} and not (${sql.unsafe(PAID_NOW)}) and not coalesce((${sql.unsafe(FREE_NOW)}), false)
    and f.status <> 'suspended'
    and not (f.renews_at is not null and f.renews_at > pna.at and f.renews_at <= now())
    and not exists (select 1 from billing_events x where x.firm_id = f.id and x.kind in ('cancelled', 'expired') and x.created_at > pna.at))`;
}

/** SQL boolean on `firms f`: the firm paid but its plan was not updated. The column
 *  `payment_not_applied` of lib/firm-status firmStatusColumns. */
export function paymentNotApplied(sql: Sql, now = new Date(), l = internalLists()): PendingQuery<Row[]> {
  const since = istLastDays(PAYMENT_NOT_APPLIED_DAYS, now).start;
  return sql`coalesce(exists (select 1 from ${latestRealPayment(sql, since, l)} pna where ${notApplied(sql, l)}), false)`;
}

/** FROM addition on `firms f` for the list (Overview bucket, Billing focus): only the firms
 *  that match, with the latest payment as `pna` (pna.at, pna.paise). */
export function paymentNotAppliedJoin(sql: Sql, now = new Date(), l = internalLists()): PendingQuery<Row[]> {
  const since = istLastDays(PAYMENT_NOT_APPLIED_DAYS, now).start;
  return sql`join lateral ${latestRealPayment(sql, since, l)} pna on ${notApplied(sql, l)}`;
}
