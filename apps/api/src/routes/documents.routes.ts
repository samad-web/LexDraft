import { bindViewer } from '../services/case-access';
import { Router, raw } from 'express';
import { z } from 'zod';
import crypto from 'node:crypto';
import type { DocumentRecord, SavedDraft } from '@lexdraft/types';
import { documentPreviewPdf, ImportError } from '../services/imported-documents.service';
import { reviewsService } from '../services/reviews.service';
import { BIN_DAYS, caseHiddenFromViewer, documentsService } from '../services/documents.service';
import { draftsService } from '../services/drafts.service';
import { firmIdForUser } from '../services/tenant';
import { storage } from '../services/storage.service';
import { validate, idParam } from '../middleware/validate';
import { withAudit } from '../middleware/audit';
import { requireFeature } from '../services/permissions.service';
import { storageUsageService } from '../services/storage-usage.service';
import { MAX_PDF_BYTES, PdfProtectError, protectPdf } from '../services/pdf-protect.service';

const DocInput = z.object({
  name: z.string(),
  type: z.string(),
  updated: z.string(),
  case: z.string(),
  // doc-sync: the matter picked in the upload form; the server checks it is
  // this firm's and files the document under that matter's id + title.
  caseId: z.string().max(64).nullish(),
  // doc-sync: the saved draft this is the engine's Word file of. Saving the
  // draft again replaces that file instead of filing another copy.
  fromDraftId: z.string().uuid().optional(),
  // Legacy base64 path (still supported for small files; new clients should
  // use the presigned-URL flow below).
  fileName: z.string().max(255).optional(),
  fileMime: z.string().max(255).optional(),
  fileSize: z.number().int().min(0).max(12 * 1024 * 1024).optional(),
  fileBase64: z.string().optional(),
});

const DocPatchInput = z.object({
  name: z.string().min(1).max(255).optional(),
  type: z.string().min(1).max(120).optional(),
  case: z.string().min(1).max(255).optional(),
  caseId: z.string().max(64).nullish(),
}).refine((p) => p.name !== undefined || p.type !== undefined || p.case !== undefined || !!p.caseId, {
  message: 'At least one of name, type, case, caseId must be supplied',
});

const UploadUrlInput = z.object({
  fileName: z.string().min(1).max(255),
  fileMime: z.string().min(1).max(255),
  fileSize: z.number().int().min(1).max(25 * 1024 * 1024),
});

const FinalizeUploadInput = z.object({
  storageKey: z.string().min(1).max(512),
  fileName: z.string().min(1).max(255),
  fileMime: z.string().min(1).max(255),
  fileSize: z.number().int().min(1).max(25 * 1024 * 1024),
});

function relativeFromIso(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '-';
  const diff = Date.now() - then;
  const min = Math.round(diff / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min}m ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.round(hr / 24);
  if (day < 30) return `${day}d ago`;
  const mon = Math.round(day / 30);
  if (mon < 12) return `${mon}mo ago`;
  return `${Math.round(mon / 12)}y ago`;
}

export const documentsRouter: Router = Router();

// Documents read uses the baseline `shared.documents` so every authenticated
// firm member can see what's been shared with them. Writes/uploads gate on
// drafting.basic - same key as drafts editing.

documentsRouter.get('/', requireFeature('shared.documents'), async (req, res, next) => {
  try {
    const userId = req.user?.id;
    const firmId = await firmIdForUser(userId);
    const [docs, drafts] = await Promise.all([
      documentsService.list(firmId),
      // review item 11: the caller's own drafts + those filed to cases they can see.
      userId ? draftsService.listReadable({ userId }) : Promise.resolve([]),
    ]);
    res.json({ items: listWithDrafts(docs, drafts, await reviewsService.byResultDocument(firmId)) });
  } catch (err) {
    next(err);
  }
});

/** The Documents list: the firm's files + the caller's drafts (their own and
 *  teammates' drafts filed to cases they can see, marked `draftReadOnly` when
 *  the caller can't change them). An imported
 *  draft's edited Word copy is a real file row (import-edit-document), so that
 *  row is listed — carrying `draftId` so Edit opens the draft — instead of a
 *  second, file-less "draft" row. */
export function listWithDrafts(
  docs: DocumentRecord[],
  drafts: SavedDraft[],
  /** review-copy: an exported review PDF -> its review, for "Open review". */
  reviewByDoc: ReadonlyMap<string, string> = new Map(),
): DocumentRecord[] {
  const draftByEdited = new Map(drafts.filter((d) => d.editedDocumentId).map((d) => [d.editedDocumentId!, d]));
  const docIds = new Set(docs.map((d) => d.id));
  const listed = docs.map((d) => {
    const draft = d.id ? draftByEdited.get(d.id) : undefined;
    const withDraft = draft
      ? { ...d, draftId: draft.id, ...(draft.canEdit === false ? { draftReadOnly: true } : {}) }
      : d;
    return d.id && reviewByDoc.has(d.id) ? { ...withDraft, reviewId: reviewByDoc.get(d.id)! } : withDraft;
  });
  const draftDocs: DocumentRecord[] = drafts
    .filter((d) => !d.editedDocumentId || !docIds.has(d.editedDocumentId))
    .map((d) => ({
      id: d.id,
      name: d.title,
      type: d.docType,
      // A draft filed against a matter reports that matter's label so it shows
      // under the case's Documents tab; unfiled drafts keep the '-' placeholder.
      case: d.matter?.trim() || '-',
      // 0152: the case page matches by id first (two cases can share a title).
      ...(d.caseId ? { caseId: d.caseId } : {}),
      updated: relativeFromIso(d.updatedAt),
      kind: 'draft',
      ...(d.authorName ? { createdByName: d.authorName } : {}),
      ...(d.canEdit === false ? { draftReadOnly: true } : {}),
    }));
  return [...draftDocs, ...listed];
}

function strParam(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

// Extracted text of all documents filed against a case label, for feeding the
// drafting engine. Defined BEFORE '/:id' so "case-text" isn't matched as an id.
// Query: ?case=<label>. OCRs scans on the fly; capped server-side.
documentsRouter.get('/case-text', requireFeature('shared.documents'), async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    const caseLabel = typeof req.query.case === 'string' ? req.query.case : '';
    const caseId = typeof req.query.caseId === 'string' && req.query.caseId.trim() ? req.query.caseId.trim() : null;
    if (!caseLabel.trim() && !caseId) {
      res.json({ items: [], unreadable: [] });
      return;
    }
    const result = await documentsService.caseDocumentText(caseLabel, firmId, caseId);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// The Bin (migration 0139): deleted documents, restorable for 30 days.
// Defined BEFORE '/:id' so "bin" isn't matched as an id.
documentsRouter.get('/bin', requireFeature('shared.documents'), async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    res.json({ items: await documentsService.listBin(firmId), days: BIN_DAYS });
  } catch (err) {
    next(err);
  }
});

documentsRouter.post(
  '/:id/restore',
  requireFeature('drafting.basic'),
  validate({ params: idParam }),
  withAudit({ action: 'document.restore', targetType: 'document' }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      const ok = await documentsService.restore(strParam(req.params['id']), firmId);
      if (!ok) {
        res.status(404).json({ error: 'Document not found in the Bin' });
        return;
      }
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  },
);

// Delete forever: only a document already in the Bin; removes its file too.
documentsRouter.delete(
  '/:id/forever',
  requireFeature('drafting.basic'),
  validate({ params: idParam }),
  withAudit({ action: 'document.purge', targetType: 'document' }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      const ok = await documentsService.purge(strParam(req.params['id']), firmId);
      if (!ok) {
        res.status(404).json({ error: 'Document not found in the Bin' });
        return;
      }
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  },
);

documentsRouter.get('/:id', requireFeature('shared.documents'), validate({ params: idParam }), async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    const d = await documentsService.get(strParam(req.params['id']), firmId);
    if (!d) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    res.json(d);
  } catch (err) {
    next(err);
  }
});

documentsRouter.post(
  '/',
  requireFeature('drafting.basic'),
  validate({ body: DocInput }),
  withAudit({ action: 'document.create', targetType: 'document' }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      if (req.body.fileSize) await storageUsageService.assertRoom(firmId, req.body.fileSize);
      const { fromDraftId, ...body } = req.body as z.infer<typeof DocInput>;
      // 0144: filing under a case the caller can't see answers as if it didn't exist.
      if (await caseHiddenFromViewer(firmId, body.caseId)) {
        res.status(404).json({ error: 'Case not found' });
        return;
      }
      // Who made it is the signed-in user; what it is a copy of is only set by the server.
      const input = { ...body, createdBy: req.user?.id ?? null, parentDocumentId: null, parentDraftId: null };
      if (fromDraftId && firmId && req.user?.id) {
        // Only a draft the caller may edit can be named as the source (it
        // replaces that draft's Word copy). Can't see it: 404; read-only: 403.
        const draft = await draftsService.get(fromDraftId, { userId: req.user.id });
        if (!draft) {
          res.status(404).json({ error: 'Draft not found' });
          return;
        }
        if (draft.canEdit === false) {
          res.status(403).json({ error: 'draft_read_only' });
          return;
        }
        res.status(201).json(await documentsService.fileFromDraft({ ...input, parentDraftId: draft.id }, firmId));
        return;
      }
      res.status(201).json(await documentsService.create(input, firmId));
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// Presigned-URL upload flow.
//   1. POST /documents/upload-url  →  { uploadUrl, storageKey, expiresAt, requiredContentType }
//   2. Client PUTs the binary directly to uploadUrl
//   3. POST /documents/:id/finalize  with { storageKey, fileName, fileMime, fileSize }
//      (or POST /documents/  with storageKey to create a new doc that owns the upload)
// ---------------------------------------------------------------------------

// Lock a PDF with a password + "Confidential" watermark (features/protected-pdf.md).
// Body = the PDF bytes. Password in the X-Pdf-Password header (redacted from
// logs), watermark text URI-encoded in X-Pdf-Watermark. Nothing is stored.
documentsRouter.post(
  '/protect-pdf',
  requireFeature('shared.documents'),
  raw({ type: 'application/pdf', limit: MAX_PDF_BYTES }),
  bindViewer, // the body parser resumes outside the request's viewer context
  async (req, res, next) => {
    try {
      if (!Buffer.isBuffer(req.body)) {
        res.status(400).json({ error: 'Send the PDF as application/pdf' });
        return;
      }
      let mark = 'Confidential';
      try {
        mark = decodeURIComponent(req.header('x-pdf-watermark') ?? '') || mark;
      } catch {
        // Bad encoding: keep the default watermark.
      }
      const locked = await protectPdf(req.body, req.header('x-pdf-password') ?? '', mark);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Cache-Control', 'no-store');
      res.send(locked);
    } catch (err) {
      if (err instanceof PdfProtectError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      next(err);
    }
  },
);

documentsRouter.post('/upload-url', requireFeature('drafting.basic'), validate({ body: UploadUrlInput }), async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    if (!firmId) {
      res.status(422).json({ error: 'No firm attached - cannot upload documents' });
      return;
    }
    await storageUsageService.assertRoom(firmId, req.body.fileSize);
    const safeName = req.body.fileName.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 200) || 'file';
    const random = crypto.randomBytes(8).toString('hex');
    const key = `documents/${firmId}/${random}_${safeName}`;
    const presigned = await storage().presignUpload({ key, contentType: req.body.fileMime });
    res.json({
      uploadUrl: presigned.uploadUrl,
      storageKey: presigned.key,
      expiresAt: presigned.expiresAt,
      requiredContentType: presigned.requiredContentType,
    });
  } catch (err) {
    next(err);
  }
});

documentsRouter.post(
  '/:id/finalize',
  requireFeature('drafting.basic'),
  validate({ params: idParam, body: FinalizeUploadInput }),
  withAudit({ action: 'document.update', targetType: 'document' }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      const updated = await documentsService.attachStorage(strParam(req.params['id']), firmId, req.body);
      if (!updated) {
        res.status(404).json({ error: 'Document not found' });
        return;
      }
      res.json(updated);
    } catch (err) {
      next(err);
    }
  },
);

documentsRouter.patch(
  '/:id',
  requireFeature('drafting.basic'),
  validate({ params: idParam, body: DocPatchInput }),
  withAudit({ action: 'document.update', targetType: 'document' }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      // 0144: moving a document onto a case the caller can't see: 404.
      if (await caseHiddenFromViewer(firmId, (req.body as z.infer<typeof DocPatchInput>).caseId)) {
        res.status(404).json({ error: 'Case not found' });
        return;
      }
      const updated = await documentsService.update(strParam(req.params['id']), firmId, req.body);
      if (!updated) {
        res.status(404).json({ error: 'Document not found' });
        return;
      }
      res.json(updated);
    } catch (err) {
      next(err);
    }
  },
);

documentsRouter.delete(
  '/:id',
  requireFeature('drafting.basic'),
  validate({ params: idParam }),
  withAudit({ action: 'document.delete', targetType: 'document' }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      // Moves it to the Bin; DELETE /:id/forever removes it for good.
      const ok = await documentsService.remove(strParam(req.params['id']), firmId);
      if (!ok) {
        res.status(404).json({ error: 'Document not found' });
        return;
      }
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  },
);

// document-preview: Word files open on screen (as PDF pages) like PDFs do;
// before this the viewer could only offer Download for a .docx.
documentsRouter.get('/:id/preview', requireFeature('shared.documents'), validate({ params: idParam }), async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    const pdf = await documentPreviewPdf(strParam(req.params['id']), firmId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(pdf);
  } catch (err) {
    if (err instanceof ImportError) { res.status(err.status).json({ error: err.code }); return; }
    next(err);
  }
});

documentsRouter.get('/:id/download-url', requireFeature('shared.documents'), validate({ params: idParam }), async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    const file = await documentsService.getStorageKey(strParam(req.params['id']), firmId);
    if (!file) {
      res.status(404).json({ error: 'No file attached to this document' });
      return;
    }
    const presigned = await storage().presignDownload({ key: file.key });
    res.json(presigned);
  } catch (err) {
    next(err);
  }
});
