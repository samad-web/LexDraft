import { useMemo, useState } from 'react';
import { MatterLink } from '@/components/MatterLink';
import { useSearchParams } from 'react-router-dom';
import { Select } from '@lexdraft/ui';
import { useCurrentUserId, useTeammates } from '@/hooks/useAssignments';
import { Icon, Skeleton, ErrorState, EmptyState } from '@lexdraft/ui';
import { useTaskBoard, useMoveTask, useDeleteTask, useTaskDetail, useApproveTask, useAddTaskComment, taskErrorText } from '@/hooks/useTasks';
import { useUIStore } from '@/store/ui';
import type { DocumentRecord, Task, TaskBoard, TaskColumn, TaskEvent, TaskPriority } from '@lexdraft/types';
import { NewTaskModal } from '@/components/NewTaskModal';
import { SendBackModal, SubmitForReviewModal } from '@/components/TaskReviewModals';
import { DocumentViewerModal } from '@/components/DocumentViewerModal';
import { FAB } from '@/components/FAB';
import { PageHeader } from '@/components/PageHeader';

interface ColumnDef {
  id: TaskColumn;
  label: string;
}

const COLUMNS: ColumnDef[] = [
  { id: 'pending', label: 'Pending' },
  { id: 'progress', label: 'In Progress' },
  { id: 'review', label: 'Under Review' },
  { id: 'done', label: 'Done' },
];

function isOverdue(due: string): boolean {
  return new Date(due) < new Date();
}

/** The avatar's letters. `assignee` should already be initials, but older
 *  rows hold the full name ("Arjun Mehta" spilled over the 22pt circle,
 *  walk 12): reduce anything longer than three letters to initials. */
export function avatarLetters(assignee: string | null | undefined): string {
  const a = (assignee ?? '').trim();
  if (a.length <= 3) return a.toUpperCase();
  const words = a.split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? words[0]![0]! + words[words.length - 1]![0]! : a.slice(0, 2);
  return letters.toUpperCase();
}

export function TasksView() {
  const board = useTaskBoard();
  const moveTask = useMoveTask();
  const deleteTask = useDeleteTask();
  const [openTask, setOpenTask] = useState<Task | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [overCol, setOverCol] = useState<TaskColumn | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  // Two-step confirm on destructive delete. Inline rather than window.confirm
  // because the drawer already has the user's focus - a native dialog would
  // shove that focus to a different layer.
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const showToast = useUIStore((s) => s.showToast);
  // task-review: the dialogs open over the board (the drawer closes first, as
  // it sits above modals), and a linked document opens in the viewer.
  const [submitting, setSubmitting] = useState<Task | null>(null);
  const [sendingBack, setSendingBack] = useState<Task | null>(null);
  const [viewingDoc, setViewingDoc] = useState<DocumentRecord | null>(null);
  const [comment, setComment] = useState('');
  const detail = useTaskDetail(openTask?.id ?? null);
  const approve = useApproveTask();
  const addComment = useAddTaskComment();

  // team-work: All · Assigned to me · Assigned by me · one person. Kept in the
  // URL (?mine=1 / ?by=me / ?assignee=<id>) so notifications and member cards link here.
  const [params, setParams] = useSearchParams();
  const me = useCurrentUserId();
  const team = useTeammates();
  // ?review=1: "Waiting for my review" (the review bell links here).
  const filter: string = params.get('review') ? 'review' : params.get('mine') ? 'me' : params.get('by') === 'me' ? 'by-me' : params.get('assignee') ?? 'all';
  const setFilter = (f: string) => setParams(f === 'review' ? { review: '1' } : f === 'me' ? { mine: '1' } : f === 'by-me' ? { by: 'me' } : f === 'all' ? {} : { assignee: f }, { replace: true });
  const waitingForMe = board.data ? board.data.review.filter((t) => t.awaitingMyReview).length : 0;
  const data = useMemo((): TaskBoard | undefined => {
    if (!board.data || filter === 'all') return board.data;
    const keep = (t: Task) => filter === 'review' ? !!t.awaitingMyReview
      : filter === 'me' ? t.assigneeUserId === me
      : filter === 'by-me' ? t.createdByUserId === me
        : t.assigneeUserId === filter;
    return { pending: board.data.pending.filter(keep), progress: board.data.progress.filter(keep), review: board.data.review.filter(keep), done: board.data.done.filter(keep) };
  }, [board.data, filter, me]);
  const people = team.data ?? [];

  const onMoveError = (err: unknown) => showToast({ type: 'vermillion', text: taskErrorText(err, 'Couldn’t move task') });

  /** Every way a card moves (drag, the column picker, the drawer) goes here.
   *  For a task someone else assigned: the assignee moving it to Review gets
   *  the Submit dialog, the reviewer pulling it out of Review gets Send back.
   *  Anything the server refuses (only the assigner or an admin can mark it
   *  done) comes back in the server's own words. */
  const requestMove = (task: Task, to: TaskColumn, done?: { type: 'sage' | 'cobalt'; text: string }) => {
    if (to === task.column) return;
    if (to === 'review' && task.needsApproval && task.assigneeUserId === me) {
      setSubmitting(task);
      return;
    }
    if (task.column === 'review' && task.needsApproval && task.canApprove && (to === 'pending' || to === 'progress')) {
      setSendingBack(task);
      return;
    }
    moveTask.mutate({ id: task.id, to }, {
      onError: onMoveError,
      ...(done ? { onSuccess: () => showToast(done) } : {}),
    });
  };

  const closeDrawer = () => {
    setOpenTask(null);
    setConfirmingDelete(false);
    setComment('');
  };

  const allTasks = board.data ? COLUMNS.flatMap((c) => board.data[c.id]) : [];
  // The drawer shows the latest copy (flags change after a review step).
  const current: Task | null = openTask ? (detail.data?.task ?? allTasks.find((t) => t.id === openTask.id) ?? openTask) : null;
  const history: TaskEvent[] = detail.data?.history ?? [];

  const approveOpenTask = () => {
    if (!current) return;
    approve.mutate({ id: current.id }, {
      onSuccess: () => showToast({ type: 'sage', text: 'Task approved' }),
      onError: (err) => showToast({ type: 'vermillion', text: taskErrorText(err, 'Couldn’t approve the task') }),
    });
  };

  const postComment = () => {
    if (!current || !comment.trim()) return;
    addComment.mutate({ id: current.id, note: comment.trim() }, {
      onSuccess: () => setComment(''),
      onError: (err) => showToast({ type: 'vermillion', text: taskErrorText(err, 'Couldn’t add the comment') }),
    });
  };

  const deleteOpenTask = () => {
    if (!openTask) return;
    const id = openTask.id;
    deleteTask.mutate(id, {
      onError: (err) => showToast({ type: 'vermillion', text: taskErrorText(err, 'Couldn’t delete task') }),
      onSuccess: () => showToast({ type: 'sage', text: 'Task deleted' }),
    });
    closeDrawer();
  };

  return (
    <div className="col stagger ct ct-tasks" style={{ gap: 24 }}>
      <PageHeader
        title="Tasks"
        description="Your firm's to-dos on a board. Drag a card to move it."
        actions={
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => setModalOpen(true)}
          >
            <Icon name="plus" size={14} /> New task
          </button>
        }
      />
      <NewTaskModal open={modalOpen} onClose={() => setModalOpen(false)} />
      <SubmitForReviewModal task={submitting} onClose={() => setSubmitting(null)} />
      <SendBackModal task={sendingBack} onClose={() => setSendingBack(null)} />
      <DocumentViewerModal doc={viewingDoc} onClose={() => setViewingDoc(null)} />
      <FAB ariaLabel="New task" onClick={() => setModalOpen(true)}>
        <Icon name="plus" size={22} />
      </FAB>

      {(people.length > 1 || waitingForMe > 0 || filter === 'review') && (
        <div className="row ct-filters" role="group" aria-label="Show tasks" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {([['all', 'All tasks'], ['me', 'Assigned to me'], ['by-me', 'Assigned by me']] as const).map(([id, label]) => (
            <button key={id} type="button" className={`btn btn-sm${filter === id ? ' btn-primary' : ''}`} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>
          ))}
          {(waitingForMe > 0 || filter === 'review') && (
            <button type="button" className={`btn btn-sm${filter === 'review' ? ' btn-primary' : ''}`} aria-pressed={filter === 'review'} onClick={() => setFilter('review')}>
              Waiting for your review ({waitingForMe})
            </button>
          )}
          {people.length > 1 && <div style={{ minWidth: 200 }}>
            <Select
              placeholder="By person…"
              value={people.some((p) => p.id === filter) ? filter : ''}
              onChange={(v) => setFilter(v || 'all')}
              options={[{ value: '', label: 'By person…' }, ...people.map((p) => ({ value: p.id, label: p.id === me ? `${p.name} (me)` : p.name }))]}
            />
          </div>}
        </div>
      )}

      {board.isLoading && (
        <div className="ct-board" aria-busy="true" aria-label="Loading task board">
          {COLUMNS.map((col) => (
            <div key={col.id} className="ct-col">
              <div className="ct-col-head">
                <span className="ct-col-title">{col.label}</span>
                <span className="ct-col-count"><Skeleton width={10} height={10} /></span>
              </div>
              {Array.from({ length: 2 }, (_, i) => (
                <div key={i} className="ct-tcard" style={{ cursor: 'default' }}>
                  <Skeleton width={110} height={10} />
                  <Skeleton height={14} />
                  <Skeleton height={14} width="70%" />
                  <Skeleton width={90} height={11} />
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {board.isError && (
        <ErrorState
          icon="tasks"
          title="Couldn't load the task board"
          description="Check your connection and try again."
        />
      )}

      {board.data && COLUMNS.every((col) => board.data[col.id].length === 0) && (
        <EmptyState
          icon="tasks"
          title="No tasks yet"
          description="Add your first task to start tracking work across pending, in progress, under review, and done."
        />
      )}

      {data && board.data && filter !== 'all' && COLUMNS.every((col) => data[col.id].length === 0) && !COLUMNS.every((col) => board.data[col.id].length === 0) && (
        <p className="body-sm muted" role="status">No tasks match this filter. <button type="button" className="auth-link" onClick={() => setFilter('all')}>Show all tasks</button></p>
      )}

      {data && !COLUMNS.every((col) => data[col.id].length === 0) && (() => {
        const open = data.pending.length + data.progress.length + data.review.length;
        const all = [...data.pending, ...data.progress, ...data.review];
        const today = new Date().toISOString().slice(0, 10);
        const overdueCount = all.filter((t) => isOverdue(t.due) && t.due !== today).length;
        const dueToday = all.filter((t) => t.due === today).length;
        return (
          <div className="ct-kpis is-4">
            <div className="ct-kpi"><span className="ct-kpi-label">Open</span><span className="ct-kpi-value">{open}</span><span className="ct-kpi-note">Pending, in progress, in review</span></div>
            <div className="ct-kpi"><span className="ct-kpi-label">Overdue</span><span className="ct-kpi-value">{overdueCount}</span><span className="ct-kpi-note">Past their due date</span></div>
            <div className="ct-kpi"><span className="ct-kpi-label">Due today</span><span className="ct-kpi-value">{dueToday}</span><span className="ct-kpi-note">{dueToday === 1 ? 'Task' : 'Tasks'} to finish today</span></div>
            <div className="ct-kpi"><span className="ct-kpi-label">Done</span><span className="ct-kpi-value">{data.done.length}</span><span className="ct-kpi-note">Approved and closed</span></div>
          </div>
        );
      })()}

      {data && !COLUMNS.every((col) => data[col.id].length === 0) && (
        <div className="ct-board">
          {COLUMNS.map((col) => {
            const tasks = data[col.id];
            return (
              <div
                key={col.id}
                className={`ct-col${overCol === col.id && draggingId ? ' is-over' : ''}`}
                onDragOver={(e) => { e.preventDefault(); if (overCol !== col.id) setOverCol(col.id); }}
                onDragLeave={() => setOverCol((c) => (c === col.id ? null : c))}
                onDrop={() => {
                  const dragged = draggingId ? allTasks.find((t) => t.id === draggingId) : undefined;
                  if (dragged) requestMove(dragged, col.id);
                  setDraggingId(null);
                  setOverCol(null);
                }}
              >
                <div className="ct-col-head">
                  <span className="ct-col-title">{col.label}</span>
                  <span className="ct-col-count">{tasks.length}</span>
                </div>
                {tasks.length === 0 && <div className="ct-col-empty">Drop a task here</div>}
                {tasks.map((task) => {
                  const dueToday = task.due === new Date().toISOString().slice(0, 10);
                  const overdue = col.id !== 'done' && isOverdue(task.due) && !dueToday;
                  return (
                    <div
                      key={task.id}
                      className={`ct-tcard${draggingId === task.id ? ' is-dragging' : ''}`}
                      draggable
                      role="button"
                      tabIndex={0}
                      onDragStart={() => setDraggingId(task.id)}
                      onDragEnd={() => { setDraggingId(null); setOverCol(null); }}
                      onClick={() => setOpenTask(task)}
                      onKeyDown={(e) => { if (e.key === 'Enter') setOpenTask(task); }}
                    >
                      <div className="row" style={{ gap: 8, alignItems: 'flex-start' }}>
                        <span className="ct-tcard-matter" style={{ flex: 1 }}><MatterLink caseId={task.caseId} label={task.case} /></span>
                        {task.awaitingMyReview && <span className="ct-pill is-strong">Your review</span>}
                        <PriorityMark priority={task.priority} />
                      </div>
                      <div className="ct-tcard-title">{task.title}</div>
                      <div className="ct-tcard-foot">
                        <div className="avatar" title={task.assigneeName ?? task.assignee}>{avatarLetters(task.assignee)}</div>
                        {overdue
                          ? <span className="ct-pill is-ink">Overdue · {fmtDue(task.due)}</span>
                          : dueToday && col.id !== 'done'
                            ? <span className="ct-pill is-strong">Due today</span>
                            : <span className="ct-tcard-due">Due {fmtDue(task.due)}</span>}
                        <span className="spacer" />
                        {task.comments > 0 && (
                          <span className="ct-tcard-cmt" title={`${task.comments} comments`}>
                            <Icon name="chat" size={12} /> {task.comments}
                          </span>
                        )}
                      </div>
                      {/* Touch fallback — see LeadsView for rationale. */}
                      <select
                        aria-label={`Move ${task.title} to a different column`}
                        className="input task-move-select"
                        value={col.id}
                        onChange={(e) => {
                          requestMove(task, e.target.value as TaskColumn);
                        }}
                        onClick={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                        onKeyDown={(e) => e.stopPropagation()}
                      >
                        {/* The closed menu shows the current column as a status,
                            not "Move to Done" on a done task (walk 12). */}
                        {COLUMNS.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.id === col.id ? `Status: ${c.label}` : `Move to ${c.label}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}

      {current && (() => {
        const mayApprove = current.canApprove !== false;
        const isAssignee = !!me && current.assigneeUserId === me;
        const maySubmit = !current.needsApproval || isAssignee;
        const reviewer = current.needsApproval && current.createdByName ? current.createdByName : 'a firm admin';
        const openSubmit = () => { setSubmitting(current); closeDrawer(); };
        const openSendBack = () => { setSendingBack(current); closeDrawer(); };
        return (
        <>
          <div className="ct-scrim" onClick={closeDrawer} />
          <aside className="ct-drawer" role="dialog" aria-modal="true" aria-label={current.title}>
            <div className="ct-drawer-top">
              <PriorityMark priority={current.priority} label />
              <span className="spacer" />
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={closeDrawer}
                aria-label="Close"
              >
                <Icon name="close" size={14} />
              </button>
            </div>
            <div>
              <div className="ct-eyebrow">{current.case}</div>
              <h2 className="ct-drawer-title" style={{ marginTop: 8 }}>{current.title}</h2>
            </div>
            <div className="ct-facts">
              <div className="ct-fact">
                <span className="ct-eyebrow">Assignee</span>
                <span className="ct-fact-value">
                  <span className="avatar">{avatarLetters(current.assignee)}</span>
                  {current.assigneeName ?? current.assignee}
                </span>
              </div>
              <div className="ct-fact">
                <span className="ct-eyebrow">Due</span>
                <span className="ct-fact-value">
                  {fmtDue(current.due)}
                  {current.column !== 'done' && isOverdue(current.due) && <span className="ct-pill is-ink">Overdue</span>}
                </span>
              </div>
              {current.needsApproval && current.createdByName && (
                <div className="ct-fact is-wide">
                  <span className="ct-eyebrow">Assigned by</span>
                  <span className="ct-fact-value">{current.createdByName}</span>
                </div>
              )}
              <div className="ct-fact is-wide">
                <span className="ct-eyebrow">Status</span>
                <span className="ct-fact-value">{COLUMNS.find((c) => c.id === current.column)?.label ?? current.column}</span>
              </div>
            </div>
            <div className="ct-drawer-block">
              <span className="ct-eyebrow">Description</span>
              <p className="ct-meta" style={{ margin: 0 }}>No description recorded.</p>
            </div>
            <div className="ct-drawer-actions">
              {current.column === 'review' && (mayApprove ? (
                <>
                  <button type="button" className="btn btn-primary" onClick={approveOpenTask} disabled={approve.isPending}>
                    {approve.isPending ? 'Approving…' : 'Approve'}
                  </button>
                  <button type="button" className="btn" onClick={openSendBack}>Send back</button>
                </>
              ) : (
                <p className="ct-meta" role="status" style={{ margin: 0 }}>Waiting for review by {reviewer}.</p>
              ))}
              {(current.column === 'pending' || current.column === 'progress') && (
                <>
                  {maySubmit && (
                    <button type="button" className="btn btn-primary" onClick={openSubmit}>Submit for review</button>
                  )}
                  {mayApprove && (
                    <button type="button" className="btn" onClick={() => requestMove(current, 'done', { type: 'sage', text: 'Task marked done' })}>
                      Mark done
                    </button>
                  )}
                  {!maySubmit && !mayApprove && (
                    <p className="ct-meta" style={{ margin: 0 }}>Only {current.assigneeName ?? 'the assignee'} can submit this task for review.</p>
                  )}
                </>
              )}
              {current.column === 'done' && mayApprove && (
                <button type="button" className="btn" onClick={() => requestMove(current, 'progress', { type: 'cobalt', text: 'Task reopened' })}>
                  Reopen
                </button>
              )}
            </div>
            <div className="ct-drawer-block">
              <span className="ct-eyebrow">History</span>
              {detail.isLoading ? (
                <Skeleton height={14} width="70%" />
              ) : history.length === 0 ? (
                <p className="ct-meta" style={{ margin: 0 }}>Nothing yet. Submissions, approvals, send-backs and comments show here.</p>
              ) : (
                <ol className="col" style={{ gap: 12, listStyle: 'none', margin: 0, padding: 0 }} aria-label="Task history">
                  {history.map((ev) => (
                    <li key={ev.id} className="col" style={{ gap: 4 }}>
                      <span className="body-sm">
                        <strong>{ev.actorName}</strong> {EVENT_LABEL[ev.kind]}
                        <span className="muted"> · {fmtWhen(ev.createdAt)}</span>
                      </span>
                      {ev.note && <p className="body-sm" style={{ margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{ev.note}</p>}
                      {ev.documents.length > 0 && (
                        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                          {ev.documents.map((d) => (
                            <button
                              key={d.id}
                              type="button"
                              className="btn btn-ghost btn-sm"
                              disabled={d.inBin}
                              title={d.inBin ? 'This document is in the Bin' : `Open ${d.name}`}
                              onClick={() => {
                                closeDrawer();
                                setViewingDoc({ id: d.id, name: d.name, type: '', updated: '', case: current.case, kind: 'document', hasFile: d.hasFile });
                              }}
                            >
                              <Icon name="file" size={12} /> {d.name}{d.inBin ? ' (in the Bin)' : ''}
                            </button>
                          ))}
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
              )}
              <textarea
                className="input"
                rows={3}
                placeholder="Add a comment…"
                style={{ height: 'auto' }}
                maxLength={2000}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                aria-label="Add a comment"
              />
              <div>
                <button type="button" className="btn btn-sm" onClick={postComment} disabled={!comment.trim() || addComment.isPending}>
                  {addComment.isPending ? 'Adding…' : 'Add comment'}
                </button>
              </div>
            </div>
            {/* Destructive action - pushed below the workflow buttons and
                gated behind a two-step confirm so a misclick on the drawer
                doesn't drop a task. */}
            {mayApprove && <div className="ct-drawer-foot">
              {confirmingDelete ? (
                <div className="col" style={{ gap: 10 }}>
                  <p className="body-sm" style={{ fontWeight: 600, margin: 0 }}>
                    Delete this task? This cannot be undone.
                  </p>
                  <div className="row" style={{ gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-oxblood"
                      onClick={deleteOpenTask}
                      disabled={deleteTask.isPending}
                    >
                      {deleteTask.isPending ? 'Deleting…' : 'Yes, delete'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => setConfirmingDelete(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setConfirmingDelete(true)}
                >
                  <Icon name="trash" size={13} /> Delete task
                </button>
              )}
            </div>}
          </aside>
        </>
        );
      })()}
    </div>
  );
}

const PRIORITY_LEVEL: Record<TaskPriority, { n: number; label: string }> = {
  very_high: { n: 4, label: 'Very high' },
  high:      { n: 3, label: 'High' },
  medium:    { n: 2, label: 'Medium' },
  low:       { n: 1, label: 'Low' },
};

/** Priority as four bars filled to the level (monochrome). */
function PriorityMark({ priority, label }: { priority: TaskPriority; label?: boolean }) {
  const p = PRIORITY_LEVEL[priority] ?? PRIORITY_LEVEL.medium;
  return (
    <span className={`ct-prio${p.n === 4 ? ' is-top' : ''}`} title={`${p.label} priority`} aria-label={`${p.label} priority`}>
      <span className="ct-prio-bars" aria-hidden>
        {[1, 2, 3, 4].map((i) => <i key={i} className={i <= p.n ? 'on' : ''} />)}
      </span>
      {(label || p.n === 4) && <span>{p.label}{label ? ' priority' : ''}</span>}
    </span>
  );
}

const EVENT_LABEL: Record<TaskEvent['kind'], string> = {
  submitted: 'submitted it for review',
  approved: 'approved it',
  sent_back: 'sent it back',
  comment: 'commented',
};

function fmtWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

function fmtDue(iso: string): string {
  const d = new Date(iso + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}
