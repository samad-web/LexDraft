import type { Invoice } from '@lexdraft/types';

const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();

/** Linked by id, else (only when unlinked) by the matter's title / CNR text. */
export function belongsToMatter(
  row: { caseId?: string | null; label: string; cnr?: string },
  matter: { id: string; title: string; cnr?: string },
): boolean {
  if (row.caseId) return row.caseId === matter.id;
  if (matter.cnr && row.cnr && norm(row.cnr) === norm(matter.cnr)) return true;
  return norm(row.label) === norm(matter.title);
}

/**
 * The invoices of one case. An invoice linked to a case (caseId) shows on
 * that case only. An unlinked invoice of the same client shows here only when
 * this is the client's one live case - the same rule the 0137 backfill used,
 * so it can only be this case's. When the client has several cases an
 * unlinked invoice is not shown on any of them (that was the old "every
 * invoice of the client on every case" problem); it is counted in
 * `unlinkedElsewhere` so the page can say so.
 */
export function invoicesForMatter(
  invoices: Invoice[],
  matter: { id: string; client: string },
  clientCaseCount: number,
): { mine: Invoice[]; unlinkedElsewhere: number } {
  const client = norm(matter.client);
  const mine: Invoice[] = [];
  let unlinkedElsewhere = 0;
  for (const i of invoices) {
    if (i.caseId) {
      if (i.caseId === matter.id) mine.push(i);
    } else if (client && norm(i.client) === client) {
      if (clientCaseCount === 1) mine.push(i);
      else unlinkedElsewhere += 1;
    }
  }
  return { mine, unlinkedElsewhere };
}

/**
 * The expenses of one case: the ones linked to it by caseId only (code review
 * item 4). The case name is not used: when two cases share a title the 0089
 * trigger leaves the expense unlinked, and matching by name showed it on both.
 */
export function expensesForMatter<T extends { caseId?: string | null }>(expenses: T[], caseId: string): T[] {
  return expenses.filter((e) => !!e.caseId && e.caseId === caseId);
}
