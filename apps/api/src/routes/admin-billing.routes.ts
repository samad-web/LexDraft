import { Router } from 'express';
import { z } from 'zod';
import { rejectNonUuidParams } from '../middleware/validate';
import { adminBillingService } from '../services/admin-billing.service';

/**
 * Superadmin billing ledger (razorpay-billing.md, "Admin billing page").
 * Mounted at /admin/billing/ledger behind requireAuth + requireSuperadmin in
 * routes/index.ts; no auth of its own. Read-only.
 */
export const adminBillingRouter: Router = Router();
rejectNonUuidParams(adminBillingRouter, 'id');

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD');
const LedgerQuery = z.object({
  status: z.enum(['all', 'paid', 'failed', 'review', 'checkout', 'signup', 'ended', 'free']).optional(),
  plan: z.string().trim().regex(/^[a-z0-9_]{1,40}$/).optional(),
  from: Day.optional(),
  to: Day.optional(),
  q: z.string().trim().max(120).optional(),
  before: z.string().max(80).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
  internal: z.literal('show').optional(),
}).strict();

// Billing events, newest first, with totals for the filtered range.
adminBillingRouter.get('/', async (req, res, next) => {
  try { res.json(await adminBillingService.activity(LedgerQuery.parse(req.query))); } catch (err) { next(err); }
});

// GST invoices, newest first, same filters.
adminBillingRouter.get('/invoices', async (req, res, next) => {
  try { res.json(await adminBillingService.invoices(LedgerQuery.omit({ status: true }).parse(req.query))); } catch (err) { next(err); }
});

// One firm's billing life, oldest first.
adminBillingRouter.get('/firms/:id', async (req, res, next) => {
  try { res.json(await adminBillingService.firmTimeline(String(req.params.id))); } catch (err) { next(err); }
});
