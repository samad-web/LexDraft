import { Router, type Request } from 'express';
import { z } from 'zod';
import { rejectNonUuidParams } from '../middleware/validate';
import * as chat from '../services/sales-team/chat';
import { salesOn } from './sales-kit';

/**
 * Sales team Phase 2: chat (build-docs/features/sales-team.md, migration 0172).
 * Mounted inside salesRouter (sales.routes.ts), so it sits behind requireAuth +
 * requireSalesAccess and every handler gets the Viewer. Scope on the server:
 * the team room is for everyone on the team; a direct chat only for its two
 * people (404 for anyone else, managers too); a deal link only for people who
 * can see that deal. Rules: services/sales-team/chat.ts.
 * Contract: packages/types/src/sales-team.ts.
 */
export const salesChatRouter: Router = Router();
rejectNonUuidParams(salesChatRouter, 'id');
export const on = salesOn(salesChatRouter);

const idOf = (req: Request) => String(req.params.id);
const Uuid = z.string().uuid();

on('get', '/chat/threads', (_req, v) => chat.listThreads(v));
on('get', '/chat/unread', (_req, v) => chat.unreadTotal(v));
on('post', '/chat/direct', (req, v) => chat.openDirect(v, z.object({ userId: Uuid }).strict().parse(req.body).userId));
on('get', '/chat/threads/:id/messages', (req, v) => {
  const q = z.object({
    before: z.string().datetime({ offset: true }).optional(),
    // More than 100 is cut to 100 (chat.ts).
    limit: z.coerce.number().int().min(1).max(10_000).optional(),
  }).strip().parse(req.query);
  return chat.listMessages(v, idOf(req), q);
});
on('post', '/chat/threads/:id/messages', (req, v) => chat.sendMessage(v, idOf(req), z.object({
  // Trimmed and checked (1-4000) in chat.ts, so the answer is a plain message.
  body: z.string().max(chat.CHAT_BODY_MAX * 4),
  leadId: Uuid.nullish(),
}).strict().parse(req.body)), 201);
on('post', '/chat/threads/:id/read', async (req, v) => { await chat.markRead(v, idOf(req)); });
