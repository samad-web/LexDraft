import type { DocumentRecord } from '@lexdraft/types';
import { db } from '../db/client';
import { SEED_DOCS } from '../data/seed';
import { storage } from './storage.service';
import { caseVisible, hiddenCaseIds, linkedRowVisible } from './case-access';

type Sql = NonNullable<ReturnType<typeof db>>;
/** 0144: the document (aliased `d`) is not on a case hidden from the viewer:
 *  by case id, or by its case_label when the 0089 trigger left case_id empty. */
function docVisible(sql: Sql) {
  return linkedRowVisible(sql, { caseIdCol: 'd.case_id', labelCol: 'd.case_label', firmCol: 'd.firm_id' });
}

/** 0144: true when `caseId` names a case of the firm hidden from the viewer
 *  (the route answers 404). A case id that names no case of the firm is not
 *  "hidden": it is ignored as before. */
export async function caseHiddenFromViewer(firmId: string | null, caseId: string | null | undefined): Promise<boolean> {
  if (!firmId || !caseId) return false;
  return (await hiddenCaseIds(firmId)).has(caseId);
}

interface DocRow {
  id: string;
  case_label: string;
  /** doc-sync: the linked matter (or, in lists, the one the label resolves to). */
  case_id?: string | null;
  name: string;
  type: string;
  updated_label: string;
  storage_key: string | null;
  file_name: string | null;
  file_mime: string | null;
  file_size: string | number | null;
  shared_with_client?: boolean;
  requires_acknowledgement?: boolean;
  signed_at?: Date | string | null;
  created_by_name?: string | null;
  parent_document_id?: string | null;
  parent_draft_id?: string | null;
  created_at?: Date | string | null;
}

const memory: (DocumentRecord & { id: string })[] = SEED_DOCS.map((d, i) => ({ ...d, id: `d${i + 1}` }));

/**
 * In-memory metadata for documents created in demo mode (no DATABASE_URL). DB
 * mode reads/writes columns directly. Keeps the legacy fileBase64 path alive
 * for clients that haven't migrated to the presigned-URL flow yet.
 */
interface MemFile {
  storageKey?: string;
  fileName: string;
  fileMime: string;
  fileSize: number;
  fileBase64?: string;
}
const memoryFiles = new Map<string, MemFile>();

/** Demo-mode Bin. */
const memoryBin: (DocumentRecord & { id: string; deletedAt: string })[] = [];

/** Days a document stays in the Bin before the daily sweep deletes it forever. */
export const BIN_DAYS = 30;

/** Remove a stored file once no document row points at it any more (a copy
 *  or a Matter Intelligence upload can share one file). Never throws: the
 *  row is already gone. */
async function deleteFileIfUnused(key: string | null): Promise<void> {
  if (!key) return;
  const sql = db();
  try {
    if (sql) {
      const [still] = await sql`select 1 from documents where storage_key = ${key} limit 1`;
      if (still) return;
    }
    await storage().delete(key);
  } catch {
    /* swallow */
  }
}

function fromRow(r: DocRow): DocumentRecord & { id: string } {
  const file: Partial<DocumentRecord> = r.storage_key
    ? {
        hasFile: true,
        storageKey: r.storage_key,
        fileName: r.file_name ?? undefined,
        fileMime: r.file_mime ?? undefined,
        fileSize: r.file_size != null ? Number(r.file_size) : undefined,
      }
    : {};
  const signedAtIso =
    r.signed_at instanceof Date ? r.signed_at.toISOString()
    : typeof r.signed_at === 'string' ? r.signed_at
    : undefined;
  return {
    id: r.id,
    case: r.case_label,
    ...(r.case_id !== undefined ? { caseId: r.case_id } : {}),
    name: r.name,
    type: r.type,
    updated: r.updated_label,
    kind: 'document',
    sharedWithClient: !!r.shared_with_client,
    requiresAcknowledgement: !!r.requires_acknowledgement,
    ...(signedAtIso ? { signedAt: signedAtIso } : {}),
    ...(r.created_by_name !== undefined ? { createdByName: r.created_by_name } : {}),
    ...(r.parent_document_id ? { parentDocumentId: r.parent_document_id } : {}),
    ...(r.parent_draft_id ? { parentDraftId: r.parent_draft_id } : {}),
    ...(r.created_at ? { createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at } : {}),
    ...file,
  };
}

function withFileFlags(rec: DocumentRecord & { id: string }): DocumentRecord {
  if (rec.hasFile) return rec;
  const f = memoryFiles.get(rec.id);
  if (!f) return { ...rec, kind: 'document' };
  return {
    ...rec,
    kind: 'document',
    hasFile: true,
    fileName: f.fileName,
    fileMime: f.fileMime,
    fileSize: f.fileSize,
    ...(f.storageKey ? { storageKey: f.storageKey } : {}),
  };
}

function withFileFull(rec: DocumentRecord & { id: string }): DocumentRecord {
  const flagged = withFileFlags(rec);
  if (!flagged.hasFile) return flagged;
  const f = memoryFiles.get(rec.id);
  if (!f || !f.fileBase64) return flagged;
  return { ...flagged, fileBase64: f.fileBase64 };
}

export interface CreateDocumentInput extends Omit<DocumentRecord, 'id'> {
  fileName?: string;
  fileMime?: string;
  fileSize?: number;
  fileBase64?: string;
  storageKey?: string;
  /** doc-sync: the matter picked for it (validated against the firm). */
  caseId?: string | null;
  /** team-docs: who made it, and what it is a copy of. */
  createdBy?: string | null;
  parentDocumentId?: string | null;
  parentDraftId?: string | null;
}

export const documentsService = {
  async list(firmId: string | null): Promise<DocumentRecord[]> {
    if (!firmId) return [];
    const sql = db();
    if (sql) {
      const rows = await sql<DocRow[]>`
        select d.id, d.case_label,
               coalesce(d.case_id, matter_id_for_label(d.firm_id, d.case_label)) as case_id,
               d.name, d.type, d.updated_label,
               d.storage_key, d.file_name, d.file_mime, d.file_size,
               d.shared_with_client, d.requires_acknowledgement, d.signed_at,
               u.name as created_by_name, d.parent_document_id, d.parent_draft_id, d.created_at
        from documents d left join users u on u.id = d.created_by
        where d.firm_id = ${firmId}::uuid and d.deleted_at is null
          and ${docVisible(sql)}
        order by d.created_at desc
      `;
      return rows.map(fromRow).map(withFileFlags);
    }
    return memory.map(withFileFlags);
  },

  async get(id: string, firmId: string | null): Promise<DocumentRecord | undefined> {
    if (!firmId) return undefined;
    const sql = db();
    if (sql) {
      const rows = await sql<DocRow[]>`
        select d.id, d.case_label,
               coalesce(d.case_id, matter_id_for_label(d.firm_id, d.case_label)) as case_id,
               d.name, d.type, d.updated_label,
               d.storage_key, d.file_name, d.file_mime, d.file_size,
               d.shared_with_client, d.requires_acknowledgement, d.signed_at,
               u.name as created_by_name, d.parent_document_id, d.parent_draft_id, d.created_at
        from documents d left join users u on u.id = d.created_by
        where d.id::text = ${id} and d.firm_id = ${firmId}::uuid and d.deleted_at is null
          and ${docVisible(sql)} limit 1
      `;
      const row = rows[0];
      return row ? withFileFull(fromRow(row)) : undefined;
    }
    const rec = memory.find((d) => d.id === id);
    return rec ? withFileFull(rec) : undefined;
  },

  async create(input: CreateDocumentInput, firmId: string | null): Promise<DocumentRecord> {
    if (!firmId) {
      throw Object.assign(new Error('No firm attached - cannot create document'), { status: 422 });
    }
    const sql = db();
    if (sql) {
      // doc-sync: link the row to its matter by id. A picked matter (caseId,
      // checked to be this firm's and live) wins and its title becomes the
      // label; otherwise the label resolves to a matter only when exactly one
      // live matter has that title (matter_id_for_label, migration 0089).
      const rows = await sql<DocRow[]>`
        with target as (
          select c.id, c.title from cases c
          where c.id::text = ${input.caseId ?? ''} and c.firm_id = ${firmId}::uuid and c.deleted_at is null
            and ${caseVisible(sql, 'c')}
        )
        insert into documents (firm_id, case_label, case_id, name, type, updated_label,
                               created_by, parent_document_id, parent_draft_id,
                               storage_key, file_name, file_mime, file_size)
        values (${firmId}::uuid,
                coalesce((select title from target), ${input.case}),
                coalesce((select id from target), matter_id_for_label(${firmId}::uuid, ${input.case})),
                ${input.name}, ${input.type}, ${input.updated},
                ${input.createdBy ?? null}::uuid, ${input.parentDocumentId ?? null}::uuid, ${input.parentDraftId ?? null}::uuid,
                ${input.storageKey ?? null}, ${input.fileName ?? null},
                ${input.fileMime ?? null}, ${input.fileSize ?? null})
        returning id, case_label, case_id, name, type, updated_label,
                  storage_key, file_name, file_mime, file_size,
                  shared_with_client, requires_acknowledgement, signed_at
      `;
      const persisted = fromRow(rows[0]!);
      // If the legacy base64 path was used, persist the bytes via storage().
      if (input.fileBase64 && input.fileMime && input.fileName && typeof input.fileSize === 'number' && !input.storageKey) {
        // Sanitise the filename for the storage KEY only — the local driver's
        // safeKey() allows just [a-zA-Z0-9/_.-], so spaces and parentheses
        // (e.g. "VENKI PUBLICATION 138 notice.pdf", "AGREEMENT (1).pdf") would
        // otherwise be rejected as an "Invalid storage key". The DB keeps the
        // real display name; only the on-disk key is slugged. Mirrors the
        // presigned-upload path in documents.routes.ts.
        const safeName = input.fileName.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 200) || 'file';
        const key = `documents/${firmId}/${persisted.id}/${safeName}`;
        try {
          await storage().putObject({
            key,
            body: Buffer.from(input.fileBase64, 'base64'),
            contentType: input.fileMime,
          });
          // Verify the bytes are actually readable back before we mark the row
          // as file-bearing. This catches a storage backend that silently drops
          // the write (e.g. a sync-managed dir that dehydrates the file) so we
          // never leave a row that CLAIMS to have a file the engine can't read.
          const readback = await storage().getObject(key);
          if (!readback || readback.body.length === 0) {
            throw new Error('stored object could not be read back');
          }
        } catch (err) {
          // Roll back the phantom row — better to fail the upload loudly than to
          // create a metadata-only document that reads as empty forever.
          await sql`delete from documents where id = ${persisted.id}::uuid`.catch(() => {});
          throw Object.assign(
            new Error(`Uploaded file could not be stored: ${(err as Error).message}`),
            { status: 502 },
          );
        }
        await sql`
          update documents
          set storage_key = ${key}, file_name = ${input.fileName},
              file_mime = ${input.fileMime}, file_size = ${input.fileSize}
          where id = ${persisted.id}::uuid
        `;
        return withFileFlags({ ...persisted, storageKey: key, hasFile: true,
          fileName: input.fileName, fileMime: input.fileMime, fileSize: input.fileSize });
      }
      return withFileFlags(persisted);
    }

    // memory mode
    const stored = { case: input.case, name: input.name, type: input.type, updated: input.updated, id: `d${memory.length + 1}` };
    memory.unshift(stored);
    if (input.fileBase64 && input.fileMime && input.fileName && typeof input.fileSize === 'number') {
      memoryFiles.set(stored.id, {
        fileName: input.fileName,
        fileMime: input.fileMime,
        fileSize: input.fileSize,
        fileBase64: input.fileBase64,
      });
    }
    return withFileFlags(stored);
  },

  /** doc-sync: the engine's Word file for a saved draft, filed into Documents.
   *  One row per draft and document type (the main document, its companion
   *  affidavit): saving the draft again replaces that row's file and re-files
   *  it under the draft's matter, instead of adding another copy each time.
   *  The caller must have checked the draft is the signed-in user's. */
  async fileFromDraft(
    input: CreateDocumentInput & { parentDraftId: string },
    firmId: string,
  ): Promise<DocumentRecord> {
    const sql = db();
    if (sql && input.fileBase64 && input.fileMime && input.fileName) {
      const existing = await sql<Array<{ id: string }>>`
        select id from documents
        where firm_id = ${firmId}::uuid and parent_draft_id = ${input.parentDraftId}::uuid
          and type = ${input.type} and deleted_at is null
        order by created_at limit 1
      `;
      const id = existing[0]?.id;
      if (id) {
        await this.replaceFile(id, firmId, {
          fileName: input.fileName, fileMime: input.fileMime, body: Buffer.from(input.fileBase64, 'base64'),
        });
        const updated = await this.update(id, firmId, { name: input.name, case: input.case, caseId: input.caseId ?? null });
        if (updated) return updated;
      }
    }
    return this.create(input, firmId);
  },

  /** Attach an already-uploaded blob (presigned-URL flow) to a document row. */
  async attachStorage(
    id: string,
    firmId: string | null,
    file: { storageKey: string; fileName: string; fileMime: string; fileSize: number },
  ): Promise<DocumentRecord | undefined> {
    if (!firmId) return undefined;
    const sql = db();
    if (sql) {
      const rows = await sql<DocRow[]>`
        update documents d set
          storage_key = ${file.storageKey},
          file_name   = ${file.fileName},
          file_mime   = ${file.fileMime},
          file_size   = ${file.fileSize},
          -- INVALIDATE the extracted-text cache: a new file replaces the old
          -- content, so the cached text (and its size stamp) no longer apply.
          -- Nulled here; caseDocumentText re-extracts and re-caches on next read.
          extracted_text        = null,
          extracted_empty       = null,
          extracted_source_size = null,
          extracted_at          = null,
          updated_label = 'just now'
        where id::text = ${id} and firm_id = ${firmId}::uuid and deleted_at is null
          and ${docVisible(sql)}
        returning id, case_label, case_id, name, type, updated_label,
                  storage_key, file_name, file_mime, file_size,
                  shared_with_client, requires_acknowledgement, signed_at
      `;
      const row = rows[0];
      return row ? withFileFlags(fromRow(row)) : undefined;
    }
    const rec = memory.find((d) => d.id === id);
    if (!rec) return undefined;
    memoryFiles.set(id, { ...file });
    return withFileFlags(rec);
  },

  /** Replace a document's file (import-edit-document: the edited Word copy on
   *  each save). The new bytes go to a fresh key and are read back before the row
   *  points at them; only then is the old blob deleted, so a failed write never
   *  leaves the row without a file. */
  async replaceFile(
    id: string,
    firmId: string | null,
    file: { fileName: string; fileMime: string; body: Buffer },
  ): Promise<DocumentRecord | undefined> {
    if (!firmId) return undefined;
    const old = await this.getStorageKey(id, firmId);
    const safeName = file.fileName.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 200) || 'file';
    const key = `documents/${firmId}/${id}/${Date.now()}-${safeName}`;
    await storage().putObject({ key, body: file.body, contentType: file.fileMime });
    const readback = await storage().getObject(key);
    if (!readback || readback.body.length === 0) {
      throw Object.assign(new Error('stored object could not be read back'), { status: 502 });
    }
    const rec = await this.attachStorage(id, firmId, {
      storageKey: key, fileName: file.fileName, fileMime: file.fileMime, fileSize: file.body.length,
    });
    if (old && old.key !== key) await storage().delete(old.key).catch(() => {});
    return rec;
  },

  /** Patch metadata. Only the four user-editable fields are accepted; storage
   *  and portal flags have their own endpoints. Returns `undefined` if the
   *  row doesn't exist or is in a different firm (treated as 404 upstream). */
  async update(
    id: string,
    firmId: string | null,
    patch: { name?: string; type?: string; case?: string; caseId?: string | null },
  ): Promise<DocumentRecord | undefined> {
    if (!firmId) return undefined;
    const sql = db();
    if (sql) {
      // Only set columns that were actually supplied in the patch; coalesce
      // through the existing value otherwise. doc-sync: a picked matter
      // (caseId) sets both the link and the label; a new label alone re-links
      // to the single live matter with that title (or unlinks).
      const rows = await sql<DocRow[]>`
        with target as (
          select c.id, c.title from cases c
          where c.id::text = ${patch.caseId ?? ''} and c.firm_id = ${firmId}::uuid and c.deleted_at is null
            and ${caseVisible(sql, 'c')}
        )
        update documents d set
          name          = coalesce(${patch.name ?? null}, name),
          type          = coalesce(${patch.type ?? null}, type),
          case_label    = coalesce((select title from target), ${patch.case ?? null}, case_label),
          case_id       = case
                            when exists (select 1 from target) then (select id from target)
                            when ${patch.case ?? null}::text is not null then matter_id_for_label(firm_id, ${patch.case ?? null})
                            else case_id
                          end,
          updated_label = 'just now'
        where id::text = ${id} and firm_id = ${firmId}::uuid and deleted_at is null
          and ${docVisible(sql)}
        returning id, case_label, case_id, name, type, updated_label,
                  storage_key, file_name, file_mime, file_size,
                  shared_with_client, requires_acknowledgement, signed_at
      `;
      const row = rows[0];
      return row ? withFileFlags(fromRow(row)) : undefined;
    }
    const rec = memory.find((d) => d.id === id);
    if (!rec) return undefined;
    if (patch.name !== undefined) rec.name = patch.name;
    if (patch.type !== undefined) rec.type = patch.type;
    if (patch.case !== undefined) rec.case = patch.case;
    rec.updated = 'just now';
    return withFileFlags(rec);
  },

  /** Move a document to the Bin (migration 0139). Every read leaves binned
   *  rows out; the stored file stays until it is deleted forever (purge) or
   *  the 30-day sweep (purgeExpired) removes it. Its secure links are revoked.
   *  Returns false if there is no live document with this id in the caller's
   *  firm. */
  async remove(id: string, firmId: string | null): Promise<boolean> {
    if (!firmId) return false;
    const sql = db();
    if (sql) {
      // The same statement revokes the secure links made from this document
      // (migration 0141): each holds its own copy of the file, so they would
      // otherwise keep opening until they expired. Not undone by restore.
      const binned = await sql<Array<{ id: string }>>`
        with binned as (
          update documents d set deleted_at = now()
          where id::text = ${id} and firm_id = ${firmId}::uuid and deleted_at is null
            and ${docVisible(sql)}
          returning id, firm_id
        ), revoked as (
          update share_links s set revoked_at = now(), revoked_reason = 'document_binned'
          from binned b
          where s.document_id = b.id and s.firm_id = b.firm_id and s.revoked_at is null
          returning s.id
        )
        select id::text as id from binned
      `;
      return binned.length > 0;
    }
    const idx = memory.findIndex((d) => d.id === id);
    if (idx < 0) return false;
    const [rec] = memory.splice(idx, 1);
    memoryBin.unshift({ ...rec!, deletedAt: new Date().toISOString() });
    return true;
  },

  /** The firm's Bin, most recently deleted first. */
  async listBin(firmId: string | null): Promise<DocumentRecord[]> {
    if (!firmId) return [];
    const sql = db();
    if (sql) {
      const rows = await sql<Array<DocRow & { deleted_at: Date | string }>>`
        select d.id, d.case_label, d.case_id, d.name, d.type, d.updated_label,
               d.storage_key, d.file_name, d.file_mime, d.file_size,
               d.shared_with_client, d.requires_acknowledgement, d.signed_at,
               u.name as created_by_name, d.parent_document_id, d.parent_draft_id, d.created_at,
               d.deleted_at
        from documents d left join users u on u.id = d.created_by
        where d.firm_id = ${firmId}::uuid and d.deleted_at is not null
          and ${docVisible(sql)}
        order by d.deleted_at desc
      `;
      return rows.map((r) => ({
        ...withFileFlags(fromRow(r)),
        deletedAt: r.deleted_at instanceof Date ? r.deleted_at.toISOString() : r.deleted_at,
      }));
    }
    return memoryBin.map((d) => withFileFlags(d));
  },

  /** Take a document out of the Bin. False if it is not in this firm's Bin. */
  async restore(id: string, firmId: string | null): Promise<boolean> {
    if (!firmId) return false;
    const sql = db();
    if (sql) {
      const rows = await sql<Array<{ id: string }>>`
        update documents d set deleted_at = null
        where id::text = ${id} and firm_id = ${firmId}::uuid and deleted_at is not null
          and ${docVisible(sql)}
        returning id
      `;
      return rows.length > 0;
    }
    const idx = memoryBin.findIndex((d) => d.id === id);
    if (idx < 0) return false;
    const [rec] = memoryBin.splice(idx, 1);
    const { deletedAt: _gone, ...live } = rec!;
    memory.unshift(live);
    return true;
  },

  /** Delete forever: the row and (best-effort) its stored file. By default
   *  only a binned document can be purged ("Delete forever" in the Bin);
   *  binnedOnly=false is for rolling back a row this request just made.
   *  The file is kept when another document row still points at it. */
  async purge(id: string, firmId: string | null, opts: { binnedOnly?: boolean } = {}): Promise<boolean> {
    if (!firmId) return false;
    const binnedOnly = opts.binnedOnly ?? true;
    const sql = db();
    if (sql) {
      // Delete the row first, then the file: a failure in between leaves an
      // unused file, never a row that points at a missing one.
      const deleted = await sql<Array<{ id: string; storage_key: string | null }>>`
        delete from documents d
        where id::text = ${id} and firm_id = ${firmId}::uuid
          and (${!binnedOnly} or deleted_at is not null)
          and ${docVisible(sql)}
        returning id, storage_key
      `;
      if (deleted.length === 0) return false;
      await deleteFileIfUnused(deleted[0]!.storage_key);
      return true;
    }
    const binIdx = memoryBin.findIndex((d) => d.id === id);
    if (binIdx >= 0) memoryBin.splice(binIdx, 1);
    else {
      const idx = binnedOnly ? -1 : memory.findIndex((d) => d.id === id);
      if (idx < 0) return false;
      memory.splice(idx, 1);
    }
    memoryFiles.delete(id);
    return true;
  },

  /** The daily sweep: documents in the Bin for longer than `days` are deleted
   *  forever, with their files. Returns how many were purged. */
  async purgeExpired(days = BIN_DAYS): Promise<number> {
    const sql = db();
    if (!sql) return 0;
    const gone = await sql<Array<{ id: string; storage_key: string | null }>>`
      delete from documents
      where deleted_at is not null and deleted_at < now() - make_interval(days => ${days})
      returning id, storage_key
    `;
    for (const g of gone) await deleteFileIfUnused(g.storage_key);
    return gone.length;
  },

  async getStorageKey(id: string, firmId: string | null): Promise<{ key: string; fileMime: string } | null> {
    if (!firmId) return null;
    const sql = db();
    if (sql) {
      const rows = await sql<Array<{ storage_key: string | null; file_mime: string | null }>>`
        select d.storage_key, d.file_mime from documents d
        where d.id::text = ${id} and d.firm_id = ${firmId}::uuid and d.deleted_at is null
          and ${docVisible(sql)} limit 1
      `;
      const row = rows[0];
      if (!row || !row.storage_key) return null;
      return { key: row.storage_key, fileMime: row.file_mime ?? 'application/octet-stream' };
    }
    const f = memoryFiles.get(id);
    if (!f || !f.storageKey) return null;
    return { key: f.storageKey, fileMime: f.fileMime };
  },

  /**
   * Gather the extracted TEXT of every document filed against a case label, so
   * the drafting engine can read the matter's papers (cheque, notice,
   * agreement, …) without the advocate re-attaching them. Files are extracted
   * on the fly - pdf-parse with an OCR fallback for scans, DOCX via mammoth -
   * because case documents are stored as raw files, not pre-extracted text.
   *
   * Best-effort: a file that can't be read is skipped (never throws), and the
   * total is capped so a huge matter can't blow the engine's prompt budget.
   */
  async caseDocumentText(
    caseLabel: string,
    firmId: string | null,
    /** doc-sync: the matter's id; a linked document is matched by it, so a
     *  renamed matter still feeds its papers to the engine. */
    caseId?: string | null,
  ): Promise<{ items: Array<{ name: string; text: string }>; unreadable: string[] }> {
    if (!firmId || (!caseLabel.trim() && !caseId)) return { items: [], unreadable: [] };
    const { extractText } = await import('../lib/text-extraction');
    const label = caseLabel.trim().toLowerCase();

    const all = await documentsService.list(firmId);
    const forCase = all.filter(
      (d) => d.kind === 'document' && (caseId && d.caseId
        ? d.caseId === caseId
        : !!label && (d.case ?? '').trim().toLowerCase() === label),
    );

    const out: Array<{ name: string; text: string }> = [];
    const unreadable: string[] = []; // attached but no bytes / no extractable text
    let budget = 60_000; // total chars fed to the engine across all docs
    const conn = db();
    for (const d of forCase) {
      if (!d.id) continue;
      if (budget <= 0) { unreadable.push(d.name); continue; }

      // 1. CACHE HIT. Extraction is EXPENSIVE — a large scanned PDF re-OCR'd on
      //    every draft took minutes, so the web fetch timed out and the doc's text
      //    never reached the engine. Read the cached text first; a row is a valid
      //    hit when it was extracted from the SAME file size that's on record now
      //    (a replaced/re-uploaded file has a different size and re-extracts).
      const sizeNow = d.fileSize != null ? Number(d.fileSize) : null;
      if (conn) {
        const cached = await conn<Array<{
          extracted_text: string | null;
          extracted_empty: boolean | null;
          extracted_source_size: string | number | null;
        }>>`
          select extracted_text, extracted_empty, extracted_source_size
          from documents where id = ${d.id}::uuid and firm_id = ${firmId}::uuid and deleted_at is null`;
        const row = cached[0];
        const cachedSize = row?.extracted_source_size != null ? Number(row.extracted_source_size) : null;
        const sizeMatches = sizeNow == null || cachedSize == null ? true : cachedSize === sizeNow;
        if (row && sizeMatches && (row.extracted_text != null || row.extracted_empty != null)) {
          if (row.extracted_empty) { unreadable.push(d.name); continue; }
          const cachedText = (row.extracted_text ?? '').trim();
          if (cachedText) {
            const clip = cachedText.slice(0, budget);
            budget -= clip.length;
            out.push({ name: d.name, text: clip });
            continue;
          }
        }
      }

      // 2. CACHE MISS — resolve the file bytes: storage object first, else legacy base64.
      let bytes: Buffer | null = null;
      let mime = d.fileMime ?? '';
      const full = await documentsService.get(d.id, firmId);
      if (full?.storageKey) {
        const obj = await storage().getObject(full.storageKey);
        if (obj) { bytes = obj.body; mime = mime || obj.contentType; }
      } else if (full?.fileBase64) {
        bytes = Buffer.from(full.fileBase64, 'base64');
      }
      // No stored bytes at all — the file was registered as metadata but its
      // content never landed in storage (e.g. an upload that didn't finalize).
      // Surface it so the UI can tell the advocate to re-upload, rather than
      // silently feeding the engine nothing.
      if (!bytes) { unreadable.push(d.name); continue; }

      const res = await extractText({
        body: bytes,
        mime,
        fileName: d.fileName ?? d.name,
      });
      const gotText = res.ok && res.text.trim().length > 0;
      // 3. PERSIST the result (positive OR negative) so the NEXT draft is instant.
      //    Best-effort: a cache-write failure must not break the read.
      if (conn) {
        try {
          await conn`
            update documents set
              extracted_text        = ${gotText ? res.text.trim() : null},
              extracted_empty       = ${!gotText},
              extracted_source_size = ${sizeNow},
              extracted_at          = now()
            where id = ${d.id}::uuid and firm_id = ${firmId}::uuid`;
        } catch {
          // ignore — we still return the freshly-extracted text below
        }
      }
      if (gotText) {
        const clip = res.text.trim().slice(0, budget);
        budget -= clip.length;
        out.push({ name: d.name, text: clip });
      } else {
        // Bytes present but nothing extractable (blank scan OCR failed, etc.).
        unreadable.push(d.name);
      }
    }
    return { items: out, unreadable };
  },
};
