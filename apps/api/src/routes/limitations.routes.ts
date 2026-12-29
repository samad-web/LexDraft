import { Router } from 'express';
import { z } from 'zod';
import { limitationsService } from '../services/limitations.service';
import {
  calculate,
  computeDeadline,
  FILING_TYPES,
  getRules,
} from '../services/limitations.calculator';
import { firmIdForUser } from '../services/tenant';
import { validate, uuidParam } from '../middleware/validate';
import { withAudit } from '../middleware/audit';
import { requireFeature } from '../services/permissions.service';

export const LimitationCreateBody = z.object({
  caseLabel: z.string().min(1),
  cnr: z.string().default(''),
  filingType: z.string().min(1),
  forum: z.string().default(''),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'deadline must be ISO YYYY-MM-DD'),
  filedBy: z.string().default(''),
  // Statute-aware fields (migration 0022). All optional - older clients that
  // typed in a deadline by hand continue to post the original payload.
  matterType:    z.string().optional(),
  basisStatute:  z.string().optional(),
  basisSection:  z.string().optional(),
  computedFrom:  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'computedFrom must be ISO YYYY-MM-DD').optional(),
  // A case picked from the advocate's cases: the deadline is filed to it by
  // id. Optional - older apps send the case name (caseLabel) only.
  caseId: z.string().uuid('Pick a case from the list').optional(),
});

// Edit: any subset of the create fields, with no defaults, so a field that
// is left out keeps its stored value. The statute fields can be cleared
// with null.
const ISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a YYYY-MM-DD date');
export const LimitationUpdateBody = z
  .object({
    caseLabel: z.string().trim().min(1),
    cnr: z.string(),
    filingType: z.string().trim().min(1),
    forum: z.string(),
    deadline: ISO,
    filedBy: z.string(),
    matterType: z.string().nullable(),
    basisStatute: z.string().nullable(),
    basisSection: z.string().nullable(),
    computedFrom: ISO.nullable(),
    caseId: z.string().uuid('Pick a case from the list'),
  })
  .partial();

const CalculateInput = z.object({
  filingTypeId: z.string().min(1),
  triggerDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'triggerDate must be ISO YYYY-MM-DD'),
  noticeReceivedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'noticeReceivedDate must be ISO YYYY-MM-DD').optional(),
});

const ComputeRuleInput = z.object({
  matterType: z.string().min(1),
  computedFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'computedFrom must be ISO YYYY-MM-DD'),
});

export const limitationsRouter: Router = Router();

// The whole limitation surface (tracker + calculator) can be switched off
// for free accounts; see lib/free-plan.ts.
limitationsRouter.use(requireFeature('limitation.use'));

// Limitations list/create are scoped to the matter feature domain.

limitationsRouter.get('/', requireFeature('matter.view'), async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    res.json({ items: await limitationsService.list(firmId) });
  } catch (err) {
    next(err);
  }
});

limitationsRouter.post(
  '/',
  requireFeature('matter.create'),
  validate({ body: LimitationCreateBody }),
  withAudit({ action: 'limitation.create', targetType: 'limitation' }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      res.status(201).json(await limitationsService.create(req.body, firmId));
    } catch (err) {
      next(err);
    }
  },
);

limitationsRouter.patch(
  '/:id',
  requireFeature('matter.create'),
  validate({ params: uuidParam, body: LimitationUpdateBody }),
  withAudit({ action: 'limitation.update', targetType: 'limitation' }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      const { id } = req.params as { id: string };
      const updated = await limitationsService.update(id, req.body, firmId);
      if (!updated) {
        res.status(404).json({ error: 'Deadline not found' });
        return;
      }
      res.json(updated);
    } catch (err) {
      next(err);
    }
  },
);

limitationsRouter.delete(
  '/:id',
  requireFeature('matter.create'),
  validate({ params: uuidParam }),
  withAudit({ action: 'limitation.delete', targetType: 'limitation' }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      const { id } = req.params as { id: string };
      const ok = await limitationsService.remove(id, firmId);
      if (!ok) {
        res.status(404).json({ error: 'Deadline not found' });
        return;
      }
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  },
);

// ---- Calculator -----------------------------------------------------------
// Pure deterministic computation; no firm/tenant scoping required.

limitationsRouter.get('/calculator/types', (_req, res) => {
  res.json({ items: FILING_TYPES });
});

limitationsRouter.post(
  '/calculator/calculate',
  validate({ body: CalculateInput }),
  (req, res, next) => {
    try {
      res.json(calculate(req.body));
    } catch (err) {
      next(err);
    }
  },
);

// ---- Matter-type rules (statute-aware) ------------------------------------
// `getRules()` returns the curated matter-type → statute/section mapping.
// `computeDeadline` is the matter-type counterpart of /calculator/calculate.

limitationsRouter.get('/rules', (_req, res) => {
  res.json({ items: getRules() });
});

limitationsRouter.post(
  '/rules/compute',
  validate({ body: ComputeRuleInput }),
  (req, res, next) => {
    try {
      res.json(computeDeadline(req.body));
    } catch (err) {
      next(err);
    }
  },
);
