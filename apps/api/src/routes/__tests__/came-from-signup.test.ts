import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../../middleware/rateLimit', async (orig) => {
  const real = await orig<typeof import('../../middleware/rateLimit')>();
  const pass = (_req: unknown, _res: unknown, next: () => void) => next();
  return { ...real, signUpLimiter: pass, signInLimiter: pass, otpSendLimiter: pass };
});
import express from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { authRouter } from '../auth.routes';
import { errorHandler } from '../../middleware/error';

// features/came-from.md: the sign-up endpoints accept cameFrom, and a malformed
// one never turns a sign-up away (the bad sign-up token is what fails: 401).

let server: Server;
let base = '';
beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use('/auth', authRouter);
  app.use(errorHandler);
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

const status = async (path: string, body: unknown) =>
  (await fetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).status;

const token = 'x'.repeat(40);
const emailComplete = { signupToken: token, challengeId: '00000000-0000-4000-8000-000000000000', code: '123456', password: 'Longenough1!', acceptTerms: true };
const googleSignUp = { signupToken: token, password: 'Longenough1!', role: 'solo', acceptTerms: true };

describe('sign-up endpoints and cameFrom', () => {
  const values = [
    { ref: 'www.google.com', landing: '/pricing', firstSeen: '2026-12-16T10:00:00.000Z', utm_source: 'whatsapp' },
    'google',
    ['x'],
    { unknownKey: { nested: true }, ref: 'https://bad/url' },
    null,
  ];
  for (const cameFrom of values) {
    it(`accepts cameFrom ${JSON.stringify(cameFrom)}`, async () => {
      expect(await status('/auth/google/sign-up', { ...googleSignUp, cameFrom })).toBe(401);
      expect(await status('/auth/signup/email/complete', { ...emailComplete, cameFrom })).toBe(401);
    });
  }

  it('other unknown keys are still refused (schemas stay strict)', async () => {
    expect(await status('/auth/google/sign-up', { ...googleSignUp, sneaky: 1 })).toBe(400);
  });
});
