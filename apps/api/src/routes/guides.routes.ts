import express, { Router, type NextFunction, type Request, type Response } from 'express';
import { ZodError } from 'zod';
import { isHttpError } from '../lib/errors';
import { CommentInput, EVENT_MAX_BYTES, FORM_MAX_BYTES, ResponseInput, SLUG, parseGuideEvent, trapped } from '../lib/guide-input';
import { isBot } from '../lib/track-beacon';
import { logger } from '../logger';
import { jsonOnly } from '../middleware/jsonOnly';
import { guideEventLimiter, guideFormLimiter, guideReadLimiter } from '../middleware/rateLimit';
import { errCode, guideEngagement } from '../services/blog/guide-engagement.service';
import { isGuide } from '../services/blog/guide-index';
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
const saved = (res: Response): void => { res.status(201).json({ ok: true }); };
/** Only on a blog that exists: anything else would wait in the inbox for a page nobody can open. */
const onGuide = (req: Request, res: Response, next: NextFunction): void => {
  isGuide(String(req.params.slug)).then((ok) => {
    if (ok) next();
    else res.status(404).json({ error: 'Not Found', code: 'not_found' });
  }).catch(next);
};

guidesRouter.post('/:slug/comments', form, onGuide, async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (trapped(req.body)) { saved(res); return; }
    const c = CommentInput.parse(req.body);
    await guideEngagement.addComment(String(req.params.slug), c);
    saved(res);
  } catch (err) { next(err); }
});

guidesRouter.post('/:slug/responses', form, onGuide, async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (trapped(req.body)) { saved(res); return; }
    const r = ResponseInput.parse(req.body);
    // What they pressed before is a recorded answer too: not from a browser that opted out.
    await guideEngagement.addResponse(String(req.params.slug), optedOut(req) ? { body: r.body } : r);
    saved(res);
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
