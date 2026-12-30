/**
 * Sales pipeline, automations and WhatsApp flows against real Postgres
 * (build-docs/features/sales-pipeline.md). Wasi and email are mocked: no real
 * message is sent. Covers the 14 checks of the build guide plus flows, replies,
 * STOP, the 24-hour window and the sign-up / demo sync.
 */
import { vi } from 'vitest';

vi.hoisted(() => { Object.assign(process.env, { WEB_PUBLIC_BASE_URL: 'https://difai.example', WASI_WEBHOOK_SECRET: 'whsec-test' }); });
const wa = vi.hoisted(() => ({
  calls: [] as Array<{ phone: string; msg: { type: string; body?: string; buttons?: string[]; template?: string; params?: Record<string, string> } }>,
  fail: null as string | null,
  templates: [] as Array<{ name: string; status: string; category: string | null; language: string | null; body: string | null; params: string[] }>,
  consent: [] as Array<{ phone: string; status: string; method: string }>,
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
    listTemplates: async () => wa.templates,
    setConsent: async (phone: string, status: string, method: string) => { wa.consent.push({ phone, status, method }); },
  },
}));
vi.mock('../email.service', () => ({ emailService: { send: async () => true } }));

import crypto from 'node:crypto';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FlowGraph, SalesAction, SalesCondition, SalesTrigger } from '@lexdraft/types';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser } from '../../__tests__/integration-fixtures';
import { evaluateConditions, matchReply, quietHoursEnd } from '../../lib/sales/rules';
import { flowProblems, hasLoopWithoutWait } from '../../lib/sales/schema';
import { isForward } from '../../lib/sales/stages';
import { fireTrigger, runScheduledAutomations, MAX_DEPTH } from '../sales/engine';
import { createRule, updateRule, createFlow, updateFlow, updateSettings, ruleReach } from '../sales/admin.service';
import { DEFAULT_FLOWS, DEFAULT_RULES, DEFAULT_TEMPLATES } from '../sales/defaults';
import { getBoard, moveStage, setTemperature, syncAccountOwner, syncDemoBooking, updateLead } from '../sales/pipeline.service';
import { continueDueRuns, startFlow } from '../sales/flows.engine';
import { handleWasiEvent, verifyWasiSignature } from '../sales/inbound.service';

const sql = () => getIntegrationSql();
const MIN = 60_000, HOUR = 3_600_000, DAY = 24 * HOUR;
const IST = 5.5 * HOUR;
/** Today at h:00 IST. */
const ist = (h: number, dayOffset = 0) => {
  const d = new Date(Date.now() + IST);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + dayOffset, h) - IST);
};
let n = 0;
const ago = (ms: number) => new Date(Date.now() - ms);

async function lead(data: Record<string, unknown> = {}) {
  n++;
  const row = {
    name: 'Ravi Kumar', phone: `+9198${String(10_000_000 + n).slice(-8)}`, source: 'MANUAL', stage: 'NEW', temperature: 'COLD',
    // Nurture v2: no WhatsApp consent by default, as for almost every real lead. Tests that send
    // automated MARKETING messages give it (consented()).
    message_opt_in: true, ...data,
  };
  const cols = Object.keys(row);
  const [r] = await sql()<{ id: string; phone: string }[]>`insert into crm_leads ${sql()(row as never, cols as never)} returning id, phone`;
  return r!;
}
/** A lead who said yes to WhatsApp tips (whatsapp_consent_at): automated MARKETING messages may go. */
const consented = (data: Record<string, unknown> = {}) => lead({ whatsapp_consent_at: new Date(), ...data });
const leadRow = async (id: string) => (await sql()<Record<string, unknown>[]>`select * from crm_leads where id = ${id}::uuid`)[0]!;
const rule = (trigger: SalesTrigger, actions: SalesAction[], more: { conditions?: SalesCondition[]; delayMinutes?: number } = {}) =>
  createRule({ name: `Rule ${++n}`, trigger, actions, ...more });
const TASK: SalesAction = { type: 'CREATE_TASK', title: 'Call', dueInHours: 1 };
const send = (templateKey: string): SalesAction => ({ type: 'SEND_MESSAGE', templateKey });
const tasks = async (leadId: string) => (await sql()<{ n: number }[]>`select count(*)::int as n from crm_tasks where lead_id = ${leadId}::uuid`)[0]!.n;
const messages = async (leadId: string) => sql()<{ body: string; status: string; error: string | null; flow_run_id: string | null; direction: string }[]>`
  select body, status, error, flow_run_id, direction from crm_messages where lead_id = ${leadId}::uuid order by created_at, id`;
const outCount = async (leadId: string) => (await messages(leadId)).filter((m) => m.direction === 'OUT').length;
const runOf = async (leadId: string) => (await sql()<{ id: string; status: string; current_node_id: string | null; next_run_at: Date | null; stop_reason: string | null }[]>`
  select id, status, current_node_id, next_run_at, stop_reason from wa_flow_runs where lead_id = ${leadId}::uuid order by started_at desc limit 1`)[0];
const setLive = async (live: boolean) => {
  await sql()`delete from platform_settings where key = 'sales'`;
  if (live) await sql()`insert into platform_settings (key, value) values ('sales', ${sql().json({ sendMode: 'live', testPhone: '+919999999999' } as never)})`;
};

let admin: { id: string; email: string };

/** A flow: start → nodes in a line (each `next`), with extra edges. */
async function flow(trigger: SalesTrigger | 'KEYWORD' | 'MANUAL', steps: Array<{ id: string; type: string; data: Record<string, unknown> }>, extraEdges: Array<[string, string, string]> = [],
  opts: { conditions?: SalesCondition[]; stopStages?: string[]; keyword?: string; noChain?: string[] } = {}) {
  const nodes = [{ id: 'start', type: 'start', position: { x: 0, y: 0 }, data: { trigger, keyword: opts.keyword, conditions: opts.conditions ?? [] } },
    ...steps.map((s, i) => ({ ...s, position: { x: 0, y: (i + 1) * 100 } }))];
  const edges: FlowGraph['edges'] = [];
  const chain = ['start', ...steps.map((s) => s.id)];
  for (let i = 0; i < chain.length - 1; i++) {
    if (opts.noChain?.includes(chain[i]!)) continue;
    edges.push({ id: `e${i}`, source: chain[i]!, target: chain[i + 1]!, sourceHandle: 'next' });
  }
  extraEdges.forEach(([s, t, h], i) => edges.push({ id: `x${i}`, source: s, target: t, sourceHandle: h }));
  return createFlow({ name: `Flow ${++n}`, graph: { nodes, edges } as FlowGraph, settings: opts.stopStages ? { stopStages: opts.stopStages as never } : undefined, active: true });
}

function wasiEvent(body: object) {
  const raw = Buffer.from(JSON.stringify(body));
  return { raw, sig: `sha256=${crypto.createHmac('sha256', 'whsec-test').update(raw).digest('hex')}` };
}
const inbound = (phone: string, text: string, id = crypto.randomUUID()) => handleWasiEvent({
  event: 'message.received',
  data: { message_id: `wamid.${id}`, contact: { wa_id: phone.replace('+', ''), name: 'Ravi Kumar' }, message: { body: text, sent_at: new Date().toISOString() } },
});

beforeAll(async () => {
  for (const t of DEFAULT_TEMPLATES) await sql()`insert into crm_message_templates (key, name, body) values (${t.key}, ${t.name}, ${t.body}) on conflict (key) do nothing`;
  await sql()`insert into crm_message_templates (key, name, body, wasi_template) values ('welcome', 'Welcome', 'Hi {{name}}, thank you for your enquiry!', 'difai_welcome')`;
  const f = await seedFirm('Sales admin firm', 'Firm');
  const a = await seedUser(f.id, { isSuperadmin: true, role: 'Managing Partner', name: 'Asha Admin' });
  admin = { id: a.id, email: a.email };
});

beforeEach(async () => {
  wa.calls.length = 0;
  wa.consent.length = 0;
  wa.fail = null;
  wa.templates = [{ name: 'difai_welcome', status: 'APPROVED', category: 'Marketing', language: 'en', body: 'Hi {{name}}', params: ['name'] }];
  vi.useRealTimers();
  await sql()`delete from automation_rules`;
  await sql()`delete from wa_flows`;
  await sql()`delete from crm_leads`;
  await sql()`delete from crm_messages`;
  await sql()`delete from crm_notifications`;
  await sql()`delete from demo_requests`;
  await setLive(false);
});
afterEach(() => { vi.useRealTimers(); });

// =============================================================================
describe('pipeline', () => {
  it('records the move and fires STAGE_CHANGED on every entry to a stage', async () => {
    await rule('STAGE_CHANGED', [TASK], { conditions: [{ field: 'stage', op: 'eq', value: 'CONTACTED' }] });
    const l = await lead();
    for (const to of ['CONTACTED', 'NEW', 'CONTACTED'] as const) await moveStage({ leadId: l.id, to });
    expect(await tasks(l.id)).toBe(2);
    const [a] = await sql()<{ n: number }[]>`select count(*)::int as n from crm_activities where lead_id = ${l.id}::uuid and type = 'STAGE_CHANGE'`;
    expect(a!.n).toBe(3);
  });

  it('needs a reason for LOST, and clears closing data when reopened', async () => {
    const l = await lead({ value: 699 });
    await expect(moveStage({ leadId: l.id, to: 'LOST', lostReason: '  ' })).rejects.toMatchObject({ status: 400 });
    expect((await moveStage({ leadId: l.id, to: 'LOST', lostReason: 'Price' })).lostReason).toBe('Price');
    const won = await moveStage({ leadId: l.id, to: 'WON' });
    expect([won.lostReason, won.dealValue, !!won.wonAt]).toEqual([null, 699, true]);
    expect((await moveStage({ leadId: l.id, to: 'PLAN_CHOSEN' })).wonAt).toBeNull();
  });

  it('system moves never go backwards or reopen a closed lead', async () => {
    expect([isForward('NEW', 'QUALIFIED'), isForward('PLAN_CHOSEN', 'DEMO_BOOKED'), isForward('LOST', 'QUALIFIED'), isForward('WON', 'WON')]).toEqual([true, false, false, false]);
    const l = await lead({ stage: 'PLAN_CHOSEN' });
    expect((await moveStage({ leadId: l.id, to: 'DEMO_BOOKED', forwardOnly: true })).stage).toBe('PLAN_CHOSEN');
  });

  it('an unknown lead is a 404', async () => {
    await expect(moveStage({ leadId: crypto.randomUUID(), to: 'WON' })).rejects.toMatchObject({ status: 404 });
  });

  it('column totals count every lead, not only the cards loaded', async () => {
    for (let i = 0; i < 60; i++) await lead({ value: 10 });
    const col = (await getBoard()).find((c) => c.stage === 'NEW')!;
    expect([col.leads.length, col.count, col.value]).toEqual([50, 60, 600]);
    expect((await getBoard()).map((c) => c.stage)).not.toContain('DISQUALIFIED');
  });

  it('a temperature change fires TEMPERATURE_CHANGED once', async () => {
    await rule('TEMPERATURE_CHANGED', [TASK], { conditions: [{ field: 'temperature', op: 'eq', value: 'HOT' }] });
    const l = await lead();
    await setTemperature(l.id, 'HOT', admin.id);
    await setTemperature(l.id, 'HOT', admin.id); // no change: no new event
    expect(await tasks(l.id)).toBe(1);
  });
});

// =============================================================================
describe('rules', () => {
  it('matches conditions', () => {
    const l = { temperature: 'HOT', value: 699, accountType: null };
    expect(evaluateConditions([], l)).toBe(true);
    expect(evaluateConditions([{ field: 'temperature', op: 'in', value: ['HOT', 'WARM'] }, { field: 'value', op: 'gte', value: 699 }], l)).toBe(true);
    expect(evaluateConditions([{ field: 'value', op: 'lte', value: 10 }], l)).toBe(false);
    expect(evaluateConditions([{ field: 'value', op: 'eq', value: 699 }], { value: '699.00' })).toBe(true);
    expect(evaluateConditions([{ field: 'accountType', op: 'neq', value: 'student' }], l)).toBe(true);
    expect(evaluateConditions([{ field: 'value', op: 'gte', value: 0 }], { value: null })).toBe(false);
  });

  it('runs once per event, even when called twice at the same time', async () => {
    await rule('LEAD_CREATED', [TASK]);
    const l = await lead();
    const ctx = { leadId: l.id, refKey: `created:${l.id}` };
    await Promise.all([fireTrigger('LEAD_CREATED', ctx), fireTrigger('LEAD_CREATED', ctx)]);
    expect(await tasks(l.id)).toBe(1);
  });

  it('a failed action is recorded and the next action still runs', async () => {
    const r = await rule('LEAD_CREATED', [send('demo_reminder'), TASK]);
    const l = await lead();
    expect(await fireTrigger('LEAD_CREATED', { leadId: l.id, refKey: 'x' })).toBe(1);
    expect(await tasks(l.id)).toBe(1);
    const [run] = await sql()<{ status: string; detail: string }[]>`select status, detail from automation_runs where rule_id = ${r.id}::uuid`;
    expect(run).toMatchObject({ status: 'ERROR', detail: expect.stringContaining('no value for date, time') });
    expect(await outCount(l.id)).toBe(0); // never a message with a hole in it
  });

  it('sends nothing to a customer who opted out', async () => {
    await rule('LEAD_CREATED', [send('followup_nudge')]);
    const l = await lead({ message_opt_in: false });
    await fireTrigger('LEAD_CREATED', { leadId: l.id, refKey: 'x' });
    expect(await outCount(l.id)).toBe(0);
  });

  it('rejects invalid rules, also through a partial edit; pausing always works', async () => {
    await expect(rule('LEAD_CREATED', [send('nope')])).rejects.toMatchObject({ status: 400 });
    await expect(rule('NO_RESPONSE', [TASK], { delayMinutes: 1 })).rejects.toThrow();
    await expect(rule('LEAD_CREATED', [TASK], { conditions: [{ field: 'stage', op: 'eq', value: 'NOPE' }] })).rejects.toThrow();
    const r = await rule('NO_RESPONSE', [TASK], { delayMinutes: 60 });
    await expect(updateRule(r.id, { delayMinutes: 0 })).rejects.toThrow();
    await expect(updateRule(crypto.randomUUID(), { active: false })).rejects.toMatchObject({ status: 404 });
    expect((await updateRule(r.id, { active: false })).active).toBe(false);
  });

  it('every default rule, template and flow is valid', async () => {
    for (const r of DEFAULT_RULES) await createRule(r);
    const keys = new Set(DEFAULT_TEMPLATES.map((t) => t.key));
    for (const f of DEFAULT_FLOWS) expect([f.name, flowProblems(f.graph, keys)]).toEqual([f.name, []]);
    for (const f of DEFAULT_FLOWS) await createFlow({ name: f.name, graph: f.graph, settings: { stopStages: f.stopStages }, active: true });
  });

  it('shows how many leads a no-contact rule would reach before it is switched on', async () => {
    const r = await rule('NO_RESPONSE', [TASK], { delayMinutes: 3 * 1440 });
    await lead({ last_contact_at: ago(4 * DAY) });
    await lead({ last_contact_at: ago(1 * DAY) });
    await lead({ last_contact_at: ago(5 * DAY), stage: 'WON' });
    expect(await ruleReach(r.id)).toBe(1);
  });
});

// =============================================================================
describe('scheduled rules', () => {
  async function demoLead(startAt: Date) {
    const [d] = await sql()<{ id: string }[]>`insert into demo_requests (name, email, phone, demo_type, scheduled_at, phone_verified)
      values ('Ravi Kumar', 'ravi@example.com', ${`+9197${String(10_000_000 + ++n).slice(-8)}`}, 'schedule', ${startAt}, true) returning id`;
    await syncDemoBooking(d!.id);
    const [l] = await sql()<{ id: string }[]>`select id from crm_leads where demo_request_id = ${d!.id}::uuid`;
    return { demoId: d!.id, leadId: l!.id };
  }

  it('a 24-hour and a 2-hour reminder send one message each, and again after a reschedule', async () => {
    for (const delayMinutes of [1440, 120]) await rule('APPOINTMENT_REMINDER', [send('demo_reminder')], { delayMinutes });
    const startAt = new Date(Date.now() + 23 * HOUR);
    const { demoId, leadId } = await demoLead(startAt);
    expect((await leadRow(leadId)).stage).toBe('DEMO_BOOKED');
    await runScheduledAutomations();
    await runScheduledAutomations();
    expect(await outCount(leadId)).toBe(1);
    expect((await messages(leadId))[0]!.body).toMatch(/demo call is on .+ at .+\./);
    await runScheduledAutomations(new Date(startAt.getTime() - HOUR));
    expect(await outCount(leadId)).toBe(2);
    await sql()`update demo_requests set scheduled_at = ${new Date(Date.now() + 22 * HOUR)} where id = ${demoId}::uuid`;
    await runScheduledAutomations();
    expect(await outCount(leadId)).toBe(3);
  });

  it('a demo booking fires APPOINTMENT_BOOKED with the date and time', async () => {
    await rule('APPOINTMENT_BOOKED', [send('demo_confirmation')]);
    const { leadId } = await demoLead(ist(11, 2));
    const [m] = await messages(leadId);
    expect(m!.body).toContain('11:00 am');
  });

  it('each no-contact rule waits for its own delay and nudges once per silence', async () => {
    const T = ist(11);
    const three = await rule('NO_RESPONSE', [send('followup_nudge')], { delayMinutes: 3 * 1440 });
    const seven = await rule('NO_RESPONSE', [TASK], { delayMinutes: 7 * 1440 });
    const l = await lead({ last_contact_at: new Date(T.getTime() - 4 * DAY) });
    await lead({ last_contact_at: new Date(T.getTime() - 4 * DAY), stage: 'LOST', lost_reason: 'x' });
    const runs = async () => [
      (await sql()<{ n: number }[]>`select count(*)::int as n from automation_runs where rule_id = ${three.id}::uuid`)[0]!.n,
      (await sql()<{ n: number }[]>`select count(*)::int as n from automation_runs where rule_id = ${seven.id}::uuid`)[0]!.n,
    ];
    await runScheduledAutomations(T);
    expect(await runs()).toEqual([1, 0]);
    await runScheduledAutomations(new Date(T.getTime() + 4 * DAY));
    expect(await runs()).toEqual([1, 1]);
    // Automated messages are not contact: the nudge did not reset the silence.
    expect((await leadRow(l.id)).last_contact_at).toEqual(new Date(T.getTime() - 4 * DAY));
    await sql()`update crm_leads set last_contact_at = ${T} where id = ${l.id}::uuid`; // the customer wrote back
    await runScheduledAutomations(new Date(T.getTime() + 4 * DAY));
    expect(await runs()).toEqual([2, 1]);
  });

  it('no-contact nudges wait for the morning', async () => {
    const r = await rule('NO_RESPONSE', [TASK], { delayMinutes: 60 });
    await lead({ last_contact_at: new Date(ist(22).getTime() - DAY) });
    await runScheduledAutomations(ist(22));
    expect((await sql()<{ n: number }[]>`select count(*)::int as n from automation_runs where rule_id = ${r.id}::uuid`)[0]!.n).toBe(0);
  });

  it('reaches every stale lead, not only the first page', async () => {
    const r = await rule('NO_RESPONSE', [{ type: 'SET_FOLLOW_UP', inHours: 1 }], { delayMinutes: 60 });
    for (let i = 0; i < 210; i++) await lead({ created_at: ago(DAY) });
    await runScheduledAutomations(ist(11));
    expect((await sql()<{ n: number }[]>`select count(*)::int as n from automation_runs where rule_id = ${r.id}::uuid`)[0]!.n).toBe(210);
  }, 120_000);
});

// =============================================================================
describe('sending', () => {
  it('stores messages as simulated until the owner goes live, and going live needs a test first', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); // daytime: a rule's MARKETING send keeps to quiet hours
    vi.setSystemTime(ist(11));
    await rule('LEAD_CREATED', [send('followup_nudge')]);
    const l = await consented();
    await fireTrigger('LEAD_CREATED', { leadId: l.id, refKey: 'x' });
    expect((await messages(l.id))[0]!.status).toBe('SIMULATED');
    expect(wa.calls).toHaveLength(0);
    await expect(updateSettings({ sendMode: 'live' }, admin)).rejects.toMatchObject({ status: 400 });
  });

  it('live: free text inside 24 hours of their last message, buttons when the step has them', async () => {
    await setLive(true);
    const l = await consented({ last_inbound_at: ago(HOUR) });
    const f = await flow('MANUAL', [{ id: 'm', type: 'message', data: { templateKey: 'followup_nudge', buttons: ['Yes', 'No'] } }]);
    await startFlow(f.id, l.id, { refKey: 'k', replying: true });
    expect(wa.calls[0]!.msg).toMatchObject({ type: 'buttons', buttons: ['Yes', 'No'] });
    expect(wa.calls[0]!.msg.body).toContain('Hi Ravi, just checking in');
    expect((await messages(l.id))[0]!.status).toBe('SENT');
  });

  it('live: outside the window only an approved Wasi template goes out', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); // daytime: a rule's MARKETING send keeps to quiet hours
    vi.setSystemTime(ist(11));
    await setLive(true);
    await rule('LEAD_CREATED', [send('followup_nudge')]);
    const r2 = await rule('LEAD_CREATED', [send('welcome')]);
    const l = await consented({ last_inbound_at: ago(2 * DAY) });
    await fireTrigger('LEAD_CREATED', { leadId: l.id, refKey: 'x' });
    const msgs = await messages(l.id);
    expect(msgs.find((m) => m.status === 'FAILED')!.error).toMatch(/no approved Wasi template/);
    expect(wa.calls).toEqual([{ phone: l.phone, msg: { type: 'template', template: 'difai_welcome', params: { name: 'Ravi' } } }]);
    // Wasi refuses: recorded on the message and on the rule.
    wa.fail = 'Wasi 400: template paused';
    const l2 = await consented({ last_inbound_at: null });
    await fireTrigger('LEAD_CREATED', { leadId: l2.id, refKey: 'y' });
    expect((await messages(l2.id)).map((m) => m.status)).toEqual(['FAILED', 'FAILED']);
    const [run] = await sql()<{ detail: string }[]>`select detail from automation_runs where rule_id = ${r2.id}::uuid and ref_key = 'y'`;
    expect(run!.detail).toContain('template paused');
  });

  it('a rule skips its message when a flow messaged the lead in the last 10 minutes', async () => {
    const f = await flow('LEAD_CREATED', [{ id: 'm', type: 'message', data: { templateKey: 'whatsapp_welcome', buttons: [] } }]);
    await rule('LEAD_CREATED', [send('followup_nudge'), TASK]);
    await rule('APPOINTMENT_BOOKED', [send('followup_nudge')]);
    const l = await consented();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(ist(11));
    await fireTrigger('LEAD_CREATED', { leadId: l.id, refKey: 'x' });
    expect((await messages(l.id)).map((m) => m.body.slice(0, 20))).toEqual(['Hi Ravi, thank you f']);
    expect(await tasks(l.id)).toBe(1);
    // Confirmations are always sent.
    await fireTrigger('APPOINTMENT_BOOKED', { leadId: l.id, refKey: 'b' });
    expect(await outCount(l.id)).toBe(2);
    expect(f.active).toBe(true);
  });
});

// =============================================================================
describe('WhatsApp flows', () => {
  const waitStep = (id: string, minutes: number) => ({ id, type: 'wait', data: { minutes } });
  const msgStep = (id: string, templateKey: string, buttons: string[] = []) => ({ id, type: 'message', data: { templateKey, buttons } });

  it('a trigger starts the flow; a wait hands over to the job; the run completes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(ist(11));
    await flow('LEAD_CREATED', [msgStep('m0', 'signup_day0'), waitStep('w', 1440), msgStep('m1', 'signup_day1')], [], { conditions: [{ field: 'source', op: 'eq', value: 'SIGNUP' }] });
    const l = await consented({ source: 'SIGNUP' });
    const other = await lead({ source: 'DEMO' });
    await fireTrigger('LEAD_CREATED', { leadId: l.id, refKey: `created:${l.id}` });
    await fireTrigger('LEAD_CREATED', { leadId: other.id, refKey: `created:${other.id}` });
    expect(await runOf(other.id)).toBeUndefined();
    expect(await outCount(l.id)).toBe(1);
    let run = await runOf(l.id);
    expect(run).toMatchObject({ status: 'ACTIVE', current_node_id: 'm1' });
    expect(run!.next_run_at!.getTime()).toBe(ist(11, 1).getTime());
    await continueDueRuns(ist(12)); // not yet
    expect(await outCount(l.id)).toBe(1);
    vi.setSystemTime(ist(11, 1));
    await continueDueRuns(ist(11, 1));
    expect(await outCount(l.id)).toBe(2);
    run = await runOf(l.id);
    expect(run!.status).toBe('COMPLETED');
    // The same event never starts it twice.
    await fireTrigger('LEAD_CREATED', { leadId: l.id, refKey: `created:${l.id}` });
    expect((await sql()<{ n: number }[]>`select count(*)::int as n from wa_flow_runs where lead_id = ${l.id}::uuid`)[0]!.n).toBe(1);
  });

  it('sends nothing from 21:00 to 09:00 IST, unless answering the customer', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(ist(22));
    const f = await flow('MANUAL', [msgStep('m', 'followup_nudge')]);
    const l = await consented();
    await startFlow(f.id, l.id, { refKey: 'night' });
    expect(await outCount(l.id)).toBe(0);
    expect((await runOf(l.id))!.next_run_at!.getTime()).toBe(quietHoursEnd(ist(22)).getTime());
    expect(quietHoursEnd(ist(22)).getTime()).toBe(ist(9, 1).getTime());
    vi.setSystemTime(ist(9, 1));
    await continueDueRuns(ist(9, 1));
    expect(await outCount(l.id)).toBe(1);
    // A reply at night is answered at once.
    vi.setSystemTime(ist(23));
    const l2 = await consented();
    await startFlow(f.id, l2.id, { refKey: 'reply', replying: true });
    expect(await outCount(l2.id)).toBe(1);
  });

  it('wait for reply: a button, a number or words pick the branch; silence takes the timeout', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(ist(11));
    expect([matchReply(['Book a demo', 'See plans'], 'see plans'), matchReply(['A', 'B', 'C'], '2'), matchReply(['Not now', 'Now'], 'not now thanks'), matchReply(['Yes'], 'maybe')]).toEqual([1, 1, 0, -1]);
    const f = await flow('MANUAL', [
      msgStep('ask', 'whatsapp_welcome', ['Book a demo', 'See plans']),
      { id: 'pick', type: 'wait_reply', data: { options: ['Book a demo', 'See plans'], timeoutMinutes: 60 } },
      msgStep('demo', 'whatsapp_demo'),
      msgStep('plans', 'whatsapp_plans'),
      msgStep('late', 'followup_nudge'),
    ], [['pick', 'demo', 'opt:0'], ['pick', 'plans', 'opt:1'], ['pick', 'late', 'timeout']], { noChain: ['pick', 'demo', 'plans'] });

    const a = await lead();
    await startFlow(f.id, a.id, { refKey: 'a' });
    expect((await runOf(a.id))!.status).toBe('WAITING_REPLY');
    await inbound(a.phone, '2');
    expect((await messages(a.id)).map((m) => m.body.slice(0, 22))).toEqual(['Hi Ravi, thank you for', '2', 'You can compare the Di']);
    expect((await runOf(a.id))!.status).toBe('COMPLETED');

    const b = await consented(); // its timeout branch is a MARKETING message
    await startFlow(f.id, b.id, { refKey: 'b' });
    vi.setSystemTime(ist(12, 0));
    await continueDueRuns(new Date(ist(11).getTime() + 61 * MIN));
    expect((await messages(b.id)).at(-1)!.body).toContain('just checking in');

    // A reply nobody planned for ends the run and tells a person.
    vi.setSystemTime(ist(11));
    const c = await lead();
    await startFlow(f.id, c.id, { refKey: 'c' });
    await inbound(c.phone, 'What does it cost for 3 people?');
    expect(await runOf(c.id)).toMatchObject({ status: 'STOPPED', stop_reason: 'Unexpected reply' });
    const [note] = await sql()<{ title: string; body: string }[]>`select title, body from crm_notifications where lead_id = ${c.id}::uuid`;
    expect(note!.body).toContain('What does it cost');
  });

  it('STOP stops promotions and ends marketing runs; STOP ALL opts out; START opts back in; duplicates are ignored', async () => {
    const f = await flow('MANUAL', [{ id: 'pick', type: 'wait_reply', data: { options: ['Yes'], timeoutMinutes: 60 } }, { id: 'e', type: 'end', data: {} }], [['pick', 'e', 'timeout']], { noChain: ['pick'] });
    const l = await lead();
    await startFlow(f.id, l.id, { refKey: 'k' });
    const id = crypto.randomUUID();
    await inbound(l.phone, 'STOP', id);
    await inbound(l.phone, 'STOP', id); // Wasi redelivers
    expect((await leadRow(l.id)).message_opt_in).toBe(true); // demo and payment messages still go
    expect((await leadRow(l.id)).marketing_opt_out_at).not.toBeNull();
    expect(await runOf(l.id)).toMatchObject({ status: 'STOPPED', stop_reason: 'Customer sent STOP' });
    expect((await messages(l.id)).filter((m) => m.direction === 'IN')).toHaveLength(1);
    await inbound(l.phone, 'stop all');
    expect((await leadRow(l.id)).message_opt_in).toBe(false);
    expect(await startFlow(f.id, l.id, { refKey: 'k2' })).toBeNull();
    await inbound(l.phone, 'Start');
    expect((await leadRow(l.id)).message_opt_in).toBe(true);
    expect((await leadRow(l.id)).marketing_opt_out_at).toBeNull();
  });

  it('a new number writing in becomes a WhatsApp lead, and the menu flow answers at once', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(ist(23)); // even at night: they wrote first
    const menu = DEFAULT_FLOWS.find((x) => x.name.startsWith('WhatsApp enquiry'))!;
    await createFlow({ name: menu.name, graph: menu.graph, settings: { stopStages: menu.stopStages }, active: true });
    await rule('MESSAGE_RECEIVED', [TASK]);
    const phone = '+919812300001';
    await inbound(phone, 'Hi DifAi, I saw your ad'); // a number DifAi does not know must name DifAi (shared WhatsApp number)
    const [l] = await sql()<{ id: string; source: string; last_inbound_at: Date | null }[]>`select id, source, last_inbound_at from crm_leads where phone = ${phone}`;
    expect(l!.source).toBe('WHATSAPP');
    expect((await messages(l!.id)).map((m) => m.direction)).toEqual(['IN', 'OUT']);
    expect(await tasks(l!.id)).toBe(1);
    await inbound(phone, 'Talk to us');
    expect((await leadRow(l!.id)).temperature).toBe('WARM');
    expect((await runOf(l!.id))!.status).toBe('COMPLETED');
  });

  it('a run stops when the lead reaches a stop stage; the paid flow starts on Paid', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(ist(11));
    await flow('LEAD_CREATED', [msgStep('m', 'signup_day0'), waitStep('w', 1440), msgStep('m1', 'signup_day1')]);
    await flow('STAGE_CHANGED', [msgStep('p', 'paid_day0')], [], { conditions: [{ field: 'stage', op: 'eq', value: 'WON' }], stopStages: ['LOST', 'DISQUALIFIED'] });
    const l = await consented();
    await fireTrigger('LEAD_CREATED', { leadId: l.id, refKey: 'c' });
    await moveStage({ leadId: l.id, to: 'WON' });
    const runs = await sql()<{ status: string; stop_reason: string | null }[]>`select status, stop_reason from wa_flow_runs where lead_id = ${l.id}::uuid order by started_at`;
    expect(runs).toEqual([{ status: 'STOPPED', stop_reason: 'Lead moved to Paid' }, { status: 'COMPLETED', stop_reason: null }]);
    expect((await messages(l.id)).map((m) => m.body.slice(0, 30))).toEqual(['Hi Ravi, welcome to DifAi. You', 'Hi Ravi, your DifAi plan is on']);
  });

  it('flows and rules that trigger each other stop at the depth limit', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(ist(11));
    await flow('STAGE_CHANGED', [{ id: 'a', type: 'action', data: { actions: [{ type: 'SET_STAGE', stage: 'DEMO_BOOKED' }] } }], [], { conditions: [{ field: 'stage', op: 'eq', value: 'QUALIFIED' }] });
    await flow('STAGE_CHANGED', [{ id: 'a', type: 'action', data: { actions: [{ type: 'SET_STAGE', stage: 'QUALIFIED' }] } }], [], { conditions: [{ field: 'stage', op: 'eq', value: 'DEMO_BOOKED' }] });
    const l = await lead();
    await moveStage({ leadId: l.id, to: 'QUALIFIED' });
    const [a] = await sql()<{ n: number }[]>`select count(*)::int as n from crm_activities where lead_id = ${l.id}::uuid and type = 'STAGE_CHANGE'`;
    expect(a!.n).toBeLessThanOrEqual(MAX_DEPTH + 2);
    expect(a!.n).toBeGreaterThan(1);
  });

  it('a flow is checked when it is switched on, not while it is a draft', async () => {
    const loop: FlowGraph = { nodes: [
      { id: 'start', type: 'start', position: { x: 0, y: 0 }, data: { trigger: 'MANUAL', conditions: [] } },
      { id: 'm', type: 'message', position: { x: 0, y: 1 }, data: { templateKey: 'followup_nudge', buttons: [] } },
      { id: 'c', type: 'condition', position: { x: 0, y: 2 }, data: { conditions: [{ field: 'temperature', op: 'eq', value: 'HOT' }] } },
    ], edges: [
      { id: '1', source: 'start', target: 'm', sourceHandle: 'next' },
      { id: '2', source: 'm', target: 'c', sourceHandle: 'next' },
      { id: '3', source: 'c', target: 'm', sourceHandle: 'no' },
    ] };
    expect(hasLoopWithoutWait(loop)).toBe(true);
    const draft = await createFlow({ name: 'Draft loop', graph: loop });
    expect(draft.active).toBe(false);
    await expect(updateFlow(draft.id, { active: true })).rejects.toMatchObject({ status: 400 });
    const missing = { ...loop, edges: loop.edges.slice(0, 1), nodes: [...loop.nodes.slice(0, 1), { ...loop.nodes[1]!, data: { templateKey: 'gone', buttons: [] } }] };
    expect(flowProblems(missing as FlowGraph, new Set(['followup_nudge']))).toEqual(['A Message step uses the template "gone", which does not exist or is switched off.']);
  });

  it('a failed message fails the run and tells a person', async () => {
    await setLive(true);
    const f = await flow('MANUAL', [msgStep('m', 'followup_nudge')]); // no Wasi template, window closed
    const l = await consented();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(ist(11));
    await startFlow(f.id, l.id, { refKey: 'k' });
    expect((await runOf(l.id))!.status).toBe('FAILED');
    expect((await sql()<{ n: number }[]>`select count(*)::int as n from crm_notifications where lead_id = ${l.id}::uuid`)[0]!.n).toBeGreaterThan(0);
  });


  it('an old flow without onSendFail: a MARKETING step for a lead without consent stops the run (no message, no alert); utility steps still go', async () => {
    // The 4 old flows are unchanged, but in production almost no lead has consent: switched on, they stop at their
    // first MARKETING step (signup_day0, paid_day0, student_day0...). See whatsapp-nurture-v2.md.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(ist(11));
    await flow('LEAD_CREATED', [msgStep('m0', 'signup_day0'), waitStep('w', 1440), msgStep('m1', 'signup_day1')]);
    const l = await lead();
    await fireTrigger('LEAD_CREATED', { leadId: l.id, refKey: `created:${l.id}` });
    expect(await runOf(l.id)).toMatchObject({ status: 'STOPPED', stop_reason: 'Message not sent: No WhatsApp consent recorded for marketing messages' });
    expect(await outCount(l.id)).toBe(0);
    expect((await sql()<{ n: number }[]>`select count(*)::int as n from crm_notifications where lead_id = ${l.id}::uuid`)[0]!.n).toBe(0);
    // A UTILITY step (the WhatsApp menu replies) needs no consent.
    const u = await flow('MANUAL', [msgStep('w0', 'whatsapp_welcome')]);
    const l2 = await lead();
    await startFlow(u.id, l2.id, { refKey: 'u' });
    expect((await runOf(l2.id))!.status).toBe('COMPLETED');
    expect(await outCount(l2.id)).toBe(1);
  });
  it('opting out by hand stops the lead\'s runs', async () => {
    const f = await flow('MANUAL', [{ id: 'pick', type: 'wait_reply', data: { options: ['Yes'], timeoutMinutes: 60 } }, { id: 'e', type: 'end', data: {} }], [['pick', 'e', 'timeout']], { noChain: ['pick'] });
    const l = await lead();
    await startFlow(f.id, l.id, { refKey: 'k' });
    await updateLead(l.id, { messageOptIn: false }, admin.id);
    expect((await runOf(l.id))!.status).toBe('STOPPED');
  });
});

// =============================================================================
describe('where leads come from', () => {
  async function owner(opts: { phone?: string; plan?: string | null; paid?: boolean; accountType?: string } = {}) {
    const firm = await seedFirm(`Owner firm ${++n}`, 'Solo');
    const u = await seedUser(firm.id, { name: 'Priya Raman', role: 'Solo Advocate' });
    const phone = opts.phone ?? `+9196${String(10_000_000 + n).slice(-8)}`;
    await sql()`update users set phone = ${phone}, phone_verified_at = now(), account_type = ${opts.accountType ?? 'advocate'} where id = ${u.id}::uuid`;
    await sql()`update firms set selected_plan = ${opts.plan ?? null}, plan_status = ${opts.paid ? 'active' : 'trial'}, free_plan = false,
      mrr_inr = ${opts.paid ? 699 : 0}, is_demo = false where id = ${firm.id}::uuid`;
    return { userId: u.id, firmId: firm.id, phone };
  }
  const leadOf = async (phone: string) => (await sql()<{ id: string; stage: string; source: string; user_id: string | null; deal_value: string | null; account_type: string | null }[]>`
    select id, stage, source, user_id, deal_value, account_type from crm_leads where phone = ${phone}`)[0];

  it('a sign-up becomes a lead once and fires LEAD_CREATED once; plan and payment move it forward', async () => {
    await rule('LEAD_CREATED', [TASK]);
    const o = await owner();
    await syncAccountOwner(o.userId);
    await syncAccountOwner(o.userId);
    const l = await leadOf(o.phone);
    expect(l).toMatchObject({ stage: 'NEW', source: 'SIGNUP', user_id: o.userId, account_type: 'advocate' });
    expect(await tasks(l!.id)).toBe(1);
    await sql()`update firms set selected_plan = 'chambers' where id = ${o.firmId}::uuid`;
    await syncAccountOwner(o.userId);
    expect(await leadOf(o.phone)).toMatchObject({ stage: 'PLAN_CHOSEN', account_type: 'chambers' });
    await sql()`update firms set plan_status = 'active', mrr_inr = 1699 where id = ${o.firmId}::uuid`;
    await syncAccountOwner(o.userId);
    expect(await leadOf(o.phone)).toMatchObject({ stage: 'WON', deal_value: '1699.00' });
  });

  it('two accounts with one phone number: the lead stays with the first, no flip, no repeated history', async () => {
    const a = await owner();
    const b = await owner({ phone: a.phone });
    await syncAccountOwner(a.userId);
    for (let i = 0; i < 3; i++) { await syncAccountOwner(b.userId); await syncAccountOwner(a.userId); }
    const l = await leadOf(a.phone);
    expect(l!.user_id).toBe(a.userId);
    const [h] = await sql()<{ n: number }[]>`select count(*)::int as n from crm_activities where lead_id = ${l!.id}::uuid and title = 'Signed up on difai.in'`;
    expect(h!.n).toBe(1);
    // The first account is deleted: the second may take the lead over then.
    await sql()`delete from users where id = ${a.userId}::uuid`;
    await syncAccountOwner(b.userId);
    expect((await leadOf(a.phone))!.user_id).toBe(b.userId);
  });

  it('invited members, superadmins and demo firms are not leads', async () => {
    const o = await owner();
    const member = await seedUser(o.firmId, { role: 'Associate' });
    await sql()`update users set phone = '+919811100002', phone_verified_at = now(), created_at = now() + interval '1 minute' where id = ${member.id}::uuid`;
    await syncAccountOwner(member.id);
    await syncAccountOwner(admin.id);
    expect(await leadOf('+919811100002')).toBeUndefined();
  });

  it('a demo lead who then signs up keeps the same lead', async () => {
    const phone = '+919811100003';
    const [d] = await sql()<{ id: string }[]>`insert into demo_requests (name, email, phone, demo_type, scheduled_at) values ('Priya', 'p@example.com', ${phone}, 'schedule', ${ist(11, 3)}) returning id`;
    await syncDemoBooking(d!.id);
    const before = await leadOf(phone);
    expect(before).toMatchObject({ source: 'DEMO', stage: 'DEMO_BOOKED' });
    const o = await owner({ phone, plan: 'advocate' });
    await syncAccountOwner(o.userId);
    expect(await leadOf(phone)).toMatchObject({ id: before!.id, user_id: o.userId, stage: 'PLAN_CHOSEN' });
  });
});

describe('webhook signature', () => {
  it('accepts only the body Wasi signed with the secret', () => {
    const { raw, sig } = wasiEvent({ event: 'message.received' });
    expect(verifyWasiSignature(raw, sig)).toEqual({ ok: true });
    expect(verifyWasiSignature(Buffer.from('{"event":"x"}'), sig)).toMatchObject({ ok: false, status: 401 });
    expect(verifyWasiSignature(raw, undefined)).toMatchObject({ ok: false, status: 401 });
  });
});

describe('"contacted" means a person at DifAi called or messaged them (admin accuracy, 0162)', () => {
  it('a message from the lead sets last_inbound_at only: a new lead who wrote in is still "not contacted"', async () => {
    const phone = '+919812300088';
    await inbound(phone, 'Hi DifAi, what is the price?');
    const [l] = await sql()<{ id: string; last_contact_at: Date | null; last_inbound_at: Date | null }[]>`
      select id, last_contact_at, last_inbound_at from crm_leads where phone = ${phone}`;
    expect(l!.last_inbound_at).not.toBeNull();
    expect(l!.last_contact_at).toBeNull();
    // An existing lead a person spoke to keeps that time when they write again.
    const spoke = ago(3 * DAY);
    await sql()`update crm_leads set last_contact_at = ${spoke} where id = ${l!.id}::uuid`;
    await inbound(phone, 'Hi again');
    const row = await leadRow(l!.id);
    expect(row.last_contact_at).toEqual(spoke);
    expect((row.last_inbound_at as Date).getTime()).toBeGreaterThan(spoke.getTime());
  });

  it('the no-response rule still counts them writing in as spoken to, and keeps its dedupe key', async () => {
    const T = ist(11); // inside sending hours
    const before = (ms: number) => new Date(T.getTime() - ms);
    const r = await rule('NO_RESPONSE', [TASK], { delayMinutes: 3 * 1440 });
    // Wrote in a day ago, never contacted, came in 10 days ago: not nudged.
    const wrote = await lead({ created_at: before(10 * DAY), last_contact_at: null, last_inbound_at: before(DAY) });
    // Quiet for 4 days since they last wrote (a person called 5 days ago): nudged once, keyed on the later time.
    const lastIn = before(4 * DAY);
    const quiet = await lead({ created_at: before(10 * DAY), last_contact_at: before(5 * DAY), last_inbound_at: lastIn });
    expect(await ruleReach(r.id)).toBe(1);
    await runScheduledAutomations(T);
    await runScheduledAutomations(T); // once per silence
    const runs = await sql()<{ ref_key: string }[]>`select ref_key from automation_runs where rule_id = ${r.id}::uuid`;
    expect(runs).toEqual([{ ref_key: `stale:${quiet.id}:${lastIn.toISOString()}` }]);
    expect(await tasks(wrote.id)).toBe(0);
  });
});
