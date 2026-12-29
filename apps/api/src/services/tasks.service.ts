import type { Task, TaskBoard, TaskColumn, TaskEvent, TaskEventKind } from '@lexdraft/types';
import { db } from '../db/client';
import { SEED_TASKS } from '../data/seed';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../lib/errors';
import { logger } from '../logger';
import { notificationsStore } from './notifications.service';
import { initialsOf, notifyAssigned, requireMember } from './team-work.service';

interface TaskRow {
  id: string;
  case_label: string;
  title: string;
  due_date: string | Date | null;
  priority: Task['priority'];
  assignee: string;
  comments_count: number;
  column_name: TaskColumn;
  case_id?: string | null;
  assignee_user_id?: string | null;
  assignee_name?: string | null;
  created_by_user_id?: string | null;
  created_by_name?: string | null;
}

/** Who acts on a task (route's signed-in user). */
export interface TaskActor { id: string; name: string }

/** The signed-in user reading the board: drives the per-task review flags. */
interface Viewer { id: string | null; admin: boolean }

let memory: TaskBoard = JSON.parse(JSON.stringify(SEED_TASKS));

// =============================================================================
// task-review (migration 0143, owner 2026-12-29): the assignee submits the
// work for review, whoever assigned it (or a firm admin) approves it or sends
// it back with a comment. Each step is kept in task_events and the other side
// is told through the bell (notificationsStore, which also pushes to phones).
//
// The rule, enforced here for every way a task moves (move, PATCH, submit,
// approve, send back): a task SOMEONE ELSE assigned (created_by_user_id set,
// assignee set, and they differ) can be marked done only by its creator or a
// firm admin, and leaves Review only through Approve or Send back. A task
// nobody assigned, or one the assignee made for themselves, moves freely as
// before, so a solo advocate is never blocked.
// =============================================================================

type ReviewFields = Pick<TaskRow, 'assignee_user_id' | 'created_by_user_id'>;

/** Someone else assigned it: only they or a firm admin may close it. */
export function needsApproval(r: ReviewFields): boolean {
  return !!r.created_by_user_id && !!r.assignee_user_id && r.created_by_user_id !== r.assignee_user_id;
}

function canApproveAs(r: ReviewFields, v: Viewer): boolean {
  if (!needsApproval(r)) return true;
  return !!v.id && (v.id === r.created_by_user_id || v.admin);
}

/** In Review and `v` is one of the people asked to review it (never the assignee). */
function awaitingReviewBy(r: ReviewFields & { column_name: TaskColumn }, v: Viewer): boolean {
  if (r.column_name !== 'review' || !v.id || v.id === r.assignee_user_id) return false;
  if (needsApproval(r)) return v.id === r.created_by_user_id || v.admin;
  if (r.created_by_user_id && r.created_by_user_id !== r.assignee_user_id) return v.id === r.created_by_user_id;
  return v.admin;
}

const ADMIN_PREDICATE = `((r.name = 'Firm Admin' and r.is_system = true)
  or (u.role_id is null and u.role in ('Firm Admin', 'Managing Partner')))`;

/** Active Firm Admins of the firm (the system role, or the legacy role text). */
async function firmAdminIds(firmId: string): Promise<string[]> {
  const sql = db();
  if (!sql) return [];
  const rows = await sql<Array<{ id: string }>>`
    select u.id from users u left join roles r on r.id = u.role_id
    where u.firm_id = ${firmId}::uuid and (u.status is null or u.status = 'active') and not u.is_superadmin
      and ${sql.unsafe(ADMIN_PREDICATE)}
    order by u.created_at`;
  return rows.map((r) => r.id);
}

async function isFirmAdmin(firmId: string, userId: string | null | undefined): Promise<boolean> {
  const sql = db();
  if (!sql || !userId) return false;
  const [row] = await sql<Array<{ ok: boolean }>>`
    select exists (
      select 1 from users u left join roles r on r.id = u.role_id
      where u.id::text = ${userId} and u.firm_id = ${firmId}::uuid
        and (u.status is null or u.status = 'active') and not u.is_superadmin
        and ${sql.unsafe(ADMIN_PREDICATE)}
    ) as ok`;
  return !!row?.ok;
}

function fromRow(r: TaskRow, viewer?: Viewer): Task {
  const due =
    r.due_date instanceof Date
      ? r.due_date.toISOString().slice(0, 10)
      : (r.due_date ?? '');
  return {
    id: r.id,
    case: r.case_label,
    title: r.title,
    due,
    priority: r.priority,
    assignee: r.assignee,
    comments: r.comments_count,
    column: r.column_name,
    caseId: r.case_id ?? null,
    assigneeUserId: r.assignee_user_id ?? null,
    assigneeName: r.assignee_name ?? null,
    createdByUserId: r.created_by_user_id ?? null,
    ...(r.created_by_name !== undefined ? { createdByName: r.created_by_name ?? null } : {}),
    ...(viewer
      ? {
          needsApproval: needsApproval(r),
          canApprove: canApproveAs(r, viewer),
          awaitingMyReview: awaitingReviewBy(r, viewer),
        }
      : {}),
  };
}

function emptyBoard(): TaskBoard {
  return { pending: [], progress: [], review: [], done: [] };
}

/** Tasks of a firm (or one of them), with names. case_id (0089) and the 0118
 *  columns are read via to_jsonb so this works before those migrations ran. */
async function selectTasks(firmId: string, taskId?: string): Promise<TaskRow[]> {
  const sql = db()!;
  return sql<TaskRow[]>`
    select t.id, t.case_label, t.title, t.due_date, t.priority, t.assignee,
           t.comments_count, t.column_name, to_jsonb(t) ->> 'case_id' as case_id,
           to_jsonb(t) ->> 'assignee_user_id' as assignee_user_id,
           to_jsonb(t) ->> 'created_by_user_id' as created_by_user_id,
           au.name as assignee_name, cu.name as created_by_name
    from tasks t
    left join users au on au.id::text = to_jsonb(t) ->> 'assignee_user_id'
    left join users cu on cu.id::text = to_jsonb(t) ->> 'created_by_user_id'
    where t.firm_id = ${firmId}::uuid ${taskId ? sql`and t.id::text = ${taskId}` : sql``}
    order by t.created_at
  `;
}

interface ReviewRow extends ReviewFields {
  id: string;
  title: string;
  column_name: TaskColumn;
  created_by_name: string | null;
}

async function loadReviewRow(taskId: string, firmId: string): Promise<ReviewRow | undefined> {
  const sql = db()!;
  const [row] = await sql<ReviewRow[]>`
    select t.id, t.title, t.column_name, t.assignee_user_id, t.created_by_user_id, cu.name as created_by_name
    from tasks t left join users cu on cu.id = t.created_by_user_id
    where t.id::text = ${taskId} and t.firm_id = ${firmId}::uuid
    limit 1`;
  return row;
}

async function canApprove(row: ReviewRow, firmId: string, userId: string | null | undefined): Promise<boolean> {
  if (!needsApproval(row)) return true;
  if (!userId) return false;
  if (userId === row.created_by_user_id) return true;
  return isFirmAdmin(firmId, userId);
}

const whoMayReview = (row: ReviewRow) =>
  row.created_by_name ? `${row.created_by_name} (who assigned it) or a firm admin` : 'the person who assigned it or a firm admin';

/** The move rules for a task someone else assigned (see the note at the top). */
async function assertCanMove(row: ReviewRow, to: TaskColumn, firmId: string, actor: TaskActor | undefined): Promise<void> {
  if (!needsApproval(row) || row.column_name === to) return;
  const approver = await canApprove(row, firmId, actor?.id);
  if (to === 'done' && !approver) {
    throw new ForbiddenError(`Only ${whoMayReview(row)} can mark this task done. Submit it for review instead.`, { code: 'review_required' });
  }
  if (row.column_name === 'review' && to !== 'done') {
    if (!approver) {
      throw new ForbiddenError(`This task is waiting for review. Only ${whoMayReview(row)} can approve it or send it back.`, { code: 'review_pending' });
    }
    throw new BadRequestError('To send this task back, use "Send back" and add a comment.', { code: 'comment_required' });
  }
}

const clip = (s: string, n = 140) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Who is asked to review: the person who assigned it (when still active),
 *  else the firm admins. Never the one acting. */
async function reviewRecipients(firmId: string, row: ReviewRow, actorId: string | undefined): Promise<string[]> {
  const sql = db()!;
  let ids: string[] = [];
  if (row.created_by_user_id && row.created_by_user_id !== row.assignee_user_id) {
    const [u] = await sql<Array<{ id: string }>>`
      select id from users where id = ${row.created_by_user_id}::uuid and firm_id = ${firmId}::uuid
        and (status is null or status = 'active') limit 1`;
    if (u) ids = [u.id];
  }
  if (ids.length === 0) ids = await firmAdminIds(firmId);
  return ids.filter((id) => id !== actorId);
}

/** Bell (and phone push) for a review step. Never throws. */
async function notifyReviewStep(firmId: string, row: ReviewRow, kind: TaskEventKind, actor: TaskActor | undefined, note: string): Promise<void> {
  try {
    const actorName = actor?.name ?? 'A colleague';
    if (kind === 'submitted') {
      for (const userId of await reviewRecipients(firmId, row, actor?.id)) {
        await notificationsStore.create({
          firmId, userId, tone: 'cobalt', icon: 'tasks', view: 'tasks?review=1',
          title: `${actorName} submitted a task for review`,
          body: note ? `${row.title} · ${clip(note)}` : row.title,
          dedupeKey: `task-submitted:${row.id}`,
        });
      }
      return;
    }
    if (kind !== 'approved' && kind !== 'sent_back') return;
    const assignee = row.assignee_user_id;
    if (!assignee || assignee === actor?.id) return;
    await notificationsStore.create({
      firmId, userId: assignee, icon: 'tasks', view: 'tasks?mine=1',
      tone: kind === 'approved' ? 'sage' : 'amber',
      title: kind === 'approved' ? `${actorName} approved your task` : `${actorName} sent your task back`,
      body: note ? `${row.title} · ${clip(note)}` : row.title,
      dedupeKey: `task-reviewed:${row.id}`,
    });
  } catch (err) {
    logger.warn({ err, taskId: row.id, kind }, 'task review notification not sent');
  }
}

/** Move a task and, when the move is a review step, record it and tell the
 *  other side. Guarded on the column it was read in, so a double click or two
 *  people at once never record a step twice. */
async function transition(
  row: ReviewRow,
  to: TaskColumn,
  firmId: string,
  actor: TaskActor | undefined,
  opts: { kind?: TaskEventKind; note?: string; documentIds?: string[] } = {},
): Promise<void> {
  const sql = db()!;
  const from = row.column_name;
  const kind: TaskEventKind | null =
    opts.kind
    ?? (to === 'review' && from !== 'review' ? 'submitted'
      : to === 'done' && from !== 'done' && (from === 'review' || needsApproval(row)) ? 'approved'
        : null);
  const note = (opts.note ?? '').trim();
  const docs = opts.documentIds ?? [];
  const moved = await sql.begin(async (tx) => {
    const rows = await tx`
      update tasks set column_name = ${to}::task_column,
                       comments_count = comments_count + ${kind && note ? 1 : 0}
      where id = ${row.id}::uuid and firm_id = ${firmId}::uuid and column_name = ${from}::task_column
      returning id`;
    if (rows.length === 0) return false;
    if (kind) {
      await tx`
        insert into task_events (firm_id, task_id, actor_user_id, actor_name, kind, note, document_ids)
        values (${firmId}::uuid, ${row.id}::uuid, ${actor?.id ?? null}::uuid, ${actor?.name ?? ''},
                ${kind}, ${note}, ${JSON.stringify(docs)}::jsonb)`;
    }
    return true;
  });
  if (!moved) {
    throw new ConflictError('Someone else just changed this task. Refresh the board and try again.', { code: 'task_changed' });
  }
  if (kind) await notifyReviewStep(firmId, row, kind, actor, note);
}

/** Linked work must be live documents of this firm. Returns the ids, deduped. */
async function checkDocuments(firmId: string, ids: string[]): Promise<string[]> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return [];
  const sql = db()!;
  const rows = await sql<Array<{ id: string }>>`
    select id from documents
    where firm_id = ${firmId}::uuid and id::text = any(${unique}::text[]) and deleted_at is null`;
  if (rows.length !== unique.length) {
    throw new BadRequestError('One of the linked documents could not be found. Pick it again.', { code: 'document_not_found' });
  }
  return unique;
}

function needDb() {
  const sql = db();
  if (!sql) throw new BadRequestError('Task review needs the database.');
  return sql;
}

async function loadForReview(taskId: string, firmId: string | null): Promise<{ row: ReviewRow; firmId: string }> {
  if (!firmId) throw new NotFoundError('Task not found');
  needDb();
  const row = await loadReviewRow(taskId, firmId);
  if (!row) throw new NotFoundError('Task not found');
  return { row, firmId };
}

interface EventRow {
  id: string;
  kind: TaskEventKind;
  note: string;
  actor_user_id: string | null;
  actor_name: string;
  document_ids: unknown;
  created_at: string | Date;
}

function idList(v: unknown): string[] {
  let arr: unknown = v;
  if (typeof v === 'string') {
    try { arr = JSON.parse(v); } catch { arr = []; }
  }
  return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [];
}

export interface TaskDetail { task: Task; history: TaskEvent[] }

export const tasksService = {
  async board(firmId: string | null, viewerId?: string | null): Promise<TaskBoard> {
    if (!firmId) return emptyBoard();
    const sql = db();
    if (sql) {
      // Sequential on purpose: two small queries, and the in-memory test
      // Postgres mixes up parallel statements on one pool.
      const rows = await selectTasks(firmId);
      const admin = await isFirmAdmin(firmId, viewerId);
      const viewer: Viewer = { id: viewerId ?? null, admin };
      const board = emptyBoard();
      for (const row of rows) board[row.column_name].push(fromRow(row, viewer));
      return board;
    }
    return memory;
  },

  /** One task with the review flags for `viewerId`, and its history. */
  async detail(taskId: string, firmId: string | null, viewerId?: string | null): Promise<TaskDetail | undefined> {
    if (!firmId || !db()) return undefined;
    const [row] = await selectTasks(firmId, taskId);
    if (!row) return undefined;
    const admin = await isFirmAdmin(firmId, viewerId);
    const history = await tasksService.history(taskId, firmId);
    return { task: fromRow(row, { id: viewerId ?? null, admin }), history };
  },

  async move(taskId: string, to: TaskColumn, firmId: string | null, actor?: TaskActor): Promise<TaskBoard | undefined> {
    if (!firmId) return emptyBoard();
    const sql = db();
    if (sql) {
      const row = await loadReviewRow(taskId, firmId);
      if (!row) return undefined;
      if (row.column_name !== to) {
        await assertCanMove(row, to, firmId, actor);
        await transition(row, to, firmId, actor);
      }
      return tasksService.board(firmId, actor?.id);
    }
    const cols: TaskColumn[] = ['pending', 'progress', 'review', 'done'];
    let task: Task | undefined;
    for (const k of cols) {
      const i = memory[k].findIndex((t) => t.id === taskId);
      if (i >= 0) {
        task = memory[k][i]!;
        memory[k].splice(i, 1);
        break;
      }
    }
    if (!task) return undefined;
    task.column = to;
    memory[to].push(task);
    return memory;
  },

  /** The assignee hands the work in: note + linked documents, task to Review,
   *  the person who assigned it (else the firm admins) is told. */
  async submit(
    taskId: string, firmId: string | null, actor: TaskActor | undefined,
    input: { note?: string; documentIds?: string[] },
  ): Promise<TaskDetail> {
    const { row, firmId: firm } = await loadForReview(taskId, firmId);
    if (row.column_name === 'done') throw new ConflictError('This task is already done.', { code: 'task_done' });
    if (row.column_name === 'review') throw new ConflictError('This task is already waiting for review.', { code: 'already_in_review' });
    if (needsApproval(row) && actor?.id !== row.assignee_user_id && !(await canApprove(row, firm, actor?.id))) {
      throw new ForbiddenError('Only the person this task is assigned to can submit it for review.', { code: 'not_assignee' });
    }
    const documentIds = await checkDocuments(firm, input.documentIds ?? []);
    await transition(row, 'review', firm, actor, { kind: 'submitted', note: input.note, documentIds });
    return (await tasksService.detail(taskId, firm, actor?.id))!;
  },

  /** Review -> Done. Only the creator or a firm admin for an assigned task. */
  async approve(taskId: string, firmId: string | null, actor: TaskActor | undefined, input: { note?: string } = {}): Promise<TaskDetail> {
    const { row, firmId: firm } = await loadForReview(taskId, firmId);
    if (row.column_name !== 'review') throw new ConflictError('This task is not waiting for review.', { code: 'not_in_review' });
    if (!(await canApprove(row, firm, actor?.id))) {
      throw new ForbiddenError(`Only ${whoMayReview(row)} can approve this task.`, { code: 'review_forbidden' });
    }
    await transition(row, 'done', firm, actor, { kind: 'approved', note: input.note });
    return (await tasksService.detail(taskId, firm, actor?.id))!;
  },

  /** Review -> In progress with a comment saying what to change. */
  async sendBack(taskId: string, firmId: string | null, actor: TaskActor | undefined, input: { comment: string }): Promise<TaskDetail> {
    const comment = (input.comment ?? '').trim();
    if (!comment) throw new BadRequestError('Add a comment saying what needs to change.', { code: 'comment_required' });
    const { row, firmId: firm } = await loadForReview(taskId, firmId);
    if (row.column_name !== 'review') throw new ConflictError('This task is not waiting for review.', { code: 'not_in_review' });
    if (!(await canApprove(row, firm, actor?.id))) {
      throw new ForbiddenError(`Only ${whoMayReview(row)} can send this task back.`, { code: 'review_forbidden' });
    }
    await transition(row, 'progress', firm, actor, { kind: 'sent_back', note: comment });
    return (await tasksService.detail(taskId, firm, actor?.id))!;
  },

  /** A plain comment in the task's history (bumps comments_count). */
  async addComment(taskId: string, firmId: string | null, actor: TaskActor | undefined, input: { note: string }): Promise<TaskDetail> {
    const note = (input.note ?? '').trim();
    if (!note) throw new BadRequestError('Write a comment first.', { code: 'comment_required' });
    const { row, firmId: firm } = await loadForReview(taskId, firmId);
    const sql = needDb();
    await sql.begin(async (tx) => {
      await tx`update tasks set comments_count = comments_count + 1 where id = ${row.id}::uuid and firm_id = ${firm}::uuid`;
      await tx`
        insert into task_events (firm_id, task_id, actor_user_id, actor_name, kind, note)
        values (${firm}::uuid, ${row.id}::uuid, ${actor?.id ?? null}::uuid, ${actor?.name ?? ''}, 'comment', ${note})`;
    });
    return (await tasksService.detail(taskId, firm, actor?.id))!;
  },

  /** Who submitted, approved, sent back or commented, oldest first, with the
   *  documents linked (names read now; a binned one is flagged). */
  async history(taskId: string, firmId: string | null): Promise<TaskEvent[]> {
    const sql = db();
    if (!sql || !firmId) return [];
    const rows = await sql<EventRow[]>`
      select e.id, e.kind, e.note, e.actor_user_id,
             coalesce(u.name, nullif(e.actor_name, ''), 'Someone') as actor_name,
             e.document_ids, e.created_at
      from task_events e left join users u on u.id = e.actor_user_id
      where e.task_id::text = ${taskId} and e.firm_id = ${firmId}::uuid
      order by e.created_at, e.id`;
    const allIds = [...new Set(rows.flatMap((r) => idList(r.document_ids)))];
    const docs = new Map<string, { name: string; hasFile: boolean; inBin: boolean }>();
    if (allIds.length > 0) {
      const found = await sql<Array<{ id: string; name: string; has_file: boolean; in_bin: boolean }>>`
        select id, name, (storage_key is not null) as has_file, (deleted_at is not null) as in_bin
        from documents where firm_id = ${firmId}::uuid and id::text = any(${allIds}::text[])`;
      for (const d of found) docs.set(d.id, { name: d.name, hasFile: !!d.has_file, inBin: !!d.in_bin });
    }
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      note: r.note,
      actorUserId: r.actor_user_id,
      actorName: r.actor_name,
      documents: idList(r.document_ids).flatMap((id) => {
        const d = docs.get(id);
        return d ? [{ id, name: d.name, hasFile: d.hasFile, ...(d.inBin ? { inBin: true } : {}) }] : [];
      }),
      createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
    }));
  },

  async create(input: Omit<Task, 'id'>, firmId: string | null, actor?: TaskActor): Promise<Task> {
    if (!firmId) {
      throw Object.assign(new Error('No firm attached - cannot create task'), { status: 422 });
    }
    const sql = db();
    if (sql) {
      // team-work: a member picked from the team; the board avatar shows their initials.
      const member = input.assigneeUserId ? await requireMember(firmId, input.assigneeUserId) : null;
      const rows = await sql<TaskRow[]>`
        insert into tasks (firm_id, case_label, title, due_date, priority, assignee, comments_count, column_name,
                           assignee_user_id, created_by_user_id)
        values (${firmId}::uuid, ${input.case}, ${input.title}, ${input.due || null},
                ${input.priority}::task_priority, ${member ? initialsOf(member.name) : input.assignee},
                ${input.comments}, ${input.column}::task_column,
                ${member?.id ?? null}::uuid, ${actor?.id ?? null}::uuid)
        returning id, case_label, title, due_date, priority, assignee, comments_count, column_name,
                  assignee_user_id, created_by_user_id
      `;
      const task = fromRow({ ...rows[0]!, assignee_name: member?.name ?? null });
      if (member && actor) {
        await notifyAssigned({ firmId, actorId: actor.id, actorName: actor.name, member, kind: 'task', title: task.title, due: task.due, dedupeKey: `task-assigned:${task.id}:${member.id}` });
      }
      return task;
    }
    const allIds = Object.values(memory).flat().map((t) => Number(t.id.replace(/\D/g, ''))).filter(Number.isFinite);
    const next = (allIds.length ? Math.max(...allIds) : 0) + 1;
    const task: Task = { ...input, id: `t${next}` };
    memory[task.column].push(task);
    return task;
  },

  async update(taskId: string, patch: Partial<Task>, firmId: string | null, actor?: TaskActor): Promise<Task | undefined> {
    if (!firmId) return undefined;
    const sql = db();
    if (sql) {
      const member = patch.assigneeUserId ? await requireMember(firmId, patch.assigneeUserId) : null;
      const before = await loadReviewRow(taskId, firmId);
      if (!before) return undefined;
      // task-review: an assigned task is handed to someone else only by whoever
      // assigned it or a firm admin (else the assignee could pass it to the
      // creator and then close it themselves).
      if (member && member.id !== before.assignee_user_id && needsApproval(before) && !(await canApprove(before, firmId, actor?.id))) {
        throw new ForbiddenError(`Only ${whoMayReview(before)} can reassign this task.`, { code: 'reassign_forbidden' });
      }
      // A column change follows the same rules as the board's move.
      if (patch.column && patch.column !== before.column_name) {
        await assertCanMove(before, patch.column, firmId, actor);
        await transition(before, patch.column, firmId, actor);
      }
      if (member) patch = { ...patch, assignee: initialsOf(member.name) };
      const rows = await sql<TaskRow[]>`
        update tasks set
          assignee_user_id = coalesce(${member?.id ?? null}::uuid, assignee_user_id),
          title          = coalesce(${patch.title ?? null}, title),
          case_label     = coalesce(${patch.case ?? null}, case_label),
          due_date       = coalesce(${patch.due ?? null}, due_date),
          priority       = coalesce(${patch.priority ?? null}::task_priority, priority),
          assignee       = coalesce(${patch.assignee ?? null}, assignee),
          comments_count = coalesce(${patch.comments ?? null}, comments_count)
        where id::text = ${taskId} and firm_id = ${firmId}::uuid
        returning id, case_label, title, due_date, priority, assignee, comments_count, column_name,
                  assignee_user_id, created_by_user_id
      `;
      const row = rows[0];
      if (!row) return undefined;
      const task = fromRow({ ...row, assignee_name: member?.name ?? null });
      // Re-assigned to someone new: tell them.
      if (member && actor && before.assignee_user_id !== member.id) {
        await notifyAssigned({ firmId, actorId: actor.id, actorName: actor.name, member, kind: 'task', title: task.title, due: task.due, dedupeKey: `task-assigned:${task.id}:${member.id}` });
      }
      return task;
    }
    for (const k of Object.keys(memory) as TaskColumn[]) {
      const i = memory[k].findIndex((t) => t.id === taskId);
      if (i >= 0) {
        memory[k][i] = { ...memory[k][i]!, ...patch, id: taskId };
        return memory[k][i];
      }
    }
    return undefined;
  },

  async remove(taskId: string, firmId: string | null, actor?: TaskActor): Promise<boolean> {
    if (!firmId) return false;
    const sql = db();
    if (sql) {
      // task-review: the assignee does not delete an assigned task instead of
      // submitting it; whoever assigned it or a firm admin can.
      const before = await loadReviewRow(taskId, firmId);
      if (!before) return false;
      if (needsApproval(before) && !(await canApprove(before, firmId, actor?.id))) {
        throw new ForbiddenError(`Only ${whoMayReview(before)} can delete this task.`, { code: 'delete_forbidden' });
      }
      const rows = await sql`
        delete from tasks where id::text = ${taskId} and firm_id = ${firmId}::uuid returning id
      `;
      return rows.length > 0;
    }
    for (const k of Object.keys(memory) as TaskColumn[]) {
      const i = memory[k].findIndex((t) => t.id === taskId);
      if (i >= 0) {
        memory[k].splice(i, 1);
        return true;
      }
    }
    return false;
  },

  reset(): void {
    memory = JSON.parse(JSON.stringify(SEED_TASKS));
  },
};
