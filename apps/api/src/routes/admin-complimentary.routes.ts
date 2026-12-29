import { Router } from 'express';
import { z } from 'zod';
import { rejectNonUuidParams } from '../middleware/validate';
import { complimentaryService, DEFAULT_COMP_CREDITS } from '../services/complimentary.service';

/**
 * Free (complimentary) accounts (complimentary-accounts.md). Mounted at
 * /admin/complimentary behind requireAuth + requireSuperadmin in
 * routes/index.ts; no auth of its own.
 */
export const adminComplimentaryRouter: Router = Router();
rejectNonUuidParams(adminComplimentaryRouter, 'id');

const actor = (req: import('express').Request) => ({ id: req.user!.id, email: req.user!.email });

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD');
const Credits = z.number().min(0).max(100_000).refine((n) => Number.isInteger(n * 2), 'in half credits');
const Common = {
  key: z.string().uuid(),
  plan: z.enum(['advocate', 'chambers', 'law_firm']),
  creditsPerMonth: Credits.default(DEFAULT_COMP_CREDITS),
  until: Day.nullable(),
  note: z.string().trim().min(3, 'Say why (at least 3 letters)').max(300),
  requestedBy: z.string().trim().max(120).nullable().optional(),
};
const Grant = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('new'),
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().email('Enter a valid email').max(254),
    phone: z.string().trim().max(24).nullable().optional(),
    practiceName: z.string().trim().max(120).nullable().optional(),
    ...Common,
  }).strict(),
  z.object({ mode: z.literal('existing'), firmId: z.string().uuid(), ...Common }).strict(),
]);
const Update = z.object({
  until: Day.nullable().optional(),
  creditsPerMonth: Credits.optional(),
  reason: z.string().trim().min(3).max(300),
}).strict();
const End = z.object({ reason: z.string().trim().min(3).max(300) }).strict();

adminComplimentaryRouter.get('/', async (_req, res, next) => {
  try { res.json(await complimentaryService.list()); } catch (err) { next(err); }
});

adminComplimentaryRouter.post('/', async (req, res, next) => {
  try {
    const out = await complimentaryService.grant(Grant.parse(req.body), actor(req));
    res.status(out.duplicate ? 200 : 201).json(out);
  } catch (err) { next(err); }
});

adminComplimentaryRouter.patch('/:id', async (req, res, next) => {
  try { res.json(await complimentaryService.update(String(req.params.id), Update.parse(req.body), actor(req))); } catch (err) { next(err); }
});

adminComplimentaryRouter.post('/:id/end', async (req, res, next) => {
  try { res.json(await complimentaryService.end(String(req.params.id), End.parse(req.body).reason, actor(req))); } catch (err) { next(err); }
});
