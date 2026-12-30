// admin-command-center.md: GET /admin/command-center is superadmin-only, shapes
// every bucket with counts + deep links, and one broken table never breaks the rest.
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminCommandCenter } from '@lexdraft/types';

type Rows = Array<Record<string, unknown>>;
const state = vi.hoisted(() => ({
  enabled: true,
  /** First matching fragment wins; a function may throw to simulate a missing table. */
  answers: [] as Array<[string, Rows | (() => Rows)]>,
  queries: [] as string[],
  values: [] as unknown[][],
}));

vi.mock('../../db/client', () => ({
  db: () => {
    if (!state.enabled) return null;
    const sql = (strings: TemplateStringsArray | string, ...values: unknown[]) => {
      // sql('alias') = an identifier; nested sql`` fragments come back as values.
      if (typeof strings === 'string') return strings;
      const text = strings.join('?').replace(/\s+/g, ' ');
      state.queries.push(text);
      state.values.push(values);
      const hit = state.answers.find(([frag]) => text.includes(frag));
      if (!hit) return Promise.resolve([]);
      try {
        return Promise.resolve(typeof hit[1] === 'function' ? hit[1]() : hit[1]);
      } catch (err) {
        return Promise.reject(err);
      }
    };
    return Object.assign(sql, { json: (v: unknown) => v, unsafe: (v: string) => v });
  },
}));

import { adminCommandRouter } from '../admin-command.routes';
import { BUCKET_ORDER, ERRORS_24H_LINK, FORBIDDEN_24H_LINK, endOfTodayIst, groupSignupChannels, istDaysBetween, neverPaidSplit } from '../../services/admin-command.service';
import { istLastDays } from '../../lib/signups';
import { PAID_NOW } from '../../lib/paid-now';

let server: Server;
let base = '';
let who: 'superadmin' | 'user' | 'impersonating' | 'none' = 'superadmin';

beforeAll(() => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    if (who !== 'none') {
      (req as unknown as { user: unknown }).user = {
        id: '00000000-0000-4000-8000-000000000001', email: 'owner@difai.test',
        isSuperadmin: who !== 'user', ...(who === 'impersonating' ? { actAs: { userId: 'x' } } : {}),
      };
    }
    next();
  });
  app.use('/admin/command-center', adminCommandRouter);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/admin/command-center`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));
beforeEach(() => { state.enabled = true; state.answers = []; state.queries = []; state.values = []; who = 'superadmin'; });

const get = async () => {
  const res = await fetch(base);
  return { status: res.status, body: (await res.json()) as AdminCommandCenter & { error?: string } };
};
const bucket = (b: AdminCommandCenter, key: string) => b.buckets.find((x) => x.key === key)!;

describe('access', () => {
  it.each([['none', 401], ['user', 403], ['impersonating', 403]] as const)('%s → %i', async (w, code) => {
    who = w;
    expect((await get()).status).toBe(code);
  });
});

describe('buckets', () => {
  it('returns every bucket in the fixed order with counts, items and deep links', async () => {
    state.answers = [
      ['from crm_leads l where ? and not ? order by l.created_at asc limit 5', [
        { id: 'lead-1', name: 'Adv. Meera', source: 'DEMO', city: 'Chennai', created_at: new Date('2026-12-27T05:00:00Z'), total: 3 },
      ]],
      ['from billing_events e where e.kind in', [
        { id: 'ev-1', firm_id: 'firm-9', name: 'Rao Chambers', kind: 'payment_mismatch', amount_inr: 699, created_at: new Date('2026-12-28T10:00:00Z'), total: 1 },
      ]],
      ['group by e.error_name', [
        { id: 'e1', error_name: 'TypeError', message: 'x is undefined', n: 4, last_at: new Date('2026-12-29T08:00:00Z'), total: 6 },
      ]],
      ['order by f.complimentary_until asc nulls last', [
        { id: 'firm-c', name: 'Adv. GDR', selected_plan: 'advocate', custom_plan_name: null, until: new Date('2036-12-28T00:00:00Z'), total: 2 },
      ]],
    ];
    const { status, body } = await get();
    expect(status).toBe(200);
    expect(body.buckets.map((b) => b.key)).toEqual(BUCKET_ORDER);

    const leads = bucket(body, 'leads_uncontacted');
    // "See all" opens the leads list filtered to exactly these leads.
    expect(leads).toMatchObject({ count: 3, severity: 'urgent', to: '/admin/sales/leads?contact=none', label: 'Leads nobody has contacted' });
    expect(leads.items[0]).toMatchObject({ title: 'Adv. Meera', detail: 'Demo booking · Chennai', to: '/admin/sales?lead=lead-1' });

    const pay = bucket(body, 'payment_problems');
    expect(pay.items[0]).toMatchObject({ title: 'Rao Chambers', to: '/admin/firms/firm-9' });
    expect(pay.items[0]!.detail).toContain('Paid amount did not match');

    expect(bucket(body, 'errors_24h')).toMatchObject({ count: 6 });
    expect(bucket(body, 'errors_24h').items[0]!.detail).toBe('TypeError · 4 times');
    // Only real faults: 5xx, no status or a job error; 4xx messages to users are not errors.
    expect(state.queries.some((q) => q.includes("status >= 500 or coalesce(?.method, '') = 'JOB'"))).toBe(true);
    expect(bucket(body, 'errors_24h').hint).toContain('not counted');
    expect(bucket(body, 'free_accounts')).toMatchObject({ count: 2, to: '/admin/complimentary' });
    expect(bucket(body, 'demos')).toMatchObject({ count: 0, items: [] });
  });

  it('overdue follow-ups turn the bucket urgent and say how many', async () => {
    state.answers = [['from crm_leads l where l.next_follow_up_at is not null', [
      { id: 'l1', name: 'A', stage: 'QUALIFIED', next_follow_up_at: new Date(Date.now() - 3600_000), total: 2, overdue: 1 },
      { id: 'l2', name: 'B', stage: 'NEW', next_follow_up_at: new Date(Date.now() + 600_000), total: 2, overdue: 1 },
    ]]];
    const f = bucket((await get()).body, 'followups_due');
    expect(f.severity).toBe('urgent');
    expect(f.hint).toMatch(/1 overdue/);
    expect(f.items.map((i) => i.detail)).toEqual(['Overdue · Qualified', 'Due today · New']);
  });

  it('a missing table marks only that bucket unavailable', async () => {
    state.answers = [
      ['from crm_message_templates', () => { throw new Error('relation "crm_message_templates" does not exist'); }],
      ['from demo_requests d', [{ id: 'd1', name: 'Kumar', firm_name: 'K & Co', scheduled_at: new Date(), total: 1, today: 1 }]],
    ];
    const { status, body } = await get();
    expect(status).toBe(200);
    expect(bucket(body, 'templates_unapproved').unavailable).toBe(true);
    expect(bucket(body, 'demos')).toMatchObject({ count: 1, severity: 'today' });
    expect(bucket(body, 'demos').unavailable).toBeUndefined();
  });

  it('lead counts come back in board order with zeros filled in', async () => {
    state.answers = [
      ['select l.source, count(*)::int as n from crm_leads', [{ source: 'WHATSAPP', n: 5 }, { source: 'SIGNUP', n: 2 }]],
      ['select l.stage, count(*)::int as n', [{ stage: 'NEW', n: 4, value: 2796 }, { stage: 'WON', n: 1, value: 699 }]],
      ["filter (where l.stage <> 'DISQUALIFIED')", [{ total: 7, new7: 3 }]],
    ];
    const { body } = await get();
    expect(body.leads!.total).toBe(7);
    expect(body.leads!.bySource[0]).toEqual({ key: 'WHATSAPP', label: 'WhatsApp', count: 5 });
    expect(body.leads!.byStage[0]).toMatchObject({ key: 'NEW', label: 'New', count: 4, value: 2796 });
    expect(body.leads!.byStage.find((s) => s.key === 'CONTACTED')!.count).toBe(0);
    expect(body.leads!.byStage.some((s) => s.key === 'DISQUALIFIED')).toBe(false);
  });

  it('no database: every bucket unavailable, never a 500', async () => {
    state.enabled = false;
    const { status, body } = await get();
    expect(status).toBe(200);
    expect(body.buckets.every((b) => b.unavailable)).toBe(true);
    expect(body.leads).toBeNull();
  });
});

describe('signed up, not paid', () => {
  it('lists unpaid sign-ups with plan, checkout, days since, phone and lead link', async () => {
    const day = 86_400_000;
    const firm = { status: 'active', plan_status: 'trial', free_plan: false, complimentary: false, complimentary_until: null, complimentary_ended_at: null,
      complimentary_note: null, renews_at: null, mrr_inr: 0, trial_ends_at: null, owner_onboarded_at: null, payment_problem: false, user_count: 1, internal: false };
    state.answers = [['left join lateral (select u.id, u.name, u.email, u.phone from users u', [
      { ...firm, user_id: 'u1', firm_id: 'f1', name: 'Adv. Priya', email: 'p@x.in', phone: '+919800000001', selected_plan: 'advocate', custom_plan_name: null,
        created_at: new Date(Date.now() - 3 * day - 60_000), checkout_started: true, lead_id: 'lead-1', last_contact_at: null, not_contacted: true },
      { ...firm, user_id: 'u2', firm_id: 'f2', name: 'Kumar', email: 'k@x.in', phone: null, selected_plan: 'free', custom_plan_name: null,
        created_at: new Date(Date.now() - 1000), checkout_started: false, lead_id: null, last_contact_at: new Date(), not_contacted: false },
      // A real trial running: in "Not paid yet" (trial running).
      { ...firm, user_id: 'u3', firm_id: 'f3', name: 'Trial', email: 't@x.in', phone: null, selected_plan: 'chambers', custom_plan_name: null,
        trial_ends_at: new Date(Date.now() + 5 * day), owner_onboarded_at: new Date(Date.now() - 9 * day),
        created_at: new Date(Date.now() - 9 * day), checkout_started: false, lead_id: null, last_contact_at: null, not_contacted: false },
      // Not in it: a free account, an internal firm, a paying firm, a firm with no users.
      { ...firm, user_id: 'u4', firm_id: 'f4', name: 'Free', email: 'f@x.in', complimentary: true, plan_status: 'active', created_at: new Date(Date.now() - day) },
      { ...firm, user_id: 'u5', firm_id: 'f5', name: 'Internal', email: 'i@x.in', internal: true, created_at: new Date(Date.now() - day) },
      { ...firm, user_id: 'u6', firm_id: 'f6', name: 'Paying', email: 'pay@x.in', plan_status: 'active', mrr_inr: 699, renews_at: new Date(Date.now() + 20 * day), created_at: new Date(Date.now() - day) },
      { ...firm, user_id: null, firm_id: 'f7', name: null, email: null, user_count: 0, created_at: new Date(Date.now() - day) },
    ]]];
    const { body } = await get();
    expect(body.unpaidSignups).toMatchObject({ total: 3, uncontacted: 1, days: 90, byStatus: { unpaid: 2, trial: 1, trial_ended: 0, past_due: 0 },
      // Review round 5 (N): "never paid" split by how far they got.
      unpaidSplit: { checkout: 1, planNoCheckout: 0, noPlan: 1 } });
    expect(body.unpaidSignups!.items.map((i) => i.name)).toEqual(['Adv. Priya', 'Kumar', 'Trial']);
    expect(body.unpaidSignups!.items[0]).toMatchObject({ name: 'Adv. Priya', planPicked: 'Advocate', checkoutStarted: true, daysSince: 3, leadId: 'lead-1', lastContactAt: null, phone: '+919800000001' });
    expect(body.unpaidSignups!.items[1]).toMatchObject({ planPicked: null, checkoutStarted: false, daysSince: 0 });
    expect(body.buckets.some((b) => (b.key as string) === 'never_paid')).toBe(false);
  });

  it('lead response time: median hours, uncontacted and within-24h share of leads at least 24 h old', async () => {
    state.answers = [['percentile_cont(0.5)', [{ leads: 16, contacted: 4, median_hours: 30.26, within24: 2, aged24: 10 }]]];
    const { body } = await get();
    expect(body.responseTime).toEqual({ days: 90, leads: 16, contacted: 4, uncontacted: 12, medianHours: 30.3, within24hRate: 2 / 10, leadsOver24h: 10, waiting: 0 });
    // "Contacted" is the person-contact rule (lib/sales/person-contact): a call that reached them or a message by a person.
    expect(state.queries.some((q) => q.includes("type = 'CALL' and ?.title <> all(?::text[])"))).toBe(true);
  });

  it('plans ending: paid plans only; free accounts ending in 14 days are their own labelled line', async () => {
    state.answers = [
      ['f.renews_at <= now() + interval \'7 days\'', [
        { id: 'p1', name: 'Paid Firm', selected_plan: 'advocate', custom_plan_name: null, renews_at: new Date(Date.now() + 2 * 86_400_000), mrr: 699, total: 1 },
      ]],
      ["f.complimentary_until <= now() + interval '14 days'", [
        { id: 'c1', name: 'Free Firm', selected_plan: 'advocate', custom_plan_name: null, until: new Date(Date.now() + 10 * 86_400_000), total: 2 },
      ]],
    ];
    const b = bucket((await get()).body, 'plans_ending');
    expect(b.count).toBe(1);
    expect(b.items.map((i) => i.title)).toEqual(['Paid Firm']);
    expect(b.items[0]!.detail).toContain('₹699 a month');
    expect(b.extra).toMatchObject({ count: 2, label: expect.stringContaining('Free accounts ending in 14 days') });
    expect(b.extra!.items[0]).toMatchObject({ title: 'Free Firm', to: '/admin/firms/c1' });
  });

  it('every count leaves out internal / test accounts (the shared rule is in each query)', async () => {
    await get();
    const leadQueries = state.queries.filter((q) => q.includes('from crm_leads l'));
    expect(leadQueries.length).toBeGreaterThan(3);
    // Each lead query builds the shared lead rule (lib/internal-accounts) as a fragment.
    const leadRule = state.queries.filter((q) => q.includes('exists (select 1 from users ilu where ilu.id ='));
    // (readLeads builds it once for its three queries.)
    expect(leadRule.length).toBeGreaterThanOrEqual(leadQueries.length - 2);
    // Firm counts (plans ending, free accounts, payment problems, unpaid sign-ups) build the firm rule.
    expect(state.queries.filter((q) => q.includes('coalesce(?.internal, false) or coalesce(?.is_demo, false)')).length).toBeGreaterThanOrEqual(5);
  });

  it('no leads at all: zero, not an error', async () => {
    const { body } = await get();
    expect(body.responseTime).toMatchObject({ leads: 0, uncontacted: 0, medianHours: null, within24hRate: 0, leadsOver24h: 0 });
    expect(body.unpaidSignups).toEqual({ days: 90, total: 0, uncontacted: 0, items: [], byStatus: { unpaid: 0, trial: 0, trial_ended: 0, past_due: 0 },
      uncontactedLeads: 0, uncontactedOffList: { demoNoSignup: 0, noSignup: 0, signedUpNotListed: 0 },
      unpaidSplit: { checkout: 0, planNoCheckout: 0, noPlan: 0 } });
  });
});

describe('review round 5', () => {
  it('A: "Leads nobody has contacted" counts a person\'s own stage move or demo update as contact', async () => {
    await get();
    const q = state.queries.find((x) => x.includes('order by l.created_at asc limit 5'))!;
    // Built from the shared rule (lib/sales/person-contact leadPersonContacted): last_contact_at, or a person-contact row.
    expect(state.queries.some((x) => x.includes("type = 'STAGE_CHANGE' and ?.user_id is not null and ?.title like any(?::text[])"))).toBe(true);
    expect(state.queries.some((x) => x.includes("type = 'SYSTEM' and ?.user_id is not null and ?.title = any(?::text[])"))).toBe(true);
    expect(q).toBeTruthy();
  });

  it('B: "Follow-ups due → See all" opens the leads list filtered to due follow-ups', async () => {
    expect(bucket((await get()).body, 'followups_due').to).toBe('/admin/sales/leads?followUp=due');
  });

  it('D: demos needing action (time passed, no outcome; not scheduled after 24 h), internal left out', async () => {
    state.answers = [["x.reason = 'time_passed'", [
      { id: 'd1', name: 'Adv. Rao', firm_name: 'Rao & Co', scheduled_at: new Date('2026-12-29T05:00:00Z'), submitted_at: new Date('2026-12-27T05:00:00Z'), reason: 'time_passed', total: 3, passed: 2 },
      { id: 'd2', name: 'Kumar', firm_name: null, scheduled_at: null, submitted_at: new Date('2026-12-28T05:00:00Z'), reason: 'not_scheduled', total: 3, passed: 2 },
    ]]];
    const b = bucket((await get()).body, 'demos_action');
    expect(b).toMatchObject({ count: 3, label: 'Demos needing action', to: '/admin/demo-requests?action=1', severity: 'today' });
    expect(b.hint).toBe('2 with the time passed and no outcome, 1 not scheduled yet.');
    expect(b.items[0]).toMatchObject({ title: 'Adv. Rao', detail: 'Time passed: mark the outcome · Rao & Co', at: '2026-12-29T05:00:00.000Z' });
    expect(b.items[1]).toMatchObject({ detail: 'Not scheduled yet', at: '2026-12-28T05:00:00.000Z' });
    const q = state.queries.find((x) => x.includes("x.reason = 'time_passed'"))!;
    expect(q).toContain('from demo_requests d where not');
    expect(state.queries.some((x) => x.includes("status in ('new', 'contacted') then 'time_passed'"))).toBe(true);
  });

  it('K: errors open the Error log filtered like the count; 403s are a "+ N" second line', async () => {
    state.answers = [
      ['e.status = 403', [{ path: '/api/court/prep', n: 5, last_at: new Date('2026-12-30T04:00:00Z'), total: 7 }]],
      ['group by e.error_name', [{ id: 'e1', error_name: 'TypeError', message: 'boom', n: 2, last_at: new Date('2026-12-30T05:00:00Z'), total: 2 }]],
    ];
    const b = bucket((await get()).body, 'errors_24h');
    expect(b.count).toBe(2);
    expect(b.to).toBe(ERRORS_24H_LINK);
    expect(ERRORS_24H_LINK).toBe('/admin/errors?hours=24&resolved=false&kind=faults');
    expect(b.items[0]!.to).toBe(ERRORS_24H_LINK);
    expect(b.extra).toMatchObject({ count: 7, plus: true, to: FORBIDDEN_24H_LINK, label: expect.stringContaining('access denied (403)') });
    expect(b.extra!.items[0]).toMatchObject({ title: '/api/court/prep', detail: '5 times' });
  });

  it('K: no 403s → no second line', async () => {
    expect(bucket((await get()).body, 'errors_24h').extra).toBeUndefined();
  });

  it('L: rolling windows are India calendar days (payment problems 30, response time 90, not paid yet 90)', async () => {
    await get();
    const at = (frag: string) => state.values[state.queries.findIndex((q) => q.includes(frag))]!;
    const iso = (vals: unknown[]) => vals.filter((v): v is Date => v instanceof Date).map((d) => d.toISOString());
    expect(iso(at("e.kind in ('payment_failed', 'on_hold', 'payment_mismatch')"))).toContain(istLastDays(30).start.toISOString());
    expect(iso(at('percentile_cont(0.5)'))).toContain(istLastDays(90).start.toISOString());
    expect(iso(at('left join lateral (select u.id, u.name, u.email, u.phone from users u'))).toContain(istLastDays(90).start.toISOString());
  });

  it('M: "Payment not reflected" lists a real payment by a firm not counted as paying, urgent first', async () => {
    state.answers = [['pna.at as paid_at', [
      { id: 'f9', name: 'Iyer Chambers', paid_at: new Date('2026-12-28T06:00:00Z'), paise: 82482, mrr: 0, total: 1 },
    ]]];
    const { body } = await get();
    expect(body.buckets[0]!.key).toBe('payment_not_reflected');
    const b = bucket(body, 'payment_not_reflected');
    expect(b).toMatchObject({ count: 1, severity: 'urgent', to: '/admin/billing?focus=payment_not_reflected' });
    expect(b.items[0]).toMatchObject({ title: 'Iyer Chambers', to: '/admin/firms/f9', detail: '₹825 paid · not counted as paying (MRR ₹0)' });
    // One rule (lib/payment-not-applied, review round 5c), joined in as a fragment: real plan payments
    // (realPlanPayment) or real invoices (realInvoice), firms not PAID_NOW, internal left out.
    expect(state.queries.find((x) => x.includes('pna.at as paid_at'))).toContain('from firms f ?');
    const i = state.queries.findIndex((x) => x.includes('pna.at') && x.includes('and not (?)'));
    expect(i).toBeGreaterThanOrEqual(0);
    expect(state.values[i]).toContain(PAID_NOW);
    expect(state.queries.some((x) => x.includes('from subscription_invoices i'))).toBe(true);
    expect(state.queries.some((x) => x.includes('coalesce(?.total_paise, 0) > 100'))).toBe(true);
  });

  it('M: nothing to flag → 0', async () => {
    expect(bucket((await get()).body, 'payment_not_reflected')).toMatchObject({ count: 0, items: [] });
  });

  it('N: overdue sales tasks read "Late since <time>"', async () => {
    state.answers = [['from crm_tasks t left join crm_leads l', [
      { id: 't1', title: 'Call back', due_at: new Date(Date.now() - 3 * 3600_000), priority: 'HIGH', lead_id: 'l1', lead_name: 'Adv. Nair', total: 1 },
    ]]];
    const b = bucket((await get()).body, 'sales_tasks');
    expect(b.items[0]!.detail).toBe('Adv. Nair · High priority · Late since');
  });

  it('N: never paid split adds up', () => {
    expect(neverPaidSplit([
      { checkoutStarted: true, planPicked: true }, { checkoutStarted: false, planPicked: true }, { checkoutStarted: false, planPicked: false },
      { checkoutStarted: true, planPicked: false },
    ])).toEqual({ checkout: 2, planNoCheckout: 1, noPlan: 1 });
  });
});

describe('Meta ads spend', () => {
  const put = async (body: unknown) => {
    const res = await fetch(`${base}/meta-ads`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  };

  it('saves the daily spend in platform_settings and echoes it', async () => {
    state.answers = [['insert into platform_settings', [{ updated_at: new Date('2026-12-29T10:00:00Z') }]]];
    const r = await put({ dailyInr: 200, startedOn: '2026-12-20', endedOn: null });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ dailyInr: 200, startedOn: '2026-12-20', endedOn: null, updatedAt: '2026-12-29T10:00:00.000Z' });
    const i = state.queries.findIndex((q) => q.includes('insert into platform_settings'));
    expect(state.values[i]).toContain('meta_ads_spend');
  });

  it.each([
    [{ dailyInr: -1, startedOn: '2026-12-20', endedOn: null }],
    [{ dailyInr: 200, startedOn: '20-12-2026', endedOn: null }],
    [{ dailyInr: 200, startedOn: '2026-12-20', endedOn: '2026-12-01' }],
    [{ dailyInr: 200, startedOn: '2026-12-20', endedOn: null, extra: 1 }],
  ])('rejects %j', async (body) => {
    expect((await put(body)).status).toBe(400);
  });

  it('comes back on the overview', async () => {
    state.answers = [['select value, updated_at from platform_settings', [{ value: { dailyInr: 200, startedOn: '2026-12-20', endedOn: null }, updated_at: new Date('2026-12-29T00:00:00Z') }]]];
    expect((await get()).body.metaAds).toEqual({ dailyInr: 200, startedOn: '2026-12-20', endedOn: null, updatedAt: '2026-12-29T00:00:00.000Z' });
  });

  it('only a superadmin may change it', async () => {
    who = 'user';
    expect((await put({ dailyInr: 200, startedOn: '2026-12-20', endedOn: null })).status).toBe(403);
  });
});

describe('helpers', () => {
  it('days since sign-up are India calendar days', () => {
    // 23:50 IST on the 28th → 00:10 IST on the 29th: "Yesterday", though only 20 minutes apart.
    expect(istDaysBetween(new Date('2026-12-28T18:20:00Z'), new Date('2026-12-28T18:40:00Z'))).toBe(1);
    // 00:10 → 23:50 IST on the same day: today.
    expect(istDaysBetween(new Date('2026-12-28T18:40:00Z'), new Date('2026-12-29T18:20:00Z'))).toBe(0);
    expect(istDaysBetween(new Date('2026-12-20T06:00:00Z'), new Date('2026-12-29T06:00:00Z'))).toBe(9);
  });

  it('end of today is next midnight in India', () => {
    expect(endOfTodayIst(new Date('2026-12-29T10:00:00Z')).toISOString()).toBe('2026-12-29T18:30:00.000Z');
    // 20:00 UTC is already 01:30 on the 30th in India.
    expect(endOfTodayIst(new Date('2026-12-29T20:00:00Z')).toISOString()).toBe('2026-12-30T18:30:00.000Z');
  });

  it('groups sign-ups by channel and counts the unrecorded ones', () => {
    const g = groupSignupChannels([
      { came_from: { ref: 'www.google.com' } },
      { came_from: { ref: 'www.google.com' } },
      { came_from: { utm_source: 'instagram', utm_medium: 'paid' } },
      { came_from: { utm_source: 'whatsapp' } },
      { came_from: null },
    ], 30);
    expect(g).toMatchObject({ days: 30, total: 5, unknown: 1 });
    expect(g.rows[0]).toEqual({ channel: 'organic_search', label: 'Organic search', count: 2 });
    expect(g.rows.map((r) => r.channel).sort()).toEqual(['organic_search', 'paid_social', 'whatsapp']);
  });
});
