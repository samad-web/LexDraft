// court-mode-prepare: which cases and which files go on the phone (pure rules).
import type { DashboardToday, DocumentRecord } from '@lexdraft/types';
import { addDays, LIMITATION_DAYS, type CaseMeta } from './store';

export const PER_CASE_BYTES = 50 * 1024 * 1024;
export const PER_DAY_BYTES = 300 * 1024 * 1024;
export const BIG_FILE_BYTES = 10 * 1024 * 1024;

interface LimitationLike { caseId?: string | null; deadline?: string | null; daysRemaining?: number | null }

/** Today's and tomorrow's hearings that are mine or unassigned (owner), cases
 *  with a limitation date within 7 days, and cases kept for court. */
export function selectCases(
  dash: Pick<DashboardToday, 'hearingsToday' | 'hearingsWeek'>,
  limitations: LimitationLike[],
  kept: string[],
  today: string,
): Map<string, CaseMeta> {
  const out = new Map<string, CaseMeta>();
  const meta = (id: string) => {
    if (!out.has(id)) out.set(id, { hearingDates: [], limitationDeadline: null, kept: false });
    return out.get(id)!;
  };
  const tomorrow = addDays(today, 1);
  for (const h of [...dash.hearingsToday, ...dash.hearingsWeek]) {
    if (!h.caseId || !(h.mine || h.unassigned)) continue;
    if (h.date !== today && h.date !== tomorrow) continue;
    const m = meta(h.caseId);
    if (!m.hearingDates.includes(h.date)) m.hearingDates.push(h.date);
  }
  for (const l of limitations) {
    if (!l.caseId || l.daysRemaining == null || l.daysRemaining < 0 || l.daysRemaining > LIMITATION_DAYS) continue;
    meta(l.caseId).limitationDeadline = l.deadline ?? null;
  }
  for (const id of kept) meta(id).kept = true;
  return out;
}

/** Documents belong to a case by its title (as the case Documents tab does). */
export const sameCase = (docCase: string | undefined, title: string) =>
  (docCase ?? '').trim().toLowerCase() === title.trim().toLowerCase() && title.trim() !== '';

const PLEADING = /plaint|petition|written statement|counter|affidavit|reply|rejoinder|vakalat|application|appeal|complaint|memo/i;

/** Order to save a case's files in: always-keep first, then pleadings, other
 *  documents, review copies last (the latest order is saved before all of these). */
export function prioritise(docs: DocumentRecord[], alwaysKeep: Set<string>): DocumentRecord[] {
  const rank = (d: DocumentRecord) => {
    if (d.id && alwaysKeep.has(d.id)) return 0;
    if (d.reviewId) return 3;
    return PLEADING.test(d.name) ? 1 : 2;
  };
  return docs
    .filter((d) => d.id && d.hasFile && d.kind !== 'draft')
    .map((d, i) => ({ d, i }))
    .sort((a, b) => rank(a.d) - rank(b.d) || a.i - b.i) // keep the list's own order within a rank
    .map(({ d }) => d);
}

export type FileState = 'saved' | 'not-saved' | 'too-big' | 'wifi-only' | 'failed';

/** Decide per file within the case and day limits. Unknown sizes are tried. */
export function planFiles(
  docs: DocumentRecord[],
  budget: { caseLeft: number; dayLeft: number; onWifi: boolean },
  alreadySaved: Set<string>,
): Array<{ doc: DocumentRecord; action: 'skip-saved' | 'download' | FileState }> {
  let caseLeft = budget.caseLeft;
  let dayLeft = budget.dayLeft;
  return docs.map((doc) => {
    if (alreadySaved.has(doc.id!)) return { doc, action: 'skip-saved' as const };
    const size = doc.fileSize ?? 0;
    if (size > caseLeft || size > dayLeft) return { doc, action: 'too-big' as const };
    if (size > BIG_FILE_BYTES && !budget.onWifi) return { doc, action: 'wifi-only' as const };
    caseLeft -= size;
    dayLeft -= size;
    return { doc, action: 'download' as const };
  });
}

/** Word files are saved as their viewable PDF (converting needs the server). */
export const isWord = (d: Pick<DocumentRecord, 'fileMime' | 'fileName' | 'name'>) =>
  /msword|officedocument\.wordprocessingml/.test(d.fileMime ?? '') || /\.docx?$/i.test(d.fileName ?? d.name);
