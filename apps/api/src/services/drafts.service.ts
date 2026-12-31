import type { SavedDraft, SaveDraftRequest } from '@lexdraft/types';
import { db } from '../db/client';
import { aiQuotaService } from './ai-quota.service';
import { caseVisible, linkedRowVisible } from './case-access';
import { logger } from '../logger';

/*
 * Who sees a saved draft (review item 11, owner decision 2026-12-29):
 *
 *   - The author always sees and edits their own drafts.
 *   - A draft FILED TO A CASE is also visible to every member of the firm who can see that case. Who can
 *     see a case is case-access.ts (0144: private cases, "own cases only"),
 *     never a second rule here. Teammates get it read-only; they change it by
 *     "Make a copy" (POST /drafts/:id/copy), which makes their own draft.
 *   - Editing, renaming, deleting and re-filing stay with the author plus the
 *     firm's case admins (user_is_case_admin, the `matter.private` holders)
 *     who can see the case, so never an admin on a private case they are not on.
 *   - A draft that names no case stays private to its author.
 *
 * Which case a draft is filed to: drafts.case_id (migration 0152) when set,
 * else (older drafts the title can't place, non-matter cases) the title in
 * drafts.matter, by the title rule documents use (linkedRowVisible).
 *
 * Someone who cannot see the draft gets "not found" everywhere (404), never 403.
 */

interface Row {
  id: string;
  title: string;
  doc_type: string;
  language: SavedDraft['language'];
  tone: string;
  fields_json: Record<string, string> | string;
  edited_html: string;
  body_text: string;
  draft_date: string | Date | null;
  matter: string | null;
  case_id?: string | null;
  source_document_id?: string | null;
  edited_document_id?: string | null;
  created_at: string | Date;
  updated_at: string | Date;
  user_id?: string | null;
  author_name?: string | null;
  mine?: boolean | null;
  can_edit?: boolean | null;
  word_document_id?: string | null;
}

function toIso(v: string | Date): string {
  if (v instanceof Date) return v.toISOString();
  return v;
}
function toDateOnly(v: string | Date | null): string | null {
  if (v == null) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return v.slice(0, 10);
}

function fromRow(r: Row): SavedDraft {
  const fields =
    typeof r.fields_json === 'string'
      ? (JSON.parse(r.fields_json) as Record<string, string>)
      : (r.fields_json ?? {});
  return {
    id: r.id,
    title: r.title,
    docType: r.doc_type,
    language: r.language,
    tone: r.tone,
    fields,
    editedHtml: r.edited_html,
    bodyText: r.body_text,
    draftDate: toDateOnly(r.draft_date),
    matter: r.matter ?? '',
    ...(r.case_id !== undefined ? { caseId: r.case_id ?? null } : {}),
    sourceDocumentId: r.source_document_id ?? null,
    editedDocumentId: r.edited_document_id ?? null,
    createdAt: toIso(r.created_at),
    updatedAt: toIso(r.updated_at),
    ...(r.user_id !== undefined ? { authorId: r.user_id ?? null } : {}),
    ...(r.author_name !== undefined ? { authorName: r.author_name ?? null } : {}),
    ...(r.mine != null ? { mine: r.mine } : {}),
    ...(r.can_edit != null ? { canEdit: r.can_edit } : {}),
    ...(r.word_document_id !== undefined ? { wordDocumentId: r.word_document_id ?? null } : {}),
  };
}

/** In-memory fallback used when DATABASE_URL is blank (dev without Postgres). */
const memory = new Map<string, SavedDraft>();
let memCounter = 0;

interface UserCtx {
  userId: string;
}

/** What the viewer may do with a draft. */
export type DraftAccess = 'none' | 'read' | 'edit';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: string | null | undefined): v is string => typeof v === 'string' && UUID_RE.test(v);

type Sql = NonNullable<ReturnType<typeof db>>;

/**
 * SQL boolean for the draft aliased `d`: it is filed to a case the viewer can
 * see, in the viewer's own firm.
 *   - Linked by id (d.case_id, 0152): that case is live and the viewer sees
 *     it. Another case with the same title changes nothing either way.
 *   - Not linked (case_id null): the title must name a live case the viewer
 *     sees (caseVisible) and no live case they can't see (linkedRowVisible,
 *     the same title rule documents and search use), so a title shared by a
 *     hidden case never opens the draft.
 */
function sharedWith(sql: Sql, viewer: string) {
  return sql`(
    nullif(trim(d.matter), '') is not null
    and d.firm_id = (select u_v.firm_id from users u_v where u_v.id = ${viewer}::uuid)
    and (
      (d.case_id is not null
       and exists (select 1 from cases c_i
                    where c_i.id = d.case_id and c_i.firm_id = d.firm_id and c_i.deleted_at is null
                      and ${caseVisible(sql, 'c_i', viewer)}))
      or (d.case_id is null
          and exists (select 1 from cases c_d
                       where c_d.firm_id = d.firm_id and c_d.deleted_at is null
                         and lower(trim(c_d.title)) = lower(trim(d.matter))
                         and ${caseVisible(sql, 'c_d', viewer)})
          and ${linkedRowVisible(sql, { caseIdCol: null, labelCol: 'd.matter', firmCol: 'd.firm_id' }, viewer)})
    )
  )`;
}

/** The draft's case id as the viewer may see it: null when the case is
 *  deleted or hidden from them (a hidden case's id is never handed out). */
function caseIdOut(sql: Sql, viewer: string) {
  return sql`(select c_o.id from cases c_o
     where c_o.id = d.case_id and c_o.deleted_at is null
       and ${caseVisible(sql, 'c_o', viewer)}) as case_id`;
}

/** A case picked for a draft: the live case `caseId` of the viewer's firm,
 *  when the viewer can see it; null otherwise (answer 404). */
export async function pickedCase(caseId: string, viewer: string): Promise<{ id: string; title: string } | null> {
  const sql = db();
  if (!sql || !isUuid(caseId) || !isUuid(viewer)) return null;
  const [row] = await sql<Array<{ id: string; title: string }>>`
    select c.id, c.title from cases c
    where c.id = ${caseId}::uuid and c.deleted_at is null
      and c.firm_id = (select u.firm_id from users u where u.id = ${viewer}::uuid)
      and ${caseVisible(sql, 'c', viewer)}
    limit 1`;
  return row ?? null;
}

/** The picked case as a CTE source: no row when none was picked or it isn't
 *  the viewer's to pick (the write then files by title only). */
function target(sql: Sql, caseId: string | null | undefined, viewer: string) {
  return sql`select c_t.id, c_t.title from cases c_t
    where c_t.id::text = ${caseId ?? ''} and c_t.deleted_at is null
      and c_t.firm_id = (select u_t.firm_id from users u_t where u_t.id = ${viewer}::uuid)
      and ${caseVisible(sql, 'c_t', viewer)}`;
}

/** The viewer can read the draft `d`: their own, or shared with them. */
export function draftReadable(sql: Sql, viewer: string) {
  return sql`(d.user_id = ${viewer}::uuid or ${sharedWith(sql, viewer)})`;
}

/** The viewer can change the draft `d`: their own, or a case admin it is shared with. */
function draftEditable(sql: Sql, viewer: string) {
  return sql`(d.user_id = ${viewer}::uuid
    or ((select user_is_case_admin(${viewer}::uuid)) and ${sharedWith(sql, viewer)}))`;
}

/** The columns every read returns, plus who wrote it and what the viewer may do. */
function columns(sql: Sql, viewer: string) {
  return sql`
    d.id, d.title, d.doc_type, d.language, d.tone, d.fields_json, d.edited_html,
    d.body_text, d.draft_date, d.matter, d.source_document_id, d.edited_document_id,
    d.created_at, d.updated_at, d.user_id, ${caseIdOut(sql, viewer)},
    (select u_a.name from users u_a where u_a.id = d.user_id) as author_name,
    coalesce(d.user_id = ${viewer}::uuid, false) as mine,
    coalesce(d.user_id = ${viewer}::uuid, false)
      or coalesce((select user_is_case_admin(${viewer}::uuid)), false) as can_edit,
    coalesce(d.edited_document_id, (
      select doc.id from documents doc
       where doc.parent_draft_id = d.id and doc.firm_id = d.firm_id and doc.deleted_at is null
         and doc.parent_document_id is null and doc.file_mime like '%wordprocessingml%'
       order by (doc.type = d.doc_type) desc, doc.created_at
       limit 1)) as word_document_id`;
}

// RETURNING runs on the written row (alias `d`: `update drafts d`, `insert into drafts as d`).
function returning(sql: Sql, viewer: string) {
  return sql`d.id, d.title, d.doc_type, d.language, d.tone, d.fields_json, d.edited_html,
    d.body_text, d.draft_date, d.matter, d.source_document_id, d.edited_document_id, d.created_at, d.updated_at,
    ${caseIdOut(sql, viewer)}`;
}

/** A line with no words once its [gaps] and markdown marks are removed. */
export function isOnlyGap(line: string): boolean {
  return /\[[^\]]*\]/.test(line) && !/\p{L}/u.test(line.replace(/\[[^\]]*\]/g, ''));
}

function deriveTitle(req: SaveDraftRequest): string {
  if (req.title && req.title.trim()) return req.title.trim();
  // Skip a line that is only a gap to fill ("[advocate name to be provided]",
  // also "**[Name]**" or "[ ]:") - it titled a saved draft (walk 12).
  const first = req.bodyText.split('\n').find((l) => l.trim() && !isOnlyGap(l));
  if (first && first.length <= 80) return first.trim();
  if (first) return first.slice(0, 77).trim() + '…';
  return req.docType;
}

export const draftsService = {
  /** "My drafts": the viewer's own drafts only. */
  async list(ctx: UserCtx): Promise<SavedDraft[]> {
    const sql = db();
    if (!sql) {
      return Array.from(memory.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }
    if (!isUuid(ctx.userId)) return [];
    const rows = await sql<Row[]>`
      select ${columns(sql, ctx.userId)}
      from drafts d
      where d.user_id = ${ctx.userId}::uuid
      order by d.updated_at desc
      limit 200
    `;
    return rows.map(fromRow);
  },

  /** The viewer's own drafts plus the drafts filed to cases they can see (the
   *  Documents list and the case page's file). Newest first. */
  async listReadable(ctx: UserCtx): Promise<SavedDraft[]> {
    const sql = db();
    if (!sql) return this.list(ctx);
    if (!isUuid(ctx.userId)) return [];
    const rows = await sql<Row[]>`
      select ${columns(sql, ctx.userId)}
      from drafts d
      where d.user_id = ${ctx.userId}::uuid
         or (d.firm_id = (select u_f.firm_id from users u_f where u_f.id = ${ctx.userId}::uuid)
             and d.user_id is distinct from ${ctx.userId}::uuid
             and ${sharedWith(sql, ctx.userId)})
      order by d.updated_at desc
      limit 400
    `;
    return rows.map(fromRow);
  },

  /** A draft the viewer can read (own, or shared with them by its case). */
  async get(id: string, ctx: UserCtx): Promise<SavedDraft | null> {
    const sql = db();
    if (!sql) return memory.get(id) ?? null;
    if (!isUuid(id) || !isUuid(ctx.userId)) return null;
    const rows = await sql<Row[]>`
      select ${columns(sql, ctx.userId)}
      from drafts d
      where d.id = ${id}::uuid and ${draftReadable(sql, ctx.userId)}
      limit 1
    `;
    // can_edit (see columns) is right here: a readable row that is not the
    // viewer's own is one shared with them, so a case admin may edit it.
    return rows[0] ? fromRow(rows[0]) : null;
  },

  /** 'none' (answer 404), 'read' (answer 403 on a change) or 'edit'. */
  async access(id: string, ctx: UserCtx): Promise<DraftAccess> {
    const sql = db();
    if (!sql) return memory.has(id) ? 'edit' : 'none';
    if (!isUuid(id) || !isUuid(ctx.userId)) return 'none';
    const rows = await sql<Array<{ editable: boolean }>>`
      select ${draftEditable(sql, ctx.userId)} as editable
      from drafts d
      where d.id = ${id}::uuid and ${draftReadable(sql, ctx.userId)}
      limit 1
    `;
    if (!rows[0]) return 'none';
    return rows[0].editable ? 'edit' : 'read';
  },

  async create(req: SaveDraftRequest, ctx: UserCtx): Promise<SavedDraft> {
    const title = deriveTitle(req);
    const sql = db();
    if (!sql) {
      memCounter += 1;
      const now = new Date().toISOString();
      const draft: SavedDraft = {
        id: `mem-${memCounter}`,
        title,
        docType: req.docType,
        language: req.language,
        tone: req.tone,
        fields: req.fields,
        editedHtml: req.editedHtml,
        bodyText: req.bodyText,
        draftDate: req.draftDate ?? null,
        matter: req.matter ?? '',
        sourceDocumentId: req.sourceDocumentId ?? null,
        editedDocumentId: null,
        createdAt: now,
        updatedAt: now,
      };
      memory.set(draft.id, draft);
      return draft;
    }
    // 0152: a picked case (caseId, one the author can see) sets case_id and
    // the title; otherwise the trigger links the title when it names one case.
    const rows = await sql<Row[]>`
      with target as (${target(sql, req.caseId, ctx.userId)})
      insert into drafts as d
        (user_id, firm_id, title, doc_type, language, tone, fields_json, edited_html, body_text, draft_date, matter,
         case_id, source_document_id)
      values
        -- firm_id is NOT NULL since 0043_tenant_invariants; the user's own firm.
        (${ctx.userId}, (select firm_id from users where id = ${ctx.userId}::uuid), ${title}, ${req.docType}, ${req.language}, ${req.tone},
         ${sql.json(req.fields)}, ${req.editedHtml}, ${req.bodyText},
         ${req.draftDate ?? null}, coalesce((select title from target), ${req.matter ?? ''}),
         (select id from target), ${req.sourceDocumentId ?? null})
      returning ${returning(sql, ctx.userId)}
    `;
    return fromRow(rows[0]!);
  },

  /** Save the draft's content. Only someone who may edit it (see top);
   *  null when they can't (the route tells 404 from 403 by `access`). */
  async update(id: string, req: SaveDraftRequest, ctx: UserCtx): Promise<SavedDraft | null> {
    const title = deriveTitle(req);
    const sql = db();
    if (!sql) {
      const cur = memory.get(id);
      if (!cur) return null;
      const updated: SavedDraft = {
        ...cur,
        title,
        docType: req.docType,
        language: req.language,
        tone: req.tone,
        fields: req.fields,
        editedHtml: req.editedHtml,
        bodyText: req.bodyText,
        draftDate: req.draftDate ?? null,
        updatedAt: new Date().toISOString(),
      };
      memory.set(id, updated);
      return updated;
    }
    if (!isUuid(id) || !isUuid(ctx.userId)) return null;
    const rows = await sql<Row[]>`
      with target as (${target(sql, req.caseId, ctx.userId)})
      update drafts d set
        title = ${title},
        doc_type = ${req.docType},
        language = ${req.language},
        tone = ${req.tone},
        fields_json = ${sql.json(req.fields)},
        edited_html = ${req.editedHtml},
        body_text = ${req.bodyText},
        draft_date = ${req.draftDate ?? null},
        matter = coalesce((select title from target), ${req.matter ?? null}::text, d.matter),
        -- 0152: a picked case links it; else the trigger re-links on a new title.
        case_id = coalesce((select id from target), d.case_id)
      where d.id = ${id}::uuid and ${draftEditable(sql, ctx.userId)}
      returning ${returning(sql, ctx.userId)}
    `;
    return rows[0] ? fromRow(rows[0]) : null;
  },

  /** import-edit-document: link the Documents row holding the edited Word copy. */
  async setEditedDocument(id: string, documentId: string, ctx: UserCtx): Promise<void> {
    const sql = db();
    if (!sql) {
      const cur = memory.get(id);
      if (cur) memory.set(id, { ...cur, editedDocumentId: documentId });
      return;
    }
    if (!isUuid(id) || !isUuid(ctx.userId)) return;
    await sql`update drafts d set edited_document_id = ${documentId}::uuid
              where d.id = ${id}::uuid and ${draftEditable(sql, ctx.userId)}`;
  },

  /** File a draft under another matter ('' = no case). `caseId`: the case
   *  picked (0152), which wins over the title. */
  async setMatter(id: string, matter: string, ctx: UserCtx, caseId?: string | null): Promise<SavedDraft | null> {
    const sql = db();
    if (!sql) {
      const cur = memory.get(id);
      if (!cur) return null;
      const next = { ...cur, matter, updatedAt: new Date().toISOString() };
      memory.set(id, next);
      return next;
    }
    if (!isUuid(id) || !isUuid(ctx.userId)) return null;
    const rows = await sql<Row[]>`
      with target as (${target(sql, caseId, ctx.userId)})
      update drafts d set
        matter = coalesce((select title from target), ${matter}),
        case_id = case when exists (select 1 from target) then (select id from target)
                       when ${matter.trim() === ''} then null
                       else d.case_id end
      where d.id = ${id}::uuid and ${draftEditable(sql, ctx.userId)}
      returning ${returning(sql, ctx.userId)}
    `;
    return rows[0] ? fromRow(rows[0]) : null;
  },

  async remove(id: string, ctx: UserCtx): Promise<boolean> {
    const sql = db();
    if (!sql) return memory.delete(id);
    if (!isUuid(id) || !isUuid(ctx.userId)) return false;
    // Only someone who may edit it deletes it; anyone else changes nothing.
    if ((await this.access(id, ctx)) !== 'edit') return false;
    // Tombstone any linked AI-generation rows BEFORE we hard-delete the
    // draft. The on-delete-set-null FK would null out the link if we did it
    // the other way around, leaving us unable to find the rows. The
    // tombstone preserves the user's count against the monthly cap - a
    // deleted draft never refunds quota.
    try {
      await aiQuotaService.tombstoneByDraft(id);
    } catch (err) {
      logger.warn({ err, draftId: id }, 'ai-quota tombstone on draft delete failed');
    }
    const rows = await sql<{ id: string }[]>`
      delete from drafts d where d.id = ${id}::uuid and ${draftEditable(sql, ctx.userId)} returning d.id
    `;
    return rows.length > 0;
  },
};
