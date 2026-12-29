import type { Request, Router } from 'express';
import { salesViewerOf } from '../middleware/auth';
import { isHttpError } from '../lib/errors';
import * as leads from '../services/sales-team/leads';
import type { Viewer } from '../services/sales-team/scope';

/**
 * The handler wrapper every /api/sales router uses (sales.routes.ts and the
 * Phase 2 routers it mounts). JSON out, 204 for nothing; a SalesConflict puts
 * its fields at the top ({ code, leadId } / { code, meetingId }); any HttpError
 * with status 409 and a code keeps its code (slot_taken, rep_away...).
 */
export type SalesHandler = (req: Request, v: Viewer) => Promise<unknown>;

export function salesOn(router: Router) {
  return function on(method: 'get' | 'post' | 'patch' | 'put' | 'delete', path: string, handler: SalesHandler, status = 200) {
    router[method](path, async (req, res, next) => {
      try {
        const v: Viewer = { ...salesViewerOf(req), email: req.user?.email };
        const out = await handler(req, v);
        if (out === undefined) res.status(204).end(); else res.status(status).json(out);
      } catch (err) {
        if (err instanceof leads.SalesConflict) {
          res.status(409).json({ error: err.message, code: err.code, ...err.extra });
          return;
        }
        if (isHttpError(err) && err.status === 409 && err.code) {
          res.status(409).json({ error: err.message, code: err.code });
          return;
        }
        next(err);
      }
    });
  };
}
