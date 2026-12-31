import express, { Router, type NextFunction, type Request, type Response } from 'express';
import { ZodError } from 'zod';
import { isHttpError } from '../lib/errors';
import { CommentInput, EVENT_MAX_BYTES, FORM_MAX_BYTES, ResponseInput, SLUG, parseGuideEvent, trapped } from '../lib/guide-input';
import { isBot } from '../lib/track-beacon';
import { logger } from '../logger';
import { jsonOnly } from '../middleware/jsonOnly';
import { guideEventLimiter, guideFormLimiter, guideReadLimiter } from '../middleware/rateLimit';
import { MAX_A_DAY, errCode, guideEngagement } from '../services/blog/guide-engagement.service';
import { optedOut } from './track.routes';

/**
 * What readers do on the public guide pages (build-docs/features/blog-manager.md). No sign-in.
 *
 *   POST /api/guides/events             beacon, 204 always (like /api/t)
 *   GET  /api/guides/:slug/comments     approved comments
 *   POST /api/guides/:slug/comments     201; public only after a manager approves it
 *   POST /api/guides/:slug/responses    201; private, never shown on the site
 *
 * Mounted in app.ts beside /api/t: own small bodies, own per-IP limits. It
 * handles its own errors, because the shared handler keeps the IP address and
 * user agent of a failed request in error_log.
 */
export const guidesRouter: Router = Router();

guidesRouter.post('/events',
  guideEventLimiter,
  express.text({ type: () => true, limit: EVENT_MAX_BYTES }),
  (req, res) => {
    res.status(204).end();
    if (optedOut(req) || isBot(req.get('user-agent'))) return;
    const event = parseGuideEvent(req.body);
    if (event) void guideEngagement.event(event);
  });
// Too big or unreadable: still 204.
guidesRouter.use('/events', (_err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (!res.headersSent) res.status(204).end();
});

guidesRouter.param('slug', (_req, res, next, slug: string) => {
  if (SLUG.test(slug)) next();
  else res.status(404).json({ error: 'Not Found', code: 'not_found' });
});

guidesRouter.get('/:slug/comments', guideReadLimiter, async (req, res, next) => {
  try {
    const out = await guideEngagement.publicComments(String(req.params.slug));
    res.set('Cache-Control', 'public, max-age=60').json(out);
  } catch (err) { next(err); }
});

const form = [guideFormLimiter, jsonOnly, express.json({ limit: FORM_MAX_BYTES })];
const saved = (res: Response, ok: boolean): void => {
  if (ok) res.status(201).json({ ok: true });
  else res.status(429).json({ error: `You can send ${MAX_A_DAY} a day. Please come back tomorrow.`, code: 'daily_limit' });
};
/** A browser that asks not to be tracked is not linked to its visits either. */
const vidOf = (req: Request, vid: string | undefined) => (optedOut(req) ? undefined : vid);

guidesRouter.post('/:slug/comments', form, async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (trapped(req.body)) { saved(res, true); return; }
    const c = CommentInput.parse(req.body);
    saved(res, await guideEngagement.addComment(String(req.params.slug), { ...c, vid: vidOf(req, c.vid) }));
  } catch (err) { next(err); }
});

guidesRouter.post('/:slug/responses', form, async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (trapped(req.body)) { saved(res, true); return; }
    const r = ResponseInput.parse(req.body);
    saved(res, await guideEngagement.addResponse(String(req.params.slug), { ...r, vid: vidOf(req, r.vid) }));
  } catch (err) { next(err); }
});

guidesRouter.use((_req, res) => { res.status(404).json({ error: 'Not Found', code: 'not_found' }); });

// Same shapes as middleware/error.ts, but nothing about the request is kept.
guidesRouter.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) { next(err); return; }
  if (err instanceof ZodError) {
    res.status(400).json({ error: 'Validation failed', code: 'VALIDATION_ERROR', details: err.flatten() });
    return;
  }
  const status = Number((err as { status?: unknown } | null)?.status) || 500;
  if (status < 500) { // from the body reader: too big, not JSON
    res.status(status).json({ error: status === 413 ? 'That is too long.' : 'The request could not be read.', code: 'bad_request' });
    return;
  }
  logger.error({ code: errCode(err) }, 'guide request failed');
  if (isHttpError(err) && err.expose) res.status(status).json({ error: err.message, code: err.code });
  else res.status(500).json({ error: 'Internal Server Error' });
});
