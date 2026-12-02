import { createHash } from 'node:crypto';
import { db } from '../db/client';
import { storage } from './storage.service';
import { LAND_SERVICES, type LandFormFields, type LandListField, type LandResult, type LandService } from './tn-land-records.service';

// =============================================================================
// Saved copies of land records (build-docs/features/land-saved-copies.md).
// Every record a firm fetches is kept (latest copy per land), so it still opens
// when eservices.tn.gov.in is down. Firm-scoped on every query; never shared
// across firms; found by land (service + location + survey / patta), never by
// owner name. The PDF goes through storage(), which encrypts it at rest.
// =============================================================================

/** Services whose result is a record of a piece of land (not an application). */
const SAVEABLE = new Set<LandService>(['patta', 'a-register', 'fmb', 'poramboke', 'tslr-extract', 'tslr-sketch']);

export type LandPicks = Partial<Record<LandListField, string>>;

export interface SavedCopy {
  id: string;
  service: LandService;
  label: string;
  summary: Record<string, string>;
  fetchedAt: string;
}

const norm = (v: string | null | undefined): string => (v ?? '').toUpperCase().replace(/\s+/g, '');

/**
 * The land a search is for, as one comparable string; null when the service
 * isn't a land record or a part is missing. "12 / 3a" and "12/3A" match.
 */
export function landKey(service: LandService, picks: LandPicks, fields: LandFormFields): string | null {
  if (!SAVEABLE.has(service)) return null;
  const form = LAND_SERVICES[service].form;
  const parts = [picks.district, picks.taluk, picks.village].map(norm);
  if (form === 'urban') {
    parts.push(...[picks.ward, picks.block, picks.survey, picks.subdiv ?? fields.subdivNo].map(norm));
  } else {
    if (form === 'rural') parts.push(norm(fields.landType) || 'R');
    if (service === 'patta' && fields.viewBy === 'pt') parts.push('PT', norm(fields.pattaNo));
    else parts.push('SY', norm(fields.surveyNo), norm(fields.subdivNo ?? picks.subdiv));
  }
  return parts.some((p) => !p) ? null : parts.join('|');
}

/** A real record (not a "no records" page): the site's own document, or a page with details. */
export function isRecord(result: LandResult): boolean {
  return result.source === 'document' || result.fields.length > 0 || result.sections.some((s) => s.rows.length > 0);
}

function storageKey(firmId: string, service: LandService, key: string): string {
  return `land-records/${firmId}/${createHash('sha256').update(`${service}\0${key}`).digest('hex').slice(0, 40)}.pdf`;
}

function sqlOrThrow() {
  const sql = db();
  if (!sql) throw new Error('Saved land records need the database.');
  return sql;
}

type Row = { id: string; service: LandService; label: string; summary: Record<string, string>; fetched_at: Date };
const toCopy = (r: Row): SavedCopy => ({ id: r.id, service: r.service, label: r.label, summary: r.summary ?? {}, fetchedAt: r.fetched_at.toISOString() });

export const landSavedCopies = {
  /** Keep (or replace) the firm's copy of this land's record. Null when it isn't one to keep. */
  async save(firmId: string, userId: string, input: {
    service: LandService; picks: LandPicks; fields: LandFormFields; label: string;
    summary: Record<string, string>; result: LandResult; pdf: Buffer;
  }): Promise<SavedCopy | null> {
    const key = landKey(input.service, input.picks, input.fields);
    if (!key || !isRecord(input.result) || input.pdf.length === 0) return null;
    const sql = sqlOrThrow();
    const sk = storageKey(firmId, input.service, key);
    await storage().putObject({ key: sk, body: input.pdf, contentType: 'application/pdf' });
    const [row] = await sql<Row[]>`
      insert into land_records_saved (firm_id, user_id, service, land_key, label, summary, storage_key, file_size)
      values (${firmId}::uuid, ${userId}::uuid, ${input.service}, ${key}, ${input.label}, ${sql.json(input.summary)}, ${sk}, ${input.pdf.length})
      on conflict (firm_id, service, land_key) do update
        set user_id = excluded.user_id, label = excluded.label, summary = excluded.summary,
            storage_key = excluded.storage_key, file_size = excluded.file_size, fetched_at = now()
      returning id, service, label, summary, fetched_at`;
    return toCopy(row!);
  },

  /** The firm's copy of the land this search is for, if any. */
  async find(firmId: string, service: LandService, picks: LandPicks, fields: LandFormFields): Promise<SavedCopy | null> {
    const key = landKey(service, picks, fields);
    if (!key) return null;
    const [row] = await sqlOrThrow()<Row[]>`
      select id, service, label, summary, fetched_at from land_records_saved
      where firm_id = ${firmId}::uuid and service = ${service} and land_key = ${key}`;
    return row ? toCopy(row) : null;
  },

  /** Newest first; `q` matches the label (village, taluk, survey / patta no.). */
  async list(firmId: string, q?: string): Promise<SavedCopy[]> {
    const sql = sqlOrThrow();
    const like = q?.trim() ? `%${q.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
    const rows = await sql<Row[]>`
      select id, service, label, summary, fetched_at from land_records_saved
      where firm_id = ${firmId}::uuid ${like ? sql`and label ilike ${like}` : sql``}
      order by fetched_at desc limit 200`;
    return rows.map(toCopy);
  },

  async pdf(firmId: string, id: string): Promise<(SavedCopy & { pdf: Buffer; filename: string }) | null> {
    const [row] = await sqlOrThrow()<Array<Row & { storage_key: string }>>`
      select id, service, label, summary, fetched_at, storage_key from land_records_saved
      where firm_id = ${firmId}::uuid and id = ${id}::uuid`;
    if (!row) return null;
    const obj = await storage().getObject(row.storage_key);
    if (!obj) return null;
    const filename = `${row.label.replace(/[^\w.-]+/g, '_').slice(0, 100) || 'land-record'}_saved_${row.fetched_at.toISOString().slice(0, 10)}.pdf`;
    return { ...toCopy(row), pdf: obj.body, filename };
  },

  async remove(firmId: string, id: string): Promise<boolean> {
    const [row] = await sqlOrThrow()<Array<{ storage_key: string }>>`
      delete from land_records_saved where firm_id = ${firmId}::uuid and id = ${id}::uuid returning storage_key`;
    if (!row) return false;
    await storage().delete(row.storage_key).catch(() => {});
    return true;
  },
};
