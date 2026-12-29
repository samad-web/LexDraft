/**
 * GET /api/sales/numbers and /me/preferences against real Postgres
 * (build-docs/features/sales-team.md, Phase 2). A small known history in
 * November 2026 (IST), and every number in services/sales-team/numbers.ts
 * checked against it: per person, the team total, by source and by type,
 * what a rep may see, the dates, and the morning email switch.
 */
import { vi } from 'vitest';

vi.hoisted(() => { Object.assign(process.env, { WEB_PUBLIC_BASE_URL: 'https://difai.example' }); });
vi.mock('../../services/whatsapp.service', () => ({
  WindowClosedError: class extends Error {},
  whatsappService: {
    sendOtp: async () => null,
    sendTemplate: async () => undefined,
    sendSales: async () => ({ id: 'wasi-1', wamid: `wamid.${Math.random()}` }),
    listTemplates: async () => [],
    setConsent: async () => undefined,
  },
}));
vi.mock('../../services/email.service', () => ({ emailService: { send: async () => true } }));

import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import crypto from 'node:crypto';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SalesNumbers, SalesNumbersPerson, SalesPreferences } from '@lexdraft/types';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser } from '../../__tests__/integration-fixtures';
import { errorHandler } from '../../middleware/error';
import { salesRouter } from '../sales.routes';
import { istDay, parsePeriod } from '../../services/sales-team/numbers';

const sql = () => getIntegrationSql();
const MIN = 60_000;
type Role = 'rep' | 'manager' | 'owner';
const roles = new Map<string, Role>();

let server: Server;
let base = '';
let owner: string, otherOwner: string, manager: string, repA: string, repB: string, repC: string, repZ: string;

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
const phone = () => `+9196${String(40_000_000 + ++n).slice(-8)}`;
async function lead(data: Record<string, unknown>): Promise<string> {
  const row = { name: `Adv. Lead ${++n}`, phone: phone(), source: 'MANUAL', stage: 'NEW', temperature: 'COLD', message_opt_in: true, ...data };
  const [r] = await sql()<{ id: string }[]>`insert into crm_leads ${sql()(row as never, Object.keys(row) as never)} returning id`;
  return r!.id;
}
async function hand(leadId: string, reason: string, o: { to?: string | null; from?: string | null; by?: string | null; at: Date }) {
  await sql()`
    insert into crm_lead_assignments (lead_id, from_user_id, to_user_id, by_user_id, reason, created_at)
    values (${leadId}::uuid, ${o.from ?? null}, ${o.to ?? null}, ${o.by ?? null}, ${reason}, ${o.at})`;
}
const activity = (leadId: string, userId: string | null, type: string, at: Date, title = type) => sql()`
  insert into crm_activities (lead_id, user_id, type, title, created_at) values (${leadId}::uuid, ${userId}, ${type}, ${title}, ${at})`;
async function meeting(leadId: string, userId: string | null, mode: string, startsAt: Date, status: string, outcome?: { by: string; at: Date }) {
  await sql()`
    insert into crm_meetings (lead_id, assigned_to_id, mode, starts_at, duration_min, status, outcome, outcome_at, outcome_by_id)
    values (${leadId}::uuid, ${userId}, ${mode}, ${startsAt}, 45, ${status},
      ${outcome ? sql().json({ held: 'held' } as never) : null}, ${outcome?.at ?? null}, ${outcome?.by ?? null})`;
}

async function api<T = Record<string, unknown>>(as: string, method: string, path: string, body?: unknown): Promise<{ status: number; body: T }> {
  const res = await fetch(`${base}${path}`, {
    method, headers: { 'content-type': 'application/json', 'x-as': as }, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : null) as T };
}

// November 2026 in India time. 05:30Z = 11:00 IST.
const at = (iso: string, plusMin = 0) => new Date(Date.parse(iso) + plusMin * MIN);
const NOV = '/numbers?from=2026-11-01&to=2026-11-30';
const row = (body: SalesNumbers, id: string): SalesNumbersPerson => {
  const r = body.people.find((p) => p.userId === id);
  if (!r) throw new Error(`no row for ${id}`);
  return r;
};

beforeAll(async () => {
  const f = await seedFirm('DifAi', 'Firm');
  owner = (await seedUser(f.id, { isSuperadmin: true, name: 'Owner' })).id;
  roles.set(owner, 'owner');
  otherOwner = (await seedUser(f.id, { isSuperadmin: true, name: 'Quiet Owner' })).id;
  manager = await staff('Meena Manager', 'manager');
  repA = await staff('Arun Rep', 'rep');
  repB = await staff('Bala Rep', 'rep');
  repC = await staff('Chitra Gone', 'rep');
  repZ = await staff('Zara New', 'rep');
  await sql()`update sales_staff set removed_at = now() where user_id = ${repC}::uuid`;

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

  // ---- Arun (repA) ----
  // L1: given by the manager, accepted after 4 min, first call after 10, won in Nov for 6,990.
  const t1 = at('2026-11-10T05:30:00Z');
  const L1 = await lead({ source: 'SIGNUP', created_at: at('2026-11-09T05:00:00Z'), assigned_to_id: repA, stage: 'WON', won_at: at('2026-11-12T06:00:00Z'), deal_value: 6990 });
  await hand(L1, 'manual', { to: repA, by: manager, at: t1 });
  await hand(L1, 'accepted', { from: repA, to: repA, by: repA, at: at('2026-11-10T05:30:00Z', 4) });
  await activity(L1, repA, 'SYSTEM', at('2026-11-10T05:30:00Z', 4), 'Accepted by Arun');
  await activity(L1, repA, 'CALL', at('2026-11-10T05:30:00Z', 10));
  await meeting(L1, repA, 'VIDEO', at('2026-11-11T06:00:00Z'), 'HELD', { by: repA, at: at('2026-11-11T07:00:00Z') });
  // L2: round-robin, accepted after 8, first note after 20; a no-show visit, a phone call with no form, a cancelled one.
  const L2 = await lead({ source: 'DEMO', created_at: at('2026-11-11T05:00:00Z'), assigned_to_id: repA });
  await hand(L2, 'round_robin', { to: repA, at: at('2026-11-11T05:30:00Z') });
  await hand(L2, 'accepted', { from: repA, to: repA, by: repA, at: at('2026-11-11T05:30:00Z', 8) });
  await activity(L2, repA, 'NOTE', at('2026-11-11T05:30:00Z', 20));
  await meeting(L2, repA, 'VISIT', at('2026-11-15T06:00:00Z'), 'NO_SHOW', { by: repA, at: at('2026-11-15T08:00:00Z') });
  await meeting(L2, repA, 'PHONE', at('2026-11-16T06:00:00Z'), 'SCHEDULED');
  await meeting(L2, repA, 'VIDEO', at('2026-11-17T06:00:00Z'), 'CANCELLED');
  await meeting(L2, repA, 'VIDEO', at('2026-12-02T06:00:00Z'), 'HELD', { by: repA, at: at('2026-12-02T07:00:00Z') });
  // L3: demo booking, not accepted in time (back to Unassigned); only the manager wrote a note.
  const L3 = await lead({ source: 'DEMO', created_at: at('2026-11-12T05:00:00Z') });
  await hand(L3, 'demo_booking', { to: repA, at: at('2026-11-12T05:30:00Z') });
  await activity(L3, manager, 'NOTE', at('2026-11-12T05:30:00Z', 5));
  await hand(L3, 'accept_timeout', { from: repA, at: at('2026-11-12T05:30:00Z', 10) });
  // L4: Arun added it himself (no accept), first WhatsApp after 30 min, lost on 14 Nov.
  const L4 = await lead({ source: 'MANUAL', created_at: at('2026-11-13T05:00:00Z'), assigned_to_id: repA, stage: 'LOST', lost_reason: 'Price' });
  await hand(L4, 'manual', { to: repA, by: repA, at: at('2026-11-13T05:30:00Z') });
  await sql()`
    insert into crm_messages (lead_id, phone, direction, body, status, automated, sent_by, created_at)
    values (${L4}::uuid, '+910000000000', 'OUT', 'Hello', 'SENT', false, ${repA}::uuid, ${at('2026-11-13T05:30:00Z', 30)})`;
  await activity(L4, repA, 'STAGE_CHANGE', at('2026-11-14T06:00:00Z'), 'Stage New → Lost');
  // L5: given in October (23:30 IST on 31 Oct: outside), won on 20 Nov for 1,699.
  const L5 = await lead({ source: 'SIGNUP', created_at: at('2026-10-01T05:00:00Z'), assigned_to_id: repA, stage: 'WON', won_at: at('2026-11-20T06:00:00Z'), deal_value: 1699 });
  await hand(L5, 'manual', { to: repA, by: manager, at: at('2026-10-31T18:00:00Z') });
  // L6: given at 00:15 IST on 1 Nov (inside), nothing done yet.
  const L6 = await lead({ source: 'WHATSAPP', created_at: at('2026-10-31T18:40:00Z'), assigned_to_id: repA });
  await hand(L6, 'manual', { to: repA, by: manager, at: at('2026-10-31T18:45:00Z') });
  // Lost in October: not in November's numbers.
  const L11 = await lead({ source: 'OTHER', created_at: at('2026-09-01T05:00:00Z'), assigned_to_id: repA, stage: 'LOST', lost_reason: 'x' });
  await activity(L11, repA, 'STAGE_CHANGE', at('2026-10-20T06:00:00Z'), 'Stage New → Lost');

  // ---- Bala (repB) ----
  // L7: accepted after 2, first call after 30, given back after 60.
  const L7 = await lead({ source: 'SIGNUP', created_at: at('2026-11-10T05:00:00Z') });
  await hand(L7, 'manual', { to: repB, by: manager, at: at('2026-11-10T06:00:00Z') });
  await hand(L7, 'accepted', { from: repB, to: repB, by: repB, at: at('2026-11-10T06:00:00Z', 2) });
  await activity(L7, repB, 'CALL', at('2026-11-10T06:00:00Z', 30));
  await hand(L7, 'returned', { from: repB, by: repB, at: at('2026-11-10T06:00:00Z', 60) });
  // L8: Bala's (no hand-over row), a visit held.
  const L8 = await lead({ source: 'REFERRAL', created_at: at('2026-11-17T05:00:00Z'), assigned_to_id: repB });
  await meeting(L8, repB, 'VISIT', at('2026-11-18T06:00:00Z'), 'HELD', { by: repB, at: at('2026-11-18T07:00:00Z') });

  // ---- the owner (superadmin) took one; Chitra (removed since) had one ----
  const L9 = await lead({ source: 'MANUAL', created_at: at('2026-11-20T05:00:00Z'), assigned_to_id: owner });
  await hand(L9, 'manual', { to: owner, by: owner, at: at('2026-11-20T05:30:00Z') });
  const L10 = await lead({ source: 'OTHER', created_at: at('2026-11-05T05:00:00Z'), assigned_to_id: manager });
  await hand(L10, 'manual', { to: repC, by: manager, at: at('2026-11-05T05:30:00Z') });
  await hand(L10, 'staff_removed', { from: repC, to: manager, at: at('2026-11-06T05:30:00Z') });
});
afterAll(() => new Promise<void>((r) => (server ? server.close(() => r()) : r())));

describe('the numbers, per person (definitions in numbers.ts)', () => {
  it("Arun's row: every definition", async () => {
    const r = await api<SalesNumbers>(manager, 'GET', NOV);
    expect(r.status).toBe(200);
    expect(r.body.from).toBe('2026-11-01');
    expect(r.body.to).toBe('2026-11-30');
    const a = row(r.body, repA);
    expect(a.name).toBe('Arun Rep');
    expect(a.role).toBe('rep');
    // assigned: L1 manual, L2 round-robin, L3 demo booking, L4 own, L6 at 00:15 IST on 1 Nov. Not L5 (31 Oct IST).
    expect(a.assigned).toBe(5);
    // accepted: L1, L2.
    expect(a.accepted).toBe(2);
    // returned: L3 (accept timeout).
    expect(a.returned).toBe(1);
    // accept minutes: 4 and 8 (L3 timed out, L4 needed none, L6 not yet).
    expect(a.medianAcceptMin).toBe(6);
    // first response: L1 call 10, L2 note 20, L4 WhatsApp 30 (L3: only the manager's note; L6: nothing).
    expect(a.medianFirstResponseMin).toBe(20);
    // meetings starting in Nov: held video, no-show visit, phone call without a form. Not the cancelled one, not December's.
    expect(a.meetingsBooked).toBe(3);
    expect(a.meetingsHeld).toBe(1);
    expect(a.noShows).toBe(1);
    expect(a.formsMissing).toBe(1);
    // won in Nov: L1 and L5 (given in October, still his win); lost: L4 (L11 was lost in October).
    expect(a.won).toBe(2);
    expect(a.wonValue).toBe(8689);
    expect(a.lost).toBe(1);
    expect(a.conversion).toBeCloseTo(0.4);
  });

  it("Bala's row, the owner's, a removed person's, someone with nothing", async () => {
    const r = await api<SalesNumbers>(manager, 'GET', NOV);
    const b = row(r.body, repB);
    expect(b).toMatchObject({
      assigned: 1, accepted: 1, returned: 1, medianAcceptMin: 2, medianFirstResponseMin: 30,
      meetingsBooked: 1, meetingsHeld: 1, noShows: 0, formsMissing: 0, won: 0, lost: 0, wonValue: 0, conversion: 0,
    });
    // A superadmin who had a lead shows, as 'owner'; one without work does not.
    expect(row(r.body, owner)).toMatchObject({ role: 'owner', assigned: 1, accepted: 0, medianAcceptMin: null, medianFirstResponseMin: null });
    expect(r.body.people.some((p) => p.userId === otherOwner)).toBe(false);
    // Removed staff with work in the period show; staff_removed is not "assigned" to the manager.
    expect(row(r.body, repC)).toMatchObject({ assigned: 1, returned: 0 });
    expect(row(r.body, manager)).toMatchObject({ assigned: 0, won: 0 });
    // Active staff with nothing still show, with zeros.
    expect(row(r.body, repZ)).toMatchObject({ assigned: 0, conversion: null, medianAcceptMin: null, wonValue: 0 });
    // Busiest first.
    expect(r.body.people[0]!.userId).toBe(repA);
  });

  it('the team total: sums, and medians over everyone’s leads together', async () => {
    const { body } = await api<SalesNumbers>(manager, 'GET', NOV);
    expect(body.total).toMatchObject({
      assigned: 8, accepted: 3, returned: 2, meetingsBooked: 4, meetingsHeld: 2, noShows: 1, formsMissing: 1,
      won: 2, lost: 1, wonValue: 8689,
      // accept: 4, 8, 2 → 4. First response: 10, 20, 30, 30 → 25.
      medianAcceptMin: 4, medianFirstResponseMin: 25,
    });
    expect(body.total.conversion).toBeCloseTo(2 / 8);
  });

  it('by source (leads created in the period) and by type (meetings in the period)', async () => {
    const { body } = await api<SalesNumbers>(manager, 'GET', NOV);
    const src = Object.fromEntries(body.bySource.map((s) => [s.source, [s.leads, s.won]]));
    // L1 + L7 sign-ups (L1 paid); L2 + L3 demos; L4 + L9 by hand; L6 WhatsApp (created 00:10 IST on 1 Nov); L8; L10.
    expect(src).toEqual({ SIGNUP: [2, 1], DEMO: [2, 0], MANUAL: [2, 0], WHATSAPP: [1, 0], REFERRAL: [1, 0], OTHER: [1, 0] });
    expect(body.bySource.find((s) => s.source === 'SIGNUP')).toMatchObject({ label: 'Signed up', conversion: 0.5 });
    const mode = Object.fromEntries(body.byMode.map((m) => [m.mode, [m.booked, m.held, m.won]]));
    expect(mode).toEqual({ VIDEO: [1, 1, 1], VISIT: [2, 1, 0], PHONE: [1, 0, 0] });
    expect(body.byMode.find((m) => m.mode === 'VISIT')!.label).toBe('In-person visit');
  });

  it('one person for a manager with ?userId=', async () => {
    const { status, body } = await api<SalesNumbers>(manager, 'GET', `${NOV}&userId=${repB}`);
    expect(status).toBe(200);
    expect(body.people.map((p) => p.userId)).toEqual([repB]);
    expect(body.total).toMatchObject({ assigned: 1, medianFirstResponseMin: 30 });
    expect(Object.fromEntries(body.bySource.map((s) => [s.source, s.leads]))).toEqual({ REFERRAL: 1 });
    expect(body.byMode.map((m) => m.mode)).toEqual(['VISIT']);
    // Someone with nothing still gets their row; an unknown id is 404.
    expect((await api<SalesNumbers>(manager, 'GET', `${NOV}&userId=${otherOwner}`)).body.people[0]).toMatchObject({ role: 'owner', assigned: 0 });
    expect((await api(manager, 'GET', `${NOV}&userId=${crypto.randomUUID()}`)).status).toBe(404);
  });
});

describe('a rep sees only their own', () => {
  it('gets only their row, their own leads by source and their own meetings by type', async () => {
    const { status, body } = await api<SalesNumbers>(repA, 'GET', NOV);
    expect(status).toBe(200);
    expect(body.people.map((p) => p.userId)).toEqual([repA]);
    expect(body.total).toMatchObject({ assigned: 5, won: 2, medianAcceptMin: 6, medianFirstResponseMin: 20 });
    // Leads now his, created in Nov: L1, L2, L4, L6 (L3 went back to Unassigned).
    expect(Object.fromEntries(body.bySource.map((s) => [s.source, s.leads]))).toEqual({ SIGNUP: 1, DEMO: 1, MANUAL: 1, WHATSAPP: 1 });
    expect(Object.fromEntries(body.byMode.map((m) => [m.mode, m.booked]))).toEqual({ VIDEO: 1, VISIT: 1, PHONE: 1 });
    expect(JSON.stringify(body)).not.toContain(repB);
  });

  it("another person's userId is 404; their own is fine", async () => {
    expect((await api(repA, 'GET', `${NOV}&userId=${repB}`)).status).toBe(404);
    expect((await api(repA, 'GET', `${NOV}&userId=${manager}`)).status).toBe(404);
    expect((await api<SalesNumbers>(repA, 'GET', `${NOV}&userId=${repA}`)).body.people.map((p) => p.userId)).toEqual([repA]);
    expect((await api(repA, 'GET', `${NOV}&userId=not-a-uuid`)).status).toBe(400);
  });
});

describe('dates', () => {
  it('defaults to the 1st of this month (IST) up to today', async () => {
    const { status, body } = await api<SalesNumbers>(repZ, 'GET', '/numbers');
    expect(status).toBe(200);
    const today = istDay(new Date());
    expect(body.to).toBe(today);
    expect(body.from).toBe(`${today.slice(0, 7)}-01`);
    // Only "to": from the 1st of that month.
    expect(parsePeriod({ to: '2026-02-14' })).toMatchObject({ from: '2026-02-01', to: '2026-02-14' });
  });

  it('days are India time, both included', () => {
    const p = parsePeriod({ from: '2026-11-01', to: '2026-11-30' });
    expect(p.start.toISOString()).toBe('2026-10-31T18:30:00.000Z');
    expect(p.end.toISOString()).toBe('2026-11-30T18:30:00.000Z');
    // 18:45 UTC on 1 Dec is already 2 Dec in India.
    expect(istDay(new Date('2026-12-01T18:45:00Z'))).toBe('2026-12-02');
  });

  it('bad dates are 400', async () => {
    for (const q of [
      'from=2026-13-01&to=2026-12-31', 'from=2026-02-30&to=2026-03-01', 'from=yesterday', 'to=31-12-2026',
      'from=2026-12-10&to=2026-12-01', 'from=2025-01-01&to=2026-01-02',
    ]) {
      const r = await api<{ error: string }>(repA, 'GET', `/numbers?${q}`);
      expect(r.status, q).toBe(400);
    }
    // 366 days is the most.
    expect((await api(repA, 'GET', '/numbers?from=2025-01-01&to=2026-01-01')).status).toBe(200);
  });
});

describe('preferences: the morning email switch', () => {
  it('staff: on by default, can turn it off and on', async () => {
    expect((await api<SalesPreferences>(repB, 'GET', '/me/preferences')).body).toEqual({ morningEmail: true, teamMorningEmail: true });
    const off = await api<SalesPreferences>(repB, 'PATCH', '/me/preferences', { morningEmail: false });
    expect(off.status).toBe(200);
    expect(off.body).toEqual({ morningEmail: false, teamMorningEmail: true });
    expect((await sql()<{ morning_email: boolean }[]>`select morning_email from sales_staff where user_id = ${repB}::uuid`)[0]!.morning_email).toBe(false);
    expect((await api<SalesPreferences>(repB, 'GET', '/me/preferences')).body).toEqual({ morningEmail: false, teamMorningEmail: true });
    expect((await api<SalesPreferences>(repB, 'PATCH', '/me/preferences', { morningEmail: true })).body).toEqual({ morningEmail: true, teamMorningEmail: true });
    // Only a boolean, nothing else.
    expect((await api(repB, 'PATCH', '/me/preferences', { morningEmail: 'yes' })).status).toBe(400);
    expect((await api(repB, 'PATCH', '/me/preferences', { morningEmail: true, other: 1 })).status).toBe(400);
  });

  it('superadmins: always off, and cannot change it', async () => {
    expect((await api<SalesPreferences>(owner, 'GET', '/me/preferences')).body).toEqual({ morningEmail: false, teamMorningEmail: true });
    const r = await api<{ error: string }>(owner, 'PATCH', '/me/preferences', { morningEmail: true });
    expect(r.status).toBe(400);
    expect(r.body.error).toBe('Only sales staff have a morning email');
  });

  it("says when the owner turned it off for the whole team (the person's own switch is kept)", async () => {
    const team = (morningEmail: boolean) => sql()`
      insert into platform_settings (key, value) values ('sales_team', ${sql().json({ roundRobin: false, acceptMinutes: 10, morningEmail } as never)})
      on conflict (key) do update set value = excluded.value`;
    await team(false);
    try {
      expect((await api<SalesPreferences>(repA, 'GET', '/me/preferences')).body).toEqual({ morningEmail: true, teamMorningEmail: false });
      expect((await api<SalesPreferences>(owner, 'GET', '/me/preferences')).body).toEqual({ morningEmail: false, teamMorningEmail: false });
    } finally {
      await team(true);
    }
    expect((await api<SalesPreferences>(repA, 'GET', '/me/preferences')).body.teamMorningEmail).toBe(true);
  });
});
