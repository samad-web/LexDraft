import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { blogsApi as A, blogsKeys as K, errorStatus, loadGuideIndex, type InboxQuery, type InboxType } from './api';

// react-query hooks for /blogs. All keys live under ['difai-blogs', ...], apart from the DifAi app's own.

const retry = (count: number, e: unknown) => { const s = errorStatus(e); return count < 1 && (s === 0 || (s !== null && s >= 500)); };

/** Drops everything the last person saw. `ended`: the session stopped by itself, so say so at the login. */
export function forgetSession(qc: QueryClient, ended: boolean): void {
  qc.setQueryData(K.ended, ended);
  qc.setQueryData(K.me, null);
  qc.removeQueries({ predicate: (q) => q.queryKey[0] === K.root[0] && !['me', 'ended', 'index'].includes(String(q.queryKey[1])) });
}

/** Who is signed in to /blogs; data is null when nobody is. */
export function useBlogMe() {
  const qc = useQueryClient();
  return useQuery({
    queryKey: K.me,
    queryFn: async () => {
      const had = !!qc.getQueryData(K.me);
      const me = await A.me();
      if (!me && had) forgetSession(qc, true);
      return me;
    },
    staleTime: 5 * 60_000,
    retry,
  });
}

export const useOverview = (days: number) => useQuery({ queryKey: K.overview(days), queryFn: () => A.overview(days), refetchInterval: 120_000, retry });
export const useGuideIndex = () => useQuery({ queryKey: K.index, queryFn: loadGuideIndex, staleTime: 5 * 60_000, retry });
export const useGuideDetail = (slug: string, days: number) => useQuery({ queryKey: K.guide(slug, days), queryFn: () => A.guide(slug, days), retry });

export function useInbox(q: InboxQuery) {
  return useInfiniteQuery({
    queryKey: K.inbox(q),
    queryFn: ({ pageParam }) => A.inbox({ ...q, before: pageParam }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next,
    retry,
  });
}

export function refreshInbox(qc: QueryClient): void {
  void qc.invalidateQueries({ queryKey: K.inboxAll });
  void qc.invalidateQueries({ queryKey: K.overviewAll });
}

export type InboxAction =
  | { kind: 'approve' | 'reject'; id: string }
  | { kind: 'reply'; id: string; body: string; approveFirst: boolean }
  | { kind: 'done' | 'undone'; id: string }
  | { kind: 'delete'; id: string; type: InboxType }
  | { kind: 'deleteReply'; id: string; replyId: string };

/** Approved, but the reply did not go out: the person must know which half worked. */
export class ReplyNotSent extends Error {}

/** One button press in the inbox. Gives the sentence to show when it worked. */
export async function runInboxAction(a: InboxAction): Promise<string> {
  switch (a.kind) {
    case 'approve': await A.decide(a.id, 'approved'); return 'Approved. The comment now shows on the blog.';
    case 'reject': await A.decide(a.id, 'rejected'); return 'Rejected. The comment does not show on the blog.';
    case 'reply':
      if (a.approveFirst) await A.decide(a.id, 'approved');
      try {
        await A.reply(a.id, a.body.trim());
      } catch (e) {
        if (a.approveFirst && errorStatus(e) !== 401) throw new ReplyNotSent('The comment is approved, but your reply was not sent. Open Approved and send it again.');
        throw e;
      }
      return a.approveFirst ? 'Approved, and your reply shows on the blog as DifAi.' : 'Your reply shows on the blog as DifAi.';
    case 'delete': await A.remove(a.type, a.id); return a.type === 'comment' ? 'The comment is deleted.' : 'The note is deleted.';
    case 'deleteReply': await A.removeReply(a.replyId); return 'Your reply is deleted. The comment stays.';
    case 'done': await A.done(a.id, true); return 'Marked as done.';
    case 'undone': await A.done(a.id, false); return 'Moved back to Waiting.';
  }
}

export function useInboxAction() {
  const qc = useQueryClient();
  // Also after an error: somebody else may have answered it already.
  return useMutation({ mutationFn: runInboxAction, onSettled: () => refreshInbox(qc) });
}
