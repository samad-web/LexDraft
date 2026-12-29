/**
 * /api/sales availability and calendar against real Postgres
 * (build-docs/features/sales-team.md Phase 2, migration 0172). As in
 * sales-team-api.integration.test.ts a stub sets the caller. Covers who may
 * change hours and time off, the checks, the 'time_off' alert, 409 rep_away
 * and "Book anyway", round-robin skipping people who are off and preferring a
 * city / language match, demo slot capacity, and calendar scoping.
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
vi.mock('../../lib/google-calendar', () => ({
  GoogleCalendarError: class extends Error { reconnect = false; },
  calendarConfigured: () => false,
  calendarAuthUrl: () => '',
  exchangeCalendarCode: vi.fn(),
  calendarAccessToken: vi.fn(),
  calendarBusy: vi.fn(async () => []),
  calendarInsertEvent: vi.fn(),
}));

import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import crypto from 'node:crypto';
import express from 'express';
import jwt from 'jsonwebtoken';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SalesAvailability, SalesCalendar, SalesMeeting, SalesTeamLeadDetail, SalesTimeOff } from '@lexdraft/types';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser } from '../../__tests__/integration-fixtures';
import { env } from '../../env';
import { errorHandler } from '../../middleware/error';
import { demoBookingService } from '../../services/demo-booking.service';
import { salesRouter } from '../sales.routes';
import { listAlerts } from '../../services/sales-team/alerts';
import { expireAccepts, roundRobinAssign } from '../../services/sales-team/assignment';
import { removeStaff } from '../../services/sales-team/staff.service';
import { slotCapacity, slotPlanner } from '../../services/sales-team/demo';
import { addDays, istDate } from '../../services/sales-team/hours';

const sql = () => getIntegrationSql();
type Role = 'rep' | 'manager' | 'owner';
const roles = new Map<string, Role>();

let server: Server;
let base = '';
let owner: string, manager: string, repA: string, repB: string, outsider: string;

async function staff(name: string, role: 'rep' | 'manager', data: { city?: string; languages?: string[] } = {}): Promise<string> {
  const email = `${name.toLowerCase().replace(/\W+/g, '.')}.${crypto.randomBytes(2).toString('hex')}@sales.test`;
  const [u] = await sql()<{ id: string }[]>`
    insert into users (firm_id, name, email, role, is_superadmin, sales_role, password_hash)
    values (null, ${name}, ${email}, 'Sales', false, ${role}, 'x') returning id`;
  await sql()`
    insert into sales_staff (user_id, available, password_set_at, city, languages)
    values (${u!.id}::uuid, true, now(), ${data.city ?? null}, ${data.languages ?? []}::text[])`;
  roles.set(u!.id, role);
  // Distinct created_at, so ties break the same way every run.
  await new Promise((r) => setTimeout(r, 5));
  return u!.id;
}
const onlyAvailable = (ids: string[]) => sql()`update sales_staff set available = (user_id = any(${ids}::uuid[]))`;

let n = 0;
const phone = () => `+9196${String(40_000_000 + ++n).slice(-8)}`;
async function lead(data: Record<string, unknown> = {}): Promise<{ id: string }> {
  const row = { name: `Adv. Lead ${++n}`, phone: phone(), source: 'MANUAL', stage: 'NEW', temperature: 'COLD', message_opt_in: true, ...data };
  const [r] = await sql()<{ id: string }[]>`insert into crm_leads ${sql()(row as never, Object.keys(row) as never)} returning id`;
  return r!;
}
const leadOf = (userId: string, data: Record<string, unknown> = {}) =>
  lead({ assigned_to_id: userId, assigned_at: new Date(), accepted_at: new Date(), ...data });
async function meeting(leadId: string, userId: string | null, startsAt: Date, data: Record<string, unknown> = {}): Promise<string> {
  const row = { lead_id: leadId, assigned_to_id: userId, mode: 'VIDEO', starts_at: startsAt, duration_min: 45, ...data };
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

/** IST time on a YYYY-MM-DD day. */
const at = (ymd: string, hhmm: string) => new Date(`${ymd}T${hhmm}:00+05:30`);
const weekday = (ymd: string) => new Date(`${ymd}T00:00:00Z`).getUTCDay();
const today = istDate(new Date());
/** A Monday at least a week ahead (IST), so every date used is in the future. */
const MON = (() => { let d = addDays(today, 7); while (weekday(d) !== 1) d = addDays(d, 1); return d; })();
const TUE = addDays(MON, 1);
const WED = addDays(MON, 2);

beforeAll(async () => {
  const f = await seedFirm('DifAi', 'Firm');
  owner = (await seedUser(f.id, { isSuperadmin: true, name: 'Owner' })).id;
  roles.set(owner, 'owner');
  outsider = (await seedUser(f.id, { name: 'Customer User' })).id;
  manager = await staff('Meena Manager', 'manager');
  repA = await staff('Arun Rep', 'rep');
  repB = await staff('Bala Rep', 'rep');

  const app = express();
  app.use(express.json());
  // Stands in for requireAuth + requireSalesAccess.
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
afterAll(() => new Promise<void>((r) => (server ? server.close(() => r()) : r())));

describe('who may change hours and time off', () => {
  it("a rep changes their own; another person's answers 404; managers and the owner change anyone's", async () => {
    const hours = { days: [1, 2, 3], from: '09:00', to: '17:00' };
    expect((await api(repA, 'PATCH', `/availability/${repB}/hours`, { workHours: hours })).status).toBe(404);
    expect((await api(repA, 'POST', `/availability/${repB}/time-off`, { startsOn: MON, endsOn: MON })).status).toBe(404);

    const mine = await api<SalesAvailability>(repA, 'PATCH', `/availability/${repA}/hours`, { workHours: { days: [3, 1, 2], from: '09:00', to: '17:00' } });
    expect(mine.status).toBe(200);
    expect(mine.body).toMatchObject({ userId: repA, usesCompanyHours: false, workHours: hours });
    const back = await api<SalesAvailability>(manager, 'PATCH', `/availability/${repA}/hours`, { workHours: null });
    expect(back.body).toMatchObject({ usesCompanyHours: true, workHours: { days: [1, 2, 3, 4, 5, 6], from: '10:00', to: '19:00' } });
    expect((await api(owner, 'PATCH', `/availability/${repB}/hours`, { workHours: null })).status).toBe(200);

    // The target must be on the team: not the owner (no staff row), not a customer.
    expect((await api(manager, 'PATCH', `/availability/${owner}/hours`, { workHours: null })).status).toBe(404);
    expect((await api(manager, 'POST', `/availability/${outsider}/time-off`, { startsOn: MON, endsOn: MON })).status).toBe(404);

    // Cancelling: someone else's time off is 404 for a rep; a manager may.
    const off = await api<SalesTimeOff>(repB, 'POST', `/availability/${repB}/time-off`, { startsOn: WED, endsOn: WED, note: 'Family function' });
    expect(off.status).toBe(201);
    expect(off.body).toMatchObject({ userId: repB, userName: 'Bala Rep', startsOn: WED, endsOn: WED, note: 'Family function' });
    expect((await api(repA, 'POST', `/time-off/${off.body.id}/cancel`)).status).toBe(404);
    expect((await api(manager, 'POST', `/time-off/${off.body.id}/cancel`)).status).toBe(204);
    expect((await api(manager, 'POST', `/time-off/${off.body.id}/cancel`)).status).toBe(404);
  });

  it('GET /availability: a rep sees only themselves, managers see the whole team (no superadmins)', async () => {
    const own = await api<SalesAvailability[]>(repA, 'GET', '/availability');
    expect(own.body.map((p) => p.userId)).toEqual([repA]);
    const all = await api<SalesAvailability[]>(manager, 'GET', '/availability');
    const ids = all.body.map((p) => p.userId);
    expect(ids).toEqual(expect.arrayContaining([manager, repA, repB]));
    expect(ids).not.toContain(owner);
    expect((await api<SalesAvailability[]>(owner, 'GET', '/availability')).body.length).toBe(all.body.length);
  });

  it('off today: offToday true and workingNow false', async () => {
    const rep = await staff('Tara Today', 'rep');
    const r = await api<SalesTimeOff>(rep, 'POST', `/availability/${rep}/time-off`, { startsOn: today, endsOn: today });
    expect(r.status).toBe(201);
    const [me] = (await api<SalesAvailability[]>(rep, 'GET', '/availability')).body;
    expect(me).toMatchObject({ offToday: true, workingNow: false });
    expect(me!.timeOff.map((t) => t.id)).toEqual([r.body.id]);
  });
});

describe('checks', () => {
  it('working hours: days 0-6, each once, at least one; HH:MM; from before to', async () => {
    const bad = [
      { days: [], from: '10:00', to: '19:00' },
      { days: [1, 1], from: '10:00', to: '19:00' },
      { days: [7], from: '10:00', to: '19:00' },
      { days: [1], from: '9:00', to: '19:00' },
      { days: [1], from: '25:00', to: '26:00' },
      { days: [1], from: '19:00', to: '10:00' },
    ];
    for (const workHours of bad) {
      const r = await api<{ error: string }>(repA, 'PATCH', `/availability/${repA}/hours`, { workHours });
      expect(r.status, JSON.stringify(workHours)).toBe(400);
    }
    const plain = await api<{ error: string; code: string }>(repA, 'PATCH', `/availability/${repA}/hours`, { workHours: { days: [1], from: '19:00', to: '10:00' } });
    expect(plain.body).toMatchObject({ code: 'bad_hours', error: 'The start time must be before the end time.' });
  });

  it('time off: real dates, end on or after start, at most 90 days, not already over', async () => {
    const post = (startsOn: string, endsOn: string) => api<{ error: string; code: string }>(repA, 'POST', `/availability/${repA}/time-off`, { startsOn, endsOn });
    expect((await post('2027-1-2', MON)).status).toBe(400);
    expect((await post(`${MON.slice(0, 8)}32`, MON)).status).toBe(400);
    expect((await post(TUE, MON)).body).toMatchObject({ code: 'bad_time_off', error: 'The last day must be on or after the first day.' });
    expect((await post(MON, addDays(MON, 91))).body.error).toMatch(/90 days/);
    expect((await post(addDays(today, -5), addDays(today, -1))).body.error).toMatch(/already over/);
    const ok = await api<SalesTimeOff>(repA, 'POST', `/availability/${repA}/time-off`, { startsOn: addDays(MON, 60), endsOn: addDays(MON, 150) });
    expect(ok.status).toBe(201);
    expect((await api(repA, 'POST', `/time-off/${ok.body.id}/cancel`)).status).toBe(204);
  });
});

describe('time off twice for the same day (409 time_off_overlap)', () => {
  it('refuses a range that overlaps time off already there; a cancelled one or another person does not count', async () => {
    const rep = await staff('Priya Twice', 'rep');
    const other = await staff('Ravi Other', 'rep');
    const post = (as: string, who: string, startsOn: string, endsOn: string) =>
      api<SalesTimeOff & { error: string; code: string }>(as, 'POST', `/availability/${who}/time-off`, { startsOn, endsOn });
    const first = await post(rep, rep, TUE, TUE);
    expect(first.status).toBe(201);
    const again = await post(rep, rep, TUE, TUE);
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('time_off_overlap');
    expect(again.body.error).toMatch(/^Priya Twice already has time off on \d+ \w{3}$/);
    // A longer range that covers it names only the day that clashes; a manager is refused the same way.
    const wider = await post(manager, rep, MON, WED);
    expect(wider.status).toBe(409);
    expect(wider.body.error).toBe(again.body.error);
    // Next to it is fine; another person on the same day is fine.
    expect((await post(rep, rep, WED, WED)).status).toBe(201);
    expect((await post(other, other, TUE, TUE)).status).toBe(201);
    // Once cancelled, the day can be added again.
    expect((await api(rep, 'POST', `/time-off/${first.body.id}/cancel`)).status).toBe(204);
    expect((await post(rep, rep, TUE, TUE)).status).toBe(201);
    const rows = await sql()<{ n: number }[]>`
      select count(*)::int as n from sales_time_off where user_id = ${rep}::uuid and cancelled_at is null`;
    expect(rows[0]!.n).toBe(2);
  });
});

describe('time off with meetings booked', () => {
  it('is saved (201) and the managers get a time_off alert to move them', async () => {
    const rep = await staff('Priya Busy', 'rep');
    const l1 = await leadOf(rep);
    const l2 = await leadOf(rep);
    await meeting(l1.id, rep, at(MON, '11:00'));
    await meeting(l2.id, rep, at(TUE, '15:00'));
    await meeting(l2.id, rep, at(WED, '15:00')); // outside the range
    await meeting(l1.id, rep, at(MON, '12:00'), { status: 'CANCELLED' });
    const r = await api<SalesTimeOff>(rep, 'POST', `/availability/${rep}/time-off`, { startsOn: MON, endsOn: TUE });
    expect(r.status).toBe(201);
    const alerts = await sql()<{ kind: string; title: string; lead_id: string | null }[]>`
      select kind, title, lead_id from crm_notifications where user_id = ${manager}::uuid and kind = 'time_off' and title like 'Priya Busy%'`;
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.title).toMatch(/^Priya Busy is off \d+(–\d+)? \w{3}( – \d+ \w{3})? with 2 meetings booked$/);
    expect(alerts[0]!.lead_id).toBeNull();
    // The manager's bell lists it as a time_off alert (not 'info').
    expect((await listAlerts(manager)).find((a) => a.title.startsWith('Priya Busy'))?.kind).toBe('time_off');

    // No meetings in the range: no alert.
    await api(rep, 'POST', `/availability/${rep}/time-off`, { startsOn: addDays(MON, 14), endsOn: addDays(MON, 14) });
    const again = await sql()`select 1 from crm_notifications where kind = 'time_off' and title like 'Priya Busy%'`;
    expect(again.length).toBe(1);
  });
});

describe('booking someone who is away (409 rep_away)', () => {
  it('refuses a day off or a time outside their hours, and books with allowAway', async () => {
    const rep = await staff('Kavya Away', 'rep');
    const l = await leadOf(rep);
    await api(rep, 'POST', `/availability/${rep}/time-off`, { startsOn: TUE, endsOn: TUE });

    const off = await api<{ code: string; error: string }>(rep, 'POST', '/meetings', { leadId: l.id, mode: 'PHONE', startsAt: at(TUE, '11:00').toISOString() });
    expect(off.status).toBe(409);
    expect(off.body).toEqual({ code: 'rep_away', error: 'Kavya Away is off that day' });
    const late = await api<{ code: string; error: string }>(rep, 'POST', '/meetings', { leadId: l.id, mode: 'PHONE', startsAt: at(MON, '20:00').toISOString() });
    expect(late.body).toEqual({ code: 'rep_away', error: "That is outside Kavya Away's working hours (10:00–19:00)" });
    // Ends after 19:00: outside too.
    expect((await api(rep, 'POST', '/meetings', { leadId: l.id, mode: 'PHONE', startsAt: at(MON, '18:30').toISOString(), durationMin: 60 })).status).toBe(409);

    const anyway = await api<SalesMeeting>(rep, 'POST', '/meetings', { leadId: l.id, mode: 'PHONE', startsAt: at(TUE, '11:00').toISOString(), allowAway: true });
    expect(anyway.status).toBe(201);
    expect(anyway.body).toMatchObject({ assignedToId: rep, status: 'SCHEDULED' });

    // A manager booking for them gets the same answer.
    expect((await api(manager, 'POST', '/meetings', { leadId: l.id, mode: 'PHONE', startsAt: at(TUE, '12:00').toISOString(), assignedToId: rep })).status).toBe(409);

    // Moving a meeting into the day off: 409, then allowed with allowAway. Changing only the note never asks.
    const ok = await api<SalesMeeting>(rep, 'POST', '/meetings', { leadId: l.id, mode: 'PHONE', startsAt: at(MON, '11:00').toISOString() });
    expect(ok.status).toBe(201);
    const move = await api<{ code: string }>(rep, 'PATCH', `/meetings/${ok.body.id}`, { startsAt: at(TUE, '15:00').toISOString() });
    expect(move.status).toBe(409);
    expect(move.body.code).toBe('rep_away');
    expect((await api(rep, 'PATCH', `/meetings/${ok.body.id}`, { startsAt: at(TUE, '15:00').toISOString(), allowAway: true })).status).toBe(200);
    expect((await api(rep, 'PATCH', `/meetings/${ok.body.id}`, { note: 'Bring the brochure' })).status).toBe(200);
    // Giving it to someone working then is fine; cancelling is always fine.
    expect((await api(manager, 'PATCH', `/meetings/${anyway.body.id}`, { assignedToId: repB })).status).toBe(200);
    expect((await api(rep, 'PATCH', `/meetings/${ok.body.id}`, { status: 'CANCELLED' })).status).toBe(200);
  });

  it('superadmins are never away', async () => {
    const l = await lead();
    const r = await api<SalesMeeting>(manager, 'POST', '/meetings', { leadId: l.id, mode: 'PHONE', startsAt: at(addDays(MON, 6), '21:00').toISOString(), assignedToId: owner });
    expect(r.status).toBe(201);
    expect(r.body.assignedToId).toBe(owner);
  });
});

describe('round-robin and demo slots skip people who are off', () => {
  const setTeam = (s: Record<string, unknown>) => sql()`
    insert into platform_settings (key, value) values ('sales_team', ${sql().json({ roundRobin: true, acceptMinutes: 10, ...s } as never)})
    on conflict (key) do update set value = excluded.value`;
  const giveOff = (userId: string, day: string) => sql()`insert into sales_time_off (user_id, starts_on, ends_on) values (${userId}::uuid, ${day}::date, ${day}::date)`;
  const lastLead = (userId: string, when: Date) => sql()`
    insert into crm_lead_assignments (lead_id, to_user_id, reason, created_at)
    select id, ${userId}::uuid, 'manual', ${when} from crm_leads limit 1`;

  it('round-robin: never to someone off that day; the same city first, then the language', async () => {
    const offRep = await staff('Ravi Off', 'rep', { city: 'Chennai', languages: ['ta'] });
    const far = await staff('Ravi Far', 'rep', { city: 'Madurai' });
    const near = await staff('Ravi Near', 'rep', { city: ' chennai ' });
    const tamil = await staff('Ravi Tamil', 'rep', { city: 'Coimbatore', languages: ['ta', 'en'] });
    await onlyAvailable([offRep, far, near, tamil]);
    await giveOff(offRep, MON);
    // Fairness alone would pick offRep (never had a lead), then far.
    await lastLead(near, new Date(Date.now() - 60_000));
    await lastLead(tamil, new Date(Date.now() - 60_000));
    const now = at(MON, '11:00');

    await setTeam({ matchCityLanguage: true });
    const l1 = await lead({ city: 'Chennai', language: 'ta' });
    expect(await roundRobinAssign(l1.id, now)).toBe(near);
    const l2 = await lead({ city: 'Trichy', language: 'ta' });
    expect(await roundRobinAssign(l2.id, now)).toBe(tamil);
    // Nobody matches: still given, by fairness (far had no lead yet).
    const l3 = await lead({ city: 'Delhi', language: 'hi' });
    expect(await roundRobinAssign(l3.id, now)).toBe(far);
    // Matching off: fairness only, and still never the one who is off.
    await setTeam({ matchCityLanguage: false });
    const l4 = await lead({ city: 'Chennai', language: 'ta' });
    expect(await roundRobinAssign(l4.id, now)).not.toBe(offRep);

    // Outside hours (Monday 21:00): goes to whoever works first next; offRep is off Monday only, so may get it Tuesday.
    const l5 = await lead();
    expect(await roundRobinAssign(l5.id, at(MON, '21:00'))).toBeTruthy();
    // Everyone is off today, inside company hours: still given, to whoever works first next (never stranded).
    await Promise.all([far, near, tamil].map((id) => giveOff(id, WED)));
    await giveOff(offRep, WED);
    const l6 = await lead();
    expect([offRep, far, near, tamil]).toContain(await roundRobinAssign(l6.id, at(WED, '11:00')));
    // Only when there is no available rep at all does it stay unassigned.
    await onlyAvailable([]);
    expect(await roundRobinAssign((await lead()).id, at(WED, '11:00'))).toBeNull();
    await setTeam({ roundRobin: false });
  });

  it("a Saturday with a Mon-Fri rep: the lead is given at once, and the accept clock runs on the rep's own hours", async () => {
    const asha = await staff('Asha Afternoon', 'rep');
    await sql()`update sales_staff set work_hours = ${sql().json({ days: [1, 2, 3, 4, 5], from: '14:00', to: '19:00' } as never)} where user_id = ${asha}::uuid`;
    await onlyAvailable([asha]);
    await setTeam({ matchCityLanguage: true });
    const sat = addDays(MON, 5);
    const l1 = await lead();
    expect(await roundRobinAssign(l1.id, at(sat, '12:00'))).toBe(asha);
    const due = async (id: string) => (await sql()<{ accept_due_at: Date }[]>`select accept_due_at from crm_leads where id = ${id}::uuid`)[0]!.accept_due_at;
    expect(await due(l1.id)).toEqual(at(addDays(MON, 7), '14:10')); // next Monday, 10 of her minutes
    // Monday 10:00: she starts at 14:00, so she is not timed out at 10:10.
    const l2 = await lead();
    expect(await roundRobinAssign(l2.id, at(MON, '10:00'))).toBe(asha);
    expect(await due(l2.id)).toEqual(at(MON, '14:10'));
    // On company hours and no time off: the company clock, as before.
    const ravi = await staff('Ravi Regular', 'rep');
    await onlyAvailable([ravi]);
    const l3 = await lead();
    expect(await roundRobinAssign(l3.id, at(MON, '10:00'))).toBe(ravi);
    expect(await due(l3.id)).toEqual(at(MON, '10:10'));
    await setTeam({ roundRobin: false });
  });

  it('nobody works in the next 14 days (everyone on long leave): the lead stays in Unassigned', async () => {
    const away1 = await staff('Long Leave One', 'rep');
    const away2 = await staff('Long Leave Two', 'rep');
    await onlyAvailable([away1, away2]);
    await sql()`insert into sales_time_off (user_id, starts_on, ends_on) values
      (${away1}::uuid, ${MON}::date, ${addDays(MON, 60)}::date), (${away2}::uuid, ${MON}::date, ${addDays(MON, 30)}::date)`;
    await setTeam({ matchCityLanguage: true });
    const l = await lead();
    expect(await roundRobinAssign(l.id, at(MON, '11:00'))).toBeNull();
    expect((await sql()<{ assigned_to_id: string | null }[]>`select assigned_to_id from crm_leads where id = ${l.id}::uuid`)[0]!.assigned_to_id).toBeNull();
    // Back within 14 days: that person gets it.
    await sql()`update sales_time_off set ends_on = ${addDays(MON, 3)}::date where user_id = ${away2}::uuid`;
    expect(await roundRobinAssign(l.id, at(MON, '11:00'))).toBe(away2);
    await setTeam({ roundRobin: false });
  });

  it('demo capacity counts only staff working at that time', async () => {
    const d1 = await staff('Divya Demo', 'rep');
    const d2 = await staff('Dinesh Demo', 'rep');
    await onlyAvailable([d1, d2]);
    const slot = (ymd: string, hhmm: string) => ({ start: at(ymd, hhmm), end: new Date(at(ymd, hhmm).getTime() + 45 * 60_000) });
    expect(await slotCapacity(undefined, slot(MON, '11:00'))).toEqual({ staff: 2, capacity: 2, owner: false });
    await giveOff(d1, MON);
    expect(await slotCapacity(undefined, slot(MON, '11:00'))).toEqual({ staff: 2, capacity: 1, owner: false });
    expect(await slotCapacity(undefined, slot(TUE, '11:00'))).toEqual({ staff: 2, capacity: 2, owner: false });
    // d2 works mornings only.
    await sql()`update sales_staff set work_hours = ${sql().json({ days: [1, 2, 3, 4, 5], from: '10:00', to: '13:00' } as never)} where user_id = ${d2}::uuid`;
    expect((await slotCapacity(undefined, slot(TUE, '15:00'))).capacity).toBe(1);
    // Nobody works Monday 15:00 (d1 off, d2 mornings): the owner takes it, one booking, never 0.
    expect(await slotCapacity(undefined, slot(MON, '15:00'))).toEqual({ staff: 2, capacity: 1, owner: true });
    const plan = await slotPlanner(at(MON, '00:00'), at(TUE, '23:00'));
    expect(plan.staff).toBe(2);
    expect(plan.capacityAt(slot(MON, '11:00').start, slot(MON, '11:00').end)).toBe(1);
    expect(plan.capacityAt(slot(TUE, '11:00').start, slot(TUE, '11:00').end)).toBe(2);
    expect(plan.capacityAt(slot(MON, '15:00').start, slot(MON, '15:00').end)).toBe(1);
    expect(plan.ownerAt(slot(MON, '15:00').start, slot(MON, '15:00').end)).toBe(true);
    expect(plan.ownerAt(slot(MON, '11:00').start, slot(MON, '11:00').end)).toBe(false);
    // No staff at all: one booking per time (the owner), as before.
    await onlyAvailable([]);
    expect(await slotCapacity(undefined, slot(MON, '15:00'))).toEqual({ staff: 0, capacity: 1, owner: true });
    await sql()`update sales_staff set available = true`;
  });
});

describe('demo booking on a day everyone is off', () => {
  it('difai.in still lists the times; a booking gets nobody and the managers are told; one booking per time', async () => {
    const e1 = await staff('Esha Off', 'rep');
    const e2 = await staff('Ezhil Off', 'rep');
    await onlyAvailable([e1, e2]);
    const thu = addDays(MON, 3);
    await sql()`insert into sales_time_off (user_id, starts_on, ends_on) values (${e1}::uuid, ${thu}::date, ${thu}::date), (${e2}::uuid, ${thu}::date, ${thu}::date)`;
    const listed = (await demoBookingService.slots()).days.find((d) => d.date === thu)?.slots ?? [];
    expect(listed.length).toBeGreaterThan(4);
    const start = listed[1]!;
    const book = () => demoBookingService.book({
      start, verifyToken: jwt.sign({ purpose: 'demo-phone', phone: phone(), wa: true }, env.JWT_SECRET, { expiresIn: '30m' }),
      name: 'Adv. Off Day', email: `off${++n}@example.in`, city: 'Chennai', purpose: 'I want to see how drafting works for my district court cases.',
    }, { ipAddress: '127.0.0.1', userAgent: 'test' });
    await book();
    await expect(book()).rejects.toMatchObject({ status: 409, code: 'slot_gone' });
    await vi.waitFor(async () => {
      const [m] = await sql()<{ assigned_to_id: string | null; lead_id: string }[]>`select assigned_to_id, lead_id from crm_meetings where starts_at = ${new Date(start)}`;
      expect(m).toBeTruthy();
      expect(m!.assigned_to_id).toBeNull();
      const told = await sql()<{ title: string }[]>`select title from crm_notifications where user_id = ${manager}::uuid and lead_id = ${m!.lead_id}::uuid`;
      expect(told.map((t) => t.title)).toContain('Demo booked, nobody free: Adv. Off Day');
    }, { timeout: 10_000, interval: 100 });
    await sql()`update sales_staff set available = true`;
  });
});

describe('no stale Accept pop-up after a deal moves away', () => {
  const open = async (userId: string, leadId: string) => (await sql()<{ n: number }[]>`
    select count(*)::int as n from crm_notifications
    where user_id = ${userId}::uuid and lead_id = ${leadId}::uuid and kind = 'assigned' and ack_required and acked_at is null`)[0]!.n;

  it('moved by a manager, timed out, or the person removed: their assigned alert is answered', async () => {
    const p = await staff('Priya Stale', 'rep');
    const r = await staff('Ravi Fresh', 'rep');
    const l = await lead();
    expect((await api(manager, 'POST', `/leads/${l.id}/assign`, { userId: p })).status).toBe(200);
    expect(await open(p, l.id)).toBe(1);
    expect((await api(manager, 'POST', `/leads/${l.id}/assign`, { userId: r })).status).toBe(200);
    expect(await open(p, l.id)).toBe(0);
    expect(await open(r, l.id)).toBe(1);
    // The old pop-up is gone from Priya's unread alerts, which is what the pop-up reads.
    expect((await listAlerts(p, { unread: true })).filter((a) => a.leadId === l.id && a.kind === 'assigned' && !a.ackedAt)).toEqual([]);

    // Accept timeout: back to Unassigned, Ravi's pop-up is answered too.
    await sql()`update crm_leads set accept_due_at = now() - interval '1 minute' where id = ${l.id}::uuid`;
    expect(await expireAccepts()).toBeGreaterThanOrEqual(1);
    expect(await open(r, l.id)).toBe(0);

    // Removed from the team while a deal waited for them.
    const l2 = await lead();
    await api(manager, 'POST', `/leads/${l2.id}/assign`, { userId: p });
    expect(await open(p, l2.id)).toBe(1);
    await removeStaff(p, { id: owner, email: 'owner@sales.test' });
    expect(await open(p, l2.id)).toBe(0);
  });
});

describe('calendar', () => {
  it('a rep gets their own meetings and time off; managers get everyone, or one person', async () => {
    const ca = await staff('Cal Anand', 'rep');
    const cb = await staff('Cal Bindu', 'rep');
    const la = await leadOf(ca);
    const lb = await leadOf(cb);
    const ma = await meeting(la.id, ca, at(MON, '11:00'));
    const mb = await meeting(lb.id, cb, at(MON, '12:00'));
    await meeting(lb.id, cb, at(addDays(MON, 10), '12:00')); // outside the week
    await sql()`insert into sales_time_off (user_id, starts_on, ends_on) values (${ca}::uuid, ${TUE}::date, ${TUE}::date), (${cb}::uuid, ${WED}::date, ${WED}::date)`;
    const range = `from=${MON}&to=${addDays(MON, 6)}`;

    const rep = await api<SalesCalendar>(ca, 'GET', `/calendar?${range}&assigned=${cb}`);
    expect(rep.status).toBe(200);
    expect(rep.body.from).toBe(MON);
    expect(rep.body.meetings.map((m) => m.id)).toEqual([ma]);
    expect(rep.body.timeOff.map((t) => t.userId)).toEqual([ca]);
    expect(rep.body.people).toEqual([{ id: ca, name: 'Cal Anand', role: 'rep' }]);

    const mgr = await api<SalesCalendar>(manager, 'GET', `/calendar?${range}`);
    expect(mgr.body.meetings.map((m) => m.id)).toEqual(expect.arrayContaining([ma, mb]));
    expect(mgr.body.timeOff.map((t) => t.userId)).toEqual(expect.arrayContaining([ca, cb]));
    const people = mgr.body.people.map((p) => p.id);
    expect(people).toEqual(expect.arrayContaining([manager, repA, ca, cb, owner]));
    expect(people[people.length - 1]).toBe(owner); // superadmins last
    expect(mgr.body.people.find((p) => p.id === owner)?.role).toBe('owner');

    const one = await api<SalesCalendar>(manager, 'GET', `/calendar?${range}&assigned=${cb}`);
    expect(one.body.meetings.map((m) => m.id)).toEqual([mb]);
    expect(one.body.timeOff.map((t) => t.userId)).toEqual([cb]);
    // The same people (and so the same colours) whatever the filter.
    expect(one.body.people).toEqual(mgr.body.people);

    expect((await api(manager, 'GET', `/calendar?from=${MON}&to=${addDays(MON, 42)}`)).status).toBe(400);
    expect((await api(manager, 'GET', `/calendar?from=${MON}&to=${addDays(MON, 41)}`)).status).toBe(200);
    expect((await api(manager, 'GET', `/calendar?from=${TUE}&to=${MON}`)).status).toBe(400);
    expect((await api(manager, 'GET', '/calendar?from=2027-13-01&to=2027-13-02')).status).toBe(400);
  });
});

describe("the lead's language", () => {
  it('is set when the lead is added and changed with PATCH; two lowercase letters or null', async () => {
    const created = await api<SalesTeamLeadDetail>(repA, 'POST', '/leads', { name: 'Adv. Selvi', phone: '+919845012345', source: 'MANUAL', language: 'ta' });
    expect(created.status).toBe(201);
    expect(created.body.language).toBe('ta');
    const id = created.body.id;
    expect((await api(repA, 'PATCH', `/leads/${id}`, { language: 'Tamil' })).status).toBe(400);
    expect((await api(repA, 'PATCH', `/leads/${id}`, { language: 'TA' })).status).toBe(400);
    const hi = await api<SalesTeamLeadDetail>(repA, 'PATCH', `/leads/${id}`, { language: 'hi' });
    expect(hi.body.language).toBe('hi');
    expect(hi.body.activities.map((a) => a.title)).toContain('Language set to Hindi');
    expect((await api<SalesTeamLeadDetail>(repA, 'PATCH', `/leads/${id}`, { language: null })).body.language).toBeNull();
    expect((await api(repA, 'POST', '/leads', { name: 'Adv. X', phone: '+919845012399', source: 'MANUAL', language: 'tam' })).status).toBe(400);
    // Another rep's lead: 404 as always.
    expect((await api(repB, 'PATCH', `/leads/${id}`, { language: 'en' })).status).toBe(404);
  });
});
