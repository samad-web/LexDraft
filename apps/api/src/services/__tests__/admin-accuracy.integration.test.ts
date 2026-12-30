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
import { internalDemo, internalLead, internalUser, realPlanPayment } from '../../lib/internal-accounts';
import { userLastActive, firmLastActive } from '../../lib/last-active';
import { leadNotContacted, personContactActivity } from '../../lib/sales/person-contact';
import { getBoard, listLeads, logContact, moveStage, setLeadInternal, syncDemoStatus } from '../sales/pipeline.service';
import { istLastDays } from '../../lib/signups';
import { demoRequestsService } from '../demo-requests.service';
import { auditNamesService } from '../audit-names.service';
import { billingService } from '../billing.service';
import { firm360Service } from '../firm360.service';
import { countPlansEnded } from '../../lib/plans-ended';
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
    // A free account (complimentary) DifAi made for a real advocate (given a minute after the
    // firm was made: lib/signups createdByDifai), ending in 10 days.
    const comp = await seedFirm(`Acc free ${uniq()}`, 'Solo');
    await seedUser(comp.id);
    await sql()`
      update firms set plan_status = 'active', selected_plan = 'advocate', mrr_inr = 0, complimentary = true,
        complimentary_granted_at = created_at + interval '1 minute',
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
    expect(list.get(unpaid.id)).toMatchObject({ customerStatus: 'unpaid', customerStatusLabel: 'Never paid' });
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

describe('"Leads nobody has contacted" (lib/sales/person-contact)', () => {
  const phone = () => `+9193${String(10_000_000 + Math.floor(Math.random() * 89_999_999)).slice(0, 8)}`;
  const lead = async (o: { stage?: string; ageHours?: number; lastContact?: Date | null; email?: string | null; userId?: string | null } = {}) => {
    const [l] = await sql()<{ id: string }[]>`
      insert into crm_leads (name, phone, email, source, stage, user_id, last_contact_at, created_at)
      values (${`NC ${uniq()}`}, ${phone()}, ${o.email ?? null}, 'WHATSAPP', ${o.stage ?? 'NEW'}, ${o.userId ?? null},
              ${o.lastContact ?? null}, ${new Date(Date.now() - (o.ageHours ?? 48) * 3600_000)})
      returning id`;
    return l!.id;
  };
  const counts = async () => {
    const cc = await adminCommandService.overview();
    return { bucket: cc.buckets.find((b) => b.key === 'leads_uncontacted')!.count, waiting: cc.responseTime?.waiting ?? 0 };
  };

  it('an open lead (PLAN_CHOSEN too) over 24 h old with no contact by a person; a no-answer call does not count', async () => {
    const before = await counts();
    const planChosen = await lead({ stage: 'PLAN_CHOSEN' });
    const noAnswer = await lead();
    await logContact(noAnswer, '', admin.id, { outcome: 'no_answer' });
    const spoke = await lead();
    await logContact(spoke, '', admin.id, { outcome: 'spoke' });
    const young = await lead({ ageHours: 2 });
    const lost = await lead({ stage: 'LOST' });
    const after = await counts();
    expect(after.bucket - before.bucket).toBe(2); // PLAN_CHOSEN and the no-answer call
    expect(after.waiting - before.waiting).toBe(2); // the response-time "waiting" is the same rule
    // The Leads list with ?contact=none shows the same leads.
    const list = await listLeads({ stage: 'all', contact: 'none', pageSize: 200 }, admin.id);
    const ids = new Set(list.leads.map((l) => l.id));
    expect([planChosen, noAnswer, spoke, young, lost].map((id) => ids.has(id))).toEqual([true, true, false, false, false]);
    // SQL rule and the person-contact helper, row by row.
    const rows = await sql()<{ id: string; nc: boolean }[]>`
      select l.id, ${leadNotContacted(sql() as never, 'l')} as nc from crm_leads l where l.id = any(${[planChosen, noAnswer, spoke, young, lost]}::uuid[])`;
    expect(new Map(rows.map((r) => [r.id, r.nc]))).toEqual(new Map([[planChosen, true], [noAnswer, true], [spoke, false], [young, false], [lost, false]]));
    const acts = await sql()<{ title: string; c: boolean }[]>`
      select a.title, ${personContactActivity(sql() as never, 'a')} as c from crm_activities a
      where a.lead_id = any(${[noAnswer, spoke]}::uuid[]) and a.type = 'CALL' order by a.title`;
    expect(acts).toEqual([{ title: 'Call: No answer', c: false }, { title: 'Call: Spoke to them', c: true }]);
  });
});

describe('internal leads and demo bookings', () => {
  const phone = () => `+9192${String(10_000_000 + Math.floor(Math.random() * 89_999_999)).slice(0, 8)}`;
  const lead = async (o: { email?: string | null; demoId?: string | null } = {}) => {
    const [l] = await sql()<{ id: string }[]>`
      insert into crm_leads (name, phone, email, source, stage, demo_request_id, created_at)
      values (${`IL ${uniq()}`}, ${phone()}, ${o.email ?? null}, 'WHATSAPP', 'NEW', ${o.demoId ?? null}, ${new Date(Date.now() - 2 * DAY)})
      returning id`;
    return l!.id;
  };
  const demo = async (email: string) => {
    const [d] = await sql()<{ id: string }[]>`
      insert into demo_requests (name, email, demo_type, scheduled_at, status)
      values ('Demo person', ${email}, 'schedule', now() + interval '2 days', 'new') returning id`;
    return d!.id;
  };
  const flags = async (table: 'crm_leads' | 'demo_requests', ids: string[]) => {
    const rows = table === 'crm_leads'
      ? await sql()<{ id: string; i: boolean }[]>`select l.id, ${internalLead(sql() as never, 'l')} as i from crm_leads l where l.id = any(${ids}::uuid[])`
      : await sql()<{ id: string; i: boolean }[]>`select d.id, ${internalDemo(sql() as never, 'd')} as i from demo_requests d where d.id = any(${ids}::uuid[])`;
    const m = new Map(rows.map((r) => [r.id, r.i]));
    return ids.map((id) => m.get(id));
  };

  it('by company domain (difai.in, sirahdigital.in, sub-domains) and by the flag; a look-alike domain is not internal', async () => {
    const dReal = await demo(`client-${uniq()}@example.test`);
    const dCompany = await demo(`qa-${uniq()}@difai.in`);
    const dSirah = await demo(`ops-${uniq()}@mail.sirahdigital.in`);
    const dLookAlike = await demo(`x-${uniq()}@notdifai.in`);
    expect(await flags('demo_requests', [dReal, dCompany, dSirah, dLookAlike])).toEqual([false, true, true, false]);

    const lReal = await lead({ email: `client-${uniq()}@example.test` });
    const lCompany = await lead({ email: `Sales-${uniq()}@DifAi.in` });
    const lViaDemo = await lead({ demoId: dCompany });
    expect(await flags('crm_leads', [lReal, lCompany, lViaDemo])).toEqual([false, true, true]);

    // By the flag, audited, with the reason "marked"; unmarking puts it back.
    const before = await demoRequestsService.setInternal(dReal, true, admin);
    expect(before).toMatchObject({ internal: true, internalMarked: true, internalReason: 'marked' });
    await setLeadInternal(lReal, true, admin);
    expect(await flags('demo_requests', [dReal])).toEqual([true]);
    expect(await flags('crm_leads', [lReal])).toEqual([true]);
    const audits = await sql()<{ action: string; target_type: string }[]>`
      select action, target_type from audit_log where target_id = any(${[dReal, lReal]}::uuid[]) order by action`;
    expect(audits).toEqual([{ action: 'demo.internal', target_type: 'demo_request' }, { action: 'lead.internal', target_type: 'lead' }]);
    await demoRequestsService.setInternal(dReal, false, admin);
    await setLeadInternal(lReal, false, admin);
    expect(await flags('demo_requests', [dReal])).toEqual([false]);
    expect(await flags('crm_leads', [lReal])).toEqual([false]);
    // The admin list says why.
    const list = new Map((await demoRequestsService.list(500)).map((d) => [d.id, d]));
    expect(list.get(dCompany)).toMatchObject({ internal: true, internalMarked: false, internalReason: 'company_email' });
    expect(list.get(dReal)).toMatchObject({ internal: false, internalReason: null });
  });

  it('internal demo bookings add nothing to the "Demos" bucket or the analytics demo count', async () => {
    const today = istToday();
    const read = async () => {
      const [cc, an] = await Promise.all([
        adminCommandService.overview(),
        adminAnalyticsService.overview(parsePeriod({ from: today, to: today }, today)),
      ]);
      return { bucket: cc.buckets.find((b) => b.key === 'demos')!.count, demos: an.kpis.demos.value };
    };
    const before = await read();
    await demo(`qa-${uniq()}@difai.in`);
    const marked = await demo(`client-${uniq()}@example.test`);
    await sql()`update demo_requests set internal = true where id = ${marked}::uuid`;
    await demo(`client-${uniq()}@example.test`);
    const after = await read();
    expect(after.bucket - before.bucket).toBe(1);
    expect(after.demos - before.demos).toBe(1);
  });

  it('the board and the Leads list leave internal leads out of cards and counts unless "Show internal" is on', async () => {
    const boardNew = async (showInternal?: boolean) => (await getBoard({ showInternal })).find((c) => c.stage === 'NEW')!;
    const listOpen = (internal?: 'show') => listLeads({ stage: 'open', pageSize: 200, internal }, admin.id);
    const [b0, bi0, l0, li0] = await Promise.all([boardNew(), boardNew(true), listOpen(), listOpen('show')]);
    const real = await lead({ email: `client-${uniq()}@example.test` });
    const company = await lead({ email: `qa-${uniq()}@sirahdigital.in` });
    const marked = await lead();
    await setLeadInternal(marked, true, admin);
    const [b1, bi1, l1, li1] = await Promise.all([boardNew(), boardNew(true), listOpen(), listOpen('show')]);
    expect(b1.count - b0.count).toBe(1);
    expect(bi1.count - bi0.count).toBe(3);
    expect(l1.total - l0.total).toBe(1);
    expect(l1.counts.new - l0.counts.new).toBe(1);
    expect((l1.hiddenInternal ?? 0) - (l0.hiddenInternal ?? 0)).toBe(2);
    expect(li1.total - li0.total).toBe(3);
    expect(l1.leads.some((l) => l.id === company || l.id === marked)).toBe(false);
    expect(li1.leads.find((l) => l.id === company)).toMatchObject({ internal: true });
    expect(l1.leads.find((l) => l.id === real)?.internal).toBeFalsy(); // the badge field is only set on internal rows
  });
});

describe('real payment helper (lib/internal-accounts realPlanPayment)', () => {
  it('a plan payment with real money, by a real firm; never ₹1, provider "test", a top-up kind or an internal firm', async () => {
    const real = await payingFirm('real');
    const marked = await payingFirm('marked');
    await payment(real.firmId);                                   // real
    await payment(real.firmId, { paise: 100 });                   // ₹1 test code
    await payment(real.firmId, { provider: 'test', paise: 82_482 }); // simulated
    await payment(real.firmId, { kind: 'pack_bought' });          // not a plan payment
    await payment(real.firmId, { kind: 'renewed' });              // real renewal
    await payment(marked.firmId);                                 // internal firm
    const rows = await sql()<{ firm_id: string; kind: string; provider: string; amount_paise: number; real: boolean }[]>`
      select e.firm_id, e.kind, e.provider, e.amount_paise, ${realPlanPayment(sql() as never, 'e', 'f')} as real
      from billing_events e join firms f on f.id = e.firm_id
      where e.firm_id = any(${[real.firmId, marked.firmId]}::uuid[]) order by e.created_at, e.id`;
    const realOnes = rows.filter((r) => r.real);
    expect(realOnes.map((r) => [r.firm_id, r.kind, Number(r.amount_paise)])).toEqual([
      [real.firmId, 'subscription_active', 82_482], [real.firmId, 'renewed', 82_482],
    ]);
    expect(rows.length).toBe(6);
  });
});

describe('fix round 3: one sign-up set (lib/signups)', () => {
  it('a self sign-up given a free account later stays a sign-up; one DifAi made does not; Billing matches the Overview', async () => {
    const today = istToday();
    const read = async () => {
      const [a, ledger, summary] = await Promise.all([
        adminAnalyticsService.overview(parsePeriod({ from: today, to: today }, today)),
        adminBillingService.activity({ from: today, to: today, status: 'signup' }),
        billingService.adminSummary(),
      ]);
      const footer = Object.values(ledger.totals.signupsByPlan ?? {}).reduce((n, v) => n + v, 0);
      return { overview: a.kpis.signups.value, chip: ledger.totals.counts.signup, rows: ledger.items.length, footer,
        plan30: Object.values(summary.signupsByPlan).reduce((n, v) => n + v, 0) };
    };
    const before = await read();
    // Signed up themselves (twice through the sign-up steps), free account given later.
    const self = await seedFirm(`Acc self ${uniq()}`, 'Solo');
    const su = await seedUser(self.id);
    await sql()`insert into billing_events (firm_id, user_id, kind, plan, provider) values (${self.id}::uuid, ${su.id}::uuid, 'signup', 'advocate', 'razorpay'),
      (${self.id}::uuid, ${su.id}::uuid, 'signup', 'advocate', 'razorpay')`;
    await sql()`update firms set complimentary = true, complimentary_granted_at = now() + interval '1 hour', created_at = now() - interval '1 minute'
      where id = ${self.id}::uuid`;
    // Made by DifAi on the Free accounts page.
    const made = await seedFirm(`Acc made ${uniq()}`, 'Solo');
    await seedUser(made.id);
    await sql()`update firms set complimentary = true, complimentary_granted_at = created_at where id = ${made.id}::uuid`;
    // Made with the admin "Create firm" form (audited), no free account.
    const created = await seedFirm(`Acc created ${uniq()}`, 'Solo');
    await seedUser(created.id);
    await sql()`insert into audit_log (actor_user_id, actor_email, action, target_type, target_id) values (${admin.id}::uuid, ${admin.email}, 'firm.create', 'firm', ${created.id}::uuid)`;
    // A sign-up with no 'signup' billing event at all still counts, once.
    const quiet = await seedFirm(`Acc quiet ${uniq()}`, 'Solo');
    await seedUser(quiet.id);

    const after = await read();
    const d = Object.fromEntries(Object.entries(after).map(([key, v]) => [key, v - before[key as keyof typeof before]]));
    expect(d).toEqual({ overview: 2, chip: 2, rows: 2, footer: 2, plan30: 2 });
  });
});

describe('last active (lib/last-active)', () => {
  it('the latest of sign-in, AI use and an activity day; null when nothing is recorded', async () => {
    const f = await seedFirm(`Acc active ${uniq()}`, 'Solo');
    const seen = await seedUser(f.id);
    const ai = await seedUser(f.id);
    const day = await seedUser(f.id);
    const none = await seedUser(f.id);
    const t0 = new Date(Date.now() - 10 * DAY);
    const t1 = new Date(Date.now() - 3 * DAY);
    await sql()`update users set last_seen_at = ${t0} where id = any(${[seen.id, ai.id, day.id]}::uuid[])`;
    await sql()`update users set last_seen_at = null where id = ${none.id}::uuid`;
    await sql()`insert into ai_token_usage (firm_id, user_id, feature, tokens_in, tokens_out, created_at) values (${f.id}::uuid, ${ai.id}::uuid, 'drafting', 1, 1, ${t1})`;
    await sql()`insert into user_activity_days (user_id, day, platform) values (${day.id}::uuid, '2026-12-29', 'web')`;
    const rows = await sql()<{ id: string; at: Date | null }[]>`
      select u.id, ${userLastActive(sql() as never, 'u')} as at from users u where u.id = any(${[seen.id, ai.id, day.id, none.id]}::uuid[])`;
    const at = new Map(rows.map((r) => [r.id, r.at?.getTime() ?? null]));
    expect(at.get(seen.id)).toBe(t0.getTime());
    expect(at.get(ai.id)).toBe(t1.getTime());
    // An activity day is midnight IST of that day.
    expect(at.get(day.id)).toBe(Math.max(t0.getTime(), Date.parse('2026-12-28T18:30:00Z')));
    expect(at.get(none.id)).toBeNull();
    const [firm] = await sql()<{ at: Date }[]>`select ${firmLastActive(sql() as never, 'f')} as at from firms f where f.id = ${f.id}::uuid`;
    expect(firm!.at.getTime()).toBe(Math.max(t1.getTime(), Date.parse('2026-12-28T18:30:00Z')));
    // The Users list reads the same rule.
    const users = new Map((await adminService.listUsers({})).map((u) => [u.id, u]));
    expect(users.get(ai.id)?.lastActiveAt ? Date.parse(users.get(ai.id)!.lastActiveAt!) : null).toBe(t1.getTime());
    expect(users.get(none.id)?.lastActiveAt ?? null).toBeNull();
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

describe('audit names for a deleted lead (fix round 4 polish)', () => {
  it('names every row of a deleted lead from the name its added / deleted row saved', async () => {
    const [row] = await sql()<{ id: string }[]>`select gen_random_uuid()::text as id`;
    const leadId = row!.id;
    // Payloads are stored as JSON text inside jsonb on live, so the test uses that form.
    await sql()`insert into audit_log (actor_email, action, target_type, target_id, payload)
      values ('owner@difai.test', 'sales.lead.create', 'lead', ${leadId}::uuid, to_jsonb(${JSON.stringify({ name: 'ABC Deleted Lead' })}::text)),
             ('owner@difai.test', 'sales.stage', 'platform', ${leadId}::uuid, to_jsonb(${JSON.stringify({ stage: 'CONTACTED' })}::text)),
             ('owner@difai.test', 'sales.lead.delete', 'lead', ${leadId}::uuid, null)`;
    const rows = await auditNamesService.decorate([
      { id: 'a', actorUserId: null, actorEmail: 'owner@difai.test', action: 'sales.stage', targetType: 'platform', targetId: leadId, payload: { stage: 'CONTACTED' }, createdAt: new Date().toISOString() },
      { id: 'b', actorUserId: null, actorEmail: 'owner@difai.test', action: 'sales.lead.update', targetType: 'lead', targetId: leadId, payload: { fields: ['city'] }, createdAt: new Date().toISOString() },
    ] as never);
    expect(rows.map((r) => r.targetName)).toEqual(['ABC Deleted Lead', 'ABC Deleted Lead']);
  });
});

describe('review round 5', () => {
  const phone = () => `+9194${String(10_000_000 + Math.floor(Math.random() * 89_999_999)).slice(0, 8)}`;
  const lead = async (o: { stage?: string; ageHours?: number; firmId?: string | null; followUp?: Date | null; demoId?: string | null } = {}) => {
    const [l] = await sql()<{ id: string }[]>`
      insert into crm_leads (name, phone, source, stage, firm_id, next_follow_up_at, demo_request_id, created_at)
      values (${`R5 ${uniq()}`}, ${phone()}, 'WHATSAPP', ${o.stage ?? 'NEW'}, ${o.firmId ?? null}, ${o.followUp ?? null}, ${o.demoId ?? null},
              ${new Date(Date.now() - (o.ageHours ?? 48) * 3600_000)})
      returning id`;
    return l!.id;
  };
  const notContacted = async (ids: string[]) => {
    const rows = await sql()<{ id: string; nc: boolean }[]>`
      select l.id, ${leadNotContacted(sql() as never, 'l')} as nc from crm_leads l where l.id = any(${ids}::uuid[])`;
    const m = new Map(rows.map((r) => [r.id, r.nc]));
    return ids.map((id) => m.get(id));
  };
  let slot = 0;
  /** A unique booked time (demo_requests.scheduled_at is unique while booked), `hours` from now. */
  const at = (hours: number) => new Date(Date.now() + hours * 3600_000 + (++slot) * 1000);
  const demo = async (o: { email?: string; scheduledAt?: Date | null; submittedHoursAgo?: number; status?: string } = {}) => {
    const [d] = await sql()<{ id: string }[]>`
      insert into demo_requests (name, email, demo_type, scheduled_at, status, submitted_at)
      values ('R5 demo', ${o.email ?? `client-${uniq()}@example.test`}, ${o.scheduledAt ? 'schedule' : 'contact'}, ${o.scheduledAt ?? null},
              ${o.status ?? 'new'}, ${new Date(Date.now() - (o.submittedHoursAgo ?? 1) * 3600_000)})
      returning id`;
    return d!.id;
  };
  const bucket = async (key: string) => (await adminCommandService.overview()).buckets.find((b) => b.key === key)!;

  it('A: a person moving a lead to Contacted or later, or marking its demo contacted / done / won, is contact; automations are not', async () => {
    const byPerson = await lead();
    const byAutomation = await lead();
    const lostByPerson = await lead();
    const oldRow = await lead({ stage: 'QUALIFIED' });
    expect(await notContacted([byPerson, byAutomation, lostByPerson, oldRow])).toEqual([true, true, true, true]);

    await moveStage({ leadId: byPerson, to: 'DEMO_BOOKED', actorId: admin.id });
    await moveStage({ leadId: byAutomation, to: 'CONTACTED' });
    await moveStage({ leadId: lostByPerson, to: 'LOST', actorId: admin.id, lostReason: 'Not a lawyer' });
    // A stage change a person made before round 5 (no last_contact_at was set then): covered by the timeline row.
    await sql()`insert into crm_activities (lead_id, user_id, type, title) values (${oldRow}::uuid, ${admin.id}::uuid, 'STAGE_CHANGE', 'Stage New → Qualified')`;
    expect(await notContacted([byPerson, byAutomation, oldRow])).toEqual([false, true, false]);
    expect((await notContacted([lostByPerson]))[0]).toBe(false); // closed: out of the bucket anyway
    const [p] = await sql()<{ c: Date | null }[]>`select last_contact_at as c from crm_leads where id = ${byPerson}::uuid`;
    expect(p!.c).not.toBeNull();
    const [a] = await sql()<{ c: Date | null }[]>`select last_contact_at as c from crm_leads where id = ${byAutomation}::uuid`;
    expect(a!.c).toBeNull();

    // The linked demo request: contacted by a person → a timeline row with their id, last contact set.
    const d = await demo({ scheduledAt: at(48) });
    const viaDemo = await lead({ stage: 'DEMO_BOOKED', demoId: d });
    expect(await notContacted([viaDemo])).toEqual([true]);
    await syncDemoStatus(d, 'contacted', admin.id);
    expect(await notContacted([viaDemo])).toEqual([false]);
    const acts = await sql()<{ title: string; user_id: string | null }[]>`
      select title, user_id from crm_activities where lead_id = ${viaDemo}::uuid and type = 'SYSTEM'`;
    expect(acts).toEqual([{ title: 'Demo request set to Contacted', user_id: admin.id }]);
    // Lost / missed by a person, or any status by the system: not contact.
    const d2 = await demo({ scheduledAt: at(49) });
    const viaDemo2 = await lead({ stage: 'DEMO_BOOKED', demoId: d2 });
    await syncDemoStatus(d2, 'contacted', null);
    await syncDemoStatus(d2, 'lost', admin.id);
    expect(await notContacted([viaDemo2])).toEqual([true]);
  });

  it('A (5b): a contact-stage move undone within minutes (back to New) is a mis-click, not contact', async () => {
    const misclick = await lead();
    await moveStage({ leadId: misclick, to: 'QUALIFIED', actorId: admin.id });
    await moveStage({ leadId: misclick, to: 'NEW', actorId: admin.id });
    expect(await notContacted([misclick])).toEqual([true]);
    const [m] = await sql()<{ c: Date | null }[]>`select last_contact_at as c from crm_leads where id = ${misclick}::uuid`;
    expect(m!.c).toBeNull();
    // A real call before the mis-click still counts after it.
    const called = await lead();
    await logContact(called, 'Spoke to them', admin.id, { outcome: 'spoke' });
    await moveStage({ leadId: called, to: 'QUALIFIED', actorId: admin.id });
    await moveStage({ leadId: called, to: 'NEW', actorId: admin.id });
    expect(await notContacted([called])).toEqual([false]);
  });

  it('J: a demo status change by a person is audited demo.status with the status before, and names resolve', async () => {
    const d = await demo({ scheduledAt: at(50) });
    await demoRequestsService.setStatus(d, 'contacted', admin);
    const [row] = await sql()<{ action: string; target_type: string; payload: unknown }[]>`
      select action, target_type, payload from audit_log where target_id = ${d}::uuid and action = 'demo.status'`;
    // Payloads may be stored as JSON text inside jsonb (see the deleted-lead test above).
    const payload = typeof row!.payload === 'string' ? JSON.parse(row!.payload) : row!.payload;
    expect(row).toMatchObject({ action: 'demo.status', target_type: 'demo_request' });
    expect(payload).toMatchObject({ status: 'contacted', before: 'new' });
    const l = await lead();
    const named = await auditNamesService.decorate([
      { id: 'x', actorUserId: admin.id, actorEmail: admin.email, action: 'sales.contact.log', targetType: 'lead', targetId: l, payload: { outcome: 'spoke' }, createdAt: new Date().toISOString() },
      { id: 'y', actorUserId: admin.id, actorEmail: admin.email, action: 'demo.status', targetType: 'demo_request', targetId: d, payload: { status: 'contacted' }, createdAt: new Date().toISOString() },
    ] as never);
    expect(named[0]!.targetName).toMatch(/^R5 /);
    expect(named[1]!.targetName).toBe('R5 demo');
  });

  it('B: "Follow-ups due" and the Leads list ?followUp=due count the same leads (free accounts left out of both)', async () => {
    const count = async () => {
      const [b, list] = await Promise.all([bucket('followups_due'), listLeads({ followUp: 'due', pageSize: 200 }, admin.id)]);
      return { card: b.count, list: list.total };
    };
    const before = await count();
    const free = await seedFirm(`R5 free ${uniq()}`, 'Solo');
    await seedUser(free.id);
    await sql()`update firms set complimentary = true, complimentary_until = now() + interval '30 days' where id = ${free.id}::uuid`;
    await lead({ stage: 'QUALIFIED', followUp: new Date(Date.now() - 3600_000) });
    await lead({ stage: 'CONTACTED', followUp: new Date(Date.now() - 3600_000), firmId: free.id }); // free account: converted
    await lead({ stage: 'NEW', followUp: new Date(Date.now() + 3 * DAY) }); // later
    const after = await count();
    expect(after.card - before.card).toBe(1);
    expect(after.list - before.list).toBe(1);
    expect(after.card).toBe(after.list);
  });

  it('C: the Billing "Ended" tile and step 6 use one rule (a paid plan ran out, not renewed)', async () => {
    const w = istLastDays(30);
    const read = async () => {
      const [summary, act] = await Promise.all([billingService.adminSummary(), adminBillingService.activity({ from: w.from, to: w.to })]);
      return { tile: summary.endedRecently ?? 0, step: act.totals.plansEnded ?? 0 };
    };
    const before = await read();
    const ran = await payingFirm('real', -3); // renewal day 3 days ago, not renewed
    const cancelled = await payingFirm('real', -3);
    await sql()`update firms set plan_status = 'cancelled' where id = ${cancelled.firmId}::uuid`;
    await payingFirm('marked', -3); // internal
    await payingFirm('real', 10); // still paying
    const after = await read();
    expect(after.tile - before.tile).toBe(1);
    expect(after.step - before.step).toBe(1);
    expect(ran.firmId).toBeTruthy();
  });

  it('D: demos needing action: time passed with no outcome, or not scheduled after 24 h; internal and done ones left out', async () => {
    const before = (await bucket('demos_action')).count;
    const passed = await demo({ scheduledAt: at(-3), submittedHoursAgo: 72 });
    const unscheduled = await demo({ scheduledAt: null, submittedHoursAgo: 30 });
    await demo({ scheduledAt: null, submittedHoursAgo: 5 }); // too new
    await demo({ scheduledAt: at(-3), status: 'demoed' }); // outcome marked
    await demo({ scheduledAt: at(-3), email: `qa-${uniq()}@difai.in` }); // internal
    await demo({ scheduledAt: at(-0.5) }); // within the hour
    const b = await bucket('demos_action');
    expect(b.count - before).toBe(2);
    const list = new Map((await demoRequestsService.list(500)).map((d) => [d.id, d]));
    expect(list.get(passed)?.needsAction).toBe('time_passed');
    expect(list.get(unscheduled)?.needsAction).toBe('not_scheduled');
  });

  it('F: visitors and page views count prospects only; app and staff screens are counted apart', async () => {
    const today = istToday();
    const read = () => adminAnalyticsService.overview(parsePeriod({ from: today, to: today }, today));
    const before = await read();
    const sess = async (landing: string, views: string[]) => {
      const sid = `r5s-${uniq()}`;
      const vid = `r5v-${uniq()}`;
      await sql()`insert into web_sessions (sid, vid, channel, source, landing_path, platform, page_views)
        values (${sid}, ${vid}, 'direct', '(direct)', ${landing}, 'web', ${views.length})`;
      for (const v of views) await sql()`insert into web_events (sid, vid, type, path) values (${sid}, ${vid}, 'page_view', ${v})`;
    };
    await sess('/pricing', ['/pricing', '/']);
    await sess('/', ['/', '/app/dashboard']); // went on into the app: an existing user
    await sess('/admin', ['/admin']); // staff
    // 5b: the same device (vid) launched the app at "/" in one session and reached /app in another.
    const dev = `r5v-${uniq()}`;
    for (const [landing, views] of [['/', ['/']], ['/app/dashboard', ['/app/dashboard']]] as const) {
      const sid = `r5s-${uniq()}`;
      await sql()`insert into web_sessions (sid, vid, channel, source, landing_path, platform, page_views)
        values (${sid}, ${dev}, 'app', 'app', ${landing}, 'ios', ${views.length})`;
      for (const v of views) await sql()`insert into web_events (sid, vid, type, path) values (${sid}, ${dev}, 'page_view', ${v})`;
    }
    const after = await read();
    expect(after.kpis.visitors.value - before.kpis.visitors.value).toBe(1);
    expect(after.kpis.pageViews.value - before.kpis.pageViews.value).toBe(2);
    expect(after.appUse!.sessions - before.appUse!.sessions).toBe(2); // the /app session + the device's /app/dashboard session
    expect(after.appUse!.staffSessions - before.appUse!.staffSessions).toBe(1);
    // G: today's WAU / MAU windows start before activity tracking (29 Dec 2026) until late January.
    expect(after.activityPartial).toBeDefined();
  });

  it('K: "New errors (24 hours)" counts server faults; 403s are a second line', async () => {
    const before = await bucket('errors_24h');
    await sql()`insert into error_log (method, path, status, error_name, error_message) values
      ('GET', '/api/r5', 500, 'TypeError', ${`r5 boom ${uniq()}`}),
      ('GET', '/api/r5/forbidden', 403, 'ForbiddenError', 'No'),
      ('GET', '/api/r5/terms', 422, 'HttpError', 'Agree to the Terms')`;
    const after = await bucket('errors_24h');
    expect(after.count - before.count).toBe(1);
    expect((after.extra?.count ?? 0) - (before.extra?.count ?? 0)).toBe(1);
    expect(after.to).toBe('/admin/errors?hours=24&resolved=false&kind=faults');
  });

  it('M: "Payment not reflected" lists a real payment by a firm not counted as paying; 0 for normal cases', async () => {
    const before = (await bucket('payment_not_reflected')).count;
    const ok = await payingFirm('real', 25);
    await payment(ok.firmId);
    const ran = await payingFirm('real', -2); // paid earlier, plan ran its course
    await sql()`insert into billing_events (firm_id, kind, plan, provider, provider_ref, amount_paise, created_at)
      values (${ran.firmId}::uuid, 'subscription_active', 'advocate', 'razorpay', ${`pay_${uniq()}`}, 82482, now() - interval '32 days')`;
    const stuck = await payingFirm('real', 25);
    await sql()`update firms set mrr_inr = 0 where id = ${stuck.firmId}::uuid`; // the hook did not set the revenue
    await payment(stuck.firmId);
    const test = await payingFirm('real', 25);
    await sql()`update firms set plan_status = 'trial', mrr_inr = 0 where id = ${test.firmId}::uuid`;
    await payment(test.firmId, { paise: 100 }); // ₹1 test: not real money
    const internal = await payingFirm('marked', 25);
    await sql()`update firms set mrr_inr = 0 where id = ${internal.firmId}::uuid`;
    await payment(internal.firmId);
    const b = await bucket('payment_not_reflected');
    expect(b.count - before).toBe(1);
    expect(b.items.some((i) => i.to === `/admin/firms/${stuck.firmId}`)).toBe(true);
  });
});

describe('review round 5c: "Paid · plan not updated" is one status everywhere', () => {
  it('the Overview bucket, Billing focus, firm status, Plans ended and the Firms chips agree', async () => {
    const overviewBucket = async () => (await adminCommandService.overview()).buckets.find((b) => b.key === 'payment_not_reflected')!;
    const firmsBy = async () => {
      const firms = (await adminService.listFirms()).filter((f) => !f.internal);
      return {
        notApplied: firms.filter((f) => f.customerStatus === 'payment_not_applied').map((f) => f.id).sort(),
        planEnded: firms.filter((f) => f.customerStatus === 'plan_ended').length,
      };
    };
    const before = {
      bucket: (await overviewBucket()).count, firms: await firmsBy(),
      ended: await countPlansEnded(sql() as never, null, null), endedTile: (await billingService.adminSummary()).endedRecently ?? 0,
    };

    // Paid today, but the hook did not move renews_at forward (it passed 3 days ago).
    const stuck = await payingFirm('real', -3);
    await payment(stuck.firmId);
    // Control: the same plan ran out with no payment since: Plan ended, counted in Plans ended.
    const ended = await payingFirm('real', -3);

    const ov = await overviewBucket();
    const focus = await adminCommandService.bucket('payment_not_reflected');
    const firms = await firmsBy();
    const firm = await adminService.getFirm(stuck.firmId);

    // One firm more in the bucket; the Overview and Billing ?focus= list the same firms.
    expect(ov.count - before.bucket).toBe(1);
    expect(focus.count).toBe(ov.count);
    const focusIds = focus.items.map((i) => i.to!.replace('/admin/firms/', '')).sort();
    expect(focusIds).toContain(stuck.firmId);
    // The firm status (Firms list, chips, firm page) is the bucket, firm for firm.
    expect(firm!.customerStatus).toBe('payment_not_applied');
    expect(firm!.customerStatusLabel).toBe('Paid · plan not updated');
    expect(firms.notApplied).toEqual(focusIds);
    expect(firms.notApplied.length - before.firms.notApplied.length).toBe(1);
    // Not "Plan ended": only the control firm moved the Plan ended chip and the Plans ended counts.
    expect(firms.planEnded - before.firms.planEnded).toBe(1);
    expect((await adminService.getFirm(ended.firmId))!.customerStatus).toBe('plan_ended');
    expect((await countPlansEnded(sql() as never, null, null)) - before.ended).toBe(1);
    expect(((await billingService.adminSummary()).endedRecently ?? 0) - before.endedTile).toBe(1);
    // Not paying until the plan is fixed (PAID_NOW): MRR is honest.
    expect(firm!.payingNow).toBe(false);
    // Round 5d: the firm's billing timeline says the same, never "ended".
    const tl = await adminBillingService.firmTimeline(stuck.firmId);
    expect(tl.current).toMatch(/· Paid · plan not updated$/);
    expect(tl.items.some((i) => i.label === 'Plan ended (not renewed)')).toBe(false);
    expect(tl.items.at(-1)!.label).toBe('Paid · plan not updated: fix the plan on this page');
    expect((await adminBillingService.firmTimeline(ended.firmId)).items.some((i) => i.label === 'Plan ended (not renewed)')).toBe(true);
  });
});

describe('review round 5d', () => {
  const phone = () => `+9193${String(10_000_000 + Math.floor(Math.random() * 89_999_999)).slice(0, 8)}`;
  const lead = async (o: { stage?: string; followUp?: Date | null; internal?: boolean } = {}) => {
    const [l] = await sql()<{ id: string }[]>`
      insert into crm_leads (name, phone, source, stage, next_follow_up_at, internal, created_at)
      values (${`R5d ${uniq()}`}, ${phone()}, 'WHATSAPP', ${o.stage ?? 'NEW'}, ${o.followUp ?? null}, ${o.internal ?? false},
              now() - interval '48 hours')
      returning id`;
    return l!.id;
  };
  const notContacted = async (id: string) => {
    const [r] = await sql()<{ nc: boolean }[]>`select ${leadNotContacted(sql() as never, 'l')} as nc from crm_leads l where l.id = ${id}::uuid`;
    return r!.nc;
  };

  it('"internal hidden" on a filtered list counts only the internal leads that match the filter', async () => {
    const read = async () => {
      const [all, due] = await Promise.all([listLeads({ pageSize: 200 }, admin.id), listLeads({ followUp: 'due', pageSize: 200 }, admin.id)]);
      return { all: all.hiddenInternal ?? 0, due: due.hiddenInternal ?? 0, dueTotal: due.total };
    };
    const before = await read();
    await lead({ stage: 'QUALIFIED', internal: true }); // no follow-up: not in the due list
    await lead({ stage: 'QUALIFIED', internal: true, followUp: new Date(Date.now() - 3600_000) }); // due
    const after = await read();
    expect(after.all - before.all).toBe(2);
    expect(after.due - before.due).toBe(1);
    expect(after.dueTotal).toBe(before.dueTotal); // internal: never in the list itself
  });

  it('the follow-up chips count open leads only, so Overdue + Due today = Due (any stage filter)', async () => {
    const read = async () => {
      const [all, due] = await Promise.all([listLeads({ stage: 'all', pageSize: 200 }, admin.id), listLeads({ followUp: 'due', pageSize: 200 }, admin.id)]);
      return { overdue: all.counts.overdue, today: all.counts.today, due: due.total };
    };
    const before = await read();
    await lead({ stage: 'WON', followUp: new Date(Date.now() - 3600_000) }); // Paid customer, old date: not a follow-up due
    await lead({ stage: 'CONTACTED', followUp: new Date(Date.now() - 3600_000) });
    const after = await read();
    expect(after.overdue - before.overdue).toBe(1);
    expect(after.due - before.due).toBe(1);
    expect(after.overdue + after.today).toBe(after.due);
  });

  it('an automatic move back to New does not cancel a person\'s contact; a person\'s undo does', async () => {
    const auto = await lead();
    await moveStage({ leadId: auto, to: 'QUALIFIED', actorId: admin.id });
    await moveStage({ leadId: auto, to: 'NEW' }); // automation
    expect(await notContacted(auto)).toBe(false);
    const person = await lead();
    await moveStage({ leadId: person, to: 'QUALIFIED', actorId: admin.id });
    await moveStage({ leadId: person, to: 'NEW', actorId: admin.id });
    expect(await notContacted(person)).toBe(true);
  });

  it('visitors: a device\'s visits before it reached the app still count, later ones do not; app sessions never do', async () => {
    const today = istToday();
    const read = () => adminAnalyticsService.overview(parsePeriod({ from: today, to: today }, today));
    const before = await read();
    const sess = async (vid: string, platform: string, minutesAgo: number, views: string[]) => {
      const sid = `r5d-${uniq()}`;
      await sql()`insert into web_sessions (sid, vid, channel, source, landing_path, platform, page_views, started_at)
        values (${sid}, ${vid}, ${platform === 'web' ? 'paid_social' : 'app'}, 'meta', ${views[0]!}, ${platform}, ${views.length},
                now() - make_interval(mins => ${minutesAgo}))`;
      for (const v of views) await sql()`insert into web_events (sid, vid, type, path) values (${sid}, ${vid}, 'page_view', ${v})`;
    };
    const dev = `r5d-v-${uniq()}`;
    await sess(dev, 'web', 3, ['/', '/pricing']); // the ad visit before signing up: a prospect visit
    await sess(dev, 'web', 2, ['/app/dashboard']); // signed up and used the app
    await sess(dev, 'web', 1, ['/']); // came back to the website later: an existing user
    await sess(`r5d-v-${uniq()}`, 'ios', 1, ['/']); // opened the iPhone app: app use, not a website visit
    const after = await read();
    expect(after.kpis.visitors.value - before.kpis.visitors.value).toBe(1);
    expect(after.kpis.pageViews.value - before.kpis.pageViews.value).toBe(2);
  });
});
