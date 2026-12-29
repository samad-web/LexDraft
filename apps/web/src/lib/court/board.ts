// court-mode-reader: the Court Mode board (pure helpers, tested).
import { addDays, LIMITATION_DAYS, type CaseMeta } from './store';
import type { SavedCase } from './prepare';

export interface BoardCase { id: string; saved: SavedCase; meta: CaseMeta | null }
export interface BoardGroups { today: BoardCase[]; tomorrow: BoardCase[]; limitation: BoardCase[]; kept: BoardCase[] }

const timeOf = (c: BoardCase, day: string) => c.saved.hearings.find((h) => h.date === day)?.time ?? '99:99';

/** Each case once, in the first group that applies: today, tomorrow, limitation, kept. */
export function groupBoard(cases: BoardCase[], today: string): BoardGroups {
  const tomorrow = addDays(today, 1);
  const g: BoardGroups = { today: [], tomorrow: [], limitation: [], kept: [] };
  for (const c of cases) {
    const days = c.meta?.hearingDates ?? c.saved.hearings.map((h) => h.date);
    const dl = c.meta?.limitationDeadline;
    if (days.includes(today)) g.today.push(c);
    else if (days.includes(tomorrow)) g.tomorrow.push(c);
    else if (dl && dl >= today && dl <= addDays(today, LIMITATION_DAYS)) g.limitation.push(c);
    else g.kept.push(c);
  }
  g.today.sort((a, b) => timeOf(a, today).localeCompare(timeOf(b, today)));
  g.tomorrow.sort((a, b) => timeOf(a, tomorrow).localeCompare(timeOf(b, tomorrow)));
  g.limitation.sort((a, b) => String(a.meta?.limitationDeadline).localeCompare(String(b.meta?.limitationDeadline)));
  return g;
}

/** Search saved cases: title, case number / CNR, client, parties, notes, document names. */
export function searchCases(cases: BoardCase[], q: string): BoardCase[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return cases;
  return cases.filter(({ saved: s }) => {
    const hay = [
      s.case.title, s.case.cnr, s.case.client, s.case.court, JSON.stringify(s.parties ?? ''),
      ...s.notes.map((n) => `${n.title ?? ''} ${n.body}`), ...s.files.map((f) => f.name), ...s.drafts.map((d) => d.title),
    ].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** "Ready for court · 8 cases · 8:40 AM" */
export function readyLine(count: number, at: string | null, running: boolean): string {
  if (running) return 'Saving cases for court…';
  if (!count || !at) return 'Nothing saved yet. Cases save by themselves whenever DifAi is open with signal.';
  const time = new Date(at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  return `Ready for court · ${count} case${count === 1 ? '' : 's'} · saved ${time}`;
}

/** Pages that work with no signal; everything else shows "Needs internet". */
export const OFFLINE_PATHS = [/^\/app\/court(\/|$)/, /^\/app\/calculators(\/|$)/, /^\/app\/limitation(\/|$)/, /^\/app\/formats(\/|$)/, /^\/app\/notes(\/|$)/];
export const worksOffline = (path: string) => OFFLINE_PATHS.some((r) => r.test(path));
