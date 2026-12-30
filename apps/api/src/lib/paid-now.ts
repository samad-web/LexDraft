/** A plan that is paid for and still running (what MRR counts), as SQL on
 *  `firms f`. Free (complimentary) accounts and the free launch plan never
 *  count (complimentary-accounts.md). Kept apart so billing.service and
 *  firm360.service can both use it without importing each other. */
export const PAID_NOW = `f.status = 'active' and f.plan_status = 'active' and not coalesce(f.free_plan, false)
  and not coalesce(f.complimentary, false) and f.renews_at > now() and coalesce(f.mrr_inr, 0) > 0`;

/** A free (complimentary) account given by DifAi that is running now, as SQL
 *  on `firms f`: the one "Free accounts" number (Overview tile and bucket,
 *  Billing, the plan table, the Free accounts page). A ₹0 plan that is not
 *  marked complimentary (e.g. a ₹1 test-code plan) is not a free account. */
export const FREE_NOW = `f.complimentary and f.status = 'active'
  and (f.complimentary_until is null or f.complimentary_until > now()) and f.complimentary_ended_at is null`;

/** FREE_NOW in code, for rows already read (and the unit tests). */
export function isFreeNow(f: { complimentary: boolean | null; status: string | null; complimentary_until: Date | string | null;
  complimentary_ended_at: Date | string | null }, now = new Date()): boolean {
  return !!f.complimentary && f.status === 'active' && !f.complimentary_ended_at
    && (f.complimentary_until == null || new Date(f.complimentary_until).getTime() > now.getTime());
}

/** PAID_NOW in code, for rows already read (and the unit tests). */
export function isPaidNow(f: { status: string | null; plan_status: string | null; free_plan: boolean | null; complimentary: boolean | null;
  renews_at: Date | string | null; mrr_inr: number | string | null }, now = new Date()): boolean {
  return f.status === 'active' && f.plan_status === 'active' && !f.free_plan && !f.complimentary
    && f.renews_at != null && new Date(f.renews_at).getTime() > now.getTime() && Number(f.mrr_inr ?? 0) > 0;
}
