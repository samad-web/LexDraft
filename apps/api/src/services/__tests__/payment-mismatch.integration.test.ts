/**
 * Code review item 23: a captured Razorpay payment whose amount does not match
 * the order is still NOT applied, but it is no longer silent: one
 * payment_mismatch billing event (paid vs expected), one alert email, shown to
 * admins, and the buyer's billing state says "needs review". Real Postgres;
 * Razorpay REST (fetch), email, jobs and WhatsApp are stubbed.
 */
import { vi } from 'vitest';

vi.hoisted(() => {
  Object.assign(process.env, {
    RAZORPAY_KEY_ID: 'rzp_test_mismatch', RAZORPAY_KEY_SECRET: 'rzp-secret-mismatch', RAZORPAY_WEBHOOK_SECRET: 'whsec-mismatch',
    INVOICE_SELLER_LEGAL_NAME: 'Test Seller', INVOICE_SELLER_TRADE_NAME: 'TEST SELLER', INVOICE_SELLER_GSTIN: '33AAAAA0000A1Z5',
    INVOICE_SELLER_ADDRESS: 'Chennai, Tamil Nadu 600001', INVOICE_SAC: '998315', INVOICE_PREFIX: 'TST',
    WEB_PUBLIC_BASE_URL: 'https://difai.example',
  });
});
const mail = vi.hoisted(() => ({ sent: [] as Array<{ to: string; subject: string; body: string }>, fail: false }));
vi.mock('../email.service', () => ({
  emailService: {
    send: async (m: { to: string; subject: string; body: string }) => {
      if (mail.fail) throw new Error('smtp down');
      mail.sent.push(m);
      return true;
    },
    verify: async () => true,
  },
}));
// The test Postgres (PGlite) runs one session: background work that overlaps
// the test's own queries breaks it, so the fire-and-forget sales hook is stubbed.
vi.mock('../sales/pipeline.service', async (orig) => ({
  ...(await orig<object>()),
  salesHooks: { firmChanged: async () => undefined, accountChanged: () => undefined },
}));
vi.mock('../jobs.service', () => ({
  jobs: { enqueue: async () => 'job', register: () => undefined, start: async () => undefined },
}));
vi.mock('../whatsapp.service', () => ({
  whatsappService: { sendOtp: async () => undefined, sendTemplate: async () => undefined, sendDocument: async () => undefined },
}));

import crypto from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser } from '../../__tests__/integration-fixtures';
import { billingService, chargePaise } from '../billing.service';
import { withGstPaise } from '../../lib/plans';

const sql = () => getIntegrationSql();
let firmId: string;
let ownerId: string;
let order: { amount: number; notes: Record<string, unknown> };

beforeAll(async () => {
  // DifAi staff: the alert goes to active superadmins (no hard-coded address).
  const staff = await seedFirm('DifAi Staff', 'Solo');
  await seedUser(staff.id, { isSuperadmin: true, email: 'staff-alerts@mismatch.test' });
});

beforeEach(async () => {
  mail.sent = []; mail.fail = false;
  const f = await seedFirm('Mismatch Chambers', 'Solo');
  firmId = f.id;
  ownerId = (await seedUser(firmId, { role: 'Solo Advocate' })).id;
  await sql()`update firms set plan_status = 'trial', free_plan = false, selected_plan = 'advocate', renews_at = null,
    trial_ends_at = now() + interval '1 day' where id = ${firmId}::uuid`;
  // The checkout the buyer opened (the "needs review" state is tied to it).
  await sql()`insert into billing_events (firm_id, user_id, kind, plan, cycle, provider, provider_ref, created_at)
    values (${firmId}::uuid, ${ownerId}::uuid, 'checkout_started', 'advocate', 'monthly', 'razorpay', 'order_Mm0000001', now() - interval '2 minutes')`;
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (String(url).includes('/orders/')) return new Response(JSON.stringify({ id: 'order_Mm0000001', ...order }), { status: 200 });
    return new Response('{}', { status: 200 });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); });

const captured = (amount: number, paymentId: string) => ({
  event: 'payment.captured',
  payload: { payment: { entity: { id: paymentId, order_id: 'order_Mm0000001', amount, status: 'captured' } } },
});
const planOrder = () => ({ amount: chargePaise('advocate', 'monthly'), notes: { kind: 'plan', pricing: 'v5', firm_id: firmId, user_id: ownerId, plan: 'advocate', cycle: 'monthly', seats: '1', munshi: '0' } });
const packOrder = (amount: number) => ({ amount, notes: { pricing: 'v5', firm_id: firmId, user_id: ownerId, pack: 'pack_60' } });
const payId = () => `pay_${crypto.randomBytes(7).toString('hex')}`;
async function reviewRows() {
  return sql()<Array<{ kind: string; amount_paise: string; expected_paise: string; provider_ref: string; note: string; plan: string }>>`
    select kind, amount_paise, expected_paise, provider_ref, note, plan from billing_events
    where firm_id = ${firmId}::uuid and kind = 'payment_mismatch'`;
}
const firm = async () => (await sql()<Array<{ plan_status: string; selected_plan: string; renews_at: Date | null }>>`
  select plan_status, selected_plan, renews_at from firms where id = ${firmId}::uuid`)[0]!;

describe('a plan payment with the wrong amount', () => {
  it('is NOT applied, is recorded once with paid vs expected, and the owner is alerted once', async () => {
    order = planOrder();
    const pid = payId();
    await billingService.handleWebhook('evt_mm_plan_1', captured(100, pid));

    const f = await firm();
    expect(f.plan_status).toBe('trial'); // nothing granted
    expect(f.renews_at).toBeNull();
    const rows = await reviewRows();
    expect(rows).toHaveLength(1);
    expect(Number(rows[0]!.amount_paise)).toBe(100);
    expect(Number(rows[0]!.expected_paise)).toBe(chargePaise('advocate', 'monthly'));
    expect(rows[0]!.provider_ref).toBe(pid);
    expect(rows[0]!.note).toMatch(/Paid ₹1\.00/);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]!.to).toBe('staff-alerts@mismatch.test');
    expect(mail.sent[0]!.subject).toMatch(/needs review/);
    expect(mail.sent[0]!.body).toContain(pid);

    // Razorpay retries: same event id, then a new event id for the same payment.
    await billingService.handleWebhook('evt_mm_plan_1', captured(100, pid));
    await billingService.handleWebhook('evt_mm_plan_2', captured(100, pid));
    expect(await reviewRows()).toHaveLength(1);
    expect(mail.sent).toHaveLength(1);
    expect((await firm()).plan_status).toBe('trial');
  });

  it('an order whose amount was changed is held the same way', async () => {
    order = { ...planOrder(), amount: 100 };
    await billingService.handleWebhook('evt_mm_plan_3', captured(chargePaise('advocate', 'monthly'), payId()));
    expect((await firm()).plan_status).toBe('trial');
    expect(await reviewRows()).toHaveLength(1);
  });

  it('the buyer\'s billing state says "needs review"; a new checkout clears it', async () => {
    expect((await billingService.state(ownerId)).paymentReview).toBeNull();
    order = planOrder();
    await billingService.handleWebhook('evt_mm_plan_4', captured(100, payId()));
    const s = await billingService.state(ownerId);
    expect(s.paymentReview?.at).toEqual(expect.any(String));
    expect(s.current.subscribed).toBe(false);
    await sql()`insert into billing_events (firm_id, user_id, kind, provider, provider_ref)
      values (${firmId}::uuid, ${ownerId}::uuid, 'checkout_started', 'razorpay', 'order_Mm0000002')`;
    expect((await billingService.state(ownerId)).paymentReview).toBeNull();
  });

  it('a correct payment still applies the plan and records no review', async () => {
    order = planOrder();
    await billingService.handleWebhook('evt_mm_plan_ok', captured(chargePaise('advocate', 'monthly'), payId()));
    expect((await firm()).plan_status).toBe('active');
    expect(await reviewRows()).toHaveLength(0);
    expect(mail.sent).toHaveLength(0);
    expect((await billingService.state(ownerId)).paymentReview).toBeNull();
  });

  it('a failing alert email never fails the webhook (the review row is kept)', async () => {
    mail.fail = true;
    order = planOrder();
    await expect(billingService.handleWebhook('evt_mm_plan_5', captured(100, payId()))).resolves.toBeUndefined();
    expect(await reviewRows()).toHaveLength(1);
  });
});

describe('a Brief Pack payment with the wrong amount', () => {
  it('grants no credits, is recorded with the pack price as expected, and alerts once', async () => {
    order = packOrder(45000); // a v5 price we never charged
    const pid = payId();
    await billingService.handleWebhook('evt_mm_pack_1', captured(45000, pid));
    const [g] = await sql()<{ n: number }[]>`select count(*)::int n from credit_grants where firm_id = ${firmId}::uuid and source = 'topup'`;
    expect(g!.n).toBe(0);
    const rows = await reviewRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.plan).toBe('pack_60');
    expect(Number(rows[0]!.amount_paise)).toBe(45000);
    expect(Number(rows[0]!.expected_paise)).toBe(withGstPaise(389));
    expect(mail.sent).toHaveLength(1);
    await billingService.handleWebhook('evt_mm_pack_2', captured(45000, pid));
    expect(await reviewRows()).toHaveLength(1);
    expect(mail.sent).toHaveLength(1);
  });

  it('unchanged: an order opened at an earlier price and paid after a price change is granted at the order\'s price', async () => {
    order = packOrder(33630); // ₹285 + GST, an earlier pack_60 price
    await billingService.handleWebhook('evt_mm_pack_old', captured(33630, payId()));
    const [g] = await sql()<{ amount: string }[]>`select amount from credit_grants where firm_id = ${firmId}::uuid and source = 'topup'`;
    expect(Number(g!.amount)).toBe(60);
    expect(await reviewRows()).toHaveLength(0);
    expect(mail.sent).toHaveLength(0);
  });
});

describe('admins see it', () => {
  it('in the billing events (paid, expected, note) and the summary count', async () => {
    order = planOrder();
    await billingService.handleWebhook('evt_mm_admin', captured(100, payId()));
    const e = (await billingService.adminEvents()).find((x) => x.firmId === firmId && x.kind === 'payment_mismatch');
    expect(e).toBeDefined();
    expect(e!.amountPaise).toBe(100);
    expect(e!.expectedPaise).toBe(chargePaise('advocate', 'monthly'));
    expect(e!.note).toMatch(/Nothing was applied/);
    expect((await billingService.adminSummary()).paymentsToReview).toBeGreaterThanOrEqual(1);
  });

  it('a mismatch for a practice that does not exist records nothing and does not throw', async () => {
    order = { ...planOrder(), notes: { ...planOrder().notes, firm_id: crypto.randomUUID() } };
    await expect(billingService.handleWebhook('evt_mm_nofirm', captured(100, payId()))).resolves.toBeUndefined();
    expect(mail.sent).toHaveLength(0);
  });
});

describe('migration 0140', () => {
  it('is safe to re-run and accepts payment_mismatch, still refusing unknown kinds', async () => {
    const body = await readFile(resolve(__dirname, '..', '..', '..', 'migrations', '0140_payment_mismatch.sql'), 'utf8');
    await sql().unsafe(body);
    await sql().unsafe(body);
    await expect(sql()`insert into billing_events (firm_id, kind) values (${firmId}::uuid, 'not_a_kind')`).rejects.toThrow();
    await sql()`insert into billing_events (firm_id, kind, provider_ref) values (${firmId}::uuid, 'payment_mismatch', 'pay_manual_1')`;
    await expect(sql()`insert into billing_events (firm_id, kind, provider_ref) values (${firmId}::uuid, 'payment_mismatch', 'pay_manual_1')`).rejects.toThrow();
  });
});
