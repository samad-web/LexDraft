import { Router } from 'express';
import { z } from 'zod';
import { expensesService } from '../services/expenses.service';
import { firmIdForUser } from '../services/tenant';
import { validate, uuidParam } from '../middleware/validate';
import { withAudit } from '../middleware/audit';
import { requireFeature } from '../services/permissions.service';

const Input = z.object({
  expenseNo: z.string().min(1),
  date: z.string(),
  description: z.string().min(1),
  category: z.string().min(1),
  caseLabel: z.string().default(''),
  amountInr: z.number().int().nonnegative(),
  status: z.enum(['pending', 'approved', 'billed']).default('pending'),
  reimbursable: z.boolean().default(false),
  billable: z.boolean().default(true),
});

// Edit: any subset of the create fields, with no defaults, so a field that
// is left out keeps its stored value.
const UpdateInput = z
  .object({
    expenseNo: z.string().trim().min(1),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a YYYY-MM-DD date'),
    description: z.string().trim().min(1),
    category: z.string().trim().min(1),
    caseLabel: z.string(),
    amountInr: z.number().int().nonnegative(),
    status: z.enum(['pending', 'approved', 'billed']),
    reimbursable: z.boolean(),
    billable: z.boolean(),
  })
  .partial();

export const expensesRouter: Router = Router();

expensesRouter.get('/', requireFeature('billing.view'), async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    res.json({ items: await expensesService.list(firmId) });
  } catch (err) {
    next(err);
  }
});

expensesRouter.post(
  '/',
  requireFeature('billing.expense'),
  validate({ body: Input }),
  withAudit({ action: 'expense.create', targetType: 'expense' }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      res.status(201).json(await expensesService.create(req.body, firmId));
    } catch (err) {
      next(err);
    }
  },
);

expensesRouter.patch(
  '/:id',
  requireFeature('billing.expense'),
  validate({ params: uuidParam, body: UpdateInput }),
  withAudit({ action: 'expense.update', targetType: 'expense' }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      const { id } = req.params as { id: string };
      const updated = await expensesService.update(id, req.body, firmId);
      if (!updated) {
        res.status(404).json({ error: 'Expense not found' });
        return;
      }
      res.json(updated);
    } catch (err) {
      next(err);
    }
  },
);

expensesRouter.delete(
  '/:id',
  requireFeature('billing.expense'),
  validate({ params: uuidParam }),
  withAudit({ action: 'expense.delete', targetType: 'expense' }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      const { id } = req.params as { id: string };
      const ok = await expensesService.remove(id, firmId);
      if (!ok) {
        res.status(404).json({ error: 'Expense not found' });
        return;
      }
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  },
);
