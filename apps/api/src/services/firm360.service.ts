/**
 * Firm 360 + business overview for /admin (build-docs/features/admin-firm-360.md).
 * Read-mostly: plan mix / MRR / ARR, plans ending soon, sign-ups stuck before
 * payment, one firm's payments + invoices + credit ledger, and the one write:
 * extend a plan by whole months at no charge (audited).
 */
import type { AdminActivationFunnel, AdminBusinessOverview, AdminFirmLedgerPage, AdminFirmPayments } from '@lexdraft/types';
import { db } from '../db/client';
import { BadRequestError, HttpError, NotFoundError } from '../lib/errors';
import { PLAN_NAMES } from '../lib/plans';
import { auditService } from './audit.service';
import { addPeriod } from './billing.service';
import { invalidatePlanStatusCache } from './plan-status.service';
import { subscriptionInvoiceService } from './subscription-invoice.service';
import { eventInfo, eventNote, planLabel as ledgerPlanLabel, rowAmounts, testPaymentLabel } from './admin-billing.service';

import { FREE_NOW, PAID_NOW } from '../lib/paid-now';
import { dateOnly } from '../lib/date-only';
import { firmHasUsers } from '../lib/firm-status';
import { internalFirm, internalLists, paidNowReal, realPlanPayment } from '../lib/internal-accounts';
import { signupFirm } from '../lib/signups';

/** A plan that is paid for and still running (what MRR counts). */
export { PAID_NOW };

export function planName(selected: string | null, custom: string | null, free: boolean | null): string {
  if (free) return 'Free launch';
  if (selected === 'enterprise') return custom ? `${custom} (custom)` : 'Enterprise';
  if (!selected) return '—';
  const v4 = ['sanad', 'vakalat', 'brief', 'associates', 'partners', 'solo', 'practice', 'firm'].includes(selected);
  return `${PLAN_NAMES[selected] ?? selected}${v4 ? ' (v4)' : ''}`;
}

export const firm360Service = {
  async overview(): Promise<AdminBusinessOverview> {
    const sql = db();
    if (!sql) return { mrrInr: 0, arrInr: 0, planMix: [], endingSoon: [], stuckSignups: [], complimentaryFirms: 0, internalFirms: 0, noUserFirms: 0 };
    const lists = internalLists();
    // Internal / test firms (lib/internal-accounts) are left out of every row;
    // their number comes back apart so the page can say so.
    // Firms with no users at all are left out too (counted apart, noUserFirms).
    const [mix, ending, stuck, internal, noUsers, suspended] = await Promise.all([
      // Free (complimentary) accounts running now (FREE_NOW) get their own row,
      // never mixed into a paid plan's count. Custom (Enterprise) plans count by
      // their stored monthly price (mrr_inr) like any paid plan.
      sql<{ selected_plan: string | null; free_plan: boolean | null; comp: boolean; firms: number; mrr: number; paid: number }[]>`
        select case when ${sql.unsafe(FREE_NOW)} then null else f.selected_plan end as selected_plan,
               coalesce(f.free_plan, false) as free_plan, (${sql.unsafe(FREE_NOW)}) as comp,
               (count(*) filter (where ${firmHasUsers(sql)}))::int as firms,
               coalesce(sum(f.mrr_inr) filter (where ${sql.unsafe(PAID_NOW)}), 0)::int as mrr,
               (count(*) filter (where ${sql.unsafe(PAID_NOW)}))::int as paid
        from firms f where f.status = 'active' and not ${internalFirm(sql, 'f', lists)}
        group by 1, coalesce(f.free_plan, false), 3
        order by mrr desc, firms desc`,
      sql<{ id: string; name: string; selected_plan: string | null; custom_plan_name: string | null; renews_at: Date }[]>`
        select f.id, f.name, f.selected_plan, f.custom_plan_name, f.renews_at from firms f
        where ${paidNowReal(sql, lists)} and f.renews_at <= now() + interval '7 days'
        order by f.renews_at limit 100`,
      sql<{ id: string; name: string; selected_plan: string | null; created_at: Date; owner_email: string | null }[]>`
        select f.id, f.name, f.selected_plan, f.created_at,
               (select u.email from users u where u.firm_id = f.id order by u.created_at limit 1) as owner_email
        from firms f
        where f.status = 'active' and f.plan_status = 'trial' and not coalesce(f.free_plan, false) and not f.complimentary
          and f.selected_plan in ('advocate', 'chambers', 'law_firm')
          and f.created_at < now() - interval '30 minutes'
          and not exists (select 1 from billing_events e where e.firm_id = f.id and e.kind in ('subscription_active', 'renewed', 'plan_changed'))
          and not ${internalFirm(sql, 'f', lists)}
        order by f.created_at desc limit 100`,
      sql<{ n: number }[]>`select count(*)::int as n from firms f where f.status = 'active' and ${internalFirm(sql, 'f', lists)}`,
      sql<{ n: number }[]>`select count(*)::int as n from firms f where f.status = 'active' and not ${internalFirm(sql, 'f', lists)} and not ${firmHasUsers(sql)}`,
      sql<{ n: number }[]>`select count(*)::int as n from firms f where f.status <> 'active' and not ${internalFirm(sql, 'f', lists)} and ${firmHasUsers(sql)}`,
    ]);
    // Firms with no users are left out of the firm counts only; money still counts.
    const mixRows = mix.filter((r) => r.firms > 0 || r.paid > 0 || r.mrr > 0);
    const mrrInr = mix.reduce((n, r) => n + r.mrr, 0);
    return {
      mrrInr,
      arrInr: mrrInr * 12,
      internalFirms: internal[0]?.n ?? 0,
      noUserFirms: noUsers[0]?.n ?? 0,
      suspendedFirms: suspended[0]?.n ?? 0,
      planMix: mixRows.map((r) => r.comp
        ? { plan: 'complimentary', label: 'Free account (given by DifAi)', firms: r.firms, paidFirms: 0, mrrInr: 0 }
        : { plan: r.free_plan ? 'free_launch' : r.selected_plan ?? 'none', label: !r.free_plan && !r.selected_plan ? 'No plan picked yet' : planName(r.selected_plan, null, r.free_plan), firms: r.firms, paidFirms: r.paid, mrrInr: r.mrr }),
      complimentaryFirms: mixRows.filter((r) => r.comp).reduce((n, r) => n + r.firms, 0),
      endingSoon: ending.map((r) => ({ firmId: r.id, name: r.name, plan: planName(r.selected_plan, r.custom_plan_name, false), renewsAt: dateOnly(r.renews_at)! })),
      stuckSignups: stuck.map((r) => ({ firmId: r.id, name: r.name, plan: planName(r.selected_plan, null, false), createdAt: r.created_at.toISOString(), ownerEmail: r.owner_email })),
    };
  },

  /** Activation funnel (activation-funnel.md): firms by sign-up week (IST,
   *  Monday start), newest first, always `weeks` rows. Internal / test firms
   *  (lib/internal-accounts), free-launch and free (complimentary) firms are
   *  left out. "Paid" = a real payment (realPlanPayment: more than ₹1, not a
   *  simulated provider 'test' payment). "First draft" / "active in week 2" count AI drafting
   *  (ai_token_usage, feature 'drafting') as well as saved drafts. Week 2 =
   *  days 7–14 after the first payment, counted only once those days are over
   *  (`week2Due`). */
  async activation(weeks = 8): Promise<AdminActivationFunnel> {
    const sql = db();
    if (!sql) return { weeks: [] };
    const lists = internalLists();
    const rows = await sql<{ week: string; signed_up: number; paid: number; first_draft: number; week2_due: number; active_week2: number; paid_again: number }[]>`
      with wk as (
        select generate_series(date_trunc('week', now() at time zone 'Asia/Kolkata') - make_interval(weeks => ${weeks - 1}),
                               date_trunc('week', now() at time zone 'Asia/Kolkata'), interval '1 week') as start
      ), f as (
        select f.id, date_trunc('week', f.created_at at time zone 'Asia/Kolkata') as week,
               min(e.created_at) as paid_at, count(e.id)::int as payments
        from firms f
        -- "Paid" = the one real-payment rule (lib/internal-accounts realPlanPayment): more than ₹1, not provider 'test', not internal.
        left join billing_events e on e.firm_id = f.id and ${realPlanPayment(sql, 'e', 'f', lists)}
        where f.created_at at time zone 'Asia/Kolkata' >= (select min(start) from wk)
          -- The one sign-up rule (lib/signups): a free account given later stays a sign-up;
          -- accounts DifAi made itself, the free launch plan and internal firms are left out.
          and ${signupFirm(sql, lists)}
        group by f.id
      ), active as (
        select f.id from f where f.paid_at + interval '14 days' <= now() and exists (
          select 1 from (
            select created_at from drafts where firm_id = f.id
            union all select created_at from ai_token_usage where firm_id = f.id and feature = 'drafting'
            union all select created_at from cases where firm_id = f.id
            union all select created_at from tasks where firm_id = f.id
            union all select created_at from diary_entries where firm_id = f.id
          ) a where a.created_at >= f.paid_at + interval '7 days' and a.created_at < f.paid_at + interval '14 days')
      )
      select to_char(wk.start, 'YYYY-MM-DD') as week,
        count(f.id)::int as signed_up,
        (count(f.id) filter (where f.paid_at is not null))::int as paid,
        (count(f.id) filter (where exists (select 1 from drafts d where d.firm_id = f.id)
                              or exists (select 1 from ai_token_usage t where t.firm_id = f.id and t.feature = 'drafting')))::int as first_draft,
        (count(f.id) filter (where f.paid_at + interval '14 days' <= now()))::int as week2_due,
        (count(f.id) filter (where f.id in (select id from active)))::int as active_week2,
        (count(f.id) filter (where f.payments >= 2))::int as paid_again
      from wk left join f on f.week = wk.start
      group by wk.start order by wk.start desc`;
    return {
      weeks: rows.map((r) => ({ weekStart: r.week, signedUp: r.signed_up, paid: r.paid, firstDraft: r.first_draft,
        week2Due: r.week2_due, activeWeek2: r.active_week2, paidAgain: r.paid_again })),
    };
  },

  async payments(firmId: string): Promise<AdminFirmPayments> {
    const sql = db();
    if (!sql) return { events: [], invoices: [] };
    const [events, invoices] = await Promise.all([
      sql<{ id: string; kind: string; plan: string | null; cycle: string | null; amount_paise: string | null; amount_inr: number | null; provider: string; provider_ref: string | null; note: string | null; created_at: Date }[]>`
        select id, kind, plan, cycle, amount_paise, amount_inr, provider, provider_ref, note, created_at
        from billing_events where firm_id = ${firmId}::uuid order by created_at desc limit 100`,
      subscriptionInvoiceService.listForFirm(firmId),
    ]);
    // Same words and the same one amount (incl. GST) as the billing ledger and
    // the firm's billing timeline (admin-billing.service).
    const PAYMENT_KINDS = ['subscription_active', 'renewed', 'plan_changed', 'pack_bought', 'payment_failed', 'on_hold', 'payment_mismatch'];
    return {
      events: events.map((e) => {
        const test = testPaymentLabel(e);
        const isPayment = PAYMENT_KINDS.includes(e.kind);
        const cycle = e.cycle && e.cycle !== 'one-time' ? (e.cycle === 'annual' ? 'yearly' : e.cycle) : null;
        return {
          id: e.id, kind: e.kind, plan: e.plan, cycle: e.cycle, provider: e.provider, providerRef: e.provider_ref, note: eventNote(e.note),
          amountInr: e.amount_paise != null ? Number(e.amount_paise) / 100 : e.amount_inr, createdAt: e.created_at.toISOString(),
          label: test ?? eventInfo(e.kind).label,
          planLabel: [ledgerPlanLabel(e.plan), cycle].filter(Boolean).join(' · ') || null,
          amountInclGstInr: rowAmounts(e).inclGstInr,
          isPayment,
          paidVia: !isPayment ? null : test ? 'Simulated (test)' : e.provider === 'razorpay' ? 'Razorpay' : e.provider === 'manual' || e.provider === 'admin' ? 'Recorded by hand' : e.provider,
        };
      }),
      invoices,
    };
  },

  /** Newest first, 50 a page; `before` = createdAt of the last row seen. */
  async ledger(firmId: string, before?: string): Promise<AdminFirmLedgerPage> {
    const sql = db();
    if (!sql) return { items: [], next: null };
    const cursor = before ? new Date(before) : null;
    if (cursor && Number.isNaN(cursor.getTime())) throw new BadRequestError('Bad cursor');
    const rows = await sql<{ id: string; action: string; credits: string; kind: string; user_name: string | null; created_at: Date }[]>`
      select l.id, l.action, l.credits, l.kind, u.name as user_name, l.created_at
      from credit_ledger l left join users u on u.id = l.user_id
      where l.firm_id = ${firmId}::uuid and (${cursor}::timestamptz is null or l.created_at < ${cursor})
      order by l.created_at desc limit 51`;
    const page = rows.slice(0, 50);
    return {
      items: page.map((r) => ({ id: r.id, action: r.action, credits: Number(r.credits), kind: r.kind, userName: r.user_name, createdAt: r.created_at.toISOString() })),
      next: rows.length > 50 ? page[page.length - 1]!.created_at.toISOString() : null,
    };
  },

  /** Free extension by whole months, so the credit month keeps its day and
   *  no extra plan grant is created. Not for suspended firms. */
  async extend(firmId: string, months: number, reason: string, actor: { id: string; email: string }): Promise<{ renewsAt: string }> {
    const sql = db();
    if (!sql) throw new HttpError(503, 'Database not configured');
    const out = await sql.begin(async (tx) => {
      const [f] = await tx<{ status: string; plan_status: string | null; renews_at: Date | null; free_plan: boolean | null }[]>`
        select status, plan_status, renews_at, free_plan from firms where id = ${firmId}::uuid for update`;
      if (!f) return null;
      if (f.status !== 'active') throw new BadRequestError('Reactivate the firm before extending its plan.', { code: 'firm_suspended' });
      if (f.free_plan || f.plan_status !== 'active' || !f.renews_at) {
        throw new BadRequestError('Only an active paid plan can be extended. Use a custom plan instead.', { code: 'not_extendable' });
      }
      let end = new Date(f.renews_at);
      for (let i = 0; i < months; i++) end = addPeriod(end, 'monthly');
      await tx`update firms set renews_at = ${end} where id = ${firmId}::uuid`;
      return { before: new Date(f.renews_at), end };
    });
    if (!out) throw new NotFoundError('Firm not found');
    invalidatePlanStatusCache();
    await auditService.write({ actorUserId: actor.id, actorEmail: actor.email, action: 'firm.plan.extend', targetType: 'firm', targetId: firmId,
      payload: { months, reason, from: out.before.toISOString(), to: out.end.toISOString() } });
    return { renewsAt: dateOnly(out.end)! }; // a date column: the day only
  },
};
