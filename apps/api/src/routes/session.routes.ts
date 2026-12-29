// session-renew (2026-12-29): an advocate who keeps using DifAi stays signed in.
//
// Sessions are 7-day JWTs (JWT_EXPIRES_IN) and there was no renewal, so even a
// daily user was signed out every 7 days — and a session that ran out while the
// phone was offline in court deleted the notes written there. The app now asks
// for a fresh token (same claims, new 7 days) when its token is over 12 hours
// old. 7 days without opening DifAi online still ends the session.
//
// requireAuth runs first: an expired token, or an account the firm turned off,
// gets the usual 401. Admin impersonation tokens (30 min) are never renewed.
//
// Limits (review 2026-12-29): renewal never stretches one sign-in past
// RENEW_MAX_AGE_S (then the token runs out within 7 days and the advocate signs
// in again), and it never issues a token when the account check can't run.
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../env';
import { liveUser } from '../services/live-user.service';

/** One sign-in lasts at most this long through renewals (30 days). */
export const RENEW_MAX_AGE_S = 30 * 86400;

export const sessionRouter = Router();

/** Claims carried over to the fresh token: the same identity, nothing new. */
export function renewedClaims(user: NonNullable<Express.Request['user']>): Record<string, unknown> {
  return {
    sub: user.id,
    email: user.email,
    role: user.role, // requireAuth has already replaced it with the live role
    isSuperadmin: user.isSuperadmin, // /admin re-checks the database anyway
    ...(typeof user.mfaVerifiedAt === 'number' ? { mfaVerifiedAt: user.mfaVerifiedAt } : {}),
    ...(typeof user.authTime === 'number' ? { authTime: user.authTime } : {}),
  };
}

sessionRouter.post('/renew', async (req, res) => {
  const user = req.user;
  if (!user) { res.status(401).json({ error: 'Authentication required', code: 'session_expired' }); return; }
  if (user.actAs) { res.status(403).json({ error: 'An impersonation session is not renewed', code: 'impersonation' }); return; }
  // The admin console keeps its fixed 7 days (more power, less reason to stretch it).
  if (user.isSuperadmin) { res.status(403).json({ error: 'Admin sessions are not renewed', code: 'superadmin' }); return; }
  const now = Math.floor(Date.now() / 1000);
  if (typeof user.authTime !== 'number' || now - user.authTime > RENEW_MAX_AGE_S) {
    res.status(403).json({ error: 'Sign in again to keep using DifAi', code: 'renew_limit' });
    return;
  }
  if (env.hasDatabase) {
    // requireAuth lets a request through when the database can't answer; a
    // fresh token is never issued on that basis.
    try {
      const live = await liveUser(user.id);
      if (!live || !live.active) {
        res.status(401).json({ error: 'Your access to DifAi has been turned off. Contact your firm admin.', code: 'account_inactive' });
        return;
      }
    } catch {
      res.status(503).json({ error: 'Try again in a minute', code: 'renew_unavailable' });
      return;
    }
  }
  const token = jwt.sign(renewedClaims(user), env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
  res.json({ token });
});
