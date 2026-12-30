/**
 * WhatsApp nurture v2 engine against real Postgres (whatsapp-nurture-v2.md):
 * consent gate, send windows, marketing caps, onSendFail skip, exclusive
 * groups, stopOnTriggers, pause on reply, STOP split, the reply router (and
 * its replyRouter switch), the shared-number filter, v2 templates always sent
 * as their Wasi template, and the sign-up / checkout / missed-demo hooks.
 * Wasi, email and Razorpay are mocked: nothing is sent anywhere. Phone numbers
 * are dummies (+91000000xxxx), never real ones.
 */
import { vi } from 'vitest';

vi.hoisted(() => {
  Object.assign(process.env, {
    WEB_PUBLIC_BASE_URL: 'https://difai.example', WASI_WEBHOOK_SECRET: 'whsec-test',
    RAZORPAY_KEY_ID: 'rzp_test_nurture', RAZORPAY_KEY_SECRET: 'not-a-real-secret',
  });
});
const wa = vi.hoisted(() => ({
  calls: [] as Array<{ phone: string; msg: { type: string; body?: string; buttons?: string[]; template?: string; params?: Record<string, string> } }>,
  fail: null as string | null,
  consent: [] as Array<{ phone: string; status: string; method: string; note: string }>,
}));
vi.mock('../whatsapp.service', () => ({
  WindowClosedError: class extends Error {},
  whatsappService: {
    sendOtp: async () => null,
    sendTemplate: async () => undefined,
    sendSales: async (phone: string, msg: (typeof wa.calls)[number]['msg']) => {
      if (wa.fail) throw new Error(wa.fail);
      wa.calls.push({ phone, msg });
      return { id: `wasi-${wa.calls.length}`, wamid: `wamid.out.${wa.calls.length}.${Math.random()}` };
    },
    listTemplates: async () => [{ name: 'difai_tip', status: 'APPROVED', category: 'Marketing', language: 'en', body: 'Hi {{name}}', params: ['name'] }],
    setConsent: async (phone: string, status: string, method: string, note: string) => { wa.consent.push({ phone, status, method, note }); },
  },
}));
vi.mock('../email.service', () => ({ emailService: { send: async () => true } }));

import crypto from 'node:crypto';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FlowGraph, FlowSettings, SalesTrigger } from '@lexdraft/types';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser } from '../../__tests__/integration-fixtures';
import { fireTrigger } from '../sales/engine';
import { createFlow, updateSettings } from '../sales/admin.service';
import { sendManual, syncAccountOwner, syncCheckoutStarted, syncDemoStatus, syncWhatsappConsent } from '../sales/pipeline.service';
import { continueDueRuns, startFlow } from '../sales/flows.engine';
import { handleWasiEvent, priceReply, REPLIES } from '../sales/inbound.service';
import { askConsent, CONSENT_QUESTION, readSettings, sendToLead } from '../sales/messaging';
import { conditionContextFor, findLead } from '../sales/leads.repo';
import { DEMO_STATUSES } from '../demo-requests.service';
import { billingService } from '../billing.service';
import { dpdpService } from '../dpdp.service';
import { SkipError } from '../../lib/sales/consent';
import type { BriefPackId } from '@lexdraft/types';
import { BRIEF_PACKS } from '../../lib/plans';

const sql = () => getIntegrationSql();
const MIN = 60_000, HOUR = 3_600_000, DAY = 24 * HOUR;
const IST = 5.5 * HOUR;
/** The next `dow` (0 = Sunday) after today, at h:mm IST (from the real clock, also under fake timers). */
const REAL_NOW = Date.now();
const next = (dow: number, h: number, m = 0) => {
  const d = new Date(REAL_NOW + IST);
  let add = ((dow - d.getUTCDay() + 7) % 7) || 7;
  if (add < 2) add += 7; // at least a day ahead, so the date is clearly in the future
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + add, h, m) - IST);
};
const istDay = (d: Date) => new Date(d.getTime() + IST).toISOString().slice(0, 10);
const at = (d: Date) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(d); };
let n = 0;

async function lead(data: Record<string, unknown> = {}) {
  n++;
  const row = { name: 'Ravi Kumar', phone: `+91000000${String(n).padStart(4, '0')}`, source: 'MANUAL', stage: 'NEW', temperature: 'COLD', message_opt_in: true, ...data };
  const [r] = await sql()<{ id: string; phone: string }[]>`insert into crm_leads ${sql()(row as never, Object.keys(row) as never)} returning id, phone`;
  return r!;
}
const leadRow = async (id: string) => (await sql()<Record<string, unknown>[]>`select * from crm_leads where id = ${id}::uuid`)[0]!;
const outMsgs = async (leadId: string) => sql()<{ body: string; status: string; template_key: string | null; category: string | null }[]>`
  select body, status, template_key, category from crm_messages where lead_id = ${leadId}::uuid and direction = 'OUT' order by created_at, id`;
const runOf = async (leadId: string, flowId?: string) => (await sql()<{ id: string; status: string; current_node_id: string | null; next_run_at: Date | null; stop_reason: string | null }[]>`
  select id, status, current_node_id, next_run_at, stop_reason from wa_flow_runs
  where lead_id = ${leadId}::uuid and (${flowId ?? null}::uuid is null or flow_id = ${flowId ?? null}::uuid) order by started_at desc limit 1`)[0];
const steps = async (runId: string) => (await sql()<{ node_id: string; outcome: string; detail: string | null }[]>`
  select node_id, outcome, detail from wa_flow_steps where run_id = ${runId}::uuid order by created_at, id`);
const tasksOf = async (leadId: string) => sql()<{ title: string; priority: string }[]>`select title, priority from crm_tasks where lead_id = ${leadId}::uuid order by created_at`;
const setLive = async (live: boolean) => {
  await sql()`delete from platform_settings where key = 'sales'`;
  if (live) await sql()`insert into platform_settings (key, value) values ('sales', ${sql().json({ sendMode: 'live' } as never)})`;
};
/** The sales setting replyRouter (off by default: setLive clears the settings row). */
const setRouter = (mode: 'off' | 'tasks' | 'replies') => sql()`
  insert into platform_settings (key, value) values ('sales', ${sql().json({ replyRouter: mode } as never)})
  on conflict (key) do update set value = platform_settings.value || excluded.value`;
const waitFor = async (check: () => Promise<boolean>, ms = 4000) => {
  const until = Date.now() + ms;
  while (Date.now() < until) { if (await check()) return; await new Promise((r) => setTimeout(r, 50)); }
  throw new Error('timed out waiting');
};
/** A marketing message the lead got earlier, at `when`. */
const pastMarketing = (leadId: string, when: Date) => sql()`
  insert into crm_messages (lead_id, phone, direction, body, status, automated, category, created_at)
  values (${leadId}::uuid, '+910000000000', 'OUT', 'earlier tip', 'SENT', true, 'MARKETING', ${when})`;

type Step = { id: string; type: string; data: Record<string, unknown> };
async function flow(trigger: SalesTrigger | 'MANUAL', stepsIn: Step[], opts: { edges?: Array<[string, string, string]>; noChain?: string[]; settings?: Partial<FlowSettings>; name?: string; conditions?: unknown[] } = {}) {
  const nodes = [{ id: 'start', type: 'start', position: { x: 0, y: 0 }, data: { trigger, conditions: opts.conditions ?? [] } },
    ...stepsIn.map((s, i) => ({ ...s, position: { x: 0, y: (i + 1) * 100 } }))];
  const chain = ['start', ...stepsIn.map((s) => s.id)];
  const edges: FlowGraph['edges'] = [];
  for (let i = 0; i < chain.length - 1; i++) if (!opts.noChain?.includes(chain[i]!)) edges.push({ id: `e${i}`, source: chain[i]!, target: chain[i + 1]!, sourceHandle: 'next' });
  (opts.edges ?? []).forEach(([s, t, h], i) => edges.push({ id: `x${i}`, source: s, target: t, sourceHandle: h }));
  return createFlow({ name: opts.name ?? `Flow ${++n}`, graph: { nodes, edges } as FlowGraph, settings: opts.settings as never, active: true });
}
const msg = (id: string, templateKey: string, more: Record<string, unknown> = {}): Step => ({ id, type: 'message', data: { templateKey, buttons: [], ...more } });
const wait = (id: string, minutes: number): Step => ({ id, type: 'wait', data: { minutes } });

const inbound = (phone: string, text: string, extra: Record<string, unknown> = {}) => handleWasiEvent({
  event: 'message.received',
  data: { message_id: `wamid.${crypto.randomUUID()}`, contact: { wa_id: phone.replace('+', ''), name: 'Ravi Kumar' }, message: { body: text, sent_at: new Date().toISOString(), ...extra } },
});

beforeAll(async () => {
  const t = [
    ['mkt_tip', 'MARKETING', 'Hi {{name}}, a DifAi tip for {{court_language}} courts.', null, null],
    ['mkt_two', 'MARKETING', 'Hi {{name}}, another tip.', null, null],
    ['utl_note', 'UTILITY', 'Hi {{name}}, about your demo.', null, null],
    ['pending_tpl', 'MARKETING', 'Hi {{name}}, waiting for Meta.', 'difai_pending', 'pending'],
    ['pay_pending', 'UTILITY', 'Hi {{name}}, your {{plan_name}} payment of Rs {{amount}} is not finished.', null, null],
    ['missed_tpl', 'UTILITY', 'Hi {{name}}, we missed you at {{time}}.', null, null],
  ] as const;
  for (const [key, category, body, wasi, status] of t) {
    await sql()`insert into crm_message_templates (key, name, body, category, wasi_template, wasi_status) values (${key}, ${key}, ${body}, ${category}, ${wasi}, ${status})
      on conflict (key) do update set body = excluded.body, category = excluded.category, wasi_template = excluded.wasi_template, wasi_status = excluded.wasi_status`;
  }
  const f = await seedFirm('Sales admin firm v2', 'Firm');
  await seedUser(f.id, { isSuperadmin: true, role: 'Managing Partner', name: 'Asha Admin' });
});

beforeEach(async () => {
  wa.calls.length = 0;
  wa.consent.length = 0;
  wa.fail = null;
  vi.useRealTimers();
  await sql()`delete from automation_rules`;
  await sql()`delete from wa_flows`;
  await sql()`delete from crm_leads`;
  await sql()`delete from crm_messages`;
  await sql()`delete from crm_tasks`;
  await sql()`delete from crm_notifications`;
  await sql()`delete from demo_requests`;
  await sql()`delete from platform_settings where key = 'sales_skip_dates'`;
  await setLive(false);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

// =============================================================================
describe('consent gate', () => {
  it('automated marketing needs consent: the step is skipped and the flow goes on; utility still goes', async () => {
    at(next(1, 11));
    const f = await flow('MANUAL', [msg('m', 'mkt_tip', { onSendFail: 'skip' }), msg('u', 'utl_note')]);
    const l = await lead();
    await startFlow(f.id, l.id, { refKey: 'k' });
    const run = (await runOf(l.id))!;
    expect(run.status).toBe('COMPLETED');
    expect((await steps(run.id)).map((s) => s.outcome)).toEqual(['skipped: no_whatsapp_consent', 'stored (simulated)', ]);
    expect((await outMsgs(l.id)).map((m) => [m.template_key, m.category])).toEqual([['utl_note', 'UTILITY']]);
  });

  it('without onSendFail a message that may not go stops the run (not a failure, no alert); "stop promotions" blocks marketing too', async () => {
    at(next(1, 11));
    const f = await flow('MANUAL', [msg('m', 'mkt_tip'), msg('u', 'utl_note')]);
    const l = await lead({ whatsapp_consent_at: new Date(), marketing_opt_out_at: new Date() });
    await startFlow(f.id, l.id, { refKey: 'k' });
    const run = (await runOf(l.id))!;
    expect(run).toMatchObject({ status: 'STOPPED', stop_reason: 'Message not sent: The customer stopped promotions' });
    expect((await steps(run.id)).map((s) => s.outcome)).toEqual(['not sent: marketing_opt_out']);
    expect(await sql()`select 1 from crm_notifications where lead_id = ${l.id}::uuid`).toHaveLength(0);
  });

  it('with consent the marketing step goes, with the cleaned name and the court language', async () => {
    at(next(1, 11));
    const f = await flow('MANUAL', [msg('m', 'mkt_tip')]);
    const l = await lead({ name: 'ADV. PRIYA RAMAN', city: 'Madurai', whatsapp_consent_at: new Date() });
    await startFlow(f.id, l.id, { refKey: 'k' });
    expect((await outMsgs(l.id)).map((m) => [m.body, m.category])).toEqual([['Hi Priya, a DifAi tip for Tamil courts.', 'MARKETING']]);
  });

  it('a person sending by hand may write free text, but a MARKETING template needs consent there too', async () => {
    at(next(1, 11));
    const f = await seedFirm('Manual firm', 'Solo');
    const u = await seedUser(f.id, { isSuperadmin: true, role: 'Managing Partner' });
    const l = await lead();
    await expect(sendManual(l.id, { templateKey: 'mkt_tip' }, u.id)).rejects.toMatchObject({ code: 'no_whatsapp_consent' });
    expect((await sendManual(l.id, { text: 'Hello, how can we help?' }, u.id)).status).toBe('SIMULATED');
    await expect(sendToLead((await findLead(l.id))!, { templateKey: 'mkt_tip', automated: true })).rejects.toBeInstanceOf(SkipError);
    const ok = await lead({ whatsapp_consent_at: new Date() });
    expect((await sendManual(ok.id, { templateKey: 'mkt_tip' }, u.id)).status).toBe('SIMULATED');
    const stopped = await lead({ whatsapp_consent_at: new Date(), marketing_opt_out_at: new Date() });
    await expect(sendManual(stopped.id, { templateKey: 'mkt_tip' }, u.id)).rejects.toMatchObject({ code: 'marketing_opt_out' });
  });

  it('a person sending MARKETING by hand keeps to the caps and quiet hours; free text still goes', async () => {
    const f = await seedFirm('Manual caps firm', 'Solo');
    const u = await seedUser(f.id, { isSuperadmin: true, role: 'Managing Partner' });
    const l = await lead({ whatsapp_consent_at: new Date() });
    // An earlier marketing message the same IST day (the row time comes from the DB clock, so it is set here).
    await pastMarketing(l.id, next(2, 11));
    at(next(2, 15));
    await expect(sendManual(l.id, { templateKey: 'mkt_tip' }, u.id)).rejects.toMatchObject({ code: 'marketing_cap' });
    const night = await lead({ whatsapp_consent_at: new Date() });
    at(next(2, 22));
    await expect(sendManual(night.id, { templateKey: 'mkt_tip' }, u.id)).rejects.toMatchObject({ code: 'quiet_hours' });
    expect((await sendManual(night.id, { text: 'Hello, how can we help?' }, u.id)).status).toBe('SIMULATED');
    // A rule (automated + checkCap) keeps to quiet hours too.
    const ruled = await lead({ whatsapp_consent_at: new Date() });
    await expect(sendToLead((await findLead(ruled.id))!, { templateKey: 'mkt_tip', automated: true, checkCap: true })).rejects.toMatchObject({ reason: 'quiet_hours' });
  });

  it('outside the 24-hour window a template Meta has not approved is skipped', async () => {
    at(next(1, 11));
    // Approved when the flow was switched on (the switch-on check refuses a pending one), paused by Meta later.
    await sql()`update crm_message_templates set wasi_status = 'approved' where key = 'pending_tpl'`;
    const f = await flow('MANUAL', [msg('m', 'pending_tpl', { onSendFail: 'skip' }), msg('u', 'utl_note')]);
    await sql()`update crm_message_templates set wasi_status = 'pending' where key = 'pending_tpl'`;
    const l = await lead({ whatsapp_consent_at: new Date(), last_inbound_at: null });
    await startFlow(f.id, l.id, { refKey: 'k' });
    const run = (await runOf(l.id))!;
    expect((await steps(run.id)).map((s) => s.outcome)).toEqual(['skipped: template_not_approved', 'stored (simulated)']);
    // Inside the window the text goes as free text.
    const l2 = await lead({ whatsapp_consent_at: new Date(), last_inbound_at: new Date() });
    await startFlow(f.id, l2.id, { refKey: 'k2' });
    expect((await outMsgs(l2.id)).map((m) => m.template_key)).toEqual(['pending_tpl', 'utl_note']);
  });

  it('Wasi contact_opted_out is final; consent_required is a skip', async () => {
    at(next(1, 11));
    await setLive(true);
    await sql()`update crm_message_templates set wasi_template = 'difai_tip' where key = 'mkt_tip'`;
    try {
      const f = await flow('MANUAL', [msg('m', 'mkt_tip', { onSendFail: 'skip' })]);
      wa.fail = 'Wasi 403: {"error":{"code":"consent_required"}}';
      const a = await lead({ whatsapp_consent_at: new Date() });
      await startFlow(f.id, a.id, { refKey: 'k' });
      expect((await steps((await runOf(a.id))!.id))[0]!.outcome).toBe('skipped: consent_required');
      expect((await leadRow(a.id)).message_opt_in).toBe(true);
      wa.fail = 'Wasi 403: {"error":{"code":"contact_opted_out"}}';
      const b = await lead({ whatsapp_consent_at: new Date() });
      await startFlow(f.id, b.id, { refKey: 'k2' });
      expect((await leadRow(b.id)).message_opt_in).toBe(false);
    } finally {
      await sql()`update crm_message_templates set wasi_template = null where key = 'mkt_tip'`;
    }
  });

  it('a send error with onSendFail skip moves on; without it the run fails as before', async () => {
    at(next(1, 11));
    const skip = await flow('MANUAL', [msg('m', 'utl_note', { onSendFail: 'skip' }), msg('u', 'utl_note', { onSendFail: 'skip' })]);
    const stop = await flow('MANUAL', [msg('m', 'utl_note'), msg('u', 'utl_note')]);
    await setLive(true); // window closed and no Wasi template: cannot be sent
    const a = await lead();
    await startFlow(skip.id, a.id, { refKey: 'k' });
    expect((await steps((await runOf(a.id))!.id)).map((s) => s.outcome)).toEqual(['skipped: send failed', 'skipped: send failed']);
    const b = await lead();
    await startFlow(stop.id, b.id, { refKey: 'k' });
    expect((await runOf(b.id))!.status).toBe('FAILED');
  });
});

// =============================================================================
describe('send windows', () => {
  it('evening: a Monday 11:00 step waits for 19:00; skip dates move it to the next evening', async () => {
    const mon = next(1, 11);
    at(mon);
    const f = await flow('MANUAL', [msg('m', 'utl_note', { window: 'evening' })]);
    const l = await lead();
    await startFlow(f.id, l.id, { refKey: 'k' });
    let run = (await runOf(l.id))!;
    expect(run.next_run_at).toEqual(next(1, 19));
    expect((await steps(run.id)).at(-1)!.outcome).toBe('held for the evening window');
    // The owner adds that Monday as a skip date: the step moves to Tuesday 19:00.
    await sql()`insert into platform_settings (key, value) values ('sales_skip_dates', ${sql().json([istDay(mon)] as never)})`;
    at(next(1, 19));
    await continueDueRuns(next(1, 19));
    run = (await runOf(l.id))!;
    expect(run.next_run_at).toEqual(new Date(next(1, 19).getTime() + DAY));
    at(new Date(next(1, 19).getTime() + DAY));
    await continueDueRuns(new Date(next(1, 19).getTime() + DAY));
    expect((await runOf(l.id))!.status).toBe('COMPLETED');
    expect(await outMsgs(l.id)).toHaveLength(1);
  });

  it('evening never on Sunday; instant goes until 21:00 only; utility waits for 09:00; a reply is never held', async () => {
    at(next(0, 19, 30)); // Sunday
    const evening = await flow('MANUAL', [msg('m', 'utl_note', { window: 'evening' })]);
    const a = await lead();
    await startFlow(evening.id, a.id, { refKey: 'k' });
    expect((await runOf(a.id))!.next_run_at).toEqual(new Date(next(0, 19).getTime() + DAY));

    at(next(2, 20, 30));
    const instant = await flow('MANUAL', [msg('m', 'utl_note', { window: 'instant' })]);
    const b0 = await lead();
    await startFlow(instant.id, b0.id, { refKey: 'k' });
    expect(await outMsgs(b0.id)).toHaveLength(1);

    at(next(2, 23));
    const b = await lead();
    await startFlow(instant.id, b.id, { refKey: 'k-late' });
    expect(await outMsgs(b.id)).toHaveLength(0); // no marketing (or anything 'instant') after 21:00
    expect((await runOf(b.id))!.next_run_at).toEqual(new Date(next(2, 7, 30).getTime() + DAY));

    const utility = await flow('MANUAL', [msg('m', 'utl_note', { window: 'utility' })]);
    const c = await lead();
    await startFlow(utility.id, c.id, { refKey: 'k' });
    expect((await runOf(c.id))!.next_run_at).toEqual(new Date(next(2, 9).getTime() + DAY));

    const d = await lead();
    await startFlow(evening.id, d.id, { refKey: 'k2', replying: true });
    expect(await outMsgs(d.id)).toHaveLength(1);
  });
});

// =============================================================================
describe('marketing caps', () => {
  it('a marketing step waits for the 40-hour gap, then goes', async () => {
    const t = next(3, 11); // Wednesday
    at(t);
    const f = await flow('MANUAL', [msg('m', 'mkt_tip', { window: 'instant', onSendFail: 'skip' })]);
    const l = await lead({ whatsapp_consent_at: new Date() });
    await pastMarketing(l.id, new Date(t.getTime() - 10 * HOUR));
    await startFlow(f.id, l.id, { refKey: 'k' });
    let run = (await runOf(l.id))!;
    expect(run.next_run_at).toEqual(new Date(t.getTime() + 30 * HOUR)); // Thursday 17:00, inside 'instant'
    expect((await steps(run.id)).at(-1)!.outcome).toBe('held: cap');
    at(new Date(t.getTime() + 30 * HOUR));
    await continueDueRuns(new Date(t.getTime() + 30 * HOUR));
    run = (await runOf(l.id))!;
    expect(run.status).toBe('COMPLETED');
    expect((await outMsgs(l.id)).map((m) => m.template_key).sort()).toEqual(['mkt_tip', null]); // the seeded one has no key
  });

  it('when the caps would hold a step more than 3 days it is skipped', async () => {
    const t = next(3, 11);
    at(t);
    const f = await flow('MANUAL', [msg('m', 'mkt_tip', { window: 'instant' }), msg('u', 'utl_note')]);
    const l = await lead({ whatsapp_consent_at: new Date() });
    // Three this week: the next one may go only when the oldest is 7 days old (in about 4 days).
    for (const h of [20, 44, 68]) await pastMarketing(l.id, new Date(t.getTime() - h * HOUR));
    await startFlow(f.id, l.id, { refKey: 'k' });
    const run = (await runOf(l.id))!;
    expect(run.status).toBe('COMPLETED');
    expect((await steps(run.id)).map((s) => s.outcome)).toEqual(['skipped: cap', 'stored (simulated)']);
  });

  it('rules skip a marketing message over the caps; older flow steps without a window are not capped', async () => {
    at(next(3, 11));
    const l = await lead({ whatsapp_consent_at: new Date() });
    await pastMarketing(l.id, new Date(Date.now() - HOUR));
    await sql()`insert into automation_rules (name, trigger, actions, active) values ('Tip', 'LEAD_CREATED', ${sql().json([{ type: 'SEND_MESSAGE', templateKey: 'mkt_tip' }] as never)}, true)`;
    await fireTrigger('LEAD_CREATED', { leadId: l.id, refKey: 'x' });
    expect(await outMsgs(l.id)).toHaveLength(1);
    const old = await flow('MANUAL', [msg('m', 'mkt_tip')]);
    await startFlow(old.id, l.id, { refKey: 'k' });
    expect(await outMsgs(l.id)).toHaveLength(2);
  });
});

// =============================================================================
describe('exclusive groups and stop triggers', () => {
  const waitingFlow = (name: string, settings: Partial<FlowSettings>, trigger: SalesTrigger | 'MANUAL' = 'MANUAL') =>
    flow(trigger, [wait('w', 600), { id: 'e', type: 'end', data: {} }], { name, settings });

  it('a higher-priority flow replaces a lower one; a lower one cannot start while a higher one is live', async () => {
    const notPaid = await waitingFlow('v2 Not paid', { exclusiveGroup: 'nurture', priority: 6 });
    const paid = await waitingFlow('v2 Paid', { exclusiveGroup: 'nurture', priority: 1 });
    const other = await waitingFlow('Outside the group', {});
    const l = await lead();
    await startFlow(notPaid.id, l.id, { refKey: 'a' });
    await startFlow(other.id, l.id, { refKey: 'a' });
    expect(await startFlow(paid.id, l.id, { refKey: 'b' })).not.toBeNull();
    expect(await runOf(l.id, notPaid.id)).toMatchObject({ status: 'STOPPED', stop_reason: 'Replaced by v2 Paid' });
    expect((await runOf(l.id, other.id))!.status).toBe('ACTIVE');
    expect(await startFlow(notPaid.id, l.id, { refKey: 'c' })).toBeNull();
    expect((await runOf(l.id, paid.id))!.status).toBe('ACTIVE');
  });

  it('one trigger starting two flows of a group: only the higher priority runs', async () => {
    const low = await waitingFlow('v2 Low', { exclusiveGroup: 'nurture', priority: 6 }, 'SIGNED_UP');
    const high = await waitingFlow('v2 High', { exclusiveGroup: 'nurture', priority: 2 }, 'SIGNED_UP');
    const l = await lead();
    await fireTrigger('SIGNED_UP', { leadId: l.id, refKey: 'signup:x' });
    expect((await runOf(l.id, high.id))!.status).toBe('ACTIVE');
    expect(await runOf(l.id, low.id)).toBeUndefined();
  });

  it('stopOnTriggers: booking a demo ends the "not paid" run; the flow the trigger starts is not stopped', async () => {
    const notPaid = await waitingFlow('v2 Not paid', { exclusiveGroup: 'nurture', priority: 6, stopOnTriggers: ['APPOINTMENT_BOOKED'] });
    const booked = await waitingFlow('v2 Booked', { stopOnTriggers: ['APPOINTMENT_BOOKED'] }, 'APPOINTMENT_BOOKED');
    const l = await lead();
    await startFlow(notPaid.id, l.id, { refKey: 'a' });
    await fireTrigger('APPOINTMENT_BOOKED', { leadId: l.id, refKey: 'booked:1' });
    expect(await runOf(l.id, notPaid.id)).toMatchObject({ status: 'STOPPED', stop_reason: 'Stopped: Demo call booked' });
    expect((await runOf(l.id, booked.id))!.status).toBe('ACTIVE');
  });
});

// =============================================================================
describe('pause on reply', () => {
  const ask = (settings: Partial<FlowSettings>) => flow('MANUAL', [
    msg('ask', 'utl_note'),
    { id: 'pick', type: 'wait_reply', data: { options: ['Yes', 'No'], timeoutMinutes: 60 } },
    msg('yes', 'utl_note'),
    msg('late', 'utl_note'),
  ], { edges: [['pick', 'yes', 'opt:0'], ['pick', 'late', 'timeout']], noChain: ['pick', 'yes'], settings });

  it('waiting for a reply: an unexpected one pauses the run, makes a HIGH task and keeps the run', async () => {
    await setRouter('replies');
    const f = await ask({ pauseOnReplyHours: 72 });
    const l = await lead({ last_inbound_at: new Date() });
    await startFlow(f.id, l.id, { refKey: 'k', replying: true });
    const before = Date.now();
    await inbound(l.phone, 'Who is this?');
    const run = (await runOf(l.id))!;
    expect(run.status).toBe('WAITING_REPLY');
    expect(run.next_run_at!.getTime()).toBeGreaterThanOrEqual(before + 72 * HOUR - MIN);
    expect((await leadRow(l.id)).paused_until).not.toBeNull();
    expect(await tasksOf(l.id)).toEqual([{ title: 'Reply on WhatsApp · Ravi Kumar', priority: 'HIGH' }]);
    expect((await outMsgs(l.id)).at(-1)!.body).toBe(REPLIES.whoIsThis);
    // A matching reply later still continues the flow.
    await inbound(l.phone, 'Yes');
    expect((await runOf(l.id))!.status).toBe('COMPLETED');
  });

  it('an "ok" neither pauses nor ends a pausing run; without the setting the old rule ends the run', async () => {
    const pausing = await ask({ pauseOnReplyHours: 72 });
    const l = await lead({ last_inbound_at: new Date() });
    await startFlow(pausing.id, l.id, { refKey: 'k', replying: true });
    await inbound(l.phone, '👍');
    expect((await runOf(l.id))!.status).toBe('WAITING_REPLY');
    expect(await tasksOf(l.id)).toEqual([]);
    const old = await ask({});
    const o = await lead({ last_inbound_at: new Date() });
    await startFlow(old.id, o.id, { refKey: 'k', replying: true });
    await inbound(o.phone, 'something else entirely');
    expect(await runOf(o.id)).toMatchObject({ status: 'STOPPED', stop_reason: 'Unexpected reply' });
  });

  it('a reply during a wait pushes the next message back by the pause', async () => {
    await setRouter('replies');
    const f = await flow('MANUAL', [wait('w', 60), msg('m', 'utl_note')], { settings: { pauseOnReplyHours: 72 } });
    const l = await lead();
    await startFlow(f.id, l.id, { refKey: 'k' });
    const before = Date.now();
    await inbound(l.phone, 'Can you call me at 5?');
    const run = (await runOf(l.id))!;
    expect(run.status).toBe('ACTIVE');
    expect(run.next_run_at!.getTime()).toBeGreaterThanOrEqual(before + 72 * HOUR - MIN);
    // The router's own task ("Asked for a call") is the one task.
    expect((await tasksOf(l.id)).map((t) => t.title)).toEqual(['Asked for a call on WhatsApp: "Can you call me at 5?" · Ravi Kumar']);
  });
});

// =============================================================================
describe('STOP split, START and the reply router', () => {
  it('STOP: no more marketing, utility runs go on; STOP ALL: nothing, DifAi only (never Wasi opted_out); START: back on, the old consent kept', async () => {
    const utilityFlow = await flow('MANUAL', [wait('w', 60), msg('u', 'utl_note')]);
    const marketingFlow = await flow('MANUAL', [wait('w', 60), msg('m', 'mkt_tip')]);
    const l = await lead({ whatsapp_consent_at: new Date(), last_inbound_at: new Date() });
    await startFlow(utilityFlow.id, l.id, { refKey: 'u' });
    await startFlow(marketingFlow.id, l.id, { refKey: 'm' });
    await inbound(l.phone, 'Stop promotions');
    let row = await leadRow(l.id);
    expect([row.message_opt_in, !!row.marketing_opt_out_at]).toEqual([true, true]);
    expect((await runOf(l.id, utilityFlow.id))!.status).toBe('ACTIVE');
    expect((await runOf(l.id, marketingFlow.id))!.status).toBe('STOPPED');
    expect((await outMsgs(l.id)).at(-1)!.body).toBe(REPLIES.stopMarketing);
    expect(wa.consent).toEqual([]); // marketing opt-out stays in DifAi
    const [c] = await sql()<{ granted: boolean }[]>`select granted from consent_log where consent_type = 'whatsapp_updates' order by created_at desc limit 1`;
    expect(c!.granted).toBe(false);

    await inbound(l.phone, 'STOP ALL');
    row = await leadRow(l.id);
    expect(row.message_opt_in).toBe(false);
    expect((await runOf(l.id, utilityFlow.id))!.status).toBe('STOPPED');
    expect((await outMsgs(l.id)).at(-1)!.body).toBe(REPLIES.stopAll);
    expect(wa.consent).toEqual([]); // shared number: Wasi's opted_out would block the other product too

    await inbound(l.phone, 'START');
    row = await leadRow(l.id);
    expect([row.message_opt_in, row.marketing_opt_out_at, !!row.whatsapp_consent_at, row.whatsapp_consent_source]).toEqual([true, null, true, null]);
    expect((await outMsgs(l.id)).at(-1)!.body).toBe(REPLIES.start);
    expect(wa.consent).toEqual([]);
  });

  it('START only undoes a stop: never consent for someone who never gave it; without a stop it is an ordinary message', async () => {
    const grants = async () => (await sql()<{ n: number }[]>`select count(*)::int as n from consent_log where user_agent = 'whatsapp' and granted`)[0]!.n;
    const grantsBefore = await grants();
    const l = await lead({ last_inbound_at: new Date() });
    await inbound(l.phone, 'STOP');
    await inbound(l.phone, 'START');
    let row = await leadRow(l.id);
    expect([row.message_opt_in, row.marketing_opt_out_at, row.whatsapp_consent_at]).toEqual([true, null, null]);
    expect((await outMsgs(l.id)).at(-1)!.body).toBe(REPLIES.startNoTips);
    // A bare START (a bot keyword on the shared number) from a lead who never stopped: nothing recorded, nothing sent.
    const b = await lead({ last_inbound_at: new Date() });
    await inbound(b.phone, 'START');
    row = await leadRow(b.id);
    expect([row.message_opt_in, row.whatsapp_consent_at, row.whatsapp_consent_source]).toEqual([true, null, null]);
    expect(await outMsgs(b.id)).toEqual([]);
    expect(await grants()).toBe(grantsBefore);
    // With the router on it is a message for a person.
    await setRouter('tasks');
    await inbound(b.phone, 'Start');
    expect((await tasksOf(b.id)).map((t) => t.title)).toEqual(['Reply on WhatsApp: "Start" · Ravi Kumar']);
    expect(wa.consent).toEqual([]);
  });

  it('"cancel" is not a stop: it goes to a person', async () => {
    await setRouter('replies');
    const l = await lead({ last_inbound_at: new Date() });
    await inbound(l.phone, 'cancel');
    expect((await leadRow(l.id)).message_opt_in).toBe(true);
    expect((await leadRow(l.id)).marketing_opt_out_at).toBeNull();
    expect((await tasksOf(l.id))[0]!.title).toContain('Reply on WhatsApp: "cancel"');
  });

  it('price: the four prices and a task; who is this: the answer only; wrong number: DifAi-only STOP ALL and a task', async () => {
    await setRouter('replies');
    const a = await lead();
    await inbound(a.phone, 'kitna hai?');
    expect((await outMsgs(a.id)).map((m) => m.body)).toEqual([priceReply()]);
    expect(priceReply()).toContain('Chambers: Rs 1,699 a month, 3 advocates');
    expect(priceReply()).toContain('Munshi (clerk) seat: Rs 149');
    expect(await tasksOf(a.id)).toHaveLength(1);

    const b = await lead();
    await inbound(b.phone, 'yaaru neenga?');
    expect((await outMsgs(b.id)).map((m) => m.body)).toEqual([REPLIES.whoIsThis]);
    expect(await tasksOf(b.id)).toHaveLength(0);

    const c = await lead();
    await inbound(c.phone, 'wrong number');
    expect((await outMsgs(c.id)).map((m) => m.body)).toEqual([REPLIES.wrongNumber]);
    expect((await leadRow(c.id)).message_opt_in).toBe(false);
    expect(await tasksOf(c.id)).toHaveLength(1);
    expect(wa.consent).toEqual([]); // never Wasi opted_out

    // Inside a sentence it is not a wrong number: a person reads it.
    const d = await lead();
    await inbound(d.phone, 'not me, my junior booked it');
    expect((await leadRow(d.id)).message_opt_in).toBe(true);
    expect((await tasksOf(d.id)).map((t) => t.title)).toEqual(['Reply on WhatsApp: "not me, my junior booked it" · Ravi Kumar']);
  });

  it('a waiting step with an "any reply" output makes the one task; the router still answers the price', async () => {
    await setRouter('replies');
    const f = await flow('MANUAL', [
      { id: 'pick', type: 'wait_reply', data: { options: ['Yes'], timeoutMinutes: 60 } },
      { id: 'act', type: 'action', data: { actions: [{ type: 'CREATE_TASK', title: 'Answer the reply', dueInHours: 4, priority: 'HIGH' }] } },
    ], { edges: [['pick', 'act', 'any']], noChain: ['pick'] });
    const l = await lead({ last_inbound_at: new Date() });
    await startFlow(f.id, l.id, { refKey: 'k' });
    await inbound(l.phone, 'what is the price?');
    expect((await outMsgs(l.id)).map((m) => m.body)).toEqual([priceReply()]);
    expect((await tasksOf(l.id)).map((t) => t.title)).toEqual(['Answer the reply · Ravi Kumar']);
  });

  it('a question for a person gets one acknowledgement in 12 hours, with the reply-by time', async () => {
    at(next(1, 14, 30)); // Monday 14:30 -> "today 4:30 pm"
    await setRouter('replies');
    const l = await lead({ name: 'adv meena' });
    await inbound(l.phone, 'Is my client data safe with you?');
    await inbound(l.phone, 'And where is it stored?');
    const out = await outMsgs(l.id);
    expect(out.map((m) => m.body)).toEqual(['Thank you, Meena. Someone from the DifAi team will reply here by today 4:30 pm.']);
    expect(await tasksOf(l.id)).toHaveLength(2);
  });

  it('two messages handled at the same moment send one acknowledgement; two consent asks at once ask once', async () => {
    at(next(1, 14, 30));
    await setRouter('replies');
    const l = await lead({ name: 'adv meena' });
    await Promise.all([inbound(l.phone, 'hi'), inbound(l.phone, 'Can you explain the drafting part?'), inbound(l.phone, 'call me at 5')]);
    const acks = (await outMsgs(l.id)).filter((m) => m.body.includes('Someone from the DifAi team will reply here by'));
    expect(acks).toHaveLength(1);
    const c = await lead({ last_inbound_at: new Date() });
    const asked = await Promise.all([askConsent(c.id), askConsent(c.id), askConsent(c.id)]);
    expect(asked.filter((x) => x === 'sent')).toHaveLength(1);
    expect((await outMsgs(c.id)).map((m) => m.body)).toEqual([CONSENT_QUESTION]);
  });

  it('consent buttons record or withdraw consent; the question is asked once, inside the window', async () => {
    const l = await lead({ last_inbound_at: new Date() });
    expect(await askConsent(l.id)).toBe('sent');
    expect(await askConsent(l.id)).toBe('asked_before');
    expect((await outMsgs(l.id)).map((m) => m.body)).toEqual([CONSENT_QUESTION]);
    await inbound(l.phone, 'Yes, send tips');
    let row = await leadRow(l.id);
    expect([!!row.whatsapp_consent_at, row.whatsapp_consent_source]).toEqual([true, 'whatsapp_reply']);
    expect(wa.consent.map((x) => [x.status, x.method])).toEqual([['opted_in', 'whatsapp_reply']]);
    await inbound(l.phone, 'No thanks');
    row = await leadRow(l.id);
    expect([row.whatsapp_consent_at, !!row.marketing_opt_out_at]).toEqual([null, true]);
    expect(await askConsent((await lead({ last_inbound_at: null })).id)).toBe('window_closed');
  });

  it('a person\'s first reply to a lead without consent is followed by the consent question', async () => {
    const f = await seedFirm('Reply firm', 'Solo');
    const u = await seedUser(f.id, { isSuperadmin: true, role: 'Managing Partner' });
    const l = await lead({ last_inbound_at: new Date() });
    await sendManual(l.id, { text: 'Hello, how can we help?' }, u.id);
    await sendManual(l.id, { text: 'Anything else?' }, u.id);
    expect((await outMsgs(l.id)).map((m) => m.body)).toEqual(['Hello, how can we help?', CONSENT_QUESTION, 'Anything else?']);
  });
});

// =============================================================================
describe('shared WhatsApp number', () => {
  it('an unknown number that does not name DifAi is stored unrouted: no lead, no reply, no STOP', async () => {
    await flow('LEAD_CREATED', [msg('m', 'utl_note')]);
    const phone = '+910000090001';
    await inbound(phone, 'Hello, is the shop open?');
    await inbound(phone, 'STOP');
    const rows = await sql()<{ lead_id: string | null; unrouted_reason: string | null }[]>`select lead_id, unrouted_reason from crm_messages where phone = ${phone}`;
    expect(rows).toEqual([{ lead_id: null, unrouted_reason: 'unknown_number_shared_inbox' }, { lead_id: null, unrouted_reason: 'unknown_number_shared_inbox' }]);
    expect(await sql()`select 1 from crm_leads where phone = ${phone}`).toHaveLength(0);
    expect(wa.consent).toEqual([]);
  });

  it('an unrouted message keeps only the phone, time, reason and media type: never the text or the media id', async () => {
    const phone = '+910000090004';
    await inbound(phone, 'My order number is 4471, please send the invoice to my email');
    await inbound(phone, '', { type: 'image', image: { id: 'media-of-another-product', mime_type: 'image/jpeg' } });
    const rows = await sql()<{ body: string; media_type: string | null; media_ref: string | null; unrouted_reason: string; created_at: Date }[]>`
      select body, media_type, media_ref, unrouted_reason, created_at from crm_messages where phone = ${phone} order by created_at, id`;
    expect(rows.map((r) => [r.body, r.media_type, r.media_ref, r.unrouted_reason])).toEqual([
      ['', null, null, 'unknown_number_shared_inbox'],
      ['', 'image', null, 'unknown_number_shared_inbox'],
    ]);
    expect(rows.every((r) => r.created_at instanceof Date)).toBe(true);
    // A redelivery is still recognised (the wamid is kept): no second row.
    const again = { event: 'message.received', data: { message_id: 'wamid.fixed-unrouted', contact: { wa_id: phone.replace('+', '') }, message: { body: 'hello' } } };
    await handleWasiEvent(again);
    await handleWasiEvent(again);
    expect(await sql()`select 1 from crm_messages where phone = ${phone}`).toHaveLength(3);
  });

  it('a bare WhatsApp lead (no account, no demo, never named DifAi) is not a known number: unrouted, no STOP, no reply', async () => {
    await setRouter('replies');
    // Made by the old webhook for a Wasi CRM customer who wrote after 2026-12-28.
    const w = await lead({ source: 'WHATSAPP', last_inbound_at: new Date() });
    await sql()`insert into crm_messages (lead_id, phone, direction, body, status, wamid) values (${w.id}::uuid, ${w.phone}, 'IN', 'Is my order shipped?', 'RECEIVED', ${`wamid.old.${w.id}`})`;
    await inbound(w.phone, 'how much?');
    await inbound(w.phone, 'STOP');
    const row = await leadRow(w.id);
    expect([row.message_opt_in, row.marketing_opt_out_at]).toEqual([true, null]);
    expect(await outMsgs(w.id)).toEqual([]);
    expect(await tasksOf(w.id)).toEqual([]);
    const fresh = await sql()<{ lead_id: string | null; body: string; unrouted_reason: string | null }[]>`
      select lead_id, body, unrouted_reason from crm_messages where phone = ${w.phone} and wamid not like 'wamid.old.%'`;
    expect(fresh).toEqual([
      { lead_id: null, body: '', unrouted_reason: 'unknown_number_shared_inbox' },
      { lead_id: null, body: '', unrouted_reason: 'unknown_number_shared_inbox' },
    ]);

    // A WhatsApp lead whose earlier message named DifAi is known; so is one with a demo booking or an account.
    const k = await lead({ source: 'WHATSAPP', last_inbound_at: new Date() });
    await sql()`insert into crm_messages (lead_id, phone, direction, body, status, wamid) values (${k.id}::uuid, ${k.phone}, 'IN', 'Hi DifAi, I saw your ad', 'RECEIVED', ${`wamid.old.${k.id}`})`;
    await inbound(k.phone, 'STOP');
    expect((await leadRow(k.id)).marketing_opt_out_at).not.toBeNull();
    const [d] = await sql()<{ id: string }[]>`insert into demo_requests (name, email, phone, demo_type) values ('Ravi', 'r2@example.com', '+910000090005', 'contact') returning id`;
    const dl = await lead({ source: 'WHATSAPP', phone: '+910000090005', demo_request_id: d!.id });
    await inbound(dl.phone, 'STOP');
    expect((await leadRow(dl.id)).marketing_opt_out_at).not.toBeNull();
    // "Difai" inside another word is not a mention.
    const x = await lead({ source: 'WHATSAPP' });
    await sql()`insert into crm_messages (lead_id, phone, direction, body, status, wamid) values (${x.id}::uuid, ${x.phone}, 'IN', 'mydifaipass reset', 'RECEIVED', ${`wamid.old.${x.id}`})`;
    await inbound(x.phone, 'STOP');
    expect((await leadRow(x.id)).marketing_opt_out_at).toBeNull();
  });

  it('"Hi DifAi" from a new number makes a lead; so does a number with a DifAi account; media is stored', async () => {
    await flow('LEAD_CREATED', [msg('m', 'utl_note')]);
    await inbound('+910000090002', 'Hi DifAi');
    const [a] = await sql()<{ id: string }[]>`select id from crm_leads where phone = '+910000090002'`;
    expect(a).toBeDefined();
    expect(await outMsgs(a!.id)).toHaveLength(1);

    const firm = await seedFirm('Known firm', 'Solo');
    const user = await seedUser(firm.id);
    await sql()`update users set phone = '+910000090003' where id = ${user.id}::uuid`;
    await inbound('+910000090003', '', { type: 'audio', audio: { id: 'media-123', mime_type: 'audio/ogg' } });
    const [m] = await sql()<{ lead_id: string | null; body: string; media_type: string; media_ref: string }[]>`
      select lead_id, body, media_type, media_ref from crm_messages where phone = '+910000090003'`;
    expect(m).toMatchObject({ body: '(media or unsupported message)', media_type: 'audio', media_ref: 'media-123' });
    expect(m!.lead_id).not.toBeNull();
  });
});

// =============================================================================
describe('the replyRouter switch', () => {
  it('off (the default): as before v2: no answers, no acknowledgement, no router task; STOP, buttons and wait_reply options still work', async () => {
    expect((await readSettings()).replyRouter).toBe('off');
    const a = await lead({ last_inbound_at: new Date() });
    for (const text of ['kitna hai?', 'Who is this?', 'wrong number', 'Is my client data safe?', 'call me']) await inbound(a.phone, text);
    await inbound(a.phone, '', { type: 'audio', audio: { id: 'media-1' } });
    expect(await outMsgs(a.id)).toEqual([]);
    expect(await tasksOf(a.id)).toEqual([]);
    expect((await leadRow(a.id)).message_opt_in).toBe(true); // "wrong number" does nothing by itself here

    // A run waiting for a reply still takes its option.
    const f = await flow('MANUAL', [
      { id: 'pick', type: 'wait_reply', data: { options: ['Keep it open', 'Close it'], timeoutMinutes: 60 } },
      msg('kept', 'utl_note'),
    ], { edges: [['pick', 'kept', 'opt:0']], noChain: ['pick'] });
    const b = await lead({ last_inbound_at: new Date() });
    await startFlow(f.id, b.id, { refKey: 'k' });
    await inbound(b.phone, 'Keep it open');
    expect((await runOf(b.id))!.status).toBe('COMPLETED');
    expect((await outMsgs(b.id)).map((m) => m.template_key)).toEqual(['utl_note']);

    // The consent buttons, STOP and "Tell me first" are on whatever the setting.
    const c = await lead({ last_inbound_at: new Date() });
    await inbound(c.phone, 'Yes, send tips');
    expect((await leadRow(c.id)).whatsapp_consent_source).toBe('whatsapp_reply');
    await inbound(c.phone, 'Stop promotions');
    expect((await leadRow(c.id)).marketing_opt_out_at).not.toBeNull();
    await inbound(c.phone, 'Tell me first');
    expect((await leadRow(c.id)).student_waitlist_at).not.toBeNull();
  });

  it('tasks: a task for a person and nothing sent to the customer; wrong number is only a task', async () => {
    await setRouter('tasks');
    expect((await readSettings()).replyRouter).toBe('tasks');
    const a = await lead({ last_inbound_at: new Date() });
    await inbound(a.phone, 'what is the price?');
    await inbound(a.phone, 'Who is this?');
    await inbound(a.phone, 'Can you explain the drafting part?');
    await inbound(a.phone, 'Wrong number');
    expect(await outMsgs(a.id)).toEqual([]);
    expect((await tasksOf(a.id)).map((t) => t.title)).toEqual([
      'Asked the price on WhatsApp: "what is the price?" · Ravi Kumar',
      'Asked who we are on WhatsApp: "Who is this?" · Ravi Kumar',
      'Reply on WhatsApp: "Can you explain the drafting part?" · Ravi Kumar',
      'Wrong number: check this lead · Ravi Kumar',
    ]);
    expect((await leadRow(a.id)).message_opt_in).toBe(true);
    expect(wa.consent).toEqual([]);
  });

  it('"Tell me first" (the student button) records the waitlist and answers once', async () => {
    const l = await lead({ last_inbound_at: new Date(), account_type: 'student' });
    await inbound(l.phone, 'Tell me first');
    expect((await leadRow(l.id)).student_waitlist_at).not.toBeNull();
    expect((await outMsgs(l.id)).map((m) => m.body)).toEqual([REPLIES.studentWaitlist]);
    expect(REPLIES.studentWaitlist).toBe('Noted. We will message you once when a student plan opens.');
    expect(await tasksOf(l.id)).toEqual([]);
  });

  it('the admin settings route keeps replyRouter; an unknown value reads as off', async () => {
    const a = { id: (await sql()<{ id: string }[]>`select id from users where is_superadmin limit 1`)[0]!.id, email: 'admin@example.com' };
    await updateSettings({ replyRouter: 'replies' }, a);
    expect((await readSettings()).replyRouter).toBe('replies');
    await updateSettings({ sendMode: 'simulated' }, a);
    expect((await readSettings()).replyRouter).toBe('replies');
    await sql()`update platform_settings set value = ${sql().json({ sendMode: 'simulated', replyRouter: 'everything' } as never)} where key = 'sales'`;
    expect((await readSettings()).replyRouter).toBe('off');
  });
});

// =============================================================================
describe('v2 templates go as their approved Wasi template', () => {
  beforeAll(async () => {
    await sql()`insert into crm_message_templates (key, name, body, category, seed_key, wasi_template, wasi_status, footer, buttons)
      values ('v2_test_tip', 'v2 test tip', 'Hi {{name}}, a v2 tip with a button below.', 'MARKETING', 'v2', 'difai_tip', 'approved', 'Reply STOP to opt out',
              ${sql().json([{ type: 'QUICK_REPLY', text: 'Stop promotions' }] as never)}),
             ('v2_test_pending', 'v2 test pending', 'Hi {{name}}, still with Meta.', 'UTILITY', 'v2', 'difai_v2_pending', null, null, '[]'::jsonb)
      on conflict (key) do nothing`;
  });

  it('inside the 24-hour window too: the template (buttons and footer), never free text', async () => {
    at(next(1, 11));
    await setLive(true);
    const l = await lead({ whatsapp_consent_at: new Date(), last_inbound_at: new Date() });
    await sendToLead((await findLead(l.id))!, { templateKey: 'v2_test_tip', automated: true });
    expect(wa.calls.map((c) => c.msg)).toEqual([{ type: 'template', template: 'difai_tip', params: { name: 'Ravi' } }]);
    // An older template inside the window still goes as text, as today.
    await sendToLead((await findLead(l.id))!, { templateKey: 'mkt_two', automated: true });
    expect(wa.calls.at(-1)!.msg.type).toBe('text');
  });

  it('not approved (no status yet, or pending): skipped as template_not_approved, inside the window and in simulated mode', async () => {
    at(next(1, 11));
    const l = await lead({ last_inbound_at: new Date() });
    await expect(sendToLead((await findLead(l.id))!, { templateKey: 'v2_test_pending', automated: true })).rejects.toMatchObject({ reason: 'template_not_approved' });
    await setLive(true);
    await expect(sendToLead((await findLead(l.id))!, { templateKey: 'v2_test_pending', automated: true })).rejects.toMatchObject({ reason: 'template_not_approved' });
    // Approved in DifAi but not (yet) in Wasi's approved list: still a skip, nothing sent.
    await sql()`update crm_message_templates set wasi_status = 'approved' where key = 'v2_test_pending'`;
    try {
      await expect(sendToLead((await findLead(l.id))!, { templateKey: 'v2_test_pending', automated: true })).rejects.toMatchObject({ reason: 'template_not_approved' });
    } finally {
      await sql()`update crm_message_templates set wasi_status = null where key = 'v2_test_pending'`;
    }
    expect(wa.calls).toEqual([]);
  });
});

// =============================================================================
describe('rules: only DifAi-side marketing skips are swallowed', () => {
  const ruleRuns = async () => sql()<{ status: string; detail: string | null }[]>`select status, detail from automation_runs order by created_at`;
  const sendRule = (templateKey: string) => sql()`insert into automation_rules (name, trigger, actions, active)
    values (${`Send ${templateKey}`}, 'LEAD_CREATED', ${sql().json([{ type: 'SEND_MESSAGE', templateKey }] as never)}, true)`;

  it('MARKETING without consent: skipped and logged, not an error', async () => {
    at(next(1, 11));
    await sendRule('mkt_tip');
    const l = await lead();
    await fireTrigger('LEAD_CREATED', { leadId: l.id, refKey: 'r1' });
    expect((await ruleRuns()).at(-1)!.status).not.toBe('ERROR');
    expect(await sql()`select 1 from crm_activities where lead_id = ${l.id}::uuid and title like 'Message "mkt_tip" skipped%'`).toHaveLength(1);
  });

  it('a Wasi refusal of a UTILITY message (the live demo messages) is an ERROR, as before v2', async () => {
    at(next(1, 11));
    await setLive(true);
    await sql()`update crm_message_templates set wasi_template = 'difai_tip' where key = 'utl_note'`;
    try {
      await sendRule('utl_note');
      wa.fail = 'Wasi 409: {"error":{"code":"template_not_approved"}}';
      const l = await lead({ last_inbound_at: null });
      await fireTrigger('LEAD_CREATED', { leadId: l.id, refKey: 'r2' });
      const run = (await ruleRuns()).at(-1)!;
      expect(run.status).toBe('ERROR');
      expect(run.detail).toMatch(/SEND_MESSAGE/);
    } finally {
      await sql()`update crm_message_templates set wasi_template = null where key = 'utl_note'`;
    }
  });

  it('a Wasi refusal of a MARKETING message with consent (consent_required) is an ERROR too', async () => {
    at(next(1, 11));
    await setLive(true);
    await sql()`update crm_message_templates set wasi_template = 'difai_tip' where key = 'mkt_two'`;
    try {
      await sendRule('mkt_two');
      wa.fail = 'Wasi 403: {"error":{"code":"consent_required"}}';
      const l = await lead({ whatsapp_consent_at: new Date(), last_inbound_at: null });
      await fireTrigger('LEAD_CREATED', { leadId: l.id, refKey: 'r3' });
      expect((await ruleRuns()).at(-1)!.status).toBe('ERROR');
    } finally {
      await sql()`update crm_message_templates set wasi_template = null where key = 'mkt_two'`;
    }
  });
});

// =============================================================================
describe('hooks', () => {
  async function owner(opts: { phone?: string; cameFrom?: unknown; plan?: string } = {}) {
    const firm = await seedFirm(`Owner firm ${++n}`, 'Solo');
    const u = await seedUser(firm.id, { name: 'Priya Raman', role: 'Solo Advocate' });
    const phone = opts.phone ?? `+91000001${String(n).padStart(4, '0')}`;
    await sql()`update users set phone = ${phone}, phone_verified_at = now(), account_type = 'advocate', came_from = ${opts.cameFrom === undefined ? null : sql().json(opts.cameFrom as never)} where id = ${u.id}::uuid`;
    await sql()`update firms set selected_plan = ${opts.plan ?? null}, plan_status = 'trial', free_plan = false, mrr_inr = 0, is_demo = false where id = ${firm.id}::uuid`;
    return { userId: u.id, firmId: firm.id, phone };
  }
  const leadOf = async (phone: string) => (await sql()<Record<string, unknown>[]>`select * from crm_leads where phone = ${phone}`)[0];

  it('SIGNED_UP fires after LEAD_CREATED with the channel and topic snapshot (came_from double-encoded) and the sign-up consent', async () => {
    const f = await flow('SIGNED_UP', [wait('w', 30), { id: 'e', type: 'end', data: {} }]);
    // Stored as a jsonb string holding JSON, as users.came_from really is.
    const o = await owner({ cameFrom: JSON.stringify({ landing: '/guides/section-138-notice', utm_source: 'google', utm_medium: 'cpc' }) });
    await sql()`insert into consent_log (user_id, consent_type, consent_version, granted) values (${o.userId}::uuid, 'whatsapp_updates', 'v1', true)`;
    await syncAccountOwner(o.userId);
    await syncAccountOwner(o.userId); // idempotent
    const l = (await leadOf(o.phone))!;
    expect([l.channel, l.topic, !!l.whatsapp_consent_at, l.whatsapp_consent_source]).toEqual(['paid_search', 's138', true, 'signup']);
    const runs = await sql()<{ ref_key: string }[]>`select ref_key from wa_flow_runs where lead_id = ${l.id as string}::uuid and flow_id = ${f.id}::uuid`;
    expect(runs.map((r) => r.ref_key)).toEqual([`SIGNED_UP:signup:${o.userId}`]);
    expect(wa.consent.map((x) => [x.status, x.method])).toEqual([['opted_in', 'website_form']]);
    // Conditions see the snapshot and the facts.
    const ctx = await conditionContextFor((await findLead(l.id as string))!);
    expect(ctx).toMatchObject({ channel: 'paid_search', topic: 's138', whatsappConsent: 'yes', hasDemo: 'no', drafts: 0, casesWithCnr: 0 });
  });

  it('a demo lead who signs up gets SIGNED_UP when linked; drafts and CNR cases count for conditions', async () => {
    await flow('SIGNED_UP', [wait('w', 30), { id: 'e', type: 'end', data: {} }]);
    const phone = '+910000080001';
    const [d] = await sql()<{ id: string }[]>`insert into demo_requests (name, email, phone, demo_type, scheduled_at) values ('Priya', 'p@example.com', ${phone}, 'schedule', ${new Date(Date.now() + 3 * DAY)}) returning id`;
    const pre = await lead({ phone, source: 'DEMO', demo_request_id: d!.id });
    const o = await owner({ phone });
    await syncAccountOwner(o.userId);
    expect(await sql()`select 1 from wa_flow_runs where lead_id = ${pre.id}::uuid and ref_key = ${`SIGNED_UP:signup:${o.userId}`}`).toHaveLength(1);
    await sql()`insert into drafts (firm_id, user_id, title, doc_type) values (${o.firmId}::uuid, ${o.userId}::uuid, 'Notice', 'notice'), (${o.firmId}::uuid, ${o.userId}::uuid, 'Reply', 'reply')`;
    await sql()`insert into cases (firm_id, cnr, title, court, stage, client, type) values
      (${o.firmId}::uuid, 'TNCH010012342024', 'A v B', 'Court', 'Hearing', 'A', 'Civil'), (${o.firmId}::uuid, 'no-cnr-1', 'C v D', 'Court', 'Hearing', 'C', 'Civil')`;
    const ctx = await conditionContextFor((await findLead(pre.id))!);
    expect(ctx).toMatchObject({ hasDemo: 'yes', drafts: 2, draftsSincePaid: 0, casesWithCnr: 1, whatsappConsent: 'no' });
  });

  it('CHECKOUT_STARTED fires for a plan checkout with plan_name and amount, not for Brief Packs', async () => {
    at(next(1, 11));
    const f = await flow('CHECKOUT_STARTED', [msg('m', 'pay_pending')]);
    let order = 0;
    vi.stubGlobal('fetch', async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ id: `order_T${++order}x${n}` }) }));
    const o = await owner();
    await billingService.startCheckout(o.userId, 'advocate', 'monthly');
    await waitFor(async () => (await sql()`select 1 from wa_flow_runs where flow_id = ${f.id}::uuid`).length > 0);
    const l = (await leadOf(o.phone))!;
    expect((await outMsgs(l.id as string)).map((m) => m.body)).toEqual(['Hi Priya, your Advocate payment of Rs 824.82 is not finished.']);
    await billingService.startPackCheckout(o.userId, Object.keys(BRIEF_PACKS)[0] as BriefPackId);
    await new Promise((r) => setTimeout(r, 300));
    expect(await sql()`select 1 from wa_flow_runs where flow_id = ${f.id}::uuid`).toHaveLength(1);
    // The same order never fires twice.
    await syncCheckoutStarted(o.userId, { orderId: `order_T1x${n}`, planName: 'Advocate', amountPaise: 82482 });
    expect(await sql()`select 1 from wa_flow_runs where flow_id = ${f.id}::uuid`).toHaveLength(1);
  });

  it('DEMO_MISSED: the status is allowed and fires once per booked time, with the time', async () => {
    at(next(1, 11));
    expect(DEMO_STATUSES).toContain('missed');
    const f = await flow('DEMO_MISSED', [msg('m', 'missed_tpl')]);
    const when = next(1, 10);
    const [d] = await sql()<{ id: string }[]>`insert into demo_requests (name, email, phone, demo_type, scheduled_at, status) values ('Ravi', 'r@example.com', '+910000080002', 'schedule', ${when}, 'missed') returning id`;
    const l = await lead({ phone: '+910000080002', demo_request_id: d!.id });
    await syncDemoStatus(d!.id, 'missed');
    await syncDemoStatus(d!.id, 'missed');
    expect((await outMsgs(l.id)).map((m) => m.body)).toEqual(['Hi Ravi, we missed you at 10:00 am.']);
    expect(await sql()`select 1 from wa_flow_runs where flow_id = ${f.id}::uuid and ref_key = ${`DEMO_MISSED:missed:${d!.id}:${when.toISOString()}`}`).toHaveLength(1);
  });

  it('the consent choice in Settings is copied to the lead; a withdrawal never tells Wasi opted_out', async () => {
    const o = await owner();
    await syncAccountOwner(o.userId);
    await dpdpService.recordConsent({ userId: o.userId, firmId: o.firmId, consentType: 'whatsapp_updates', consentVersion: 'v1', granted: true });
    await waitFor(async () => !!(await leadOf(o.phone))!.whatsapp_consent_at);
    expect((await leadOf(o.phone))!.whatsapp_consent_source).toBe('settings');
    await dpdpService.recordConsent({ userId: o.userId, firmId: o.firmId, consentType: 'whatsapp_updates', consentVersion: 'v1', granted: false });
    await waitFor(async () => !!(await leadOf(o.phone))!.marketing_opt_out_at);
    expect(wa.consent.map((x) => x.status)).toEqual(['opted_in']);
    // At sign-up the lead may not exist yet: the copy creates it.
    const p = await owner();
    await syncWhatsappConsent(p.userId, true, 'signup');
    expect((await leadOf(p.phone))!.whatsapp_consent_source).toBe('signup');
  });
});
