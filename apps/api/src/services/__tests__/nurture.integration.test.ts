/**
 * WhatsApp nurture against real Postgres (build-docs/features/whatsapp-nurture.md).
 * The Wasi call is mocked: no real WhatsApp message is sent.
 */
import { vi } from 'vitest';

vi.hoisted(() => { Object.assign(process.env, { WEB_PUBLIC_BASE_URL: 'https://difai.example' }); });
const wa = vi.hoisted(() => ({ calls: [] as Array<{ phone: string; template: string; params: Record<string, string> }>, fail: false }));
vi.mock('../whatsapp.service', () => ({
  whatsappService: {
    sendOtp: async () => undefined,
    sendTemplate: async (phone: string, template: string, params: Record<string, string>) => {
      if (wa.fail) throw new Error('Wasi 400: template paused');
      wa.calls.push({ phone, template, params });
    },
  },
}));

import { beforeEach, describe, expect, it } from 'vitest';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser } from '../../__tests__/integration-fixtures';
import { nurtureService } from '../nurture.service';
import { authService } from '../auth.service';

const sql = () => getIntegrationSql();
const HOUR = 3_600_000;
/** Today 11:00 IST: inside the send window. */
const ist = (h: number, dayOffset = 0) => {
  const d = new Date(Date.now() + 5.5 * HOUR);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + dayOffset, h) - 5.5 * HOUR);
};
const T = ist(11);
let n = 0;
let admin: { id: string; email: string };

/** An account owner who signed up `hoursAgo` before T, with a verified number. */
async function signup(opts: { hoursAgo?: number; optIn?: boolean; verified?: boolean; accountType?: string; plan?: string } = {}) {
  n++;
  const firm = await seedFirm(`Nurture firm ${n}`, 'Solo');
  const u = await seedUser(firm.id, { name: `Priya Raman ${n}`, role: 'Solo Advocate' });
  const phone = `+9198765${String(10000 + n).slice(-5)}`;
  await sql()`update users set phone = ${phone}, phone_verified_at = ${opts.verified === false ? null : new Date()},
    created_at = ${new Date(T.getTime() - (opts.hoursAgo ?? 1) * HOUR)}, account_type = ${opts.accountType ?? null}
    where id = ${u.id}::uuid`;
  await sql()`update firms set plan_status = 'trial', selected_plan = ${opts.plan ?? null}, is_demo = false where id = ${firm.id}::uuid`;
  if (opts.optIn) {
    await sql()`insert into consent_log (user_id, firm_id, consent_type, consent_version, granted) values (${u.id}::uuid, ${firm.id}::uuid, 'whatsapp_updates', '1', true)`;
  }
  return { userId: u.id, firmId: firm.id, phone };
}
const enrollmentOf = async (userId: string) =>
  (await sql()<{ id: string; status: string; round: number; converted_at: Date | null }[]>`select id, status, round, converted_at from nurture_enrollments where user_id = ${userId}::uuid`)[0];
const setTemplate = (track: string, day: number, tpl: string | null) =>
  sql()`update nurture_messages set wasi_template = ${tpl} where track = ${track} and segment = 'all' and day = ${day}`;

beforeEach(async () => {
  wa.calls.length = 0;
  wa.fail = false;
  await sql()`delete from nurture_enrollments`;
  await sql()`delete from platform_settings where key = 'nurture'`;
  // Most tests run with the owner's approval given; the gate has its own tests below.
  await sql()`insert into platform_settings (key, value) values ('nurture', ${sql().json({ approvedForClients: true, lastTestAt: new Date().toISOString() } as never)})`;
  await sql()`update nurture_messages set wasi_template = null, active = true`;
  // Earlier tests' sign-ups are old now, so only this test's are new.
  await sql()`update users set created_at = now() - interval '90 days'`;
  if (!admin) {
    const f = await seedFirm('Admin firm', 'Firm');
    const a = await seedUser(f.id, { isSuperadmin: true, role: 'Managing Partner' });
    admin = { id: a.id, email: a.email };
  }
});

describe('who joins', () => {
  it('a new owner with a verified number joins on the run; old, unverified and invited users do not', async () => {
    const fresh = await signup();
    const old = await signup({ hoursAgo: 30 });
    const unverified = await signup({ verified: false });
    const invited = await seedUser(fresh.firmId, { role: 'Associate' });
    await sql()`update users set phone = '+919999900001', phone_verified_at = now(), created_at = ${new Date(T.getTime() - 0.5 * HOUR)} where id = ${invited.id}::uuid`;

    const r = await nurtureService.run(T);
    expect(r.enrolled).toBe(1);
    expect(await enrollmentOf(fresh.userId)).toMatchObject({ status: 'active', round: 1 });
    expect(await enrollmentOf(old.userId)).toBeUndefined();
    expect(await enrollmentOf(unverified.userId)).toBeUndefined();
    expect(await enrollmentOf(invited.id)).toBeUndefined();
    // The older sign-up is offered as a candidate to start by hand.
    expect((await nurtureService.candidates()).map((c) => c.userId)).toContain(old.userId);
  });

  it('auto-enrol off: nobody joins on their own', async () => {
    await nurtureService.updateSettings({ autoEnroll: false }, admin);
    await signup();
    expect((await nurtureService.run(T)).enrolled).toBe(0);
  });
});

describe('automatic and by-hand sends', () => {
  it('no template: day 0 waits in "Send today" and nothing goes to Wasi', async () => {
    const s = await signup({ optIn: true });
    await nurtureService.run(T);
    expect(wa.calls).toHaveLength(0);
    const o = await nurtureService.overview(T);
    const item = o.queue.find((q) => q.lead.userId === s.userId)!;
    expect(item).toMatchObject({ day: 0, reason: 'no_template' });
    expect(item.body).toContain('Hi Priya,');
    expect(item.body).toContain('https://difai.example/onboarding');
    expect(o.stats.dueManual).toBe(1);
  });

  it('template + opt-in + 10:00-19:00: sent once through Wasi with name, firm, link', async () => {
    await setTemplate('unpaid', 0, 'difai_nurture_d0');
    const s = await signup({ optIn: true });
    expect((await nurtureService.run(T)).sent).toBe(1);
    expect(wa.calls).toEqual([{ phone: s.phone, template: 'difai_nurture_d0', params: { name: 'Priya', firm: expect.stringContaining('Nurture firm'), link: 'https://difai.example/onboarding' } }]);
    await nurtureService.run(new Date(T.getTime() + 15 * 60_000));
    expect(wa.calls).toHaveLength(1); // claimed: never twice
  });

  it('template but no opt-in: by hand, unless the opt-in rule is switched off', async () => {
    await setTemplate('unpaid', 0, 'difai_nurture_d0');
    const s = await signup();
    await nurtureService.run(T);
    expect(wa.calls).toHaveLength(0);
    expect((await nurtureService.overview(T)).queue.find((q) => q.lead.userId === s.userId)?.reason).toBe('no_opt_in');
    await nurtureService.updateSettings({ autoSendNeedsOptIn: false }, admin);
    await nurtureService.run(T);
    expect(wa.calls).toHaveLength(1);
  });

  it('outside 10:00-19:00 IST nothing goes out on its own', async () => {
    await setTemplate('unpaid', 0, 'difai_nurture_d0');
    const s = await signup({ optIn: true, hoursAgo: 0 });
    const night = new Date(T.getTime() + 10 * HOUR); // 21:00 IST
    await sql()`update users set created_at = ${new Date(night.getTime() - HOUR)} where id = ${s.userId}::uuid`;
    await nurtureService.run(night);
    expect(wa.calls).toHaveLength(0);
    expect((await nurtureService.overview(night)).queue.find((q) => q.lead.userId === s.userId)?.reason).toBe('auto_pending');
  });

  it('a Wasi failure is kept, shown in the list, and not retried on its own', async () => {
    await setTemplate('unpaid', 0, 'difai_nurture_d0');
    const s = await signup({ optIn: true });
    wa.fail = true;
    expect((await nurtureService.run(T)).failed).toBe(1);
    wa.fail = false;
    await nurtureService.run(T);
    expect(wa.calls).toHaveLength(0);
    const item = (await nurtureService.overview(T)).queue.find((q) => q.lead.userId === s.userId)!;
    expect(item).toMatchObject({ reason: 'auto_failed', lastError: expect.stringContaining('paused') });
  });

  it('by hand: records the step and returns the wa.me link; twice = 409 unless it is a resend', async () => {
    const s = await signup();
    await nurtureService.run(T);
    const e = (await enrollmentOf(s.userId))!;
    const r = await nurtureService.send(e.id, 0, 'manual', admin);
    expect(r.recorded).toBe(true);
    expect(r.waLink).toMatch(new RegExp(`^https://wa\\.me/${s.phone.slice(1)}\\?text=Hi%20Priya`));
    await expect(nurtureService.send(e.id, 0, 'manual', admin)).rejects.toMatchObject({ status: 409 });
    expect((await nurtureService.send(e.id, 0, 'manual', admin, true)).recorded).toBe(false);
    expect((await nurtureService.overview(T)).queue.find((q) => q.lead.userId === s.userId)).toBeUndefined();
    const audit = await sql()`select 1 from audit_log where action = 'nurture.send' and target_id = ${s.userId}`;
    expect(audit.length).toBeGreaterThanOrEqual(2);
  });

  it('auto from the dashboard refuses a lead without opt-in', async () => {
    await setTemplate('unpaid', 0, 'difai_nurture_d0');
    const s = await signup();
    await nurtureService.run(T);
    const e = (await enrollmentOf(s.userId))!;
    await expect(nurtureService.send(e.id, 0, 'auto', admin)).rejects.toThrow(/not agreed/);
    expect(wa.calls).toHaveLength(0);
  });
});

describe('stages and status', () => {
  it('paying moves the lead to the paid messages and counts as a conversion', async () => {
    const s = await signup({ accountType: 'firm', plan: 'chambers' });
    await nurtureService.run(T);
    let lead = (await nurtureService.listLeads('active', T)).find((l) => l.userId === s.userId)!;
    expect(lead).toMatchObject({ profile: 'chambers', track: 'unpaid' });
    expect((await nurtureService.leadDetail(lead.enrollmentId, T)).steps[0]!.body).toContain('Chambers plan'); // chambers wording for day 0
    await sql()`update firms set plan_status = 'active' where id = ${s.firmId}::uuid`;
    expect((await nurtureService.run(T)).converted).toBe(1);
    lead = (await nurtureService.listLeads('active', T)).find((l) => l.userId === s.userId)!;
    expect(lead.track).toBe('paid');
    expect(lead.convertedAt).not.toBeNull();
  });

  it('students get the student messages', async () => {
    const s = await signup({ accountType: 'student' });
    await nurtureService.run(T);
    const lead = (await nurtureService.listLeads('active', T)).find((l) => l.userId === s.userId)!;
    expect(lead).toMatchObject({ profile: 'student', track: 'student', plannedDays: [0, 2, 5, 7] });
  });

  it('STOP: consent record saved, lead leaves the list; restart begins round 2 at day 0', async () => {
    const s = await signup();
    await nurtureService.run(T);
    const e = (await enrollmentOf(s.userId))!;
    await nurtureService.send(e.id, 0, 'manual', admin);
    await nurtureService.changeStatus(e.id, 'opt_out', admin);
    expect(await enrollmentOf(s.userId)).toMatchObject({ status: 'opted_out' });
    const [c] = await sql()<{ granted: boolean }[]>`select granted from consent_log where user_id = ${s.userId}::uuid and consent_type = 'whatsapp_updates' order by created_at desc limit 1`;
    expect(c!.granted).toBe(false);
    expect((await nurtureService.overview(T)).queue.find((q) => q.lead.userId === s.userId)).toBeUndefined();

    const lead = await nurtureService.changeStatus(e.id, 'restart', admin);
    expect(lead).toMatchObject({ round: 2, status: 'active', doneDays: [] });
    expect(lead.dueDay).toBe(0);
  });

  it('a late start sends only the latest step, and the round finishes after the last one', async () => {
    const s = await signup({ hoursAgo: 20 });
    await nurtureService.run(T);
    const e = (await enrollmentOf(s.userId))!;
    await sql()`update nurture_enrollments set started_at = ${new Date(T.getTime() - 3.2 * 24 * HOUR)} where id = ${e.id}::uuid`;
    const lead = (await nurtureService.listLeads('active', T)).find((l) => l.userId === s.userId)!;
    expect(lead.dueDay).toBe(3);
    await nurtureService.send(e.id, 3, 'manual', admin);
    await nurtureService.send(e.id, 7, 'manual', admin);
    expect((await nurtureService.run(T)).completed).toBeGreaterThanOrEqual(1);
    expect(await enrollmentOf(s.userId)).toMatchObject({ status: 'completed' });
  });
});

describe('messages', () => {
  it('rejects an unknown placeholder and a bad template name; one message per stage, account type and day', async () => {
    await expect(nurtureService.createMessage({ track: 'paid', segment: 'solo', day: 2, body: 'Hi {nmae}' }, admin)).rejects.toThrow(/Unknown placeholder \{nmae\}/);
    const [m] = await sql()<{ id: string }[]>`select id from nurture_messages where track = 'paid' and segment = 'all' and day = 0`;
    await expect(nurtureService.updateMessage(m!.id, { wasiTemplate: 'Bad Name!' }, admin)).rejects.toThrow(/lower-case/);
    const created = await nurtureService.createMessage({ track: 'paid', segment: 'solo', day: 2, body: 'Hi {name}', wasiTemplate: 'difai_paid_solo_d2' }, admin);
    expect(created).toMatchObject({ segment: 'solo', day: 2, wasiTemplate: 'difai_paid_solo_d2' });
    await expect(nurtureService.createMessage({ track: 'paid', segment: 'solo', day: 2, body: 'again' }, admin)).rejects.toMatchObject({ status: 409 });
    const updated = await nurtureService.updateMessage(created.id, { wasiTemplate: null }, admin);
    expect(updated.wasiTemplate).toBeNull();
    await nurtureService.deleteMessage(created.id, admin);
  });
});

describe('sign-up opt-in box', () => {
  const consents = async (userId: string) =>
    sql()<{ granted: boolean }[]>`select granted from consent_log where user_id = ${userId}::uuid and consent_type = 'whatsapp_updates'`;
  it('a tick is saved as a whatsapp_updates consent; no tick saves nothing', async () => {
    const meta = { ip: '127.0.0.1', userAgent: 'vitest' };
    const yes = await authService.signUp({ email: `optin-yes-${Date.now()}@integration.test`, password: 'Opt-in-pass-123', name: 'Asha Rao', role: 'solo', acceptTerms: true }, { ...meta, whatsappUpdates: true });
    const no = await authService.signUp({ email: `optin-no-${Date.now()}@integration.test`, password: 'Opt-in-pass-123', name: 'Ravi Kumar', role: 'solo', acceptTerms: true }, { ...meta, whatsappUpdates: false });
    expect(await consents(yes.user.id)).toEqual([{ granted: true }]);
    expect(await consents(no.user.id)).toEqual([]);
  });
});

describe('owner gate: test on your own number, then approve', () => {
  const unapprove = () => sql()`delete from platform_settings where key = 'nurture'`;

  it('before approval: nobody joins, nothing is sent, and client sends are refused', async () => {
    await setTemplate('unpaid', 0, 'difai_nurture_d0');
    const s = await signup({ optIn: true });
    await nurtureService.run(T); // approved: joins + gets day 0
    const e = (await enrollmentOf(s.userId))!;
    wa.calls.length = 0;
    await unapprove();
    const fresh = await signup({ optIn: true });
    expect(await nurtureService.run(T)).toMatchObject({ enrolled: 0, sent: 0 });
    expect(await enrollmentOf(fresh.userId)).toBeUndefined();
    await expect(nurtureService.send(e.id, 1, 'manual', admin)).rejects.toMatchObject({ status: 409 });
    await expect(nurtureService.enroll(fresh.userId, admin)).rejects.toMatchObject({ status: 409 });
    await expect(nurtureService.changeStatus(e.id, 'restart', admin)).rejects.toMatchObject({ status: 409 });
    expect(wa.calls).toHaveLength(0);
  });

  it('approval needs a test first; a test goes only to the owner number and is remembered', async () => {
    await unapprove();
    await expect(nurtureService.updateSettings({ approvedForClients: true }, admin)).rejects.toThrow(/test message first/);
    const [m] = await sql()<{ id: string }[]>`select id from nurture_messages where track = 'unpaid' and segment = 'all' and day = 0`;
    const t = await nurtureService.sendTest(m!.id, '98765 43210', 'manual', admin);
    expect(t.waLink).toMatch(/^https:\/\/wa\.me\/919876543210\?text=Hi%20Test%2C/);
    expect(wa.calls).toHaveLength(0);
    let st = await nurtureService.settings();
    expect(st).toMatchObject({ testPhone: '+919876543210', approvedForClients: false });
    expect(st.lastTestAt).not.toBeNull();
    await expect(nurtureService.sendTest(m!.id, '+919876543210', 'auto', admin)).rejects.toThrow(/no approved Wasi template/);
    await setTemplate('unpaid', 0, 'difai_nurture_d0');
    await nurtureService.sendTest(m!.id, '+919876543210', 'auto', admin);
    expect(wa.calls).toEqual([{ phone: '+919876543210', template: 'difai_nurture_d0', params: { name: 'Test', firm: 'Your Chambers', link: 'https://difai.example/onboarding' } }]);
    await expect(nurtureService.sendTest(m!.id, '12345', 'manual', admin)).rejects.toThrow(/valid 10-digit/);
    st = await nurtureService.updateSettings({ approvedForClients: true }, admin);
    expect(st).toMatchObject({ approvedForClients: true, approvedBy: admin.email });
    const audit = await sql()`select action from audit_log where action in ('nurture.test', 'nurture.approve')`;
    expect(audit.length).toBeGreaterThanOrEqual(3);
    st = await nurtureService.updateSettings({ approvedForClients: false }, admin);
    expect(st).toMatchObject({ approvedForClients: false, approvedAt: null });
  });
});
