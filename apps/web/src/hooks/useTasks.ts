import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Task, TaskBoard, TaskColumn, TaskEvent } from '@lexdraft/types';
import { api } from '@/lib/api';

export function useTaskBoard() {
  return useQuery({
    queryKey: ['tasks'],
    queryFn: () => api.get<TaskBoard>('/tasks'),
  });
}

export function useMoveTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, to }: { id: string; to: TaskColumn }) =>
      api.post<TaskBoard>(`/tasks/${id}/move`, { to }),
    onMutate: async ({ id, to }) => {
      await qc.cancelQueries({ queryKey: ['tasks'] });
      const prev = qc.getQueryData<TaskBoard>(['tasks']);
      if (prev) {
        const next: TaskBoard = {
          pending: [...prev.pending],
          progress: [...prev.progress],
          review: [...prev.review],
          done: [...prev.done],
        };
        for (const k of Object.keys(next) as TaskColumn[]) {
          const i = next[k].findIndex((t) => t.id === id);
          if (i >= 0) {
            const [task] = next[k].splice(i, 1);
            if (task) {
              task.column = to;
              next[to].push(task);
            }
            break;
          }
        }
        qc.setQueryData(['tasks'], next);
      }
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(['tasks'], ctx.prev);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['tasks'] }),
  });
}

export function useCreateTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Omit<Task, 'id'>) => api.post<Task>('/tasks', input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['tasks'] });
      void qc.invalidateQueries({ queryKey: ['firm', 'team'] });
    },
  });
}

export function useDeleteTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`/tasks/${id}`),
    // Optimistic remove from whichever column the task currently lives in.
    // Mirrors the useMoveTask pattern so the drag-and-delete experience
    // feels equally snappy - the rollback path restores the snapshot if
    // the server rejects the delete.
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: ['tasks'] });
      const prev = qc.getQueryData<TaskBoard>(['tasks']);
      if (prev) {
        const next: TaskBoard = {
          pending: prev.pending.filter((t) => t.id !== id),
          progress: prev.progress.filter((t) => t.id !== id),
          review: prev.review.filter((t) => t.id !== id),
          done: prev.done.filter((t) => t.id !== id),
        };
        qc.setQueryData(['tasks'], next);
      }
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(['tasks'], ctx.prev);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['tasks'] }),
  });
}

// ---- task-review (migration 0143) ---------------------------------------------

/** One task with the signed-in user's review flags, and its history. */
export interface TaskDetail { task: Task; history: TaskEvent[] }

/** The server's own words for a refusal ("Only … can mark this task done"). */
export function taskErrorText(err: unknown, fallback: string): string {
  const e = err as { response?: { data?: { error?: string; code?: string } } };
  const data = e?.response?.data;
  if (data?.code === 'VALIDATION_ERROR') return fallback;
  return data?.error || fallback;
}

export function useTaskDetail(id: string | null) {
  return useQuery({
    enabled: !!id,
    queryKey: ['tasks', id, 'detail'],
    queryFn: () => api.get<TaskDetail>(`/tasks/${id}/history`),
  });
}

function useTaskAction<V extends { id: string }>(path: string, body: (v: V) => unknown) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: V) => api.post<TaskDetail>(`/tasks/${v.id}/${path}`, body(v)),
    onSuccess: (detail, v) => {
      qc.setQueryData(['tasks', v.id, 'detail'], detail);
      void qc.invalidateQueries({ queryKey: ['tasks'] });
      void qc.invalidateQueries({ queryKey: ['firm', 'team'] });
    },
  });
}

/** Hand the work in: note + documents already in Documents. */
export function useSubmitTask() {
  return useTaskAction<{ id: string; note: string; documentIds: string[] }>('submit', ({ note, documentIds }) => ({ note, documentIds }));
}

export function useApproveTask() {
  return useTaskAction<{ id: string; note?: string }>('approve', ({ note }) => ({ note: note ?? '' }));
}

export function useSendBackTask() {
  return useTaskAction<{ id: string; comment: string }>('send-back', ({ comment }) => ({ comment }));
}

export function useAddTaskComment() {
  return useTaskAction<{ id: string; note: string }>('comments', ({ note }) => ({ note }));
}
