/** A plan that is paid for and still running (what MRR counts), as SQL on
 *  `firms f`. Free (complimentary) accounts and the free launch plan never
 *  count (complimentary-accounts.md). Kept apart so billing.service and
 *  firm360.service can both use it without importing each other. */
export const PAID_NOW = `f.status = 'active' and f.plan_status = 'active' and not coalesce(f.free_plan, false)
  and not coalesce(f.complimentary, false) and f.renews_at > now() and coalesce(f.mrr_inr, 0) > 0`;
