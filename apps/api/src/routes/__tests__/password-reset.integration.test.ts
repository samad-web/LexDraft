/**
 * Forgot password by email link (build-docs/features/forgot-password-email.md),
 * real Postgres + real HTTP routes. Email sending is stubbed and captured.
 */
import { vi } from 'vitest';

const mail = vi.hoisted(() => ({ sent: [] as Array<{ to: string; purpose?: string; subject: string; body: string; html?: string }> }));
vi.mock('../../services/email.service', () => ({
  emailService: { send: async (m: (typeof mail.sent)[number]) => { mail.sent.push(m); return true; } },
}));
vi.mock('../../lib/email-check', async (orig) => ({ ...(await orig<object>()), assertDeliverableEmail: async () => undefined }));
// The per-IP limiters (10 sends / hour, unchanged) would trip across this file's
// many requests from one IP; the per-ACCOUNT limit is what these tests check.
vi.mock('../../middleware/rateLimit', async (orig) => {
  const pass = (_req: unknown, _res: unknown, next: () => void) => next();
  return { ...(await orig<object>()), otpSendLimiter: pass, signInLimiter: pass };
});

import crypto from 'node:crypto';
import express from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { authRouter } from '../auth.routes';
import { errorHandler } from '../../middleware/error';
import { authService } from '../../services/auth.service';

const sql = () => getIntegrationSql();
let server: Server;
let base = '';

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use('/auth', authRouter);
  app.use(errorHandler);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));
beforeEach(() => { mail.sent.length = 0; });

const post = async (path: string, body: unknown) => {
  const r = await fetch(`${base}/auth${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => ({})) as Record<string, unknown> };
};

let n = 0;
/** A password account with no WhatsApp number (like a console-made client). */
async function account(over: { superadmin?: boolean; status?: string } = {}) {
  n += 1;
  const email = `reset-${Date.now()}-${n}@integration.test`;
  const auth = await authService.signUp({ email, password: 'Old-pass-123', name: 'Asha Rao', role: 'solo' });
  await sql()`update users set phone = null, phone_verified_at = null,
    is_superadmin = ${!!over.superadmin}, status = ${over.status ?? 'active'} where id = ${auth.user.id}::uuid`;
  return { id: auth.user.id, email };
}
const hashOf = async (id: string) => (await sql()<{ password_hash: string }[]>`select password_hash from users where id = ${id}::uuid`)[0]!.password_hash;
/** The token inside the emailed link. */
const tokenOf = (i = 0) => /\/auth\/reset\?token=([A-Za-z0-9_-]{43})/.exec(mail.sent[i]!.body)![1]!;

describe('forgot password by email link', () => {
  it('AC1: known email (no WhatsApp needed) gets one reset email to that address; only the hash is stored', async () => {
    const a = await account();
    const r = await post('/password/forgot', { email: a.email.toUpperCase() });
    expect(r).toEqual({ status: 200, body: { ok: true } });
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]).toMatchObject({ to: a.email, purpose: 'password_reset', subject: 'Reset your DifAi password' });
    expect(mail.sent[0]!.html).toContain('/auth/reset?token=');
    const token = tokenOf();
    const [row] = await sql()<{ token_hash: string; ttl_min: number }[]>`
      select token_hash, extract(epoch from (expires_at - created_at)) / 60 as ttl_min from password_reset_tokens where user_id = ${a.id}::uuid`;
    expect(row!.token_hash).toBe(crypto.createHash('sha256').update(token).digest('hex'));
    expect(row!.token_hash).not.toContain(token);
    expect(Math.round(Number(row!.ttl_min))).toBe(30);
  });

  it('AC1: link + strong password changes the password; old fails, new signs in', async () => {
    const a = await account();
    await post('/password/forgot', { email: a.email });
    const r = await post('/password/reset', { token: tokenOf(), password: 'New-pass-456!' });
    expect(r).toEqual({ status: 200, body: { ok: true } });
    expect((await post('/sign-in', { email: a.email, password: 'Old-pass-123' })).status).toBe(401);
    expect((await post('/sign-in', { email: a.email, password: 'New-pass-456!' })).status).toBe(200);
  });

  it('AC2: unknown email, superadmin, suspended -> same reply, nothing sent', async () => {
    const admin = await account({ superadmin: true });
    const suspended = await account({ status: 'suspended' });
    for (const email of ['nobody@integration.test', admin.email, suspended.email]) {
      expect(await post('/password/forgot', { email }), email).toEqual({ status: 200, body: { ok: true } });
    }
    expect(mail.sent).toEqual([]);
  });

  it('AC3: used, expired, superseded, tampered or made-up links are refused; the password stays', async () => {
    const a = await account();
    const before = await hashOf(a.id);
    const refused = async (token: string) => {
      const r = await post('/password/reset', { token, password: 'New-pass-456!' });
      expect(r.status, token).toBe(400);
      expect(String(r.body.message ?? r.body.error)).toMatch(/expired|not valid/i);
    };
    // made-up and malformed
    await refused(crypto.randomBytes(32).toString('base64url'));
    await refused('short');
    // superseded by a newer link
    await post('/password/forgot', { email: a.email });
    await post('/password/forgot', { email: a.email });
    await refused(tokenOf(0));
    // expired
    await sql()`update password_reset_tokens set expires_at = now() - interval '1 minute' where user_id = ${a.id}::uuid and used_at is null`;
    await refused(tokenOf(1));
    expect(await hashOf(a.id)).toBe(before);
    // a fresh link works once, then never again
    await post('/password/forgot', { email: a.email });
    const t = tokenOf(2);
    expect((await post('/password/reset', { token: t, password: 'New-pass-456!' })).status).toBe(200);
    await refused(t);
  });

  it('AC3: a link for an account suspended after it was sent does not reset the password', async () => {
    const a = await account();
    const before = await hashOf(a.id);
    await post('/password/forgot', { email: a.email });
    await sql()`update users set status = 'suspended' where id = ${a.id}::uuid`;
    expect((await post('/password/reset', { token: tokenOf(), password: 'New-pass-456!' })).status).toBe(400);
    expect(await hashOf(a.id)).toBe(before);
  });

  it('edge: at most 3 links an hour per account (4th request sends nothing, same reply)', async () => {
    const a = await account();
    for (let i = 0; i < 4; i++) expect((await post('/password/forgot', { email: a.email })).status).toBe(200);
    expect(mail.sent).toHaveLength(3);
  });

  it('AC5-server: weak password is refused and the link stays usable', async () => {
    const a = await account();
    const before = await hashOf(a.id);
    await post('/password/forgot', { email: a.email });
    expect((await post('/password/reset', { token: tokenOf(), password: 'weakpass' })).status).toBe(400);
    expect(await hashOf(a.id)).toBe(before);
    expect((await post('/password/reset', { token: tokenOf(), password: 'New-pass-456!' })).status).toBe(200);
  });

  it('old WhatsApp-code body is refused (no code path left)', async () => {
    const r = await post('/password/reset', { challengeId: crypto.randomUUID(), code: '123456', password: 'New-pass-456!' });
    expect(r.status).toBe(400);
  });
});
