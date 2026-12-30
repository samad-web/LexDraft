/**
 * Superadmin billing ledger (build-docs/features/razorpay-billing.md, "Admin
 * billing page"): every billing event newest first with server-side filters
 * and paging, money totals for the filtered range from the GST invoices
 * issued, and one firm's billing life in the order it happened.
 *
 * Read-only. The life of an account, in order:
 *   Signed up → Plan chosen (checkout opened) → Payment (paid / failed /
 *   wrong amount) → GST invoice → Active → Renewal due → Renewed / Ended
 *   (expired, cancelled) → (refunds: Razorpay dashboard, not recorded yet).
 */
import type {
  AdminBillingActivityPage, AdminBillingActivityRow, AdminBillingInvoicePage, AdminFirmBillingTimeline,
  BillingActivityQuery, BillingActivityStatus, BillingStep, BillingTotals,
} from '@lexdraft/types';
import { db } from '../db/client';
import { BadRequestError, NotFoundError } from '../lib/errors';
import { internalFirm, internalLists, realMoney } from '../lib/internal-accounts';
import { PAID_NOW } from '../lib/paid-now';
import { founderJoin, signupFirm } from '../lib/signups';
import { dateOnly, istDateOnly } from '../lib/date-only';
import { countPlansEnded } from '../lib/plans-ended';
import { paymentNotApplied } from '../lib/payment-not-applied';
import { GST_PCT } from '../lib/plans';
import { planName } from './firm360.service';

// ---- event classification --------------------------------------------------

type RowStatus = AdminBillingActivityRow['status'];

/** Every billing event kind: its step in the account's life, status and plain-words label. */
export const EVENT_INFO: Record<string, { step: BillingStep; status: Exclude<RowStatus, 'test'>; label: string }> = {
  signup: { step: 'signed_up', status: 'signup', label: 'Signed up' },
  checkout_started: { step: 'plan_chosen', status: 'checkout', label: 'Opened the payment page' },
  subscription_active: { step: 'payment', status: 'paid', label: 'Paid · plan started' },
  payment_failed: { step: 'payment', status: 'failed', label: 'Payment failed' },
  payment_mismatch: { step: 'payment', status: 'review', label: 'Paid the wrong amount · needs review' },
  pack_bought: { step: 'payment', status: 'paid', label: 'Bought credits' },
  renewed: { step: 'renewal', status: 'paid', label: 'Paid · renewed' },
  plan_changed: { step: 'renewal', status: 'paid', label: 'Paid · changed plan' },
  on_hold: { step: 'renewal', status: 'failed', label: 'Payment failed · renewal on hold' },
  expired: { step: 'ended', status: 'ended', label: 'Plan expired' },
  cancelled: { step: 'ended', status: 'ended', label: 'Cancelled' },
  complimentary: { step: 'free', status: 'free', label: 'Free account given' },
  complimentary_ended: { step: 'ended', status: 'ended', label: 'Free account ended' },
};

export function eventInfo(kind: string): { step: BillingStep; status: Exclude<RowStatus, 'test'>; label: string } {
  return EVENT_INFO[kind] ?? { step: 'payment', status: 'info', label: kind.replace(/_/g, ' ') };
}

/** Kinds behind each status filter. */
export const STATUS_KINDS: Record<Exclude<BillingActivityStatus, 'all'>, string[]> = {
  paid: ['subscription_active', 'renewed', 'plan_changed', 'pack_bought'],
  failed: ['payment_failed', 'on_hold'],
  review: ['payment_mismatch'],
  checkout: ['checkout_started'],
  signup: ['signup'],
  ended: ['expired', 'cancelled', 'complimentary_ended'],
  free: ['complimentary'],
};

const PAID_KINDS = STATUS_KINDS.paid;

/** The Paid chip's kinds by kind of payment: a first plan payment, a renewal or plan change, a credit pack. */
export const PAID_SPLIT: Record<string, 'new' | 'renewals' | 'packs'> = {
  subscription_active: 'new', renewed: 'renewals', plan_changed: 'renewals', pack_bought: 'packs',
};

const fmtDay = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

export function planLabel(plan: string | null): string | null {
  if (!plan) return null;
  if (plan === 'credits') return 'AI credits';
  if (plan.startsWith('pack_')) return `Brief Pack (${plan.slice(5)} credits)`;
  const n = planName(plan, null, false);
  return n === '—' ? plan : n;
}

export interface FirmNow {
  selected_plan: string | null; custom_plan_name: string | null; plan_status: string | null; free_plan: boolean | null;
  complimentary: boolean | null; complimentary_until: Date | null; renews_at: Date | null; mrr_inr: number | null; status?: string | null;
  /** lib/payment-not-applied: paid, but the plan was not updated (review round 5d). */
  payment_not_applied?: boolean | null;
}

/** The firm's billing state right now, in plain words. */
export function nowOn(f: FirmNow, now = new Date()): string {
  if (f.complimentary) return f.complimentary_until ? `Free account until ${fmtDay(new Date(f.complimentary_until))}` : 'Free account (no end date)';
  if (f.free_plan) return 'Free launch plan';
  const name = planName(f.selected_plan, f.custom_plan_name, false);
  // Paid, but the plan was not updated: the same words as the firm status, never "ended" (round 5d).
  if (f.payment_not_applied) return `${name} · Paid · plan not updated`;
  const renews = f.renews_at ? new Date(f.renews_at) : null;
  if (f.plan_status === 'active') {
    if (renews && renews > now) return `${name} · paid until ${fmtDay(renews)}`;
    if (renews) return `${name} · ended ${fmtDay(renews)}`;
    return `${name} · active`;
  }
  if (f.plan_status === 'past_due') return `${name} · payment failed`;
  if (f.plan_status === 'cancelled') return `${name} · cancelled`;
  return f.selected_plan && f.selected_plan !== 'free' ? `Picked ${name} · not paid yet` : 'Not paid yet';
}

// ---- query helpers -----------------------------------------------------------

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseCursor(before?: string): { at: Date; id: string } | null {
  if (!before) return null;
  const i = before.lastIndexOf('_');
  const at = new Date(before.slice(0, i));
  const id = before.slice(i + 1);
  if (i < 0 || Number.isNaN(at.getTime()) || !/^[0-9a-f-]{36}$/i.test(id)) throw new BadRequestError('Bad cursor');
  return { at, id };
}

function checkRange(q: { from?: string; to?: string }): void {
  for (const d of [q.from, q.to]) if (d && !DAY_RE.test(d)) throw new BadRequestError('Dates are YYYY-MM-DD');
  if (q.from && q.to && q.from > q.to) throw new BadRequestError('The start date is after the end date');
}

function likeTerm(q?: string): string | null {
  const t = q?.trim();
  return t ? `%${t.replace(/[%_\\]/g, (c) => `\\${c}`)}%` : null;
}

function digitsOf(q?: string): string | null {
  const d = (q ?? '').replace(/\D/g, '');
  return d.length >= 4 ? d : null;
}

const rupees = (paise: string | number | null | undefined) => (paise == null ? 0 : Math.round(Number(paise)) / 100);

interface EventRow extends FirmNow {
  id: string; kind: string; plan: string | null; cycle: string | null; amount_inr: number | null;
  amount_paise: string | number | null; expected_paise: string | number | null; provider: string; provider_ref: string | null;
  note: string | null; created_at: Date; firm_id: string; firm_name: string | null; user_name: string | null;
  email: string | null; phone: string | null; invoice_id: string | null; invoice_no: string | null;
  internal?: boolean;
  /** The linked GST invoice's exact amounts (activity list only). */
  invoice_taxable_paise?: string | number | null; invoice_total_paise?: string | number | null;
  /** The DifAi admin who gave the free account or recorded the row by hand (activity list only). */
  by_admin?: string | null;
}

/**
 * One amount per row, incl. GST, and its ex-GST value (admin polish 2026-12-29).
 * The ledger mixed both: an old "opened the payment page" row stored the plan
 * price ex-GST (₹699, amount_inr only), payments store what was charged incl.
 * GST (₹824.82, amount_paise). The GST invoice is exact when linked; otherwise
 * the other side is worked out at 18% (exGstExact false).
 */
export function rowAmounts(r: Pick<EventRow, 'kind' | 'amount_inr' | 'amount_paise' | 'invoice_taxable_paise' | 'invoice_total_paise'>):
  { inclGstInr: number | null; exGstInr: number | null; exGstExact: boolean } {
  const r2 = (n: number) => Math.round(n * 100) / 100;
  if (r.invoice_total_paise != null && r.invoice_taxable_paise != null) {
    return { inclGstInr: rupees(r.invoice_total_paise), exGstInr: rupees(r.invoice_taxable_paise), exGstExact: true };
  }
  if (r.amount_paise != null) {
    const incl = rupees(r.amount_paise);
    return { inclGstInr: incl, exGstInr: r2((incl * 100) / (100 + GST_PCT)), exGstExact: false };
  }
  if (r.amount_inr != null) {
    // Before amount_paise (0107) the payment page row held the plan price before GST.
    if (r.kind === 'checkout_started') return { inclGstInr: r2((r.amount_inr * (100 + GST_PCT)) / 100), exGstInr: r.amount_inr, exGstExact: true };
    return { inclGstInr: r.amount_inr, exGstInr: r2((r.amount_inr * 100) / (100 + GST_PCT)), exGstExact: false };
  }
  return { inclGstInr: null, exGstInr: null, exGstExact: false };
}

/** A payment that should carry a GST invoice (paid, real money, not an old Autopay subscription event). */
export function expectsInvoice(r: Pick<EventRow, 'kind' | 'provider' | 'provider_ref' | 'amount_paise' | 'amount_inr' | 'created_at'>, now = new Date()): boolean {
  const paise = r.amount_paise != null ? Number(r.amount_paise) : (r.amount_inr ?? 0) * 100;
  return PAID_KINDS.includes(r.kind) && paise > 0 && (r.provider === 'razorpay' || r.provider === 'manual')
    && !!r.provider_ref && !r.provider_ref.startsWith('sub_')
    && now.getTime() - new Date(r.created_at).getTime() > 10 * 60_000;
}

/** The note to show: free account events are stored as "complimentary · <note>" (complimentary.service);
 *  the event label already says "Free account given", so the raw word is dropped. */
export function eventNote(note: string | null): string | null {
  const n = (note ?? '').replace(/^complimentary(_ended)?\s*·\s*/i, '').trim();
  return n || null;
}

/** A payment row that is not real money (lib/internal-accounts realMoney): simulated (provider
 *  'test' or ₹0), a ₹1 test, or no amount recorded at all. Never "Paid". */
export function testPaymentLabel(r: Pick<EventRow, 'kind' | 'provider' | 'amount_paise' | 'amount_inr'>): string | null {
  if (!PAID_KINDS.includes(r.kind)) return null;
  const paise = r.amount_paise != null ? Number(r.amount_paise) : r.amount_inr != null ? r.amount_inr * 100 : null;
  if (r.provider === 'test' || paise === 0) return 'Simulated (test)';
  if (paise == null) return 'No amount recorded (not counted)';
  if (paise <= 100) return 'Test payment (₹1)';
  return null;
}

function toRow(r: EventRow, now = new Date()): AdminBillingActivityRow {
  const test = testPaymentLabel(r);
  const info = test ? { ...eventInfo(r.kind), status: 'test' as const, label: test } : eventInfo(r.kind);
  const amountInr = r.amount_paise != null ? rupees(r.amount_paise) : r.amount_inr;
  const money = rowAmounts(r);
  return {
    id: r.id, kind: r.kind, step: info.step, status: info.status, label: info.label,
    plan: r.plan, planLabel: planLabel(r.plan), cycle: r.cycle,
    amountInr: amountInr ?? null,
    amountInclGstInr: money.inclGstInr, amountExGstInr: money.exGstInr, amountExGstExact: money.exGstExact,
    expectedInr: r.expected_paise == null ? null : rupees(r.expected_paise),
    provider: r.provider, note: eventNote(r.note), createdAt: r.created_at.toISOString(),
    firmId: r.firm_id, firmName: r.firm_name, userName: r.user_name, email: r.email, phone: r.phone,
    invoice: r.invoice_id ? { id: r.invoice_id, invoiceNo: r.invoice_no! } : null,
    invoiceMissing: !r.invoice_id && expectsInvoice(r, now),
    nowOn: nowOn(r, now),
    byAdmin: r.by_admin ?? null,
    ...(r.internal ? { internal: true } : {}),
  };
}

const EMPTY_COUNTS = { paid: 0, failed: 0, review: 0, checkout: 0, signup: 0, ended: 0, free: 0 };

// ---- service -------------------------------------------------------------------

export const adminBillingService = {
  /** Billing events, newest first (ties broken by id so paging never skips or repeats a row). */
  async activity(q: BillingActivityQuery): Promise<AdminBillingActivityPage> {
    const sql = db();
    const emptyTotals: BillingTotals = { invoices: 0, collectedExGstInr: 0, gstInr: 0, totalInr: 0, refundsInr: 0, refundsTracked: false,
      leftOut: { invoices: 0, totalInr: 0 }, counts: { ...EMPTY_COUNTS } };
    if (!sql) return { items: [], next: null, totals: emptyTotals };
    checkRange(q);
    const cursor = parseCursor(q.before);
    const limit = Math.min(Math.max(q.limit ?? 50, 1), 200);
    const kinds = q.status && q.status !== 'all' ? STATUS_KINDS[q.status] : null;
    const plan = q.plan?.trim() || null;
    const from = q.from ?? null;
    const to = q.to ?? null;
    const term = likeTerm(q.q);
    const digits = digitsOf(q.q);

    // Filters shared by the list and the counts (everything but status and cursor).
    const where = sql`
      (${plan}::text is null or e.plan = ${plan})
      and (${from}::date is null or e.created_at >= (${from}::date)::timestamp at time zone 'Asia/Kolkata')
      and (${to}::date is null or e.created_at < ((${to}::date + 1)::timestamp at time zone 'Asia/Kolkata'))
      and (${term}::text is null or f.name ilike ${term} or o.name ilike ${term} or o.email ilike ${term}
           or u.name ilike ${term} or u.email ilike ${term}
           or (${digits}::text is not null and (o.phone like '%' || ${digits} || '%' or u.phone like '%' || ${digits} || '%')))`;
    const lists = internalLists();
    const owner = sql`left join lateral (select name, email, phone from users where firm_id = e.firm_id order by created_at limit 1) o on true`;
    const inRange = (alias: string) => {
      const a = sql(alias);
      return sql`(${from}::date is null or ${a}.created_at >= (${from}::date)::timestamp at time zone 'Asia/Kolkata')
        and (${to}::date is null or ${a}.created_at < ((${to}::date + 1)::timestamp at time zone 'Asia/Kolkata'))`;
    };
    // The ledger's rows: every billing event, except that "Signed up" is ONE row per
    // firm (lib/signups), at the moment its first user was made. The sign-up
    // page and onboarding can each write a 'signup' event, and a firm may have
    // none, so the raw events would not match the Overview "Sign-ups". The row
    // keeps the first 'signup' event's id and plan when there is one.
    const ev = sql`
      select be.id, be.firm_id, be.user_id, be.kind, be.plan, be.cycle, be.amount_inr, be.amount_paise, be.expected_paise,
             be.provider, be.provider_ref, be.note, be.created_at
      from billing_events be where be.kind <> 'signup'
      union all
      select coalesce(se.id, f.id), f.id, coalesce(se.user_id, su.id), 'signup', se.plan, se.cycle, null::int, null::bigint, null::bigint,
             coalesce(se.provider, 'system'), null::text, null::text, su.created_at
      from firms f ${founderJoin(sql)}
      left join lateral (select e1.id, e1.user_id, e1.plan, e1.cycle, e1.provider from billing_events e1
                         where e1.firm_id = f.id and e1.kind = 'signup' order by e1.created_at asc, e1.id asc limit 1) se on true
      where se.id is not null or ${signupFirm(sql, lists)}`;
    const byHand = sql`(e.provider in ('manual', 'admin') or coalesce(u.is_superadmin, false))`;
    const showInternal = q.internal === 'show';
    // What a chip counts, and so what its list shows (a chip always equals its rows):
    // "paid" = real money (lib/internal-accounts realMoney: not a simulated provider
    // 'test' payment, more than ₹1); "signed up" = the one sign-up set (lib/signups,
    // the Overview's "Sign-ups": not made by DifAi, not the free launch plan, has users);
    // "opened payment page" = for follow-up, the latest payment page in the range per
    // firm that is not paying now and has no free account. Internal / test firms are
    // left out of the counts, and of the list unless "Show internal" is on.
    const counted = sql`(e.kind <> all(${PAID_KINDS}::text[]) or ${realMoney(sql, 'e')})
      and (e.kind <> 'signup' or ${signupFirm(sql, lists)})
      and (e.kind <> 'checkout_started' or (not (${sql.unsafe(PAID_NOW)}) and not coalesce(f.complimentary, false)
           and not exists (select 1 from billing_events lc where lc.firm_id = e.firm_id and lc.kind = 'checkout_started'
                           and (lc.created_at, lc.id) > (e.created_at, e.id) and ${inRange('lc')})))`;

    const [rows, counts, byPlan, money] = await Promise.all([
      sql<EventRow[]>`
        select e.id, e.kind, e.plan, e.cycle, e.amount_inr, e.amount_paise, e.expected_paise, e.provider, e.provider_ref,
               e.note, e.created_at, e.firm_id, f.name as firm_name,
               -- An admin-recorded row (manual, an old 'admin' script row, or any row whose user is a
               -- DifAi superadmin) stores the admin as user_id: show the customer, and the admin apart.
               case when ${byHand} then o.name else coalesce(u.name, o.name) end as user_name,
               case when ${byHand} then o.email else coalesce(u.email, o.email) end as email,
               case when ${byHand} then o.phone else coalesce(u.phone, o.phone) end as phone,
               coalesce(case when coalesce(u.is_superadmin, false) then u.name end,
                        case when e.kind = 'complimentary' then (select g.name from users g where g.id = f.complimentary_granted_by) end) as by_admin,
               i.taxable_paise as invoice_taxable_paise, i.total_paise as invoice_total_paise,
               f.selected_plan, f.custom_plan_name, f.plan_status, f.free_plan, f.complimentary, f.complimentary_until,
               f.renews_at, f.mrr_inr, ${paymentNotApplied(sql, new Date(), lists)} as payment_not_applied,
               i.id as invoice_id, i.invoice_no, ${internalFirm(sql, 'f', lists)} as internal
        from (${ev}) e
        join firms f on f.id = e.firm_id
        left join users u on u.id = e.user_id
        ${owner}
        left join subscription_invoices i on i.razorpay_payment_id = e.provider_ref
        where ${where}
          and (${kinds}::text[] is null or (e.kind = any(${kinds}::text[]) and ${counted}))
          and (${showInternal} or not ${internalFirm(sql, 'f', lists)})
          and (${cursor?.at ?? null}::timestamptz is null
               or (e.created_at, e.id) < (${cursor?.at ?? null}::timestamptz, ${cursor?.id ?? null}::uuid))
        order by e.created_at desc, e.id desc
        limit ${limit + 1}`,
      // Counts of real customers' events: internal / test firms are left out,
      // and a "paid" event only counts when it is real money (not a simulated
      // provider 'test' payment, not ₹1 or less). The list itself shows every row.
      sql<{ kind: string; n: number; internal: boolean; counted: boolean }[]>`
        select e.kind, ${internalFirm(sql, 'f', lists)} as internal, coalesce(${counted}, false) as counted, count(*)::int as n
        from (${ev}) e join firms f on f.id = e.firm_id left join users u on u.id = e.user_id ${owner}
        where ${where}
        group by 1, 2, 3`,
      // The "Sign-ups" chip's firms by the plan they picked (the footer): adds up to counts.signup.
      sql<{ plan: string | null; n: number }[]>`
        select f.selected_plan as plan, count(*)::int as n
        from (${ev}) e join firms f on f.id = e.firm_id left join users u on u.id = e.user_id ${owner}
        where ${where} and e.kind = 'signup' and ${counted} and not ${internalFirm(sql, 'f', lists)}
        group by f.selected_plan`,
      this.invoiceTotals({ plan: plan ?? undefined, from: from ?? undefined, to: to ?? undefined, q: q.q }),
    ]);
    // Step 6 "Plan ran out, not renewed" in the period (lib/plans-ended, review round 5): the Billing
    // tile's rule, over the page's dates (and plan); not billing events.
    const plansEnded = await countPlansEnded(sql, from, to, plan);

    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    const tally = { ...EMPTY_COUNTS };
    // "10 paid (7 new, 3 renewals)": the Paid chip split by kind (review round 5).
    const paidSplit = { new: 0, renewals: 0, packs: 0 };
    let hiddenInternal = 0;
    for (const c of counts) {
      if (c.internal) {
        // Internal rows the list hides: every one for "All", else those the chosen chip would show.
        if (!showInternal && (!kinds || (kinds.includes(c.kind) && c.counted))) hiddenInternal += c.n;
        continue;
      }
      if (!c.counted) continue;
      const s = eventInfo(c.kind).status;
      if (s !== 'info') tally[s] += c.n;
      if (s === 'paid') paidSplit[PAID_SPLIT[c.kind] ?? 'new'] += c.n;
    }
    const now = new Date();
    return {
      items: page.map((r) => toRow(r, now)),
      next: rows.length > limit && last ? `${last.created_at.toISOString()}_${last.id}` : null,
      totals: { ...money, counts: tally, hiddenInternal, paidSplit, plansEnded, signupsByPlan: Object.fromEntries(byPlan.map((r) => [r.plan ?? 'none', r.n])) },
    };
  },

  /** Ex-GST value, GST and total of the GST invoices issued in the range (the
   *  books), for real customers. Invoices of internal / test firms are left
   *  out of the totals and reported apart (`leftOut`), so the totals plus that
   *  note still add up to the GST invoice register. */
  async invoiceTotals(q: Pick<BillingActivityQuery, 'plan' | 'from' | 'to' | 'q'>): Promise<Omit<BillingTotals, 'counts'>> {
    const sql = db();
    if (!sql) return { invoices: 0, collectedExGstInr: 0, gstInr: 0, totalInr: 0, refundsInr: 0, refundsTracked: false, leftOut: { invoices: 0, totalInr: 0 } };
    checkRange(q);
    const [r] = await sql<{ n: number; taxable: string; tax: string; total: string; out_n: number; out_total: string }[]>`
      with inv as (
        select i.*, ${internalFirm(sql, 'f', internalLists())} as internal
        from subscription_invoices i join firms f on f.id = i.firm_id
        where ${this.invoiceWhere(q)}
      )
      select (count(*) filter (where not internal))::int as n,
             coalesce(sum(taxable_paise) filter (where not internal), 0) as taxable,
             coalesce(sum(cgst_paise + sgst_paise + igst_paise) filter (where not internal), 0) as tax,
             coalesce(sum(total_paise) filter (where not internal), 0) as total,
             (count(*) filter (where internal))::int as out_n,
             coalesce(sum(total_paise) filter (where internal), 0) as out_total
      from inv`;
    return {
      invoices: r?.n ?? 0, collectedExGstInr: rupees(r?.taxable), gstInr: rupees(r?.tax), totalInr: rupees(r?.total),
      // Refunds are made in the Razorpay dashboard and not recorded in DifAi.
      refundsInr: 0, refundsTracked: false,
      leftOut: { invoices: r?.out_n ?? 0, totalInr: rupees(r?.out_total) },
    };
  },

  invoiceWhere(q: Pick<BillingActivityQuery, 'plan' | 'from' | 'to' | 'q'>) {
    const sql = db()!;
    const plan = q.plan?.trim() || null;
    const term = likeTerm(q.q);
    return sql`
      (${plan}::text is null or i.plan = ${plan})
      and (${q.from ?? null}::date is null or i.issued_at >= (${q.from ?? null}::date)::timestamp at time zone 'Asia/Kolkata')
      and (${q.to ?? null}::date is null or i.issued_at < ((${q.to ?? null}::date + 1)::timestamp at time zone 'Asia/Kolkata'))
      and (${term}::text is null or f.name ilike ${term} or i.invoice_no ilike ${term}
           or coalesce(i.buyer->>'name', '') ilike ${term} or coalesce(i.buyer->>'practice', '') ilike ${term}
           or exists (select 1 from users x where x.firm_id = f.id and (x.email ilike ${term} or x.name ilike ${term})))`;
  },

  /** GST invoices, newest first, with the same filters and totals. */
  async invoices(q: BillingActivityQuery): Promise<AdminBillingInvoicePage> {
    const sql = db();
    if (!sql) return { items: [], next: null, totals: { invoices: 0, collectedExGstInr: 0, gstInr: 0, totalInr: 0, refundsInr: 0, refundsTracked: false, leftOut: { invoices: 0, totalInr: 0 } } };
    checkRange(q);
    const cursor = parseCursor(q.before);
    const limit = Math.min(Math.max(q.limit ?? 50, 1), 200);
    const [rows, totals] = await Promise.all([
      sql<{ id: string; invoice_no: string; issued_at: Date; firm_id: string; practice: string | null; plan: string; cycle: string;
        taxable_paise: number; tax_paise: number; total_paise: number; razorpay_payment_id: string }[]>`
        select i.id, i.invoice_no, i.issued_at, i.firm_id, coalesce(i.buyer->>'practice', i.buyer->>'name', f.name) as practice,
               i.plan, i.cycle, i.taxable_paise, (i.cgst_paise + i.sgst_paise + i.igst_paise) as tax_paise, i.total_paise, i.razorpay_payment_id
        from subscription_invoices i join firms f on f.id = i.firm_id
        where ${this.invoiceWhere(q)}
          and (${cursor?.at ?? null}::timestamptz is null
               or (i.issued_at, i.id) < (${cursor?.at ?? null}::timestamptz, ${cursor?.id ?? null}::uuid))
        order by i.issued_at desc, i.id desc
        limit ${limit + 1}`,
      this.invoiceTotals(q),
    ]);
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    return {
      items: page.map((r) => ({
        id: r.id, invoiceNo: r.invoice_no, issuedAt: r.issued_at.toISOString(), firmId: r.firm_id, practice: r.practice,
        plan: r.plan, planLabel: planLabel(r.plan) ?? r.plan, cycle: r.cycle,
        taxableInr: rupees(r.taxable_paise), taxInr: rupees(r.tax_paise), totalInr: rupees(r.total_paise), paymentRef: r.razorpay_payment_id,
      })),
      next: rows.length > limit && last ? `${last.issued_at.toISOString()}_${last.id}` : null,
      totals,
    };
  },

  /**
   * One firm's billing life, oldest first: account created, every billing
   * event (with its invoice), invoices that match no event, then the state
   * worked out from the firm's dates (plan ended, renewal due, free until).
   */
  async firmTimeline(firmId: string, now = new Date()): Promise<AdminFirmBillingTimeline> {
    const sql = db();
    if (!sql) return { items: [], current: '' };
    const [f] = await sql<(FirmNow & { created_at: Date; trial_ends_at: Date | null; complimentary_ended_at: Date | null })[]>`
      select f.selected_plan, f.custom_plan_name, f.plan_status, f.free_plan, f.complimentary, f.complimentary_until, f.complimentary_ended_at,
             f.renews_at, f.mrr_inr, f.status, f.created_at, f.trial_ends_at, ${paymentNotApplied(sql, now)} as payment_not_applied
      from firms f where f.id = ${firmId}::uuid`;
    if (!f) throw new NotFoundError('Firm not found');
    const [events, invoices] = await Promise.all([
      sql<EventRow[]>`
        select e.id, e.kind, e.plan, e.cycle, e.amount_inr, e.amount_paise, e.expected_paise, e.provider, e.provider_ref, e.note,
               e.created_at, i.id as invoice_id, i.invoice_no
        from billing_events e left join subscription_invoices i on i.razorpay_payment_id = e.provider_ref
        where e.firm_id = ${firmId}::uuid
        order by e.created_at asc, e.id asc
        limit 500`,
      sql<{ id: string; invoice_no: string; issued_at: Date; total_paise: number; razorpay_payment_id: string; plan: string }[]>`
        select id, invoice_no, issued_at, total_paise, razorpay_payment_id, plan
        from subscription_invoices where firm_id = ${firmId}::uuid order by issued_at asc`,
    ]);
    type Item = AdminFirmBillingTimeline['items'][number];
    const items: Item[] = [];
    if (!events.some((e) => e.kind === 'signup')) {
      items.push({ at: f.created_at.toISOString(), step: 'signed_up', label: 'Account created', detail: null, amountInr: null, invoice: null, derived: true });
    }
    for (const e of events) {
      const info = eventInfo(e.kind);
      const plan = planLabel(e.plan);
      const detail = [plan, e.cycle && e.cycle !== 'one-time' ? (e.cycle === 'annual' ? 'yearly' : e.cycle) : null,
        e.kind === 'payment_mismatch' || e.provider === 'manual' || e.kind.startsWith('complimentary') ? eventNote(e.note) : null]
        .filter(Boolean).join(' · ') || null;
      items.push({
        at: e.created_at.toISOString(), step: info.step, label: info.label, detail,
        // Incl. GST, like the payments list (the payment page row holds the price before GST).
        amountInr: e.amount_paise != null ? rupees(e.amount_paise)
          : e.amount_inr != null && e.kind === 'checkout_started' ? Math.round(e.amount_inr * (100 + GST_PCT)) / 100 : e.amount_inr,
        invoice: e.invoice_id ? { id: e.invoice_id, invoiceNo: e.invoice_no! } : null, derived: false,
      });
    }
    const linked = new Set(events.map((e) => e.invoice_id).filter(Boolean));
    for (const i of invoices) {
      if (linked.has(i.id)) continue;
      items.push({
        at: i.issued_at.toISOString(), step: 'invoice', label: `GST invoice ${i.invoice_no}`, detail: planLabel(i.plan),
        amountInr: rupees(i.total_paise), invoice: { id: i.id, invoiceNo: i.invoice_no }, derived: false,
      });
    }

    const renews = f.renews_at ? new Date(f.renews_at) : null;
    const lastEndEvent = [...events].reverse().find((e) => ['expired', 'cancelled', 'complimentary_ended'].includes(e.kind));
    if (f.complimentary) {
      const until = f.complimentary_until ? new Date(f.complimentary_until) : null;
      if (until && until <= now) items.push({ at: istDateOnly(until)!, step: 'ended', label: 'Free access ended (end date reached)', detail: null, amountInr: null, invoice: null, derived: true });
      else items.push({ at: until ? istDateOnly(until)! : now.toISOString(), step: 'next', label: until ? `Free access ends ${fmtDay(until)}` : 'Free account, no end date', detail: null, amountInr: null, invoice: null, derived: true });
    } else if (f.payment_not_applied) {
      // Paid, but the plan was not updated (round 5d): not "Plan ended"; the owner fixes the plan.
      items.push({ at: now.toISOString(), step: 'next', label: 'Paid · plan not updated: fix the plan on this page', detail: null, amountInr: null, invoice: null, derived: true });
    } else if (f.free_plan) {
      if (f.trial_ends_at) items.push({ at: istDateOnly(f.trial_ends_at)!, step: 'next', label: `Free launch plan until ${fmtDay(new Date(f.trial_ends_at))}`, detail: null, amountInr: null, invoice: null, derived: true });
    } else if (f.plan_status === 'active' && renews) {
      if (renews > now) {
        const soon = renews.getTime() - now.getTime() <= 7 * 86_400_000;
        items.push({ at: dateOnly(renews)!, step: 'next', label: `${soon ? 'Renewal due' : 'Paid until'} ${fmtDay(renews)}`, detail: null, amountInr: null, invoice: null, derived: true });
      } else if (!lastEndEvent || lastEndEvent.created_at < renews) {
        // One-time order plans end silently: no Razorpay event marks it.
        items.push({ at: dateOnly(renews)!, step: 'ended', label: 'Plan ended (not renewed)', detail: null, amountInr: null, invoice: null, derived: true });
      }
    }
    // Chronological; what comes next always last; equal times keep insertion order.
    const order = items.map((it, idx) => ({ it, idx }));
    order.sort((a, b) => {
      if ((a.it.step === 'next') !== (b.it.step === 'next')) return a.it.step === 'next' ? 1 : -1;
      return a.it.at.localeCompare(b.it.at) || a.idx - b.idx;
    });
    return { items: order.map((o) => o.it), current: nowOn(f, now) };
  },
};
