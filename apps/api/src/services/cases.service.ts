import type { Case } from '@lexdraft/types';
import type { TransactionSql } from 'postgres';
import { db } from '../db/client';
import { SEED_CASES } from '../data/seed';
import { clientsService } from './clients.service';
import { ConflictError } from '../lib/errors';
import { caseVisible } from './case-access';

/**
 * Pull the opposing party out of a matter title. Indian filings overwhelmingly
 * use "X v. Y" / "X vs Y" / "X versus Y" - the right-hand-side is the
 * opposing party. Mirrors NewCaseModal.tsx's deriveOpposingFromTitle (same
 * regex) - that copy drives the LIVE pre-filing conflict check in the form;
 * this one persists the result so every LATER conflict check against this
 * case (conflicts.service.ts) can match a real column instead of re-guessing
 * from the title every time. See migration 0082.
 */
function deriveOpposingParty(title: string): string | null {
  const t = title.trim();
  if (!t) return null;
  const sep = /\s+(?:v\.?|vs\.?|versus)\s+/i;
  const parts = t.split(sep);
  if (parts.length < 2) return null;
  const rhs = parts.slice(1).join(' ').trim();
  return rhs.length > 0 ? rhs : null;
}

interface CaseRow {
  id: string;
  cnr: string;
  title: string;
  court: string;
  stage: string;
  client: string;
  status: Case['status'];
  next_hearing: string | Date | null;
  type: string;
  visible_to_client?: boolean;
  is_private?: boolean;
}

/** Detail-only row shape — includes the eCourts identity columns added in
 *  migration 0053. List queries deliberately skip these to keep the payload
 *  thin for case-grid views. */
interface CaseDetailRow extends CaseRow {
  est_code: string | null;
  court_code: number | null;
  district_code: number | null;
  state_code: number | null;
  filing_no: string | null;
  efil_no: string | null;
  judge: string | null;
  fir_no: string | null;
  fir_year: number | null;
  police_st_code: number | null;
  fir_details: string | null;
  ecourts_synced_at: string | Date | null;
  ecourts_link_status: string | null;
  ecourts_court_tier: string | null;
  ecourts_last_attempt_at: string | Date | null;
  ecourts_last_error: string | null;
}

/** eCourts connection state (migration 0085), detail responses only. Kept as
 *  a local extension of the shared Case type rather than a change to it. */
export interface EcourtsLinkFields {
  ecourtsLinkStatus: 'unlinked' | 'pending' | 'linked' | 'not_found' | 'error';
  ecourtsCourtTier: 'DC' | 'HC' | null;
  ecourtsLastAttemptAt: string | null;
  ecourtsLastError: string | null;
}

export type CaseDetail = Case & EcourtsLinkFields;

function fromRow(r: CaseRow): Case {
  const next =
    r.next_hearing instanceof Date
      ? r.next_hearing.toISOString().slice(0, 10)
      : (r.next_hearing ?? '');
  return {
    id: r.id,
    cnr: r.cnr,
    title: r.title,
    court: r.court,
    stage: r.stage,
    client: r.client,
    status: r.status,
    next,
    type: r.type,
    visibleToClient: r.visible_to_client ?? false,
    isPrivate: r.is_private ?? false,
  };
}

function tsToIso(v: string | Date | null): string | null {
  if (!v) return null;
  if (v instanceof Date) return v.toISOString();
  return v;
}

function fromDetailRow(r: CaseDetailRow): CaseDetail {
  return {
    ...fromRow(r),
    estCode:        r.est_code,
    courtCode:      r.court_code,
    districtCode:   r.district_code,
    stateCode:      r.state_code,
    filingNo:       r.filing_no,
    efilNo:         r.efil_no,
    judge:          r.judge,
    firNo:          r.fir_no,
    firYear:        r.fir_year,
    policeStCode:   r.police_st_code,
    firDetails:     r.fir_details,
    ecourtsSyncedAt: tsToIso(r.ecourts_synced_at),
    ecourtsLinkStatus: (r.ecourts_link_status ?? 'unlinked') as EcourtsLinkFields['ecourtsLinkStatus'],
    ecourtsCourtTier: (r.ecourts_court_tier as EcourtsLinkFields['ecourtsCourtTier']) ?? null,
    ecourtsLastAttemptAt: tsToIso(r.ecourts_last_attempt_at),
    ecourtsLastError: r.ecourts_last_error,
  };
}

// In-memory fallback (used only when DATABASE_URL is blank).
const memory: Case[] = [...SEED_CASES];

interface ListFilter {
  firmId: string | null;
  type?: string;
  q?: string;
  /** 'attention': live matters not yet working with eCourts (no CNR,
   *  waiting, CNR not found, or erroring) - the "Connect matters" view. */
  ecourts?: 'attention';
}

/** List rows carry the eCourts link status so the grid can badge it. */
export type CaseListItem = Case & { ecourtsLinkStatus: EcourtsLinkFields['ecourtsLinkStatus'] };

/**
 * phase1: after a matter is renamed, move the title shown on everything else
 * filed under it. Rows linked by id always follow; rows that only carry the
 * old title follow only when that title named this matter alone.
 *
 * tasks, limitations and expenses have a trigger (migration 0089) that
 * re-resolves case_id from the label whenever the label changes, so those
 * are only relabelled when the new title is unique in the firm; otherwise
 * the trigger would unlink them. They stay linked by id either way.
 */
async function carryRename(
  tx: TransactionSql<{}>,
  firmId: string,
  caseId: string,
  oldTitle: string,
  newTitle: string,
  onlyThis: boolean,
): Promise<void> {
  await tx`update hearings set case_label = ${newTitle} where case_id = ${caseId}::uuid`;
  for (const table of ['coverage_requests', 'physical_documents'] as const) {
    await tx`
      update ${tx(table)} set case_label = ${newTitle}
      where firm_id = ${firmId}::uuid
        and (case_id = ${caseId}::uuid
             or (${onlyThis} and case_id is null
                 and lower(trim(case_label)) = lower(trim(${oldTitle}))))
    `;
  }
  const uniq = await tx<Array<{ u: boolean | null }>>`
    select matter_id_for_label(${firmId}::uuid, ${newTitle}) = ${caseId}::uuid as u
  `;
  if (uniq[0]?.u === true) {
    for (const table of ['tasks', 'limitations', 'expenses'] as const) {
      await tx`
        update ${tx(table)} set case_label = ${newTitle}
        where firm_id = ${firmId}::uuid
          and (case_id = ${caseId}::uuid
               or (${onlyThis} and case_id is null
                   and lower(trim(case_label)) = lower(trim(${oldTitle}))))
      `;
    }
  }
  // Diary entries are linked by id (migration 0138). Their trigger keeps the
  // link while the label still names the linked case, so they follow the
  // rename even when the new title is shared with another case.
  await tx`
    update diary_entries set case_label = ${newTitle}
    where firm_id = ${firmId}::uuid
      and (case_id = ${caseId}::uuid
           or (${onlyThis} and case_id is null
               and lower(trim(case_label)) = lower(trim(${oldTitle}))))
  `;
  if (onlyThis) {
    await tx`
      update document_reviews set case_label = ${newTitle}
      where firm_id = ${firmId}::uuid and lower(trim(case_label)) = lower(trim(${oldTitle}))
    `;
  }
}

/**
 * All read paths require `firmId`. When the caller has no firm attachment we
 * return an empty list - never the global table - so cross-tenant data
 * leakage is impossible (cf. spec §10 tenant isolation).
 */
export const casesService = {
  async list(filter: ListFilter): Promise<Array<Case | CaseListItem>> {
    if (!filter.firmId) return [];
    const sql = db();
    if (sql) {
      const attention = filter.ecourts === 'attention';
      const rows = await sql<Array<CaseRow & { ecourts_link_status: string | null; ecourts_synced_at: string | Date | null }>>`
        select id, cnr, title, court, stage, client, status, next_hearing, type, visible_to_client,
               is_private, ecourts_link_status, ecourts_synced_at
        from cases
        where firm_id = ${filter.firmId}::uuid
          and deleted_at is null
          and ${caseVisible(sql, 'cases')}
          -- Hide sandbox / quick-study cases from the canonical matters list.
          -- They live in the same table but are managed by matter-intel UI.
          and kind = 'matter'
          and (${filter.type ?? null}::text is null or ${filter.type ?? null}::text = 'all'
               or lower(type) = lower(${filter.type ?? null}::text))
          and (${filter.q ?? null}::text is null
               or title ilike '%' || ${filter.q ?? null}::text || '%'
               or cnr   ilike '%' || ${filter.q ?? null}::text || '%')
          and (not ${attention}
               or (status in ('Active', 'Pending')
                   and ecourts_link_status in ('unlinked', 'pending', 'not_found', 'error')))
        order by next_hearing nulls last, title
      `;
      return rows.map((r) => ({
        ...fromRow(r),
        ecourtsLinkStatus: (r.ecourts_link_status ?? 'unlinked') as EcourtsLinkFields['ecourtsLinkStatus'],
        // quick win: "eCourts synced 3 h ago" in the cases list.
        ecourtsSyncedAt: tsToIso(r.ecourts_synced_at),
      }));
    }
    let out = memory;
    if (filter.type && filter.type !== 'all') out = out.filter((c) => c.type.toLowerCase() === filter.type!.toLowerCase());
    if (filter.q) {
      const q = filter.q.toLowerCase();
      out = out.filter((c) => c.title.toLowerCase().includes(q) || c.cnr.toLowerCase().includes(q));
    }
    return out;
  },

  async get(id: string, firmId: string | null): Promise<Case | CaseDetail | undefined> {
    if (!firmId) return undefined;
    const sql = db();
    if (sql) {
      // Detail path: pull the eCourts identity columns too. List path stays
      // lean (see `list` above) so per-row payloads on the grid don't bloat.
      const rows = await sql<CaseDetailRow[]>`
        select id, cnr, title, court, stage, client, status, next_hearing, type, visible_to_client,
               is_private, est_code, court_code, district_code, state_code, filing_no, efil_no, judge,
               fir_no, fir_year, police_st_code, fir_details, ecourts_synced_at,
               ecourts_link_status, ecourts_court_tier, ecourts_last_attempt_at, ecourts_last_error
        from cases where id::text = ${id} and firm_id = ${firmId}::uuid and deleted_at is null
          and ${caseVisible(sql, 'cases')}
        limit 1
      `;
      const row = rows[0];
      return row ? fromDetailRow(row) : undefined;
    }
    return memory.find((c) => c.id === id);
  },

  async create(input: Omit<Case, 'id'>, firmId: string | null): Promise<Case> {
    if (!firmId) {
      throw Object.assign(new Error('No firm attached - cannot create case'), { status: 422 });
    }
    const sql = db();
    if (sql) {
      let rows: CaseRow[];
      try {
        rows = await sql<CaseRow[]>`
          insert into cases (firm_id, cnr, title, court, stage, client, status, next_hearing, type, opposing_party)
          values (${firmId}::uuid, ${input.cnr}, ${input.title}, ${input.court}, ${input.stage},
                  ${input.client}, ${input.status}, ${input.next || null}, ${input.type},
                  ${deriveOpposingParty(input.title)})
          returning id, cnr, title, court, stage, client, status, next_hearing, type, visible_to_client
        `;
      } catch (err) {
        // A case with this CNR already exists for the firm (cases_firm_cnr_uq)
        // - e.g. clicking "Add to my cases" twice on the same eCourts result.
        // Surface a clear, actionable 409 instead of a raw 500 "Internal
        // Server Error" with no explanation.
        if (input.cnr && (err as { code?: string }).code === '23505') {
          // phase4: a deleted case still holds its CNR for 30 days - say where
          // it is instead of "already in your matters" (which it isn't, visibly).
          const [gone] = await sql<Array<{ title: string }>>`
            select title from cases
            where firm_id = ${firmId}::uuid and upper(trim(cnr)) = upper(trim(${input.cnr})) and deleted_at is not null
              and ${caseVisible(sql, 'cases')}
            limit 1`;
          if (gone) {
            throw new ConflictError(
              `This CNR belongs to "${gone.title}", which was deleted. Restore it from Cases → Recently deleted.`,
              { code: 'duplicate_cnr_deleted' },
            );
          }
          throw new ConflictError(`A case with CNR ${input.cnr} is already in your matters.`, { code: 'duplicate_cnr' });
        }
        throw err;
      }
      const created = fromRow(rows[0]!);
      // Register the client so it appears in the Clients directory. The
      // cases/clients join is by name; without this a case's client never
      // shows up in the register. No-throw and idempotent.
      await clientsService.ensureByName(created.client, firmId);
      return created;
    }
    const c: Case = { ...input, id: `c${memory.length + 1}` };
    memory.push(c);
    return c;
  },

  /**
   * phase4: whoever adds a matter leads it until someone reassigns it. Before
   * this a new matter had no lead, so a solo advocate got "only the lead can
   * invite co-counsel" on their own matter. Never fails the save.
   */
  async makeCreatorLead(caseId: string, userId: string | undefined, firmId: string | null): Promise<void> {
    const sql = db();
    if (!sql || !firmId || !userId) return;
    try {
      await sql`
        update cases set created_by_user_id = coalesce(created_by_user_id, ${userId}::uuid)
        where id = ${caseId}::uuid and firm_id = ${firmId}::uuid`;
      await sql`
        insert into case_assignments (case_id, user_id, role_on_case)
        select ${caseId}::uuid, u.id, 'lead' from users u
        where u.id = ${userId}::uuid and u.firm_id = ${firmId}::uuid
          and not exists (select 1 from case_assignments where case_id = ${caseId}::uuid and role_on_case = 'lead')
        on conflict (case_id, user_id) do nothing`;
    } catch {
      /* the matter is saved; the lead can be set from the matter page */
    }
  },

  async update(id: string, patch: Partial<Case>, firmId: string | null): Promise<Case | undefined> {
    if (!firmId) return undefined;
    const sql = db();
    if (sql) {
      // opposing_party is re-derived ONLY when title is actually being
      // updated (patch.title set) - when it's absent/null we must leave
      // the column untouched, not re-derive from the (unchanged) title and
      // risk clobbering a value that diverged for some other reason.
      const nextOpposingParty = patch.title ? deriveOpposingParty(patch.title) : null;
      // phase1: `next` is a date string; '' clears it. (coalesce('', date)
      // used to throw "Invalid time value", so editing any matter without a
      // next date failed, and a date could never be removed.)
      const nextDate = patch.next ? patch.next : null;
      // phase2: the next date is being changed - the hearing row that was made
      // from the old typed date leaves Hearings / Calendar (it stayed for ever).
      if (patch.next !== undefined) {
        await sql`
          delete from hearings h
          using cases c
          where c.id = h.case_id and c.id::text = ${id} and c.firm_id = ${firmId}::uuid
            and ${caseVisible(sql, 'c')}
            and h.source = 'next-date'
            and h.hearing_date = c.next_hearing
            and c.next_hearing is distinct from ${nextDate}::date
        `;
      }
      // doc-sync: a rename carries the matter's documents and drafts along.
      // Documents and drafts linked by id (drafts since 0152) always move;
      // unlinked ones move only when the old title named this matter alone,
      // so a rename never pulls in another matter's papers.
      if (patch.title) {
        const renamed = await sql.begin(async (tx) => {
          const before = await tx<Array<{ title: string; only: boolean }>>`
            select title, matter_id_for_label(firm_id, title) = id as only
            from cases where id::text = ${id} and firm_id = ${firmId}::uuid and deleted_at is null
              and ${caseVisible(tx, 'cases')}
          `;
          // 0144: a case the user can't see is not found (and not changed).
          if (!before[0]) return undefined;
          const rows = await tx<CaseRow[]>`
            update cases set
              cnr            = coalesce(${patch.cnr ?? null}, cnr),
              title          = ${patch.title!},
              court          = coalesce(${patch.court ?? null}, court),
              stage          = coalesce(${patch.stage ?? null}, stage),
              client         = coalesce(${patch.client ?? null}, client),
              status         = coalesce(${(patch.status ?? null) as string | null}, status),
              next_hearing   = case when ${patch.next !== undefined} then ${nextDate}::date else next_hearing end,
              type           = coalesce(${patch.type ?? null}, type),
              opposing_party = ${nextOpposingParty}
            where id::text = ${id} and firm_id = ${firmId}::uuid and deleted_at is null
            returning id, cnr, title, court, stage, client, status, next_hearing, type, visible_to_client, is_private
          `;
          const row = rows[0];
          if (!row) return undefined;
          const old = before[0];
          if (old && old.title.trim() !== row.title.trim()) {
            const onlyThis = old.only === true;
            await tx`
              update documents set case_label = ${row.title}, case_id = ${row.id}::uuid
              where firm_id = ${firmId}::uuid
                and (case_id = ${row.id}::uuid
                     or (${onlyThis} and case_id is null
                         and lower(trim(case_label)) = lower(trim(${old.title}))))
            `;
            // 0152: drafts linked by id always follow (and stay linked, even
            // when the new title is shared with another case); unlinked ones
            // that carry the old title follow, and get linked, only when that
            // title named this matter alone.
            await tx`
              update drafts set matter = ${row.title}, case_id = ${row.id}::uuid
              where firm_id = ${firmId}::uuid
                and (case_id = ${row.id}::uuid
                     or (${onlyThis} and case_id is null
                         and lower(trim(matter)) = lower(trim(${old.title}))))
            `;
            await carryRename(tx, firmId, row.id, old.title, row.title, onlyThis);
          }
          return row;
        });
        if (!renamed) return undefined;
        await clientsService.ensureByName(renamed.client, firmId);
        return fromRow(renamed);
      }
      const rows = await sql<CaseRow[]>`
        update cases set
          cnr            = coalesce(${patch.cnr ?? null}, cnr),
          title          = coalesce(${patch.title ?? null}, title),
          court          = coalesce(${patch.court ?? null}, court),
          stage          = coalesce(${patch.stage ?? null}, stage),
          client         = coalesce(${patch.client ?? null}, client),
          status         = coalesce(${(patch.status ?? null) as string | null}, status),
          next_hearing   = case when ${patch.next !== undefined} then ${nextDate}::date else next_hearing end,
          type           = coalesce(${patch.type ?? null}, type),
          opposing_party = case when ${patch.title ? true : false} then ${nextOpposingParty} else opposing_party end
        where id::text = ${id} and firm_id = ${firmId}::uuid and deleted_at is null
          and ${caseVisible(sql, 'cases')}
        returning id, cnr, title, court, stage, client, status, next_hearing, type, visible_to_client, is_private
      `;
      const row = rows[0];
      if (row) {
        // Keep the client register in step when a case's client is (re)named.
        await clientsService.ensureByName(row.client, firmId);
      }
      return row ? fromRow(row) : undefined;
    }
    const i = memory.findIndex((c) => c.id === id);
    if (i === -1) return undefined;
    memory[i] = { ...memory[i]!, ...patch, id };
    return memory[i];
  },

  /**
   * SOFT-delete a matter: mark it deleted (hidden from lists) but keep the row
   * for 30 days so an accidental deletion can be undone. Returns true if a live
   * row was marked. Idempotent — deleting an already-deleted row returns false.
   */
  async remove(id: string, firmId: string | null): Promise<boolean> {
    if (!firmId) return false;
    const sql = db();
    if (sql) {
      const rows = await sql`
        update cases set deleted_at = now()
        where id::text = ${id} and firm_id = ${firmId}::uuid and deleted_at is null
          and ${caseVisible(sql, 'cases')}
        returning id
      `;
      return rows.length > 0;
    }
    const i = memory.findIndex((c) => c.id === id);
    if (i === -1) return false;
    memory.splice(i, 1);
    return true;
  },

  /** Restore a soft-deleted matter within the retention window. */
  async restore(id: string, firmId: string | null): Promise<boolean> {
    if (!firmId) return false;
    const sql = db();
    if (!sql) return false;
    const rows = await sql`
      update cases set deleted_at = null
      where id::text = ${id} and firm_id = ${firmId}::uuid and deleted_at is not null
        and ${caseVisible(sql, 'cases')}
      returning id
    `;
    return rows.length > 0;
  },

  /** List a firm's soft-deleted matters (the "Recently deleted" / trash view),
   *  newest deletion first, with the deletion timestamp for the 30-day countdown. */
  async listDeleted(firmId: string | null): Promise<Array<Case & { deletedAt: string }>> {
    if (!firmId) return [];
    const sql = db();
    if (!sql) return [];
    const rows = await sql<Array<CaseRow & { deleted_at: string | Date }>>`
      select id, cnr, title, court, stage, client, status, next_hearing, type, visible_to_client, is_private, deleted_at
      from cases
      where firm_id = ${firmId}::uuid and kind = 'matter' and deleted_at is not null
        and ${caseVisible(sql, 'cases')}
      order by deleted_at desc
    `;
    return rows.map((r) => ({
      ...fromRow(r),
      deletedAt: r.deleted_at instanceof Date ? r.deleted_at.toISOString() : r.deleted_at,
    }));
  },

  /** Permanently remove matters soft-deleted more than `days` ago (default 30).
   *  Called by a scheduled purge job; returns how many rows were purged. */
  async purgeExpired(days = 30): Promise<number> {
    const sql = db();
    if (!sql) return 0;
    const rows = await sql<{ id: string }[]>`
      delete from cases
      where deleted_at is not null and deleted_at < now() - (${days} || ' days')::interval
      returning id
    `;
    return rows.length;
  },
};
