/**
 * Who can see a case inside a firm (migration 0144).
 *
 * Two controls, both off by default:
 *   - cases.is_private: only the people ON the case see it (other admins too).
 *   - firms.own_cases_only: members without `matter.private` see only the
 *     cases they are on; admins still see every non-private case.
 *
 * "On the case" means any of:
 *   - cases.created_by_user_id (whoever added it),
 *   - a case_assignments row (lead / collaborator / observer),
 *   - an active cross-firm co-counsel grant (case_guest_grants),
 *   - the assignee of a task on the case, when that task was created by
 *     someone else who is on the case, or by a firm admin and the case is not
 *     private. (So an admin assigning work opens the case to the assignee, but
 *     nobody can open a case to themselves, or a private case they are not on,
 *     by creating a task labelled with its title.)
 *
 * The rule is ONE SQL predicate, `caseVisibleClause`, used by every read of a
 * case or of anything linked to a case. The two DB functions it calls
 * (case_filter_applies, user_sees_own_cases_only) take only the viewer id, so
 * Postgres evaluates them once per query (InitPlan), and when no rule applies
 * to the viewer the predicate is true for every row: with both controls off
 * and no private case, every query returns exactly what it did before.
 *
 * The viewer comes from the request: requireAuth runs the rest of the request
 * inside `runAsViewer(req.user.id)`. Code with no request (jobs, scripts) has
 * no viewer and is not filtered; jobs that act FOR a user (reminders, the
 * calendar feed) pass that user explicitly.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import { db } from '../db/client';

// Own copy (not tenant.isUuid): tenant.ts imports this module.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isUuid(v: string | null | undefined): v is string {
  return typeof v === 'string' && UUID_RE.test(v);
}

interface ViewerCtx {
  userId: string | null;
}

const store = new AsyncLocalStorage<ViewerCtx>();

/** A viewer: a user id; null = an unknown user (filtered as someone who is
 *  on no case); undefined = take it from the request (no request = system,
 *  no filter). */
export type Viewer = string | null | undefined;

/** Run `fn` (and everything it awaits) as `userId`. */
export function runAsViewer<T>(userId: string | null | undefined, fn: () => T): T {
  return store.run({ userId: userId ?? null }, fn);
}

/** Run `fn` with no viewer (no case filter): the superadmin console. */
export function runAsSystem<T>(fn: () => T): T {
  return store.exit(fn);
}

/** The viewer of the current request; undefined when there is no request. */
export function currentViewerId(): string | null | undefined {
  const s = store.getStore();
  return s ? s.userId : undefined;
}

/** Express middleware: (re)bind the signed-in user as the viewer. requireAuth
 *  already does this; use it after any middleware that resumes in another
 *  async context (e.g. a stream-callback body parser). */
export function bindViewer(
  req: { user?: { id: string } },
  _res: unknown,
  next: () => void,
): void {
  runAsViewer(req.user?.id ?? null, next);
}

// The nil uuid never matches a user: an unknown viewer is filtered as a user
// who is on no case.
const NIL_UUID = '00000000-0000-0000-0000-000000000000';
const IDENT_RE = /^[a-z_][a-z0-9_]*(\.[a-z_][a-z0-9_]*)?$/i;

function ident(x: string): string {
  if (!IDENT_RE.test(x)) throw new Error(`case-access: bad SQL identifier ${x}`);
  return x;
}

/** The uuid literal to filter by, or null for "no filter" (system). */
function viewerLiteral(viewer: Viewer): string | null {
  const v = viewer === undefined ? currentViewerId() : viewer;
  if (v === undefined) return null;
  return `'${v && isUuid(v) ? v.toLowerCase() : NIL_UUID}'::uuid`;
}

/** True when the current call is filtered (there is a viewer). */
export function isFiltered(viewer?: Viewer): boolean {
  return viewerLiteral(viewer) !== null;
}

/**
 * SQL boolean (as text): the `cases` row aliased `alias` is visible to the
 * viewer. Never NULL. The viewer id is a validated uuid literal, so the text
 * is safe to splice with sql.unsafe.
 */
export function caseVisibleClause(alias = 'c', viewer?: Viewer): string {
  const u = viewerLiteral(viewer);
  if (u === null) return 'true';
  const a = ident(alias);
  return `coalesce((
    not (select case_filter_applies(${u}))
    or (not ${a}.is_private and not (select user_sees_own_cases_only(${u})))
    or ${a}.created_by_user_id = ${u}
    or exists (select 1 from case_assignments ca_v
                where ca_v.case_id = ${a}.id and ca_v.user_id = ${u})
    or exists (select 1 from case_guest_grants gg_v
                where gg_v.case_id = ${a}.id and gg_v.guest_user_id = ${u}
                  and gg_v.status = 'active')
    or exists (select 1 from tasks t_v
                 join users tc_v on tc_v.id = t_v.created_by_user_id
                                and tc_v.firm_id = ${a}.firm_id
                where t_v.case_id = ${a}.id
                  and t_v.assignee_user_id = ${u}
                  and t_v.created_by_user_id <> ${u}
                  and (tc_v.id = ${a}.created_by_user_id
                       or exists (select 1 from case_assignments ca_t
                                   where ca_t.case_id = ${a}.id and ca_t.user_id = tc_v.id)
                       or (not ${a}.is_private and user_is_case_admin(tc_v.id))))
  ), false)`;
}

/**
 * SQL boolean (as text): a row whose case link is the column `caseIdCol` is
 * visible. A row with no case (null) is visible.
 */
export function caseIdVisibleClause(caseIdCol: string, viewer?: Viewer): string {
  const u = viewerLiteral(viewer);
  if (u === null) return 'true';
  const col = ident(caseIdCol);
  return `(not (select case_filter_applies(${u}))
    or ${col} is null
    or exists (select 1 from cases vc_i where vc_i.id = ${col} and ${caseVisibleClause('vc_i', viewer)}))`;
}

/**
 * SQL boolean (as text) for rows that carry a case id and/or only a case
 * title (case_label / drafts.matter):
 *   - with a case id: visible when that case is;
 *   - with only a title: hidden when it names a live case of the firm the
 *     viewer can't see, visible otherwise (it names no case, or only cases the
 *     viewer can see).
 * Pass `caseIdCol: null` for tables with no case id column (drafts).
 */
export function linkedRowVisibleClause(
  cols: { caseIdCol: string | null; labelCol: string; firmCol: string },
  viewer?: Viewer,
): string {
  const u = viewerLiteral(viewer);
  if (u === null) return 'true';
  const label = ident(cols.labelCol);
  const firm = ident(cols.firmCol);
  const byLabel = `not exists (select 1 from cases vc_l
      where vc_l.firm_id = ${firm} and vc_l.deleted_at is null
        and nullif(trim(${label}), '') is not null
        and lower(trim(vc_l.title)) = lower(trim(${label}))
        and not ${caseVisibleClause('vc_l', viewer)})`;
  if (!cols.caseIdCol) {
    return `(not (select case_filter_applies(${u})) or ${byLabel})`;
  }
  const id = ident(cols.caseIdCol);
  return `(not (select case_filter_applies(${u}))
    or (${id} is not null and exists (select 1 from cases vc_r
          where vc_r.id = ${id} and ${caseVisibleClause('vc_r', viewer)}))
    or (${id} is null and ${byLabel}))`;
}

// Anything with .unsafe(text): the db() client or a transaction.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySql = { unsafe: (q: string, ...rest: any[]) => any };

/** Fragment versions for tagged templates: ${caseVisible(sql, 'c')}. */
export function caseVisible(sql: AnySql, alias = 'c', viewer?: Viewer) {
  return sql.unsafe(caseVisibleClause(alias, viewer)) as never;
}
export function caseIdVisible(sql: AnySql, caseIdCol: string, viewer?: Viewer) {
  return sql.unsafe(caseIdVisibleClause(caseIdCol, viewer)) as never;
}
export function linkedRowVisible(
  sql: AnySql,
  cols: { caseIdCol: string | null; labelCol: string; firmCol: string },
  viewer?: Viewer,
) {
  return sql.unsafe(linkedRowVisibleClause(cols, viewer)) as never;
}

/**
 * Can the viewer open this case? False for another firm's case, a deleted
 * one, or one hidden from them. Callers answer false with 404, never 403.
 */
export async function canSeeCase(
  caseId: string | null | undefined,
  firmId: string | null | undefined,
  viewer?: Viewer,
  opts: { includeDeleted?: boolean } = {},
): Promise<boolean> {
  if (!caseId || !firmId || !isUuid(caseId) || !isUuid(firmId)) return false;
  const sql = db();
  if (!sql) return false;
  const rows = await sql<{ id: string }[]>`
    select c.id from cases c
    where c.id = ${caseId}::uuid and c.firm_id = ${firmId}::uuid
      and (${opts.includeDeleted === true} or c.deleted_at is null)
      and ${caseVisible(sql, 'c', viewer)}
    limit 1`;
  return rows.length > 0;
}

/** Ids of the firm's cases hidden from the viewer (for code that filters
 *  in memory, e.g. merged lists). Empty when no rule applies. */
export async function hiddenCaseIds(firmId: string | null | undefined, viewer?: Viewer): Promise<Set<string>> {
  const out = new Set<string>();
  if (!firmId || !isUuid(firmId) || !isFiltered(viewer)) return out;
  const sql = db();
  if (!sql) return out;
  const rows = await sql<{ id: string }[]>`
    select c.id from cases c
    where c.firm_id = ${firmId}::uuid and not ${caseVisible(sql, 'c', viewer)}`;
  for (const r of rows) out.add(r.id);
  return out;
}
