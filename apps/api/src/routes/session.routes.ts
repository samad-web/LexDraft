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
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../env';

export const sessionRouter = Router();

/** Claims carried over to the fresh token: the same identity, nothing new. */
export function renewedClaims(user: NonNullable<Express.Request['user']>): Record<string, unknown> {
  return {
    sub: user.id,
    email: user.email,
    role: user.role, // requireAuth has already replaced it with the live role
    isSuperadmin: user.isSuperadmin, // /admin re-checks the database anyway
    ...(typeof user.mfaVerifiedAt === 'number' ? { mfaVerifiedAt: user.mfaVerifiedAt } : {}),
  };
}

sessionRouter.post('/renew', (req, res) => {
  const user = req.user;
  if (!user) { res.status(401).json({ error: 'Authentication required' }); return; }
  if (user.actAs) { res.status(403).json({ error: 'An impersonation session is not renewed', code: 'impersonation' }); return; }
  const token = jwt.sign(renewedClaims(user), env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
  res.json({ token });
});
