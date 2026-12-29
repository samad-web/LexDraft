import { Router } from 'express';
import { z } from 'zod';
import { tasksService } from '../services/tasks.service';
import { firmIdForUser } from '../services/tenant';
import { requireFeature } from '../services/permissions.service';
import { actorFor } from '../services/team-work.service';

const TaskInput = z.object({
  title: z.string(),
  case: z.string(),
  due: z.string(),
  priority: z.enum(['very_high', 'high', 'medium', 'low']),
  assignee: z.string(),
  comments: z.number().int().nonnegative().default(0),
  column: z.enum(['pending', 'progress', 'review', 'done']),
  /** team-work: the member the task is for (must be in this firm). */
  assigneeUserId: z.string().uuid().optional(),
});

const Move = z.object({ to: z.enum(['pending', 'progress', 'review', 'done']) });

// task-review (migration 0143): hand the work in, approve it or send it back.
const Submit = z.object({
  note: z.string().trim().max(2000).optional().default(''),
  /** Documents (an uploaded file, a saved draft's Word copy) in this firm's Documents. */
  documentIds: z.array(z.string().uuid()).max(10).optional().default([]),
});
const Approve = z.object({ note: z.string().trim().max(2000).optional().default('') });
const SendBack = z.object({
  comment: z.string().trim().min(1, 'Add a comment saying what needs to change.').max(2000),
});
const Comment = z.object({ note: z.string().trim().min(1, 'Write a comment first.').max(2000) });

export const tasksRouter: Router = Router();

// Tasks live under the matter feature domain.
tasksRouter.get('/', requireFeature('matter.view'), async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    res.json(await tasksService.board(firmId, req.user?.id));
  } catch (err) {
    next(err);
  }
});

tasksRouter.post('/', requireFeature('matter.create'), async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    res.status(201).json(await tasksService.create(TaskInput.parse(req.body), firmId, await actorFor(req.user?.id)));
  } catch (err) {
    next(err);
  }
});

tasksRouter.patch('/:id', requireFeature('matter.create'), async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    const updated = await tasksService.update(
      String(req.params.id ?? ''),
      TaskInput.partial().parse(req.body),
      firmId,
      await actorFor(req.user?.id),
    );
    if (!updated) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

tasksRouter.post('/:id/move', requireFeature('matter.create'), async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    const { to } = Move.parse(req.body);
    const board = await tasksService.move(String(req.params.id ?? ''), to, firmId, await actorFor(req.user?.id));
    if (!board) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }
    res.json(board);
  } catch (err) {
    next(err);
  }
});

tasksRouter.delete('/:id', requireFeature('matter.create'), async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    const removed = await tasksService.remove(String(req.params.id ?? ''), firmId, await actorFor(req.user?.id));
    if (!removed) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// ---- task-review --------------------------------------------------------------

/** The task (with the signed-in user's review flags) and its history. */
tasksRouter.get('/:id/history', requireFeature('matter.view'), async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    const detail = await tasksService.detail(String(req.params.id ?? ''), firmId, req.user?.id);
    if (!detail) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }
    res.json(detail);
  } catch (err) {
    next(err);
  }
});

tasksRouter.post('/:id/submit', requireFeature('matter.create'), async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    res.json(await tasksService.submit(String(req.params.id ?? ''), firmId, await actorFor(req.user?.id), Submit.parse(req.body ?? {})));
  } catch (err) {
    next(err);
  }
});

tasksRouter.post('/:id/approve', requireFeature('matter.create'), async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    res.json(await tasksService.approve(String(req.params.id ?? ''), firmId, await actorFor(req.user?.id), Approve.parse(req.body ?? {})));
  } catch (err) {
    next(err);
  }
});

tasksRouter.post('/:id/send-back', requireFeature('matter.create'), async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    res.json(await tasksService.sendBack(String(req.params.id ?? ''), firmId, await actorFor(req.user?.id), SendBack.parse(req.body ?? {})));
  } catch (err) {
    next(err);
  }
});

tasksRouter.post('/:id/comments', requireFeature('matter.create'), async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    res.json(await tasksService.addComment(String(req.params.id ?? ''), firmId, await actorFor(req.user?.id), Comment.parse(req.body ?? {})));
  } catch (err) {
    next(err);
  }
});
