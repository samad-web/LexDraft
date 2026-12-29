import { Router } from 'express';
import { rejectNonUuidParams } from '../middleware/validate';
import { salesViewerOf } from '../middleware/auth';
import { NotFoundError } from '../lib/errors';
import { listAlerts, markAlertRead, markAllAlertsRead } from '../services/sales-team/alerts';
import { salesRealtime } from '../services/sales-team/realtime';

/**
 * The sales dashboard's pop-ups (build-docs/features/sales-team.md). Mounted
 * behind requireAuth + requireSalesAccess in routes/index.ts, before /sales:
 *
 *   GET  /api/sales/notifications?unread=1   the caller's own alerts, newest first (50)
 *   POST /api/sales/notifications/:id/read
 *   POST /api/sales/notifications/read-all
 *   GET  /api/sales/stream                   SSE (fetch with the bearer header)
 *
 * Accept / Return of an 'assigned' alert is POST /api/sales/leads/:id/accept|return.
 */
export const salesNotificationsRouter: Router = Router();
rejectNonUuidParams(salesNotificationsRouter, 'id');

salesNotificationsRouter.get('/', async (req, res, next) => {
  try {
    const unread = req.query.unread === '1' || req.query.unread === 'true';
    res.json(await listAlerts(salesViewerOf(req).id, { unread }));
  } catch (err) { next(err); }
});

salesNotificationsRouter.post('/read-all', async (req, res, next) => {
  try {
    res.json({ ok: true, updated: await markAllAlertsRead(salesViewerOf(req).id) });
  } catch (err) { next(err); }
});

salesNotificationsRouter.post('/:id/read', async (req, res, next) => {
  try {
    if (!(await markAlertRead(salesViewerOf(req).id, String(req.params.id)))) throw new NotFoundError('Alert not found');
    res.json({ ok: true });
  } catch (err) { next(err); }
});

export const salesStreamRouter: Router = Router();

salesStreamRouter.get('/', (req, res) => {
  const detach = salesRealtime.attach(salesViewerOf(req).id, res);
  req.on('close', detach);
});
