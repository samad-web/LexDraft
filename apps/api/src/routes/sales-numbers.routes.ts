import { Router } from 'express';
import { rejectNonUuidParams } from '../middleware/validate';
import { salesOn } from './sales-kit';

/**
 * Sales team Phase 2: numbers (build-docs/features/sales-team.md, migration 0172).
 * Mounted inside salesRouter (sales.routes.ts), so it sits behind requireAuth +
 * requireSalesAccess and every handler gets the Viewer. Scope on the server:
 * a rep only ever sees their own work. Contract: packages/types/src/sales-team.ts.
 */
export const salesNumbersRouter: Router = Router();
rejectNonUuidParams(salesNumbersRouter, 'id');
export const on = salesOn(salesNumbersRouter);
