/**
 * GET /admin/command-center (build-docs/features/admin-command-center.md).
 * Superadmin only. Mounted in routes/index.ts behind requireAuth +
 * requireSuperadmin like the other /admin routers; the router checks again
 * itself so it can never be mounted open by mistake.
 */
import { Router } from 'express';
import { requireSuperadmin } from '../middleware/auth';
import { adminCommandService } from '../services/admin-command.service';

export const adminCommandRouter: Router = Router();
adminCommandRouter.use(requireSuperadmin);

adminCommandRouter.get('/', async (_req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json(await adminCommandService.overview());
  } catch (err) { next(err); }
});
