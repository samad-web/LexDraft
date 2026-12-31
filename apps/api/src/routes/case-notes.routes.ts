import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { caseNotesService, noteKeyPrefix } from '../services/case-notes.service';
import { firmIdForUser } from '../services/tenant';
import { caseHiddenFromViewer } from '../services/documents.service';
import { storage } from '../services/storage.service';
import { validate, uuidParam } from '../middleware/validate';
import { withAudit } from '../middleware/audit';
import { auditService } from '../services/audit.service';
import { logger } from '../logger';
import { requireFeature, userCan } from '../services/permissions.service';
import { adminMfaRefusal } from '../services/mfa-policy.service';
import { SUPPORTED_NOTE_MIME_TYPES } from '../lib/text-extraction';
import { storageUsageService } from '../services/storage-usage.service';

// =============================================================================
// /api/case-notes - matter-scoped advocate notes (typed or uploaded).
//
// Mirrors the flat-router pattern used by hearings.routes (caseId travels via
// body / query rather than a nested URL). Reads gate on matter.notes.view;
// writes gate on matter.notes.create. Per-note edit/delete is additionally
// author-restricted at the service layer.
// =============================================================================

const Visibility = z.enum(['shared', 'private']);

const ListQuery = z.object({
  caseId: z.string().uuid(),
});

// my-notes (0171): caseId is optional on create/upload. Left out, the note
// is "not on a case yet" and only its author sees it.
const MyNotesQuery = z.object({
  filter: z.enum(['all', 'loose', 'on-case']).optional(),
  q:      z.string().trim().max(200).optional(),
  limit:  z.coerce.number().int().min(1).max(500).optional(),
});

const CreateTypedInput = z.object({
  caseId:     z.string().uuid().optional(),
  title:      z.string().trim().max(200).optional(),
  body:       z.string().trim().min(1).max(50_000),
  visibility: Visibility.optional(),
});

const UploadUrlInput = z.object({
  caseId:   z.string().uuid().optional(),
  fileName: z.string().min(1).max(255),
  fileMime: z.enum(SUPPORTED_NOTE_MIME_TYPES),
  fileSize: z.number().int().min(1).max(25 * 1024 * 1024),
});

const FinalizeInput = z.object({
  caseId:     z.string().uuid().optional(),
  title:      z.string().trim().max(200).optional(),
  visibility: Visibility.optional(),
  storageKey: z.string().min(1).max(512),
  fileName:   z.string().min(1).max(255),
  fileMime:   z.enum(SUPPORTED_NOTE_MIME_TYPES),
  fileSize:   z.number().int().min(1).max(25 * 1024 * 1024),
});

const UpdateInput = z.object({
  title:      z.string().trim().max(200).optional(),
  body:       z.string().trim().min(1).max(50_000).optional(),
  visibility: Visibility.optional(),
  caseId:     z.string().uuid().nullable().optional(),
});

const AssignInput = z.object({
  caseId: z.string().uuid(),
});

export const caseNotesRouter: Router = Router();

caseNotesRouter.get(
  '/',
  requireFeature('matter.notes.view'),
  validate({ query: ListQuery }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      if (!firmId || !req.user?.id) {
        res.status(422).json({ error: 'No firm attached - cannot list notes' });
        return;
      }
      const caseId = req.query['caseId'] as string;
      const items = await caseNotesService.list(caseId, {
        firmId,
        viewerUserId: req.user.id,
      });
      res.json({ items });
    } catch (err) {
      next(err);
    }
  },
);

// my-notes: the viewer's own notes (on cases they can see + not on a case).
caseNotesRouter.get(
  '/mine',
  requireFeature('matter.notes.view'),
  validate({ query: MyNotesQuery }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      if (!firmId || !req.user?.id) {
        res.json({ items: [] });
        return;
      }
      const q = req.query as z.infer<typeof MyNotesQuery>;
      const items = await caseNotesService.mine(
        { firmId, viewerUserId: req.user.id },
        { filter: q.filter, q: q.q, limit: q.limit },
      );
      res.json({ items });
    } catch (err) {
      next(err);
    }
  },
);

// Owner 2026-12-30: notes on no case left by members who have left the firm
// stay with the firm. Firm admins see them and can add them to a case.
// The Notes page asks for this list in the background for every firm admin,
// so an admin whose two-step login is not done gets an empty list
// (locked: the code) instead of the 403 that opens the two-step dialog. The
// notes stay behind two-step login; adding one to a case (an action the admin
// chose) still asks for it.
caseNotesRouter.get(
  '/left-behind',
  requireFeature('matter.notes.view'),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      if (!firmId || !req.user?.id) {
        res.json({ items: [] });
        return;
      }
      if (!(await userCan(req.user.id, 'admin.users'))) {
        res.status(403).json({ error: "Forbidden: missing 'admin.users'" });
        return;
      }
      const refusal = await adminMfaRefusal(req.user);
      if (refusal) {
        res.json({ items: [], locked: (refusal.body as { code?: string }).code ?? 'mfa' });
        return;
      }
      const items = await caseNotesService.leftBehind({ firmId, viewerUserId: req.user.id });
      // These notes were private: who was shown them is kept (which notes,
      // not the text). Only when there were any, so a plain visit to Notes
      // writes nothing.
      if (items.length) {
        void auditService.write({
          actorUserId: req.user.actAs?.adminId ?? req.user.id,
          actorEmail: req.user.actAs?.adminEmail ?? req.user.email,
          action: 'matter.notes.view_left_behind',
          targetType: 'case_note',
          targetId: null,
          payload: { count: items.length, noteIds: items.map((n) => n.id) },
        }).catch((err) => logger.warn({ err, action: 'matter.notes.view_left_behind' }, 'audit write failed'));
      }
      res.json({ items });
    } catch (err) {
      next(err);
    }
  },
);

caseNotesRouter.post(
  '/:id/assign',
  requireFeature('admin.users'),
  requireFeature('matter.notes.create'),
  validate({ params: uuidParam, body: AssignInput }),
  // The audit row names the case, not the note text (the note was private).
  withAudit({ action: 'matter.notes.assign_left_behind', targetType: 'case_note', payload: (req) => ({ caseId: (req.body as { caseId?: string }).caseId }) }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      if (!firmId || !req.user?.id) {
        res.status(404).json({ error: 'Note not found' });
        return;
      }
      const note = await caseNotesService.assignLeftBehind(
        req.params['id'] as string,
        (req.body as z.infer<typeof AssignInput>).caseId,
        { firmId, viewerUserId: req.user.id },
      );
      if (!note) {
        res.status(404).json({ error: 'Note not found' });
        return;
      }
      res.json(note);
    } catch (err) {
      next(err);
    }
  },
);

caseNotesRouter.post(
  '/',
  requireFeature('matter.notes.create'),
  validate({ body: CreateTypedInput }),
  withAudit({ action: 'matter.notes.create', targetType: 'case_note' }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      if (!firmId || !req.user?.id) {
        res.status(422).json({ error: 'No firm attached - cannot create notes' });
        return;
      }
      const note = await caseNotesService.createTyped(req.body, {
        firmId,
        viewerUserId: req.user.id,
      });
      if (!note) {
        res.status(404).json({ error: 'Case not found' });
        return;
      }
      res.status(201).json(note);
    } catch (err) {
      next(err);
    }
  },
);

caseNotesRouter.post(
  '/upload-url',
  requireFeature('matter.notes.create'),
  validate({ body: UploadUrlInput }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      if (!firmId || !req.user?.id) {
        res.status(422).json({ error: 'No firm attached - cannot upload notes' });
        return;
      }
      // 0144: no upload URL for a case the caller can't see.
      if (req.body.caseId && await caseHiddenFromViewer(firmId, req.body.caseId)) {
        res.status(404).json({ error: 'Case not found' });
        return;
      }
      await storageUsageService.assertRoom(firmId, req.body.fileSize);
      const safeName = req.body.fileName.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 200) || 'file';
      const random = crypto.randomBytes(8).toString('hex');
      const key = `${noteKeyPrefix(firmId, req.body.caseId, req.user.id)}${random}_${safeName}`;
      const presigned = await storage().presignUpload({
        key,
        contentType: req.body.fileMime,
      });
      res.json({
        uploadUrl: presigned.uploadUrl,
        storageKey: presigned.key,
        expiresAt: presigned.expiresAt,
        requiredContentType: presigned.requiredContentType,
      });
    } catch (err) {
      next(err);
    }
  },
);

caseNotesRouter.post(
  '/finalize',
  requireFeature('matter.notes.create'),
  validate({ body: FinalizeInput }),
  withAudit({ action: 'matter.notes.create', targetType: 'case_note' }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      if (!firmId || !req.user?.id) {
        res.status(422).json({ error: 'No firm attached - cannot finalize notes' });
        return;
      }
      const note = await caseNotesService.finalizeUpload(req.body, {
        firmId,
        viewerUserId: req.user.id,
      });
      if (!note) {
        res.status(404).json({ error: 'Case not found' });
        return;
      }
      res.status(201).json(note);
    } catch (err) {
      next(err);
    }
  },
);

caseNotesRouter.get(
  '/:id',
  requireFeature('matter.notes.view'),
  validate({ params: uuidParam }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      if (!firmId || !req.user?.id) {
        res.status(404).json({ error: 'Note not found' });
        return;
      }
      const note = await caseNotesService.get(req.params['id'] as string, {
        firmId,
        viewerUserId: req.user.id,
      });
      if (!note) {
        res.status(404).json({ error: 'Note not found' });
        return;
      }
      res.json(note);
    } catch (err) {
      next(err);
    }
  },
);

caseNotesRouter.patch(
  '/:id',
  requireFeature('matter.notes.create'),
  validate({ params: uuidParam, body: UpdateInput }),
  withAudit({ action: 'matter.notes.update', targetType: 'case_note' }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      if (!firmId || !req.user?.id) {
        res.status(404).json({ error: 'Note not found' });
        return;
      }
      const note = await caseNotesService.update(
        req.params['id'] as string,
        req.body,
        { firmId, viewerUserId: req.user.id },
      );
      if (!note) {
        res.status(404).json({ error: 'Note not found' });
        return;
      }
      res.json(note);
    } catch (err) {
      next(err);
    }
  },
);

caseNotesRouter.delete(
  '/:id',
  requireFeature('matter.notes.create'),
  validate({ params: uuidParam }),
  withAudit({ action: 'matter.notes.delete', targetType: 'case_note' }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      if (!firmId || !req.user?.id) {
        res.status(404).json({ error: 'Note not found' });
        return;
      }
      const ok = await caseNotesService.delete(req.params['id'] as string, {
        firmId,
        viewerUserId: req.user.id,
      });
      if (!ok) {
        res.status(404).json({ error: 'Note not found' });
        return;
      }
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  },
);
