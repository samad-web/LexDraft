import type {
  CaseNote,
  CaseNoteSource,
  CaseNoteVisibility,
  CaseNoteExtractionStatus,
} from '@lexdraft/types';
import { db } from '../db/client';
import { storage } from './storage.service';
import { caseIdVisible, caseVisible } from './case-access';
import { extractText } from '../lib/text-extraction';
import { logger } from '../logger';

// =============================================================================
// case-notes.service - matter-scoped notes used (a) as a working memory for
// advocates and (b) as optional context for AI drafting.
//
// Visibility model
//   shared   - any firm member with matter.notes.view sees the note
//   private  - only the author sees the note; firm_id is still set so the
//              row is firm-scoped at the storage layer
//
// Write authority
//   author_user_id is the only field that may edit / delete a note. Firm
//   admins cannot override - the value of the visibility model would be
//   undermined otherwise. One exception (owner 2026-12-30): a note on no
//   case whose author has left the firm (deactivated, or now in another
//   firm) stays with the firm; firm admins see it (leftBehind) and may add
//   it to a case (assignLeftBehind). Nothing else about it can change.
//
// Source
//   typed    - body is the user's typed text
//   uploaded - body is text-extracted from a stored blob (storage_key)
// =============================================================================

interface NoteRow {
  id: string;
  case_id: string | null;
  case_title?: string | null;
  author_user_id: string;
  author_name: string | null;
  visibility: CaseNoteVisibility;
  source: CaseNoteSource;
  title: string | null;
  body: string;
  storage_key: string | null;
  file_name: string | null;
  file_mime: string | null;
  file_size: number | string | null;
  extraction_status: CaseNoteExtractionStatus | null;
  extraction_error: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

function iso(v: Date | string | null | undefined): string {
  if (!v) return '';
  return v instanceof Date ? v.toISOString() : new Date(v).toISOString();
}

function rowToNote(r: NoteRow): CaseNote {
  const note: CaseNote = {
    id: r.id,
    caseId: r.case_id ?? null,
    authorId: r.author_user_id,
    authorName: r.author_name ?? '',
    visibility: r.visibility,
    source: r.source,
    body: r.body,
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
  };
  if (r.title) note.title = r.title;
  if (r.case_title) note.caseTitle = r.case_title;
  if (r.source === 'uploaded' && r.storage_key) {
    note.file = {
      name: r.file_name ?? '',
      mime: r.file_mime ?? '',
      size: r.file_size != null ? Number(r.file_size) : 0,
      storageKey: r.storage_key,
      extractionStatus: r.extraction_status ?? 'failed',
      ...(r.extraction_error ? { extractionError: r.extraction_error } : {}),
    };
  }
  return note;
}

const SELECT_WITH_AUTHOR = `
  select n.id, n.case_id, n.author_user_id, u.name as author_name,
         n.visibility, n.source, n.title, n.body,
         n.storage_key, n.file_name, n.file_mime, n.file_size,
         n.extraction_status, n.extraction_error,
         n.created_at, n.updated_at
  from case_notes n
  left join users u on u.id = n.author_user_id
`;

export interface NoteAccessCtx {
  firmId: string;
  viewerUserId: string;
}

export interface CreateTypedNoteInput {
  /** my-notes (0171): left out = a note that is not on a case yet (always private). */
  caseId?: string | undefined;
  title?: string | undefined;
  body: string;
  visibility?: CaseNoteVisibility | undefined;
}

export interface FinalizeUploadedNoteInput {
  caseId?: string | undefined;
  title?: string | undefined;
  visibility?: CaseNoteVisibility | undefined;
  storageKey: string;
  fileName: string;
  fileMime: string;
  fileSize: number;
}

export interface UpdateNoteInput {
  title?: string | undefined;
  body?: string | undefined;
  visibility?: CaseNoteVisibility | undefined;
  /** my-notes: a case id adds the note to that case (or moves it); null
   *  takes it off its case (it becomes private). Left out = unchanged. */
  caseId?: string | null | undefined;
}

export type MyNotesFilter = 'all' | 'loose' | 'on-case';

export interface MyNotesQuery {
  filter?: MyNotesFilter | undefined;
  q?: string | undefined;
  limit?: number | undefined;
}

/** A note with no case is only ever private (0171 check). */
function visibilityFor(caseId: string | null | undefined, wanted: CaseNoteVisibility | undefined): CaseNoteVisibility {
  return caseId ? wanted ?? 'shared' : 'private';
}

/** ILIKE pattern for a plain search text (%, _ and \ taken literally). */
export function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** Upload keys this firm's notes may use: the case's folder, or the
 *  author's own "my notes" folder. A key from anywhere else is refused, so
 *  finalize can never read another firm's (or person's) file. */
export function noteKeyPrefix(firmId: string, caseId: string | null | undefined, userId: string): string {
  return caseId ? `case-notes/${firmId}/${caseId}/` : `case-notes/${firmId}/mine/${userId}/`;
}

/** The case is this firm's and (0144) visible to the viewer. */
async function caseBelongsToFirm(caseId: string, firmId: string, viewerUserId: string): Promise<boolean> {
  const sql = db();
  if (!sql) throw new Error('case-notes service requires DATABASE_URL');
  const rows = await sql<Array<{ id: string }>>`
    select c.id from cases c where c.id::text = ${caseId} and c.firm_id = ${firmId}::uuid
      and c.deleted_at is null
      and ${caseVisible(sql, 'c', viewerUserId)} limit 1
  `;
  return rows.length > 0;
}

export const caseNotesService = {
  /**
   * List notes the viewer is allowed to see on this case:
   *   - All shared notes (firm-scoped via firm_id)
   *   - Their own private notes
   * Ordered newest-first.
   */
  async list(caseId: string, ctx: NoteAccessCtx): Promise<CaseNote[]> {
    const sql = db();
    if (!sql) return [];
    if (!(await caseBelongsToFirm(caseId, ctx.firmId, ctx.viewerUserId))) return [];

    const rows = await sql<NoteRow[]>`
      ${sql.unsafe(SELECT_WITH_AUTHOR)}
      where n.firm_id = ${ctx.firmId}::uuid
        and n.case_id = ${caseId}::uuid
        and (
          n.visibility = 'shared'
          or n.author_user_id = ${ctx.viewerUserId}::uuid
        )
      order by n.created_at desc
    `;
    return rows.map(rowToNote);
  },

  /**
   * Fetch a single note. Returns undefined when the note doesn't exist or
   * the viewer isn't allowed to see it (private notes by other authors).
   * Callers should return 404 for both - we don't disclose existence.
   */
  async get(noteId: string, ctx: NoteAccessCtx): Promise<CaseNote | undefined> {
    const sql = db();
    if (!sql) return undefined;
    const rows = await sql<NoteRow[]>`
      ${sql.unsafe(SELECT_WITH_AUTHOR)}
      where n.id::text = ${noteId}
        and n.firm_id = ${ctx.firmId}::uuid
        and ${caseIdVisible(sql, 'n.case_id', ctx.viewerUserId)}
        and (
          n.visibility = 'shared'
          or n.author_user_id = ${ctx.viewerUserId}::uuid
        )
      limit 1
    `;
    return rows[0] ? rowToNote(rows[0]) : undefined;
  },

  /**
   * Bulk fetch by ids - used by the drafting integration when a request
   * specifies an explicit noteIds whitelist. Access rules are identical to
   * `list` (shared OR author === viewer), so a request for someone else's
   * private note id silently drops it from the result.
   */
  async getByIds(noteIds: string[], caseId: string, ctx: NoteAccessCtx): Promise<CaseNote[]> {
    if (noteIds.length === 0) return [];
    const sql = db();
    if (!sql) return [];
    const rows = await sql<NoteRow[]>`
      ${sql.unsafe(SELECT_WITH_AUTHOR)}
      where n.firm_id = ${ctx.firmId}::uuid
        and n.case_id = ${caseId}::uuid
        and n.id::text = any(${noteIds}::text[])
        and ${caseIdVisible(sql, 'n.case_id', ctx.viewerUserId)}
        and (
          n.visibility = 'shared'
          or n.author_user_id = ${ctx.viewerUserId}::uuid
        )
      order by n.created_at desc
    `;
    return rows.map(rowToNote);
  },

  async createTyped(
    input: CreateTypedNoteInput,
    ctx: NoteAccessCtx,
  ): Promise<CaseNote | undefined> {
    const sql = db();
    if (!sql) throw new Error('case-notes service requires DATABASE_URL');
    if (input.caseId && !(await caseBelongsToFirm(input.caseId, ctx.firmId, ctx.viewerUserId))) return undefined;

    const visibility = visibilityFor(input.caseId, input.visibility);
    const rows = await sql<Array<{ id: string }>>`
      insert into case_notes (
        firm_id, case_id, author_user_id, visibility, source, title, body
      ) values (
        ${ctx.firmId}::uuid, ${input.caseId ?? null}::uuid, ${ctx.viewerUserId}::uuid,
        ${visibility}::case_note_visibility, 'typed'::case_note_source,
        ${input.title ?? null}, ${input.body}
      )
      returning id
    `;
    return this.get(rows[0]!.id, ctx);
  },

  /**
   * Create an uploaded note. The client has already PUT the file to
   * storage; we record metadata, fetch the bytes back, run extraction,
   * and store the extracted text on the row. Extraction failure is NOT
   * fatal - the note persists with extraction_status='failed' so the
   * advocate can still see the file, just without AI-readable text.
   */
  async finalizeUpload(
    input: FinalizeUploadedNoteInput,
    ctx: NoteAccessCtx,
  ): Promise<CaseNote | undefined> {
    const sql = db();
    if (!sql) throw new Error('case-notes service requires DATABASE_URL');
    if (input.caseId && !(await caseBelongsToFirm(input.caseId, ctx.firmId, ctx.viewerUserId))) return undefined;
    if (!input.storageKey.startsWith(noteKeyPrefix(ctx.firmId, input.caseId, ctx.viewerUserId))) return undefined;
    // my-notes review: a file already behind a note can't be claimed again
    // (deleting the copy would delete the other person's file).
    const [taken] = await sql<Array<{ id: string }>>`select id from case_notes where storage_key = ${input.storageKey} limit 1`;
    if (taken) return undefined;

    const visibility = visibilityFor(input.caseId, input.visibility);

    // Run extraction BEFORE the insert so we can write the body and status
    // atomically. Failed extraction yields an empty body + status='failed'.
    let body = '';
    let extractionStatus: CaseNoteExtractionStatus = 'pending';
    let extractionError: string | null = null;
    try {
      const obj = await storage().getObject(input.storageKey);
      if (!obj) {
        extractionStatus = 'failed';
        extractionError = 'Uploaded file could not be read from storage';
      } else {
        const result = await extractText({
          body: obj.body,
          mime: input.fileMime,
          fileName: input.fileName,
        });
        if (result.ok) {
          body = result.text;
          extractionStatus = 'ok';
        } else {
          extractionStatus = 'failed';
          extractionError = result.error;
        }
      }
    } catch (err) {
      logger.warn({ err, storageKey: input.storageKey }, 'note extraction wrapper failed');
      extractionStatus = 'failed';
      extractionError = err instanceof Error ? err.message : 'Extraction failed';
    }

    let rows: Array<{ id: string }>;
    try {
      rows = await sql<Array<{ id: string }>>`
        insert into case_notes (
          firm_id, case_id, author_user_id, visibility, source, title, body,
          storage_key, file_name, file_mime, file_size,
          extraction_status, extraction_error
        ) values (
          ${ctx.firmId}::uuid, ${input.caseId ?? null}::uuid, ${ctx.viewerUserId}::uuid,
          ${visibility}::case_note_visibility, 'uploaded'::case_note_source,
          ${input.title ?? null}, ${body},
          ${input.storageKey}, ${input.fileName}, ${input.fileMime}, ${input.fileSize},
          ${extractionStatus}::case_note_extraction_status, ${extractionError}
        )
        returning id
      `;
    } catch (err) {
      // 0174: another save claimed the same file a moment earlier. Same
      // answer as the check above: this one is refused.
      const e = err as { code?: string; constraint_name?: string; constraint?: string };
      if (e.code === '23505' && (e.constraint_name ?? e.constraint) === 'case_notes_storage_key_uniq') return undefined;
      throw err;
    }
    return this.get(rows[0]!.id, ctx);
  },

  /**
   * Update author-owned fields. The note's source/file metadata is
   * immutable - to "change" an uploaded note's text the user deletes
   * and re-uploads.
   *
   * Returns undefined when the note doesn't exist OR the viewer isn't
   * the author. Callers should return 404 (uniform with `get`) so
   * a permission failure doesn't reveal which note exists.
   */
  async update(
    noteId: string,
    patch: UpdateNoteInput,
    ctx: NoteAccessCtx,
  ): Promise<CaseNote | undefined> {
    const sql = db();
    if (!sql) throw new Error('case-notes service requires DATABASE_URL');
    const move = patch.caseId !== undefined;
    const target = patch.caseId ?? null;
    // my-notes: the new case must be this firm's and visible to the author.
    if (move && target && !(await caseBelongsToFirm(target, ctx.firmId, ctx.viewerUserId))) return undefined;
    const wanted = (patch.visibility ?? null) as string | null;
    const rows = await sql<Array<{ id: string }>>`
      update case_notes n set
        title      = coalesce(${patch.title ?? null}, title),
        body       = coalesce(${patch.body ?? null}, body),
        case_id    = case when ${move} then ${target}::uuid else case_id end,
        visibility = case
          when (case when ${move} then ${target}::uuid else case_id end) is null then 'private'::case_note_visibility
          when ${move} and case_id is null and ${wanted}::case_note_visibility is null then 'shared'::case_note_visibility
          else coalesce(${wanted}::case_note_visibility, visibility)
        end
      where id::text = ${noteId}
        and firm_id = ${ctx.firmId}::uuid
        and author_user_id = ${ctx.viewerUserId}::uuid
        and ${caseIdVisible(sql, 'n.case_id', ctx.viewerUserId)}
      returning id
    `;
    return rows[0] ? this.get(rows[0].id, ctx) : undefined;
  },

  /**
   * my-notes: the viewer's own notes across every case they can still see,
   * plus the ones not on a case yet. Most recently changed first. A colleague's
   * shared notes stay on the case page; this is "what I wrote".
   */
  async mine(ctx: NoteAccessCtx, query: MyNotesQuery = {}): Promise<CaseNote[]> {
    const sql = db();
    if (!sql) return [];
    const filter = query.filter ?? 'all';
    const q = query.q?.trim() ?? '';
    const limit = Math.min(Math.max(query.limit ?? 200, 1), 500);
    const rows = await sql<NoteRow[]>`
      select n.id, n.case_id, c.title as case_title, n.author_user_id, u.name as author_name,
             n.visibility, n.source, n.title, n.body,
             n.storage_key, n.file_name, n.file_mime, n.file_size,
             n.extraction_status, n.extraction_error,
             n.created_at, n.updated_at
      from case_notes n
      left join users u on u.id = n.author_user_id
      left join cases c on c.id = n.case_id and c.firm_id = n.firm_id and c.deleted_at is null
      where n.firm_id = ${ctx.firmId}::uuid
        and n.author_user_id = ${ctx.viewerUserId}::uuid
        and (n.case_id is null or c.id is not null)
        and ${caseIdVisible(sql, 'n.case_id', ctx.viewerUserId)}
        and (${filter} = 'all'
          or (${filter} = 'loose' and n.case_id is null)
          or (${filter} = 'on-case' and n.case_id is not null))
        and (${q} = '' or n.title ilike ${likePattern(q)} or n.body ilike ${likePattern(q)}
          or c.title ilike ${likePattern(q)} or n.file_name ilike ${likePattern(q)})
      order by n.updated_at desc
      limit ${limit}
    `;
    return rows.map(rowToNote);
  },

  /**
   * Owner 2026-12-30: notes on no case written by someone who has left the
   * firm stay with the firm. Firm admins (the route checks admin.users) see
   * them here. "Left" = account deactivated, or the person is now in another
   * firm. A suspended member has not left: their notes stay private. Nor has
   * someone whose account erasure is pending (DPDP): those notes are erased.
   */
  async leftBehind(ctx: NoteAccessCtx): Promise<CaseNote[]> {
    const sql = db();
    if (!sql) return [];
    const rows = await sql<NoteRow[]>`
      ${sql.unsafe(SELECT_WITH_AUTHOR)}
      where n.firm_id = ${ctx.firmId}::uuid
        and n.case_id is null
        and (u.status = 'deactivated' or u.firm_id is distinct from n.firm_id)
        -- A person who asked for their account to be erased (DPDP) has not
        -- handed their notes to the firm: they stay private and are erased.
        and u.scheduled_purge_at is null and u.deleted_at is null
      order by n.updated_at desc
      limit 500
    `;
    return rows.map(rowToNote);
  },

  /**
   * A firm admin adds a note left behind by a former member to one of the
   * firm's cases (one the admin can see). It becomes a shared note on that
   * case, so the team working the case sees it. The author stays the person
   * who wrote it. undefined = not such a note, or not such a case.
   */
  async assignLeftBehind(noteId: string, caseId: string, ctx: NoteAccessCtx): Promise<CaseNote | undefined> {
    const sql = db();
    if (!sql) throw new Error('case-notes service requires DATABASE_URL');
    if (!(await caseBelongsToFirm(caseId, ctx.firmId, ctx.viewerUserId))) return undefined;
    const rows = await sql.begin(async (tx) => {
      // The author's row is locked for the check, so an erasure request or a
      // return to the firm at the same moment is seen, not raced.
      const [author] = await tx<Array<{ id: string }>>`
        select u.id from case_notes n join users u on u.id = n.author_user_id
        where n.id::text = ${noteId} and n.firm_id = ${ctx.firmId}::uuid
        for share of u
      `;
      if (!author) return [] as Array<{ id: string }>;
      return tx<Array<{ id: string }>>`
        update case_notes n set
          case_id    = ${caseId}::uuid,
          visibility = 'shared'::case_note_visibility
        from users u
        where n.id::text = ${noteId}
          and n.firm_id = ${ctx.firmId}::uuid
          and n.case_id is null
          and u.id = n.author_user_id
          and (u.status = 'deactivated' or u.firm_id is distinct from n.firm_id)
          -- A person who asked for their account to be erased (DPDP) has not
          -- handed their notes to the firm: they stay private and are erased.
          and u.scheduled_purge_at is null and u.deleted_at is null
        returning n.id
      `;
    });
    return rows[0] ? this.get(rows[0].id, ctx) : undefined;
  },

  async delete(noteId: string, ctx: NoteAccessCtx): Promise<boolean> {
    const sql = db();
    if (!sql) throw new Error('case-notes service requires DATABASE_URL');
    // Read storage_key first so we can clean up the blob after the row is
    // gone. We only delete the row if the viewer is the author.
    const rows = await sql<Array<{ storage_key: string | null }>>`
      delete from case_notes n
      where id::text = ${noteId}
        and firm_id = ${ctx.firmId}::uuid
        and author_user_id = ${ctx.viewerUserId}::uuid
        and ${caseIdVisible(sql, 'n.case_id', ctx.viewerUserId)}
      returning storage_key
    `;
    const storageKey = rows[0]?.storage_key;
    if (storageKey) {
      // Storage cleanup is best-effort; a failure here leaves orphan bytes
      // but doesn't undo the row deletion. Logged so an operator can sweep.
      try {
        await storage().delete(storageKey);
      } catch (err) {
        logger.warn({ err, storageKey }, 'note storage cleanup failed');
      }
    }
    return rows.length > 0;
  },

  /**
   * Drafting-flow helper: returns the body text of accessible notes for the
   * case, ready to fold into the LLM user message. Honors the same access
   * rules as `list` (shared + own-private) and the optional id whitelist.
   * Returns an empty array when the case has no readable notes - caller
   * decides whether to render the banner.
   */
  async contextForDrafting(
    caseId: string,
    ctx: NoteAccessCtx,
    opts: { noteIds?: string[] } = {},
  ): Promise<Array<{ id: string; title: string; body: string }>> {
    const notes = opts.noteIds && opts.noteIds.length > 0
      ? await this.getByIds(opts.noteIds, caseId, ctx)
      : await this.list(caseId, ctx);
    return notes
      .filter((n) => n.body.trim().length > 0)
      .map((n) => ({
        id: n.id,
        title: n.title ?? '(untitled)',
        body: n.body,
      }));
  },
};
