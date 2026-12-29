// session-renew: POST /session/renew gives the same identity a fresh 7-day token.
// Mounted behind the real requireAuth (no database in unit tests: the token is
// trusted as before, so the live-user check is covered by middleware tests).
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import express from 'express';
import jwt from 'jsonwebtoken';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { env } from '../../env';
import { requireAuth } from '../../middleware/auth';
import { sessionRouter } from '../session.routes';

let server: Server;
let base = '';
const sub = '6f1c2f4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f';
const sign = (claims: Record<string, unknown>, expiresIn: jwt.SignOptions['expiresIn'] = '7d') =>
  jwt.sign({ sub, email: 'a@example.com', role: 'advocate', isSuperadmin: false, ...claims }, env.JWT_SECRET, { expiresIn });
const renew = (token?: string) =>
  fetch(`${base}/renew`, { method: 'POST', headers: token ? { authorization: `Bearer ${token}` } : {} });

beforeAll(() => {
  const app = express();
  app.use(express.json());
  app.use('/session', requireAuth, sessionRouter);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/session`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

describe('POST /session/renew', () => {
  it('returns a fresh token with the same identity and a new expiry', async () => {
    const old = jwt.sign({ sub, email: 'a@example.com', role: 'advocate', isSuperadmin: false, mfaVerifiedAt: 1700000000, iat: Math.floor(Date.now() / 1000) - 5 * 86400 }, env.JWT_SECRET, { expiresIn: '7d' });
    const res = await renew(old);
    expect(res.status).toBe(200);
    const { token } = (await res.json()) as { token: string };
    const c = jwt.verify(token, env.JWT_SECRET) as jwt.JwtPayload;
    expect(c.sub).toBe(sub);
    expect(c.email).toBe('a@example.com');
    expect(c.mfaVerifiedAt).toBe(1700000000);
    expect(c.exp! - c.iat!).toBeGreaterThan(6 * 86400);
    expect(c.iat!).toBeGreaterThanOrEqual(Math.floor(Date.now() / 1000) - 5);
  });

  it('refuses an expired token and no token (the app signs in again)', async () => {
    expect((await renew(sign({}, -10))).status).toBe(401);
    expect((await renew()).status).toBe(401);
  });

  it('never renews an admin impersonation session', async () => {
    const res = await renew(sign({ actAs: { adminId: 'x', adminEmail: 'admin@example.com' } }, '30m'));
    expect(res.status).toBe(403);
  });
});
