import type { DocumentRecord } from '@lexdraft/types';

/** A draft saved before titles skipped gaps can be named "[advocate name
 *  to be provided]"; show its type and matter instead (walk 12). Applied once
 *  where documents are fetched, so every screen, search, toast and file name
 *  agrees. */
export function shownName(d: Pick<DocumentRecord, 'name' | 'type' | 'case'>): string {
  if (!/^\s*\[[^\]]*\]\s*$/.test(d.name ?? '')) return d.name;
  const parts = [d.type, d.case].filter((p) => p && p.trim());
  return parts.length ? parts.join(' · ') : 'Untitled draft';
}

export function withShownName<T extends Pick<DocumentRecord, 'name' | 'type' | 'case'>>(d: T): T {
  const name = shownName(d);
  return name === d.name ? d : { ...d, name };
}
