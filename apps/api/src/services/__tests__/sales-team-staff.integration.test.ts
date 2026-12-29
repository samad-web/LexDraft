/* eslint-disable @typescript-eslint/no-explicit-any -- loose JSON in an HTTP test */
/**
 * Sales team, staff and alerts (build-docs/features/sales-team.md), against
 * real Postgres through the real /api router (same mount order as production).
 *
 *  - the owner adds a person: account with no firm, invite email with a
 *    one-use 48 h set-password link (expired / wrong nonce / reused refused);
 *  - sign-in: only at /auth/sales/sign-in; the app sign-in says use_sales_login;
 *    a staff session gets 403 sales_only outside /api/sales;
 *  - pause is felt at once; remove moves the open work (history kept) and
 *    locks the account out; forgot password works by email code;
 *  - alerts: rows, live stream, push links, email for assigned only, manager
 *    fallback to superadmins, per-user notifications, the WhatsApp reply hook.
 *
 * Email, push and WhatsApp are mocked: nothing leaves the machine.
 */
import { vi } from 'vitest';

vi.hoisted(() => { Object.assign(process.env, { WEB_PUBLIC_BASE_URL: 'https://difai.example' }); });
const sent = vi.hoisted(() => ({
  emails: [] as Array<{ to: string; subject: string; body: string }>,
  pushes: [] as Array<{ userId: string; msg: { title: string; body?: string; url?: string; view?: string; tag?: string } }>,
}));
vi.mock('../email.service', () => ({
  emailService: { send: async (m: { to: string; subject: string; body: string }) => { sent.emails.push(m); return true; }, verify: async () => true },
}));
vi.mock('../push.service', async (orig) => {
  const real = await orig<{ pushService: object }>();
  return {
    ...real,
    pushService: {
      ...real.pushService,
      sendToUser: async (userId: string, msg: (typeof sent.pushes)[number]['msg']) => { sent.pushes.push({ userId, msg }); return 1; },
    },
  };
});
vi.mock('../whatsapp.service', () => ({
  WindowClosedError: class extends Error {},
  whatsappService: {
    sendOtp: async () => null,
    sendTemplate: async () => undefined,
    sendSales: async () => ({ id: 'wasi-1', wamid: `wamid.out.${Math.random()}` }),
    listTemplates: async () => [],
    setConsent: async () => undefined,
  },
}));
// Many refused sign-ins on purpose: the per-IP limiters would stop the run.
vi.mock('../../middleware/rateLimit', async (orig) => {
  const pass = (_req: unknown, _res: unknown, next: () => void) => next();
  return { ...(await orig<object>()), signInLimiter: pass, otpSendLimiter: pass, signUpLimiter: pass, mfaChallengeLimiter: pass };
});

import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import compression from 'compression';
import express from 'express';
import jwt from 'jsonwebtoken';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { authenticator } from 'otplib';
import { env } from '../../env';
import { apiRouter } from '../../routes';
import { errorHandler } from '../../middleware/error';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser, type SeededUser } from '../../__tests__/integration-fixtures';
import { mfaService } from '../mfa.service';
import { alertSales, salesManagerIds } from '../sales-team/alerts';
import { salesRealtime } from '../sales-team/realtime';
import { issueInviteToken } from '../sales-team/staff.service';
import { notifyUsers } from '../sales/messaging';
import { meta } from '../sales/admin.service';
import { handleWasiEvent, replyWindowText } from '../sales/inbound.service';
import { dropLiveUserCache } from '../live-user.service';

authenticator.options = { window: 1, step: 30 };
const sql = () => getIntegrationSql();
const PASSWORD = 'Sales-pass-1!';

let server: Server;
let base = '';

async function call(method: string, path: string, opts: { token?: string; body?: unknown } = {}) {
  const res = await fetch(`${base}/api${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const text = await res.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, json };
}

let seq = 0;
const uniq = () => `${Date.now().toString(36)}${++seq}`;
/** Exempt from two-step login, so a password sign-in gives a token at once. */
const exempt = (email: string) => { (env as { mfaExemptEmails: string[] }).mfaExemptEmails.push(email.toLowerCase()); };

interface Staff { id: string; email: string; name: string }
/** A sales person who already set a password (straight into the tables). */
async function seedStaff(role: 'rep' | 'manager', opts: { exempt?: boolean; name?: string } = {}): Promise<Staff> {
  const email = `${role}-${uniq()}@sales.test`;
  const name = opts.name ?? `${role === 'rep' ? 'Rep' : 'Manager'} ${uniq()}`;
  const hash = await bcrypt.hash(PASSWORD, 4);
  const [u] = await sql()<{ id: string }[]>`
    insert into users (firm_id, name, email, role, is_superadmin, password_hash, sales_role)
    values (null, ${name}, ${email}, 'Sales', false, ${hash}, ${role}) returning id`;
  await sql()`insert into sales_staff (user_id, password_set_at) values (${u!.id}::uuid, now())`;
  if (opts.exempt !== false) exempt(email);
  return { id: u!.id, email, name };
}

async function salesToken(email: string, password = PASSWORD): Promise<string> {
  const r = await call('POST', '/auth/sales/sign-in', { body: { email, password } });
  expect(r.status, JSON.stringify(r.json)).toBe(200);
  expect(r.json.token).toBeTruthy();
  return r.json.token as string;
}

let owner: SeededUser;
let ownerToken: string;
let customer: SeededUser;

async function lead(data: Record<string, unknown> = {}) {
  const row = { name: `Lead ${uniq()}`, phone: `+9197${String(crypto.randomInt(10_000_000, 99_999_999))}`, source: 'MANUAL', stage: 'NEW', ...data };
  const [r] = await sql()<{ id: string; phone: string; name: string }[]>`insert into crm_leads ${sql()(row as never, Object.keys(row) as never)} returning id, phone, name`;
  return r!;
}

const inviteTokenFrom = (body: string) => {
  const m = /set-password\?token=([^\s]+)/.exec(body);
  expect(m, body).toBeTruthy();
  return decodeURIComponent(m![1]!);
};

beforeAll(async () => {
  (env as { hasSmtp: boolean }).hasSmtp = true;
  const app = express();
  // As in app.ts: the stream must still flush through compression.
  app.use(compression());
  app.use(express.json());
  app.use('/api', apiRouter);
  app.use(errorHandler);
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const firm = await seedFirm(`Sales team ${uniq()}`, 'Firm');
  await sql()`update firms set plan_status = 'active' where id = ${firm.id}::uuid`;
  owner = await seedUser(firm.id, { role: 'Managing Partner', isSuperadmin: true, password: 'Owner-pass-1!' });
  exempt(owner.email);
  customer = await seedUser(firm.id, { role: 'Associate', password: 'Customer-pass-1!' });
  const r = await call('POST', '/auth/admin/sign-in', { body: { username: owner.email, password: 'Owner-pass-1!' } });
  expect(r.status, JSON.stringify(r.json)).toBe(200);
  ownerToken = r.json.token;
});

afterAll(async () => {
  (env as { mfaExemptEmails: string[] }).mfaExemptEmails = [];
  await salesRealtime.stop();
  await new Promise<void>((r) => server.close(() => r()));
});

beforeEach(() => {
  sent.emails.length = 0;
  sent.pushes.length = 0;
});

// Runs first: no sales manager exists yet.
describe('manager alerts with no sales manager', () => {
  it('go to the active superadmins', async () => {
    const ids = await salesManagerIds();
    expect(ids).toContain(owner.id);
    const [row] = await sql()<{ n: number }[]>`select count(*)::int as n from users where is_superadmin and status = 'active'`;
    expect(ids).toHaveLength(row!.n);
  });
});

describe('owner adds a person and they set a password', () => {
  it('creates a firm-less sales account, emails a one-use link, and the link works once', async () => {
    const email = `new-rep-${uniq()}@sales.test`;
    const r = await call('POST', '/admin/sales-team/staff', {
      token: ownerToken,
      body: { name: 'Priya Rep', email: email.toUpperCase(), role: 'rep', phone: '+91 98765 43210', city: 'Chennai', languages: ['ta', 'en'] },
    });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(r.json).toMatchObject({ name: 'Priya Rep', email, role: 'rep', status: 'invited', city: 'Chennai', languages: ['ta', 'en'], invite: { emailed: true, link: null } });
    const [u] = await sql()<any[]>`
      select u.firm_id, u.is_superadmin, u.role, u.role_id, u.sales_role, u.status::text as status, s.invite_nonce, s.invited_by_id, s.password_set_at
        from users u join sales_staff s on s.user_id = u.id where u.id = ${r.json.id}::uuid`;
    expect(u).toMatchObject({ firm_id: null, is_superadmin: false, role: 'Sales', role_id: null, sales_role: 'rep', status: 'active', invited_by_id: owner.id, password_set_at: null });
    expect(u.invite_nonce).toBeTruthy();
    const mail = sent.emails.find((m) => m.to === email)!;
    expect(mail.body).toContain('https://difai.example/sales/set-password?token=');
    const token = inviteTokenFrom(mail.body);

    // The random first password does not work.
    expect((await call('POST', '/auth/sales/sign-in', { body: { email, password: 'Anything-1!' } })).status).toBe(401);
    // The invite link is not a session.
    expect((await call('GET', '/me', { token })).status).toBe(401);
    // A weak password is refused before the link is used.
    expect((await call('POST', '/auth/sales/set-password', { body: { token, password: 'short' } })).status).toBe(400);

    const ok = await call('POST', '/auth/sales/set-password', { body: { token, password: PASSWORD } });
    expect(ok.status, JSON.stringify(ok.json)).toBe(200);
    expect(ok.json).toEqual({ ok: true, email });
    const again = await call('POST', '/auth/sales/set-password', { body: { token, password: 'Other-pass-2!' } });
    expect(again.status).toBe(400);
    expect(again.json.code).toBe('invite_invalid');

    const list = await call('GET', '/admin/sales-team/staff', { token: ownerToken });
    expect(list.json.find((m: any) => m.id === r.json.id)).toMatchObject({ status: 'active', mfaEnrolled: false });
    expect(list.json.find((m: any) => m.id === r.json.id).passwordSetAt).toBeTruthy();

    // Staff need two-step login from the first sign-in (not exempt): set-up, no token for /sales yet.
    const signIn = await call('POST', '/auth/sales/sign-in', { body: { email, password: PASSWORD } });
    expect(signIn.status).toBe(200);
    expect(signIn.json.mfaSetupRequired ?? signIn.json.mustEnrollMfa).toBeTruthy();
    expect((await call('GET', '/sales/notifications', { token: signIn.json.token })).json.code).toBe('mfa_setup_required');

    const [audit] = await sql()<{ n: number }[]>`select count(*)::int as n from audit_log where action = 'sales.staff.create' and target_id = ${r.json.id}`;
    expect(audit!.n).toBe(1);
  });

  it('refuses an email any account already uses', async () => {
    const r = await call('POST', '/admin/sales-team/staff', { token: ownerToken, body: { name: 'Dup', email: customer.email, role: 'rep' } });
    expect(r.status).toBe(409);
    expect(r.json.code).toBe('email_in_use');
  });

  it('refuses an expired link, a wrong nonce, a link signed as a session, and an older link after a resend', async () => {
    const email = `link-${uniq()}@sales.test`;
    const r = await call('POST', '/admin/sales-team/staff', { token: ownerToken, body: { name: 'Link Rep', email, role: 'rep' } });
    expect(r.status).toBe(201);
    const id = r.json.id as string;
    const first = inviteTokenFrom(sent.emails.at(-1)!.body);
    const [staffRow] = await sql()<{ invite_nonce: string }[]>`select invite_nonce from sales_staff where user_id = ${id}::uuid`;
    const nonce = staffRow!.invite_nonce;

    const expired = jwt.sign({ purpose: 'sales-invite', sub: id, nonce, exp: Math.floor(Date.now() / 1000) - 60 }, `${env.JWT_SECRET}:sales-invite`);
    const e = await call('POST', '/auth/sales/set-password', { body: { token: expired, password: PASSWORD } });
    expect([e.status, e.json.code]).toEqual([400, 'invite_expired']);

    const wrong = await call('POST', '/auth/sales/set-password', { body: { token: issueInviteToken(id, 'not-the-nonce'), password: PASSWORD } });
    expect([wrong.status, wrong.json.code]).toEqual([400, 'invite_invalid']);

    const asSession = jwt.sign({ purpose: 'sales-invite', sub: id, nonce }, env.JWT_SECRET, { expiresIn: '1h' });
    const s = await call('POST', '/auth/sales/set-password', { body: { token: asSession, password: PASSWORD } });
    expect([s.status, s.json.code]).toEqual([400, 'invite_invalid']);

    const resend = await call('POST', `/admin/sales-team/staff/${id}/invite`, { token: ownerToken });
    expect(resend.status).toBe(200);
    expect(resend.json.invite.emailed).toBe(true);
    const second = inviteTokenFrom(sent.emails.at(-1)!.body);
    expect((await call('POST', '/auth/sales/set-password', { body: { token: first, password: PASSWORD } })).json.code).toBe('invite_invalid');
    expect((await call('POST', '/auth/sales/set-password', { body: { token: second, password: PASSWORD } })).status).toBe(200);
  });

  it('without SMTP the owner gets the link to share', async () => {
    (env as { hasSmtp: boolean }).hasSmtp = false;
    try {
      const r = await call('POST', '/admin/sales-team/staff', { token: ownerToken, body: { name: 'No Mail', email: `nomail-${uniq()}@sales.test`, role: 'manager' } });
      expect(r.status).toBe(201);
      expect(r.json.invite.emailed).toBe(false);
      expect(r.json.invite.link).toContain('https://difai.example/sales/set-password?token=');
      expect(sent.emails).toHaveLength(0);
      // Not a manager in use yet (no password): remove again so later tests control who the managers are.
      expect((await call('DELETE', `/admin/sales-team/staff/${r.json.id}`, { token: ownerToken })).status).toBe(200);
    } finally {
      (env as { hasSmtp: boolean }).hasSmtp = true;
    }
  });
});

describe('who can sign in where', () => {
  it('a staff account signs in only at /sales and reaches only /api/sales', async () => {
    const rep = await seedStaff('rep');
    const app = await call('POST', '/auth/sign-in', { body: { email: rep.email, password: PASSWORD } });
    expect(app.status).toBe(401);
    expect(app.json.code).toBe('use_sales_login');
    const token = await salesToken(rep.email);
    expect((await call('GET', '/sales/notifications', { token })).status).toBe(200);
    for (const path of ['/cases', '/admin/sales-team/staff', '/admin/sales/meta', '/drafts']) {
      const r = await call('GET', path, { token });
      expect([path, r.status, r.json?.code]).toEqual([path, 403, 'sales_only']);
    }
    expect((await call('GET', '/me', { token })).status).toBe(200);
  });

  it('salesSignIn refuses a customer account with the wrong-password answer', async () => {
    const r = await call('POST', '/auth/sales/sign-in', { body: { email: customer.email, password: 'Customer-pass-1!' } });
    expect(r.status).toBe(401);
    expect(r.json.code).not.toBe('use_sales_login');
  });

  it('two-step login: the token from the code step still carries the sales role', async () => {
    const rep = await seedStaff('rep', { exempt: false });
    const start = await mfaService.enrollStart(rep.id);
    await mfaService.enrollConfirm(rep.id, start.challengeId, authenticator.generate(start.secret));
    const r = await call('POST', '/auth/sales/sign-in', { body: { email: rep.email, password: PASSWORD } });
    expect(r.json.mfaRequired).toBe(true);
    const v = await call('POST', '/me/mfa/verify-challenge', { body: { challengeId: r.json.challengeId, code: authenticator.generate(start.secret) } });
    expect(v.status, JSON.stringify(v.json)).toBe(200);
    expect((jwt.decode(v.json.token) as { salesRole?: string }).salesRole).toBe('rep');
    expect((await call('GET', '/sales/notifications', { token: v.json.token })).status).toBe(200);
    expect((await call('GET', '/cases', { token: v.json.token })).json.code).toBe('sales_only');
  });

  it('forgot password works for a sales account (code by email)', async () => {
    const rep = await seedStaff('rep');
    await sql()`update sales_staff set password_set_at = null, invite_nonce = 'pending' where user_id = ${rep.id}::uuid`;
    const start = await call('POST', '/auth/password/forgot', { body: { email: rep.email } });
    expect(start.status, JSON.stringify(start.json)).toBe(200);
    const mail = sent.emails.find((m) => m.to === rep.email);
    expect(mail, 'a code email').toBeTruthy();
    const code = /\b(\d{6})\b/.exec(mail!.body)![1]!;
    const reset = await call('POST', '/auth/password/reset', { body: { challengeId: start.json.challengeId, code, password: 'Fresh-pass-9!' } });
    expect(reset.status, JSON.stringify(reset.json)).toBe(200);
    await salesToken(rep.email, 'Fresh-pass-9!');
    const [s] = await sql()<any[]>`select password_set_at, invite_nonce from sales_staff where user_id = ${rep.id}::uuid`;
    expect(s.password_set_at).toBeTruthy();
    expect(s.invite_nonce).toBeNull();
  });
});

describe('pause, edit, remove', () => {
  it('pause locks the person out at once; resume lets them back', async () => {
    const rep = await seedStaff('rep');
    const token = await salesToken(rep.email);
    expect((await call('GET', '/sales/notifications', { token })).status).toBe(200);
    const p = await call('POST', `/admin/sales-team/staff/${rep.id}/pause`, { token: ownerToken });
    expect(p.json.status).toBe('paused');
    const refused = await call('GET', '/sales/notifications', { token });
    expect([refused.status, refused.json.code]).toEqual([401, 'account_inactive']);
    expect((await call('POST', '/auth/sales/sign-in', { body: { email: rep.email, password: PASSWORD } })).status).toBe(401);
    const back = await call('POST', `/admin/sales-team/staff/${rep.id}/resume`, { token: ownerToken });
    expect(back.json.status).toBe('active');
    expect((await call('GET', '/sales/notifications', { token })).status).toBe(200);
  });

  it('edits a person; a role change applies at once; a superadmin cannot be edited here', async () => {
    const rep = await seedStaff('rep');
    const token = await salesToken(rep.email);
    const r = await call('PATCH', `/admin/sales-team/staff/${rep.id}`, { token: ownerToken, body: { role: 'manager', city: 'Madurai', available: false, languages: ['TA'] } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json).toMatchObject({ role: 'manager', city: 'Madurai', available: false, languages: ['ta'] });
    const me = await call('GET', '/me', { token });
    expect(me.status).toBe(200);
    expect((await call('PATCH', `/admin/sales-team/staff/${owner.id}`, { token: ownerToken, body: { role: 'rep' } })).status).toBe(404);
    expect((await call('PATCH', `/admin/sales-team/staff/${rep.id}`, { token: ownerToken, body: { isSuperadmin: true } })).status).toBe(400);
    // Back to rep, so the manager tests below decide who the managers are.
    await call('PATCH', `/admin/sales-team/staff/${rep.id}`, { token: ownerToken, body: { role: 'rep' } });
  });

  it('remove moves open leads, tasks and meetings to the manager, keeps won deals, writes history, and locks the account', async () => {
    const manager = await seedStaff('manager', { name: 'Meera Manager' });
    const rep = await seedStaff('rep', { name: 'Ravi Rep' });
    const token = await salesToken(rep.email);
    const open1 = await lead({ assigned_to_id: rep.id, stage: 'CONTACTED', assigned_at: new Date(), accept_due_at: new Date(Date.now() + 600_000) });
    const open2 = await lead({ assigned_to_id: rep.id, stage: 'DEMO_BOOKED', assigned_at: new Date(), accepted_at: new Date() });
    const won = await lead({ assigned_to_id: rep.id, stage: 'WON' });
    const lost = await lead({ assigned_to_id: rep.id, stage: 'LOST' });
    await sql()`insert into crm_tasks (lead_id, assigned_to_id, title, due_at) values (${open1.id}::uuid, ${rep.id}::uuid, 'Call', now() + interval '1 hour')`;
    await sql()`insert into crm_tasks (lead_id, assigned_to_id, title, due_at, done) values (${won.id}::uuid, ${rep.id}::uuid, 'Done task', now(), true)`;
    const startsAt = new Date(Date.now() + 86_400_000);
    await sql()`insert into crm_meetings (lead_id, assigned_to_id, mode, starts_at) values (${open2.id}::uuid, ${rep.id}::uuid, 'VIDEO', ${startsAt})`;

    const preview = await call('GET', `/admin/sales-team/staff/${rep.id}/removal`, { token: ownerToken });
    expect(preview.json).toEqual({ leadsMoved: 2, tasksMoved: 1, meetingsMoved: 1, movedToId: manager.id, movedToName: 'Meera Manager' });

    const r = await call('DELETE', `/admin/sales-team/staff/${rep.id}`, { token: ownerToken });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json).toEqual({ leadsMoved: 2, tasksMoved: 1, meetingsMoved: 1, movedToId: manager.id });

    const leads = await sql()<any[]>`select id, assigned_to_id, accepted_at, accept_due_at from crm_leads where id = any(${[open1.id, open2.id, won.id, lost.id]}::uuid[])`;
    const by = Object.fromEntries(leads.map((l) => [l.id, l]));
    expect(by[open1.id].assigned_to_id).toBe(manager.id);
    expect(by[open1.id].accept_due_at).toBeNull();
    expect(by[open2.id].assigned_to_id).toBe(manager.id);
    expect(by[won.id].assigned_to_id).toBe(rep.id);
    expect(by[lost.id].assigned_to_id).toBe(rep.id);
    const hist = await sql()<any[]>`select lead_id, from_user_id, to_user_id, by_user_id, reason from crm_lead_assignments where from_user_id = ${rep.id}::uuid`;
    expect(hist).toHaveLength(2);
    expect(hist.every((h) => h.reason === 'staff_removed' && h.to_user_id === manager.id && h.by_user_id === owner.id)).toBe(true);
    const acts = await sql()<any[]>`select title from crm_activities where lead_id = ${open1.id}::uuid`;
    expect(acts.map((a) => a.title)).toContain('Moved to Meera Manager: Ravi Rep left the sales team');
    expect((await sql()<any[]>`select assigned_to_id from crm_tasks where lead_id = ${open1.id}::uuid`)[0].assigned_to_id).toBe(manager.id);
    expect((await sql()<any[]>`select assigned_to_id from crm_tasks where lead_id = ${won.id}::uuid`)[0].assigned_to_id).toBe(rep.id);
    expect((await sql()<any[]>`select assigned_to_id from crm_meetings where lead_id = ${open2.id}::uuid`)[0].assigned_to_id).toBe(manager.id);

    // Locked out: the old token and a new sign-in.
    const old = await call('GET', '/sales/notifications', { token });
    expect(old.status).toBe(401);
    expect((await call('POST', '/auth/sales/sign-in', { body: { email: rep.email, password: PASSWORD } })).status).toBe(401);
    // The manager was told.
    const [note] = await sql()<any[]>`select title, kind from crm_notifications where user_id = ${manager.id}::uuid order by created_at desc limit 1`;
    expect(note).toMatchObject({ kind: 'info', title: "Ravi Rep's open work is now yours" });
    // Removed people are listed only with all=1, and cannot be changed again.
    expect((await call('GET', '/admin/sales-team/staff', { token: ownerToken })).json.some((m: any) => m.id === rep.id)).toBe(false);
    expect((await call('GET', '/admin/sales-team/staff?all=1', { token: ownerToken })).json.find((m: any) => m.id === rep.id).status).toBe('removed');
    expect((await call('DELETE', `/admin/sales-team/staff/${rep.id}`, { token: ownerToken })).status).toBe(404);
    expect((await call('POST', `/admin/sales-team/staff/${rep.id}/resume`, { token: ownerToken })).status).toBe(409);

    // Not offered for new leads any more; the manager and the owner are.
    const team = (await meta()).team.map((t) => t.id);
    expect(team).toEqual(expect.arrayContaining([manager.id, owner.id]));
    expect(team).not.toContain(rep.id);
    // Remove the manager too: the leads go to Unassigned.
    const m = await call('DELETE', `/admin/sales-team/staff/${manager.id}`, { token: ownerToken });
    expect(m.json).toMatchObject({ leadsMoved: 2, movedToId: null });
    expect((await sql()<any[]>`select assigned_to_id from crm_leads where id = ${open1.id}::uuid`)[0].assigned_to_id).toBeNull();
    expect((await sql()<any[]>`select to_user_id from crm_lead_assignments where lead_id = ${open1.id}::uuid and from_user_id = ${manager.id}::uuid`)[0].to_user_id).toBeNull();
  });

  it('settings: read, write, refuse out of range, audit', async () => {
    const D = { matchCityLanguage: true, morningEmail: true };
    expect((await call('GET', '/admin/sales-team/settings', { token: ownerToken })).json).toEqual({ roundRobin: false, acceptMinutes: 10, ...D });
    const w = await call('PUT', '/admin/sales-team/settings', { token: ownerToken, body: { roundRobin: true, acceptMinutes: 15 } });
    expect(w.json).toEqual({ roundRobin: true, acceptMinutes: 15, ...D });
    // Phase 2: a field left out keeps its value.
    const p = await call('PUT', '/admin/sales-team/settings', { token: ownerToken, body: { morningEmail: false } });
    expect(p.json).toEqual({ roundRobin: true, acceptMinutes: 15, matchCityLanguage: true, morningEmail: false });
    await call('PUT', '/admin/sales-team/settings', { token: ownerToken, body: { morningEmail: true } });
    expect((await call('PUT', '/admin/sales-team/settings', { token: ownerToken, body: { roundRobin: true, acceptMinutes: 3 } })).status).toBe(400);
    expect((await call('GET', '/admin/sales-team/settings', { token: ownerToken })).json.acceptMinutes).toBe(15);
    await call('PUT', '/admin/sales-team/settings', { token: ownerToken, body: { roundRobin: false, acceptMinutes: 10 } });
    const [a] = await sql()<{ n: number }[]>`select count(*)::int as n from audit_log where action = 'sales.settings.update'`;
    expect(a!.n).toBeGreaterThanOrEqual(2);
  });

  it('a staff session cannot manage staff', async () => {
    const manager = await seedStaff('manager');
    const token = await salesToken(manager.email);
    expect((await call('GET', '/admin/sales-team/staff', { token })).status).toBe(403);
    await call('DELETE', `/admin/sales-team/staff/${manager.id}`, { token: ownerToken });
  });
});

describe('alerts', () => {
  it('alertSales writes a row, pops up live, pushes a /sales link and emails an assignment', async () => {
    const rep = await seedStaff('rep');
    const l = await lead({ assigned_to_id: rep.id });
    await alertSales([rep.id, rep.id, owner.id], { kind: 'assigned', title: 'New lead for you', body: 'Accept in 10 minutes', leadId: l.id, ackRequired: true });
    const rows = await sql()<any[]>`select user_id, kind, ack_required, meeting_id, read from crm_notifications where lead_id = ${l.id}::uuid order by user_id`;
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.kind === 'assigned' && r.ack_required === true && r.meeting_id === null && r.read === false)).toBe(true);
    await vi.waitFor(() => expect(sent.pushes).toHaveLength(2));
    expect(sent.pushes.find((p) => p.userId === rep.id)!.msg.url).toBe(`/sales/leads/${l.id}`);
    expect(sent.pushes.find((p) => p.userId === owner.id)!.msg.url).toBe(`/admin/sales?lead=${l.id}`);
    await vi.waitFor(() => expect(sent.emails).toHaveLength(2));
    expect(sent.emails.find((m) => m.to === rep.email)!.body).toContain(`https://difai.example/sales/leads/${l.id}`);
    expect(sent.emails.find((m) => m.to === owner.email)!.body).toContain(`https://difai.example/admin/sales?lead=${l.id}`);

    sent.emails.length = 0;
    await alertSales([rep.id], { kind: 'meeting_soon', title: 'Meeting in 15 minutes', leadId: l.id });
    await vi.waitFor(() => expect(sent.pushes).toHaveLength(3));
    expect(sent.emails).toHaveLength(0);
  });

  it('a paused person gets nothing; a bad id never throws', async () => {
    const rep = await seedStaff('rep');
    await sql()`update users set status = 'suspended' where id = ${rep.id}::uuid`;
    await alertSales([rep.id], { kind: 'assigned', title: 'x' });
    await expect(alertSales(['not-a-uuid'], { kind: 'info', title: 'x' })).resolves.toBeUndefined();
    expect((await sql()<any[]>`select 1 from crm_notifications where user_id = ${rep.id}::uuid`)).toHaveLength(0);
  });

  it('salesManagerIds: the active managers, not removed or paused ones', async () => {
    const m1 = await seedStaff('manager');
    const m2 = await seedStaff('manager');
    const m3 = await seedStaff('manager');
    await sql()`update users set status = 'suspended' where id = ${m2.id}::uuid`;
    await sql()`update sales_staff set removed_at = now() where user_id = ${m3.id}::uuid`;
    const ids = await salesManagerIds();
    expect(ids).toContain(m1.id);
    expect(ids).not.toContain(m2.id);
    expect(ids).not.toContain(m3.id);
    expect(ids).not.toContain(owner.id);
    await sql()`update sales_staff set removed_at = now() where user_id = ${m1.id}::uuid`;
    dropLiveUserCache();
  });

  it('notifications are per person: list, unread, read one, read all', async () => {
    const a = await seedStaff('rep');
    const b = await seedStaff('rep');
    const ta = await salesToken(a.email);
    const tb = await salesToken(b.email);
    await alertSales([a.id], { kind: 'info', title: 'For A 1' });
    await alertSales([a.id], { kind: 'task_overdue', title: 'For A 2' });
    await alertSales([b.id], { kind: 'info', title: 'For B' });
    const la = await call('GET', '/sales/notifications', { token: ta });
    expect(la.json.map((n: any) => n.title)).toEqual(['For A 2', 'For A 1']);
    expect(la.json[0]).toMatchObject({ kind: 'task_overdue', read: false, ackRequired: false, ackedAt: null, leadId: null, meetingId: null });
    const bId = (await call('GET', '/sales/notifications', { token: tb })).json[0].id;
    expect((await call('POST', `/sales/notifications/${bId}/read`, { token: ta })).status).toBe(404);
    expect((await call('POST', `/sales/notifications/${la.json[1].id}/read`, { token: ta })).status).toBe(200);
    expect((await call('GET', '/sales/notifications?unread=1', { token: ta })).json.map((n: any) => n.title)).toEqual(['For A 2']);
    expect((await call('POST', '/sales/notifications/read-all', { token: ta })).json).toEqual({ ok: true, updated: 1 });
    expect((await call('GET', '/sales/notifications?unread=1', { token: ta })).json).toEqual([]);
    expect((await call('GET', '/sales/notifications?unread=1', { token: tb })).json).toHaveLength(1);
    expect((await call('POST', '/sales/notifications/not-a-uuid/read', { token: ta })).status).toBe(400);
  });

  it('the stream delivers an alert to its owner only', async () => {
    const a = await seedStaff('rep');
    const b = await seedStaff('rep');
    const ta = await salesToken(a.email);
    const ctl = new AbortController();
    const res = await fetch(`${base}/api/sales/stream`, { headers: { authorization: `Bearer ${ta}` }, signal: ctl.signal });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    let buf = '';
    const until = async (re: RegExp) => {
      const deadline = Date.now() + 10_000;
      while (!re.test(buf)) {
        if (Date.now() > deadline) throw new Error(`stream timeout; got: ${buf}`);
        const { value, done } = await reader.read();
        if (done) throw new Error('stream closed');
        buf += dec.decode(value, { stream: true });
      }
    };
    try {
      await until(/: ready/);
      await vi.waitFor(() => expect(salesRealtime.streamsFor(a.id)).toBe(1));
      await alertSales([b.id], { kind: 'info', title: 'Not for A' });
      await alertSales([a.id], { kind: 'assigned', title: 'Lead for A', ackRequired: true });
      await until(/event: alert\ndata: .*\n\n/);
      const data = JSON.parse(/event: alert\ndata: (.*)\n\n/.exec(buf)![1]!);
      expect(data).toMatchObject({ type: 'alert', alert: { kind: 'assigned', title: 'Lead for A', ackRequired: true, read: false } });
      expect(buf).not.toContain('Not for A');
    } finally {
      ctl.abort();
      await reader.cancel().catch(() => undefined);
    }
    // A customer has no stream.
    const c = await call('POST', '/auth/sign-in', { body: { email: customer.email, password: 'Customer-pass-1!' } });
    expect((await call('GET', '/sales/stream', { token: c.json.token })).status).toBe(403);
  });

  it('pipeline alerts (notifyUsers) reach staff on /sales and the owner on /admin, by push and email', async () => {
    const rep = await seedStaff('rep');
    const l = await lead({ assigned_to_id: rep.id });
    await notifyUsers([rep.id, owner.id], { title: 'Call back', body: 'Asked for a call', leadId: l.id });
    const rows = await sql()<any[]>`select user_id, kind from crm_notifications where lead_id = ${l.id}::uuid`;
    expect(rows).toHaveLength(2);
    await vi.waitFor(() => expect(sent.emails).toHaveLength(2));
    expect(sent.emails.find((m) => m.to === rep.email)!.body).toContain(`/sales/leads/${l.id}`);
    expect(sent.emails.find((m) => m.to === owner.email)!.body).toContain(`/admin/sales?lead=${l.id}`);
    await vi.waitFor(() => expect(sent.pushes.map((p) => p.msg.url).sort()).toEqual([`/admin/sales?lead=${l.id}`, `/sales/leads/${l.id}`].sort()));
  });

  it('a WhatsApp reply alerts the assignee with the time left in the window (once per 30 min while unread)', async () => {
    const rep = await seedStaff('rep');
    const l = await lead({ assigned_to_id: rep.id, message_opt_in: true });
    const wa = l.phone.replace(/\D/g, '');
    const event = (body: string) => ({ event: 'message.received', data: { message_id: `wamid.in.${uniq()}`, contact: { wa_id: wa, name: l.name }, message: { body } } });
    await handleWasiEvent(event('Can you call me about DifAi?'));
    await vi.waitFor(async () => {
      expect(await sql()<any[]>`select 1 from crm_notifications where user_id = ${rep.id}::uuid and kind = 'lead_replied'`).toHaveLength(1);
    });
    const [n] = await sql()<any[]>`select title, body from crm_notifications where user_id = ${rep.id}::uuid and kind = 'lead_replied'`;
    expect(n.title).toBe(`${l.name} replied on WhatsApp`);
    expect(n.body).toContain('"Can you call me about DifAi?"');
    expect(n.body).toMatch(/Free reply until .* \(23 h 5\d min left\)|\(24 h 0 min left\)/);
    await handleWasiEvent(event('Hello again about DifAi'));
    await new Promise((r) => setTimeout(r, 500));
    expect(await sql()<any[]>`select 1 from crm_notifications where user_id = ${rep.id}::uuid and kind = 'lead_replied'`).toHaveLength(1);
    expect(replyWindowText(new Date(Date.now() - 25 * 3_600_000))).toBe('The 24-hour free reply window has closed.');
  });

  it('a reply on an unassigned lead goes to the managers (here: the owner)', async () => {
    dropLiveUserCache();
    const l = await lead({ message_opt_in: true });
    const wa = l.phone.replace(/\D/g, '');
    await handleWasiEvent({ event: 'message.received', data: { message_id: `wamid.in.${uniq()}`, contact: { wa_id: wa, name: l.name }, message: { body: 'Price for DifAi?' } } } as never);
    await vi.waitFor(async () => {
      const rows = await sql()<any[]>`select user_id from crm_notifications where lead_id = ${l.id}::uuid and kind = 'lead_replied'`;
      expect(rows.map((r) => r.user_id)).toEqual(await salesManagerIds());
    });
  });
});
