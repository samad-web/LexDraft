/**
 * Nurture v2 templates against real Postgres (whatsapp-nurture-v2.md): the v2
 * seed is idempotent, the admin submit / approval-status endpoints, and the
 * status sync of the sales job. Wasi is a fetch stub and email is mocked: no
 * request leaves the test, nothing is sent to anyone.
 */
import { vi } from 'vitest';

const cfg = vi.hoisted(() => ({ provider: 'wasi', key: 'test-key' }));
vi.mock('../../env', async (importOriginal) => {
  const real = (await importOriginal<typeof import('../../env')>()).env;
  return {
    env: new Proxy(real, {
      get(target, prop, recv) {
        if (prop === 'WHATSAPP_PROVIDER') return cfg.provider;
        if (prop === 'WASI_API_KEY') return cfg.key;
        if (prop === 'WASI_API_BASE_URL') return 'https://wasi.test';
        return Reflect.get(target, prop, recv);
      },
    }),
  };
});
vi.mock('../email.service', () => ({ emailService: { send: async () => true } }));
const cache = vi.hoisted(() => ({ cleared: 0 }));
vi.mock('../sales/messaging', async (importOriginal) => {
  const real = await importOriginal<typeof import('../sales/messaging')>();
  return { ...real, clearWasiCache: () => { cache.cleared++; real.clearWasiCache(); } };
});

import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import express from 'express';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { SalesTemplate } from '@lexdraft/types';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser } from '../../__tests__/integration-fixtures';
import { errorHandler } from '../../middleware/error';
import { adminSalesRouter } from '../../routes/admin-sales.routes';
import { flowProblems } from '../../lib/sales/schema';
import { ensureDefaults } from '../sales/defaults';
import { SEEDED_V2_KEY, V2_FLOWS, ensureDefaultsV2, resetSeedMemo } from '../sales/defaults-v2';
import { V2_TEMPLATES } from '../sales/templates-v2';
import { syncTemplateStatuses } from '../sales/admin.service';
import { run as runCli } from '../../scripts/nurture-v2-submit';

const sql = () => getIntegrationSql();
let admin: { id: string; email: string };
let server: Server;
let api: string;

// ---- Wasi stub -----------------------------------------------------------------
const realFetch = globalThis.fetch;
type WasiCall = { method: string; path: string; body: unknown };
const wasi = {
  calls: [] as WasiCall[],
  /** Returned by POST /api/v1/templates. */
  create: (body: Record<string, unknown>): { status: number; json: unknown } => ({ status: 201, json: { data: { id: `wt_${body.name}`, name: body.name, status: 'PENDING', category: body.category } } }),
  list: [] as Array<Record<string, unknown>>,
  byId: new Map<string, Record<string, unknown>>(),
};
const wasiCalls = (method?: string) => wasi.calls.filter((c) => !method || c.method === method);

beforeAll(async () => {
  globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith('https://wasi.test/')) return realFetch(input as never, init);
    const path = url.slice('https://wasi.test'.length);
    const method = init.method ?? 'GET';
    const body = init.body ? JSON.parse(String(init.body)) : null;
    wasi.calls.push({ method, path, body });
    const respond = (status: number, json: unknown) => new Response(JSON.stringify(json), { status, headers: { 'Content-Type': 'application/json' } });
    if (method === 'POST' && path === '/api/v1/templates') { const r = wasi.create(body); return respond(r.status, r.json); }
    if (method === 'GET' && path === '/api/v1/templates') return respond(200, { data: wasi.list });
    const m = /^\/api\/v1\/templates\/(.+)$/.exec(path);
    if (method === 'GET' && m) { const t = wasi.byId.get(decodeURIComponent(m[1]!)); return t ? respond(200, { data: t }) : respond(404, { error: { code: 'not_found', message: 'No template' } }); }
    return respond(404, { error: 'unexpected' });
  }) as typeof fetch;

  const f = await seedFirm('Sales admin firm', 'Firm');
  const a = await seedUser(f.id, { isSuperadmin: true, role: 'Managing Partner', name: 'Asha Admin' });
  admin = { id: a.id, email: a.email };

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { (req as unknown as { user: unknown }).user = { id: admin.id, email: admin.email, role: 'Managing Partner', isSuperadmin: true }; next(); });
  app.use('/admin/sales', adminSalesRouter);
  app.use(errorHandler);
  server = await new Promise<Server>((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  api = `http://127.0.0.1:${(server.address() as AddressInfo).port}/admin/sales`;
});
afterAll(async () => {
  globalThis.fetch = realFetch;
  await new Promise<void>((r) => server.close(() => r()));
});
beforeEach(() => {
  cfg.provider = 'wasi'; cfg.key = 'test-key';
  wasi.calls.length = 0;
  wasi.list = [];
  wasi.byId.clear();
  wasi.create = (body) => ({ status: 201, json: { data: { id: `wt_${body.name}`, name: body.name, status: 'PENDING', category: body.category } } });
  cache.cleared = 0;
});
afterEach(() => undefined);

async function call<T = unknown>(method: string, path: string, body?: unknown): Promise<{ status: number; json: T }> {
  const res = await realFetch(`${api}${path}`, { method, headers: body !== undefined ? { 'Content-Type': 'application/json' } : {}, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await res.text();
  return { status: res.status, json: (text ? JSON.parse(text) : null) as T };
}
const tplId = async (key: string) => (await sql()<{ id: string }[]>`select id from crm_message_templates where key = ${key}`)[0]!.id;
const tplRow = async (key: string) => (await sql()<Record<string, unknown>[]>`select * from crm_message_templates where key = ${key}`)[0]!;
const counts = async () => {
  const [t] = await sql()<{ n: number }[]>`select count(*)::int as n from crm_message_templates where seed_key = 'v2'`;
  const [f] = await sql()<{ n: number }[]>`select count(*)::int as n from wa_flows where seed_key like 'v2\\_%'`;
  const [all] = await sql()<{ n: number }[]>`select count(*)::int as n from wa_flows`;
  return { templates: t!.n, flows: f!.n, allFlows: all!.n };
};

// ---- seed ------------------------------------------------------------------------

describe('ensureDefaultsV2', () => {
  it('seeds every v2 template and the 5 flows once: twice and in parallel give the same counts', async () => {
    await ensureDefaults();
    await ensureDefaultsV2();
    const first = await counts();
    expect(first.templates).toBe(V2_TEMPLATES.length);
    expect(first.flows).toBe(5);

    await ensureDefaultsV2();
    resetSeedMemo();
    await Promise.all([ensureDefaultsV2(), ensureDefaultsV2(), ensureDefaultsV2()]);
    expect(await counts()).toEqual(first);

    // Even when the claim is gone (a re-seed), nothing is duplicated or overwritten.
    await sql()`update crm_message_templates set body = 'Hi {{name}}, edited by the owner.' where key = 'tip_cnr'`;
    await sql()`update wa_flows set name = 'Renamed by the owner', active = true where seed_key = 'v2_checkout'`;
    await sql()`delete from platform_settings where key = ${SEEDED_V2_KEY}`;
    resetSeedMemo();
    await Promise.all([ensureDefaultsV2(), ensureDefaultsV2()]);
    expect(await counts()).toEqual(first);
    expect((await tplRow('tip_cnr')).body).toBe('Hi {{name}}, edited by the owner.');
    const [co] = await sql()<{ name: string; active: boolean }[]>`select name, active from wa_flows where seed_key = 'v2_checkout'`;
    expect(co).toEqual({ name: 'Renamed by the owner', active: true });
    await sql()`update wa_flows set active = false where seed_key = 'v2_checkout'`;
  });

  it('stores the Meta fields, inactive flows with their settings, and the flows pass the activation checks against the seeded templates', async () => {
    const t = await tplRow('notpaid_day7');
    const v = V2_TEMPLATES.find((x) => x.key === 'notpaid_day7')!;
    // Already submitted to Meta through Wasi under its wasiName: the row carries the name, the status sync links it.
    expect(t).toMatchObject({ category: 'MARKETING', footer: v.footer, seed_key: 'v2', active: true, wasi_template: v.wasiName, header_type: 'NONE', wasi_status: null });
    expect(v.wasiName).toBe('difai_notpaid_day7');
    expect(t.buttons).toEqual(v.buttons);
    expect(t.samples).toEqual(v.samples);
    const flows = await sql()<{ seed_key: string; active: boolean; settings: Record<string, unknown>; graph: never }[]>`select seed_key, active, settings, graph from wa_flows where seed_key is not null order by seed_key`;
    expect(flows.map((f) => f.seed_key).sort()).toEqual(V2_FLOWS.map((f) => f.seedKey).sort());
    const keys = new Set((await sql()<{ key: string }[]>`select key from crm_message_templates where active`).map((r) => r.key));
    for (const f of flows) {
      expect(f.active).toBe(false);
      expect(f.settings).toEqual(V2_FLOWS.find((x) => x.seedKey === f.seed_key)!.settings);
      expect(flowProblems(f.graph, keys)).toEqual([]);
    }
  });
});

// ---- admin endpoints -------------------------------------------------------------

describe('templates admin API', () => {
  it('GET /templates returns the v2 fields and approvalStatus', async () => {
    const r = await call<SalesTemplate[]>('GET', '/templates');
    expect(r.status).toBe(200);
    const t = r.json.find((x) => x.key === 'payment_pending')!;
    expect(t).toMatchObject({ category: 'UTILITY', footer: 'DifAi by Sirah Digital', headerType: 'NONE', headerMediaKey: null, wasiStatus: null, wasiCategory: null, wasiReason: null, wasiSubmittedAt: null, wasiStatusAt: null, approvalStatus: 'not_submitted' });
    expect(t.buttons![0]).toMatchObject({ type: 'URL', text: 'Complete payment' });
    expect(t.samples).toMatchObject({ plan_name: 'Chambers' });
    // v1 rows seeded after 0146 ran (a fresh database) have no category: treated as MARKETING.
    expect(r.json.find((x) => x.key === 'demo_reminder')!.category).toBeNull();
  });

  it('create and update accept category, footer, buttons and samples, validated', async () => {
    const c = await call<SalesTemplate>('POST', '/templates', {
      key: 'v2_test_one', name: 'Test one', body: 'Hi {{name}}, your {{plan_name}} plan is ready.', category: 'UTILITY', footer: 'DifAi',
      buttons: [{ type: 'URL', text: 'Open', url: 'https://difai.in/app' }], samples: { name: 'Selvaraj', plan_name: 'Chambers' },
    });
    expect(c.status).toBe(200);
    expect(c.json).toMatchObject({ category: 'UTILITY', footer: 'DifAi', buttons: [{ type: 'URL', text: 'Open', url: 'https://difai.in/app' }], samples: { name: 'Selvaraj', plan_name: 'Chambers' }, approvalStatus: 'not_submitted' });
    const u = await call<SalesTemplate>('PATCH', `/templates/${c.json.id}`, { footer: null, buttons: [{ type: 'QUICK_REPLY', text: 'Yes' }] });
    expect(u.status).toBe(200);
    expect(u.json).toMatchObject({ footer: null, buttons: [{ type: 'QUICK_REPLY', text: 'Yes' }], category: 'UTILITY', samples: { plan_name: 'Chambers' } });
    expect((await call('PATCH', `/templates/${c.json.id}`, { buttons: [{ type: 'URL', text: 'Open', url: 'http://difai.in' }] })).status).toBe(400);
    expect((await call('PATCH', `/templates/${c.json.id}`, { buttons: [{ type: 'QUICK_REPLY', text: 'Yes' }, { type: 'QUICK_REPLY', text: 'yes' }] })).status).toBe(400);
    expect((await call('PATCH', `/templates/${c.json.id}`, { footer: 'x'.repeat(61) })).status).toBe(400);
    expect((await call('PATCH', `/templates/${c.json.id}`, { category: 'AUTHENTICATION' })).status).toBe(400);
    // The v2 variables are accepted in a body.
    expect((await call('PATCH', `/templates/${c.json.id}`, { body: 'Drafts in {{court_language}} for {{amount}} today.' })).status).toBe(200);
  });

  it('submit-approval: validates, submits, stores the Wasi state, audits; 409 again; force submits again', async () => {
    const id = await tplId('payment_pending');
    const r = await call<SalesTemplate>('POST', `/templates/${id}/submit-approval`, {});
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ key: 'payment_pending', wasiTemplate: 'difai_payment_pending', wasiStatus: 'pending', approvalStatus: 'pending', wasiCategory: 'UTILITY', wasiReason: null });
    expect(r.json.wasiSubmittedAt).toBeTruthy();
    const posts = wasiCalls('POST');
    expect(posts).toHaveLength(1);
    expect(posts[0]!.body).toMatchObject({ name: 'difai_payment_pending', category: 'Utility', language: 'en', bodyParamExamples: { name: 'Selvaraj', plan_name: 'Chambers', amount: '2,004.82' } });
    const row = await tplRow('payment_pending');
    expect(row).toMatchObject({ wasi_template_id: 'wt_difai_payment_pending', wasi_status: 'pending', wasi_template: 'difai_payment_pending' });
    const [audit] = await sql()<{ target_id: string; payload: unknown }[]>`select target_id, payload from audit_log where action = 'sales.template.submit' order by created_at desc limit 1`;
    expect(audit!.target_id).toBe(id);
    const payload = typeof audit!.payload === 'string' ? JSON.parse(audit!.payload) : audit!.payload; // stored as a jsonb string by audit.service
    expect(payload).toMatchObject({ key: 'payment_pending', wasiTemplate: 'difai_payment_pending', force: false, status: 'pending' });
    expect(cache.cleared).toBeGreaterThan(0);

    const again = await call<{ code: string }>('POST', `/templates/${id}/submit-approval`, {});
    expect(again.status).toBe(409);
    expect(wasiCalls('POST')).toHaveLength(1);

    await sql()`update crm_message_templates set wasi_status = 'approved' where id = ${id}::uuid`;
    expect((await call('POST', `/templates/${id}/submit-approval`, { force: false })).status).toBe(409);
    const forced = await call<SalesTemplate>('POST', `/templates/${id}/submit-approval`, { force: true });
    expect(forced.status).toBe(200);
    expect(forced.json.wasiStatus).toBe('pending');
    expect(wasiCalls('POST')).toHaveLength(2);
    expect((await call('POST', `/templates/${id}/submit-approval`, { force: 'yes' })).status).toBe(400);
  });

  it('a rejected template can be submitted again without force', async () => {
    const id = await tplId('tip_cnr');
    await sql()`update crm_message_templates set wasi_status = 'rejected', wasi_reason = 'INVALID_FORMAT' where id = ${id}::uuid`;
    const r = await call<SalesTemplate>('POST', `/templates/${id}/submit-approval`, {});
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ wasiStatus: 'pending', wasiReason: null });
  });

  it('Meta changed the category: the warning goes into wasi_reason, wasi_category is what Meta gave', async () => {
    wasi.create = (body) => ({ status: 201, json: { data: { id: 'wt_x', name: body.name, status: 'PENDING', category: 'MARKETING' }, warnings: ['Category changed from UTILITY to MARKETING by Meta'] } });
    const r = await call<SalesTemplate>('POST', `/templates/${await tplId('demo_missed')}/submit-approval`, {});
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ category: 'UTILITY', wasiCategory: 'MARKETING', wasiReason: 'Category changed from UTILITY to MARKETING by Meta' });
    // No warning text, but a different category: we still say so.
    wasi.create = (body) => ({ status: 201, json: { id: 'wt_y', name: body.name, status: 'PENDING', category: 'Marketing' } });
    const r2 = await call<SalesTemplate>('POST', `/templates/${await tplId('demo_keep_open')}/submit-approval`, {});
    expect(r2.json).toMatchObject({ wasiCategory: 'MARKETING', wasiReason: 'Meta gave it category MARKETING (asked for UTILITY).' });
  });

  it('refuses what Meta would refuse (400, nothing sent), and a Wasi error leaves the status as it was', async () => {
    // A v1 template: {{link}} and no samples.
    const legacy = await call<{ details: { problems: string[] } }>('POST', `/templates/${await tplId('signup_day0')}/submit-approval`, {});
    expect(legacy.status).toBe(400);
    expect(legacy.json.details.problems.join(' ')).toMatch(/sample value for \{\{name\}\}/);
    expect(wasiCalls('POST')).toHaveLength(0);

    wasi.create = () => ({ status: 422, json: { error: { code: 'invalid_template', message: 'Name already exists' } } });
    const id = await tplId('tip_week_ahead');
    const r = await call<{ error: string; code: string }>('POST', `/templates/${id}/submit-approval`, {});
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.json)).toMatch(/Name already exists/);
    expect(await tplRow('tip_week_ahead')).toMatchObject({ wasi_status: null, wasi_submitted_at: null, wasi_template_id: null });
  });

  it('a header without its file is refused, with the file it is sent as headerMediaUrl', async () => {
    const id = await tplId('notpaid_day2');
    await sql()`update crm_message_templates set header_type = 'VIDEO', header_media_key = 'v2' where id = ${id}::uuid`;
    const r = await call('POST', `/templates/${id}/submit-approval`, {});
    expect(r.status).toBe(400);
    expect((r.json as { error: string }).error).toMatch(/No file for the video header "v2"/);
    expect((await tplRow('notpaid_day2')).wasi_status).toBeNull();
    await sql()`insert into platform_settings (key, value) values ('sales_media', ${sql().json({ v2: { url: 'https://cdn.difai.test/v2.mp4' } } as never)})
      on conflict (key) do update set value = excluded.value`;
    expect((await call('POST', `/templates/${id}/submit-approval`, {})).status).toBe(200);
    expect(wasiCalls('POST').at(-1)!.body).toMatchObject({ header: { type: 'VIDEO' }, headerMediaUrl: 'https://cdn.difai.test/v2.mp4' });
  });

  it('Wasi not configured: 503 with a clear message, nothing sent', async () => {
    cfg.provider = 'console';
    const r = await call<{ error: string }>('POST', `/templates/${await tplId('tip_s138_dates')}/submit-approval`, {});
    expect(r.status).toBe(503);
    expect(r.json.error).toMatch(/Wasi is not configured/);
    expect((await call('GET', `/templates/${await tplId('tip_s138_dates')}/approval-status`)).status).toBe(503);
    expect(wasi.calls).toHaveLength(0);
  });

  it('approval-status: refreshes by id, else by name in the list, and stores status, category, reason, time', async () => {
    const id = await tplId('payment_pending');
    wasi.byId.set('wt_difai_payment_pending', { id: 'wt_difai_payment_pending', name: 'difai_payment_pending', status: 'APPROVED', category: 'UTILITY' });
    const r = await call<SalesTemplate>('GET', `/templates/${id}/approval-status`);
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ wasiStatus: 'approved', approvalStatus: 'approved', wasiCategory: 'UTILITY' });
    expect(r.json.wasiStatusAt).toBeTruthy();
    expect(cache.cleared).toBe(1);

    // Never submitted from DifAi, but on Wasi by name (e.g. made by hand): found and linked.
    const id2 = await tplId('paid_no_draft');
    wasi.list = [
      { id: 'newest', name: 'difai_paid_no_draft', status: 'REJECTED', category: 'MARKETING', rejected_reason: 'INVALID_FORMAT' },
      { id: 'older', name: 'difai_paid_no_draft', status: 'APPROVED', category: 'MARKETING' },
    ];
    const r2 = await call<SalesTemplate>('GET', `/templates/${id2}/approval-status`);
    expect(r2.json).toMatchObject({ wasiStatus: 'rejected', wasiReason: 'INVALID_FORMAT', wasiTemplate: 'difai_paid_no_draft' });
    expect((await tplRow('paid_no_draft')).wasi_template_id).toBe('newest');

    // Not on Wasi at all: unchanged.
    const id3 = await tplId('paid_day3_v2');
    const r3 = await call<SalesTemplate>('GET', `/templates/${id3}/approval-status`);
    expect(r3.status).toBe(200);
    expect(r3.json.approvalStatus).toBe('not_submitted');
  });
});

// ---- the sales job's status sync -------------------------------------------------

describe('syncTemplateStatuses (sales job)', () => {
  const notes = async () => (await sql()<{ title: string; body: string }[]>`select title, body from crm_notifications where user_id = ${admin.id}::uuid and title like 'WhatsApp template%' order by created_at`);
  const due = () => sql()`update platform_settings set value = ${sql().json({ at: '2000-01-01T00:00:00Z' } as never)} where key = 'sales_wasi_status_sync'`;

  it('refreshes pending, paused and approved templates, links named ones never linked, at most every 15 min, one list call, one alert per change', async () => {
    await sql()`update crm_message_templates set wasi_status = null, wasi_template = null, wasi_template_id = null`;
    await sql()`update crm_message_templates set wasi_status = 'pending', wasi_template_id = 'id_a' where key = 'open_meta_v2'`;
    await sql()`update crm_message_templates set wasi_status = 'pending', wasi_template_id = 'id_b' where key = 'open_s138_v2'`;
    await sql()`update crm_message_templates set wasi_status = 'paused', wasi_template_id = 'id_c' where key = 'signup_day0_v2'`;
    // Approved, then paused by Meta (quality rating): must be noticed.
    await sql()`update crm_message_templates set wasi_status = 'approved', wasi_template_id = 'id_d' where key = 'paid_day3_v2'`;
    // Named but never linked (the live v1 templates, and the v2 seed): linked by name.
    await sql()`update crm_message_templates set wasi_template = 'difai_tip_cnr', wasi_status_at = null, wasi_category = null where key = 'tip_cnr'`;
    wasi.list = [
      { id: 'id_a', name: 'difai_open_meta_v2', status: 'REJECTED', category: 'MARKETING', rejected_reason: 'Promotional content in a utility template' },
      { id: 'id_b', name: 'difai_open_s138_v2', status: 'PENDING', category: 'MARKETING' },
      { id: 'id_c', name: 'difai_signup_day0_v2', status: 'APPROVED', category: 'MARKETING' },
      { id: 'id_d', name: 'difai_paid_day3_v2', status: 'PAUSED', category: 'MARKETING' },
      { id: 'id_e', name: 'difai_tip_cnr', status: 'APPROVED', category: 'MARKETING' },
    ];
    const before = (await notes()).length;
    await sql()`delete from platform_settings where key = 'sales_wasi_status_sync'`;

    const out = await syncTemplateStatuses(15);
    expect(out).toEqual({ checked: 5, changed: 4, alerted: 2 });
    expect(wasiCalls('GET').filter((c) => c.path === '/api/v1/templates')).toHaveLength(1);
    expect(wasiCalls('POST')).toHaveLength(0); // linking never submits
    expect((await tplRow('open_meta_v2'))).toMatchObject({ wasi_status: 'rejected', wasi_reason: 'Promotional content in a utility template' });
    expect((await tplRow('signup_day0_v2')).wasi_status).toBe('approved');
    expect((await tplRow('paid_day3_v2')).wasi_status).toBe('paused');
    const linked = await tplRow('tip_cnr');
    expect(linked).toMatchObject({ wasi_template: 'difai_tip_cnr', wasi_template_id: 'id_e', wasi_status: 'approved', wasi_category: 'MARKETING' });
    expect(linked.wasi_status_at).toBeTruthy();
    const n = await notes();
    expect(n.length - before).toBe(2);
    expect(n.map((x) => x.title).slice(-2).sort()).toEqual([expect.stringMatching(/WhatsApp template paused: /), expect.stringMatching(/WhatsApp template rejected: /)]);
    expect(n.find((x) => x.title.includes('rejected'))!.body).toMatch(/Promotional content/);

    // Within 15 minutes: skipped.
    expect(await syncTemplateStatuses(15)).toBeNull();
    // Due again: the rejected one is no longer checked; approved ones still are.
    await due();
    wasi.list[1] = { id: 'id_b', name: 'difai_open_s138_v2', status: 'PAUSED', category: 'MARKETING' };
    expect(await syncTemplateStatuses(15)).toEqual({ checked: 4, changed: 1, alerted: 1 });
    await due();
    expect(await syncTemplateStatuses(15)).toEqual({ checked: 4, changed: 0, alerted: 0 });
    expect((await notes()).length - before).toBe(3);
  });

  it('two workers at once: one runs, one is skipped; no Wasi: skipped', async () => {
    await due();
    const both = await Promise.all([syncTemplateStatuses(15), syncTemplateStatuses(15)]);
    expect(both.filter((x) => x === null)).toHaveLength(1);
    await due();
    cfg.provider = 'console';
    expect(await syncTemplateStatuses(15)).toBeNull();
  });
});

// ---- the CLI ------------------------------------------------------------------------

describe('scripts/nurture-v2-submit', () => {
  it('--dry-run prints the exact bodies of every v2 template and sends nothing', async () => {
    const out: string[] = [];
    const code = await runCli({ dryRun: true, status: false, force: false, keys: ['payment_pending', 'tip_cnr'], help: false }, (s) => out.push(s));
    expect(code).toBe(0);
    expect(wasi.calls).toHaveLength(0);
    expect(out[0]).toBe('key | wasi name | status | category | warnings | error');
    const bodies = out.filter((l) => l.startsWith('{')).map((l) => JSON.parse(l));
    expect(bodies.map((b) => b.name)).toEqual(['difai_payment_pending', 'difai_tip_cnr']);
    expect(bodies[0]).toMatchObject({ category: 'Utility', language: 'en' });
  });

  it('submits the ones not yet submitted, one line each; --status refreshes and prints', async () => {
    await sql()`update crm_message_templates set wasi_status = 'approved' where seed_key = 'v2' and key not in ('paid_day1_v2', 'paid_day3_v2')`;
    await sql()`update crm_message_templates set wasi_status = null, header_type = 'NONE' where key in ('paid_day1_v2', 'paid_day3_v2')`;
    const out: string[] = [];
    expect(await runCli({ dryRun: false, status: false, force: false, keys: null, help: false }, (s) => out.push(s))).toBe(0);
    expect(wasiCalls('POST').map((c) => (c.body as { name: string }).name)).toEqual(['difai_paid_day1_v2', 'difai_paid_day3_v2']);
    expect(out.filter((l) => l.startsWith('paid_'))).toEqual([
      'paid_day1_v2 | difai_paid_day1_v2 | pending | MARKETING | - | -',
      'paid_day3_v2 | difai_paid_day3_v2 | pending | MARKETING | - | -',
    ]);
    // Already pending: refused without --force, counted as an error.
    const again: string[] = [];
    expect(await runCli({ dryRun: false, status: false, force: false, keys: ['paid_day1_v2'], help: false }, (s) => again.push(s))).toBe(1);
    expect(again.find((l) => l.startsWith('paid_day1_v2'))).toMatch(/already pending/);

    wasi.list = [{ id: 'wt_difai_paid_day1_v2', name: 'difai_paid_day1_v2', status: 'APPROVED', category: 'MARKETING' }];
    const st: string[] = [];
    await runCli({ dryRun: false, status: true, force: false, keys: ['paid_day1_v2'], help: false }, (s) => st.push(s));
    expect(st.find((l) => l.startsWith('paid_day1_v2'))).toBe('paid_day1_v2 | difai_paid_day1_v2 | approved | MARKETING | - | -');
  });
});

// ---- already on Wasi: link, never submit again ----------------------------------------

describe('templates already on Wasi', () => {
  it('submit-approval links a template Wasi already has under that name instead of POSTing it', async () => {
    const id = await tplId('demo_done_day0');
    await sql()`update crm_message_templates set wasi_status = null, wasi_template_id = null where id = ${id}::uuid`;
    wasi.list = [{ id: 'wt_existing_dd0', name: 'difai_demo_done_day0', status: 'APPROVED', category: 'MARKETING' }];
    const r = await call<SalesTemplate & { linked: boolean; warnings: string[] }>('POST', `/templates/${id}/submit-approval`, {});
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ linked: true, wasiTemplate: 'difai_demo_done_day0', wasiStatus: 'approved', approvalStatus: 'approved', wasiCategory: 'MARKETING' });
    expect(r.json.warnings.join(' ')).toMatch(/linked, not submitted again/);
    expect(wasiCalls('POST')).toHaveLength(0);
    expect(await tplRow('demo_done_day0')).toMatchObject({ wasi_template_id: 'wt_existing_dd0', wasi_status: 'approved' });
    // Even with force: an existing name is linked, never a duplicate POST.
    const forced = await call<{ linked: boolean }>('POST', `/templates/${id}/submit-approval`, { force: true });
    expect(forced.json.linked).toBe(true);
    expect(wasiCalls('POST')).toHaveLength(0);
  });

  it('the CLI links too: one line per template, nothing POSTed', async () => {
    await sql()`update crm_message_templates set wasi_status = null, wasi_template_id = null where key = 'demo_done_day2'`;
    wasi.list = [{ id: 'wt_existing_dd2', name: 'difai_demo_done_day2', status: 'PENDING', category: 'MARKETING' }];
    const out: string[] = [];
    expect(await runCli({ dryRun: false, status: false, force: false, keys: ['demo_done_day2'], help: false }, (s) => out.push(s))).toBe(0);
    expect(wasiCalls('POST')).toHaveLength(0);
    expect(out.find((l) => l.startsWith('demo_done_day2'))).toMatch(/^demo_done_day2 \| difai_demo_done_day2 \| pending \| MARKETING \| Already on Wasi as "difai_demo_done_day2" \(pending\): linked, not submitted again\. \| -$/);
    expect((await tplRow('demo_done_day2')).wasi_template_id).toBe('wt_existing_dd2');
  });

  it('a Wasi list error stops the submit (no blind POST that could duplicate a template)', async () => {
    const id = await tplId('demo_done_day5');
    await sql()`update crm_message_templates set wasi_status = null where id = ${id}::uuid`;
    const prev = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url === 'https://wasi.test/api/v1/templates' && (init.method ?? 'GET') === 'GET') return new Response('{"error":"down"}', { status: 502 });
      return prev(input as never, init);
    }) as typeof fetch;
    try {
      const r = await call<{ code: string }>('POST', `/templates/${id}/submit-approval`, {});
      expect(r.status).toBe(400);
      expect(wasiCalls('POST')).toHaveLength(0);
      expect((await tplRow('demo_done_day5')).wasi_status).toBeNull();
    } finally {
      globalThis.fetch = prev;
    }
  });
});

// ---- switching a flow on, flow settings, sales settings ------------------------------------

describe('flow switch-on checks Meta, and the routes use the engine bounds', () => {
  const checkoutFlow = async () => (await sql()<{ id: string }[]>`select id from wa_flows where seed_key = 'v2_checkout'`)[0]!.id;

  it('a v2 flow cannot be switched on while a v2 template is not linked or not approved', async () => {
    const id = await checkoutFlow();
    await sql()`update crm_message_templates set wasi_status = null where key = 'payment_pending'`;
    let r = await call<{ error: string; details: { problems: string[] } }>('PATCH', `/flows/${id}`, { active: true });
    expect(r.status).toBe(400);
    expect(r.json.details.problems).toEqual(['A Message step uses the template "payment_pending", which Meta has not approved (not linked yet).']);
    await sql()`update crm_message_templates set wasi_status = 'pending' where key = 'payment_pending'`;
    r = await call('PATCH', `/flows/${id}`, { active: true });
    expect(r.status).toBe(400);
    expect(r.json.details.problems.join(' ')).toMatch(/not approved \(pending\)/);
    expect((await call<{ problems: string[] }>('GET', `/flows/${id}/problems`)).json.problems).toHaveLength(1);
    await sql()`update crm_message_templates set wasi_status = 'approved' where key = 'payment_pending'`;
    const ok = await call<{ active: boolean }>('PATCH', `/flows/${id}`, { active: true });
    expect(ok.status).toBe(200);
    expect(ok.json.active).toBe(true);
    await sql()`update wa_flows set active = false where id = ${id}::uuid`;
    // An older template with no Meta status is sent as before: not a problem.
    expect(flowProblems({ nodes: [
      { id: 'start', type: 'start', position: { x: 0, y: 0 }, data: { trigger: 'MANUAL', conditions: [] } },
      { id: 'm', type: 'message', position: { x: 0, y: 1 }, data: { templateKey: 'demo_reminder', buttons: [] } },
    ], edges: [{ id: 'e', source: 'start', target: 'm', sourceHandle: 'next' }] }, new Set(['demo_reminder']), new Map([['demo_reminder', null]]))).toEqual([]);
  });

  it('flow settings: the same bounds as flowSettingsSchema (a clean 400), and a partial patch keeps the rest', async () => {
    const id = await checkoutFlow();
    expect((await call('PATCH', `/flows/${id}`, { settings: { pauseOnReplyHours: 0 } })).status).toBe(400);
    expect((await call('PATCH', `/flows/${id}`, { settings: { exclusiveGroup: '' } })).status).toBe(400);
    expect((await call('PATCH', `/flows/${id}`, { settings: { exclusiveGroup: '  ' } })).status).toBe(400);
    expect((await call('PATCH', `/flows/${id}`, { settings: { stopOnTriggers: Array(11).fill('SIGNED_UP') } })).status).toBe(400);
    const r = await call<{ settings: Record<string, unknown> }>('PATCH', `/flows/${id}`, { settings: { pauseOnReplyHours: 48 } });
    expect(r.status).toBe(200);
    expect(r.json.settings).toMatchObject({ pauseOnReplyHours: 48, stopStages: ['WON', 'LOST', 'DISQUALIFIED'] });
  });

  it('sales settings: replyRouter off | tasks | replies, off by default', async () => {
    await sql()`delete from platform_settings where key = 'sales'`;
    expect((await call<{ replyRouter: string }>('GET', '/settings')).json.replyRouter).toBe('off');
    const r = await call<{ replyRouter: string; sendMode: string }>('PATCH', '/settings', { replyRouter: 'tasks' });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ replyRouter: 'tasks', sendMode: 'simulated' });
    expect((await call<{ replyRouter: string }>('GET', '/settings')).json.replyRouter).toBe('tasks');
    expect((await call('PATCH', '/settings', { replyRouter: 'everything' })).status).toBe(400);
    expect((await call('PATCH', '/settings', {})).status).toBe(400);
    await sql()`delete from platform_settings where key = 'sales'`;
  });
});
