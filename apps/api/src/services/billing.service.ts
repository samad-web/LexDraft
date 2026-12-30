import { salesHooks } from './sales/pipeline.service';
import crypto from 'node:crypto';
import type {
  AdminBillingEvent, AdminBillingSummary, BillingCycle, BillingEventKind, BillingPlan,
  BillingPlanId, BillingStateResponse, BriefPack, BriefPackId, FirmPlanTier, PaidPlanId,
} from '@lexdraft/types';
import { db } from '../db/client';
import { env } from '../env';
import { logger } from '../logger';
import { FREE_PLAN_ENDS_AT } from '../lib/free-plan';
import { FREE_NOW, PAID_NOW } from '../lib/paid-now';
import { internalFirm, paidNowReal } from '../lib/internal-accounts';
import { istLastDays, signupsIn } from '../lib/signups';
import {
  BRIEF_PACK_DAYS, BRIEF_PACKS, isBriefPack, isPaidPlan, isV4Plan, MUNSHI, MUNSHI_ROLES, monthlyValueInr, periodPriceInr,
  PLANS, PRIOR_V5_PACK_PRICES, V4_PACK_PRICES, v4ChargePaise, v5PlanFor, withGstPaise,
} from '../lib/plans';
import { creditService } from './credit.service';
import { BadRequestError, ForbiddenError, HttpError, NotFoundError, UnauthorizedError } from '../lib/errors';
import { invalidatePlanStatusCache } from './plan-status.service';
import { invalidatePermissionsCache } from './permissions.service';
import { subscriptionInvoiceService } from './subscription-invoice.service';
import { emailService } from './email.service';

// =============================================================================
// Self-serve billing through Razorpay Subscriptions (migrations 0096 + 0105).
//
// The owner picks a plan; we create a Razorpay subscription and send them to
// /api/billing/pay/:id, which opens Razorpay Checkout (UPI Autopay, cards,
// netbanking). Razorpay then calls POST /api/billing/webhook and the firm's plan
// flips there, never on the browser's say-so. Every step is written to
// billing_events so the superadmin Billing page sees who stopped at checkout.
// =============================================================================

/** Only the account owner (the person who signed up) buys or changes the plan. */
const OWNER_ROLES = new Set(['Solo Advocate', 'Managing Partner']);


export function paymentsEnabled(): boolean {
  return !!env.razorpay.keyId && !!env.razorpay.keySecret;
}

if (env.razorpay.testKeyInProd) {
  logger.error('RAZORPAY_KEY_ID is a test key in production: online payment stays OFF');
}

const GST_NOTE = '+ 18% GST · billed monthly or yearly';
const MUNSHI_OFFER = { monthlyInr: MUNSHI.monthlyInr, annualInr: MUNSHI.annualInr, max: MUNSHI.max };

/** The v5 plans on sale (lib/plans.ts). The free launch plan is not sold: only
 *  accounts that already have it keep it (firms.free_launch). */
export function billingPlans(): BillingPlan[] {
  const can = paymentsEnabled();
  const paid = (id: PaidPlanId, extra: Pick<BillingPlan, 'for' | 'meaning' | 'features'>): BillingPlan => ({
    id, name: PLANS[id].name, monthlyInr: PLANS[id].monthlyInr, annualInr: PLANS[id].annualInr, note: GST_NOTE,
    purchasable: can, pagesPerMonth: PLANS[id].credits, advocates: PLANS[id].seats, gst: 'exclusive', munshi: MUNSHI_OFFER, ...extra,
  });
  return [
    paid('advocate', {
      for: 'One advocate · the full app with AI drafting',
      meaning: 'For an advocate practising on their own.',
      features: [`${PLANS.advocate.credits} AI credits a month`, 'Cases, diary & eCourts sync', 'eFiling help & limitation calculator', 'Practice analytics', `Add a Munshi seat for ₹${MUNSHI.monthlyInr} + GST a month`],
    }),
    paid('chambers', {
      for: `Up to ${PLANS.chambers.seats} advocates`,
      meaning: 'For a chamber: a senior with a few advocates working together.',
      features: [`${PLANS.chambers.credits} AI credits a month, shared`, 'Everything in Advocate', 'Roles and permissions', 'Firm dashboard and team chat'],
    }),
    paid('law_firm', {
      for: `Up to ${PLANS.law_firm.seats} advocates`,
      meaning: 'For a law firm with several advocates.',
      features: [`${PLANS.law_firm.credits} AI credits a month, shared`, 'Everything in Chambers', 'Up to 8 advocates'],
    }),
    {
      id: 'enterprise', name: 'Enterprise', for: 'Nine advocates and above',
      meaning: 'For larger firms: seats and AI credits set to your size.',
      monthlyInr: null, annualInr: null, note: 'Custom quote · talk to us',
      features: ['Seats and AI credits set for your firm', 'Everything in Firm', 'Dedicated success manager'],
      purchasable: false, pagesPerMonth: null, advocates: null, gst: null,
    },
  ];
}

/** Rupees a month for MRR (yearly spread over 12), GST excluded. */
export function mrrFor(plan: PaidPlanId, cycle: BillingCycle, munshi = 0): number {
  return monthlyValueInr(plan, cycle, munshi);
}

/** What Razorpay charges per billing period, in paise: the price + 18% GST. */
export function chargePaise(plan: PaidPlanId, cycle: BillingCycle, munshi = 0): number {
  return withGstPaise(periodPriceInr(plan, cycle, munshi));
}

async function logEvent(e: {
  firmId: string; userId?: string | null; kind: BillingEventKind; plan?: string | null;
  cycle?: string | null; amountPaise?: number | null; providerRef?: string | null; webhookId?: string | null;
}): Promise<void> {
  const sql = db();
  if (!sql) return;
  // amount_paise is the exact amount charged (₹824.82); amount_inr stays whole rupees for old readers.
  const paise = e.amountPaise ?? null;
  await sql`
    insert into billing_events (firm_id, user_id, kind, plan, cycle, amount_inr, amount_paise, provider, provider_ref, webhook_id)
    values (${e.firmId}::uuid, ${e.userId ?? null}, ${e.kind}, ${e.plan ?? null}, ${e.cycle ?? null},
            ${paise == null ? null : Math.round(paise / 100)}, ${paise}, 'razorpay', ${e.providerRef ?? null}, ${e.webhookId ?? null})
  `;
}

interface OwnerRow {
  user_id: string; name: string; email: string; phone: string | null; role: string;
  firm_id: string | null; plan_tier: FirmPlanTier | null; plan_status: BillingStateResponse['current']['planStatus'];
  free_plan: boolean; trial_ends_at: Date | null; renews_at: Date | null; billing_cycle: BillingCycle | null;
  selected_plan: BillingPlanId | null; razorpay_subscription_id: string | null;
  seats: number | null; munshi_seats: number | null; members: number; munshi_members: number;
}

async function loadUser(userId: string): Promise<OwnerRow> {
  const sql = db();
  if (!sql) throw new HttpError(503, 'Billing needs the database.');
  const [row] = await sql<OwnerRow[]>`
    select u.id as user_id, u.name, u.email, u.phone, u.role, u.firm_id,
           f.plan_tier, f.plan_status, coalesce(f.free_plan, false) as free_plan, f.trial_ends_at,
           f.renews_at, f.billing_cycle, f.selected_plan, f.razorpay_subscription_id, f.seats, f.munshi_seats,
           ((select count(*)::int from users m where m.firm_id = u.firm_id and m.status = 'active')
            + (select count(*)::int from invitations i where i.firm_id = u.firm_id and i.status = 'pending' and i.kind = 'firm_member')) as members,
           ((select count(*)::int from users m where m.firm_id = u.firm_id and m.status = 'active' and m.role = any(${MUNSHI_ROLES as string[]}))
            + (select count(*)::int from invitations i where i.firm_id = u.firm_id and i.status = 'pending' and i.kind = 'firm_member' and i.role = any(${MUNSHI_ROLES as string[]}))) as munshi_members
    from users u left join firms f on f.id = u.firm_id
    where u.id = ${userId}::uuid
  `;
  if (!row) throw new NotFoundError('User not found');
  return row;
}

/** Razorpay's REST API (basic auth with the key id + secret), JSON in and out. */
async function razorpay<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const auth = Buffer.from(`${env.razorpay.keyId}:${env.razorpay.keySecret}`).toString('base64');
  const res = await fetch(`${env.razorpay.baseUrl}${path}`, {
    method,
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  if (!res.ok) {
    logger.error({ status: res.status, body: text.slice(0, 500), path }, 'razorpay api call failed');
    throw new HttpError(502, 'The payment page could not be opened. Please try again in a minute.');
  }
  return JSON.parse(text) as T;
}

/** Constant-time compare of two hex HMACs. */
function hexEqual(given: string, expected: string): boolean {
  const a = Buffer.from(given, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const SUBSCRIPTION_ID = /^sub_[A-Za-z0-9]{6,40}$/;

/** The owner's ₹1 test price. Valid only when the code matches the server's
 *  BILLING_TEST_COUPON AND the buyer's email is on BILLING_TEST_EMAILS, so a
 *  leaked code is useless to anyone else. No code given -> false. */
export const TEST_PRICE_PAISE = 100;
/** A plan bought with the test code is a simulated payment, applied this long after Pay. */
export const TEST_PAYMENT_DELAY_MS = 10_000;
export function testCouponFor(email: string | null, coupon: string | undefined): boolean {
  if (!coupon) return false;
  const { testCoupon, testEmails } = env.razorpay;
  const ok = !!testCoupon && coupon.trim().toUpperCase() === testCoupon && !!email && testEmails.includes(email.toLowerCase());
  if (!ok) throw new BadRequestError('This code is not valid.', { code: 'invalid_coupon' });
  return true;
}
/** An account on the owner's test WhatsApp number (SIGNUP_TEST_PHONES):
 *  plans apply without payment, like the test code. */
export function isTestPhoneAccount(u: { phone: string | null }): boolean {
  return !!u.phone && env.signupTestPhones.includes(u.phone);
}
const ORDER_ID = /^order_[A-Za-z0-9]{6,40}$/;

export function briefPacks(): BriefPack[] {
  const can = paymentsEnabled();
  return (Object.keys(BRIEF_PACKS) as BriefPackId[]).map((id) => ({ id, ...BRIEF_PACKS[id], purchasable: can }));
}

type RzpSubscription = {
  id?: string; plan_id?: string; status?: string; quantity?: number; paid_count?: number; created_at?: number;
  current_start?: number | null; current_end?: number | null; customer_id?: string | null; notes?: Record<string, unknown> | unknown[];
};

/** Cancels a duplicate subscription immediately. Already-cancelled is fine; the
 *  payment it took has to be refunded from the Razorpay dashboard. */
async function cancelNow(subscriptionId: string, firmId: string): Promise<void> {
  try {
    await razorpay('POST', `/subscriptions/${subscriptionId}/cancel`, { cancel_at_cycle_end: 0 });
  } catch {
    // razorpay() already logged the API error (e.g. already cancelled).
  }
  logger.warn({ firmId, subscriptionId }, 'razorpay: duplicate subscription cancelled - refund its payment in the dashboard');
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const rupees = (paise: number | null) => (paise == null || !Number.isFinite(paise) ? 'unknown' : `₹${(paise / 100).toFixed(2)}`);

/** Who hears about a payment that needs a person: the active superadmins
 *  (DifAi staff), else the demo / SMTP mailbox. Never a hard-coded address. */
async function billingAlertRecipients(): Promise<string[]> {
  const sql = db();
  const admins = sql
    ? await sql<{ email: string }[]>`select email from users where is_superadmin = true and status = 'active' and email is not null`
    : [];
  const list = admins.map((a) => a.email).filter((e) => !!e && e.includes('@'));
  if (!list.length) {
    const fallback = env.DEMO_NOTIFY_EMAIL || env.SMTP_USER;
    if (fallback) list.push(fallback);
  }
  return [...new Set(list.map((e) => e.toLowerCase()))];
}

/**
 * A captured payment whose amount is not what our order says it should be
 * (code review item 23). Nothing is granted - the caller returns after this -
 * but the payment is no longer silent:
 *  - one billing_events row (kind payment_mismatch, paid vs expected), unique on
 *    the payment id, so a webhook retry under any event id adds nothing;
 *  - the owner is emailed once, only when that row is new;
 *  - billing state reports it, so the buyer sees "we are checking it".
 * Never throws for the alert: a failed email must not make Razorpay retry.
 */
async function recordPaymentMismatch(e: {
  eventId: string; firmId: string; userId: string | null; paymentId: string; orderId: string | null;
  plan: string | null; cycle: string | null; paidPaise: number; orderPaise: number; expectedPaise: number | null;
}): Promise<void> {
  const sql = db();
  logger.error({ paymentId: e.paymentId, firmId: e.firmId, plan: e.plan, paid: e.paidPaise, order: e.orderPaise, expected: e.expectedPaise },
    'payment amount does not match the order: NOT applied, held for review');
  if (!sql || !UUID.test(e.firmId)) return;
  const userId = e.userId && UUID.test(e.userId) ? e.userId : null;
  const paid = Number.isFinite(e.paidPaise) ? Math.round(e.paidPaise) : null;
  const note = `Paid ${rupees(paid)}; order ${rupees(Number.isFinite(e.orderPaise) ? e.orderPaise : null)}; expected ${rupees(e.expectedPaise)}`
    + `${e.orderId ? ` (${e.orderId})` : ''}. Nothing was applied: check it and grant or refund by hand.`;
  // Only for a firm that exists (firm_id is a foreign key); `on conflict do
  // nothing` covers both the per-payment unique index and webhook_id.
  const inserted = await sql<{ id: string }[]>`
    insert into billing_events (firm_id, user_id, kind, plan, cycle, amount_inr, amount_paise, expected_paise, provider, provider_ref, webhook_id, note)
    select f.id, ${userId}::uuid, 'payment_mismatch', ${e.plan}, ${e.cycle}, ${paid == null ? null : Math.round(paid / 100)}, ${paid},
           ${e.expectedPaise}, 'razorpay', ${e.paymentId}, ${e.eventId}, ${note}
    from firms f
    where f.id = ${e.firmId}::uuid and (${userId}::uuid is null or exists (select 1 from users u where u.id = ${userId}::uuid))
    on conflict do nothing
    returning id`;
  if (!inserted.length) return; // already recorded (retry), or no such firm
  try {
    const [f] = await sql<{ name: string | null }[]>`select name from firms where id = ${e.firmId}::uuid`;
    const to = await billingAlertRecipients();
    const base = env.webPublicBaseUrl.replace(/\/$/, '');
    for (const addr of to) {
      await emailService.send({
        to: addr,
        subject: `DifAi payment needs review: ${f?.name ?? 'a practice'} paid ${rupees(paid)}`,
        body: [
          'A Razorpay payment was captured, but its amount does not match the order, so DifAi did NOT apply it.',
          'The customer sees "We received your payment and are checking it".',
          '',
          `Practice: ${f?.name ?? '-'} (${e.firmId})`,
          `What: ${e.plan ?? '-'}${e.cycle ? ` · ${e.cycle}` : ''}`,
          `Paid: ${rupees(paid)}`,
          `Order amount: ${rupees(Number.isFinite(e.orderPaise) ? e.orderPaise : null)}`,
          `Expected: ${rupees(e.expectedPaise)}`,
          `Payment: ${e.paymentId}${e.orderId ? ` · order ${e.orderId}` : ''}`,
          '',
          'Please sort it out within one working day: grant the plan or credits by hand, or refund it from the Razorpay dashboard.',
          `Billing: ${base}/admin/billing`,
        ].join('\n'),
      });
    }
  } catch (err) {
    logger.error({ err, paymentId: e.paymentId }, 'payment mismatch: alert email failed (the review row is saved)');
  }
}

/** Grants a paid Brief Pack: exactly once (grant ref + invoice are unique on the
 *  payment id), only for the pack's exact price, as read from our own order. */
async function handleOrderPayment(eventId: string, payment: { id: string; order_id: string; amount?: unknown }): Promise<void> {
  const sql = db();
  if (!sql) return;
  const order = await razorpay<{ amount?: number; notes?: Record<string, unknown> | unknown[] }>('GET', `/orders/${payment.order_id}`);
  const notes = (order.notes && !Array.isArray(order.notes) ? order.notes : {}) as Record<string, unknown>;
  if (notes.kind === 'plan') return applyPlanPayment(eventId, payment, notes, Number(order.amount));
  return grantBriefPack(eventId, payment, notes, Number(order.amount));
}

/** A month or a year later (same day; end of month when it doesn't exist). */
export function addPeriod(from: Date, cycle: BillingCycle): Date {
  const d = new Date(from);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + (cycle === 'annual' ? 12 : 1));
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}

/**
 * A paid plan period (one-time order). Exactly once per payment, only for the
 * exact price of what our own order says was bought. A v4 order (opened before
 * pricing v5) is honoured at its v4 price and applied as the v5 plan it maps to.
 *  - Same plan (and seats) still active: the new period is added after the
 *    current end, so paying early never loses days.
 *  - A different plan, or nothing active: it starts now. Days left on a
 *    different plan are not carried over (owner, 2026-11-14).
 */
async function applyPlanPayment(eventId: string, payment: { id: string; amount?: unknown; order_id?: string }, notes: Record<string, unknown>, orderAmount: number, simulated = false): Promise<void> {
  const sql = db();
  if (!sql) return;
  const firmId = typeof notes.firm_id === 'string' ? notes.firm_id : null;
  const ordered = notes.plan;
  const cycle = notes.cycle === 'annual' ? 'annual' : notes.cycle === 'monthly' ? 'monthly' : null;
  const orderedSeats = Number(notes.seats ?? 1);
  const munshi = Number(notes.munshi ?? 0);
  const v4 = !isPaidPlan(ordered) && isV4Plan(ordered);
  if (!firmId || (!isPaidPlan(ordered) && !v4) || !cycle || !Number.isInteger(orderedSeats) || orderedSeats < 1
    || !Number.isInteger(munshi) || munshi < 0 || munshi > MUNSHI.max) {
    logger.error({ paymentId: payment.id, notes }, 'plan payment: unreadable order notes, NOT applied');
    return;
  }
  const plan: PaidPlanId = v4 ? v5PlanFor(ordered as string, orderedSeats) : (ordered as PaidPlanId);
  const seats = PLANS[plan].seats;
  const test = notes.coupon === 'test'; // set only by our own checkout, on our own order
  // `simulated` is set only by startCheckout's test path, never by a webhook.
  const want = simulated ? 0 : test ? TEST_PRICE_PAISE : v4 ? v4ChargePaise(ordered as string, cycle, orderedSeats, munshi) : chargePaise(plan, cycle, munshi);
  // Taxable value for the invoice: the ex-GST price. v4 prices included GST, so
  // those (and the ₹1 test) are backed out of the total instead.
  const taxablePaise = test || v4 ? undefined : periodPriceInr(plan, cycle, munshi) * 100;
  const userId = typeof notes.user_id === 'string' ? notes.user_id : null;
  if (Number(payment.amount) !== want || orderAmount !== want) {
    // NOT applied, but held for review and the owner alerted (review item 23).
    // A simulated test payment (amount 0 = want 0) never gets here.
    await recordPaymentMismatch({
      eventId, firmId, userId, paymentId: payment.id, orderId: payment.order_id ?? null, plan, cycle,
      paidPaise: Number(payment.amount), orderPaise: orderAmount, expectedPaise: want,
    });
    return;
  }
  const applied = await sql.begin(async (tx) => {
    // Lock the firm first, then look for this payment: a parallel delivery of
    // the same payment (any event id) waits here and then sees it as applied
    // (signup-hardening.md, F4).
    const [f] = await tx<Array<{ selected_plan: string | null; plan_status: string | null; renews_at: Date | null; free_plan: boolean | null; seats: number | null; munshi_seats: number | null }>>`
      select selected_plan, plan_status, renews_at, free_plan, seats, munshi_seats from firms where id = ${firmId}::uuid for update`;
    if (!f) return null;
    const [seen] = await tx<{ id: string }[]>`
      select id from billing_events where provider_ref = ${payment.id}
        and kind in ('subscription_active', 'renewed', 'plan_changed') limit 1`;
    if (seen) return null;
    const now = new Date();
    const active = f.plan_status === 'active' && !f.free_plan && !!f.renews_at && new Date(f.renews_at) > now;
    const same = active && f.selected_plan === plan && (f.seats ?? 1) === seats && (f.munshi_seats ?? 0) === munshi;
    const start = same ? new Date(f.renews_at!) : now;
    const end = addPeriod(start, cycle);
    await tx`
      update firms set
        plan_tier = ${PLANS[plan].tier}::firm_plan_tier,
        plan_status = 'active',
        free_plan = false,
        trial_ends_at = null,
        renews_at = ${end},
        billing_cycle = ${cycle},
        selected_plan = ${plan},
        mrr_inr = ${test ? 0 : v4 ? Math.round(want / 118 / (cycle === 'annual' ? 12 : 1)) : mrrFor(plan, cycle, munshi)},
        seats = ${seats},
        munshi_seats = ${munshi},
        credit_allowance = null,
        razorpay_subscription_id = null,
        -- Paying ends a free (complimentary) account (complimentary-accounts.md).
        complimentary_ended_at = case when complimentary then now() else complimentary_ended_at end,
        complimentary = false
      where id = ${firmId}::uuid`;
    // A paying owner who never finished /onboarding (e.g. paid from the
    // sign-in renew screen) gets in now instead of being sent to pay again (F1).
    await tx`update users set onboarded_at = now() where firm_id = ${firmId}::uuid and onboarded_at is null`;
    const kind: BillingEventKind = !active ? 'subscription_active' : same ? 'renewed' : 'plan_changed';
    await tx`
      insert into billing_events (firm_id, user_id, kind, plan, cycle, amount_inr, amount_paise, provider, provider_ref, webhook_id)
      values (${firmId}::uuid, ${userId}, ${kind}, ${plan}, ${cycle}, ${Math.round(want / 100)}, ${want}, ${simulated ? 'test' : 'razorpay'}, ${payment.id}, ${eventId})`;
    return { start, end };
  });
  if (simulated) {
    // No money moved: no GST invoice number is used up.
    if (applied) { invalidatePlanStatusCache(); invalidatePermissionsCache(); }
    return;
  }
  // The invoice is idempotent on the payment id: safe on a redelivery too.
  await subscriptionInvoiceService.issueForPayment({
    firmId, paymentId: payment.id, amountPaise: want, taxablePaise, subscriptionId: null,
    plan, cycle, seats, munshi, periodStart: applied?.start ?? null, periodEnd: applied?.end ?? null,
  });
  if (applied) {
    invalidatePlanStatusCache();
    invalidatePermissionsCache();
    // The lead moves to Paid (sales-pipeline.md). Never blocks the webhook.
    void salesHooks.firmChanged(firmId);
  }
}

async function grantBriefPack(eventId: string, payment: { id: string; amount?: unknown; order_id?: string }, notes: Record<string, unknown>, orderAmount: number): Promise<void> {
  const pack = notes.pack;
  const firmId = typeof notes.firm_id === 'string' ? notes.firm_id : null;
  if (!isBriefPack(pack) || !firmId) return; // not one of ours
  const test = notes.coupon === 'test'; // set only by our own checkout, on our own order
  // Orders from before pricing v5 carry no `pricing` note and the v4 GST-inclusive price.
  const v4 = !test && notes.pricing !== 'v5';
  // A v5 order is honoured at the price it was opened at: today's, or an earlier
  // v5 price (checkout opened before a price change, paid after it).
  const v5Price = [BRIEF_PACKS[pack].priceInr, ...PRIOR_V5_PACK_PRICES[pack]].find((inr) => withGstPaise(inr) === orderAmount);
  const want = test ? TEST_PRICE_PAISE : v4 ? V4_PACK_PRICES[pack] * 100 : v5Price ? withGstPaise(v5Price) : null;
  if (want === null || Number(payment.amount) !== want || orderAmount !== want) {
    // NOT granted, but held for review and the owner alerted (review item 23).
    // Expected: the price the order was opened at, else today's price.
    await recordPaymentMismatch({
      eventId, firmId, userId: typeof notes.user_id === 'string' ? notes.user_id : null,
      paymentId: payment.id, orderId: payment.order_id ?? null, plan: pack, cycle: 'one-time',
      paidPaise: Number(payment.amount), orderPaise: orderAmount,
      expectedPaise: want ?? withGstPaise(BRIEF_PACKS[pack].priceInr),
    });
    return;
  }
  const granted = await creditService.addGrant({
    firmId, source: 'topup', amount: BRIEF_PACKS[pack].credits, ref: `topup:${payment.id}`,
    expiresAt: new Date(Date.now() + BRIEF_PACK_DAYS * 86_400_000), note: pack,
  });
  await subscriptionInvoiceService.issueForPayment({
    firmId, paymentId: payment.id, amountPaise: want, subscriptionId: null,
    taxablePaise: test || v4 || !v5Price ? undefined : v5Price * 100,
    plan: pack, cycle: 'one-time', seats: 0, periodStart: null, periodEnd: null,
  });
  if (granted) {
    const userId = typeof notes.user_id === 'string' ? notes.user_id : null;
    await logEvent({ firmId, userId, kind: 'pack_bought', plan: pack, cycle: 'one-time', amountPaise: want, providerRef: payment.id, webhookId: eventId });
  }
}

/** A payment held for review (payment_mismatch) from the firm's latest
 *  checkout: newer than its last checkout_started and than any payment that
 *  went through, within 7 days. Null otherwise, or on any error (the billing
 *  page must never fail because of this). */
async function paymentUnderReview(firmId: string): Promise<{ at: string } | null> {
  const sql = db();
  if (!sql) return null;
  try {
    const [r] = await sql<{ created_at: Date }[]>`
      select m.created_at from billing_events m
      where m.firm_id = ${firmId}::uuid and m.kind = 'payment_mismatch' and m.created_at > now() - interval '7 days'
        and not exists (
          select 1 from billing_events o
          where o.firm_id = m.firm_id and o.created_at > m.created_at
            and o.kind in ('checkout_started', 'subscription_active', 'renewed', 'plan_changed', 'pack_bought'))
      order by m.created_at desc limit 1`;
    return r ? { at: new Date(r.created_at).toISOString() } : null;
  } catch (err) {
    logger.warn({ err, firmId }, 'billing state: payment review lookup failed');
    return null;
  }
}

export const billingService = {
  plans: billingPlans,

  async state(userId: string): Promise<BillingStateResponse> {
    const u = await loadUser(userId);
    const review = u.firm_id ? await paymentUnderReview(u.firm_id) : null;
    return {
      plans: billingPlans(),
      packs: briefPacks(),
      current: {
        planTier: u.plan_tier,
        planStatus: u.plan_status,
        freePlan: u.free_plan,
        trialEndsAt: u.trial_ends_at ? u.trial_ends_at.toISOString() : null,
        renewsAt: u.renews_at ? new Date(u.renews_at).toISOString() : null,
        billingCycle: u.billing_cycle,
        selectedPlan: u.selected_plan,
        // A custom (Enterprise) plan recorded by DifAi counts as paid, like a checkout.
        subscribed: u.plan_status === 'active' && !u.free_plan && (isPaidPlan(u.selected_plan) || u.selected_plan === 'enterprise'),
        seats: u.seats ?? 1,
        munshiSeats: u.munshi_seats ?? 0,
      },
      paymentsEnabled: paymentsEnabled(),
      canManage: OWNER_ROLES.has(u.role),
      ...(isTestPhoneAccount(u) ? { noPayment: true } : {}),
      paymentReview: review,
    };
  },

  /**
   * Creates a one-time Razorpay order for one period of the plan (price + 18%
   * GST) and returns the page that opens Razorpay Checkout for it. The plan's
   * advocate seats are fixed (1 / 3 / 8); any plan takes `munshi` clerk seats
   * (0-4). Nothing renews automatically (manual-renewal.md).
   */
  async startCheckout(userId: string, plan: PaidPlanId, cycle: BillingCycle, munshi = 0, coupon?: string): Promise<{ checkoutUrl: string }> {
    if (!isPaidPlan(plan)) throw new BadRequestError('Unknown plan.', { code: 'invalid_plan' });
    const wanted = PLANS[plan].seats;
    if (!Number.isInteger(munshi) || munshi < 0 || munshi > MUNSHI.max) {
      throw new BadRequestError(`Choose up to ${MUNSHI.max} Munshi seats.`, { code: 'invalid_munshi' });
    }
    const u = await loadUser(userId);
    if (!u.firm_id) throw new BadRequestError('Your account is not attached to a practice.');
    if (!OWNER_ROLES.has(u.role)) {
      throw new ForbiddenError('Only the account owner can change the plan.', { code: 'billing_owner_only' });
    }
    // A custom plan agreed with DifAi is changed by DifAi, never overwritten by a checkout.
    if (u.selected_plan === 'enterprise' && u.plan_status === 'active' && u.renews_at && new Date(u.renews_at) > new Date()) {
      throw new HttpError(409, 'Your practice is on a custom plan agreed with DifAi. Contact DifAi to change it.', { code: 'custom_plan_active' });
    }
    if (!paymentsEnabled()) {
      throw new HttpError(503, 'Online payment is not switched on yet. Please try again later.', { code: 'payments_disabled' });
    }
    // Members and pending invites must fit: advocates in advocate seats, and a
    // Munshi (Paralegal / Legal Secretary) in a Munshi seat or a spare advocate seat.
    const advocateMembers = u.members - u.munshi_members;
    if (advocateMembers > wanted || u.members > wanted + munshi) {
      const short = u.members - wanted;
      throw new BadRequestError(
        advocateMembers > wanted
          ? `${PLANS[plan].name} is for ${wanted === 1 ? 'one advocate' : `up to ${wanted} advocates`}, and your practice has ${advocateMembers} (with pending invitations). Choose a bigger plan, or remove members first.`
          : `Your practice has ${u.munshi_members} Munshi${u.munshi_members === 1 ? '' : 's'} (clerks). Add ${short} Munshi seat${short === 1 ? '' : 's'}, or remove members first.`,
        { code: 'seats_below_members' },
      );
    }
    // One payment buys one month or one year; nothing renews automatically
    // (owner, 2026-11-14). The plan is applied only by the signed
    // payment.captured webhook (applyPlanPayment).
    // The owner's test number never pays (owner 2026-12-25): same simulated
    // payment as the test code, no code needed.
    // Owner 2026-12-26: an email on BILLING_TEST_REAL_EMAILS with the test
    // code pays a real ₹1 through Razorpay instead (applied by the webhook).
    const realTest = !!coupon && !!u.email && env.razorpay.testRealEmails.includes(u.email.toLowerCase())
      && testCouponFor(u.email, coupon);
    const test = !realTest && (isTestPhoneAccount(u) || testCouponFor(u.email, coupon));
    if (test) {
      // Simulated test payment (owner, 2026-11-18): no Razorpay, no money, no
      // invoice. The plan is applied after TEST_PAYMENT_DELAY_MS by the same
      // code as a real payment. Lost if the API restarts in between; pay again.
      const ref = `test_${crypto.randomUUID()}`;
      const notes = { kind: 'plan', pricing: 'v5', firm_id: u.firm_id, user_id: u.user_id, plan, cycle, seats: String(wanted), munshi: String(munshi), coupon: 'test' };
      await logEvent({ firmId: u.firm_id, userId: u.user_id, kind: 'checkout_started', plan, cycle, amountPaise: 0, providerRef: ref });
      setTimeout(() => {
        applyPlanPayment(ref, { id: ref, amount: 0 }, notes, 0, true)
          .catch((err) => logger.error({ err, ref }, 'test payment: plan NOT applied'));
      }, TEST_PAYMENT_DELAY_MS).unref();
      return { checkoutUrl: `${env.webPublicBaseUrl.replace(/\/$/, '')}/app/billing?checkout=paid` };
    }
    const amount = realTest ? TEST_PRICE_PAISE : chargePaise(plan, cycle, munshi);
    const order = await razorpay<{ id: string }>('POST', '/orders', {
      amount,
      currency: 'INR',
      receipt: `plan-${crypto.randomUUID().slice(0, 30)}`,
      notes: {
        kind: 'plan', pricing: 'v5', firm_id: u.firm_id, user_id: u.user_id, plan, cycle, seats: String(wanted), munshi: String(munshi),
        ...(realTest ? { coupon: 'test' } : {}),
      },
    });
    await logEvent({
      firmId: u.firm_id, userId: u.user_id, kind: 'checkout_started', plan, cycle,
      amountPaise: amount, providerRef: order.id,
    });
    // Nurture v2: "payment pending" reminder if it is not paid (never for the ₹1 test order).
    if (!realTest) salesHooks.checkoutStarted(u.user_id, { orderId: order.id, planName: PLANS[plan].name, amountPaise: amount });
    return { checkoutUrl: `${env.webPublicBaseUrl.replace(/\/$/, '')}/api/billing/pay/${order.id}` };
  },

  /** A Brief Pack: a one-time Razorpay order for its exact price. Credits are
   *  granted only by the signed `payment.captured` webhook. Owner only. */
  async startPackCheckout(userId: string, pack: BriefPackId, coupon?: string): Promise<{ checkoutUrl: string }> {
    if (!isBriefPack(pack)) throw new BadRequestError('Unknown Brief Pack.', { code: 'invalid_pack' });
    const u = await loadUser(userId);
    if (!u.firm_id) throw new BadRequestError('Your account is not attached to a practice.');
    if (!OWNER_ROLES.has(u.role)) {
      throw new ForbiddenError('Only the account owner can buy Brief Packs.', { code: 'billing_owner_only' });
    }
    if (!paymentsEnabled()) {
      throw new HttpError(503, 'Online payment is not switched on yet. Please try again later.', { code: 'payments_disabled' });
    }
    const p = BRIEF_PACKS[pack];
    const test = testCouponFor(u.email, coupon);
    const order = await razorpay<{ id: string }>('POST', '/orders', {
      amount: test ? TEST_PRICE_PAISE : withGstPaise(p.priceInr),
      currency: 'INR',
      receipt: `pack-${crypto.randomUUID().slice(0, 30)}`,
      notes: { pricing: 'v5', firm_id: u.firm_id, user_id: u.user_id, pack, ...(test ? { coupon: 'test' } : {}) },
    });
    await logEvent({ firmId: u.firm_id, userId: u.user_id, kind: 'checkout_started', plan: pack, cycle: 'one-time', amountPaise: test ? TEST_PRICE_PAISE : withGstPaise(p.priceInr), providerRef: order.id });
    return { checkoutUrl: `${env.webPublicBaseUrl.replace(/\/$/, '')}/api/billing/pay/${order.id}` };
  },

  /** The firm whose invoices this user may see: only the account owner's. */
  async ownerFirmId(userId: string): Promise<string> {
    const u = await loadUser(userId);
    if (!u.firm_id || !OWNER_ROLES.has(u.role)) {
      throw new ForbiddenError('Only the account owner can see invoices.', { code: 'billing_owner_only' });
    }
    return u.firm_id;
  },

  /** Plan picked on the first sign-up step. */
  async recordSignup(userId: string, plan: BillingPlanId, cycle: BillingCycle | null): Promise<void> {
    const sql = db();
    if (!sql) return;
    const [u] = await sql<{ firm_id: string | null }[]>`select firm_id from users where id = ${userId}::uuid`;
    if (!u?.firm_id) return;
    await sql`update firms set selected_plan = ${plan}, billing_cycle = ${cycle} where id = ${u.firm_id}::uuid`;
    await logEvent({ firmId: u.firm_id, userId, kind: 'signup', plan, cycle });
    salesHooks.accountChanged(userId); // lead moves to Plan chosen (sales-pipeline.md)
  },

  /** The small page that opens Razorpay Checkout for a subscription (sub_…)
   *  or a Brief Pack order (order_…), then returns to the app. Null when the
   *  id is malformed or payments are off. */
  payPage(id: string): string | null {
    const isOrder = ORDER_ID.test(id);
    if ((!isOrder && !SUBSCRIPTION_ID.test(id)) || !paymentsEnabled()) return null;
    const base = env.webPublicBaseUrl.replace(/\/$/, '');
    const options = {
      key: env.razorpay.keyId,
      ...(isOrder ? { order_id: id } : { subscription_id: id }),
      name: 'DifAi',
      description: 'DifAi',
      callback_url: `${base}/api/billing/callback`,
      redirect: true,
      theme: { color: '#111111' },
    };
    // JSON in a <script> block: escape "<" so nothing can close the tag.
    const json = JSON.stringify(options).replace(/</g, '\\u003c');
    const back = JSON.stringify(`${base}/app/billing?checkout=cancelled`).replace(/</g, '\\u003c');
    return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>DifAi · Payment</title>
<style>body{font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;color:#111}</style></head>
<body><p id="m">Opening the secure payment page…</p>
<script src="https://checkout.razorpay.com/v1/checkout.js"></script>
<script>
var o = ${json};
o.modal = { ondismiss: function () { location.href = ${back}; } };
if (window.Razorpay) { new Razorpay(o).open(); }
else { document.getElementById('m').textContent = 'The payment page could not load. Please check your connection and try again.'; }
</script></body></html>`;
  },

  /** Where Razorpay Checkout returns after paying. The plan itself only
   *  changes on the webhook; this just picks the right message. */
  checkoutReturn(body: Record<string, unknown>): string {
    const base = `${env.webPublicBaseUrl.replace(/\/$/, '')}/app/billing?checkout=`;
    const paymentId = String(body.razorpay_payment_id ?? '');
    const orderId = String(body.razorpay_order_id ?? '');
    if (orderId) {
      // A Brief Pack order: signature = HMAC(order_id|payment_id).
      const s = String(body.razorpay_signature ?? '');
      if (!paymentId || !s || !env.razorpay.keySecret) return `${base}cancelled`;
      const want = crypto.createHmac('sha256', env.razorpay.keySecret).update(`${orderId}|${paymentId}`).digest('hex');
      return hexEqual(s, want) ? `${base}paid` : `${base}cancelled`;
    }
    const subId = String(body.razorpay_subscription_id ?? '');
    const sig = String(body.razorpay_signature ?? '');
    if (!paymentId || !subId || !sig || !env.razorpay.keySecret) return `${base}cancelled`;
    const expected = crypto.createHmac('sha256', env.razorpay.keySecret).update(`${paymentId}|${subId}`).digest('hex');
    return hexEqual(sig, expected) ? `${base}done` : `${base}cancelled`;
  },

  /** Razorpay webhook: X-Razorpay-Signature is the hex HMAC-SHA256 of the raw
   *  body with the webhook secret. Returns the event id (for idempotency). */
  verifyWebhook(rawBody: Buffer | undefined, headers: Record<string, string | string[] | undefined>): string {
    const secret = env.razorpay.webhookSecret;
    if (!secret) throw new HttpError(503, 'Billing webhook secret not configured');
    const sig = String(headers['x-razorpay-signature'] ?? '');
    const id = String(headers['x-razorpay-event-id'] ?? '');
    if (!rawBody || !sig || !id) {
      logger.warn({ hasBody: !!rawBody, hasSignature: !!sig, hasEventId: !!id }, 'razorpay webhook: missing signature parts');
      throw new UnauthorizedError('Missing webhook signature');
    }
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    if (!hexEqual(sig, expected)) {
      logger.warn({ eventId: id, bodyBytes: rawBody.length }, 'razorpay webhook: bad signature (check RAZORPAY_WEBHOOK_SECRET matches the dashboard)');
      throw new UnauthorizedError('Bad webhook signature');
    }
    return id;
  },

  async handleWebhook(eventId: string, event: { event?: string; payload?: Record<string, { entity?: Record<string, unknown> }> }): Promise<void> {
    const sql = db();
    if (!sql) return;
    const type = event.event ?? '';
    const sub = (event.payload?.subscription?.entity ?? {}) as RzpSubscription;
    const payment = (event.payload?.payment?.entity ?? {}) as Record<string, unknown>;
    const subscriptionId = sub.id ?? (typeof payment.subscription_id === 'string' ? payment.subscription_id : null);
    const notes = (sub.notes && !Array.isArray(sub.notes) ? sub.notes : {}) as Record<string, unknown>;
    const periodEnd = typeof sub.current_end === 'number' ? new Date(sub.current_end * 1000) : null;

    // A one-time order payment: a plan period or a Brief Pack. Old Autopay
    // subscription payments also send payment.captured; their orders carry
    // neither, so they are ignored here.
    if (type === 'payment.captured') {
      if (typeof payment.order_id === 'string' && ORDER_ID.test(payment.order_id) && typeof payment.id === 'string') {
        await handleOrderPayment(eventId, payment as { id: string; order_id: string; amount?: unknown });
      }
      return;
    }

    // Which firm: our notes first, else the stored subscription id.
    let firmId = typeof notes.firm_id === 'string' ? notes.firm_id : null;
    if (!firmId && subscriptionId) {
      const [f] = await sql<{ id: string }[]>`select id from firms where razorpay_subscription_id = ${subscriptionId} limit 1`;
      firmId = f?.id ?? null;
    }
    if (!firmId) {
      logger.warn({ type, subscriptionId }, 'razorpay webhook: no firm for event, skipping');
      return;
    }
    // What was bought: the Razorpay plan id maps back to plan, cycle and seats.
    let plan: PaidPlanId | null = null;
    let cycle: BillingCycle | null = null;
    let seats: number | null = null;
    let munshi = 0;
    if (sub.plan_id) {
      const [p] = await sql<{ plan: string; cycle: BillingCycle; seats: number; munshi_seats: number | null }[]>`
        select plan, cycle, seats, munshi_seats from razorpay_plans where razorpay_plan_id = ${sub.plan_id}`;
      // Subscriptions are no longer sold. A v4 one still charging applies as
      // the v5 plan it maps to; pre-v4 (solo / practice) is treated as unknown.
      if (p && (isPaidPlan(p.plan) || isV4Plan(p.plan))) {
        plan = isPaidPlan(p.plan) ? p.plan : v5PlanFor(p.plan, p.seats);
        cycle = p.cycle;
        seats = PLANS[plan].seats;
        munshi = p.munshi_seats ?? 0;
      }
    }
    const userId = typeof notes.user_id === 'string' ? notes.user_id : null;

    // Redelivery of an event we already handled: stop here.
    const [seen] = await sql<{ id: string }[]>`select id from billing_events where webhook_id = ${eventId}`;
    if (seen) return;

    const base = { firmId, userId, plan, cycle, providerRef: subscriptionId, webhookId: eventId };
    const sameSubscription = async () => {
      const [f] = await sql<{ razorpay_subscription_id: string | null }[]>`
        select razorpay_subscription_id from firms where id = ${firmId}::uuid`;
      return !!subscriptionId && f?.razorpay_subscription_id === subscriptionId;
    };

    const hadFreeLaunch = async () => {
      const [f] = await sql<{ free_launch: boolean | null }[]>`select free_launch from firms where id = ${firmId}::uuid`;
      return !!f?.free_launch;
    };

    switch (type) {
      case 'subscription.authenticated': {
        // A plan change is authorised: stop the old subscription at its period end.
        const replaces = typeof notes.replaces === 'string' ? notes.replaces : null;
        if (replaces && SUBSCRIPTION_ID.test(replaces) && replaces !== subscriptionId) {
          await razorpay('POST', `/subscriptions/${replaces}/cancel`, { cancel_at_cycle_end: 1 });
        }
        return;
      }
      case 'subscription.activated':
      case 'subscription.charged':
      case 'subscription.resumed': {
        if (!plan || !cycle || !seats) {
          logger.warn({ type, firmId, planId: sub.plan_id }, 'razorpay webhook: unknown plan, skipping');
          return;
        }
        // Two live subscriptions that are not a planned plan change (the owner
        // paid two checkouts): the newest one wins, the other is stopped now.
        // A late retry for the older one must never switch the firm back.
        const [cur] = await sql<{ razorpay_subscription_id: string | null }[]>`
          select razorpay_subscription_id from firms where id = ${firmId}::uuid`;
        const current = cur?.razorpay_subscription_id ?? null;
        if (current && subscriptionId && current !== subscriptionId && notes.replaces !== current) {
          const other = await razorpay<RzpSubscription & { created_at?: number }>('GET', `/subscriptions/${current}`);
          const otherLive = !['cancelled', 'completed', 'expired'].includes(String(other.status));
          if (otherLive && (other.created_at ?? 0) > (sub.created_at ?? 0)) {
            await cancelNow(subscriptionId, firmId);
            await logEvent({ ...base, kind: 'cancelled' });
            return;
          }
          if (otherLive) {
            await cancelNow(current, firmId);
            await logEvent({ ...base, providerRef: current, webhookId: null, kind: 'cancelled' });
          }
        }
        // A planned plan change has started: make sure the replaced subscription
        // can't charge again, even if its end-of-cycle cancel never took effect.
        const replaced = typeof notes.replaces === 'string' ? notes.replaces : null;
        if (type === 'subscription.activated' && replaced && SUBSCRIPTION_ID.test(replaced) && replaced !== subscriptionId) {
          try {
            await razorpay('POST', `/subscriptions/${replaced}/cancel`, { cancel_at_cycle_end: 0 });
          } catch { /* already cancelled at its cycle end: nothing to do */ }
        }
        await sql`
          update firms set
            plan_tier = ${PLANS[plan].tier}::firm_plan_tier,
            plan_status = 'active',
            free_plan = false,
            trial_ends_at = null,
            renews_at = ${periodEnd},
            billing_cycle = ${cycle},
            selected_plan = ${plan},
            mrr_inr = ${mrrFor(plan, cycle, munshi)},
            seats = ${seats},
            munshi_seats = ${munshi},
            razorpay_subscription_id = ${subscriptionId},
            razorpay_customer_id = coalesce(${sub.customer_id ?? null}, razorpay_customer_id),
            complimentary_ended_at = case when complimentary then now() else complimentary_ended_at end,
            complimentary = false
          where id = ${firmId}::uuid
        `;
        void salesHooks.firmChanged(firmId); // lead moves to Paid (sales-pipeline.md)
        // GST tax invoice for every successful charge (first and renewals). If it
        // throws, the webhook answers 500 and Razorpay redelivers: the plan update
        // above is safe to repeat and the invoice is idempotent on the payment id.
        if (type === 'subscription.charged' && typeof payment.id === 'string') {
          await subscriptionInvoiceService.issueForPayment({
            firmId, paymentId: payment.id, amountPaise: Number(payment.amount), subscriptionId,
            plan, cycle, seats, munshi,
            periodStart: typeof sub.current_start === 'number' ? new Date(sub.current_start * 1000) : null,
            periodEnd,
          });
        }
        // Razorpay sends `charged` for the first payment too, beside `activated`:
        // only a later charge is a renewal, else the first would count twice.
        if (type === 'subscription.charged' && (sub.paid_count ?? 0) <= 1) break;
        const kind: BillingEventKind = type === 'subscription.charged' ? 'renewed'
          : typeof notes.replaces === 'string' ? 'plan_changed' : 'subscription_active';
        await logEvent({ ...base, kind, amountPaise: chargePaise(plan, cycle, munshi) });
        break;
      }
      case 'subscription.pending':
      case 'subscription.halted': {
        if (await sameSubscription()) {
          await sql`update firms set plan_status = 'past_due' where id = ${firmId}::uuid`;
        }
        await logEvent({ ...base, kind: 'on_hold' });
        break;
      }
      case 'payment.failed':
        // A failed first payment leaves the firm on its free plan / trial.
        await logEvent({ ...base, kind: 'payment_failed' });
        break;
      case 'subscription.cancelled':
      case 'subscription.completed': {
        if (await sameSubscription()) {
          const ended = !periodEnd || periodEnd.getTime() <= Date.now() + 60 * 60 * 1000;
          if (!ended) {
            // Paid time is kept: access runs to the end of the period.
            await sql`update firms set renews_at = ${periodEnd} where id = ${firmId}::uuid`;
          } else if (plan && PLANS[plan].tier === 'Solo' && Date.now() < FREE_PLAN_ENDS_AT.getTime() && await hadFreeLaunch()) {
            // A lapsed one-advocate plan goes back to the free launch plan while
            // it lasts, only for accounts that were promised it (firms.free_launch).
            await sql`
              update firms set free_plan = true, plan_status = 'trial', trial_ends_at = ${FREE_PLAN_ENDS_AT},
                renews_at = null, mrr_inr = 0, selected_plan = 'free', razorpay_subscription_id = null
              where id = ${firmId}::uuid`;
          } else {
            await sql`update firms set plan_status = 'cancelled', mrr_inr = 0 where id = ${firmId}::uuid`;
          }
        }
        await logEvent({ ...base, kind: type === 'subscription.completed' ? 'expired' : 'cancelled' });
        break;
      }
      default:
        return;
    }
    invalidatePlanStatusCache();
    invalidatePermissionsCache();
  },

  // ---- Superadmin -----------------------------------------------------------

  async adminEvents(limit = 300): Promise<AdminBillingEvent[]> {
    const sql = db();
    if (!sql) return [];
    const rows = await sql<Array<{
      id: string; kind: BillingEventKind; plan: string | null; cycle: string | null; amount_inr: number | null;
      created_at: Date; firm_id: string; firm_name: string | null; user_id: string | null; user_name: string | null;
      email: string | null; phone: string | null; plan_tier: FirmPlanTier | null;
      plan_status: AdminBillingEvent['planStatus']; free_plan: boolean | null;
      amount_paise: string | number | null; expected_paise: string | number | null; note: string | null;
    }>>`
      select e.id, e.kind, e.plan, e.cycle, e.amount_inr, e.amount_paise, e.expected_paise, e.note, e.created_at, e.firm_id, f.name as firm_name,
             e.user_id, coalesce(u.name, o.name) as user_name, coalesce(u.email, o.email) as email,
             coalesce(u.phone, o.phone) as phone, f.plan_tier, f.plan_status, f.free_plan
      from billing_events e
      join firms f on f.id = e.firm_id
      left join users u on u.id = e.user_id
      left join lateral (
        select name, email, phone from users where firm_id = e.firm_id order by created_at limit 1
      ) o on true
      order by e.created_at desc
      limit ${limit}
    `;
    return rows.map((r) => ({
      id: r.id, kind: r.kind, plan: r.plan, cycle: r.cycle, amountInr: r.amount_inr,
      createdAt: r.created_at.toISOString(), firmId: r.firm_id, firmName: r.firm_name,
      userId: r.user_id, userName: r.user_name, email: r.email, phone: r.phone,
      planTier: r.plan_tier, planStatus: r.plan_status, freePlan: !!r.free_plan,
      amountPaise: r.amount_paise == null ? null : Number(r.amount_paise),
      expectedPaise: r.expected_paise == null ? null : Number(r.expected_paise),
      note: r.note,
    }));
  },

  async adminSummary(): Promise<AdminBillingSummary> {
    const sql = db();
    if (!sql) return { payingFirms: 0, mrrInr: 0, trialsEndingSoon: 0, abandonedCheckouts: 0, signupsByPlan: {} };
    // Same rule as the Overview's MRR (PAID_NOW): paid, still running, not a
    // free (complimentary) account. Before, plans that had run out (one-time
    // orders keep plan_status 'active' after renews_at) and ₹0 free accounts
    // were counted as paying, and Enterprise plans were left out.
    // Internal / test firms (lib/internal-accounts) are left out of every count.
    const real = internalFirm(sql, 'f');
    const [paying] = await sql<{ n: number; mrr: number }[]>`
      select count(*)::int n, coalesce(sum(f.mrr_inr), 0)::int mrr
      from firms f where ${paidNowReal(sql)}`;
    const [comp] = await sql<{ n: number }[]>`
      select count(*)::int n from firms f where ${sql.unsafe(FREE_NOW)} and not ${real}`;
    const [renewal] = await sql<{ due: number }[]>`
      select count(*)::int as due from firms f
      where ${paidNowReal(sql)} and f.renews_at <= now() + interval '7 days'`;
    const [ended] = await sql<{ n: number }[]>`
      select count(*)::int n from firms f
      where f.status = 'active' and f.plan_status = 'active' and not coalesce(f.free_plan, false) and not f.complimentary
        and coalesce(f.mrr_inr, 0) > 0 and f.renews_at <= now() and f.renews_at > now() - interval '30 days' and not ${real}`;
    const [trials] = await sql<{ n: number }[]>`
      select count(*)::int n from firms f
      where f.plan_status = 'trial' and not coalesce(f.free_plan, false)
        and f.trial_ends_at between now() and now() + interval '7 days' and not ${real}`;
    // The last 30 India days: the same window as Billing's default range and the Overview.
    const w = istLastDays(30);
    // One per firm that opened the payment page and is not paying now: the
    // Billing "Opened payment page" chip's rule over the same 30 days.
    const [abandoned] = await sql<{ n: number }[]>`
      select count(distinct e.firm_id)::int n
      from billing_events e join firms f on f.id = e.firm_id
      where e.kind = 'checkout_started' and e.created_at >= ${w.start} and e.created_at < ${w.end}
        and not (${sql.unsafe(PAID_NOW)}) and not f.complimentary and not ${real}`;
    const [review] = await sql<{ n: number }[]>`
      select count(*)::int n from billing_events e join firms f on f.id = e.firm_id
      where e.kind = 'payment_mismatch' and e.created_at > now() - interval '30 days' and not ${real}`;
    // The plan each sign-up of the last 30 India days picked (firms.selected_plan).
    // The one sign-up set (lib/signups), so the N here is the Overview "Sign-ups"
    // and the Billing "Sign-ups" chip. 'none' = no plan picked yet.
    const byPlan = await sql<{ plan: string | null; n: number }[]>`
      select s.selected_plan as plan, count(*)::int n from (${signupsIn(sql, w.start, w.end)}) s
      group by s.selected_plan`;
    return {
      payingFirms: paying?.n ?? 0,
      mrrInr: paying?.mrr ?? 0,
      trialsEndingSoon: trials?.n ?? 0,
      abandonedCheckouts: abandoned?.n ?? 0,
      paymentsToReview: review?.n ?? 0,
      signupsByPlan: Object.fromEntries(byPlan.map((r) => [r.plan ?? 'none', r.n])),
      complimentaryFirms: comp?.n ?? 0,
      renewalsDue: renewal?.due ?? 0,
      endedRecently: ended?.n ?? 0,
    };
  },
};
