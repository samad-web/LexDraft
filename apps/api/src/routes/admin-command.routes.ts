/**
 * /admin/command-center (build-docs/features/admin-command-center.md).
 * Superadmin only. Mounted in routes/index.ts behind requireAuth +
 * requireSuperadmin like the other /admin routers; the router checks again
 * itself so it can never be mounted open by mistake.
 *
 *   GET  /                 today's to-do, call list, lead counts, sign-up channels
 *   GET  /bucket/:key      one to-do bucket in full (payment_problems | plans_ending), for Billing ?focus=
 *   GET  /meta-ads         the Meta ad spend typed in by hand
 *   PUT  /meta-ads         set it { dailyInr, startedOn, endedOn }
 */
import { Router } from 'express';
import { z } from 'zod';
import { requireSuperadmin } from '../middleware/auth';
import { adminCommandService, FOCUS_BUCKETS } from '../services/admin-command.service';
import { auditService } from '../services/audit.service';

export const adminCommandRouter: Router = Router();
adminCommandRouter.use(requireSuperadmin);

adminCommandRouter.get('/', async (_req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json(await adminCommandService.overview());
  } catch (err) { next(err); }
});

adminCommandRouter.get('/bucket/:key', async (req, res, next) => {
  try {
    const key = z.enum(FOCUS_BUCKETS).safeParse(req.params.key);
    if (!key.success) { res.status(404).json({ error: 'Unknown bucket' }); return; }
    res.set('Cache-Control', 'no-store');
    res.json(await adminCommandService.bucket(key.data));
  } catch (err) { next(err); }
});

const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)), 'Not a real date');
const MetaAdsBody = z.object({
  dailyInr: z.number().int().min(0).max(1_000_000),
  startedOn: IsoDate,
  endedOn: IsoDate.nullable(),
}).strict().refine((b) => !b.endedOn || b.endedOn >= b.startedOn, { message: 'The end date is before the start date', path: ['endedOn'] });

adminCommandRouter.get('/meta-ads', async (_req, res, next) => {
  try { res.json(await adminCommandService.metaAds()); } catch (err) { next(err); }
});

adminCommandRouter.put('/meta-ads', async (req, res, next) => {
  try {
    const parsed = MetaAdsBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid input', details: parsed.error.flatten() });
      return;
    }
    const out = await adminCommandService.setMetaAds(parsed.data, req.user!.id);
    await auditService.write({
      actorUserId: req.user!.id, actorEmail: req.user!.email, action: 'platform.meta_ads.settings',
      targetType: 'platform', targetId: null, payload: parsed.data,
    }).catch(() => undefined);
    res.json(out);
  } catch (err) { next(err); }
});
