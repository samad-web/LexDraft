import { Router, type Request } from 'express';
import { z } from 'zod';
import { rejectNonUuidParams } from '../middleware/validate';
import * as visits from '../services/sales-team/visits';
import { salesOn } from './sales-kit';

/**
 * Sales team Phase 2: visits (build-docs/features/sales-team.md, migration 0172).
 * Mounted inside salesRouter (sales.routes.ts), so it sits behind requireAuth +
 * requireSalesAccess and every handler gets the Viewer. Scope on the server:
 * a rep only ever sees their own work. Contract: packages/types/src/sales-team.ts.
 */
export const salesVisitsRouter: Router = Router();
rejectNonUuidParams(salesVisitsRouter, 'id');
export const on = salesOn(salesVisitsRouter);

const idOf = (req: Request) => String(req.params.id);
const Lat = z.number().finite().min(-90).max(90);
const Lng = z.number().finite().min(-180).max(180);

/** Which meeting buttons can send now (live mode needs Meta's approval). */
on('get', '/visits/messages', () => visits.messageReadiness());

on('post', '/meetings/:id/on-my-way', (req, v) =>
  visits.onMyWay(v, idOf(req), z.object({ notifyLead: z.boolean() }).strict().parse(req.body ?? {})));
on('post', '/meetings/:id/check-in', (req, v) =>
  visits.checkIn(v, idOf(req), z.object({ lat: Lat, lng: Lng, accuracyM: z.number().finite().min(0).max(100_000).nullish() }).strict().parse(req.body ?? {})));
on('post', '/meetings/:id/check-out', (req, v) => visits.checkOut(v, idOf(req)));
on('post', '/meetings/:id/send', (req, v) =>
  visits.sendMeetingMessage(v, idOf(req), z.object({ template: z.enum(['visit_confirmed', 'meeting_reminder']) }).strict().parse(req.body ?? {}).template));
on('post', '/leads/:id/introduce', (req, v) => visits.introduce(v, idOf(req)));
