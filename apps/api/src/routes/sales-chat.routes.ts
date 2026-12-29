import { Router } from 'express';
import { rejectNonUuidParams } from '../middleware/validate';
import { salesOn } from './sales-kit';

/**
 * Sales team Phase 2: chat (build-docs/features/sales-team.md, migration 0172).
 * Mounted inside salesRouter (sales.routes.ts), so it sits behind requireAuth +
 * requireSalesAccess and every handler gets the Viewer. Scope on the server:
 * a rep only ever sees their own work. Contract: packages/types/src/sales-team.ts.
 */
export const salesChatRouter: Router = Router();
rejectNonUuidParams(salesChatRouter, 'id');
export const on = salesOn(salesChatRouter);
