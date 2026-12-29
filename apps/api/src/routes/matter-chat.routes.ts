import { Router } from 'express';
import { creditService } from '../services/credit.service';
import { CREDIT_COSTS } from '../lib/credit-costs';
import { z } from 'zod';
import { matterChatService } from '../services/matter-chat.service';
import { firmIdForUser } from '../services/tenant';
import { caseHiddenFromViewer } from '../services/documents.service';
import { validate, uuidParam } from '../middleware/validate';
import { requireFeature } from '../services/permissions.service';
import { logger } from '../logger';
import { watchClient } from '../lib/client-watch';

// =============================================================================
// /api/matter-chat — per-matter chat grounded in the ingested corpus.
//
// Streaming contract (POST /threads/:threadId/messages):
//   The response is an SSE stream. Frame types:
//
//     event: user_message
//     data: { ...MatterChatMessage }
//
//     event: delta
//     data: { text: "..." }            (many; one per provider token batch)
//
//     event: assistant_message
//     data: { ...MatterChatMessage }   (terminal, with citations)
//
//     event: error
//     data: { message: "..." }         (terminal on failure)
//
// The client appends `delta.text` to the in-flight assistant bubble as it
// arrives; on `assistant_message` it swaps the optimistic bubble for the
// persisted row (which carries the canonical id, modelUsed, and citations).
// =============================================================================

const CaseParam   = z.object({ caseId:   z.string().uuid() });
const ThreadParam = z.object({ threadId: z.string().uuid() });

const CreateThreadInput = z.object({
  title: z.string().trim().max(200).optional().nullable(),
});

const PostMessageInput = z.object({
  content: z.string().trim().min(1).max(8_000),
});

export const matterChatRouter: Router = Router();

// 0144: a case hidden from the caller (private, or "own cases only") answers
// 404 on every /:caseId route, as if it didn't exist. Unknown ids carry on to
// the handlers unchanged.
matterChatRouter.param('caseId', async (req, res, next, caseId: string) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    if (await caseHiddenFromViewer(firmId, caseId)) {
      res.status(404).json({ error: 'Case not found' });
      return;
    }
    next();
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// Threads
// ---------------------------------------------------------------------------

matterChatRouter.post(
  '/:caseId/threads',
  requireFeature('matter.intelligence'),
  validate({ params: CaseParam, body: CreateThreadInput }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      if (!firmId || !req.user?.id) {
        res.status(422).json({ error: 'No firm attached' });
        return;
      }
      const thread = await matterChatService.createThread({
        firmId,
        caseId: (req.params as { caseId: string }).caseId,
        userId: req.user.id,
        title: req.body.title ?? null,
      });
      res.status(201).json(thread);
    } catch (err) {
      next(err);
    }
  },
);

matterChatRouter.get(
  '/:caseId/threads',
  requireFeature('matter.intelligence'),
  validate({ params: CaseParam }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      if (!firmId || !req.user?.id) {
        res.status(422).json({ error: 'No firm attached' });
        return;
      }
      const items = await matterChatService.listThreads({
        firmId,
        caseId: (req.params as { caseId: string }).caseId,
        userId: req.user.id,
      });
      res.json({ items });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

matterChatRouter.get(
  '/threads/:threadId/messages',
  requireFeature('matter.intelligence'),
  validate({ params: ThreadParam }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      if (!firmId || !req.user?.id) {
        res.status(422).json({ error: 'No firm attached' });
        return;
      }
      const items = await matterChatService.listMessages({
        firmId,
        threadId: (req.params as { threadId: string }).threadId,
        userId: req.user.id,
      });
      res.json({ items });
    } catch (err) {
      next(err);
    }
  },
);

matterChatRouter.post(
  '/threads/:threadId/messages',
  requireFeature('matter.intelligence'),
  validate({ params: ThreadParam, body: PostMessageInput }),
  async (req, res, next) => {
    // Before any await: notices the advocate leaving (closed tab, Stop, gateway
    // timeout). req 'close' fires as soon as the body is read, so it can't.
    const client = watchClient(res);
    try {
      const firmId = await firmIdForUser(req.user?.id);
      if (!firmId || !req.user?.id || !req.user?.email) {
        res.status(422).json({ error: 'No firm attached' });
        return;
      }

      // ½ credit per question (priced per answer, not per word), taken before
      // the stream opens (402 when out). Kept only once the model's answer is
      // saved to the thread, where the advocate can reopen it free. Given back
      // when the model fails or times out (the stand-in reply is not charged),
      // answers nothing, or the advocate leaves before any of the answer has
      // reached them (code review item 24). Once part of the answer has been
      // shown, stopping keeps the charge, so reading an answer and pressing
      // Stop just before the end is not free. Refund is idempotent.
      const credit = await creditService.charge({ firmId, userId: req.user.id }, 'matter_chat', CREDIT_COSTS.matter_chat);
      let answered = false;
      let shown = false; // some of the answer has been sent to the advocate

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      const send = (event: string, data: unknown) => {
        if (client.gone()) return;
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      try {
        for await (const evt of matterChatService.streamMessage({
          firmId,
          threadId: (req.params as { threadId: string }).threadId,
          userId: req.user.id,
          userEmail: req.user.email,
          content: req.body.content,
        })) {
          // Saved to the thread by now, so it stays charged even if the
          // advocate has just left: it reopens free.
          if (evt.type === 'assistant_message') answered = evt.billable;
          // Gone: stop the model here (the generator's return ends its stream).
          if (client.gone()) {
            if (shown) answered = true; // they already read part of it
            if (!answered) logger.info({ route: 'matter-chat', userId: req.user.id }, 'client left before any answer was shown: refunded');
            return;
          }
          if (evt.type === 'user_message')      send('user_message', evt.message);
          else if (evt.type === 'delta')        { send('delta', { text: evt.text }); if (evt.text.trim()) shown = true; }
          else if (evt.type === 'assistant_message') send('assistant_message', evt.message);
          else if (evt.type === 'error')        send('error', { message: evt.message });
        }
      } catch (err) {
        logger.warn({ err }, 'matter-chat stream threw');
        // Generic to client; provider details (Anthropic / xAI URLs,
        // prompts, model names) stay in server logs only.
        send('error', { message: 'Stream failed. Please retry.' });
      } finally {
        if (!answered) await credit.refund().catch(() => undefined);
        res.end();
      }
    } catch (err) {
      next(err);
    }
  },
);
