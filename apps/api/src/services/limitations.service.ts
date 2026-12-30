import type { Limitation } from '@lexdraft/types';
import { db } from '../db/client';
import { caseVisible, linkedRowVisible } from './case-access';
import { NotFoundError } from '../lib/errors';

// 0144: a deadline whose case (by id, else by case name) is hidden from the
// signed-in user is left out of lists and is "not found" by id.
const VIS = { caseIdCol: 'limitations.case_id', labelCol: 'limitations.case_label', firmCol: 'limitations.firm_id' };

interface Row {
  id: string;
  case_label: string;
  cnr: string;
  filing_type: string;
  forum: string;
  deadline: string | Date;
  filed_by: string;
  matter_type: string | null;
  basis_statute: string | null;
  basis_section: string | null;
  computed_from: string | Date | null;
  case_id?: string | null;
}

function dateOnly(v: string | Date): string {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return v.slice(0, 10);
}

/** Whole-day delta from local midnight today to the supplied YYYY-MM-DD
 *  deadline. Negative when the deadline is in the past. Exported for tests. */
export function daysBetween(deadline: string): number {
  const d = new Date(deadline + 'T00:00:00');
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const ms = d.getTime() - today.getTime();
  return Math.round(ms / 86_400_000);
}

/**
 * Public row shape returned to clients. Augments the shared Limitation type
 * with the statute-aware fields (added in migration 0022). The fields are
 * optional on the shared type for backwards compatibility with rows entered
 * before the calculator existed - we surface them as `null`-safe strings so
 * the UI can render "-" when missing.
 */
export interface LimitationRow extends Limitation {
  matterType?: string | null;
  basisStatute?: string | null;
  basisSection?: string | null;
  computedFrom?: string | null;
}

function fromRow(r: Row): LimitationRow {
  const deadline = dateOnly(r.deadline);
  return {
    id: r.id,
    caseLabel: r.case_label,
    cnr: r.cnr,
    filingType: r.filing_type,
    forum: r.forum,
    deadline,
    filedBy: r.filed_by,
    daysRemaining: daysBetween(deadline),
    matterType: r.matter_type,
    basisStatute: r.basis_statute,
    basisSection: r.basis_section,
    computedFrom: r.computed_from ? dateOnly(r.computed_from) : null,
    caseId: r.case_id ?? null,
  };
}

export interface CreateLimitationInput extends Omit<Limitation, 'id' | 'daysRemaining'> {
  matterType?: string | null;
  basisStatute?: string | null;
  basisSection?: string | null;
  /** ISO YYYY-MM-DD trigger date the deadline was computed from. */
  computedFrom?: string | null;
}

interface CaseLink {
  id: string;
  title: string;
  cnr: string;
  court: string;
}

// A deadline picked for a case (caseId) is filed to that case by id. The case
// must be a live matter of the firm that the signed-in user can see; else
// "Case not found" (404, as for any hidden case). Its title becomes the label.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function caseForLink(sql: any, caseId: string, firmId: string): Promise<CaseLink> {
  const rows: CaseLink[] = await sql`
    select c.id, c.title, coalesce(c.cnr, '') as cnr, coalesce(c.court, '') as court
    from cases c
    where c.id = ${caseId}::uuid and c.firm_id = ${firmId}::uuid
      and c.deleted_at is null and c.kind = 'matter'
      and ${caseVisible(sql, 'c')}
    limit 1
  `;
  if (!rows[0]) throw new NotFoundError('Case not found');
  return rows[0];
}

const ROW_COLS = 'id, case_label, cnr, filing_type, forum, deadline, filed_by, matter_type, basis_statute, basis_section, computed_from';

export const limitationsService = {
  async list(firmId: string | null): Promise<LimitationRow[]> {
    if (!firmId) return [];
    const sql = db();
    if (!sql) return [];
    // case_id (migration 0089) via to_jsonb: safe before that migration runs.
    const rows = await sql<Row[]>`
      select ${sql.unsafe(ROW_COLS)}, to_jsonb(limitations) ->> 'case_id' as case_id
      from limitations
      where firm_id = ${firmId}::uuid
        and ${linkedRowVisible(sql, VIS)}
      order by deadline asc
    `;
    return rows.map(fromRow);
  },

  async create(input: CreateLimitationInput, firmId: string | null): Promise<LimitationRow> {
    if (!firmId) {
      throw Object.assign(new Error('No firm attached - cannot create limitation'), { status: 422 });
    }
    const sql = db();
    if (!sql) throw new Error('Database not configured');
    // Picked case: link by id (the 0089 trigger keeps a given case_id). The
    // case's CNR wins when it has one (a CNR of another case would re-link
    // the deadline to that case when this one is renamed); its court fills
    // an empty forum. No caseId (older apps): case_id goes in null and the
    // trigger links by CNR / title, as before.
    const link = input.caseId ? await caseForLink(sql, input.caseId, firmId) : null;
    const cnr = link && link.cnr.trim() ? link.cnr : input.cnr;
    const rows = await sql<Row[]>`
      insert into limitations (
        firm_id, case_label, cnr, filing_type, forum, deadline, filed_by,
        matter_type, basis_statute, basis_section, computed_from, case_id
      )
      values (
        ${firmId}::uuid,
        ${link ? link.title : input.caseLabel},
        ${cnr},
        ${input.filingType},
        ${link && !input.forum?.trim() ? link.court : input.forum},
        ${input.deadline},
        ${input.filedBy},
        ${input.matterType    ?? null},
        ${input.basisStatute  ?? null},
        ${input.basisSection  ?? null},
        ${input.computedFrom  ?? null},
        ${link?.id ?? null}::uuid
      )
      returning ${sql.unsafe(ROW_COLS)}, to_jsonb(limitations) ->> 'case_id' as case_id
    `;
    return fromRow(rows[0]!);
  },

  /**
   * Edit a deadline of the firm. Fields left out are kept; the statute
   * fields can be cleared with null. With caseId the deadline is filed to
   * that case (its title becomes the label); without it, the case link is
   * re-worked out from the case name by the 0089 trigger when the name
   * changes, as before. Returns undefined when the deadline isn't the firm's.
   */
  async update(
    id: string,
    patch: Partial<CreateLimitationInput>,
    firmId: string | null,
  ): Promise<LimitationRow | undefined> {
    if (!firmId) return undefined;
    const sql = db();
    if (!sql) throw new Error('Database not configured');
    const link = patch.caseId ? await caseForLink(sql, patch.caseId, firmId) : null;
    const has = (k: keyof CreateLimitationInput) => patch[k] !== undefined;
    const caseLabel = link ? link.title : patch.caseLabel ?? null;
    // Filed to a case: its CNR when it has one, else drop a CNR that is the
    // old case's (a CNR of another case would re-link the deadline there on
    // a rename). Its court replaces a forum that is empty or the old case's.
    const linkCnr = link && link.cnr.trim() ? link.cnr : null;
    const linking = link !== null;
    return sql.begin(async (tx) => {
      const rows = await tx<Row[]>`
        update limitations set
          case_label    = coalesce(${caseLabel}, case_label),
          cnr           = case
                            when ${linkCnr}::text is not null then ${linkCnr}::text
                            when ${linking}::boolean
                             and upper(trim(coalesce(${patch.cnr ?? null}, cnr)))
                               = upper(trim(coalesce((select o.cnr from cases o where o.id = limitations.case_id), '')))
                              then ''
                            else coalesce(${patch.cnr ?? null}, cnr)
                          end,
          filing_type   = coalesce(${patch.filingType ?? null}, filing_type),
          forum         = case
                            when ${linking}::boolean
                             and (trim(coalesce(${patch.forum ?? null}, forum)) = ''
                                  or upper(trim(coalesce(${patch.forum ?? null}, forum)))
                                   = upper(trim(coalesce((select o.court from cases o where o.id = limitations.case_id), ''))))
                              then ${link?.court ?? ''}
                            else coalesce(${patch.forum ?? null}, forum)
                          end,
          deadline      = coalesce(${patch.deadline ?? null}::date, deadline),
          filed_by      = coalesce(${patch.filedBy ?? null}, filed_by),
          matter_type   = case when ${has('matterType')}::boolean   then ${patch.matterType ?? null}   else matter_type end,
          basis_statute = case when ${has('basisStatute')}::boolean then ${patch.basisStatute ?? null} else basis_statute end,
          basis_section = case when ${has('basisSection')}::boolean then ${patch.basisSection ?? null} else basis_section end,
          computed_from = case when ${has('computedFrom')}::boolean then ${patch.computedFrom ?? null}::date else computed_from end,
          case_id       = coalesce(${link?.id ?? null}::uuid, case_id)
        where id::text = ${id} and firm_id = ${firmId}::uuid
          and ${linkedRowVisible(tx, VIS)}
        returning ${tx.unsafe(ROW_COLS)}, to_jsonb(limitations) ->> 'case_id' as case_id
      `;
      const row = rows[0];
      if (!row) return undefined;
      if (link && row.case_id !== link.id) {
        // The 0089 trigger re-links by name when the name changes and case_id
        // stays the same, which can drop a picked case (two cases with one
        // title). Pin it again: the name is unchanged now, so this one stays.
        const fixed = await tx<Row[]>`
          update limitations set case_id = ${link.id}::uuid
          where id = ${row.id}::uuid
          returning ${tx.unsafe(ROW_COLS)}, to_jsonb(limitations) ->> 'case_id' as case_id
        `;
        return fixed[0] ? fromRow(fixed[0]) : fromRow(row);
      }
      return fromRow(row);
    });
  },

  /** Delete a deadline of the firm. False when it isn't the firm's. */
  async remove(id: string, firmId: string | null): Promise<boolean> {
    if (!firmId) return false;
    const sql = db();
    if (!sql) throw new Error('Database not configured');
    const rows = await sql<Array<{ id: string }>>`
      delete from limitations
      where id::text = ${id} and firm_id = ${firmId}::uuid and ${linkedRowVisible(sql, VIS)}
      returning id
    `;
    return rows.length > 0;
  },
};
