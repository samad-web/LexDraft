/**
 * Billing "Ended" (admin-accuracy.md, review round 5): paid plans that ran out and were not
 * renewed (lib/firm-status planRanOutDay, from firms.renews_at), real firms only. One rule for
 * the Billing tile "Ended, not renewed" (the last 30 India days) and step 6 of "How accounts
 * moved in this period" (the page's period). The ledger's "Cancelled / expired events" chip is a
 * different thing (billing events) and says so.
 *
 * A firm that paid but whose plan was not updated (lib/payment-not-applied, status
 * "Paid · plan not updated", review round 5c) did not run out: it is left out here, because its
 * status is not Plan ended (firmStatusColumns reads payment_not_applied).
 */
import type { db } from '../db/client';
import { firmOwnerJoin, firmStatusColumns, planRanOutDay, type FirmStatusInput } from './firm-status';
import { internalFirm, internalLists } from './internal-accounts';

type Sql = NonNullable<ReturnType<typeof db>>;

/** Pure: the firms whose paid plan ran out on a day in [from, to] (India "YYYY-MM-DD", either open). */
export function plansEndedIn(rows: FirmStatusInput[], from: string | null, to: string | null, now = new Date()): number {
  let n = 0;
  for (const r of rows) {
    const day = planRanOutDay(r, now);
    if (day && (!from || day >= from) && (!to || day <= to)) n += 1;
  }
  return n;
}

/** Firms whose paid plan ran out (renewal day passed) on a day in [from, to], internal / test left out.
 *  `plan`: only firms on that plan (firms.selected_plan), like the ledger's plan filter. */
export async function countPlansEnded(sql: Sql, from: string | null, to: string | null, plan: string | null = null, now = new Date()): Promise<number> {
  const rows = await sql<FirmStatusInput[]>`
    select f.status, f.plan_status, f.free_plan, f.renews_at, f.mrr_inr, f.created_at, ${firmStatusColumns(sql)},
           ${internalFirm(sql, 'f', internalLists())} as internal
    from firms f ${firmOwnerJoin(sql)}
    where coalesce(f.mrr_inr, 0) > 0 and f.renews_at <= now()
      and (${from}::date is null or f.renews_at >= ${from}::date) and (${to}::date is null or f.renews_at <= ${to}::date)
      and (${plan}::text is null or f.selected_plan = ${plan})`;
  return plansEndedIn(rows, from, to, now);
}
