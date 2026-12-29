/**
 * "Test on my phone" (services/sales/flow-test.ts) against real Postgres:
 * waits skipped and messages sent at night too, the "no reply" path after the
 * reply time, a real reply followed, branches picked by facts, the test run
 * never due for the jobs worker, consent recorded, the guards (a real run,
 * STOP ALL, a stop stage), and a new number made a test lead without the
 * "new lead" automations. Wasi and email are mocked; phone numbers are dummies.
 */
import { vi } from 'vitest';

vi.hoisted(() => { Object.assign(process.env, { WEB_PUBLIC_BASE_URL: 'https://difai.example', WASI_WEBHOOK_SECRET: 'whsec-test' }); });
const wa = vi.hoisted(() => ({ calls: [] as Array<{ phone: string; msg: { type: string; body?: string } }>, consent: [] as Array<{ phone: string; status: string }> }));
vi.mock('../whatsapp.service', () => ({
  WindowClosedError: class extends Error {},
  whatsappService: {
    sendOtp: async () => null,
    sendTemplate: async () => undefined,
    sendSales: async (phone: string, msg: { type: string; body?: string }) => { wa.calls.push({ phone, msg }); return { id: `wasi-${wa.calls.length}`, wamid: `wamid.t.${wa.calls.length}.${Math.random()}` }; },
    listTemplates: async () => [],
    setConsent: async (phone: string, status: string) => { wa.consent.push({ phone, status }); },
    messageStatus: async () => ({ status: 'delivered', metaErrorCode: null }),
  },
}));
vi.mock('../email.service', () => ({ emailService: { send: async () => true } }));

import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FlowGraph } from '@lexdraft/types';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser } from '../../__tests__/integration-fixtures';
import { createFlow } from '../sales/admin.service';
import { continueDueRuns, replyOutcome, startFlow } from '../sales/flows.engine';
import { beginFlowTest, driveFlowTest, runFlowTest } from '../sales/flow-test';

const sql = () => getIntegrationSql();
const ACTOR = { id: null, email: 'admin@difai.example' };
let n = 0;

async function lead(data: Record<string, unknown> = {}) {
  n++;
  // last_inbound_at now: inside the 24-hour window, so these v1-style test templates go as text.
  const row = { name: 'Ravi Kumar', phone: `+9170000${String(n).padStart(5, '0')}`, source: 'MANUAL', stage: 'NEW', temperature: 'COLD', message_opt_in: true, last_inbound_at: new Date(), ...data };
  const [r] = await sql()<{ id: string; phone: string }[]>`insert into crm_leads ${sql()(row as never, Object.keys(row) as never)} returning id, phone`;
  return r!;
}

type Node = { id: string; type: string; data: Record<string, unknown> };
/** start -> steps in order; extra edges [from, to, handle]. */
async function flow(steps: Node[], extra: Array<[string, string, string]> = [], noChain: string[] = []) {
  const nodes = [{ id: 'start', type: 'start', position: { x: 0, y: 0 }, data: { trigger: 'MANUAL', conditions: [] } }, ...steps.map((s, i) => ({ ...s, position: { x: 0, y: (i + 1) * 100 } }))];
  const chain = ['start', ...steps.map((s) => s.id)];
  const edges: FlowGraph['edges'] = [];
  for (let i = 0; i < chain.length - 1; i++) if (!noChain.includes(chain[i]!)) edges.push({ id: `e${i}`, source: chain[i]!, target: chain[i + 1]!, sourceHandle: 'next' });
  extra.forEach(([s, t, h], i) => edges.push({ id: `x${i}`, source: s, target: t, sourceHandle: h }));
  return createFlow({ name: `Test flow ${++n}`, graph: { nodes, edges } as FlowGraph, settings: { stopStages: ['WON', 'LOST', 'DISQUALIFIED'] } as never, active: false });
}
const msg = (id: string, templateKey: string, window?: string): Node => ({ id, type: 'message', data: { templateKey, buttons: [], ...(window ? { window } : {}), onSendFail: 'skip' } });
const wait = (id: string, minutes: number): Node => ({ id, type: 'wait', data: { minutes } });
const outKeys = async (leadId: string) => (await sql()<{ template_key: string; status: string }[]>`
  select template_key, status from crm_messages where lead_id = ${leadId}::uuid and direction = 'OUT' order by created_at, id`).map((m) => `${m.template_key}:${m.status}`);

beforeAll(async () => {
  for (const [key, category, body] of [['ft_tip', 'MARKETING', 'Hi {{name}}, a tip.'], ['ft_two', 'MARKETING', 'Hi {{name}}, another tip.'], ['ft_utl', 'UTILITY', 'Hi {{name}}, your demo at {{time}}.'], ['ft_chambers', 'MARKETING', 'Hi {{name}}, for chambers.']] as const) {
    await sql()`insert into crm_message_templates (key, name, body, category) values (${key}, ${key}, ${body}, ${category})
      on conflict (key) do update set body = excluded.body, category = excluded.category, wasi_template = null, wasi_status = null`;
  }
  const f = await seedFirm('Flow test firm', 'Firm');
  await seedUser(f.id, { isSuperadmin: true, role: 'Managing Partner', name: 'Asha Admin' });
});

beforeEach(async () => {
  wa.calls.length = 0;
  wa.consent.length = 0;
  vi.useRealTimers();
  await sql()`delete from automation_rules`;
  await sql()`delete from wa_flows`;
  await sql()`delete from crm_leads`;
  await sql()`delete from crm_messages`;
  await sql()`delete from crm_tasks`;
  await sql()`delete from platform_settings where key = 'sales'`;
  await sql()`insert into platform_settings (key, value) values ('sales', ${sql().json({ sendMode: 'live' } as never)})`;
});
afterEach(() => { vi.useRealTimers(); });

describe('flow test: the whole flow now', () => {
  it('skips the waits, sends at night and over the caps, takes "no reply", and records consent', async () => {
    // 23:30 IST: quiet hours, and the evening window has passed.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-29T18:00:00Z'));
    const l = await lead();
    const f = await flow(
      [msg('m1', 'ft_tip', 'evening'), wait('w', 2 * 1440), msg('m2', 'ft_two', 'evening'), { id: 'r', type: 'wait_reply', data: { options: ['Yes'], timeoutMinutes: 4320 } }, msg('m3', 'ft_utl', 'utility'), { id: 'end', type: 'end', data: {} }],
      [['r', 'm3', 'timeout']], ['r'],
    );
    const r = await runFlowTest(f.id, { phone: l.phone, replyWaitSeconds: 0, gapSeconds: 1, deliveryWaitSeconds: 1 }, ACTOR);
    expect(r.status).toBe('COMPLETED');
    // The delivery check at the end asked WhatsApp: all three delivered.
    expect(await outKeys(l.id)).toEqual(['ft_tip:DELIVERED', 'ft_two:DELIVERED', 'ft_utl:DELIVERED']);
    expect(r.delivery).toMatchObject({ checked: 3, delivered: 3, failed: 0 });
    expect(r.sent).toBe(3);
    const outcomes = r.steps.map((s) => s.outcome);
    expect(outcomes).toContain('test: wait skipped');
    expect(outcomes).toContain('test: no reply, took "no reply"');
    expect(outcomes.some((o) => o.startsWith('held'))).toBe(false);
    const [c] = await sql()<{ whatsapp_consent_source: string | null }[]>`select whatsapp_consent_source from crm_leads where id = ${l.id}::uuid`;
    expect(c!.whatsapp_consent_source).toBe('admin_test');
    expect(wa.consent).toEqual([{ phone: l.phone, status: 'opted_in' }]);
  }, 30_000);

  it('the facts pick the branch', async () => {
    const l = await lead({ account_type: 'advocate' });
    const f = await flow(
      [{ id: 'c', type: 'condition', data: { conditions: [{ field: 'accountType', op: 'eq', value: 'chambers' }] } }, msg('solo', 'ft_tip'), msg('ch', 'ft_chambers')],
      [['c', 'ch', 'yes'], ['c', 'solo', 'no']], ['c', 'solo'],
    );
    await runFlowTest(f.id, { phone: l.phone, facts: { accountType: 'chambers' }, gapSeconds: 1, deliveryWaitSeconds: 0 }, ACTOR);
    expect(await outKeys(l.id)).toEqual(['ft_chambers:SENT']);
  }, 30_000);

  it('follows a real reply from the phone while it waits', async () => {
    const l = await lead({ whatsapp_consent_at: new Date() });
    const f = await flow(
      [msg('m1', 'ft_tip'), { id: 'r', type: 'wait_reply', data: { options: ['Keep it open', 'Close it'], timeoutMinutes: 4320 } },
        msg('kept', 'ft_utl'), msg('none', 'ft_two')],
      [['r', 'kept', 'opt:0'], ['r', 'none', 'timeout']], ['r', 'kept'],
    );
    const { graph, ...b } = await beginFlowTest(f.id, { phone: l.phone }, ACTOR);
    const driving = driveFlowTest(b.runId, graph, { phone: l.phone, replyWaitSeconds: 30, gapSeconds: 1, deliveryWaitSeconds: 0 });
    const until = Date.now() + 10_000;
    while (Date.now() < until) {
      const [s] = await sql()<{ status: string }[]>`select status from wa_flow_runs where id = ${b.runId}::uuid`;
      if (s!.status === 'WAITING_REPLY') break;
      await new Promise((res) => setTimeout(res, 100));
    }
    expect(await replyOutcome(l.id, 'Keep it open')).toBe('matched');
    expect((await driving).status).toBe('COMPLETED');
    expect(await outKeys(l.id)).toEqual(['ft_tip:SENT', 'ft_utl:SENT']);
  }, 30_000);

  it('a test run is never due for the jobs worker, and other runs are left alone', async () => {
    const other = await lead({ whatsapp_consent_at: new Date() });
    const l = await lead();
    const f = await flow([wait('w', 60), msg('m1', 'ft_tip')]);
    // A real run of another lead, due at the worker's "now": tomorrow 12:00 IST (outside quiet hours whenever the test runs).
    await startFlow(f.id, other.id, { refKey: 'real:1' });
    const d = new Date(Date.now() + 5.5 * 3_600_000);
    const noonTomorrow = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 6, 30));
    await sql()`update wa_flow_runs set next_run_at = ${new Date(noonTomorrow.getTime() - 60_000)} where lead_id = ${other.id}::uuid`;
    const { graph, ...b } = await beginFlowTest(f.id, { phone: l.phone }, ACTOR);
    const [t] = await sql()<{ due: boolean }[]>`select next_run_at > now() + interval '29 days' as due from wa_flow_runs where id = ${b.runId}::uuid`;
    expect(t!.due).toBe(true);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(noonTomorrow);
    await continueDueRuns(noonTomorrow);
    vi.useRealTimers();
    // The worker continued the other lead's run only.
    expect(await outKeys(other.id)).toEqual(['ft_tip:SENT']);
    expect(await outKeys(l.id)).toEqual([]);
    await driveFlowTest(b.runId, graph, { phone: l.phone, gapSeconds: 1, deliveryWaitSeconds: 0 });
    expect(await outKeys(l.id)).toEqual(['ft_tip:SENT']);
  }, 30_000);
});

describe('flow test: guards', () => {
  it('refuses a lead that is in the flow for real, sent STOP ALL, or is at a stop stage', async () => {
    const f = await flow([wait('w', 60), msg('m1', 'ft_tip')]);
    const real = await lead();
    await startFlow(f.id, real.id, { refKey: 'real:2' });
    await expect(beginFlowTest(f.id, { phone: real.phone }, ACTOR)).rejects.toThrow(/in this flow for real/);
    const stopped = await lead({ message_opt_in: false });
    await expect(beginFlowTest(f.id, { phone: stopped.phone }, ACTOR)).rejects.toThrow(/STOP ALL/);
    const won = await lead({ stage: 'WON' });
    await expect(beginFlowTest(f.id, { phone: won.phone }, ACTOR)).rejects.toThrow(/where this flow stops/);
  });

  it('a second test replaces the first; test mode (not live) is refused', async () => {
    const l = await lead();
    const f = await flow([wait('w', 60), msg('m1', 'ft_tip')]);
    const first = await beginFlowTest(f.id, { phone: l.phone }, ACTOR);
    const second = await beginFlowTest(f.id, { phone: l.phone }, ACTOR);
    const [s] = await sql()<{ status: string; stop_reason: string }[]>`select status, stop_reason from wa_flow_runs where id = ${first.runId}::uuid`;
    expect(s).toEqual({ status: 'STOPPED', stop_reason: 'Replaced by a new test' });
    expect(second.runId).not.toBe(first.runId);
    await sql()`update platform_settings set value = ${sql().json({ sendMode: 'simulated' } as never)} where key = 'sales'`;
    await expect(beginFlowTest(f.id, { phone: l.phone }, ACTOR)).rejects.toThrow(/test mode/);
  });

  it('a number that is not a lead becomes a "Flow test" lead, without the new-lead automations', async () => {
    await sql()`insert into automation_rules (name, trigger, conditions, actions, active)
      values ('Call every new lead', 'LEAD_CREATED', '[]'::jsonb, ${sql().json([{ type: 'CREATE_TASK', title: 'Call them', dueInHours: 1, priority: 'HIGH' }] as never)}, true)`;
    const f = await flow([msg('m1', 'ft_utl')]);
    const b = await beginFlowTest(f.id, { phone: '+91 70000 99999' }, ACTOR);
    expect(b.leadCreated).toBe(true);
    const [l] = await sql()<{ name: string; phone: string }[]>`select name, phone from crm_leads where id = ${b.leadId}::uuid`;
    expect(l).toEqual({ name: 'Flow test', phone: '+917000099999' });
    expect(await sql()`select 1 from crm_tasks where lead_id = ${b.leadId}::uuid`).toHaveLength(0);
  });
});
