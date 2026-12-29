/**
 * Delivery check (services/sales/delivery.ts) against real Postgres: Wasi's
 * per-message status moves messages to Delivered / Read (never back), a
 * refused message becomes "Not delivered" with Meta's reason, on the lead's
 * timeline and the flow run; a refused UTILITY message makes one call task
 * and one alert; 131050 records "Stop promotions"; a refused message stops
 * counting toward the caps; the 48-hour / hourly window. Wasi is mocked.
 */
import { vi } from 'vitest';

vi.hoisted(() => { Object.assign(process.env, { WEB_PUBLIC_BASE_URL: 'https://difai.example', WASI_WEBHOOK_SECRET: 'whsec-test' }); });
const wa = vi.hoisted(() => ({ status: new Map<string, { status: string; metaErrorCode: number | null } | null>(), asked: [] as string[] }));
vi.mock('../whatsapp.service', () => ({
  WindowClosedError: class extends Error {},
  whatsappService: {
    sendOtp: async () => null,
    sendTemplate: async () => undefined,
    sendSales: async () => ({ id: null, wamid: null }),
    listTemplates: async () => [],
    setConsent: async () => undefined,
    messageStatus: async (id: string) => { wa.asked.push(id); return wa.status.get(id) ?? null; },
  },
}));
vi.mock('../email.service', () => ({ emailService: { send: async () => true } }));

import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser } from '../../__tests__/integration-fixtures';
import { checkDeliveries, deliveryReason } from '../sales/delivery';
import { marketingSendTimes } from '../sales/messaging';

const sql = () => getIntegrationSql();
let n = 0;
const MIN = 60_000, HOUR = 3_600_000;

async function lead() {
  n++;
  const [r] = await sql()<{ id: string }[]>`insert into crm_leads (name, phone, source, stage, temperature, message_opt_in, whatsapp_consent_at)
    values ('Ravi Kumar', ${`+9170001${String(n).padStart(5, '0')}`}, 'MANUAL', 'NEW', 'COLD', true, now()) returning id`;
  return r!.id;
}
async function out(leadId: string, data: { wasi: string; category?: string; status?: string; key?: string; ageMs?: number; runId?: string; base?: Date }) {
  const [r] = await sql()<{ id: string }[]>`insert into crm_messages (lead_id, phone, direction, body, template_key, status, automated, category, wasi_id, flow_run_id, created_at)
    values (${leadId}::uuid, '+917000100000', 'OUT', 'Hi', ${data.key ?? 'tip'}, ${data.status ?? 'SENT'}, true, ${data.category ?? 'MARKETING'}, ${data.wasi},
            ${data.runId ?? null}, ${new Date((data.base ?? new Date()).getTime() - (data.ageMs ?? 5 * MIN))}) returning id`;
  return r!.id;
}
const msgRow = async (id: string) => (await sql()<{ status: string; error: string | null }[]>`select status, error from crm_messages where id = ${id}::uuid`)[0]!;
/** :20 past the previous hour (not the hourly slot). */
const twentyPast = () => { const d = new Date(); d.setUTCMinutes(0, 0, 0); return new Date(d.getTime() - 40 * MIN); };

beforeAll(async () => {
  const f = await seedFirm('Delivery firm', 'Firm');
  await seedUser(f.id, { isSuperadmin: true, role: 'Managing Partner', name: 'Asha Admin' });
});
beforeEach(async () => {
  wa.status.clear();
  wa.asked.length = 0;
  await sql()`delete from wa_flows`;
  await sql()`delete from crm_leads`;
  await sql()`delete from crm_messages`;
  await sql()`delete from crm_tasks`;
  await sql()`delete from crm_notifications`;
});

describe('delivery check', () => {
  it('Delivered and Read move a message on, never back; unknown answers leave it', async () => {
    const l = await lead();
    const a = await out(l, { wasi: 'w-a' });
    const b = await out(l, { wasi: 'w-b' });
    const c = await out(l, { wasi: 'w-c' });
    wa.status.set('w-a', { status: 'delivered', metaErrorCode: null });
    wa.status.set('w-b', { status: 'read', metaErrorCode: null });
    const r = await checkDeliveries({ pauseMs: 0 });
    expect(r).toMatchObject({ checked: 3, delivered: 1, read: 1, failed: 0, unknown: 1 });
    expect((await msgRow(a)).status).toBe('DELIVERED');
    expect((await msgRow(b)).status).toBe('READ');
    expect((await msgRow(c)).status).toBe('SENT');
    // Read is never checked again, and a late "delivered" for it changes nothing.
    wa.asked.length = 0;
    wa.status.set('w-b', { status: 'delivered', metaErrorCode: null });
    await checkDeliveries({ pauseMs: 0 });
    expect(wa.asked).not.toContain('w-b');
    expect((await msgRow(b)).status).toBe('READ');
  });

  it('a refused marketing message: Not delivered with the reason, on the timeline and the run; no task; no longer counted for the caps', async () => {
    const l = await lead();
    const [f] = await sql()<{ id: string }[]>`insert into wa_flows (name, active, graph, settings) values ('F', false, '{"nodes":[],"edges":[]}'::jsonb, '{}'::jsonb) returning id`;
    const [run] = await sql()<{ id: string }[]>`insert into wa_flow_runs (flow_id, lead_id, ref_key, status) values (${f!.id}::uuid, ${l}::uuid, 'r1', 'COMPLETED') returning id`;
    await sql()`insert into wa_flow_steps (run_id, node_id, node_type, outcome, created_at) values (${run!.id}::uuid, 'm1', 'message', 'sent', ${new Date(Date.now() - 5 * MIN)})`;
    const m = await out(l, { wasi: 'w-f', key: 'notpaid_day2', runId: run!.id });
    expect(await marketingSendTimes(l)).toHaveLength(1);
    wa.status.set('w-f', { status: 'failed', metaErrorCode: 131049 });
    expect((await checkDeliveries({ pauseMs: 0 })).failed).toBe(1);
    expect(await msgRow(m)).toEqual({ status: 'FAILED', error: deliveryReason(131049) });
    expect(deliveryReason(131049)).toContain('as many promotional messages as Meta allows');
    const steps = await sql()<{ node_id: string; outcome: string; detail: string }[]>`select node_id, outcome, detail from wa_flow_steps where run_id = ${run!.id}::uuid and outcome = 'not delivered'`;
    expect(steps).toEqual([{ node_id: 'm1', outcome: 'not delivered', detail: expect.stringContaining('“notpaid_day2”: Not delivered') }]);
    expect(await sql()`select 1 from crm_activities where lead_id = ${l}::uuid and title = 'WhatsApp did not deliver “notpaid_day2”'`).toHaveLength(1);
    expect(await sql()`select 1 from crm_tasks where lead_id = ${l}::uuid`).toHaveLength(0);
    expect(await marketingSendTimes(l)).toHaveLength(0);
  });

  it('a refused utility message makes one HIGH call task and one alert, even when checked twice', async () => {
    const l = await lead();
    const m = await out(l, { wasi: 'w-u', category: 'UTILITY', key: 'demo_missed' });
    wa.status.set('w-u', { status: 'failed', metaErrorCode: 131026 });
    await checkDeliveries({ pauseMs: 0 });
    await checkDeliveries({ pauseMs: 0, runId: undefined });
    const tasks = await sql()<{ title: string; priority: string }[]>`select title, priority from crm_tasks where lead_id = ${l}::uuid`;
    expect(tasks).toEqual([{ title: 'Call: WhatsApp did not deliver “demo_missed” · Ravi Kumar', priority: 'HIGH' }]);
    expect(await sql()`select 1 from crm_notifications where lead_id = ${l}::uuid and title = 'WhatsApp message not delivered'`).toHaveLength(1);
    expect((await msgRow(m)).error).toContain('cannot get WhatsApp messages');
  });

  it('131050 (they turned off promotions from us in WhatsApp) records Stop promotions', async () => {
    const l = await lead();
    await out(l, { wasi: 'w-s' });
    wa.status.set('w-s', { status: 'failed', metaErrorCode: 131050 });
    await checkDeliveries({ pauseMs: 0 });
    const [r] = await sql()<{ marketing_opt_out_at: Date | null }[]>`select marketing_opt_out_at from crm_leads where id = ${l}::uuid`;
    expect(r!.marketing_opt_out_at).not.toBeNull();
  });

  it('checks the first 2 hours every run, then hourly, and nothing older than 48 hours or under 30 seconds', async () => {
    const l = await lead();
    const base = twentyPast();
    await out(l, { wasi: 'w-new', ageMs: 20 * MIN, base });
    await out(l, { wasi: 'w-mid', ageMs: 5 * HOUR, base });
    await out(l, { wasi: 'w-old', ageMs: 50 * HOUR, base });
    await out(l, { wasi: 'w-now', ageMs: 5_000, base });
    await checkDeliveries({ pauseMs: 0, now: base });
    expect(wa.asked.sort()).toEqual(['w-new']);
    wa.asked.length = 0;
    // 42 minutes later: 2 past the hour, the hourly slot.
    await checkDeliveries({ pauseMs: 0, now: new Date(base.getTime() + 42 * MIN) });
    expect(wa.asked.sort()).toEqual(['w-mid', 'w-new', 'w-now']);
  });
});
