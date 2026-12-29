/**
 * Admin numbers against real Postgres (build-docs/features/admin-accuracy.md):
 * one internal / test rule in every count, FREE_NOW, PAID_NOW-based renewals,
 * real-money payments only, the "contacted" repair in migration 0162, the
 * "Make free" fix (H47) and the renewal date kept by the plan form.
 *
 * Counts are global, so every check compares before / after seeding.
 */
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser } from '../../__tests__/integration-fixtures';
import { env } from '../../env';
import { FREE_PLAN_ENDS_AT } from '../../lib/free-plan';
import { parsePeriod } from '../../lib/analytics-period';
import { adminAnalyticsService } from '../admin-analytics.service';
import { adminBillingService } from '../admin-billing.service';
import { adminCommandService } from '../admin-command.service';
import { adminService } from '../admin.service';
import { internalUser } from '../../lib/internal-accounts';
import { billingService } from '../billing.service';
import { firm360Service } from '../firm360.service';
import { evaluatePlanState, getPlanState, invalidatePlanStatusCache } from '../plan-status.service';

const sql = () => getIntegrationSql();
const internalUserFrag = () => internalUser(sql() as never, 'u');
const DAY = 86_400_000;
const TEST_EMAIL = `tester-${Date.now()}@accuracy.test`;
const TEST_PHONE = '+919811100042';
let k = 0;
const uniq = () => `${Date.now()}-${++k}`;
const istToday = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

let admin: { id: string; email: string };
const saved = { billing: [...env.razorpay.testEmails], phones: [...env.signupTestPhones] };

beforeAll(async () => {
  env.razorpay.testEmails.push(TEST_EMAIL);
  env.signupTestPhones.push(TEST_PHONE);
  const a = await seedFirm('Accuracy admin firm', 'Firm');
  const u = await seedUser(a.id, { isSuperadmin: true });
  admin = { id: u.id, email: u.email };
});
afterAll(() => {
  env.razorpay.testEmails.splice(0, Infinity, ...saved.billing);
  env.signupTestPhones.splice(0, Infinity, ...saved.phones);
});

type Kind = 'real' | 'superadmin' | 'test_email' | 'test_phone' | 'demo' | 'marked';

/** A firm paying ₹699 a month now (renews in `renewsInDays`), owned by one user of the given kind. */
async function payingFirm(kind: Kind, renewsInDays = 20) {
  const f = await seedFirm(`Acc ${kind} ${uniq()}`, 'Solo');
  const u = await seedUser(f.id, { isSuperadmin: kind === 'superadmin', ...(kind === 'test_email' ? { email: TEST_EMAIL } : {}) });
  if (kind === 'test_phone') await sql()`update users set phone = ${TEST_PHONE} where id = ${u.id}::uuid`;
  await sql()`
    update firms set plan_status = 'active', selected_plan = 'advocate', mrr_inr = 699, free_plan = false,
      renews_at = now() + make_interval(days => ${renewsInDays}),
      is_demo = ${kind === 'demo'}, internal = ${kind === 'marked'}
    where id = ${f.id}::uuid`;
  return { firmId: f.id, userId: u.id };
}

async function payment(firmId: string, o: { provider?: string; paise?: number; kind?: string } = {}) {
  await sql()`
    insert into billing_events (firm_id, kind, plan, provider, provider_ref, amount_paise, amount_inr)
    values (${firmId}::uuid, ${o.kind ?? 'subscription_active'}, 'advocate', ${o.provider ?? 'razorpay'}, ${`pay_${uniq()}`},
            ${o.paise ?? 82_482}, ${Math.round((o.paise ?? 82_482) / 100)})`;
}

let seq = 900_000;
async function invoice(firmId: string, totalPaise: number) {
  const taxable = Math.round(totalPaise / 1.18);
  seq++;
  await sql()`
    insert into subscription_invoices (invoice_no, fy, seq, firm_id, razorpay_payment_id, plan, cycle, seats, buyer, seller,
      place_of_supply, sac, taxable_paise, igst_paise, total_paise)
    values (${`ACC/${seq}`}, 'ACC', ${seq}, ${firmId}::uuid, ${`pay_inv_${uniq()}`}, 'advocate', 'monthly', 1,
      ${sql().json({ name: 'Buyer' })}, ${sql().json({ name: 'DifAi' })}, '33-Tamil Nadu', '998314', ${taxable}, ${totalPaise - taxable}, ${totalPaise})`;
}

async function snapshot() {
  const today = istToday();
  const [stats, summary, biz, cc, analytics, activity] = await Promise.all([
    adminService.platformStats(),
    billingService.adminSummary(),
    firm360Service.overview(),
    adminCommandService.overview(),
    adminAnalyticsService.overview(parsePeriod({ from: today, to: today }, today)),
    adminBillingService.activity({ from: today, to: today }),
  ]);
  const bucket = (key: string) => cc.buckets.find((b) => b.key === key)!;
  return {
    firms: stats.firms.total, users: stats.users.total, mrr: stats.mrrInr, cases: stats.caseCount,
    paying: summary.payingFirms, billingMrr: summary.mrrInr, renewals: summary.renewalsDue ?? 0, comp: summary.complimentaryFirms ?? 0,
    bizMrr: biz.mrrInr, bizPaid: biz.planMix.reduce((n, p) => n + p.paidFirms, 0), bizComp: biz.complimentaryFirms ?? 0,
    bizInternal: biz.internalFirms ?? 0,
    ending: bucket('plans_ending').count, endingFree: bucket('plans_ending').extra?.count ?? 0, free: bucket('free_accounts').count,
    signups: analytics.kpis.signups.value, paid: analytics.kpis.paid.value, dau: analytics.kpis.dau.value,
    cohortPaid: analytics.funnel.find((s) => s.key === 'paid')!.count, cohort: analytics.funnel.find((s) => s.key === 'signed_up')!.count,
    ledgerPaid: activity.totals.counts.paid, collected: activity.totals.totalInr, leftOut: activity.totals.leftOut?.totalInr ?? 0,
    leadsTotal: cc.leads?.total ?? 0, uncontacted: bucket('leads_uncontacted').count, unpaid: cc.unpaidSignups?.total ?? 0,
  };
}

describe('one internal / test rule in every admin count', () => {
  it('superadmin, test email, test phone, demo and marked firms add nothing; a real firm and a free account count where they should', async () => {
    const before = await snapshot();

    const real = await payingFirm('real', 5); // renews in 5 days: "Renewal due" / "Plans ending"
    const internal = await Promise.all((['superadmin', 'test_email', 'test_phone', 'demo', 'marked'] as const).map((kind) => payingFirm(kind, 5)));
    for (const f of [real, ...internal]) {
      await payment(f.firmId);
      await invoice(f.firmId, 82_482);
    }
    // A ₹1 test-code payment and a simulated provider 'test' payment on a real, unpaid firm: not "paid".
    const tester = await seedFirm(`Acc tester ${uniq()}`, 'Solo');
    await seedUser(tester.id);
    await sql()`update firms set plan_status = 'trial' where id = ${tester.id}::uuid`;
    await payment(tester.id, { paise: 100 });
    await payment(tester.id, { provider: 'test', paise: 0 });
    // A free account (complimentary) given by DifAi to a real advocate, ending in 10 days.
    const comp = await seedFirm(`Acc free ${uniq()}`, 'Solo');
    await seedUser(comp.id);
    await sql()`
      update firms set plan_status = 'active', selected_plan = 'advocate', mrr_inr = 0, complimentary = true,
        complimentary_until = now() + interval '10 days', renews_at = now() + interval '10 days'
      where id = ${comp.id}::uuid`;
    // A ₹0 plan that is NOT a free account (the old Overview counted it as one).
    const zero = await seedFirm(`Acc zero ${uniq()}`, 'Solo');
    await seedUser(zero.id);
    await sql()`update firms set plan_status = 'active', selected_plan = 'advocate', mrr_inr = 0, renews_at = now() + interval '30 days' where id = ${zero.id}::uuid`;

    const after = await snapshot();
    const d = Object.fromEntries(Object.entries(after).map(([key, v]) => [key, v - before[key as keyof typeof before]]));
    expect(d).toMatchObject({
      firms: 4, users: 4,                 // real, tester, comp, zero
      mrr: 699, paying: 1, billingMrr: 699, bizMrr: 699, bizPaid: 1,
      renewals: 1, ending: 1,             // only the real paid plan
      comp: 1, bizComp: 1, free: 1,       // the free account; never the ₹0 plan
      endingFree: 1,                      // its own labelled line
      bizInternal: 5,
      signups: 3, cohort: 3,              // real, tester, zero (free account and internal left out)
      paid: 1, cohortPaid: 1,             // the real payment; not ₹1, not 'test', not internal
      ledgerPaid: 1,                      // ledger "Payment" step: same rule
    });
    // Collected = the real firm's invoice; the five internal invoices are reported apart.
    expect(d.collected).toBeCloseTo(824.82, 2);
    expect(d.leftOut).toBeCloseTo(5 * 824.82, 2);
    // The Firms list marks each internal firm and says why.
    const list = await adminService.listFirms();
    const byId = new Map(list.map((f) => [f.id, f]));
    expect(byId.get(real.firmId)).toMatchObject({ internal: false, payingNow: true });
    expect(internal.map((f) => byId.get(f.firmId)!.internalReason)).toEqual(['superadmin', 'test_list', 'test_list', 'demo', 'marked']);
    expect(byId.get(zero.id)).toMatchObject({ internal: false, payingNow: false });
    expect(byId.get(comp.id)).toMatchObject({ internal: false, payingNow: false });
  });

  it('leads linked to internal accounts are left out of lead counts and the call lists', async () => {
    const before = await snapshot();
    const sa = await payingFirm('superadmin');
    const realUnpaid = await seedFirm(`Acc unpaid ${uniq()}`, 'Solo');
    const ru = await seedUser(realUnpaid.id);
    await sql()`update firms set plan_status = 'trial' where id = ${realUnpaid.id}::uuid`;
    const old = new Date(Date.now() - 2 * DAY);
    await sql()`insert into crm_leads (name, phone, source, stage, user_id, created_at) values ('Owner test', ${`+9197${String(Date.now()).slice(-8)}`}, 'SIGNUP', 'NEW', ${sa.userId}::uuid, ${old})`;
    await sql()`insert into crm_leads (name, phone, source, stage, created_at) values ('Test phone', ${TEST_PHONE}, 'WHATSAPP', 'NEW', ${old}) on conflict (phone) do nothing`;
    await sql()`insert into crm_leads (name, phone, source, stage, user_id, created_at) values ('Real one', ${`+9196${String(Date.now()).slice(-8)}`}, 'SIGNUP', 'NEW', ${ru.id}::uuid, ${old})`;
    const after = await snapshot();
    expect(after.leadsTotal - before.leadsTotal).toBe(1);
    expect(after.uncontacted - before.uncontacted).toBe(1);
    expect(after.unpaid - before.unpaid).toBe(1); // the real unpaid sign-up; the superadmin firm never
  });

  it('PATCH internal: marking a firm takes it out of every number and is audited; unmarking puts it back', async () => {
    const f = await payingFirm('real');
    const before = await snapshot();
    const marked = await adminService.setInternal(f.firmId, true, admin);
    expect(marked).toMatchObject({ internal: true, internalMarked: true, internalReason: 'marked' });
    const mid = await snapshot();
    expect(mid.mrr - before.mrr).toBe(-699);
    expect(mid.firms - before.firms).toBe(-1);
    const [row] = await sql()<{ internal_marked_by: string; at: boolean }[]>`
      select internal_marked_by, internal_marked_at is not null as at from firms where id = ${f.firmId}::uuid`;
    expect(row).toEqual({ internal_marked_by: admin.id, at: true });
    const audits = await sql()<{ action: string; payload: unknown }[]>`
      select action, payload from audit_log where target_id = ${f.firmId} and action = 'firm.internal' order by created_at`;
    const payload = (p: unknown) => (typeof p === 'string' ? JSON.parse(p) : p) as { internal: boolean; before: boolean };
    expect(audits.map((a) => payload(a.payload))).toEqual([{ internal: true, before: false }]);
    await adminService.setInternal(f.firmId, false, admin);
    expect((await snapshot()).mrr).toBe(before.mrr);
  });

  it('"Matters" counts cases that are not deleted, in real customers\' firms', async () => {
    const before = (await adminService.platformStats()).caseCount;
    const real = await payingFirm('real');
    const demo = await payingFirm('demo');
    const add = (firmId: string) => sql()`
      insert into cases (firm_id, cnr, title, court, stage, client, status, type)
      values (${firmId}::uuid, ${`ACC${uniq()}`}, 'Matter', 'Court', 'Filing', 'Client', 'Active', 'Civil') returning id`;
    await add(real.firmId);
    const [gone] = await add(real.firmId);
    await sql()`update cases set deleted_at = now() where id = ${gone!.id}::uuid`;
    await add(demo.firmId);
    expect((await adminService.platformStats()).caseCount - before).toBe(1);
  });
});

describe('DifAi sales staff and firms with no users (admin polish)', () => {
  it('sales staff (sales_role, no firm) are internal: in no user, sign-up or activity count, but listed with their role', async () => {
    const before = await snapshot();
    const [rep] = await sql()<{ id: string }[]>`
      insert into users (firm_id, name, email, role, sales_role, password_hash, came_from)
      values (null, 'Sales Rep', ${`rep-${uniq()}@difai.test`}, 'Sales rep', 'rep', 'x', ${sql().json({ utm_source: 'meta', utm_medium: 'paid_social' })})
      returning id`;
    await sql()`insert into user_activity_days (user_id, day, platform) values (${rep!.id}::uuid, ${istToday()}::date, 'web')`;
    const after = await snapshot();
    expect(after.users).toBe(before.users);
    expect(after.signups).toBe(before.signups);
    expect(after.firms).toBe(before.firms);
    expect(after.dau).toBe(before.dau);
    const users = await adminService.listUsers({});
    expect(users.find((u) => u.id === rep!.id)).toMatchObject({ salesRole: 'rep', firmId: null, cameFromChannel: 'paid_social' });
    const [row] = await sql()<{ internal: boolean }[]>`
      select ${internalUserFrag()} as internal from users u where u.id = ${rep!.id}::uuid`;
    expect(row?.internal).toBe(true);
  });

  it('a firm with no users is "No users" on the list and left out of firm totals and the plan table', async () => {
    const before = await snapshot();
    const empty = await seedFirm(`Acc empty ${uniq()}`, 'Solo');
    await sql()`update firms set plan_status = 'trial' where id = ${empty.id}::uuid`;
    const after = await snapshot();
    expect(after.firms).toBe(before.firms);
    const [stats, biz] = await Promise.all([adminService.platformStats(), firm360Service.overview()]);
    expect(stats.noUserFirms).toBeGreaterThanOrEqual(1);
    expect(biz.noUserFirms).toBeGreaterThanOrEqual(1);
    const row = (await adminService.listFirms()).find((f) => f.id === empty.id)!;
    expect(row).toMatchObject({ customerStatus: 'no_users', customerStatusLabel: 'No users', userCount: 0, ownerEmail: null });
  });

  it('one status per firm on the list and the firm page: paying, free account with its short note, signed up not paid', async () => {
    const paying = await payingFirm('real', 20);
    const comp = await seedFirm(`Acc partner ${uniq()}`, 'Solo');
    const owner = await seedUser(comp.id, { name: 'Partner Owner' });
    await sql()`
      update firms set plan_status = 'active', selected_plan = 'advocate', mrr_inr = 0, complimentary = true,
        complimentary_note = 'Partner account', complimentary_until = now() + interval '90 days', renews_at = now() + interval '90 days'
      where id = ${comp.id}::uuid`;
    const unpaid = await seedFirm(`Acc unpaid ${uniq()}`, 'Solo');
    await seedUser(unpaid.id);
    await sql()`update firms set plan_status = 'trial', selected_plan = 'advocate', trial_ends_at = now() - interval '1 hour' where id = ${unpaid.id}::uuid`;
    const list = new Map((await adminService.listFirms()).map((f) => [f.id, f]));
    expect(list.get(paying.firmId)).toMatchObject({ customerStatus: 'paying', customerStatusLabel: 'Paying' });
    expect(list.get(paying.firmId)!.customerStatusUntil).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(list.get(comp.id)).toMatchObject({ customerStatus: 'free', customerStatusLabel: 'Free account · Partner account', ownerName: 'Partner Owner', ownerEmail: owner.email });
    expect(list.get(unpaid.id)).toMatchObject({ customerStatus: 'unpaid', customerStatusLabel: 'Signed up, not paid' });
    const detail = await adminService.getFirm(comp.id);
    expect(detail).toMatchObject({ customerStatus: 'free', customer: { complimentaryNote: 'Partner account', invoices: 0, nextRenewal: null } });
  });
});

describe('weekly sign-up funnel (activation)', () => {
  it('AI drafting counts as a first draft and as week-2 activity; a simulated test payment is not "paid"', async () => {
    const row = async () => (await firm360Service.activation()).weeks[0]!;
    const before = await row();
    const a = await seedFirm(`Acc act ${uniq()}`, 'Solo');
    const au = await seedUser(a.id);
    await sql()`insert into ai_token_usage (firm_id, user_id, feature, tokens_in, tokens_out) values (${a.id}::uuid, ${au.id}::uuid, 'drafting', 10, 10)`;
    const b = await seedFirm(`Acc sample ${uniq()}`, 'Solo');
    await seedUser(b.id);
    await payment(b.id, { provider: 'test', paise: 0 });
    const after = await row();
    expect(after.signedUp - before.signedUp).toBe(2);
    expect(after.firstDraft - before.firstDraft).toBe(1);
    expect(after.paid - before.paid).toBe(0);
  });
});

describe('"Make free" (H47) and the plan form', () => {
  it('a firm whose trial ended is unlocked by Make free', async () => {
    const f = await seedFirm(`Acc expired ${uniq()}`, 'Solo');
    const u = await seedUser(f.id);
    await sql()`update firms set plan_status = 'trial', free_plan = false, trial_ends_at = now() - interval '2 days' where id = ${f.id}::uuid`;
    invalidatePlanStatusCache();
    expect(evaluatePlanState(await getPlanState(u.id))).toMatchObject({ ok: false, reason: 'trial_expired' });
    await adminService.updatePlan(f.id, { freePlan: true }, admin);
    const [row] = await sql()<{ plan_status: string; trial_ends_at: Date; free_plan: boolean; free_launch: boolean }[]>`
      select plan_status, trial_ends_at, free_plan, free_launch from firms where id = ${f.id}::uuid`;
    expect(row).toMatchObject({ plan_status: 'trial', free_plan: true, free_launch: true });
    expect(row!.trial_ends_at.getTime()).toBe(FREE_PLAN_ENDS_AT.getTime());
    expect(evaluatePlanState(await getPlanState(u.id))).toEqual({ ok: true });
  });

  it('saving the plan form with the same renewal date leaves it as stored; a new date is saved as that day', async () => {
    const f = await payingFirm('real');
    // firms.renews_at is a date column (0003).
    await sql()`update firms set renews_at = '2027-01-18' where id = ${f.firmId}::uuid`;
    const read = async () => (await sql()<{ r: string }[]>`select renews_at::text as r from firms where id = ${f.firmId}::uuid`)[0]!.r;
    await adminService.updatePlan(f.firmId, { renewsAt: '2027-01-18', mrrInr: 699 }, admin);
    expect(await read()).toBe('2027-01-18');
    await adminService.updatePlan(f.firmId, { mrrInr: 699 }, admin); // the form now leaves an unchanged date out
    expect(await read()).toBe('2027-01-18');
    await adminService.updatePlan(f.firmId, { renewsAt: '2027-03-10' }, admin);
    expect(await read()).toBe('2027-03-10');
  });
});

describe('migration 0162', () => {
  const file = () => readFile(resolve(__dirname, '..', '..', '..', 'migrations', '0162_admin_accuracy.sql'), 'utf8');

  it('repairs last_contact_at to the latest call / message by a person, and is safe to run twice', async () => {
    const T = new Date(Date.now() - 3 * DAY);
    const mk = async (name: string, lastContact: Date | null, lastInbound: Date | null) => {
      const [l] = await sql()<{ id: string }[]>`
        insert into crm_leads (name, phone, source, stage, last_contact_at, last_inbound_at)
        values (${name}, ${`+9195${String(10_000_000 + Math.floor(Math.random() * 89_999_999)).slice(0, 8)}`}, 'WHATSAPP', 'NEW', ${lastContact}, ${lastInbound})
        returning id`;
      return l!.id;
    };
    const act = (leadId: string, type: string, title: string, at: Date, userId: string | null = admin.id) => sql()`
      insert into crm_activities (lead_id, user_id, type, title, created_at) values (${leadId}::uuid, ${userId}, ${type}, ${title}, ${at})`;

    // Wrote in, nobody replied: inbound had set last_contact_at → null.
    const wroteIn = await mk('Wrote in', T, T);
    // Called them (activity written 5 ms after last_contact_at): kept exactly as it is.
    const called = await mk('Called', new Date(T.getTime() - 5), null);
    await act(called, 'CALL', 'Call: Spoke to them', T);
    // A person messaged at T, then they wrote back later (which had overwritten last_contact_at) → T.
    const replied = await mk('Replied', new Date(T.getTime() + 2 * 3600_000), new Date(T.getTime() + 2 * 3600_000));
    await act(replied, 'MESSAGE', 'WhatsApp message sent', T);
    // Only a call that did not reach them, and an automated message → null.
    const noAnswer = await mk('No answer', T, T);
    await act(noAnswer, 'CALL', 'Call: No answer', T);
    await act(noAnswer, 'MESSAGE', 'Automated nudge', T, null);
    // Sent from a phone in a flow manual step (no user on the activity) → counts.
    const manual = await mk('Manual step', null, null);
    await act(manual, 'MESSAGE', 'WhatsApp sent from a phone (flow manual step)', T, null);

    const read = async (id: string) => (await sql()<{ c: Date | null }[]>`select last_contact_at as c from crm_leads where id = ${id}::uuid`)[0]!.c;
    await sql().unsafe(await file());
    expect(await read(wroteIn)).toBeNull();
    expect((await read(called))!.getTime()).toBe(T.getTime() - 5);
    expect((await read(replied))!.getTime()).toBe(T.getTime());
    expect(await read(noAnswer)).toBeNull();
    expect((await read(manual))!.getTime()).toBe(T.getTime());

    const snap = async () => sql()<{ id: string; c: Date | null; u: Date }[]>`select id, last_contact_at as c, updated_at as u from crm_leads order by id`;
    const once = await snap();
    await sql().unsafe(await file()); // idempotent: nothing left to change
    expect(await snap()).toEqual(once);
    const [cols] = await sql()<{ n: number }[]>`
      select count(*)::int as n from information_schema.columns
      where table_name = 'firms' and column_name in ('internal', 'internal_marked_by', 'internal_marked_at') and table_schema = current_schema()`;
    expect(cols!.n).toBe(3);
  });

  it('marks no firm internal by data', async () => {
    const f = await payingFirm('real');
    await sql().unsafe(await file());
    const [r] = await sql()<{ internal: boolean }[]>`select internal from firms where id = ${f.firmId}::uuid`;
    expect(r!.internal).toBe(false);
  });

  it('a ₹0 custom plan after an ended free account is a free account again (end mark cleared)', async () => {
    const f = await seedFirm(`Acc custom ${uniq()}`, 'Solo');
    await seedUser(f.id);
    await sql()`update firms set complimentary = true, complimentary_ended_at = now() - interval '1 day', complimentary_until = now() + interval '30 days' where id = ${f.id}::uuid`;
    await sql().unsafe(await file());
    const [r] = await sql()<{ ended: Date | null }[]>`select complimentary_ended_at as ended from firms where id = ${f.id}::uuid`;
    expect(r!.ended).toBeNull();
  });
});
