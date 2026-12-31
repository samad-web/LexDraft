import type { DocumentRecord } from '@lexdraft/types';

/** A name with no words once its [gaps] and markdown marks are removed:
 *  "[advocate name to be provided]", "**[Name]**", "[Date]  [Place]". Same
 *  rule as the API's isOnlyGap (drafts.service). \p{L} with the u flag is
 *  fine on iOS 15 WebKit (Safari 11.1+). */
export function isOnlyGap(line: string | null | undefined): boolean {
  const s = line ?? '';
  return /\[[^\]]*\]/.test(s) && !/\p{L}/u.test(s.replace(/\[[^\]]*\]/g, ''));
}

/** The name to show for a draft titled by a gap to fill (walk 12): the
 *  other parts given (type, matter), skipping blanks and the list's "-" for
 *  "no matter", else "Untitled draft". */
export function placeholderName(name: string, ...parts: Array<string | null | undefined>): string {
  if (!isOnlyGap(name)) return name;
  const kept = parts.map((p) => (p ?? '').trim()).filter((p) => p && p !== '-');
  return kept.length ? kept.join(' · ') : 'Untitled draft';
}

/** Applied once where documents are fetched, so every screen, search,
 *  toast and file name agrees. */
export function shownName(d: Pick<DocumentRecord, 'name' | 'type' | 'case'>): string {
  return placeholderName(d.name, d.type, d.case);
}

export function withShownName<T extends Pick<DocumentRecord, 'name' | 'type' | 'case'>>(d: T): T {
  const name = shownName(d);
  return name === d.name ? d : { ...d, name };
}

/** A download file name without characters iOS / Windows refuse ("12/2024"). */
export function safeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'document';
}
