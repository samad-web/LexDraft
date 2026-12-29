import { Router, type Response } from 'express';
import { z } from 'zod';
import { researchService } from '../services/research.service';
import { requireFeature } from '../services/permissions.service';
import { firmIdForUser } from '../services/tenant';
import { watchClient } from '../lib/client-watch';
import { AiQuotaExceededError, type QuotaStatus } from '../services/ai-quota.service';

const Ask = z.object({ q: z.string().min(2) });

/** Mirror drafting.routes' quota response so the web client's axios
 *  interceptor (429 + code 'ai_quota_exceeded') shows the same upgrade modal. */
function respondQuotaExceeded(res: Response, status: QuotaStatus): Response {
  const resetMs = Math.max(0, new Date(status.cycleEnd).getTime() - Date.now());
  res.setHeader('Retry-After', String(Math.max(1, Math.ceil(resetMs / 1000))));
  return res.status(429).json({
    error: 'AI generation quota exceeded',
    code: 'ai_quota_exceeded',
    cap: status.cap,
    used: status.used,
    remaining: 0,
    resetsAt: status.cycleEnd,
    planTier: status.planTier,
    upgrade: status.planTier !== 'Firm',
  });
}

export const researchRouter: Router = Router();

// Whether Ask Lex.AI can answer here, so the screen can lead with statute
// search instead of a question box that only replies 'not configured'.
researchRouter.get('/status', requireFeature('research.basic'), async (_req, res, next) => {
  try {
    res.json({ ask: await researchService.canAsk() });
  } catch (err) {
    next(err);
  }
});

researchRouter.get('/', requireFeature('research.basic'), async (req, res, next) => {
  // Before any await: notices the advocate leaving (closed tab, gateway timeout).
  const client = watchClient(res);
  try {
    const { q } = Ask.parse(req.query);
    const userId = req.user?.id;
    const ctx = userId ? { firmId: await firmIdForUser(userId), userId, client } : null;
    res.json(await researchService.ask(q, ctx));
  } catch (err) {
    if (err instanceof AiQuotaExceededError) {
      respondQuotaExceeded(res, err.status);
      return;
    }
    next(err);
  }
});
