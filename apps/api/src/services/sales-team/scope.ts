/**
 * Who may see what in /api/sales (build-docs/features/sales-team.md).
 *
 * The rule is on the server: a rep's queries always add "assigned to me";
 * anything else answers 404, as if it did not exist. Managers and the owner
 * (superadmins) see the whole team.
 */
import type { PendingQuery, Row } from 'postgres';
import type { SalesTeamSettings, SalesViewerRole } from '@lexdraft/types';
import { ForbiddenError, NotFoundError } from '../../lib/errors';
import { sqlOrThrow, type LeadRow, type Sql } from '../sales/leads.repo';

/** The caller (salesViewerOf), with the email for the audit log. */
export interface Viewer { id: string; role: SalesViewerRole; email?: string }

/** A piece of SQL (sql`...`) to put inside another query. */
export type Frag = PendingQuery<Row[]>;

export const isManager = (v: Viewer) => v.role !== 'rep';

export function requireManager(v: Viewer): void {
  if (!isManager(v)) throw new ForbiddenError('Only a sales manager can do this.', { code: 'manager_only' });
}

/** "+91 98•••••210": country code, the first 2 and the last 3 digits. */
export function maskPhone(phone: string | null | undefined): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 6) return '•'.repeat(digits.length);
  const cc = digits.length > 10 ? digits.slice(0, digits.length - 10) : '';
  const national = cc ? digits.slice(cc.length) : digits;
  const hidden = '•'.repeat(Math.max(national.length - 5, 1));
  return `${cc ? `+${cc} ` : ''}${national.slice(0, 2)}${hidden}${national.slice(-3)}`;
}

/**
 * The assignee filter for a list: a rep always gets their own; a manager may
 * ask for a person, 'me', 'none' (unassigned) or nothing (everyone).
 * Returns a user id, 'none', or null for no filter.
 */
export function assignedFilter(v: Viewer, assigned?: string | null): string | null {
  if (!isManager(v)) return v.id;
  if (!assigned) return null;
  if (assigned === 'me') return v.id;
  return assigned;
}

/** SQL condition on crm_leads `l` for this viewer. */
export const leadScope = (sql: Sql, v: Viewer) =>
  isManager(v) ? sql`true` : sql`l.assigned_to_id = ${v.id}::uuid`;

/**
 * Meetings (`m`) and tasks (`t`) on a lead `l`: a rep sees their own, and the
 * unowned ones on their own leads.
 */
export const meetingScope = (sql: Sql, v: Viewer) =>
  isManager(v) ? sql`true` : sql`(m.assigned_to_id = ${v.id}::uuid or (m.assigned_to_id is null and l.assigned_to_id = ${v.id}::uuid))`;
export const taskScope = (sql: Sql, v: Viewer) =>
  isManager(v) ? sql`true` : sql`(t.assigned_to_id = ${v.id}::uuid or (t.assigned_to_id is null and l.assigned_to_id = ${v.id}::uuid))`;

/** The lead, if this viewer may see it; 404 otherwise (never 403: an id tells nothing). */
export async function visibleLead(v: Viewer, id: string): Promise<LeadRow> {
  const sql = sqlOrThrow();
  const [r] = await sql<LeadRow[]>`
    select l.*, u.came_from from crm_leads l left join users u on u.id = l.user_id
    where l.id = ${id}::uuid and ${leadScope(sql, v)}`;
  if (!r) throw new NotFoundError('Lead not found');
  return r;
}

export async function canSeeLead(v: Viewer, id: string): Promise<boolean> {
  if (isManager(v)) return true;
  const sql = sqlOrThrow();
  const [r] = await sql<{ ok: boolean }[]>`select true as ok from crm_leads l where l.id = ${id}::uuid and ${leadScope(sql, v)}`;
  return !!r;
}

const DEFAULT_SETTINGS: SalesTeamSettings = { roundRobin: false, acceptMinutes: 10, matchCityLanguage: true, morningEmail: true };

/** platform_settings.sales_team (migration 0170), with the defaults filled in. */
export async function readTeamSettings(): Promise<SalesTeamSettings> {
  const sql = sqlOrThrow();
  const [r] = await sql<{ value: Partial<SalesTeamSettings> | string | null }[]>`select value from platform_settings where key = 'sales_team'`;
  let v = r?.value ?? {};
  if (typeof v === 'string') { try { v = JSON.parse(v) as Partial<SalesTeamSettings>; } catch { v = {}; } }
  const minutes = Number(v?.acceptMinutes);
  return {
    roundRobin: v?.roundRobin === true,
    acceptMinutes: Number.isFinite(minutes) && minutes >= 1 && minutes <= 24 * 60 ? Math.round(minutes) : DEFAULT_SETTINGS.acceptMinutes,
    // Phase 2 (0172): on unless turned off.
    matchCityLanguage: v?.matchCityLanguage !== false,
    morningEmail: v?.morningEmail !== false,
  };
}
