import { Router } from 'express';
import { z } from 'zod';
import { invoicesService } from '../services/invoices.service';
import { firmIdForUser } from '../services/tenant';
import { validate, uuidParam } from '../middleware/validate';
import { withAudit } from '../middleware/audit';
import { requireFeature } from '../services/permissions.service';

// 100 crore (₹1,00,00,00,000) - a generous but bounded ceiling for a single
// invoice, well under the Postgres int4 column max (2147483647), to catch
// fat-finger entry errors (e.g. an extra zero or two) before they corrupt
// billing totals/exports.
const MAX_AMOUNT_INR = 1_00_00_00_000;

const ISO_DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a YYYY-MM-DD date');

const Fields = z.object({
  invoiceNo: z.string().trim().min(1),
  client: z.string().trim().min(1),
  amountInr: z.number().int().nonnegative().max(MAX_AMOUNT_INR),
  issuedDate: z.string(),
  dueDate: z.string(),
  status: z.enum(['paid', 'pending', 'overdue']).default('pending'),
  /** The case this invoice bills (migration 0137). Optional; null = none. */
  caseId: z.string().uuid().nullable().optional(),
});

const Input = Fields.refine((data) => data.dueDate >= data.issuedDate, {
  message: 'dueDate must be on or after issuedDate',
  path: ['dueDate'],
});

// Edit: any subset of the create fields. No defaults here, so a field that
// is left out keeps its stored value. The due-vs-issued check runs in the
// service against the merged values.
const UpdateInput = z
  .object({
    invoiceNo: Fields.shape.invoiceNo,
    client: Fields.shape.client,
    amountInr: Fields.shape.amountInr,
    issuedDate: ISO_DATE,
    dueDate: ISO_DATE,
    status: z.enum(['paid', 'pending', 'overdue']),
    caseId: Fields.shape.caseId,
  })
  .partial()
  .refine((d) => !(d.issuedDate && d.dueDate) || d.dueDate >= d.issuedDate, {
    message: 'dueDate must be on or after issuedDate',
    path: ['dueDate'],
  });

const MarkPaidInput = z.object({ paidDate: ISO_DATE.optional() }).default({});

export const invoicesRouter: Router = Router();

invoicesRouter.get('/', requireFeature('billing.view'), async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    res.json({ items: await invoicesService.list(firmId) });
  } catch (err) {
    next(err);
  }
});

invoicesRouter.post(
  '/',
  requireFeature('billing.invoice'),
  validate({ body: Input }),
  withAudit({ action: 'invoice.create', targetType: 'invoice' }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      const created = await invoicesService.create(req.body, firmId);
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  },
);

invoicesRouter.patch(
  '/:id',
  requireFeature('billing.invoice'),
  validate({ params: uuidParam, body: UpdateInput }),
  withAudit({ action: 'invoice.update', targetType: 'invoice' }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      const { id } = req.params as { id: string };
      const updated = await invoicesService.update(id, req.body, firmId);
      if (!updated) {
        res.status(404).json({ error: 'Invoice not found' });
        return;
      }
      res.json(updated);
    } catch (err) {
      next(err);
    }
  },
);

invoicesRouter.post(
  '/:id/mark-paid',
  requireFeature('billing.invoice'),
  validate({ params: uuidParam, body: MarkPaidInput }),
  withAudit({ action: 'invoice.mark_paid', targetType: 'invoice' }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      const { id } = req.params as { id: string };
      const { paidDate } = req.body as z.infer<typeof MarkPaidInput>;
      const updated = await invoicesService.markPaid(id, firmId, paidDate);
      if (!updated) {
        res.status(404).json({ error: 'Invoice not found' });
        return;
      }
      res.json(updated);
    } catch (err) {
      next(err);
    }
  },
);

invoicesRouter.delete(
  '/:id',
  requireFeature('billing.invoice'),
  validate({ params: uuidParam }),
  withAudit({ action: 'invoice.delete', targetType: 'invoice' }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      const { id } = req.params as { id: string };
      const ok = await invoicesService.remove(id, firmId);
      if (!ok) {
        res.status(404).json({ error: 'Invoice not found' });
        return;
      }
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  },
);
