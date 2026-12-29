import type { Expense } from '@lexdraft/types';
import { db } from '../db/client';
import { ConflictError } from '../lib/errors';
import { linkedRowVisible } from './case-access';

interface Row {
  id: string;
  expense_no: string;
  expense_date: string | Date;
  description: string;
  category: string;
  case_label: string;
  amount_inr: number;
  status: Expense['status'];
  reimbursable: boolean;
  billable: boolean;
  case_id?: string | null;
}

function dateOnly(v: string | Date): string {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return v.slice(0, 10);
}

function fromRow(r: Row): Expense {
  return {
    id: r.id,
    expenseNo: r.expense_no,
    date: dateOnly(r.expense_date),
    description: r.description,
    category: r.category,
    caseLabel: r.case_label,
    amountInr: Number(r.amount_inr ?? 0),
    status: r.status,
    reimbursable: r.reimbursable,
    billable: r.billable,
    caseId: r.case_id ?? null,
  };
}

export const expensesService = {
  async list(firmId: string | null): Promise<Expense[]> {
    if (!firmId) return [];
    const sql = db();
    if (!sql) return [];
    // case_id (migration 0089) via to_jsonb: safe before that migration runs.
    const rows = await sql<Row[]>`
      select e.id, e.expense_no, e.expense_date, e.description, e.category,
             e.case_label, e.amount_inr, e.status, e.reimbursable, e.billable,
             to_jsonb(e) ->> 'case_id' as case_id
      from expenses e
      where e.firm_id = ${firmId}::uuid
        and ${linkedRowVisible(sql, { caseIdCol: 'e.case_id', labelCol: 'e.case_label', firmCol: 'e.firm_id' })}
      order by e.expense_date desc
    `;
    return rows.map(fromRow);
  },

  async create(input: Omit<Expense, 'id'>, firmId: string | null): Promise<Expense> {
    if (!firmId) {
      throw Object.assign(new Error('No firm attached - cannot create expense'), { status: 422 });
    }
    const sql = db();
    if (!sql) throw new Error('Database not configured');
    let rows: Row[];
    try {
      rows = await sql<Row[]>`
        insert into expenses
          (firm_id, expense_no, expense_date, description, category, case_label,
           amount_inr, status, reimbursable, billable)
        values
          (${firmId}::uuid, ${input.expenseNo}, ${input.date}, ${input.description}, ${input.category},
           ${input.caseLabel}, ${input.amountInr}, ${input.status},
           ${input.reimbursable}, ${input.billable})
        returning id, expense_no, expense_date, description, category, case_label,
                  amount_inr, status, reimbursable, billable,
                  to_jsonb(expenses) ->> 'case_id' as case_id
      `;
    } catch (err) {
      // An expense with this reference number already exists for the firm
      // (expenses_firm_no_idx) - surface a clear, actionable 409 instead of
      // a raw 500 "Internal Server Error" with no explanation.
      if (input.expenseNo && (err as { code?: string }).code === '23505') {
        throw new ConflictError(`An expense with reference ${input.expenseNo} already exists.`, { code: 'duplicate_expense_no' });
      }
      throw err;
    }
    return fromRow(rows[0]!);
  },

  /**
   * Edit an expense of the firm. Fields left out are kept. The case link
   * (case_id) is re-worked out from the case name by the 0089 trigger when
   * the name changes. Returns undefined when the expense isn't the firm's.
   */
  async update(
    id: string,
    patch: Partial<Omit<Expense, 'id' | 'caseId'>>,
    firmId: string | null,
  ): Promise<Expense | undefined> {
    if (!firmId) return undefined;
    const sql = db();
    if (!sql) throw new Error('Database not configured');
    let rows: Row[];
    try {
      rows = await sql<Row[]>`
        update expenses e set
          expense_no   = coalesce(${patch.expenseNo ?? null}, expense_no),
          expense_date = coalesce(${patch.date ?? null}::date, expense_date),
          description  = coalesce(${patch.description ?? null}, description),
          category     = coalesce(${patch.category ?? null}, category),
          case_label   = coalesce(${patch.caseLabel ?? null}, case_label),
          amount_inr   = coalesce(${patch.amountInr ?? null}::bigint, amount_inr),
          status       = coalesce(${patch.status ?? null}::expense_status, status),
          reimbursable = coalesce(${patch.reimbursable ?? null}::boolean, reimbursable),
          billable     = coalesce(${patch.billable ?? null}::boolean, billable)
        where e.id::text = ${id} and e.firm_id = ${firmId}::uuid
          and ${linkedRowVisible(sql, { caseIdCol: 'e.case_id', labelCol: 'e.case_label', firmCol: 'e.firm_id' })}
        returning e.id, e.expense_no, e.expense_date, e.description, e.category, e.case_label,
                  e.amount_inr, e.status, e.reimbursable, e.billable,
                  to_jsonb(e) ->> 'case_id' as case_id
      `;
    } catch (err) {
      if (patch.expenseNo && (err as { code?: string }).code === '23505') {
        throw new ConflictError(`An expense with reference ${patch.expenseNo} already exists.`, { code: 'duplicate_expense_no' });
      }
      throw err;
    }
    return rows[0] ? fromRow(rows[0]) : undefined;
  },

  /** Delete an expense of the firm. False when it isn't the firm's. */
  async remove(id: string, firmId: string | null): Promise<boolean> {
    if (!firmId) return false;
    const sql = db();
    if (!sql) throw new Error('Database not configured');
    const rows = await sql<Array<{ id: string }>>`
      delete from expenses e where e.id::text = ${id} and e.firm_id = ${firmId}::uuid
        and ${linkedRowVisible(sql, { caseIdCol: 'e.case_id', labelCol: 'e.case_label', firmCol: 'e.firm_id' })} returning e.id
    `;
    return rows.length > 0;
  },
};
