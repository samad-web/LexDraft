// handwritten-notes (owner 2026-12-29): POST /api/handwriting/read
// Pages from the pen pad or a photo of paper notes -> text the advocate checks.
// Charged CREDIT_COSTS.handwriting_read per page; refunded when the read fails,
// comes back empty, or the advocate has left before it arrives.
import { Router } from 'express';
import { z } from 'zod';
import { CREDIT_COSTS } from '../lib/credit-costs';
import { watchClient } from '../lib/client-watch';
import { perUserWriteLimit } from '../middleware/rateLimit';
import { creditService } from '../services/credit.service';
import { requireFeature } from '../services/permissions.service';
import { firmIdForUser } from '../services/tenant';
import {
  HANDWRITING_MAX_PAGE_BYTES,
  HANDWRITING_MAX_PAGES,
  HANDWRITING_MEDIA,
  HandwritingReadError,
  handwritingService,
} from '../services/handwriting.service';

export const handwritingRouter = Router();

const handwritingLimiter = perUserWriteLimit({ windowMs: 60 * 60 * 1000, limit: 40, name: 'handwriting reads' });

export const HandwritingBody = z.object({
  pages: z.array(z.object({
    mime: z.enum(HANDWRITING_MEDIA),
    dataBase64: z.string().min(16).refine(
      // Claude's 5 MB image limit is measured on the base64 text itself.
      (b) => b.length <= HANDWRITING_MAX_PAGE_BYTES,
      'each page must be at most 5 MB',
    ),
  })).min(1).max(HANDWRITING_MAX_PAGES),
  /** Case title / parties, to help read names (never copied into the text). */
  hint: z.string().max(500).optional(),
});

handwritingRouter.post('/read', requireFeature('drafting.ai'), handwritingLimiter, async (req, res, next) => {
  const client = watchClient(res);
  try {
    const parsed = HandwritingBody.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'validation' }); return; }
    const userId = req.user!.id;
    const firmId = await firmIdForUser(userId);
    const { pages, hint } = parsed.data;
    const credits = CREDIT_COSTS.handwriting_read * pages.length;
    const result = await creditService.withCredits(
      { firmId, userId }, 'handwriting_read', credits,
      () => handwritingService.read({ pages, ...(hint ? { hint } : {}) }),
      { pages: pages.length },
      { client, usable: (r) => r.text.trim().length > 0 },
    );
    res.json({ text: result.text, unclear: result.unclear, pages: result.pages, credits: result.text.trim() ? credits : 0 });
  } catch (err) {
    if (err instanceof HandwritingReadError) { res.status(err.status).json({ error: err.message, code: 'handwriting_unreadable' }); return; }
    next(err);
  }
});
