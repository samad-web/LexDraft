/**
 * task-review (migration 0143, owner 2026-12-29): the assignee submits a task
 * for review with a note and linked work; only whoever assigned it or a firm
 * admin approves it (Done) or sends it back (In progress, with a comment).
 * Each side gets a bell; each step is kept in the task's history. A task
 * nobody assigned, or one made by the assignee for themselves, moves freely.
 * Real Postgres; WhatsApp stubbed.
 */
import { vi } from 'vitest';

vi.mock('../whatsapp.service', () => ({
  whatsappService: { sendOtp: async () => undefined, sendTemplate: async () => undefined },
}));
// The phone push runs in the background after each bell; its query would race
// the next statement on the in-memory test Postgres. The bell rows are what
// these tests check.
vi.mock('../push.service', () => ({ pushService: { sendToUser: async () => undefined } }));

import express from 'express';
import jwt from 'jsonwebtoken';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { addUserFeatureOverride, seedFirm, seedUser, type SeededUser } from '../../__tests__/integration-fixtures';
import { env } from '../../env';
import { requireAuth } from '../../middleware/auth';
import { errorHandler } from '../../middleware/error';
import { tasksRouter } from '../../routes/tasks.routes';
import { invalidatePermissionsCache } from '../permissions.service';
import { tasksService } from '../tasks.service';

const sql = () => getIntegrationSql();

let server: Server;
let base = '';
beforeAll(async () => {
  // Same as team-work: give the throwaway schema the real priority values.
  const [old] = await sql()<{ n: number }[]>`select count(*)::int as n from pg_enum e join pg_type t on t.oid = e.enumtypid
    where t.typname = 'task_priority' and t.typnamespace = to_regnamespace(current_schema()) and e.enumlabel = 'amber'`;
  if (old!.n) {
    for (const [a, b] of [['vermillion', 'very_high'], ['amber', 'high'], ['cobalt', 'medium'], ['sage', 'low']]) {
      await sql().unsafe(`alter type task_priority rename value '${a}' to '${b}'`);
    }
  }
  const app = express();
  app.use(express.json());
  app.use('/tasks', requireAuth, tasksRouter);
  app.use(errorHandler);
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

const as = (u: SeededUser) => ({ id: u.id, name: u.name });

async function firmWithTeam() {
  const firm = await seedFirm(`Review ${Date.now()}`, 'Firm');
  await sql()`update firms set plan_status = 'active', renews_at = now() + interval '20 days' where id = ${firm.id}::uuid`;
  const head = await seedUser(firm.id, { name: 'Anantha Krishnan', role: 'Managing Partner', systemRole: 'Firm Admin' });
  const partner = await seedUser(firm.id, { name: 'Meera Iyer', role: 'Managing Partner', systemRole: 'Firm Admin' });
  const asha = await seedUser(firm.id, { name: 'Asha Rao', role: 'Associate', systemRole: 'Associate' });
  const ravi = await seedUser(firm.id, { name: 'Ravi Kumar', role: 'Associate', systemRole: 'Associate' });
  return { firm, head, partner, asha, ravi };
}

const notes = async (userId: string) =>
  sql()<Array<{ title: string; body: string; view: string; tone: string }>>`
    select title, body, view, tone from notifications where user_id = ${userId}::uuid order by created_at`;
const reviewNotes = async (userId: string) => (await notes(userId)).filter((n) => !n.title.includes('assigned you'));
const events = async (taskId: string) =>
  sql()<Array<{ kind: string; note: string }>>`select kind, note from task_events where task_id = ${taskId}::uuid order by created_at`;
const columnOf = async (taskId: string) =>
  (await sql()<Array<{ c: string }>>`select column_name::text as c from tasks where id = ${taskId}::uuid`)[0]?.c;

const taskInput = (assigneeUserId?: string, column: 'pending' | 'progress' | 'review' = 'progress') => ({
  title: 'Draft written statement', case: 'Rao v. Krishna Agencies', due: '2030-01-15', priority: 'high' as const,
  assignee: 'ME', comments: 0, column, ...(assigneeUserId ? { assigneeUserId } : {}),
});

async function assigned(t: Awaited<ReturnType<typeof firmWithTeam>>, column: 'pending' | 'progress' | 'review' = 'progress') {
  return tasksService.create(taskInput(t.asha.id, column), t.firm.id, as(t.head));
}

async function caseDoc(firmId: string, name = 'Written statement v1.docx') {
  const [c] = await sql()<{ id: string }[]>`insert into cases (firm_id, cnr, title, court, stage, client, status, type, kind)
    values (${firmId}::uuid, ${`OS ${Date.now()}${Math.random()}`}, 'Rao v. Krishna Agencies', 'City Civil Court', 'Arguments', 'Venkat Rao', 'Active', 'Civil', 'matter') returning id`;
  const [d] = await sql()<{ id: string }[]>`insert into documents (firm_id, case_id, case_label, name, type)
    values (${firmId}::uuid, ${c!.id}::uuid, 'Rao v. Krishna Agencies', ${name}, 'WS') returning id`;
  return d!.id;
}

describe('task-review: submit for review', () => {
  it('the assignee submits with a note and a case document: task to Review, the assigner gets a bell, history kept', async () => {
    const t = await firmWithTeam();
    const task = await assigned(t);
    const docId = await caseDoc(t.firm.id);

    const out = await tasksService.submit(task.id, t.firm.id, as(t.asha), { note: 'First draft done, see para 7.', documentIds: [docId] });
    expect(out.task).toMatchObject({ column: 'review', needsApproval: true, canApprove: false, awaitingMyReview: false, comments: 1 });
    expect(out.history).toEqual([expect.objectContaining({
      kind: 'submitted', note: 'First draft done, see para 7.', actorUserId: t.asha.id, actorName: 'Asha Rao',
      documents: [expect.objectContaining({ id: docId, name: 'Written statement v1.docx' })],
    })]);

    const bell = await reviewNotes(t.head.id);
    expect(bell).toEqual([expect.objectContaining({ title: 'Asha Rao submitted a task for review', view: 'tasks?review=1' })]);
    expect(bell[0]!.body).toContain('Draft written statement');
    expect(bell[0]!.body).toContain('First draft done');
    // Only the one who assigned it is asked; not the other admin, not the assignee.
    expect(await reviewNotes(t.partner.id)).toEqual([]);
    expect(await reviewNotes(t.asha.id)).toEqual([]);

    // Board flags per viewer.
    const forHead = (await tasksService.board(t.firm.id, t.head.id)).review.find((x) => x.id === task.id);
    expect(forHead).toMatchObject({ canApprove: true, awaitingMyReview: true, createdByName: 'Anantha Krishnan' });
    const forPartner = (await tasksService.board(t.firm.id, t.partner.id)).review.find((x) => x.id === task.id);
    expect(forPartner).toMatchObject({ canApprove: true, awaitingMyReview: true });
    const forRavi = (await tasksService.board(t.firm.id, t.ravi.id)).review.find((x) => x.id === task.id);
    expect(forRavi).toMatchObject({ canApprove: false, awaitingMyReview: false });
  });

  it('dragging to Review counts as a submission: recorded and the assigner is told', async () => {
    const t = await firmWithTeam();
    const task = await assigned(t);
    await tasksService.move(task.id, 'review', t.firm.id, as(t.asha));
    expect(await events(task.id)).toEqual([{ kind: 'submitted', note: '' }]);
    expect(await reviewNotes(t.head.id)).toEqual([expect.objectContaining({ title: 'Asha Rao submitted a task for review', body: 'Draft written statement' })]);
  });

  it('refuses: a teammate submitting someone else\'s task, a document of another firm, a task already done or in review', async () => {
    const t = await firmWithTeam();
    const other = await firmWithTeam();
    const task = await assigned(t);
    await expect(tasksService.submit(task.id, t.firm.id, as(t.ravi), { note: 'x' })).rejects.toMatchObject({ status: 403, code: 'not_assignee' });
    const foreignDoc = await caseDoc(other.firm.id);
    await expect(tasksService.submit(task.id, t.firm.id, as(t.asha), { documentIds: [foreignDoc] })).rejects.toMatchObject({ status: 400, code: 'document_not_found' });
    expect(await columnOf(task.id)).toBe('progress');
    expect(await events(task.id)).toEqual([]);
    await tasksService.submit(task.id, t.firm.id, as(t.asha), {});
    await expect(tasksService.submit(task.id, t.firm.id, as(t.asha), {})).rejects.toMatchObject({ status: 409, code: 'already_in_review' });
  });
});

describe('task-review: only the assigner or a firm admin closes an assigned task', () => {
  it('the assignee and a teammate cannot move it to Done (move and PATCH), with a clear 403', async () => {
    const t = await firmWithTeam();
    const task = await assigned(t);
    for (const who of [t.asha, t.ravi]) {
      await expect(tasksService.move(task.id, 'done', t.firm.id, as(who)))
        .rejects.toMatchObject({ status: 403, code: 'review_required', message: expect.stringContaining('Anantha Krishnan (who assigned it) or a firm admin can mark this task done') });
      await expect(tasksService.update(task.id, { column: 'done' }, t.firm.id, as(who)))
        .rejects.toMatchObject({ status: 403, code: 'review_required' });
    }
    await tasksService.submit(task.id, t.firm.id, as(t.asha), { note: 'Done' });
    await expect(tasksService.move(task.id, 'done', t.firm.id, as(t.asha))).rejects.toMatchObject({ status: 403 });
    await expect(tasksService.approve(task.id, t.firm.id, as(t.asha))).rejects.toMatchObject({ status: 403, code: 'review_forbidden' });
    expect(await columnOf(task.id)).toBe('review');
  });

  it('once in Review the assignee cannot pull it out; the reviewer must use Send back with a comment', async () => {
    const t = await firmWithTeam();
    const task = await assigned(t);
    await tasksService.submit(task.id, t.firm.id, as(t.asha), {});
    await expect(tasksService.move(task.id, 'progress', t.firm.id, as(t.asha))).rejects.toMatchObject({ status: 403, code: 'review_pending' });
    await expect(tasksService.move(task.id, 'progress', t.firm.id, as(t.head))).rejects.toMatchObject({ status: 400, code: 'comment_required' });
    await expect(tasksService.sendBack(task.id, t.firm.id, as(t.head), { comment: '   ' })).rejects.toMatchObject({ status: 400, code: 'comment_required' });
    await expect(tasksService.sendBack(task.id, t.firm.id, as(t.ravi), { comment: 'no' })).rejects.toMatchObject({ status: 403 });
    expect(await columnOf(task.id)).toBe('review');
  });

  it('the move endpoint answers 403 with the message for the assignee', async () => {
    const t = await firmWithTeam();
    // The route's own feature gate (tasks need matter.create), whatever the
    // test schema seeds for the Associate role.
    await addUserFeatureOverride(t.asha.id, 'matter.create', 'grant');
    invalidatePermissionsCache();
    const task = await assigned(t);
    const tok = jwt.sign({ sub: t.asha.id, email: t.asha.email, role: t.asha.role, isSuperadmin: false }, env.JWT_SECRET, { expiresIn: '5m' });
    const res = await fetch(`${base}/tasks/${task.id}/move`, {
      method: 'POST', headers: { authorization: `Bearer ${tok}`, 'content-type': 'application/json' }, body: JSON.stringify({ to: 'done' }),
    });
    const body = await res.json() as { error: string; code: string };
    expect({ status: res.status, ...body }).toMatchObject({ status: 403, code: 'review_required', error: expect.stringContaining('Submit it for review instead') });
    expect(await columnOf(task.id)).toBe('progress');
  });

  it('Approve: the assigner moves it to Done, the assignee is told and the history shows it', async () => {
    const t = await firmWithTeam();
    const task = await assigned(t);
    await tasksService.submit(task.id, t.firm.id, as(t.asha), { note: 'Ready' });
    const out = await tasksService.approve(task.id, t.firm.id, as(t.head), { note: 'Good work' });
    expect(out.task.column).toBe('done');
    expect(out.history.map((e) => [e.kind, e.note, e.actorName])).toEqual([
      ['submitted', 'Ready', 'Asha Rao'], ['approved', 'Good work', 'Anantha Krishnan'],
    ]);
    expect(await reviewNotes(t.asha.id)).toEqual([expect.objectContaining({ title: 'Anantha Krishnan approved your task', tone: 'sage', view: 'tasks?mine=1' })]);
    await expect(tasksService.approve(task.id, t.firm.id, as(t.head))).rejects.toMatchObject({ status: 409, code: 'not_in_review' });
  });

  it('another firm admin can approve; dragging to Done by the reviewer counts as approval', async () => {
    const t = await firmWithTeam();
    const a = await assigned(t);
    await tasksService.submit(a.id, t.firm.id, as(t.asha), {});
    await tasksService.move(a.id, 'done', t.firm.id, as(t.partner));
    expect(await columnOf(a.id)).toBe('done');
    expect((await events(a.id)).map((e) => e.kind)).toEqual(['submitted', 'approved']);
    expect(await reviewNotes(t.asha.id)).toEqual([expect.objectContaining({ title: 'Meera Iyer approved your task' })]);
  });

  it('Send back: to In progress with the comment; the assignee is told; they can submit again', async () => {
    const t = await firmWithTeam();
    const task = await assigned(t);
    await tasksService.submit(task.id, t.firm.id, as(t.asha), { note: 'v1' });
    const out = await tasksService.sendBack(task.id, t.firm.id, as(t.head), { comment: 'Add the limitation point.' });
    expect(out.task.column).toBe('progress');
    expect(out.history.at(-1)).toMatchObject({ kind: 'sent_back', note: 'Add the limitation point.', actorName: 'Anantha Krishnan' });
    const bell = await reviewNotes(t.asha.id);
    expect(bell).toEqual([expect.objectContaining({ title: 'Anantha Krishnan sent your task back', tone: 'amber' })]);
    expect(bell[0]!.body).toContain('Add the limitation point.');
    await tasksService.submit(task.id, t.firm.id, as(t.asha), { note: 'v2' });
    expect((await events(task.id)).map((e) => e.kind)).toEqual(['submitted', 'sent_back', 'submitted']);
    // The repeat submission refreshes the assigner's one bell instead of stacking.
    expect(await reviewNotes(t.head.id)).toHaveLength(1);
  });

  it('the assignee cannot reassign or delete an assigned task; the assigner can', async () => {
    const t = await firmWithTeam();
    const task = await assigned(t);
    await expect(tasksService.update(task.id, { assigneeUserId: t.head.id }, t.firm.id, as(t.asha))).rejects.toMatchObject({ status: 403, code: 'reassign_forbidden' });
    await expect(tasksService.remove(task.id, t.firm.id, as(t.asha))).rejects.toMatchObject({ status: 403, code: 'delete_forbidden' });
    // Other edits still work for the assignee.
    expect(await tasksService.update(task.id, { title: 'Draft WS (v2)' }, t.firm.id, as(t.asha))).toMatchObject({ title: 'Draft WS (v2)' });
    await tasksService.update(task.id, { assigneeUserId: t.ravi.id }, t.firm.id, as(t.head));
    expect(await tasksService.remove(task.id, t.firm.id, as(t.head))).toBe(true);
  });
});

describe('task-review: tasks nobody assigned keep today\'s behaviour', () => {
  it('a task the assignee made for themselves, or one with no creator, moves straight to Done', async () => {
    const t = await firmWithTeam();
    const own = await tasksService.create(taskInput(t.asha.id), t.firm.id, as(t.asha));
    await tasksService.move(own.id, 'done', t.firm.id, as(t.asha));
    expect(await columnOf(own.id)).toBe('done');
    const orphan = await tasksService.create(taskInput(t.asha.id), t.firm.id); // no actor: created_by null
    const board = await tasksService.board(t.firm.id, t.ravi.id);
    expect(board.progress.find((x) => x.id === orphan.id)).toMatchObject({ needsApproval: false, canApprove: true });
    await tasksService.move(orphan.id, 'review', t.firm.id, as(t.asha));
    await tasksService.move(orphan.id, 'progress', t.firm.id, as(t.asha));
    await tasksService.move(orphan.id, 'done', t.firm.id, as(t.ravi));
    expect(await columnOf(orphan.id)).toBe('done');
    expect(await tasksService.remove(orphan.id, t.firm.id, as(t.ravi))).toBe(true);
  });

  it('submitting your own task asks the firm admins', async () => {
    const t = await firmWithTeam();
    const own = await tasksService.create(taskInput(t.asha.id), t.firm.id, as(t.asha));
    await tasksService.submit(own.id, t.firm.id, as(t.asha), { note: 'Please check' });
    expect(await reviewNotes(t.head.id)).toEqual([expect.objectContaining({ title: 'Asha Rao submitted a task for review' })]);
    expect(await reviewNotes(t.partner.id)).toHaveLength(1);
    expect(await reviewNotes(t.ravi.id)).toEqual([]);
    const forHead = (await tasksService.board(t.firm.id, t.head.id)).review.find((x) => x.id === own.id);
    expect(forHead).toMatchObject({ awaitingMyReview: true, needsApproval: false });
  });

  it('a solo advocate (only person in the firm) is never blocked and gets no bell from themselves', async () => {
    const firm = await seedFirm(`Solo ${Date.now()}`, 'Solo');
    const me = await seedUser(firm.id, { name: 'Kavya Nair', role: 'Solo Advocate', systemRole: 'Solo Advocate' });
    const task = await tasksService.create(taskInput(me.id), firm.id, as(me));
    await tasksService.submit(task.id, firm.id, as(me), { note: 'self check' });
    await tasksService.approve(task.id, firm.id, as(me));
    expect(await columnOf(task.id)).toBe('done');
    expect(await reviewNotes(me.id)).toEqual([]);
  });
});

describe('task-review: comments', () => {
  it('a comment is kept in the history and counted', async () => {
    const t = await firmWithTeam();
    const task = await assigned(t);
    const out = await tasksService.addComment(task.id, t.firm.id, as(t.head), { note: 'Use the 2024 judgment.' });
    expect(out.task.comments).toBe(1);
    expect(out.history).toEqual([expect.objectContaining({ kind: 'comment', note: 'Use the 2024 judgment.', actorName: 'Anantha Krishnan', documents: [] })]);
    await expect(tasksService.addComment(task.id, t.firm.id, as(t.head), { note: ' ' })).rejects.toMatchObject({ status: 400 });
    const other = await firmWithTeam();
    await expect(tasksService.addComment(task.id, other.firm.id, as(other.head), { note: 'x' })).rejects.toMatchObject({ status: 404 });
  });
});
