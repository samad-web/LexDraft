import { useRef } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import type { ResearchAnswer } from '@lexdraft/types';
import { api, apiClient } from '@/lib/api';
import { newRunId } from '@/hooks/useDrafting';

/** How long a question that got no answer keeps its key (asking it again
 *  within this is a retry, charged once). */
export const RESEARCH_RETRY_WINDOW_MS = 10 * 60_000;

export interface AskKey { q: string; key: string; at: number; answered: boolean }

/**
 * The Idempotency-Key for asking `q` now. The same question asked again
 * before it got an answer (the signal dropped, an error) reuses the key, so
 * the server answers and charges it once. An answered question, another
 * question, or an old one gets a new key (a new, charged answer).
 */
export function researchKey(last: AskKey | null, q: string, now = Date.now()): AskKey {
  if (last && last.q === q && !last.answered && now - last.at < RESEARCH_RETRY_WINDOW_MS) return last;
  return { q, key: `research-${newRunId()}`, at: now, answered: false };
}

const IN_PROGRESS_WAIT_MS = 3000;
const IN_PROGRESS_TRIES = 15;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function isInProgress(err: unknown): boolean {
  const r = (err as { response?: { status?: number; data?: { error?: string } } } | null)?.response;
  return r?.status === 409 && r.data?.error === 'request_in_progress';
}

const getAnswer = (q: string, key: string) =>
  apiClient.get<ResearchAnswer>('/api/research', { params: { q }, headers: { 'Idempotency-Key': key } }).then((r) => r.data);

/** Asks once. A 409 request_in_progress (an earlier try of this question is
 *  still being answered) waits and asks again with the same key, which then
 *  gets that answer back. */
export async function askWithKey(
  q: string, key: string, get: (q: string, key: string) => Promise<ResearchAnswer> = getAnswer,
  waitMs = IN_PROGRESS_WAIT_MS,
): Promise<ResearchAnswer> {
  for (let i = 0; ; i++) {
    try {
      return await get(q, key);
    } catch (err) {
      if (!isInProgress(err) || i >= IN_PROGRESS_TRIES - 1) throw err;
      await sleep(waitMs);
    }
  }
}

export function useAskResearch() {
  const last = useRef<AskKey | null>(null);
  return useMutation({
    mutationFn: async (q: string) => {
      const k = researchKey(last.current, q);
      last.current = k;
      try {
        const answer = await askWithKey(q, k.key);
        k.answered = true;
        return answer;
      } catch (err) {
        // Still "in progress" after waiting (a first try the server lost in
        // a restart): the next ask starts afresh rather than wait again.
        if (isInProgress(err) && last.current === k) last.current = null;
        throw err;
      }
    },
  });
}

/** Whether Ask Lex.AI can answer on this deployment. Unknown (older API, error)
 *  reads as yes, so the screen behaves as it always did. */
export function useResearchStatus() {
  return useQuery({
    queryKey: ['research-status'],
    queryFn: () => api.get<{ ask: boolean }>('/research/status'),
    retry: false,
    staleTime: 10 * 60_000,
  });
}
