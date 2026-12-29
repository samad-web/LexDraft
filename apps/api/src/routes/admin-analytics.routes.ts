import { Router } from 'express';
import { parsePeriod } from '../lib/analytics-period';
import { adminAnalyticsService } from '../services/admin-analytics.service';
import { webAnalytics } from '../services/web-analytics.service';

/**
 * Traffic + activity analytics for the platform admin, superadmin only
 * (build-docs/features/admin-analytics.md). Mounted at /admin/analytics behind
 * requireAuth + requireSuperadmin in routes/index.ts; no auth of its own.
 *
 *   GET /overview?from&to&compare&channel&platform&device  -> AdminAnalyticsOverview
 *   GET /live                                              -> AdminLiveNow
 */
export const adminAnalyticsRouter: Router = Router();

adminAnalyticsRouter.get('/overview', async (req, res, next) => {
  try {
    // A bad query is a ZodError: the shared error handler answers 400.
    const period = parsePeriod(req.query);
    res.json(await adminAnalyticsService.overview(period));
  } catch (err) { next(err); }
});

adminAnalyticsRouter.get('/live', async (_req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json(await webAnalytics.liveNow());
  } catch (err) { next(err); }
});
