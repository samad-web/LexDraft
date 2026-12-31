import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SavedDraft, SaveDraftRequest } from '@lexdraft/types';
import { api } from '@/lib/api';
import { placeholderName } from '@/lib/doc-name';

const KEY = ['drafts'] as const;

export function useSavedDrafts() {
  return useQuery({
    queryKey: KEY,
    queryFn: () => api.get<{ items: SavedDraft[] }>('/drafts').then((r) => r.items),
    // Old drafts titled by a gap ("[advocate name to be provided]", walk 12).
    select: (items) => items.map((d) => {
      const title = placeholderName(d.title, d.docType, d.matter);
      return title === d.title ? d : { ...d, title };
    }),
  });
}

export function useSaveDraft() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string | null; body: SaveDraftRequest }) =>
      id
        ? api.put<SavedDraft>(`/drafts/${id}`, body)
        : api.post<SavedDraft>('/drafts', body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: KEY });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      void qc.invalidateQueries({ queryKey: ['documents'] });
      void qc.invalidateQueries({ queryKey: ['me', 'usage'] });
    },
  });
}

export function useDeleteDraft() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`/drafts/${id}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: KEY });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      void qc.invalidateQueries({ queryKey: ['documents'] });
      void qc.invalidateQueries({ queryKey: ['me', 'usage'] });
    },
  });
}

/** review item 11 "Make a copy": a teammate's draft (filed to a case the
 *  caller can see) copied into a draft of the caller's own, in the same case.
 *  No model call, so no AI credits. */
export function useMakeDraftCopy() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<SavedDraft>(`/drafts/${id}/copy`, {}),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: KEY });
      void qc.invalidateQueries({ queryKey: ['documents'] });
    },
  });
}

/** A teammate's draft is read-only to the caller ("Make a copy" to change it). */
export function isReadOnlyDraft(d: Pick<SavedDraft, 'canEdit'> | null | undefined): boolean {
  return d?.canEdit === false;
}

export function useDraft(id: string | null) {
  return useQuery({
    queryKey: ['draft', id],
    queryFn: () => api.get<SavedDraft>(`/drafts/${id}`),
    enabled: !!id,
  });
}
