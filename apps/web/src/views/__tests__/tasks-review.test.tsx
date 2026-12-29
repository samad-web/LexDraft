/**
 * task-review (migration 0143): the board shows "Waiting for your review" to
 * the people asked to review, marks those cards, and ?review=1 (where the
 * review bell links) shows only them. Refusals come back in the server's words.
 */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Task, TaskBoard } from '@lexdraft/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { taskErrorText } from '@/hooks/useTasks';
import { useAuthStore } from '@/store/auth';
import { TasksView } from '../TasksView';

const store = new Map<string, string>();
beforeEach(() => {
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});
afterEach(() => { store.clear(); vi.unstubAllGlobals(); });

const base: Omit<Task, 'id' | 'title' | 'column'> = {
  case: 'Rao v. Krishna Agencies', due: '2030-01-15', priority: 'high', assignee: 'AR', comments: 0,
  assigneeUserId: 'u-asha', assigneeName: 'Asha Rao', createdByUserId: 'u-head', createdByName: 'Anantha Krishnan',
  needsApproval: true,
};

function render(path: string, me: string, board: TaskBoard) {
  useAuthStore.setState({ user: { id: me } as never });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } });
  qc.setQueryData(['tasks'], board);
  qc.setQueryData(['firm', 'teammates'], { items: [{ id: 'u-head', name: 'Anantha Krishnan' }, { id: 'u-asha', name: 'Asha Rao' }] });
  const el: ReactNode = <QueryClientProvider client={qc}><MemoryRouter initialEntries={[path]}><TasksView /></MemoryRouter></QueryClientProvider>;
  return renderToStaticMarkup(el);
}

const forHead: TaskBoard = {
  pending: [],
  progress: [{ ...base, id: 't1', title: 'File the vakalat', column: 'progress', canApprove: true, awaitingMyReview: false }],
  review: [
    { ...base, id: 't2', title: 'Draft written statement', column: 'review', canApprove: true, awaitingMyReview: true },
    { ...base, id: 't3', title: 'Reply to notice', column: 'review', canApprove: true, awaitingMyReview: true },
  ],
  done: [],
};

describe('task review on the board', () => {
  it('the reviewer sees the count and their cards are marked', () => {
    const html = render('/app/tasks', 'u-head', forHead);
    expect(html).toContain('Waiting for your review (2)');
    expect(html.match(/>Your review</g)?.length).toBe(2); // the pill on each card waiting for me
    expect(html).toContain('File the vakalat');
  });

  it('?review=1 shows only the tasks waiting for me', () => {
    const html = render('/app/tasks?review=1', 'u-head', forHead);
    expect(html).toContain('Draft written statement');
    expect(html).toContain('Reply to notice');
    expect(html).not.toContain('File the vakalat');
  });

  it('the assignee sees no review count', () => {
    const mine: TaskBoard = {
      pending: [], progress: [], done: [],
      review: [{ ...base, id: 't2', title: 'Draft written statement', column: 'review', canApprove: false, awaitingMyReview: false }],
    };
    const html = render('/app/tasks', 'u-asha', mine);
    expect(html).not.toContain('Waiting for your review');
    expect(html).not.toContain('Your review');
  });

  it('a refusal is shown in the server\'s words, with a fallback', () => {
    const refused = { response: { status: 403, data: { error: 'Only Anantha Krishnan (who assigned it) or a firm admin can mark this task done. Submit it for review instead.', code: 'review_required' } } };
    expect(taskErrorText(refused, 'Couldn’t move task')).toContain('Submit it for review instead');
    expect(taskErrorText(new Error('Network Error'), 'Couldn’t move task')).toBe('Couldn’t move task');
    expect(taskErrorText({ response: { data: { error: 'Validation failed', code: 'VALIDATION_ERROR' } } }, 'Add a comment')).toBe('Add a comment');
  });
});
