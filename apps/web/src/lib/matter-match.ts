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
