import { Router } from 'express';

/**
 * Sales dashboard API (build-docs/features/sales-team.md, migration 0170).
 * Mounted at /api/sales behind requireAuth + requireSalesAccess
 * (routes/index.ts), so every handler can call salesViewerOf(req).
 *
 * Scoping is done on the server, never by the client: a rep only ever sees
 * and changes leads, meetings and tasks assigned to them (another lead's id
 * answers 404); managers and superadmins ('owner') see the whole team.
 * Owner-only things (templates, rules, flows, send mode, delete, export)
 * stay in /admin/sales and are not here.
 *
 * Contract: packages/types/src/sales-team.ts.
 */
export const salesRouter: Router = Router();
