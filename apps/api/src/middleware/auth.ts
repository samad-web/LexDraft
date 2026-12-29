import type { NextFunction, Request, Response } from 'express';
import { authService } from '../services/auth.service';
import { isUuid } from '../services/tenant';
import { env } from '../env';
import { superadminService } from '../services/superadmin.service';
import { liveUser } from '../services/live-user.service';
import { runAsSystem, runAsViewer } from '../services/case-access';

export interface ActAs {
  adminId: string;
  adminEmail: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
        role: string;
        isSuperadmin: boolean;
        /** Present when the session is an admin impersonating a tenant user. */
        actAs?: ActAs;
        /** Unix seconds when this session last proved an MFA code. Absent
         *  when the user signed in without going through the MFA gate
         *  (either MFA isn't enrolled or hasn't been verified yet for this
         *  token). `requireMfa` middleware reads this. */
        mfaVerifiedAt?: number;
      };
    }
  }
}

/** Roles that mandate MFA-verified sessions for `requireMfa`-gated routes. */
const ROLES_REQUIRING_MFA: ReadonlySet<string> = new Set(['Firm Admin']);

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.header('authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    res.status(401).json({ error: 'Missing bearer token' });
    return;
  }
  try {
    const claims = authService.verify(token);
    // When the app is DB-backed, user ids are Postgres uuids. A token whose
    // `sub` isn't a uuid is a stale session from the in-memory demo store (the
    // DB was wired up after the token was issued) — every tenant query would
    // 500 on the `::uuid` cast. Reject it as an expired session so the client
    // clears its token and re-authenticates cleanly, rather than seeing
    // "Couldn't load matter" 500s across the app.
    if (env.hasDatabase && !isUuid(claims.sub)) {
      res.status(401).json({ error: 'Invalid or expired token' });
      return;
    }
    req.user = {
      id: claims.sub,
      email: claims.email,
      role: claims.role,
      isSuperadmin: claims.isSuperadmin,
      ...(claims.actAs ? { actAs: claims.actAs } : {}),
      ...(typeof claims.mfaVerifiedAt === 'number' ? { mfaVerifiedAt: claims.mfaVerifiedAt } : {}),
    };
    // The rest of the request runs as this user, so every case-linked read
    // applies the case visibility rule (services/case-access.ts).
    const viewerId = claims.sub;
    if (!env.hasDatabase) {
      runAsViewer(viewerId, next);
      return;
    }
    // phase3: a suspended / deactivated / removed account is out at once (not
    // when its token expires), and a role change applies at once. If the
    // database can't answer, the token is trusted as before.
    const user = req.user;
    liveUser(claims.sub).then((live) => {
      if (!live || !live.active) {
        res.status(401).json({ error: 'Your access to DifAi has been turned off. Contact your firm admin.', code: 'account_inactive' });
        return;
      }
      user.role = live.role;
      runAsViewer(viewerId, next);
    }, () => runAsViewer(viewerId, next));
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}

export function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.header('authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme === 'Bearer' && token) {
    try {
      const claims = authService.verify(token);
      req.user = {
        id: claims.sub,
        email: claims.email,
        role: claims.role,
        isSuperadmin: claims.isSuperadmin,
        ...(claims.actAs ? { actAs: claims.actAs } : {}),
        ...(typeof claims.mfaVerifiedAt === 'number' ? { mfaVerifiedAt: claims.mfaVerifiedAt } : {}),
      };
    } catch {
      // ignore - leave req.user undefined
    }
  }
  if (req.user) runAsViewer(req.user.id, next);
  else next();
}

/** Gate for /api/admin/* routes. Must run AFTER requireAuth.
 *  An impersonation session (actAs claim present) is explicitly NOT allowed
 *  to hit admin routes - admins must end their impersonation first.
 *  The token's isSuperadmin claim is not enough: it survives a revoke until
 *  the token expires, so the database is re-checked (cached 60 s; admin-v3-team.md).
 *  If the database can't answer, the answer is 503, never the claim. */
export async function requireSuperadmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  if (req.user.actAs) {
    res.status(403).json({ error: 'End impersonation before accessing admin routes' });
    return;
  }
  if (!req.user.isSuperadmin) {
    res.status(403).json({ error: 'Superadmin access required' });
    return;
  }
  if (env.hasDatabase) {
    let ok: boolean;
    try {
      ok = await superadminService.isActiveSuperadmin(req.user.id);
    } catch {
      res.status(503).json({ error: 'Could not confirm admin access. Try again in a moment.' });
      return;
    }
    if (!ok) {
      res.status(403).json({ error: 'Superadmin access required' });
      return;
    }
  }
  // The platform console reads across firms: no per-firm case visibility.
  runAsSystem(next);
}

/**
 * Gate routes that require a MFA-verified session for users whose role
 * mandates MFA (spec §10 - Firm Admin + superadmin).
 *
 * Must run AFTER `requireAuth`. Users whose role does NOT require MFA
 * pass through unconditionally - this middleware is a no-op for them.
 *
 * Currently exported but not wired to any router; the orchestrator will
 * attach it to sensitive admin routes in a follow-up. Two upgrade paths:
 *   - "session staleness": reject if `mfaVerifiedAt` is older than, say,
 *     24h. Not implemented here; add by comparing against Date.now().
 *   - "step-up MFA on per-action basis": let routes opt in via a param,
 *     not relevant yet.
 */
export function requireMfa(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const mustMfa = req.user.isSuperadmin || ROLES_REQUIRING_MFA.has(req.user.role);
  if (!mustMfa) {
    next();
    return;
  }
  if (typeof req.user.mfaVerifiedAt !== 'number') {
    res.status(403).json({
      error: 'MFA verification required',
      code: 'mfa_verification_required',
    });
    return;
  }
  next();
}
