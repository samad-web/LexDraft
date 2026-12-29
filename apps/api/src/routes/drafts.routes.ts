import { Router } from 'express';
import { z } from 'zod';
import { draftsService, pickedCase } from '../services/drafts.service';
import { assertNotLocked } from '../services/draft-meter.service';
import { requireFeature } from '../services/permissions.service';
import { documentsService } from '../services/documents.service';
import { importedDocumentsService, ImportError } from '../services/imported-documents.service';
import { EngineDisabledError, EngineError } from '../services/engine-client.service';
import { firmIdForUser } from '../services/tenant';

const SaveInput = z.object({
  title: z.string().optional(),
  docType: z.string().min(1),
  language: z.enum(['EN', 'HI', 'TA']),
  tone: z.enum(['Professional', 'Firm', 'Urgent', 'Conciliatory']),
  fields: z.record(z.string(), z.string()),
  editedHtml: z.string().default(''),
  bodyText: z.string().default(''),
  draftDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'draftDate must be YYYY-MM-DD')
    .optional(),
  matter: z.string().max(300).optional(),
  /** 0152: the case picked, by id (wins over `matter`). */
  caseId: z.string().uuid().optional(),
  sourceDocumentId: z.string().uuid().optional(),
});
const EditedFileInput = z.object({ paragraphs: z.array(z.string().max(20_000)).min(1).max(5_000) });
const MatterInput = z.object({ matter: z.string().max(300), caseId: z.string().uuid().optional() });
/** "Make a copy": no matter = the same case as the draft copied. */
const CopyInput = z.object({ matter: z.string().max(300).optional(), caseId: z.string().uuid().optional() });

/** 0152: a picked case must be a live case of the caller's firm that they can
 *  see; anything else is "not found" (a hidden case is never confirmed). */
async function casePickOk(caseId: string | undefined, userId: string, res: import('express').Response): Promise<boolean> {
  if (!caseId || (await pickedCase(caseId, userId))) return true;
  res.status(404).json({ error: 'case_not_found' });
  return false;
}

/** Same moment written two ways (ISO strings from different clients) still matches. */
export function draftChanged(currentUpdatedAt: string, baseUpdatedAt: string): boolean {
  return Date.parse(currentUpdatedAt) !== Date.parse(baseUpdatedAt);
}

async function ctxOf(req: { user?: { id: string } }) {
  const userId = req.user!.id;
  return { userId, firmId: await firmIdForUser(userId) };
}
/** review item 11: a change to a draft. Someone who can't see it gets 404 (as
 *  if it didn't exist); a teammate who can only read it gets 403. True when
 *  the caller may go on. */
async function mayEdit(id: string, userId: string, res: import('express').Response): Promise<boolean> {
  const access = await draftsService.access(id, { userId });
  if (access === 'none') {
    res.status(404).json({ error: 'Draft not found' });
    return false;
  }
  if (access === 'read') {
    res.status(403).json({ error: 'draft_read_only' });
    return false;
  }
  return true;
}
function importErr(err: unknown, res: import('express').Response): boolean {
  if (!(err instanceof ImportError)) return false;
  res.status(err.status).json({ error: err.code });
  return true;
}

export const draftsRouter: Router = Router();

draftsRouter.get('/', requireFeature('drafting.basic'), async (req, res, next) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Authentication required' });
    res.json({ items: await draftsService.list({ userId }) });
  } catch (err) {
    next(err);
  }
});

draftsRouter.get('/:id', requireFeature('drafting.basic'), async (req, res, next) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Authentication required' });
    const draft = await draftsService.get(String(req.params.id ?? ''), { userId });
    if (!draft) return res.status(404).json({ error: 'Draft not found' });
    res.json(draft);
  } catch (err) {
    next(err);
  }
});

draftsRouter.post('/', requireFeature('drafting.basic'), async (req, res, next) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Authentication required' });
    const input = SaveInput.parse(req.body);
    assertNotLocked(input.bodyText, input.editedHtml);
    // An imported draft may only point at a document of the caller's own firm.
    if (input.sourceDocumentId && !(await documentsService.get(input.sourceDocumentId, await firmIdForUser(userId)))) {
      return res.status(404).json({ error: 'document_not_found' });
    }
    if (!(await casePickOk(input.caseId, userId, res))) return;
    res.status(201).json(await draftsService.create(input, { userId }));
  } catch (err) {
    next(err);
  }
});

draftsRouter.put('/:id', requireFeature('drafting.basic'), async (req, res, next) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Authentication required' });
    const { baseUpdatedAt, ...input } = SaveInput.extend({ baseUpdatedAt: z.string().max(40).optional() }).parse(req.body);
    assertNotLocked(input.bodyText, input.editedHtml);
    const id = String(req.params.id ?? '');
    if (!(await mayEdit(id, userId, res))) return;
    if (!(await casePickOk(input.caseId, userId, res))) return;
    // court-mode-draft-edit: an edit made offline says which version it started
    // from; if the draft changed since, never overwrite — the phone shows both.
    if (baseUpdatedAt) {
      const current = await draftsService.get(id, { userId });
      if (!current) return res.status(404).json({ error: 'Draft not found' });
      if (draftChanged(current.updatedAt, baseUpdatedAt)) {
        return res.status(409).json({ error: 'draft_changed', current: { editedHtml: current.editedHtml, bodyText: current.bodyText, updatedAt: current.updatedAt } });
      }
    }
    const updated = await draftsService.update(id, input, { userId });
    if (!updated) return res.status(404).json({ error: 'Draft not found' });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// import-edit-document: the edited Word copy into Documents (one row per draft,
// replaced on each save), a separate copy in another case (Option A), and
// "Add to a case".
draftsRouter.put('/:id/edited-file', requireFeature('drafting.basic'), async (req, res, next) => {
  try {
    const { paragraphs } = EditedFileInput.parse(req.body);
    res.json(await importedDocumentsService.saveEditedFile(String(req.params.id ?? ''), paragraphs, await ctxOf(req)));
  } catch (err) {
    if (err instanceof EngineDisabledError || err instanceof EngineError) {
      return res.status(503).json({ error: 'engine_unavailable' });
    }
    if (!importErr(err, res)) next(err);
  }
});

draftsRouter.post('/:id/copy', requireFeature('drafting.basic'), async (req, res, next) => {
  try {
    const { matter, caseId } = CopyInput.parse(req.body ?? {});
    res.status(201).json(await importedDocumentsService.copyToMatter(String(req.params.id ?? ''), matter, await ctxOf(req), caseId));
  } catch (err) {
    if (!importErr(err, res)) next(err);
  }
});

draftsRouter.patch('/:id/matter', requireFeature('drafting.basic'), async (req, res, next) => {
  try {
    const { matter, caseId } = MatterInput.parse(req.body);
    res.json(await importedDocumentsService.moveToMatter(String(req.params.id ?? ''), matter, await ctxOf(req), caseId));
  } catch (err) {
    if (!importErr(err, res)) next(err);
  }
});

draftsRouter.delete('/:id', requireFeature('drafting.basic'), async (req, res, next) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Authentication required' });
    const id = String(req.params.id ?? '');
    if (!(await mayEdit(id, userId, res))) return;
    const ok = await draftsService.remove(id, { userId });
    if (!ok) return res.status(404).json({ error: 'Draft not found' });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});
