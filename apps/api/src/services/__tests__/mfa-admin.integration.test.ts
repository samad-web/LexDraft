/* eslint-disable @typescript-eslint/no-explicit-any -- loose JSON in an HTTP test */
/**
 * Two-step login is required for admins (review item 18, migration 0153).
 *
 * Runs through the real /api router (same mount order as production, which
 * matters: /me/mfa must answer the anonymous verify-challenge before /me's
 * requireAuth sees it).
 *
 *  - a non-admin is never asked;
 *  - an admin in the 14 days: everything works, sign-in says by when;
 *  - an admin after the 14 days without set-up: 403 mfa_setup_required on
 *    admin routes only; set-up still works and unlocks them;
 *  - an admin with two-step login: admin routes refused until a code is
 *    entered in this sign-in (by any sign-in method), then allowed;
 *  - backup codes: single use, typed with or without dashes, new set;
 *  - a superadmin reset (audit-logged); MFA_EXEMPT_EMAILS.
 */

import { vi } from 'vitest';

vi.mock('../../lib/email-check', async (orig) => ({ ...(await orig<object>()), assertDeliverableEmail: async () => undefined }));
// "cred:<sub>:<email>" stands in for a Google ID token.
vi.mock('../../lib/google-id-token', () => ({
  verifyGoogleIdToken: async (c: string) => {
    const [, sub, email] = c.split(':');
    return { sub, email, name: 'Google User', emailVerified: true };
  },
}));

import express from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { authenticator } from 'otplib';
import { env } from '../../env';
import { apiRouter } from '../../routes';
import { errorHandler } from '../../middleware/error';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser, type SeededUser } from '../../__tests__/integration-fixtures';
import { invalidatePermissionsCache } from '../permissions.service';
import { mfaService } from '../mfa.service';

authenticator.options = { window: 1, step: 30 };
// The in-memory Postgres used by the integration run mixes up queries sent in
// parallel on separate connections (the console stats run several at once).
process.env['DB_POOL_MAX'] = process.env['DB_POOL_MAX'] || '1';

let server: Server;
let base = '';

async function call(method: string, path: string, opts: { token?: string; body?: unknown } = {}) {
  const res = await fetch(`${base}/api${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const text = await res.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, json };
}

async function signIn(u: SeededUser) {
  return call('POST', '/auth/sign-in', { body: { email: u.email, password: u.password } });
}

async function tokenOf(u: SeededUser): Promise<string> {
  const r = await signIn(u);
  expect(r.status).toBe(200);
  expect(r.json.token).toBeTruthy();
  return r.json.token as string;
}

/** Set up two-step login for `u` through the service; returns the secret + codes. */
async function enrol(u: SeededUser): Promise<{ secret: string; backupCodes: string[] }> {
  const start = await mfaService.enrollStart(u.id);
  const confirm = await mfaService.enrollConfirm(u.id, start.challengeId, authenticator.generate(start.secret));
  return { secret: start.secret, backupCodes: confirm.backupCodes };
}

async function requiredSince(userId: string): Promise<Date | null> {
  const [row] = await getIntegrationSql()<Array<{ mfa_required_since: Date | null }>>`
    select mfa_required_since from users where id = ${userId}::uuid`;
  return row?.mfa_required_since ?? null;
}

async function setRequiredSince(userId: string, daysAgo: number): Promise<void> {
  await getIntegrationSql()`
    update users set mfa_required_since = now() - make_interval(days => ${daysAgo})
    where id = ${userId}::uuid`;
}

let seq = 0;
async function firmWith() {
  const firm = await seedFirm(`MFA Admin ${Date.now()}-${++seq}`, 'Firm');
  await getIntegrationSql()`update firms set plan_status = 'active' where id = ${firm.id}::uuid`;
  const admin = await seedUser(firm.id, { role: 'Firm Admin', systemRole: 'Firm Admin' });
  const assoc = await seedUser(firm.id, { role: 'Associate', systemRole: 'Associate' });
  invalidatePermissionsCache();
  return { firm, admin, assoc };
}

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api', apiRouter);
  app.use(errorHandler);
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  (env as { mfaExemptEmails: string[] }).mfaExemptEmails = [];
  await new Promise<void>((r) => server.close(() => r()));
});

describe('a non-admin', () => {
  it('is never asked, and no 14 days start', async () => {
    const { assoc } = await firmWith();
    const r = await signIn(assoc);
    expect(r.status).toBe(200);
    expect(r.json.token).toBeTruthy();
    expect(r.json.mfaRequired).toBeUndefined();
    expect(r.json.mustEnrollMfa).toBeUndefined();
    expect(r.json.mfaSetupBy).toBeUndefined();

    const status = await call('GET', '/me/mfa/status', { token: r.json.token });
    expect(status.status).toBe(200);
    expect(status.json).toMatchObject({ enrolled: false, required: false, state: 'not_required', graceEndsAt: null });
    expect(await requiredSince(assoc.id)).toBeNull();

    // Ordinary work and their own account work as before.
    expect((await call('GET', '/cases', { token: r.json.token })).status).toBe(200);
    expect((await call('GET', '/me', { token: r.json.token })).status).toBe(200);
    // An admin route is refused for the old reason (no admin feature), not for two-step login.
    const users = await call('GET', '/firm/users', { token: r.json.token });
    expect(users.status).toBe(403);
    expect(users.json.code).toBeUndefined();
  });
});

describe('an admin without two-step login', () => {
  it('in the 14 days: everything works and sign-in says by when', async () => {
    const { admin } = await firmWith();
    const before = Date.now();
    const r = await signIn(admin);
    expect(r.status).toBe(200);
    expect(r.json.token).toBeTruthy();
    expect(r.json.mustEnrollMfa).toBe(true);
    expect(r.json.mfaSetupRequired).toBeUndefined();
    const by = new Date(r.json.mfaSetupBy).getTime();
    expect(by).toBeGreaterThanOrEqual(before + 14 * 86_400_000 - 60_000);
    expect(by).toBeLessThanOrEqual(Date.now() + 14 * 86_400_000 + 60_000);
    expect(await requiredSince(admin.id)).not.toBeNull();

    const token = r.json.token as string;
    expect((await call('GET', '/firm/users', { token })).status).toBe(200);
    expect((await call('GET', '/invitations', { token })).status).toBe(200);
    const status = await call('GET', '/me/mfa/status', { token });
    expect(status.json).toMatchObject({ required: true, enrolled: false, state: 'grace' });
    expect(status.json.graceEndsAt).toBe(r.json.mfaSetupBy);

    // Signing in again does not move the date.
    const again = await signIn(admin);
    expect(again.json.mfaSetupBy).toBe(r.json.mfaSetupBy);
  });

  it('after the 14 days: 403 mfa_setup_required on admin routes only; set-up unlocks them', async () => {
    const { admin } = await firmWith();
    await setRequiredSince(admin.id, 15);
    const r = await signIn(admin);
    expect(r.status).toBe(200);
    expect(r.json.mfaSetupRequired).toBe(true);
    const token = r.json.token as string;

    for (const path of ['/firm/users', '/firm/roles', '/firm/audit', '/invitations']) {
      const res = await call('GET', path, { token });
      expect(res.status, path).toBe(403);
      expect(res.json.code, path).toBe('mfa_setup_required');
    }
    // Legal work and their own account keep working.
    expect((await call('GET', '/cases', { token })).status).toBe(200);
    expect((await call('GET', '/me', { token })).status).toBe(200);
    expect((await call('GET', '/me/mfa/status', { token })).json.state).toBe('setup_required');

    // The set-up screen still works and hands back a token that unlocks admin routes.
    const start = await call('POST', '/me/mfa/enroll/start', { token });
    expect(start.status).toBe(200);
    const confirm = await call('POST', '/me/mfa/enroll/confirm', {
      token, body: { challengeId: start.json.challengeId, code: authenticator.generate(start.json.secret) },
    });
    expect(confirm.status).toBe(200);
    expect(confirm.json.backupCodes).toHaveLength(8);
    expect((await call('GET', '/firm/users', { token: confirm.json.token })).status).toBe(200);
    // The old token (no code entered) is not enough now that it is set up.
    expect((await call('GET', '/firm/users', { token })).json.code).toBe('mfa_verification_required');
  });

  it('a wrong set-up code is a 422 (the web signs out on 401)', async () => {
    const { admin } = await firmWith();
    const token = await tokenOf(admin);
    const start = await call('POST', '/me/mfa/enroll/start', { token });
    const bad = await call('POST', '/me/mfa/enroll/confirm', { token, body: { challengeId: start.json.challengeId, code: '000000' } });
    expect(bad.status).toBe(422);
    expect(bad.json.code).toBe('mfa_code_invalid');
  });
});

describe('an admin with two-step login', () => {
  it('admin routes are refused until a code is entered, then allowed', async () => {
    const { admin } = await firmWith();
    const oldToken = await tokenOf(admin); // a session from before set-up
    const { secret } = await enrol(admin);

    const refused = await call('GET', '/firm/users', { token: oldToken });
    expect(refused.status).toBe(403);
    expect(refused.json.code).toBe('mfa_verification_required');
    expect((await call('GET', '/cases', { token: oldToken })).status).toBe(200);

    // Wrong code in the session: 422, the session survives.
    const wrong = await call('POST', '/me/mfa/verify', { token: oldToken, body: { code: '000000' } });
    expect(wrong.status).toBe(422);
    const ok = await call('POST', '/me/mfa/verify', { token: oldToken, body: { code: authenticator.generate(secret) } });
    expect(ok.status).toBe(200);
    expect((await call('GET', '/firm/users', { token: ok.json.token })).status).toBe(200);
  });

  it('password sign-in gives a challenge, no token; the anonymous code step gives the session', async () => {
    const { admin } = await firmWith();
    const { secret } = await enrol(admin);
    const r = await signIn(admin);
    expect(r.status).toBe(200);
    expect(r.json.token).toBeUndefined();
    expect(r.json.user).toBeUndefined();
    expect(r.json).toMatchObject({ mfaRequired: true });
    expect(typeof r.json.challengeId).toBe('string');
    expect(typeof r.json.expiresAt).toBe('string');

    const v = await call('POST', '/me/mfa/verify-challenge', { body: { challengeId: r.json.challengeId, code: authenticator.generate(secret) } });
    expect(v.status).toBe(200);
    expect(v.json.user.id).toBe(admin.id);
    expect((await call('GET', '/firm/users', { token: v.json.token })).status).toBe(200);

    // Single use.
    const replay = await call('POST', '/me/mfa/verify-challenge', { body: { challengeId: r.json.challengeId, code: authenticator.generate(secret) } });
    expect(replay.status).toBe(401);
  });

  it('Google sign-in gets the same challenge', async () => {
    const { admin } = await firmWith();
    await getIntegrationSql()`update users set google_sub = ${`g-${admin.id}`} where id = ${admin.id}::uuid`;
    await enrol(admin);
    const r = await call('POST', '/auth/google', { body: { credential: `cred:g-${admin.id}:${admin.email}` } });
    expect(r.status).toBe(200);
    expect(r.json.mfaRequired).toBe(true);
    expect(r.json.token).toBeUndefined();
  });

  it('a challenge dies after 5 wrong codes', async () => {
    const { admin } = await firmWith();
    const { secret } = await enrol(admin);
    const r = await signIn(admin);
    for (let i = 0; i < 5; i++) {
      const bad = await call('POST', '/me/mfa/verify-challenge', { body: { challengeId: r.json.challengeId, code: '000000' } });
      expect(bad.status).toBe(401);
    }
    const late = await call('POST', '/me/mfa/verify-challenge', { body: { challengeId: r.json.challengeId, code: authenticator.generate(secret) } });
    expect(late.status).toBe(401);
    expect(late.json.code).toBe('mfa_challenge_consumed');
  });

  it('changing or turning it off needs a code entered in this sign-in', async () => {
    const { admin } = await firmWith();
    const oldToken = await tokenOf(admin);
    const { secret } = await enrol(admin);
    expect((await call('DELETE', '/me/mfa', { token: oldToken })).json.code).toBe('mfa_verification_required');
    expect((await call('POST', '/me/mfa/enroll/start', { token: oldToken })).json.code).toBe('mfa_verification_required');
    expect((await call('POST', '/me/mfa/backup-codes', { token: oldToken })).json.code).toBe('mfa_verification_required');
    const v = await call('POST', '/me/mfa/verify', { token: oldToken, body: { code: authenticator.generate(secret) } });
    expect((await call('DELETE', '/me/mfa', { token: v.json.token })).status).toBe(204);
  });
});

describe('backup codes', () => {
  it('work once each, with or without dashes, in any case; a new set replaces the old', async () => {
    const { admin } = await firmWith();
    const { secret, backupCodes } = await enrol(admin);
    expect(backupCodes).toHaveLength(8);

    const [rawRow] = await getIntegrationSql()<Array<{ mfa_backup_codes: string[] }>>`
      select mfa_backup_codes from users where id = ${admin.id}::uuid`;
    // Stored hashed, never in plain text.
    expect(rawRow!.mfa_backup_codes.some((h) => backupCodes.includes(h))).toBe(false);

    const dashed = backupCodes[0]!;
    const plain = backupCodes[1]!.replace(/-/g, '').toLowerCase();
    expect(await mfaService.verifyTotp(admin.id, dashed)).toBe(true);
    expect(await mfaService.verifyTotp(admin.id, dashed)).toBe(false);
    expect(await mfaService.verifyTotp(admin.id, plain)).toBe(true);
    expect(await mfaService.verifyTotp(admin.id, plain)).toBe(false);

    // A backup code works as the sign-in code.
    const r = await signIn(admin);
    const v = await call('POST', '/me/mfa/verify-challenge', { body: { challengeId: r.json.challengeId, code: backupCodes[2]! } });
    expect(v.status).toBe(200);
    expect((await call('GET', '/me/mfa/status', { token: v.json.token })).json.backupCodesLeft).toBe(5);

    const fresh = await call('POST', '/me/mfa/backup-codes', { token: v.json.token });
    expect(fresh.status).toBe(200);
    expect(fresh.json.backupCodes).toHaveLength(8);
    expect(await mfaService.verifyTotp(admin.id, backupCodes[3]!)).toBe(false);
    expect(await mfaService.verifyTotp(admin.id, fresh.json.backupCodes[0])).toBe(true);
    expect(await mfaService.verifyTotp(admin.id, authenticator.generate(secret))).toBe(true);
  });
});

describe('the DifAi superadmin console', () => {
  it('needs two-step login like any admin route, with the same 14 days', async () => {
    const firm = await seedFirm(`MFA SA ${Date.now()}`, 'Firm');
    const sa = await seedUser(firm.id, { isSuperadmin: true, role: 'Firm Admin' });
    const r = await call('POST', '/auth/admin/sign-in', { body: { username: sa.email, password: sa.password } });
    expect(r.status).toBe(200);
    expect(r.json.mustEnrollMfa).toBe(true);
    const token = r.json.token as string;
    expect((await call('GET', '/admin/stats', { token })).status).toBe(200);

    await setRequiredSince(sa.id, 20);
    const locked = await call('GET', '/admin/stats', { token });
    expect(locked.status).toBe(403);
    expect(locked.json.code).toBe('mfa_setup_required');
    expect((await call('GET', '/admin/errors', { token })).json.code).toBe('mfa_setup_required');
    // They can still set it up from their own settings.
    expect((await call('GET', '/me/mfa/status', { token })).status).toBe(200);

    const { secret } = await enrol(sa);
    const c = await call('POST', '/auth/admin/sign-in', { body: { username: sa.email, password: sa.password } });
    expect(c.json.mfaRequired).toBe(true);
    const v = await call('POST', '/me/mfa/verify-challenge', { body: { challengeId: c.json.challengeId, code: authenticator.generate(secret) } });
    expect((await call('GET', '/admin/stats', { token: v.json.token })).status).toBe(200);
  });

  it('a superadmin resets a firm admin\'s two-step login, with an audit entry', async () => {
    const { admin, assoc } = await firmWith();
    await enrol(admin);
    await setRequiredSince(admin.id, 30);

    const firm = await seedFirm(`MFA SA2 ${Date.now()}`, 'Firm');
    const sa = await seedUser(firm.id, { isSuperadmin: true, role: 'Firm Admin' });
    const { secret } = await enrol(sa);
    const c = await call('POST', '/auth/admin/sign-in', { body: { username: sa.email, password: sa.password } });
    const v = await call('POST', '/me/mfa/verify-challenge', { body: { challengeId: c.json.challengeId, code: authenticator.generate(secret) } });
    const saToken = v.json.token as string;

    // Not a superadmin: refused.
    const assocToken = await tokenOf(assoc);
    expect((await call('POST', `/admin/users/${admin.id}/mfa/reset`, { token: assocToken })).status).toBe(403);

    const reset = await call('POST', `/admin/users/${admin.id}/mfa/reset`, { token: saToken });
    expect(reset.status).toBe(200);
    expect(reset.json).toMatchObject({ ok: true, wasEnrolled: true });

    const [audit] = await getIntegrationSql()<Array<{ actor_user_id: string; target_id: string; payload: any }>>`
      select actor_user_id, target_id, payload from audit_log
      where action = 'user.mfa.reset' and target_id = ${admin.id} order by created_at desc limit 1`;
    expect(audit?.actor_user_id).toBe(sa.id);
    expect(audit?.payload?.via ?? JSON.parse(audit?.payload ?? '{}').via).toBe('admin_console');

    // The admin signs in with only their password again and has a fresh 14 days.
    const r = await signIn(admin);
    expect(r.json.token).toBeTruthy();
    expect(r.json.mustEnrollMfa).toBe(true);
    expect(r.json.mfaSetupRequired).toBeUndefined();
    expect((await call('GET', '/firm/users', { token: r.json.token })).status).toBe(200);

    // The admin list shows who has it set up.
    const list = await call('GET', `/admin/users?q=${encodeURIComponent(sa.email)}`, { token: saToken });
    expect(list.status).toBe(200);
  });
});

describe('MFA_EXEMPT_EMAILS', () => {
  it('an exempt admin is never required and gets no banner', async () => {
    const firm = await seedFirm(`MFA Exempt ${Date.now()}`, 'Firm');
    await getIntegrationSql()`update firms set plan_status = 'active' where id = ${firm.id}::uuid`;
    const admin = await seedUser(firm.id, { role: 'Firm Admin', systemRole: 'Firm Admin', email: 'review-demo@example.test' });
    invalidatePermissionsCache();
    (env as { mfaExemptEmails: string[] }).mfaExemptEmails = ['other@example.test', ' Review-Demo@Example.TEST '];
    await setRequiredSince(admin.id, 30);

    const r = await signIn(admin);
    expect(r.status).toBe(200);
    expect(r.json.token).toBeTruthy();
    expect(r.json.mustEnrollMfa).toBeUndefined();
    expect(r.json.mfaSetupBy).toBeUndefined();
    expect((await call('GET', '/firm/users', { token: r.json.token })).status).toBe(200);
    expect((await call('GET', '/me/mfa/status', { token: r.json.token })).json).toMatchObject({ required: false, state: 'not_required' });
    (env as { mfaExemptEmails: string[] }).mfaExemptEmails = [];
  });
});
