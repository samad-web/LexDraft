/**
 * Sales team background work and demo slots against real Postgres
 * (build-docs/features/sales-team.md): round-robin order, the "meeting in
 * 15 minutes" and overdue task alerts, and demo booking capacity with 0, 1
 * and 2 staff, including two bookings at once for the last place.
 */
import { vi } from 'vitest';

vi.hoisted(() => { Object.assign(process.env, { WEB_PUBLIC_BASE_URL: 'https://difai.example' }); });
vi.mock('../whatsapp.service', () => ({
  WindowClosedError: class extends Error {},
  whatsappService: {
    sendOtp: async () => null,
    sendTemplate: async () => undefined,
    sendSales: async () => ({ id: 'wasi-1', wamid: `wamid.${Math.random()}` }),
    listTemplates: async () => [],
    setConsent: async () => undefined,
  },
}));
vi.mock('../email.service', () => ({ emailService: { send: async () => true } }));
vi.mock('../../lib/google-calendar', () => ({
  GoogleCalendarError: class extends Error { reconnect = false; },
  calendarConfigured: () => false,
  calendarAuthUrl: () => '',
  exchangeCalendarCode: vi.fn(),
  calendarAccessToken: vi.fn(),
  calendarBusy: vi.fn(async () => []),
  calendarInsertEvent: vi.fn(),
}));

import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { beforeAll, describe, expect, it } from 'vitest';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser } from '../../__tests__/integration-fixtures';
import { env } from '../../env';
import { demoBookingService } from '../demo-booking.service';
import { syncAccountOwner } from '../sales/pipeline.service';
import { roundRobinAssign } from '../sales-team/assignment';
import { alertMeetingsSoon, alertOverdueTasks, runSalesTeamJobs } from '../sales-team/jobs';

const sql = () => getIntegrationSql();
const MIN = 60_000, HOUR = 60 * MIN;
let n = 0;
const phone = () => `+9197${String(30_000_000 + ++n).slice(-8)}`;

async function staff(name: string, role: 'rep' | 'manager', available = true): Promise<string> {
  const email = `${name.toLowerCase().replace(/\W+/g, '.')}.${crypto.randomBytes(2).toString('hex')}@sales.test`;
  const [u] = await sql()<{ id: string }[]>`
    insert into users (firm_id, name, email, role, is_superadmin, sales_role, password_hash)
    values (null, ${name}, ${email}, 'Sales', false, ${role}, 'x') returning id`;
  await sql()`insert into sales_staff (user_id, available, password_set_at) values (${u!.id}::uuid, ${available}, now())`;
  // Distinct created_at, so "oldest first" ties break the same way every run.
  await new Promise((r) => setTimeout(r, 5));
  return u!.id;
}
const onlyAvailable = async (ids: string[]) => {
  await sql()`update sales_staff set available = (user_id = any(${ids}::uuid[]))`;
};
async function lead(data: Record<string, unknown> = {}): Promise<{ id: string }> {
  const row = { name: `Adv. Lead ${++n}`, phone: phone(), source: 'WHATSAPP', stage: 'NEW', temperature: 'COLD', message_opt_in: true, ...data };
  const [r] = await sql()<{ id: string }[]>`insert into crm_leads ${sql()(row as never, Object.keys(row) as never)} returning id`;
  return r!;
}
const leadRow = async (id: string) => (await sql()<Record<string, unknown>[]>`select * from crm_leads where id = ${id}::uuid`)[0]!;
const setRoundRobin = (on: boolean) => sql()`
  insert into platform_settings (key, value) values ('sales_team', ${sql().json({ roundRobin: on, acceptMinutes: 10 } as never)})
  on conflict (key) do update set value = excluded.value`;

let owner: string;
let manager: string;

beforeAll(async () => {
  // Staff have no firm (the sales-alerts branch drops users.firm_id NOT NULL in 0170).
  const f = await seedFirm('DifAi', 'Firm');
  owner = (await seedUser(f.id, { isSuperadmin: true, name: 'Owner' })).id;
  manager = await staff('Meena Manager', 'manager');
});

describe('round-robin', () => {
  let r1: string, r2: string, off: string;
  beforeAll(async () => {
    r1 = await staff('Ravi One', 'rep');
    r2 = await staff('Ravi Two', 'rep');
    off = await staff('Ravi Away', 'rep');
    await onlyAvailable([manager, r1, r2]);
  });

  it('is off by default: the lead stays unassigned', async () => {
    await setRoundRobin(false);
    const l = await lead();
    expect(await roundRobinAssign(l.id)).toBeNull();
    expect((await leadRow(l.id)).assigned_to_id).toBeNull();
  });

  it('gives new leads in turn to available reps (oldest last lead first), with accept needed', async () => {
    await setRoundRobin(true);
    const got: string[] = [];
    for (let i = 0; i < 4; i++) got.push((await roundRobinAssign((await lead()).id))!);
    // Never the manager, never the rep who is away.
    expect(got).toEqual([r1, r2, r1, r2]);
    const l = await lead();
    await roundRobinAssign(l.id);
    const row = await leadRow(l.id);
    expect(row.assigned_to_id).toBe(r1);
    expect(row.accepted_at).toBeNull();
    expect(row.accept_due_at).not.toBeNull();
    const h = await sql()<{ reason: string; by_user_id: string | null }[]>`select reason, by_user_id from crm_lead_assignments where lead_id = ${l.id}::uuid`;
    expect(h).toEqual([{ reason: 'round_robin', by_user_id: null }]);
    const alerts = await sql()<{ kind: string; ack_required: boolean }[]>`select kind, ack_required from crm_notifications where lead_id = ${l.id}::uuid`;
    expect(alerts).toEqual([{ kind: 'assigned', ack_required: true }]);
    expect(got).not.toContain(off);
  });

  it('the job picks up new WhatsApp leads, not the old backlog; sign-ups go round at once', async () => {
    const fresh = await lead();
    const old = await lead({ created_at: new Date(Date.now() - 7 * HOUR) });
    const out = await runSalesTeamJobs();
    expect(out.roundRobin).toBeGreaterThanOrEqual(1);
    expect((await leadRow(fresh.id)).assigned_to_id).not.toBeNull();
    expect((await leadRow(old.id)).assigned_to_id).toBeNull();

    const f = await seedFirm('Rao Chambers', 'Solo');
    const u = await seedUser(f.id, { name: 'Adv. Rao' });
    const p = phone();
    await sql()`update users set phone = ${p} where id = ${u.id}::uuid`;
    await syncAccountOwner(u.id);
    const [signup] = await sql()<{ assigned_to_id: string | null; source: string }[]>`select assigned_to_id, source from crm_leads where phone = ${p}`;
    expect(signup).toMatchObject({ source: 'SIGNUP' });
    expect([r1, r2]).toContain(signup!.assigned_to_id);
    await setRoundRobin(false);
  });
});

describe('alerts from the job', () => {
  let rep: string;
  beforeAll(async () => { rep = await staff('Alert Rep', 'rep'); });

  it('meeting soon: 15 minutes before (60 for a visit), once', async () => {
    const l = await lead({ assigned_to_id: rep });
    const insert = async (mode: string, inMin: number) => (await sql()<{ id: string }[]>`
      insert into crm_meetings (lead_id, assigned_to_id, mode, starts_at) values (${l.id}::uuid, ${rep}::uuid, ${mode}, ${new Date(Date.now() + inMin * MIN)})
      returning id`)[0]!.id;
    const soon = await insert('VIDEO', 10);
    const visit = await insert('VISIT', 50);
    // 51, not 50: one meeting per rep per start time (crm_meetings_rep_slot_key), and two inserts can share a millisecond.
    const later = await insert('PHONE', 51);
    expect(await alertMeetingsSoon()).toBe(2);
    const rows = await sql()<{ meeting_id: string; kind: string }[]>`select meeting_id, kind from crm_notifications where user_id = ${rep}::uuid and kind = 'meeting_soon'`;
    expect(rows.map((r) => r.meeting_id).sort()).toEqual([soon, visit].sort());
    expect(rows.map((r) => r.meeting_id)).not.toContain(later);
    expect(await alertMeetingsSoon()).toBe(0);
  });

  it('task overdue: once per task, only to sales staff', async () => {
    const l = await lead({ assigned_to_id: rep });
    await sql()`insert into crm_tasks (lead_id, assigned_to_id, title, due_at) values (${l.id}::uuid, ${rep}::uuid, 'Send the brochure', now() - interval '5 minutes')`;
    await sql()`insert into crm_tasks (lead_id, assigned_to_id, title, due_at) values (${l.id}::uuid, ${owner}::uuid, 'Owner task', now() - interval '5 minutes')`;
    expect(await alertOverdueTasks()).toBe(1);
    expect(await alertOverdueTasks()).toBe(0);
    const rows = await sql()<{ user_id: string; title: string }[]>`select user_id, title from crm_notifications where kind = 'task_overdue' and lead_id = ${l.id}::uuid`;
    expect(rows).toEqual([{ user_id: rep, title: 'Task overdue: Send the brochure' }]);
  });
});

describe('demo booking capacity (per available staff member, under a lock)', () => {
  const meta = { ipAddress: '127.0.0.1', userAgent: 'test' };
  const book = (start: string, p = phone()) => demoBookingService.book({
    start, verifyToken: jwt.sign({ purpose: 'demo-phone', phone: p, wa: true }, env.JWT_SECRET, { expiresIn: '30m' }),
    name: 'Adv. Booker', email: `b${n}@example.in`, city: 'Chennai', purpose: 'I want to see how drafting works for my district court cases.',
  }, meta);
  let slots: string[] = [];
  const listed = async () => (await demoBookingService.slots()).days.flatMap((d) => d.slots);
  const meetingOf = async (start: string) => {
    let rows: Array<{ assigned_to_id: string | null; mode: string; duration_min: number; demo_request_id: string; lead_assigned: string | null }> = [];
    await vi.waitFor(async () => {
      rows = await sql()`
        select m.assigned_to_id, m.mode, m.duration_min, m.demo_request_id, l.assigned_to_id as lead_assigned
        from crm_meetings m join crm_leads l on l.id = m.lead_id where m.starts_at = ${new Date(start)} order by m.created_at`;
      const booked = await sql()<{ n: number }[]>`select count(*)::int as n from demo_requests where scheduled_at = ${new Date(start)} and status <> 'lost'`;
      expect(rows.length).toBe(booked[0]!.n);
      // The lead follows its meeting's person (assignLead runs after the meeting is saved).
      for (const r of rows) expect(r.lead_assigned).toBe(r.assigned_to_id);
    }, { timeout: 10_000, interval: 100 });
    return rows;
  };
  let d1: string, d2: string;

  beforeAll(async () => {
    d1 = await staff('Divya Demo', 'rep');
    d2 = await staff('Dinesh Demo', 'rep');
    slots = await listed();
    expect(slots.length).toBeGreaterThan(8);
  });

  it('no staff: one booking per time, as before; the meeting has nobody yet', async () => {
    await onlyAvailable([]);
    const s = slots[0]!;
    await book(s);
    await expect(book(s)).rejects.toMatchObject({ status: 409, code: 'slot_gone' });
    expect(await listed()).not.toContain(s);
    const [m] = await meetingOf(s);
    expect(m).toMatchObject({ assigned_to_id: null, mode: 'PHONE', duration_min: 45, lead_assigned: null });
  });

  it('two bookings at once for the last place: one gets it, the other 409', async () => {
    await onlyAvailable([]);
    const s = slots[1]!;
    // Hold inserts into demo_requests for a moment, so both bookings are inside
    // their transactions at the same time: without the advisory lock both would
    // count 0 bookings and both would be saved.
    const hold = sql().begin(async (tx) => {
      await tx`lock table demo_requests in share mode`;
      await new Promise((r) => setTimeout(r, 1500));
    });
    await new Promise((r) => setTimeout(r, 200));
    const out = await Promise.allSettled([book(s), book(s)]);
    await hold;
    expect(out.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
    expect(out.find((o) => o.status === 'rejected')).toMatchObject({ reason: { status: 409 } });
    await meetingOf(s);
  });

  it('one rep: one booking per time, given to that rep, who must accept', async () => {
    await onlyAvailable([d1]);
    const s = slots[2]!;
    await book(s);
    await expect(book(s)).rejects.toMatchObject({ status: 409 });
    const [m] = await meetingOf(s);
    expect(m).toMatchObject({ assigned_to_id: d1, lead_assigned: d1 });
    const [l] = await sql()<{ id: string; accepted_at: Date | null; accept_due_at: Date | null }[]>`
      select l.id, l.accepted_at, l.accept_due_at from crm_leads l where l.demo_request_id = ${m!.demo_request_id}::uuid`;
    expect(l!.accepted_at).toBeNull();
    expect(l!.accept_due_at).not.toBeNull();
    const h = await sql()<{ reason: string }[]>`select reason from crm_lead_assignments where lead_id = ${l!.id}::uuid`;
    expect(h.map((x) => x.reason)).toEqual(['demo_booking']);
    await vi.waitFor(async () => {
      const a = await sql()<{ kind: string }[]>`select kind from crm_notifications where user_id = ${d1}::uuid and lead_id = ${l!.id}::uuid`;
      expect(a.map((x) => x.kind)).toEqual(['assigned']);
    });
  });

  it('two reps: two bookings per time, one each; the time stays listed until full', async () => {
    await onlyAvailable([d1, d2]);
    const s = slots[3]!;
    await book(s);
    await meetingOf(s);
    expect(await listed()).toContain(s);
    await book(s);
    await expect(book(s)).rejects.toMatchObject({ status: 409 });
    expect(await listed()).not.toContain(s);
    const ms = await meetingOf(s);
    expect(ms.map((m) => m.assigned_to_id).sort()).toEqual([d1, d2].sort());
  });

  it('a rep busy with another meeting at that time is not picked', async () => {
    await onlyAvailable([d1, d2]);
    const s = slots[4]!;
    const other = await lead({ assigned_to_id: d1 });
    await sql()`insert into crm_meetings (lead_id, assigned_to_id, mode, starts_at) values (${other.id}::uuid, ${d1}::uuid, 'VISIT', ${new Date(s)})`;
    await book(s);
    await vi.waitFor(async () => {
      const rows = await sql()<{ assigned_to_id: string | null }[]>`select assigned_to_id from crm_meetings where starts_at = ${new Date(s)} and demo_request_id is not null`;
      expect(rows).toEqual([{ assigned_to_id: d2 }]);
    }, { timeout: 10_000, interval: 100 });
    await onlyAvailable([]);
  });
});
