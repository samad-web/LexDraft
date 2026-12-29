import { Router } from 'express';
import { z } from 'zod';
import { rejectNonUuidParams } from '../middleware/validate';
import { addTimeOff, cancelTimeOff, listAvailability, setWorkHours } from '../services/sales-team/availability';
import { calendar } from '../services/sales-team/calendar';
import { salesOn } from './sales-kit';

/**
 * Sales team Phase 2: calendar (build-docs/features/sales-team.md, migration 0172).
 * Mounted inside salesRouter (sales.routes.ts), so it sits behind requireAuth +
 * requireSalesAccess and every handler gets the Viewer. Scope on the server:
 * a rep only ever sees their own work. Contract: packages/types/src/sales-team.ts.
 *
 *   GET   /availability                       everyone (managers), yourself (reps)
 *   PATCH /availability/:userId/hours         { workHours | null }  null = company hours
 *   POST  /availability/:userId/time-off      { startsOn, endsOn, note? }  201
 *   POST  /time-off/:id/cancel                204
 *   GET   /calendar?from&to&assigned          IST dates, at most 42 days
 *
 * The rules (days, HH:MM, 90 days...) are checked in the service with plain
 * messages; zod here only checks the shape.
 */
export const salesCalendarRouter: Router = Router();
rejectNonUuidParams(salesCalendarRouter, 'id', 'userId');
export const on = salesOn(salesCalendarRouter);

const Ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use dates like 2027-01-02.');
const Hhmm = z.string().regex(/^\d{2}:\d{2}$/, 'Use 24-hour times like 09:30.');
const WorkHours = z.object({ days: z.array(z.number().int()).max(7), from: Hhmm, to: Hhmm }).strict();
const Assigned = z.union([z.string().uuid(), z.literal('me'), z.literal('none')]).optional();
const userIdOf = (p: Record<string, unknown>) => String(p.userId);

on('get', '/availability', (_req, v) => listAvailability(v));
on('patch', '/availability/:userId/hours', (req, v) =>
  setWorkHours(v, userIdOf(req.params), z.object({ workHours: WorkHours.nullable() }).strict().parse(req.body).workHours));
on('post', '/availability/:userId/time-off', (req, v) => addTimeOff(v, userIdOf(req.params), z.object({
  startsOn: Ymd, endsOn: Ymd, note: z.string().trim().max(300).nullish(),
}).strict().parse(req.body)), 201);
on('post', '/time-off/:id/cancel', (req, v) => cancelTimeOff(v, String(req.params.id)));
on('get', '/calendar', (req, v) => calendar(v, z.object({ from: Ymd.optional(), to: Ymd.optional(), assigned: Assigned }).strip().parse(req.query)));
