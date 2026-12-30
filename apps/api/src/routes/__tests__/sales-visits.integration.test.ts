/**
 * Visits and the meeting buttons against real Postgres (sales-team.md,
 * Phase 2, migration 0172): On my way (with the WhatsApp message), check in
 * with the phone's location (window, once, distance from the map pin, the
 * far alert), check out, the button templates (English / Tamil, simulated /
 * live, already_sent), "Introduce yourself", and the managers' missed list.
 * WhatsApp (Wasi) and email are stubs: nothing leaves the test.
 */
import { vi } from 'vitest';

vi.hoisted(() => { Object.assign(process.env, { WEB_PUBLIC_BASE_URL: 'https://difai.example' }); });
const wa = vi.hoisted(() => ({
  sent: [] as Array<{ phone: string; msg: { type: string; template?: string; params?: Record<string, string>; body?: string } }>,
  templates: [] as Array<{ name: string; status: string; category: string | null; language: string | null; body: string | null; params: string[] }>,
  failNext: false,
}));
vi.mock('../../services/whatsapp.service', () => ({
  WindowClosedError: class extends Error {},
  whatsappService: {
    sendOtp: async () => null,
    sendTemplate: async () => undefined,
    sendSales: async (phone: string, msg: never) => {
      if (wa.failNext) { wa.failNext = false; throw new Error('Wasi is down'); }
      wa.sent.push({ phone, msg });
      return { id: 'wasi-1', wamid: `wamid.${Math.random()}` };
    },
    listTemplates: async () => wa.templates,
    setConsent: async () => undefined,
  },
}));
vi.mock('../../services/email.service', () => ({ emailService: { send: async () => true } }));

import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import crypto from 'node:crypto';
import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { SalesMissed, SalesVisitActionResult, SalesVisitMessages } from '@lexdraft/types';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser } from '../../__tests__/integration-fixtures';
import { errorHandler } from '../../middleware/error';
import { salesRouter } from '../sales.routes';
import { ensureDefaultsV2 } from '../../services/sales/defaults-v2';
import { SALES_TEAM_TEMPLATES, SEED_SALES_TEAM, ensureSalesTeamTemplates } from '../../services/sales/templates-sales-team';
import { clearWasiCache } from '../../services/sales/messaging';
import { run as runCli } from '../../scripts/nurture-v2-submit';

const sql = () => getIntegrationSql();
const MIN = 60_000, HOUR = 60 * MIN;
type Role = 'rep' | 'manager' | 'owner';
const roles = new Map<string, Role>();

let server: Server;
let base = '';
let owner: string, manager: string, repA: string, repB: string;

async function staff(name: string, role: 'rep' | 'manager'): Promise<string> {
  const email = `${name.toLowerCase().replace(/\W+/g, '.')}.${crypto.randomBytes(2).toString('hex')}@sales.test`;
  const [u] = await sql()<{ id: string }[]>`
    insert into users (firm_id, name, email, role, is_superadmin, sales_role, password_hash)
    values (null, ${name}, ${email}, 'Sales', false, ${role}, 'x') returning id`;
  await sql()`insert into sales_staff (user_id, available, password_set_at) values (${u!.id}::uuid, true, now())`;
  roles.set(u!.id, role);
  return u!.id;
}

let n = 0;
/** Leads made here: their meetings are removed at the end, so later files in the same run (the meeting-soon job) never see them. */
const made: string[] = [];
const phone = () => `+9197${String(30_000_000 + ++n).slice(-8)}`;
async function leadOf(userId: string, data: Record<string, unknown> = {}): Promise<{ id: string; phone: string }> {
  const row = {
    name: `Adv. Visit Lead ${++n}`, phone: phone(), source: 'MANUAL', stage: 'DEMO_BOOKED', temperature: 'WARM', message_opt_in: true,
    assigned_to_id: userId, assigned_at: new Date(), accepted_at: new Date(), ...data,
  };
  const [r] = await sql()<{ id: string; phone: string }[]>`insert into crm_leads ${sql()(row as never, Object.keys(row) as never)} returning id, phone`;
  made.push(r!.id);
  return r!;
}
const PIN = { lat: 13.0827, lng: 80.2707 };
async function visit(leadId: string, userId: string | null, data: Record<string, unknown> = {}): Promise<string> {
  const row = {
    lead_id: leadId, assigned_to_id: userId, mode: 'VISIT', starts_at: new Date(Date.now() + 30 * MIN), duration_min: 45,
    address: '12 High Court Road, Chennai', map_url: `https://maps.google.com/?q=${PIN.lat},${PIN.lng}`, ...data,
  };
  const [r] = await sql()<{ id: string }[]>`insert into crm_meetings ${sql()(row as never, Object.keys(row) as never)} returning id`;
  return r!.id;
}

async function api<T = Record<string, unknown>>(as: string, method: string, path: string, body?: unknown): Promise<{ status: number; body: T }> {
  const res = await fetch(`${base}${path}`, {
    method, headers: { 'content-type': 'application/json', 'x-as': as }, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : null) as T };
}
const meetingRow = async (id: string) => (await sql()<Record<string, unknown>[]>`select * from crm_meetings where id = ${id}::uuid`)[0]!;
const activities = async (leadId: string) => (await sql()<{ title: string }[]>`select title from crm_activities where lead_id = ${leadId}::uuid order by created_at, id`).map((a) => a.title);
const alertsFor = async (userId: string, meetingId: string) => sql()<{ kind: string; title: string }[]>`
  select kind, title from crm_notifications where user_id = ${userId}::uuid and meeting_id = ${meetingId}::uuid order by created_at`;
const outMessages = async (leadId: string) => sql()<{ template_key: string | null; status: string; body: string }[]>`
  select template_key, status, body from crm_messages where lead_id = ${leadId}::uuid and direction = 'OUT' order by created_at, id`;
const claims = async (leadId: string) => (await sql()<{ key: string }[]>`
  select key from platform_settings where key like ${`sales_button_claim:${leadId}:%`}`).map((r) => r.key);
const setTemplate = (key: string, fields: { wasi_status?: string | null; wasi_template?: string | null; active?: boolean }) =>
  sql()`update crm_message_templates set ${sql()(fields as never, Object.keys(fields) as never)} where key = ${key}`;
const sendMode = (mode: 'simulated' | 'live') => sql()`
  insert into platform_settings (key, value) values ('sales', ${sql().json({ sendMode: mode } as never)})
  on conflict (key) do update set value = excluded.value`;
// A point about `m` metres north of the pin.
const north = (m: number) => ({ lat: PIN.lat + m / 111_195, lng: PIN.lng });

beforeAll(async () => {
  const f = await seedFirm('DifAi', 'Firm');
  owner = (await seedUser(f.id, { isSuperadmin: true, name: 'Owner' })).id;
  roles.set(owner, 'owner');
  manager = await staff('Meena Manager', 'manager');
  repA = await staff('Arun Rep', 'rep');
  repB = await staff('Bala Rep', 'rep');
  await ensureDefaultsV2();

  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    const id = String(req.header('x-as') ?? '');
    const role = roles.get(id);
    if (!role) { res.status(403).json({ code: 'sales_access_required' }); return; }
    (req as unknown as { user: unknown }).user = { id, email: `${id}@sales.test` };
    (req as unknown as { salesViewer: unknown }).salesViewer = { id, role };
    next();
  });
  app.use('/api/sales', salesRouter);
  app.use(errorHandler);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/sales`;
});
afterAll(async () => {
  await sql()`delete from crm_meetings where lead_id = any(${made}::uuid[])`;
  await sendMode('simulated');
  await new Promise<void>((r) => (server ? server.close(() => r()) : r()));
});
beforeEach(async () => {
  wa.sent.length = 0;
  wa.failNext = false;
  await sendMode('simulated');
});

describe('templates: seeded with their language, never submitted', () => {
  it('seeds every sales team template once, utility, with language and no Wasi name', async () => {
    await ensureSalesTeamTemplates();
    const rows = await sql()<{ key: string; category: string; language: string; wasi_template: string | null; wasi_status: string | null; active: boolean }[]>`
      select key, category, language, wasi_template, wasi_status, active from crm_message_templates where seed_key = ${SEED_SALES_TEAM} order by key`;
    expect(rows.map((r) => r.key)).toEqual(SALES_TEAM_TEMPLATES.map((t) => t.key).sort());
    for (const r of rows) {
      expect(r).toMatchObject({ category: 'UTILITY', language: r.key.endsWith('_ta') ? 'ta' : 'en', wasi_template: null, wasi_status: null, active: true });
    }
    // demo_keep_open is the v2 one, reused (in English).
    expect((await sql()<{ seed_key: string; language: string }[]>`select seed_key, language from crm_message_templates where key = 'demo_keep_open'`)[0])
      .toEqual({ seed_key: 'v2', language: 'en' });
  });

  it('the submit script knows them: --dry-run --keys prints valid bodies (Tamil with language ta) and sends nothing', async () => {
    const keys = SALES_TEAM_TEMPLATES.map((t) => t.key);
    const out: string[] = [];
    const code = await runCli({ dryRun: true, status: false, force: false, keys, help: false }, (s) => out.push(s));
    // The report for the owner (and for whoever reads the test log).
    console.log(out.filter((l) => !l.startsWith('{')).join('\n'));
    expect(code).toBe(0);
    const json = out.filter((l) => l.startsWith('{')).map((l) => JSON.parse(l) as { name: string; language: string; category: string });
    expect(json.map((b) => b.name).sort()).toEqual(keys.map((k) => `difai_${k}`).sort());
    for (const b of json) expect(b).toMatchObject({ category: 'Utility', language: b.name.endsWith('_ta') ? 'ta' : 'en' });
    expect(out.at(-1)).toBe(`${keys.length} templates, 0 with an error (dry run: nothing sent).`);
    expect(wa.sent).toHaveLength(0);
  });
});

describe('scope and permissions', () => {
  it("another rep's meeting answers 404 for every action; a manager may say On my way but not check in", async () => {
    const theirs = await leadOf(repB);
    const m = await visit(theirs.id, repB);
    for (const [path, body] of [['on-my-way', { notifyLead: false }], ['check-in', north(10)], ['check-out', undefined], ['send', { template: 'visit_confirmed' }]] as const) {
      expect((await api(repA, 'POST', `/meetings/${m}/${path}`, body)).status).toBe(404);
    }
    expect((await api(repA, 'POST', `/leads/${theirs.id}/introduce`)).status).toBe(404);
    expect((await meetingRow(m)).on_way_at).toBeNull();

    const mgr = await api<SalesVisitActionResult>(manager, 'POST', `/meetings/${m}/on-my-way`, { notifyLead: false });
    expect(mgr.status).toBe(200);
    expect(mgr.body.meeting.onWayAt).toBeTruthy();
    const ci = await api(manager, 'POST', `/meetings/${m}/check-in`, north(10));
    expect(ci.status).toBe(403);
    expect(ci.body).toMatchObject({ code: 'assignee_only' });
  });

  it('only visits that are still booked', async () => {
    const l = await leadOf(repA);
    const video = await visit(l.id, repA, { mode: 'VIDEO' });
    expect((await api(repA, 'POST', `/meetings/${video}/on-my-way`, { notifyLead: false })).body).toMatchObject({ code: 'not_a_visit' });
    expect((await api(repA, 'POST', `/meetings/${video}/check-in`, north(5))).body).toMatchObject({ code: 'not_a_visit' });
    const cancelled = await visit(l.id, repA, { status: 'CANCELLED', starts_at: new Date(Date.now() + 3 * HOUR) });
    expect((await api(repA, 'POST', `/meetings/${cancelled}/on-my-way`, { notifyLead: false })).body).toMatchObject({ code: 'meeting_closed' });
    expect((await api(repA, 'POST', `/meetings/${cancelled}/check-in`, north(5))).body).toMatchObject({ code: 'meeting_closed' });
    expect((await api(repA, 'POST', `/meetings/${video}/check-in`, { lat: 95, lng: 80 })).status).toBe(400);
  });
});

describe('check in', () => {
  it('opens 2 hours before the start and closes 4 hours after the end', async () => {
    const l = await leadOf(repA);
    const early = await visit(l.id, repA, { starts_at: new Date(Date.now() + 2 * HOUR + 5 * MIN) });
    const r1 = await api(repA, 'POST', `/meetings/${early}/check-in`, north(10));
    expect(r1.status).toBe(409);
    expect(r1.body).toMatchObject({ code: 'too_early' });
    const justOpen = await visit(l.id, repA, { starts_at: new Date(Date.now() + 2 * HOUR - 5 * MIN) });
    expect((await api(repA, 'POST', `/meetings/${justOpen}/check-in`, north(10))).status).toBe(200);
    // Ended 4 h 10 min ago (started 4 h 55 min ago, 45 min long).
    const late = await visit(l.id, repA, { starts_at: new Date(Date.now() - 4 * HOUR - 55 * MIN) });
    expect((await api(repA, 'POST', `/meetings/${late}/check-in`, north(10))).body).toMatchObject({ code: 'too_late' });
    const stillOk = await visit(l.id, repA, { starts_at: new Date(Date.now() - 4 * HOUR - 30 * MIN) });
    expect((await api(repA, 'POST', `/meetings/${stillOk}/check-in`, north(10))).status).toBe(200);
  });

  it('once only; stores the place from the map link and the distance; a timeline line', async () => {
    const l = await leadOf(repA);
    const m = await visit(l.id, repA);
    const r = await api<SalesVisitActionResult>(repA, 'POST', `/meetings/${m}/check-in`, { ...north(120), accuracyM: 18.4 });
    expect(r.status).toBe(200);
    expect(r.body.message).toBeNull();
    expect(r.body.meeting.site).toEqual(PIN);
    expect(r.body.meeting.checkIn).toMatchObject({ accuracyM: 18 });
    expect(r.body.meeting.checkIn!.distanceM).toBeGreaterThanOrEqual(118);
    expect(r.body.meeting.checkIn!.distanceM).toBeLessThanOrEqual(122);
    expect(await activities(l.id)).toContain('Checked in for the visit (120 m from the map pin)');
    const again = await api(repA, 'POST', `/meetings/${m}/check-in`, north(5));
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ code: 'already_checked_in' });
    expect(Number((await meetingRow(m)).checkin_distance_m)).toBe(r.body.meeting.checkIn!.distanceM);
    // Close by: no alert.
    expect(await alertsFor(manager, m)).toEqual([]);
  });

  it('a short link has no coordinates: no distance, "no map pin to compare"', async () => {
    const l = await leadOf(repA);
    const m = await visit(l.id, repA, { map_url: 'https://maps.app.goo.gl/AbCd1234' });
    const r = await api<SalesVisitActionResult>(repA, 'POST', `/meetings/${m}/check-in`, north(5000));
    expect(r.status).toBe(200);
    expect(r.body.meeting.site).toBeNull();
    expect(r.body.meeting.checkIn).toMatchObject({ distanceM: null, accuracyM: null });
    expect(await activities(l.id)).toContain('Checked in for the visit (no map pin to compare)');
    expect(await alertsFor(manager, m)).toEqual([]);
    // No map link at all: the same.
    const none = await visit(l.id, repA, { map_url: null, starts_at: new Date(Date.now() + 60 * MIN) });
    expect((await api<SalesVisitActionResult>(repA, 'POST', `/meetings/${none}/check-in`, north(5))).body.meeting.checkIn!.distanceM).toBeNull();
  });

  it('more than 1 km from the pin: the managers hear about it once', async () => {
    const l = await leadOf(repA, { name: 'Adv. Far Away' });
    const m = await visit(l.id, repA);
    const r = await api<SalesVisitActionResult>(repA, 'POST', `/meetings/${m}/check-in`, north(3200));
    expect(r.status).toBe(200);
    expect(r.body.meeting.checkIn!.distanceM).toBeGreaterThan(3100);
    // Managers (the owner only when there are none).
    expect(await alertsFor(manager, m)).toEqual([{ kind: 'info', title: 'Arun Rep checked in 3.2 km from the map pin for Adv. Far Away' }]);
    expect(await alertsFor(repA, m)).toEqual([]);
    expect(await activities(l.id)).toContain('Checked in for the visit (3.2 km from the map pin)');
    // The meeting carries the distance for the warning on the rep's and the managers' screens.
    const seen = await api<{ meetings: Array<{ id: string; checkIn: { distanceM: number } | null }> }>(manager, 'GET', `/leads/${l.id}`);
    expect(seen.status).toBe(200);
    expect(seen.body.meetings.find((x) => x.id === m)!.checkIn!.distanceM).toBeGreaterThan(3100);
  });
});

describe('check out', () => {
  it('refused before check-in; then once; a timeline line', async () => {
    const l = await leadOf(repA);
    const m = await visit(l.id, repA);
    const before = await api(repA, 'POST', `/meetings/${m}/check-out`);
    expect(before.status).toBe(409);
    expect(before.body).toMatchObject({ code: 'not_checked_in' });
    await api(repA, 'POST', `/meetings/${m}/check-in`, north(30));
    const out = await api<SalesVisitActionResult>(repA, 'POST', `/meetings/${m}/check-out`);
    expect(out.status).toBe(200);
    expect(out.body.meeting.checkOutAt).toBeTruthy();
    expect((await api(repA, 'POST', `/meetings/${m}/check-out`)).body).toMatchObject({ code: 'already_checked_out' });
    expect((await activities(l.id)).some((t) => /^Checked out of the visit \(\d+ min at the office\)$/.test(t))).toBe(true);
    expect((await api(manager, 'POST', `/meetings/${m}/check-out`)).status).toBe(403);
  });

  it('checked out before the end: the form is due now (outcomeMissing on the meeting and the lead), until it is saved', async () => {
    const l = await leadOf(repA);
    const m = await visit(l.id, repA, { starts_at: new Date(Date.now() - 10 * MIN), duration_min: 60 });
    await api(repA, 'POST', `/meetings/${m}/check-in`, north(30));
    const before = await api<{ meetings: Array<{ id: string; outcomeMissing: boolean }>; outcomeMissing: boolean }>(repA, 'GET', `/leads/${l.id}`);
    expect(before.body.meetings.find((x) => x.id === m)!.outcomeMissing).toBe(false);
    const out = await api<SalesVisitActionResult>(repA, 'POST', `/meetings/${m}/check-out`);
    expect(out.body.meeting.outcomeMissing).toBe(true);
    const lead = await api<{ meetings: Array<{ id: string; outcomeMissing: boolean }>; outcomeMissing: boolean }>(repA, 'GET', `/leads/${l.id}`);
    expect(lead.body.meetings.find((x) => x.id === m)!.outcomeMissing).toBe(true);
    expect(lead.body.outcomeMissing).toBe(true);
    // The same rule blocks a stage move that needs the form (MEETING_ENDED_NO_OUTCOME).
    await sql()`update crm_meetings set outcome = ${sql().json({ held: 'held' } as never)}, status = 'HELD' where id = ${m}::uuid`;
    const after = await api<{ meetings: Array<{ id: string; outcomeMissing: boolean }>; outcomeMissing: boolean }>(repA, 'GET', `/leads/${l.id}`);
    expect(after.body.meetings.find((x) => x.id === m)!.outcomeMissing).toBe(false);
    expect(after.body.outcomeMissing).toBe(false);
  });

  it('a visit that has started cannot move to another time or person; notes and cancelling still work', async () => {
    const l = await leadOf(repA);
    const m = await visit(l.id, repA, { starts_at: new Date(Date.now() - 5 * MIN), duration_min: 60 });
    await api(repA, 'POST', `/meetings/${m}/check-in`, north(30));
    const moved = await api(manager, 'PATCH', `/meetings/${m}`, { startsAt: new Date(Date.now() + 24 * 60 * MIN).toISOString(), allowAway: true });
    expect(moved.status).toBe(409);
    expect(moved.body).toMatchObject({ code: 'visit_started' });
    const given = await api(manager, 'PATCH', `/meetings/${m}`, { assignedToId: repB, allowAway: true });
    expect(given.body).toMatchObject({ code: 'visit_started' });
    expect((await api(repA, 'PATCH', `/meetings/${m}`, { note: 'Parking at the back' })).status).toBe(200);
    expect((await meetingRow(m)).assigned_to_id).toBe(repA);
    expect((await api(manager, 'PATCH', `/meetings/${m}`, { status: 'CANCELLED' })).status).toBe(200);
  });

  it("after a hand-over the next rep sees the visit, but not the earlier rep's check-in place", async () => {
    const l = await leadOf(repA);
    const m = await visit(l.id, repA, { starts_at: new Date(Date.now() - 5 * MIN), duration_min: 60 });
    await api(repA, 'POST', `/meetings/${m}/check-in`, north(30));
    await sql()`update crm_leads set assigned_to_id = ${repB}::uuid where id = ${l.id}::uuid`;
    type Lead = { meetings: Array<{ id: string; checkIn: { lat: number | null; lng: number | null; distanceM: number | null } | null }> };
    const theirs = (await api<Lead>(repB, 'GET', `/leads/${l.id}`)).body.meetings.find((x) => x.id === m)!;
    expect(theirs.checkIn).toMatchObject({ lat: null, lng: null });
    expect(theirs.checkIn!.distanceM).not.toBeNull();
    const mgr = (await api<Lead>(manager, 'GET', `/leads/${l.id}`)).body.meetings.find((x) => x.id === m)!;
    expect(mgr.checkIn!.lat).toEqual(expect.any(Number));
  });
});

describe('On my way', () => {
  it('sets on_way_at once; without notify no message', async () => {
    const l = await leadOf(repA);
    const m = await visit(l.id, repA);
    const r1 = await api<SalesVisitActionResult>(repA, 'POST', `/meetings/${m}/on-my-way`, { notifyLead: false });
    expect(r1.status).toBe(200);
    expect(r1.body.message).toBeNull();
    const first = r1.body.meeting.onWayAt;
    expect(first).toBeTruthy();
    const r2 = await api<SalesVisitActionResult>(repA, 'POST', `/meetings/${m}/on-my-way`, { notifyLead: false });
    expect(r2.body.meeting.onWayAt).toBe(first);
    expect((await activities(l.id)).filter((t) => t === 'On the way to the visit')).toHaveLength(1);
    expect(await outMessages(l.id)).toEqual([]);
  });

  it('notify in simulated mode: not approved is a reason (and frees the 10-minute claim), approved is stored (simulated), filled in; a second one within 10 min is a reason, not an error', async () => {
    const l = await leadOf(repA, { name: 'Adv. Selvaraj Kumar' });
    const m = await visit(l.id, repA);
    await setTemplate('visit_on_my_way', { wasi_status: null });
    const refused = await api<SalesVisitActionResult>(repA, 'POST', `/meetings/${m}/on-my-way`, { notifyLead: true });
    expect(refused.status).toBe(200);
    expect(refused.body.meeting.onWayAt).toBeTruthy();
    expect(refused.body.message).toEqual({ sent: false, reason: 'template_not_approved', templateKey: 'visit_on_my_way' });

    await setTemplate('visit_on_my_way', { wasi_status: 'approved' });
    const ok = await api<SalesVisitActionResult>(repA, 'POST', `/meetings/${m}/on-my-way`, { notifyLead: true });
    expect(ok.body.message).toEqual({ sent: false, reason: 'simulated', templateKey: 'visit_on_my_way' });
    const msgs = await outMessages(l.id);
    expect(msgs).toHaveLength(1);
    expect(msgs[0]).toMatchObject({ template_key: 'visit_on_my_way', status: 'SIMULATED' });
    expect(msgs[0]!.body).toMatch(/^Hi Selvaraj, Arun from DifAi is on the way to your office and will reach around \d{1,2}:\d{2} [ap]m\./);
    expect(wa.sent).toHaveLength(0);

    // "On the way" is saved anyway, so the second press answers 200 with the reason and the meeting.
    const again = await api<SalesVisitActionResult>(repA, 'POST', `/meetings/${m}/on-my-way`, { notifyLead: true });
    expect(again.status).toBe(200);
    expect(again.body.message).toEqual({ sent: false, reason: 'already_sent', templateKey: null });
    expect(again.body.meeting.onWayAt).toBeTruthy();
    expect(await outMessages(l.id)).toHaveLength(1);
    expect(await claims(l.id)).toEqual([]);
  });

  it('opted out: a reason, the action still works', async () => {
    const l = await leadOf(repA, { message_opt_in: false });
    const m = await visit(l.id, repA);
    const r = await api<SalesVisitActionResult>(repA, 'POST', `/meetings/${m}/on-my-way`, { notifyLead: true });
    expect(r.status).toBe(200);
    expect(r.body.message).toEqual({ sent: false, reason: 'opted_out', templateKey: null });
    expect(r.body.meeting.onWayAt).toBeTruthy();
  });

  it('a Tamil lead gets the Tamil copy; live mode sends it as its approved Wasi template, by name, with the values', async () => {
    const l = await leadOf(repA, { name: 'Adv. Murugan', language: 'ta' });
    const m = await visit(l.id, repA);
    await setTemplate('visit_on_my_way_ta', { wasi_status: 'approved', wasi_template: 'difai_visit_on_my_way_ta' });
    wa.templates = [{ name: 'difai_visit_on_my_way_ta', status: 'APPROVED', category: 'UTILITY', language: 'ta', body: null, params: ['name', 'rep', 'time'] }];
    clearWasiCache();
    await sendMode('live');
    const r = await api<SalesVisitActionResult>(repA, 'POST', `/meetings/${m}/on-my-way`, { notifyLead: true });
    expect(r.body.message).toEqual({ sent: true, reason: null, templateKey: 'visit_on_my_way_ta' });
    expect(wa.sent).toHaveLength(1);
    expect(wa.sent[0]!.phone).toBe(l.phone);
    expect(wa.sent[0]!.msg).toMatchObject({ type: 'template', template: 'difai_visit_on_my_way_ta', params: { name: 'Murugan', rep: 'Arun' } });
    expect(wa.sent[0]!.msg.params!.time).toMatch(/^\d{1,2}:\d{2} [ap]m$/);
    const [msg] = await outMessages(l.id);
    expect(msg).toMatchObject({ template_key: 'visit_on_my_way_ta', status: 'SENT' });
    expect(msg!.body).toMatch(/^வணக்கம் Murugan, DifAi குழுவைச் சேர்ந்த Arun /);

    // Live and not approved: the button's send is refused with the reason, nothing goes.
    await setTemplate('visit_confirmed', { wasi_status: null });
    const l2 = await leadOf(repA);
    const m2 = await visit(l2.id, repA);
    wa.sent.length = 0;
    const r2 = await api<SalesVisitActionResult>(repA, 'POST', `/meetings/${m2}/send`, { template: 'visit_confirmed' });
    expect(r2.body.message).toMatchObject({ sent: false, reason: 'template_not_approved' });
    expect(wa.sent).toHaveLength(0);
  });

  it('readiness uses the sender\'s own rule, in both modes: ready exactly when the send would go', async () => {
    const body = async () => (await api<SalesVisitMessages>(repA, 'GET', '/visits/messages')).body;
    // The English copies (what a non-Tamil lead gets); the Tamil ones are checked below.
    const ready = async () => {
      const b = await body();
      return { sendMode: b.sendMode, ready: Object.fromEntries(Object.entries(b.ready).map(([k, v]) => [k, v.en])) as Record<string, boolean> };
    };
    for (const k of ['visit_confirmed', 'meeting_reminder', 'visit_on_my_way', 'rep_changed']) {
      await setTemplate(k, { wasi_status: null, wasi_template: null, active: true });
      await setTemplate(`${k}_ta`, { wasi_status: null, wasi_template: null, active: true });
    }
    // Simulated: not approved is refused by the sender, so it is not ready either.
    expect((await ready()).ready).toEqual({ visit_confirmed: false, meeting_reminder: false, visit_on_my_way: false, rep_changed: false });
    const l = await leadOf(repA);
    const m = await visit(l.id, repA, { starts_at: new Date(Date.now() + 10 * MIN) });
    expect((await api<SalesVisitActionResult>(repA, 'POST', `/meetings/${m}/send`, { template: 'meeting_reminder' })).body.message)
      .toMatchObject({ sent: false, reason: 'template_not_approved' });

    // Approved: ready in simulated mode; in live mode only with its Wasi name too.
    await setTemplate('meeting_reminder', { wasi_status: 'approved' });
    expect((await ready()).ready).toMatchObject({ meeting_reminder: true, visit_confirmed: false });
    await sendMode('live');
    expect((await ready())).toMatchObject({ sendMode: 'live', ready: { meeting_reminder: false } });
    await setTemplate('meeting_reminder', { wasi_template: 'difai_meeting_reminder' });
    expect((await ready()).ready.meeting_reminder).toBe(true);

    // Only the Tamil copy approved: reported per language, so the web lets a Tamil lead have it and makes the others wait.
    await setTemplate('visit_on_my_way_ta', { wasi_status: 'approved', wasi_template: 'difai_visit_on_my_way_ta' });
    expect((await body()).ready.visit_on_my_way).toEqual({ en: false, ta: true });
    expect((await body()).ready.meeting_reminder).toEqual({ en: true, ta: false });
    // Switched off: never ready, even when approved.
    await setTemplate('meeting_reminder', { active: false });
    expect((await ready()).ready.meeting_reminder).toBe(false);
    await setTemplate('meeting_reminder', { active: true });
  });

  it('the 10-minute claim: a send in progress blocks a second tap, a failed send frees it for a retry, a stale one never blocks', async () => {
    const l = await leadOf(repA);
    const m = await visit(l.id, repA);
    await setTemplate('visit_confirmed', { wasi_status: 'approved', wasi_template: 'difai_visit_confirmed', active: true });
    wa.templates = [{ name: 'difai_visit_confirmed', status: 'APPROVED', category: 'UTILITY', language: 'en', body: null, params: ['name', 'date', 'time'] }];
    clearWasiCache();
    await sendMode('live');
    const claimKey = `sales_button_claim:${l.id}:visit_confirmed`;

    // Another tap is sending right now.
    await sql()`insert into platform_settings (key, value) values (${claimKey}, ${sql().json({ at: new Date().toISOString() } as never)})`;
    expect((await api(repA, 'POST', `/meetings/${m}/send`, { template: 'visit_confirmed' })).body).toMatchObject({ code: 'already_sent' });
    expect(wa.sent).toHaveLength(0);
    // Left over from a crash 11 minutes ago: ignored.
    await sql()`update platform_settings set value = ${sql().json({ at: new Date(Date.now() - 11 * MIN).toISOString() } as never)} where key = ${claimKey}`;

    // WhatsApp fails: nothing counted, the claim is gone, the retry goes.
    wa.failNext = true;
    const failed = await api<SalesVisitActionResult>(repA, 'POST', `/meetings/${m}/send`, { template: 'visit_confirmed' });
    expect(failed.body.message?.sent ?? false).toBe(false);
    expect(await claims(l.id)).toEqual([]);
    const retry = await api<SalesVisitActionResult>(repA, 'POST', `/meetings/${m}/send`, { template: 'visit_confirmed' });
    expect(retry.status).toBe(200);
    expect(retry.body.message).toEqual({ sent: true, reason: null, templateKey: 'visit_confirmed' });
    expect(wa.sent).toHaveLength(1);
    expect(await claims(l.id)).toEqual([]);
    // Sent: now the message itself blocks a resend.
    expect((await api(repA, 'POST', `/meetings/${m}/send`, { template: 'visit_confirmed' })).body).toMatchObject({ code: 'already_sent' });
    expect(wa.sent).toHaveLength(1);
  });
});

describe('Send confirmation / reminder, Introduce yourself', () => {
  it('the confirmation is for office visits only (it says someone will come): video and phone answer 400, nothing stored', async () => {
    await setTemplate('visit_confirmed', { wasi_status: 'approved' });
    for (const mode of ['VIDEO', 'PHONE']) {
      const l = await leadOf(repA);
      const m = await visit(l.id, repA, { mode, map_url: null, address: null });
      const r = await api(repA, 'POST', `/meetings/${m}/send`, { template: 'visit_confirmed' });
      expect(r.status).toBe(400);
      expect(r.body).toMatchObject({ code: 'not_a_visit' });
      expect(await outMessages(l.id)).toEqual([]);
    }
    // Not once the visit has started.
    const l = await leadOf(repA);
    const started = await visit(l.id, repA, { starts_at: new Date(Date.now() - 2 * MIN) });
    expect((await api(repA, 'POST', `/meetings/${started}/send`, { template: 'visit_confirmed' })).body).toMatchObject({ code: 'too_late' });
  });

  it('the reminder ("in about 15 minutes") only from 20 minutes before to 5 minutes after the start, any mode', async () => {
    await setTemplate('meeting_reminder', { wasi_status: 'approved', active: true });
    const l = await leadOf(repA);
    const early = await visit(l.id, repA, { starts_at: new Date(Date.now() + 30 * MIN) });
    expect((await api(repA, 'POST', `/meetings/${early}/send`, { template: 'meeting_reminder' })).body).toMatchObject({ code: 'too_early' });
    const late = await visit(l.id, repA, { starts_at: new Date(Date.now() - 7 * MIN) });
    expect((await api(repA, 'POST', `/meetings/${late}/send`, { template: 'meeting_reminder' })).body).toMatchObject({ code: 'too_late' });
    expect(await outMessages(l.id)).toEqual([]);
    const l2 = await leadOf(repA, { name: 'Adv. Ravi' });
    const video = await visit(l2.id, repA, { mode: 'VIDEO', map_url: null, starts_at: new Date(Date.now() + 15 * MIN) });
    const ok = await api<SalesVisitActionResult>(repA, 'POST', `/meetings/${video}/send`, { template: 'meeting_reminder' });
    expect(ok.status).toBe(200);
    expect(ok.body.message).toEqual({ sent: false, reason: 'simulated', templateKey: 'meeting_reminder' });
    expect((await outMessages(l2.id))[0]!.body).toMatch(/^Hi Ravi, your DifAi demo with Arun starts in about 15 minutes\./);
  });

  it("confirmation carries the meeting's date and time", async () => {
    const l = await leadOf(repA, { name: 'Adv. Lakshmi Narayanan' });
    const start = new Date('2027-01-05T05:30:00Z'); // Tue 5 Jan, 11:00 am IST
    const m = await visit(l.id, repA, { starts_at: start });
    await setTemplate('visit_confirmed', { wasi_status: 'approved' });
    const r = await api<SalesVisitActionResult>(repA, 'POST', `/meetings/${m}/send`, { template: 'visit_confirmed' });
    expect(r.status).toBe(200);
    expect(r.body.message).toEqual({ sent: false, reason: 'simulated', templateKey: 'visit_confirmed' });
    const [msg] = await outMessages(l.id);
    expect(msg!.body).toBe('Hi Lakshmi, your DifAi demo is booked for Tue, 5 Jan at 11:00 am at your office. Someone from the DifAi team will come to meet you in person.\n\nNeed another time? Just reply here.');
    expect((await api(repA, 'POST', `/meetings/${m}/send`, { template: 'visit_confirmed' })).body).toMatchObject({ code: 'already_sent' });
    expect((await api(repA, 'POST', `/meetings/${m}/send`, { template: 'rep_changed' })).status).toBe(400);
  });

  it('Introduce yourself: only the assignee; rep_changed with their first name', async () => {
    const l = await leadOf(repA, { name: 'Adv. Devi' });
    await setTemplate('rep_changed', { wasi_status: 'approved' });
    expect((await api(manager, 'POST', `/leads/${l.id}/introduce`)).status).toBe(403);
    const r = await api<{ message: { sent: boolean; reason: string } }>(repA, 'POST', `/leads/${l.id}/introduce`);
    expect(r.status).toBe(200);
    expect(r.body.message).toMatchObject({ sent: false, reason: 'simulated' });
    expect((await outMessages(l.id))[0]!.body).toBe('Hi Devi, from now on Arun from the DifAi team will look after your demo and any questions.\n\nYou can reply here any time.');
  });

  it('the composer fills {{rep}}, {{date}} and {{time}} from the lead (shared variable filling)', async () => {
    const l = await leadOf(repA, { name: 'Adv. Kannan' });
    await visit(l.id, repA, { starts_at: new Date('2027-01-06T08:30:00Z') }); // Wed 6 Jan, 2:00 pm IST
    const p = await api<{ body: string; missing: string[] }>(repA, 'POST', `/leads/${l.id}/messages/preview`, { templateKey: 'visit_confirmed' });
    expect(p.body.missing).toEqual([]);
    expect(p.body.body).toContain('booked for Wed, 6 Jan at 2:00 pm at your office');
    const q = await api<{ body: string; missing: string[] }>(repA, 'POST', `/leads/${l.id}/messages/preview`, { templateKey: 'visit_on_my_way' });
    expect(q.body.missing).toEqual([]);
    expect(q.body.body).toContain('Arun from DifAi is on the way');
  });
});

describe('missed: visits without check-in', () => {
  it('lists visits that ended in the last 7 days, booked or held, never checked in; managers only', async () => {
    const l = await leadOf(repA);
    const ended = await visit(l.id, repA, { starts_at: new Date(Date.now() - 3 * HOUR) });
    const held = await visit(l.id, repA, { starts_at: new Date(Date.now() - 2 * 24 * HOUR), status: 'HELD' });
    const checked = await visit(l.id, repA, { starts_at: new Date(Date.now() - 5 * HOUR), checkin_at: new Date(Date.now() - 5 * HOUR), checkin_lat: 13, checkin_lng: 80 });
    const old = await visit(l.id, repA, { starts_at: new Date(Date.now() - 8 * 24 * HOUR) });
    const upcoming = await visit(l.id, repA, { starts_at: new Date(Date.now() + 5 * HOUR) });
    const cancelled = await visit(l.id, repA, { starts_at: new Date(Date.now() - 6 * HOUR), status: 'CANCELLED' });
    const video = await visit(l.id, repA, { starts_at: new Date(Date.now() - 7 * HOUR), mode: 'VIDEO' });
    const r = await api<SalesMissed>(manager, 'GET', '/missed');
    expect(r.status).toBe(200);
    const ids = r.body.noCheckIn.map((m) => m.id);
    expect(ids).toEqual(expect.arrayContaining([ended, held]));
    for (const not of [checked, old, upcoming, cancelled, video]) expect(ids).not.toContain(not);
    expect((await api(repA, 'GET', '/missed')).status).toBe(403);
  });
});
