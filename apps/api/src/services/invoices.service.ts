import type { Invoice } from '@lexdraft/types';
import { db } from '../db/client';
import { BadRequestError, ConflictError } from '../lib/errors';
import { caseIdVisible, caseVisible } from './case-access';

interface Row {
  id: string;
  invoice_no: string;
  client: string;
  amount_inr: number;
  issued_date: string | Date;
  due_date: string | Date;
  status: Invoice['status'];
  case_id?: string | null;
  paid_date?: string | Date | null;
}

/** Today in India, as a SQL date. Invoices are dated in IST, so an invoice
 *  due today is not overdue until the Indian day is over. */
export const TODAY_IST_SQL = `(now() at time zone 'Asia/Kolkata')::date`;

/**
 * The status an invoice is shown with: the stored one, except that a pending
 * invoice whose due date has passed reads as 'overdue'. Worked out on every
 * read rather than by a nightly job, so it is never a day late and nothing
 * has to remember to flip it back when a due date is moved forward.
 * `alias` is the invoices table alias in the surrounding query.
 */
export function invoiceStatusSql(alias = 'i'): string {
  return `(case when ${alias}.status = 'pending' and ${alias}.due_date < ${TODAY_IST_SQL}
               then 'overdue' else ${alias}.status::text end)`;
}

function dateOnly(v: string | Date): string {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return v.slice(0, 10);
}

function fromRow(r: Row): Invoice {
  return {
    id: r.id,
    invoiceNo: r.invoice_no,
    client: r.client,
    amountInr: Number(r.amount_inr ?? 0),
    issuedDate: dateOnly(r.issued_date),
    dueDate: dateOnly(r.due_date),
    status: r.status,
    caseId: r.case_id ?? null,
    paidDate: r.paid_date ? dateOnly(r.paid_date) : null,
  };
}

export interface CreateInvoiceInput extends Omit<Invoice, 'id' | 'caseId' | 'paidDate'> {
  /** The case this invoice bills. Must be a live case of the same firm. */
  caseId?: string | null;
}

export type UpdateInvoiceInput = Partial<CreateInvoiceInput>;

type Sql = NonNullable<ReturnType<typeof db>>;

function duplicateNo(err: unknown, invoiceNo: string | undefined): never {
  // An invoice with this number already exists for the firm
  // (invoices_firm_no_idx) - surface a clear, actionable 409 instead of a
  // raw 500 "Internal Server Error" with no explanation.
  if (invoiceNo && (err as { code?: string }).code === '23505') {
    throw new ConflictError(`An invoice with number ${invoiceNo} already exists.`, { code: 'duplicate_invoice_no' });
  }
  throw err;
}

/** Throws unless `caseId` is a live (not deleted) case of `firmId`. */
async function assertLiveCase(sql: Sql, caseId: string, firmId: string): Promise<void> {
  const rows = await sql<Array<{ id: string }>>`
    select c.id from cases c
    where c.id::text = ${caseId} and c.firm_id = ${firmId}::uuid
      and c.deleted_at is null and c.kind = 'matter'
      and ${caseVisible(sql, 'c')}
    limit 1
  `;
  if (!rows[0]) {
    throw new BadRequestError('That case was not found in your firm. Pick another case.', { code: 'invalid_case' });
  }
}

async function selectOne(sql: Sql, id: string, firmId: string): Promise<Invoice | undefined> {
  const rows = await sql<Row[]>`
    select i.id, i.invoice_no, i.client, i.amount_inr, i.issued_date, i.due_date,
           ${sql.unsafe(invoiceStatusSql('i'))} as status,
           to_jsonb(i) ->> 'case_id' as case_id,
           to_jsonb(i) ->> 'paid_date' as paid_date
    from invoices i
    where i.id::text = ${id} and i.firm_id = ${firmId}::uuid
      and ${caseIdVisible(sql, 'i.case_id')}
  `;
  return rows[0] ? fromRow(rows[0]) : undefined;
}

export const invoicesService = {
  async list(firmId: string | null): Promise<Invoice[]> {
    if (!firmId) return [];
    const sql = db();
    if (!sql) return [];
    // case_id / paid_date (migration 0137) via to_jsonb: safe before it runs.
    const rows = await sql<Row[]>`
      select i.id, i.invoice_no, i.client, i.amount_inr, i.issued_date, i.due_date,
             ${sql.unsafe(invoiceStatusSql('i'))} as status,
             to_jsonb(i) ->> 'case_id' as case_id,
             to_jsonb(i) ->> 'paid_date' as paid_date
      from invoices i
      where i.firm_id = ${firmId}::uuid
        and ${caseIdVisible(sql, 'i.case_id')}
      order by i.issued_date desc, i.invoice_no desc
    `;
    return rows.map(fromRow);
  },

  async get(id: string, firmId: string | null): Promise<Invoice | undefined> {
    if (!firmId) return undefined;
    const sql = db();
    if (!sql) return undefined;
    return selectOne(sql, id, firmId);
  },

  async create(input: CreateInvoiceInput, firmId: string | null): Promise<Invoice> {
    if (!firmId) {
      throw Object.assign(new Error('No firm attached - cannot create invoice'), { status: 422 });
    }
    const sql = db();
    if (!sql) throw new Error('Database not configured');
    const caseId = input.caseId ?? null;
    if (caseId) await assertLiveCase(sql, caseId, firmId);
    let rows: Array<{ id: string }>;
    try {
      rows = await sql<Array<{ id: string }>>`
        insert into invoices (firm_id, invoice_no, client, amount_inr, issued_date, due_date, status, case_id, paid_date)
        values (${firmId}::uuid, ${input.invoiceNo}, ${input.client}, ${input.amountInr},
                ${input.issuedDate}, ${input.dueDate}, ${input.status}, ${caseId}::uuid,
                case when ${input.status}::text = 'paid' then ${sql.unsafe(TODAY_IST_SQL)} end)
        returning id
      `;
    } catch (err) {
      duplicateNo(err, input.invoiceNo);
    }
    return (await selectOne(sql, rows[0]!.id, firmId))!;
  },

  /**
   * Edit an invoice of the firm. Fields left out are kept; `caseId: null`
   * unlinks the case. Returns undefined when the invoice isn't the firm's.
   */
  async update(id: string, patch: UpdateInvoiceInput, firmId: string | null): Promise<Invoice | undefined> {
    if (!firmId) return undefined;
    const sql = db();
    if (!sql) throw new Error('Database not configured');
    const [cur] = await sql<Array<{ issued_date: string | Date; due_date: string | Date; status: Invoice['status'] }>>`
      select i.issued_date, i.due_date, i.status from invoices i
      where i.id::text = ${id} and i.firm_id = ${firmId}::uuid
        and ${caseIdVisible(sql, 'i.case_id')}
    `;
    if (!cur) return undefined;
    const issued = patch.issuedDate ?? dateOnly(cur.issued_date);
    const due = patch.dueDate ?? dateOnly(cur.due_date);
    if (due < issued) {
      throw new BadRequestError('The due date must be on or after the issue date.', { code: 'due_before_issued' });
    }
    if (patch.caseId) await assertLiveCase(sql, patch.caseId, firmId);
    const status = patch.status ?? cur.status;
    const setCase = patch.caseId !== undefined;
    try {
      const rows = await sql<Array<{ id: string }>>`
        update invoices set
          invoice_no  = coalesce(${patch.invoiceNo ?? null}, invoice_no),
          client      = coalesce(${patch.client ?? null}, client),
          amount_inr  = coalesce(${patch.amountInr ?? null}::bigint, amount_inr),
          issued_date = ${issued}::date,
          due_date    = ${due}::date,
          status      = ${status}::invoice_status,
          case_id     = case when ${setCase}::boolean then ${patch.caseId ?? null}::uuid else case_id end,
          -- Paid on: kept while it stays paid, today when it becomes paid,
          -- cleared when it is moved back to pending / overdue.
          paid_date   = case when ${status}::text <> 'paid' then null
                             else coalesce(paid_date, ${sql.unsafe(TODAY_IST_SQL)}) end
        where id::text = ${id} and firm_id = ${firmId}::uuid
          and ${caseIdVisible(sql, 'invoices.case_id')}
        returning id
      `;
      if (!rows[0]) return undefined;
    } catch (err) {
      duplicateNo(err, patch.invoiceNo);
    }
    return selectOne(sql, id, firmId);
  },

  /** Mark an invoice paid (on `paidDate`, default today in India). */
  async markPaid(id: string, firmId: string | null, paidDate?: string): Promise<Invoice | undefined> {
    if (!firmId) return undefined;
    const sql = db();
    if (!sql) throw new Error('Database not configured');
    const rows = await sql<Array<{ id: string }>>`
      update invoices set
        status = 'paid',
        paid_date = coalesce(${paidDate ?? null}::date, ${sql.unsafe(TODAY_IST_SQL)})
      where id::text = ${id} and firm_id = ${firmId}::uuid
        and ${caseIdVisible(sql, 'invoices.case_id')}
      returning id
    `;
    if (!rows[0]) return undefined;
    return selectOne(sql, id, firmId);
  },

  /** Delete an invoice of the firm. False when it isn't the firm's. */
  async remove(id: string, firmId: string | null): Promise<boolean> {
    if (!firmId) return false;
    const sql = db();
    if (!sql) throw new Error('Database not configured');
    const rows = await sql<Array<{ id: string }>>`
      delete from invoices where id::text = ${id} and firm_id = ${firmId}::uuid
        and ${caseIdVisible(sql, 'invoices.case_id')} returning id
    `;
    return rows.length > 0;
  },
};
