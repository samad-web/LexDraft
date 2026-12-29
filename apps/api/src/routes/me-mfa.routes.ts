/**
 * /api/me/mfa/* - two-step login (TOTP): set-up, codes, and turning it off.
 *
 * Mounted in routes/index.ts BEFORE `/me` and with no auth middleware of its
 * own: `verify-challenge` is anonymous (the client holds a sign-in challenge
 * but no token yet); every other endpoint sits behind `requireAuth`, applied
 * below.
 *
 * Endpoints:
 *   POST   /verify-challenge     (anonymous) sign-in challenge + code -> { token, user }
 *   POST   /enroll/start         start set-up, return secret + QR
 *   POST   /enroll/confirm       finish set-up, return backup codes + a token with mfaVerifiedAt
 *   POST   /verify               enter a code in this session -> fresh token with mfaVerifiedAt
 *   POST   /backup-codes         new backup codes (old ones stop working)
 *   GET    /status               { enrolled, required, state, graceEndsAt, ... }
 *   DELETE /                     turn it off
 *
 * Changing an existing set-up (enroll/start when already set up, new backup
 * codes, turning it off) needs a session that entered a code in this sign-in:
 * otherwise 403 mfa_verification_required, and the web asks for the code.
 */

import { Router, type Request } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth';
import { authService } from '../services/auth.service';
import { mfaService } from '../services/mfa.service';
import { sessionVerifiedFor } from '../services/mfa-policy.service';
import { auditService } from '../services/audit.service';
import { db } from '../db/client';
import { mfaChallengeLimiter } from '../middleware/rateLimit';
import { ForbiddenError, UnauthorizedError, NotFoundError, UnprocessableEntityError } from '../lib/errors';
import type { MfaVerifyResponse } from '../types/mfa.types';

const ConfirmBody = z.object({
  challengeId: z.string().uuid(),
  code: z.string().min(4).max(16),
});

const VerifyBody = z.object({
  code: z.string().min(4).max(32),
});

const VerifyChallengeBody = z.object({
  challengeId: z.string().uuid(),
  code: z.string().min(4).max(32),
});

export const meMfaRouter: Router = Router();

/**
 * Exchange the sign-in challengeId (returned by every sign-in method when
 * the account has two-step login) + a code for a full session token.
 * ANONYMOUS: the challengeId stands in for "I proved my password / Google
 * account to this server in the last 5 minutes". Rate-limited like sign-in,
 * and the challenge itself dies after 5 wrong codes.
 */
meMfaRouter.post('/verify-challenge', mfaChallengeLimiter, async (req, res, next) => {
  try {
    const body = VerifyChallengeBody.parse(req.body);
    const userId = await mfaService.consumeSignInChallenge(body.challengeId, body.code);
    const user = await authService.getById(userId);
    if (!user) throw new NotFoundError('User not found');
    const token = authService.issueTokenWithMfa(user);
    const response: MfaVerifyResponse = { token, user };
    res.json(response);
  } catch (err) { next(err); }
});

// Everything below needs a signed-in (and still active) account.
meMfaRouter.use(requireAuth);

async function enrolledAt(userId: string): Promise<Date | null> {
  const sql = db();
  if (!sql) return null;
  const [row] = await sql<Array<{ mfa_enrolled_at: Date | null; totp_secret: string | null }>>`
    select mfa_enrolled_at, totp_secret from users where id = ${userId}::uuid limit 1`;
  return row?.totp_secret ? row.mfa_enrolled_at : null;
}

/** Changing an existing set-up needs a code entered in this sign-in. */
async function assertVerifiedIfEnrolled(req: Request): Promise<void> {
  const at = await enrolledAt(req.user!.id);
  if (!at) return;
  if (!sessionVerifiedFor(req.user, at)) {
    throw new ForbiddenError('Enter the code from your authenticator app first.', { code: 'mfa_verification_required' });
  }
}

meMfaRouter.post('/enroll/start', async (req, res, next) => {
  try {
    const userId = req.user?.id;
    if (!userId) throw new UnauthorizedError();
    await assertVerifiedIfEnrolled(req);
    const out = await mfaService.enrollStart(userId);
    res.json(out);
  } catch (err) { next(err); }
});

meMfaRouter.post('/enroll/confirm', async (req, res, next) => {
  try {
    const userId = req.user?.id;
    if (!userId) throw new UnauthorizedError();
    const body = ConfirmBody.parse(req.body);
    const out = await mfaService.enrollConfirm(userId, body.challengeId, body.code);
    // The user just proved a code: hand back a token that says so, so admin
    // features work at once without asking again.
    const user = await authService.getById(userId);
    res.json(user ? { ...out, token: authService.issueTokenWithMfa(user) } : out);
  } catch (err) { next(err); }
});

/**
 * Enter a code (or a backup code) in the CURRENT session. On success return
 * a fresh JWT carrying `mfaVerifiedAt`; the client replaces its bearer.
 * A wrong code is a 422, never a 401 (the web signs out on 401).
 */
meMfaRouter.post('/verify', mfaChallengeLimiter, async (req, res, next) => {
  try {
    const userId = req.user?.id;
    if (!userId) throw new UnauthorizedError();
    const body = VerifyBody.parse(req.body);

    const ok = await mfaService.verifyTotp(userId, body.code);
    if (!ok) throw new UnprocessableEntityError('That code is not right. Check your authenticator app and try again.', { code: 'mfa_code_invalid' });

    const user = await authService.getById(userId);
    if (!user) throw new NotFoundError('User not found');

    const token = authService.issueTokenWithMfa(user);
    const response: MfaVerifyResponse = { token };
    res.json(response);
  } catch (err) { next(err); }
});

meMfaRouter.post('/backup-codes', async (req, res, next) => {
  try {
    const userId = req.user?.id;
    if (!userId) throw new UnauthorizedError();
    await assertVerifiedIfEnrolled(req);
    res.json(await mfaService.regenerateBackupCodes(userId));
  } catch (err) { next(err); }
});

meMfaRouter.get('/status', async (req, res, next) => {
  try {
    const userId = req.user?.id;
    if (!userId) throw new UnauthorizedError();
    res.json(await mfaService.mfaStatus(userId));
  } catch (err) { next(err); }
});

/**
 * Turn two-step login off for yourself (needs a code entered in this
 * sign-in). Someone who lost their phone and backup codes cannot do this:
 * a DifAi superadmin resets it from /admin (POST /admin/users/:id/mfa/reset)
 * or root runs src/scripts/mfa-reset.ts on the server.
 */
meMfaRouter.delete('/', async (req, res, next) => {
  try {
    const userId = req.user?.id;
    if (!userId) throw new UnauthorizedError();
    await assertVerifiedIfEnrolled(req);
    await mfaService.disableForUser(userId);
    await auditService.write({
      actorUserId: userId,
      actorEmail: req.user!.email,
      action: 'user.mfa.disable',
      targetType: 'user',
      targetId: userId,
    });
    res.status(204).end();
  } catch (err) { next(err); }
});
