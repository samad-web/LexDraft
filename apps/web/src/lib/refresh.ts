import type { QueryClient } from '@tanstack/react-query';

/**
 * phase1: everything that shows a matter or something filed under it.
 *
 * A change to a matter, a hearing, a document or an eCourts sync can show up
 * on the case page, Calendar, Hearings, Documents, the Dashboard, the client
 * page and the lists of tasks, deadlines, expenses and diary entries. Each
 * mutation used to refresh only its own list, so the other screens kept the
 * old data until a full reload ("I saved it but it's not showing there").
 *
 * invalidateQueries only refetches queries that are on screen; the rest are
 * marked stale and reload when next opened, so this is cheap.
 */
const MATTER_KEYS = [
  'cases',
  'calendar',
  'hearings',
  'dashboard',
  'documents',
  'document',
  'tasks',
  'limitations',
  'expenses',
  'diary',
  'clients',
  'invoices',
  'reminders',
  'drafts',
  'case-notes',
  'caseload-health',
  'analytics',
  'ecourts',
] as const;

export function refreshMatterData(qc: QueryClient): void {
  for (const key of MATTER_KEYS) void qc.invalidateQueries({ queryKey: [key] });
}

/**
 * Invoices, expenses and deadlines: everything refreshMatterData covers (the
 * case page, Dashboard, lists) plus the money screens that are keyed
 * separately - Practice analytics and the firm dashboard.
 */
export function refreshBillingData(qc: QueryClient): void {
  refreshMatterData(qc);
  void qc.invalidateQueries({ queryKey: ['practice-analytics'] });
  void qc.invalidateQueries({ queryKey: ['firm', 'dashboard'] });
}
