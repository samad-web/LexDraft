import type { DiaryEntry } from '@lexdraft/types';
import type { TransactionSql } from 'postgres';
import { db } from '../db/client';
import { addHearingOnDate, advanceCaseNextHearing, syncCaseNextHearing } from './hearings.service';
import { caseVisible, linkedRowVisible } from './case-access';

// 0144: an entry whose case (by id, else by case name) is hidden from the
// signed-in user is left out of the list and is "not found" by id.
const VIS = { caseIdCol: 'd.case_id', labelCol: 'd.case_label', firmCol: 'd.firm_id' };

interface ListRow {
  id: string;
  entry_date: string | Date;
  entry_time: string;
  kind: DiaryEntry['kind'];
  case_label: string;
  cnr: string;
  detail: string;
  forum: string;
  bench: string | null;
  next_hearing_date: string | Date | null;
  reminder_offset_days: number | null;
  attachment_file_name: string | null;
  attachment_mime: string | null;
  attachment_size_bytes: number | null;
  case_id: string | null;
}
interface DetailRow extends ListRow {
  attachment_base64: string | null;
}

function dateOnly(v: string | Date): string {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return v.slice(0, 10);
}

function fromListRow(r: ListRow): DiaryEntry {
  const base: DiaryEntry = {
    id: r.id,
    date: dateOnly(r.entry_date),
    time: r.entry_time,
    kind: r.kind,
    caseLabel: r.case_label,
    cnr: r.cnr,
    detail: r.detail,
    forum: r.forum,
    bench: r.bench ?? '',
    nextHearingDate: r.next_hearing_date ? dateOnly(r.next_hearing_date) : null,
    reminderOffsetDays: r.reminder_offset_days,
    caseId: r.case_id ?? null,
  };
  if (r.attachment_file_name) base.attachmentFileName = r.attachment_file_name;
  if (r.attachment_mime) base.attachmentMime = r.attachment_mime;
  if (r.attachment_size_bytes !== null) base.attachmentSize = r.attachment_size_bytes;
  return base;
}

function fromDetailRow(r: DetailRow): DiaryEntry {
  const base = fromListRow(r);
  if (r.attachment_base64) base.attachmentBase64 = r.attachment_base64;
  return base;
}

const MAX_ATTACHMENT_BYTES = 12 * 1024 * 1024; // 12 MB

function validateAttachment(input: Partial<DiaryEntry>): void {
  if (!input.attachmentBase64) return;
  // base64 expansion ratio ≈ 4/3; cap the encoded string at 16 MB so the
  // body parser limit (16 MB) is never the surprise.
  if (input.attachmentBase64.length > 16 * 1024 * 1024) {
    throw Object.assign(new Error('Attachment exceeds 12 MB cap'), { status: 413 });
  }
  if (input.attachmentSize && input.attachmentSize > MAX_ATTACHMENT_BYTES) {
    throw Object.assign(new Error('Attachment exceeds 12 MB cap'), { status: 413 });
  }
  // PDFs only for now — that's what the UI offers and the column will hold
  // anything text-encodable, but enforcing the type keeps the surface honest.
  if (input.attachmentMime && input.attachmentMime !== 'application/pdf') {
    throw Object.assign(new Error('Only PDF attachments are supported on diary entries'), { status: 415 });
  }
}

type Tx = TransactionSql<{}>;

/** The case id when it is a live case in this firm; else a 404. */
async function liveCaseId(tx: Tx, firmId: string, caseId: string): Promise<string> {
  const [hit] = await tx<Array<{ id: string }>>`
    select c.id from cases c
    where c.id::text = ${caseId} and c.firm_id = ${firmId}::uuid and c.deleted_at is null
      and ${caseVisible(tx, 'c')}
    limit 1
  `;
  if (!hit) throw Object.assign(new Error('That case was not found or has been deleted'), { status: 404 });
  return hit.id;
}

/**
 * Item 15: a next date written in the diary reaches the Calendar. When the
 * entry is filed under a case and records a next date (today or later), the
 * case gets a hearing that day (source 'diary', which the eCourts sync does
 * not delete) unless it already has one, and the case's next date moves to
 * it when that is the earliest date still to come.
 */
async function hearingFromNextDate(tx: Tx, firmId: string, row: ListRow): Promise<void> {
  if (!row.case_id || !row.next_hearing_date) return;
  const next = dateOnly(row.next_hearing_date);
  await addHearingOnDate(tx, {
    firmId,
    caseId: row.case_id,
    date: next,
    court: row.forum,
    judge: row.bench,
    source: 'diary',
    diaryEntryId: row.id,
  });
  await advanceCaseNextHearing(tx, row.case_id, next, dateOnly(row.entry_date));
}

/**
 * Removes the hearing a diary entry made (source 'diary'), unless it is still
 * the entry's case and date, is in the past, or has an outcome recorded. The
 * case's next date is then recomputed from its hearings, as for any deleted
 * hearing.
 */
async function dropEntryHearing(tx: Tx, entryId: string, keepCaseId: string | null, keepDate: string | null): Promise<void> {
  const dropped = await tx<Array<{ case_id: string }>>`
    delete from hearings
    where diary_entry_id = ${entryId}::uuid
      and source = 'diary'
      and outcome is null
      and hearing_date >= current_date
      and not (case_id is not distinct from ${keepCaseId}::uuid
               and hearing_date is not distinct from ${keepDate}::date)
    returning case_id
  `;
  for (const caseId of new Set(dropped.map((d) => d.case_id))) {
    await syncCaseNextHearing(tx, caseId);
  }
}

export const diaryService = {
  async list(firmId: string | null): Promise<DiaryEntry[]> {
    if (!firmId) return [];
    const sql = db();
    if (!sql) return [];
    const rows = await sql<ListRow[]>`
      select id, entry_date, entry_time, kind, case_label, cnr, detail, forum,
             bench, next_hearing_date, reminder_offset_days,
             attachment_file_name, attachment_mime, attachment_size_bytes,
             (select c.id from cases c where c.id = d.case_id and c.deleted_at is null) as case_id
      from diary_entries d
      where firm_id = ${firmId}::uuid
        and ${linkedRowVisible(sql, VIS)}
      order by entry_date asc, entry_time asc
    `;
    return rows.map(fromListRow);
  },

  async getWithAttachment(id: string, firmId: string | null): Promise<DiaryEntry | null> {
    if (!firmId) return null;
    const sql = db();
    if (!sql) return null;
    const rows = await sql<DetailRow[]>`
      select id, entry_date, entry_time, kind, case_label, cnr, detail, forum,
             bench, next_hearing_date, reminder_offset_days,
             attachment_file_name, attachment_mime, attachment_size_bytes,
             attachment_base64, (select c.id from cases c where c.id = d.case_id and c.deleted_at is null) as case_id
      from diary_entries d
      where id = ${id}::uuid and firm_id = ${firmId}::uuid
        and ${linkedRowVisible(sql, VIS)}
      limit 1
    `;
    if (!rows[0]) return null;
    return fromDetailRow(rows[0]);
  },

  async create(input: Omit<DiaryEntry, 'id'>, firmId: string | null): Promise<DiaryEntry> {
    if (!firmId) {
      throw Object.assign(new Error('No firm attached - cannot create diary entry'), { status: 422 });
    }
    validateAttachment(input);
    const sql = db();
    if (!sql) throw new Error('Database not configured');
    const row = await sql.begin(async (tx) => {
      const caseId = input.caseId ? await liveCaseId(tx, firmId, input.caseId) : null;
      // case_id null: the trigger (migration 0138) fills it from the CNR or title.
      const rows = await tx<ListRow[]>`
        insert into diary_entries
          (firm_id, entry_date, entry_time, kind, case_label, cnr, detail, forum,
           bench, next_hearing_date, reminder_offset_days,
           attachment_file_name, attachment_mime, attachment_size_bytes, attachment_base64, case_id)
        values
          (${firmId}::uuid, ${input.date}, ${input.time}, ${input.kind}, ${input.caseLabel},
           ${input.cnr}, ${input.detail}, ${input.forum},
           ${input.bench ?? ''}, ${input.nextHearingDate || null}, ${input.reminderOffsetDays ?? null},
           ${input.attachmentFileName ?? null}, ${input.attachmentMime ?? null},
           ${input.attachmentSize ?? null}, ${input.attachmentBase64 ?? null}, ${caseId}::uuid)
        returning id, entry_date, entry_time, kind, case_label, cnr, detail, forum,
                  bench, next_hearing_date, reminder_offset_days,
                  attachment_file_name, attachment_mime, attachment_size_bytes, case_id
      `;
      const created = rows[0]!;
      await hearingFromNextDate(tx, firmId, created);
      return created;
    });
    return fromListRow(row);
  },

  async update(
    id: string,
    patch: Partial<Omit<DiaryEntry, 'id'>>,
    firmId: string | null,
  ): Promise<DiaryEntry | undefined> {
    if (!firmId) return undefined;
    validateAttachment(patch);
    const sql = db();
    if (!sql) return undefined;
    // coalesce() only keeps a column when the caller omitted the field
    // entirely; nullable fields (nextHearingDate / reminderOffsetDays / caseId)
    // still need an explicit "clear" path, so those use a sentinel
    // distinguishing "not provided" (undefined) from "set to null".
    const hasNextHearingDate = Object.prototype.hasOwnProperty.call(patch, 'nextHearingDate');
    const hasReminderOffsetDays = Object.prototype.hasOwnProperty.call(patch, 'reminderOffsetDays');
    const hasCaseId = Object.prototype.hasOwnProperty.call(patch, 'caseId');
    const row = await sql.begin(async (tx) => {
      const [before] = await tx<Array<{ case_id: string | null; next_hearing_date: string | null }>>`
        select case_id, to_char(next_hearing_date, 'YYYY-MM-DD') as next_hearing_date
        from diary_entries d where id = ${id}::uuid and firm_id = ${firmId}::uuid
          and ${linkedRowVisible(tx, VIS)}
        for update
      `;
      if (!before) return undefined;
      const caseId = hasCaseId && patch.caseId ? await liveCaseId(tx, firmId, patch.caseId) : null;
      const rows = await tx<ListRow[]>`
        update diary_entries set
          entry_date             = coalesce(${patch.date ?? null}, entry_date),
          entry_time              = coalesce(${patch.time ?? null}, entry_time),
          kind                    = coalesce(${patch.kind ?? null}::diary_kind, kind),
          case_label              = coalesce(${patch.caseLabel ?? null}, case_label),
          cnr                     = coalesce(${patch.cnr ?? null}, cnr),
          detail                  = coalesce(${patch.detail ?? null}, detail),
          forum                   = coalesce(${patch.forum ?? null}, forum),
          bench                   = coalesce(${patch.bench ?? null}, bench),
          next_hearing_date       = case when ${hasNextHearingDate} then ${patch.nextHearingDate || null}::date else next_hearing_date end,
          reminder_offset_days    = case when ${hasReminderOffsetDays} then ${patch.reminderOffsetDays ?? null}::int else reminder_offset_days end,
          case_id                 = case when ${hasCaseId} then ${caseId}::uuid else case_id end,
          attachment_file_name    = coalesce(${patch.attachmentFileName ?? null}, attachment_file_name),
          attachment_mime         = coalesce(${patch.attachmentMime ?? null}, attachment_mime),
          attachment_size_bytes   = coalesce(${patch.attachmentSize ?? null}, attachment_size_bytes),
          attachment_base64       = coalesce(${patch.attachmentBase64 ?? null}, attachment_base64)
        where id = ${id}::uuid and firm_id = ${firmId}::uuid
        returning id, entry_date, entry_time, kind, case_label, cnr, detail, forum,
                  bench, next_hearing_date, reminder_offset_days,
                  attachment_file_name, attachment_mime, attachment_size_bytes, case_id
      `;
      const updated = rows[0];
      if (!updated) return undefined;
      const nextNow = updated.next_hearing_date ? dateOnly(updated.next_hearing_date) : null;
      if (before.case_id !== updated.case_id || before.next_hearing_date !== nextNow) {
        // The next date (or the case) changed: the hearing this entry made for
        // the old date goes, unless something was recorded on it.
        await dropEntryHearing(tx, id, updated.case_id, nextNow);
        await hearingFromNextDate(tx, firmId, updated);
      }
      return updated;
    });
    return row ? fromListRow(row) : undefined;
  },

  async remove(id: string, firmId: string | null): Promise<boolean> {
    if (!firmId) return false;
    const sql = db();
    if (!sql) return false;
    return sql.begin(async (tx) => {
      const owned = await tx`
        select 1 from diary_entries d where id = ${id}::uuid and firm_id = ${firmId}::uuid
          and ${linkedRowVisible(tx, VIS)}
      `;
      if (owned.length === 0) return false;
      // A hearing this entry made, still to come and untouched, goes with it.
      await dropEntryHearing(tx, id, null, null);
      const rows = await tx`
        delete from diary_entries where id = ${id}::uuid and firm_id = ${firmId}::uuid returning id
      `;
      return rows.length > 0;
    });
  },
};
