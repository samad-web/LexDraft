/**
 * Leads list, manual follow-up and the flow Manual step against real Postgres
 * (build-docs/features/sales-pipeline.md). Wasi and email are mocked.
 */
import { vi } from 'vitest';

vi.hoisted(() => { Object.assign(process.env, { WEB_PUBLIC_BASE_URL: 'https://difai.example' }); });
const wa = vi.hoisted(() => ({ calls: [] as Array<{ phone: string; msg: { type: string; body?: string } }> }));
vi.mock('../whatsapp.service', () => ({
  WindowClosedError: class extends Error {},
  whatsappService: {
    sendOtp: async () => null,
    sendTemplate: async () => undefined,
    sendSales: async (phone: string, msg: { type: string; body?: string }) => {
      wa.calls.push({ phone, msg });
      return { id: `wasi-${wa.calls.length}`, wamid: `wamid.out.${wa.calls.length}.${Math.random()}` };
    },
    listTemplates: async () => [],
  },
}));
vi.mock('../email.service', () => ({ emailService: { send: async () => true } }));
// Flows hold messages during quiet hours (IST night); these tests must not depend on the clock.
vi.mock('../../lib/sales/rules', async (orig) => ({ ...(await orig<typeof import('../../lib/sales/rules')>()), inQuietHours: () => false }));

import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FlowGraph } from '@lexdraft/types';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser } from '../../__tests__/integration-fixtures';
import { createFlow } from '../sales/admin.service';
import { listLeads, listTasks, logContact, markSentByHand, previewMessage, setTaskDone, updateLead } from '../sales/pipeline.service';
import { continueDueRuns, startFlow } from '../sales/flows.engine';

const sql = () => getIntegrationSql();
const HOUR = 3_600_000;
let n = 0;
let admin: { id: string };

async function lead(data: Record<string, unknown> = {}) {
  n++;
  const row = { name: `Lead ${n}`, phone: `+9197${String(10_000_000 + n).slice(-8)}`, source: 'MANUAL', stage: 'CONTACTED', temperature: 'COLD', message_opt_in: true, ...data };
  const [r] = await sql()<{ id: string }[]>`insert into crm_leads ${sql()(row as never, Object.keys(row) as never)} returning id`;
  return r!.id;
}
/** A lead who said yes to WhatsApp tips: the flow's "after" step is a MARKETING
 *  template, and nurture v2 sends marketing only with recorded consent
 *  (lib/sales/consent.ts). */
const consentedLead = (data: Record<string, unknown> = {}) =>
  lead({ whatsapp_consent_at: new Date(), whatsapp_consent_source: 'demo_form', ...data });
const activities = (leadId: string) => sql()<{ type: string; title: string; body: string | null }[]>`
  select type, title, body from crm_activities where lead_id = ${leadId}::uuid order by created_at, id`;

beforeAll(async () => {
  await sql()`insert into crm_message_templates (key, name, body) values ('fu_manual', 'Manual nudge', 'Hi {{name}}, shall we set up your first draft today?') on conflict (key) do nothing`;
  await sql()`insert into crm_message_templates (key, name, body) values ('fu_after', 'After', 'Thanks {{name}}') on conflict (key) do nothing`;
  const f = await seedFirm('Follow-up admin firm', 'Firm');
  admin = await seedUser(f.id, { isSuperadmin: true, role: 'Managing Partner', name: 'Asha Admin' });
});

beforeEach(async () => {
  wa.calls.length = 0;
  await sql()`delete from wa_flows`;
  await sql()`delete from crm_leads`;
  await sql()`delete from platform_settings where key = 'sales'`;
});

describe('leads list', () => {
  it('puts what to do next first and filters', async () => {
    const now = Date.now();
    const later = await lead({ name: 'Later', created_at: new Date(now - 5 * HOUR) });
    const hot = await lead({ name: 'Hot', temperature: 'HOT' });
    const fresh = await lead({ name: 'Fresh', stage: 'NEW', last_contact_at: null });
    // Due yesterday or earlier in IST (30 h ago), so it is overdue but not also "due today" (which counts overdue ones dated today).
    const overdue = await lead({ name: 'Overdue', next_follow_up_at: new Date(now - 30 * HOUR) });
    const lost = await lead({ name: 'Gone', stage: 'LOST', lost_reason: 'price' });
    const wa1 = await lead({ name: 'Wrote in', source: 'WHATSAPP', message_opt_in: false });

    const open = await listLeads({}, admin.id);
    expect(open.leads.map((l) => l.id)).toEqual([overdue, hot, fresh, wa1, later]); // Lost is not open
    expect(open.counts).toEqual({ overdue: 1, today: 0, hot: 1, new: 1 });

    const all = await listLeads({ stage: 'all' }, admin.id);
    expect(all.leads.at(-1)!.id).toBe(lost);
    expect((await listLeads({ followUp: 'due' }, admin.id)).leads.map((l) => l.id)).toEqual([overdue]);
    expect((await listLeads({ channel: 'whatsapp' }, admin.id)).leads.map((l) => l.id)).toEqual([wa1]);
    expect((await listLeads({ optIn: 'no' }, admin.id)).total).toBe(1);
    expect((await listLeads({ q: 'fre' }, admin.id)).leads.map((l) => l.id)).toEqual([fresh]);
    expect((await listLeads({ pageSize: 2, page: 2 }, admin.id)).leads.map((l) => l.id)).toEqual([fresh, wa1]);
  });

  it('reads where an account came from', async () => {
    const f = await seedFirm('Came from firm', 'Solo');
    const u = await seedUser(f.id, { name: 'Meena' });
    await sql()`update users set came_from = ${sql().json({ ref: 'www.google.com', landing: '/guides/section-138' } as never)} where id = ${u.id}::uuid`;
    const id = await lead({ user_id: u.id, source: 'SIGNUP' });
    const list = await listLeads({ channel: 'organic_search' }, admin.id);
    expect(list.leads.map((l) => l.id)).toEqual([id]);
  });
});

describe('manual follow-up', () => {
  it('a call that did not reach them is logged but does not count as contact', async () => {
    const id = await lead({ stage: 'NEW', last_contact_at: null });
    const after = await logContact(id, 'Rang twice', admin.id, { outcome: 'no_answer', nextFollowUpAt: new Date(Date.now() + 24 * HOUR).toISOString() });
    expect(after.stage).toBe('NEW');
    expect(after.lastContactAt).toBeNull();
    expect(after.nextFollowUpAt).not.toBeNull();
    const a = await activities(id);
    expect(a.map((x) => x.title)).toEqual(expect.arrayContaining(['Call: No answer', expect.stringMatching(/^Next follow-up set for/)]));
    expect((await logContact(id, '', admin.id, { outcome: 'spoke' })).stage).toBe('CONTACTED');
  });

  it('sent from a phone: logged as contact, nothing sent by DifAi', async () => {
    const id = await lead();
    const l = await markSentByHand(id, { body: 'Hi Ravi', templateKey: 'fu_manual' }, admin.id);
    expect(l.lastContactAt).not.toBeNull();
    expect(wa.calls).toHaveLength(0);
    expect((await activities(id)).at(-1)).toMatchObject({ type: 'MESSAGE', body: 'Hi Ravi' });
  });

  it('preview fills the template and explains the 24-hour rule', async () => {
    const id = await lead({ name: 'Ravi Kumar' });
    const p = await previewMessage(id, { templateKey: 'fu_manual' });
    expect(p.body).toBe('Hi Ravi, shall we set up your first draft today?');
    expect(p.blocked).toBeNull(); // test mode
    await sql()`insert into platform_settings (key, value) values ('sales', ${sql().json({ sendMode: 'live', testPhone: '+919999999999' } as never)})`;
    expect((await previewMessage(id, { templateKey: 'fu_manual' })).blocked).toMatch(/not approved by Meta/);
    expect((await previewMessage(id, { text: 'Hello' })).blocked).toMatch(/only an approved template/);
    await updateLead(id, { messageOptIn: false }, admin.id);
    expect((await previewMessage(id, { text: 'Hello' })).blocked).toMatch(/STOP/);
  });
});

describe('Manual step in a flow', () => {
  async function manualFlow(withTimeout: boolean) {
    const pos = { x: 0, y: 0 };
    const graph: FlowGraph = {
      nodes: [
        { id: 'start', type: 'start', position: pos, data: { trigger: 'MANUAL', conditions: [] } },
        { id: 'call', type: 'manual', position: pos, data: { title: 'Send the nudge', templateKey: 'fu_manual', timeoutMinutes: 120 } },
        { id: 'after', type: 'message', position: pos, data: { templateKey: 'fu_after', text: null, buttons: [] } },
        ...(withTimeout ? [{ id: 'late', type: 'end' as const, position: pos, data: {} }] : []),
      ],
      edges: [
        { id: 'a', source: 'start', target: 'call', sourceHandle: 'next' },
        { id: 'b', source: 'call', target: 'after', sourceHandle: 'next' },
        ...(withTimeout ? [{ id: 'c', source: 'call', target: 'late', sourceHandle: 'timeout' }] : []),
      ],
    };
    return createFlow({ name: `Manual ${++n}`, graph, active: true });
  }
  // The step's time limit has passed.
  const timeIsUp = (leadId: string) => sql()`update wa_flow_runs set next_run_at = now() - interval '1 minute' where lead_id = ${leadId}::uuid`;
  const runOf = async (leadId: string) => (await sql()<{ id: string; status: string; current_node_id: string | null }[]>`
    select id, status, current_node_id from wa_flow_runs where lead_id = ${leadId}::uuid`)[0]!;

  it('makes a task with the message filled in, waits, and carries on when it is done', async () => {
    const f = await manualFlow(true);
    const id = await consentedLead({ name: 'Ravi Kumar', assigned_to_id: admin.id });
    await startFlow(f.id, id, { refKey: `t:${id}` });
    expect(await runOf(id)).toMatchObject({ status: 'ACTIVE', current_node_id: 'call' });
    const [task] = (await listTasks({ leadId: id })).filter((t) => t.kind === 'MANUAL_MESSAGE');
    expect(task).toMatchObject({ message: 'Hi Ravi, shall we set up your first draft today?', assignedToId: admin.id, flowWaiting: true });
    expect(await sql()<{ n: number }[]>`select count(*)::int as n from crm_messages where lead_id = ${id}::uuid`).toEqual([{ n: 0 }]);

    await continueDueRuns(); // not due yet: nothing happens
    expect((await runOf(id)).current_node_id).toBe('call');

    await setTaskDone(task!.id, true, admin.id);
    expect(await runOf(id)).toMatchObject({ status: 'COMPLETED' });
    const msgs = await sql()<{ body: string }[]>`select body from crm_messages where lead_id = ${id}::uuid`;
    expect(msgs.map((m) => m.body)).toEqual(['Thanks Ravi']);
    expect((await activities(id)).some((a) => a.title.startsWith('WhatsApp sent from a phone'))).toBe(true);
    // A second tap does nothing more.
    await setTaskDone(task!.id, true, admin.id);
    expect((await activities(id)).filter((a) => a.title.startsWith('WhatsApp sent from a phone'))).toHaveLength(1);
  });

  it('takes the "not done in time" output when the time is up', async () => {
    const f = await manualFlow(true);
    const id = await lead();
    await startFlow(f.id, id, { refKey: `t:${id}` });
    await timeIsUp(id);
    await continueDueRuns();
    expect(await runOf(id)).toMatchObject({ status: 'COMPLETED', current_node_id: 'late' });
    expect(await sql()<{ n: number }[]>`select count(*)::int as n from crm_messages where lead_id = ${id}::uuid`).toEqual([{ n: 0 }]);
  });

  it('without a "not done in time" connection, carries on along Done', async () => {
    const f = await manualFlow(false);
    const id = await consentedLead();
    await startFlow(f.id, id, { refKey: `t:${id}` });
    await timeIsUp(id);
    await continueDueRuns();
    expect((await runOf(id)).status).toBe('COMPLETED');
    expect(await sql()<{ n: number }[]>`select count(*)::int as n from crm_messages where lead_id = ${id}::uuid`).toEqual([{ n: 1 }]);
  });
});
