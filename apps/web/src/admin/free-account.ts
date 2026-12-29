// "Free account · Partner account": a free (complimentary) account shows a
// short form of its note when the note is short (≤ 30 characters). Same rule
// as freeAccountLabel in apps/api/src/lib/firm-status.ts.

export function freeAccountLabel(note: string | null | undefined): string {
  const n = (note ?? '').trim().replace(/\s+/g, ' ');
  return n && n.length <= 30 ? `Free account · ${n}` : 'Free account';
}
