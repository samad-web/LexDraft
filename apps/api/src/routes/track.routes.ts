import express, { Router, type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { requireAuth } from '../middleware/auth';
import { env } from '../env';
import { BEACON_MAX_BYTES, HeartbeatSchema, isBot, parseBeacon } from '../lib/track-beacon';
import { authService } from '../services/auth.service';
import { isUuid } from '../services/tenant';
import { webAnalytics } from '../services/web-analytics.service';

/**
 * First-party analytics intake (build-docs/features/admin-analytics.md).
 *
 *   POST /api/t         public beacon (navigator.sendBeacon, text/plain JSON, or fetch). Signed-in
 *                       clients send their usual Authorization: Bearer header with it (the
 *                       app cannot rely on the heartbeat alone): the session is then linked
 *                       to that user, like the heartbeat does. Anonymous beacons still work.
 *   POST /api/t/active  signed-in heartbeat, every ~60 s while the app is in view
 *
 * Mounted in app.ts BEFORE the JSON parser and the /api IP + write limiters:
 * page views must not use up an office's shared request budget, and this
 * router reads its own small bodies. Every answer is 204, straight away, even
 * for junk, bots, rate-limited or failed writes: the client never retries and
 * never sees an error.
 */
export const trackRouter: Router = Router();

const noContent = (_req: Request, res: Response) => { res.status(204).end(); };

/**
 * The signed-in customer behind a beacon, from its optional Bearer header;
 * null when there is none, it does not verify, or it is the owner's own use
 * (superadmin) or an act-as session (the same people the heartbeat leaves out).
 * Only the token is checked (no database read): a beacon only links a session.
 */
export function beaconUserId(req: Request): string | null {
  const [scheme, token] = (req.get('authorization') ?? '').split(' ');
  if (scheme !== 'Bearer' || !token) return null;
  try {
    const c = authService.verify(token);
    if (!c?.sub || c.isSuperadmin || c.actAs) return null;
    if (env.hasDatabase && !isUuid(c.sub)) return null;
    return c.sub;
  } catch {
    return null;
  }
}

/** The browser asked not to be tracked (Global Privacy Control / Do Not Track). */
export const optedOut = (req: Request): boolean => req.get('sec-gpc') === '1' || req.get('dnt') === '1';

// Per IP: generous (an office of advocates shares one address), and silent when hit.
const beaconLimiter = rateLimit({ windowMs: 5 * 60_000, limit: 600, standardHeaders: false, legacyHeaders: false, handler: noContent });
// Per user: one heartbeat a minute is expected; a few tabs at once stay well under.
const heartbeatLimiter = rateLimit({
  windowMs: 60_000, limit: 12, standardHeaders: false, legacyHeaders: false, handler: noContent,
  keyGenerator: (req) => req.user?.id ?? `ip:${req.ip}`,
});

trackRouter.post('/',
  beaconLimiter,
  express.text({ type: () => true, limit: BEACON_MAX_BYTES }),
  (req, res) => {
    res.status(204).end();
    const ua = req.get('user-agent');
    if (optedOut(req) || isBot(ua)) return;
    const beacon = parseBeacon(req.body);
    if (beacon) void webAnalytics.beacon(beacon, ua, beaconUserId(req));
  });

trackRouter.post('/active',
  requireAuth,
  heartbeatLimiter,
  express.json({ limit: BEACON_MAX_BYTES }),
  (req, res) => {
    res.status(204).end();
    const user = req.user!;
    // The owner's own use and act-as sessions are not customer activity.
    if (user.isSuperadmin || user.actAs) return;
    const body = HeartbeatSchema.safeParse(req.body);
    if (body.success) void webAnalytics.heartbeat(user.id, body.data, req.get('user-agent'));
  });

// Too big, unreadable JSON, anything else: still 204.
trackRouter.use((_err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (!res.headersSent) res.status(204).end();
});
