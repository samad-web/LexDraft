/**
 * The 8:30 morning email (services/sales-team/morning.ts) against real
 * Postgres: who gets it, once per person per day, a retry after a failed
 * send, switched off for everyone, people on time off or who turned it off,
 * no full phone numbers, and the manager's team part. emailService is a stub:
 * nothing is sent.
 */
import { vi } from 'vitest';

vi.hoisted(() => { Object.assign(process.env, { WEB_PUBLIC_BASE_URL: 'https://difai.example' }); });
const mail = vi.hoisted(() => ({ send: vi.fn(async (_m: { to: string; subject: string; body: string; html?: string }) => true) }));
vi.mock('../email.service', () => ({ emailService: { send: mail.send } }));
vi.mock('../whatsapp.service', () => ({
  WindowClosedError: class extends Error {},
  whatsappService: {
    sendOtp: async () => null, sendTemplate: async () => undefined, listTemplates: async () => [], setConsent: async () => undefined,
    sendSales: async () => ({ id: 'wasi-1', wamid: `wamid.${Math.random()}` }),
  },
}));

import crypto from 'node:crypto';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser } from '../../__tests__/integration-fixtures';
import { buildMorningEmail, MorningEmailFailed, morningJob, morningRecipients, runMorningEmail, scrubPhones } from '../sales-team/morning';

const sql = () => getIntegrationSql();
const HOUR = 3_600_000;
// Wednesday 6 Jan 2027, 08:30 IST.
const WED = new Date('2027-01-06T03:00:00Z');
const THU = new Date('2027-01-07T03:00:00Z');
const MON = new Date('2027-01-11T03:00:00Z');

interface Person { id: string; email: string; name: string }
async function staff(name: string, role: 'rep' | 'manager', o: { password?: boolean; status?: string } = {}): Promise<Person> {
  const email = `${name.toLowerCase().replace(/\W+/g, '.')}.${crypto.randomBytes(2).toString('hex')}@sales.test`;
  const [u] = await sql()<{ id: string }[]>`
    insert into users (firm_id, name, email, role, is_superadmin, sales_role, password_hash, status)
    values (null, ${name}, ${email}, 'Sales', false, ${role}, 'x', ${o.status ?? 'active'}) returning id`;
  await sql()`insert into sales_staff (user_id, available, password_set_at) values (${u!.id}::uuid, true, ${o.password === false ? null : new Date()})`;
  return { id: u!.id, email, name };
}
let n = 0;
async function lead(data: Record<string, unknown>): Promise<string> {
  const row = { name: `Adv. Lead ${++n}`, phone: `+9195${String(50_000_000 + n).slice(-8)}`, source: 'MANUAL', stage: 'NEW', temperature: 'COLD', message_opt_in: true, ...data };
  const [r] = await sql()<{ id: string }[]>`insert into crm_leads ${sql()(row as never, Object.keys(row) as never)} returning id`;
  return r!.id;
}
const meeting = (leadId: string, userId: string, mode: string, startsAt: Date, status = 'SCHEDULED', address: string | null = null) => sql()`
  insert into crm_meetings (lead_id, assigned_to_id, mode, starts_at, duration_min, status, address)
  values (${leadId}::uuid, ${userId}::uuid, ${mode}, ${startsAt}, 45, ${status}, ${address})`;
const setMorning = (on: boolean) => sql()`
  insert into platform_settings (key, value) values ('sales_team', ${sql().json({ roundRobin: false, acceptMinutes: 10, morningEmail: on } as never)})
  on conflict (key) do update set value = excluded.value`;
const claims = async (day: string) => (await sql()<{ user_id: string }[]>`select user_id from sales_morning_sent where day = ${day}::date`).map((r) => r.user_id).sort();
const sentTo = () => mail.send.mock.calls.map((c) => c[0].to).sort();

let manager: Person, arun: Person, empty: Person, optedOut: Person, away: Person, invited: Person, paused: Person, removed: Person, sunTue: Person;

beforeAll(async () => {
  const f = await seedFirm('DifAi', 'Firm');
  await seedUser(f.id, { isSuperadmin: true, name: 'Owner' });
  manager = await staff('Meena Manager', 'manager');
  arun = await staff('Arun Rep', 'rep');
  empty = await staff('Bala Quiet', 'rep');
  optedOut = await staff('Chitra NoMail', 'rep');
  away = await staff('Tara Away', 'rep');
  invited = await staff('Ivan Invited', 'rep', { password: false });
  paused = await staff('Pavi Paused', 'rep', { status: 'suspended' });
  removed = await staff('Ravi Removed', 'rep');
  // Own hours: Sundays and Tuesdays only (none of the days used below except where said).
  sunTue = await staff('Sunita SunTue', 'rep');
  await sql()`update sales_staff set work_hours = ${sql().json({ days: [0, 2], from: '10:00', to: '19:00' } as never)} where user_id = ${sunTue.id}::uuid`;
  await sql()`update sales_staff set morning_email = false where user_id = ${optedOut.id}::uuid`;
  await sql()`update sales_staff set removed_at = now() where user_id = ${removed.id}::uuid`;
  await sql()`insert into sales_time_off (user_id, starts_on, ends_on, note) values (${away.id}::uuid, '2027-01-05', '2027-01-07', 'Wedding')`;
  // A cancelled time off does not count.
  await sql()`insert into sales_time_off (user_id, starts_on, ends_on, cancelled_at) values (${arun.id}::uuid, '2027-01-06', '2027-01-06', now())`;

  // Arun's day: a visit at 11:00 (the address has a phone number in it), an overdue task,
  // a follow-up, a deal to accept, a customer who wrote.
  const visit = await lead({ name: 'Adv. Ramesh', phone: '+919812345678', assigned_to_id: arun.id, accepted_at: new Date() });
  await meeting(visit, arun.id, 'VISIT', new Date('2027-01-06T05:30:00Z'), 'SCHEDULED', 'Gate 2, call 98765 43210 on arrival');
  await sql()`insert into crm_tasks (lead_id, assigned_to_id, title, due_at) values (${visit}::uuid, ${arun.id}::uuid, 'Send the price list', ${new Date('2027-01-05T09:00:00Z')})`;
  await lead({ name: 'Adv. Follow', assigned_to_id: arun.id, accepted_at: new Date(), next_follow_up_at: new Date('2027-01-06T08:00:00Z') });
  await lead({ name: 'Adv. Pending', assigned_to_id: arun.id, assigned_at: new Date(), accept_due_at: new Date('2027-01-06T04:40:00Z') });
  await lead({ name: 'Adv. Wrote', assigned_to_id: arun.id, accepted_at: new Date(), last_inbound_at: new Date(WED.getTime() - 3 * HOUR) });
  // Tara is off today but still has a meeting booked: it shows in the manager's list.
  const t = await lead({ name: 'Adv. Tara Lead', assigned_to_id: away.id, accepted_at: new Date() });
  await meeting(t, away.id, 'VIDEO', new Date('2027-01-06T08:30:00Z'));
  // Chitra (opted out) has plenty; still no email.
  const c = await lead({ name: 'Adv. Chitra Lead', assigned_to_id: optedOut.id, accepted_at: new Date(), next_follow_up_at: new Date('2027-01-06T06:00:00Z') });
  await meeting(c, optedOut.id, 'PHONE', new Date('2027-01-06T07:30:00Z'));
  // Yesterday (Tue 5 Jan): one deal given to Arun and accepted, a meeting held, a win.
  const y = await lead({ name: 'Adv. Yesterday', assigned_to_id: arun.id, accepted_at: new Date() });
  await sql()`insert into crm_lead_assignments (lead_id, to_user_id, by_user_id, reason, created_at) values (${y}::uuid, ${arun.id}::uuid, ${manager.id}::uuid, 'manual', ${new Date('2027-01-05T05:00:00Z')})`;
  await sql()`insert into crm_lead_assignments (lead_id, from_user_id, to_user_id, by_user_id, reason, created_at) values (${y}::uuid, ${arun.id}::uuid, ${arun.id}::uuid, ${arun.id}::uuid, 'accepted', ${new Date('2027-01-05T05:05:00Z')})`;
  await meeting(y, arun.id, 'VIDEO', new Date('2027-01-05T07:00:00Z'), 'HELD');
  await lead({ name: 'Adv. Paid', assigned_to_id: arun.id, stage: 'WON', won_at: new Date('2027-01-05T09:00:00Z'), deal_value: 699 });
  // What slipped: a meeting long over with no form, and a deal with no one.
  const old = await lead({ name: 'Adv. Old', assigned_to_id: empty.id, accepted_at: new Date() });
  await meeting(old, empty.id, 'PHONE', new Date('2026-12-01T06:00:00Z'));
  await lead({ name: 'Adv. Nobody' });
});

beforeEach(async () => {
  mail.send.mockReset();
  mail.send.mockImplementation(async () => true);
  await setMorning(true);
});

describe('who gets it', () => {
  it('active staff with a password and the email on, not removed, not off today', async () => {
    const people = (await morningRecipients(WED)).map((p) => p.id).sort();
    expect(people).toEqual([manager.id, arun.id, empty.id].sort());
    // Turned off, on time off, never set a password, paused, removed.
    for (const p of [optedOut, away, invited, paused, removed, sunTue]) expect(people).not.toContain(p.id);
  });

  it("follows each person's own working days (company Mon-Sat when they have none)", async () => {
    // Sunday 10 Jan: only Sunita works.
    expect((await morningRecipients(new Date('2027-01-10T03:00:00Z'))).map((p) => p.id)).toEqual([sunTue.id]);
    // Tuesday 12 Jan: Sunita and the company-hours people (Tara's time off is over).
    const tue = (await morningRecipients(new Date('2027-01-12T03:00:00Z'))).map((p) => p.id).sort();
    expect(tue).toEqual([manager.id, arun.id, empty.id, away.id, sunTue.id].sort());
  });

  it('sends to Arun and the manager; a rep with nothing today gets none; then never twice', async () => {
    const out = await runMorningEmail(WED);
    expect(out).toEqual({ off: false, late: false, recipients: 3, sent: 2, nothingToday: 1, alreadySent: 0, failed: 0 });
    expect(sentTo()).toEqual([arun.email, manager.email].sort());
    expect(await claims('2027-01-06')).toEqual([arun.id, manager.id].sort());

    mail.send.mockClear();
    const again = await runMorningEmail(WED);
    expect(again).toMatchObject({ sent: 0, alreadySent: 2, nothingToday: 1 });
    expect(mail.send).not.toHaveBeenCalled();
  });

  it('two runs at the same time still send once each', async () => {
    const [a, b] = await Promise.all([runMorningEmail(MON), runMorningEmail(MON)]);
    expect(a.sent + b.sent).toBe(2);
    expect(sentTo()).toEqual([arun.email, manager.email].sort());
  });

  it('a failed send gives the day back, so a rerun sends it', async () => {
    mail.send.mockImplementation(async (m) => m.to !== arun.email);
    const first = await runMorningEmail(THU);
    expect(first).toMatchObject({ sent: 1, failed: 1 });
    expect(await claims('2027-01-07')).toEqual([manager.id]);

    mail.send.mockReset();
    mail.send.mockImplementation(async () => true);
    const retry = await runMorningEmail(THU);
    expect(retry).toMatchObject({ sent: 1, alreadySent: 1, failed: 0 });
    expect(sentTo()).toEqual([arun.email]);
    expect(await claims('2027-01-07')).toEqual([arun.id, manager.id].sort());
  });

  it('a send that throws is a failure too, and the claim goes', async () => {
    mail.send.mockImplementation(async () => { throw new Error('smtp down'); });
    const out = await runMorningEmail(new Date('2027-01-08T03:00:00Z'));
    expect(out).toMatchObject({ sent: 0, failed: 2 });
    expect(await claims('2027-01-08')).toEqual([]);
  });

  it('the job throws when a send failed (so pg-boss retries), and the retry sends only what failed', async () => {
    const day = new Date('2027-01-13T03:05:00Z'); // Wed 08:35 IST
    mail.send.mockImplementation(async (m) => m.to !== manager.email);
    const err = await morningJob(day).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(MorningEmailFailed);
    expect((err as MorningEmailFailed).run).toMatchObject({ sent: 1, failed: 1 });
    // Arun's went; the manager's claim was given back.
    expect(await claims('2027-01-13')).toEqual([arun.id]);

    mail.send.mockReset();
    mail.send.mockImplementation(async () => true);
    const retry = await morningJob(new Date('2027-01-13T03:10:00Z'));
    expect(retry).toMatchObject({ sent: 1, alreadySent: 1, failed: 0 });
    expect(sentTo()).toEqual([manager.email]);
  });

  it('from 10:00 IST a run (a late retry or restart) sends nothing and does not throw', async () => {
    mail.send.mockImplementation(async () => false);
    const out = await morningJob(new Date('2027-01-14T04:30:00Z')); // Thu 10:00 IST
    expect(out).toMatchObject({ late: true, sent: 0, failed: 0 });
    expect(mail.send).not.toHaveBeenCalled();
    expect(await claims('2027-01-14')).toEqual([]);
    // 09:55 still sends.
    mail.send.mockImplementation(async () => true);
    expect((await runMorningEmail(new Date('2027-01-14T04:25:00Z'))).sent).toBe(2);
  });

  it('does nothing when the owner switched it off', async () => {
    await setMorning(false);
    const out = await runMorningEmail(new Date('2027-01-09T03:00:00Z'));
    expect(out.off).toBe(true);
    expect(out.sent).toBe(0);
    expect(mail.send).not.toHaveBeenCalled();
    expect(await claims('2027-01-09')).toEqual([]);
  });
});

describe('what is in it', () => {
  it("the rep's day, with a button to /sales, and no full phone numbers", async () => {
    const m = (await buildMorningEmail({ ...arun, role: 'rep' }, WED))!;
    expect(m.to).toBe(arun.email);
    expect(m.subject).toBe('Your day, Wed 6 Jan: 1 meeting, 1 task, 1 to accept');
    for (const part of [m.body, m.html]) {
      expect(part).toContain('11:00 am');
      expect(part).toContain('Adv. Ramesh, In-person visit');
      expect(part).toContain('Send the price list');
      expect(part).toContain('Follow up Adv. Follow');
      expect(part).toContain('Accept Adv. Pending');
      expect(part).toContain('1 customer wrote and no one has answered yet.');
      expect(part).toContain('https://difai.example/sales');
      expect(part).not.toContain('THE TEAM');
      expect(part).not.toContain('The team');
    }
    expect(m.body).toContain('Overdue: Send the price list');
    expect(m.html).toContain('Open DifAi Sales</a>');
    const all = `${m.subject}\n${m.body}\n${m.html}`;
    // The lead's number and the one typed in the address are masked.
    expect(all.replace(/\D/g, ' ')).not.toMatch(/9812345678|98765\s*43210/);
    expect(all).not.toContain('9812345678');
    expect(all).not.toContain('43210 on');
    expect(all).toContain('98•••••210');
    // Nothing for a rep with nothing today.
    expect(await buildMorningEmail({ ...empty, role: 'rep' }, WED)).toBeNull();
  });

  it("the manager's: their own day, then the team", async () => {
    const m = (await buildMorningEmail({ ...manager, role: 'manager' }, WED))!;
    expect(m.subject).toBe('Your day, Wed 6 Jan: 0 meetings, 0 tasks');
    expect(m.body).toContain('No meetings today.');
    expect(m.body).toContain('THE TEAM');
    expect(m.body).toContain("YESTERDAY'S NUMBERS");
    expect(m.body).toContain('1 deal given, 1 accepted, 1 meeting held, 1 won');
    expect(m.body).toContain('Arun Rep: 1 meeting (11:00 am)');
    expect(m.body).toContain('Chitra NoMail: 1 meeting (1:00 pm)');
    expect(m.body).toContain('Tara Away: 1 meeting (2:00 pm)');
    expect(m.body).toMatch(/OFF TODAY\n- Tara Away\n/);
    expect(m.body).toContain('Not accepted: 1');
    expect(m.body).toContain('Meeting forms missing: 1');
    expect(m.body).toContain('Replies not answered: 1');
    expect(m.body).toContain('Deals with no one: 1');
    expect(m.html).toContain('The team');
    expect(m.html).toContain('Tara Away');
    expect(`${m.body}${m.html}`).not.toContain('9812345678');
  });

  it("on a Monday the team numbers are Saturday's", async () => {
    const m = (await buildMorningEmail({ ...manager, role: 'manager' }, MON))!;
    expect(m.body).toContain("SATURDAY'S NUMBERS");
    expect(m.subject).toMatch(/^Your day, Mon 11 Jan: /);
  });

  it('masks phone-like numbers in free text, keeps dates and short numbers', () => {
    expect(scrubPhones('call +91 98765 43210 now')).toBe('call +91 98•••••210 now');
    expect(scrubPhones('9876543210')).toBe('98•••••210');
    expect(scrubPhones('on 2026-12-31 at 3, room 12345')).toBe('on 2026-12-31 at 3, room 12345');
  });
});
