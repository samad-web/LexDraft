import { Router } from 'express';
import { z } from 'zod';
import { BadRequestError } from '../lib/errors';
import { rejectNonUuidParams } from '../middleware/validate';
import { preferences, salesNumbers, setPreferences } from '../services/sales-team/numbers';
import { salesOn } from './sales-kit';

/**
 * Sales team Phase 2: numbers (build-docs/features/sales-team.md, migration 0172).
 * Mounted inside salesRouter (sales.routes.ts), so it sits behind requireAuth +
 * requireSalesAccess and every handler gets the Viewer. Scope on the server:
 * a rep only ever sees their own work. Contract: packages/types/src/sales-team.ts.
 *
 * GET   /numbers?from=YYYY-MM-DD&to=YYYY-MM-DD&userId=   SalesNumbers (definitions in services/sales-team/numbers.ts).
 *       A rep gets only themselves: another person's userId answers 404.
 * GET   /me/preferences     SalesPreferences (superadmins: morningEmail false).
 * PATCH /me/preferences     { morningEmail: boolean } (superadmins: 400).
 */
export const salesNumbersRouter: Router = Router();
rejectNonUuidParams(salesNumbersRouter, 'id');
export const on = salesOn(salesNumbersRouter);

const Query = z.object({
  from: z.string().max(20).optional(),
  to: z.string().max(20).optional(),
  userId: z.string().uuid().optional(),
}).strip();

on('get', '/numbers', (req, v) => {
  const q = Query.safeParse(req.query);
  if (!q.success) throw new BadRequestError('Check the dates and the person.', { code: 'bad_query' });
  return salesNumbers(v, q.data);
});

on('get', '/me/preferences', (_req, v) => preferences(v));
on('patch', '/me/preferences', (req, v) =>
  setPreferences(v, z.object({ morningEmail: z.boolean() }).strict().parse(req.body)));
