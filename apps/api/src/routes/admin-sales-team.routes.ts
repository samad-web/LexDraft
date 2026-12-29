import { Router } from 'express';

/**
 * Owner-only sales staff management (build-docs/features/sales-team.md):
 * add, invite, edit, pause, remove sales staff, and the team settings
 * (round-robin, accept minutes). Mounted at /api/admin/sales-team behind
 * requireAuth + requireSuperadmin (routes/index.ts).
 *
 * Contract: packages/types/src/sales-team.ts.
 */
export const adminSalesTeamRouter: Router = Router();
