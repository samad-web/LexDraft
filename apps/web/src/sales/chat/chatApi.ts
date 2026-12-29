import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query';
import type { SalesChatMessage, SalesChatPage, SalesChatSendInput, SalesChatThread } from '@lexdraft/types';
import { api } from '@/lib/api';
import { salesTeamKeys } from '../api';

// Team chat (/api/sales/chat, Phase 2). Keys sit under ['sales-team', 'chat']
// so the stream's "refresh everything after a reconnect" covers them too.

const B = '/sales/chat';
export const CHAT_PAGE = 50;

export const chatApi = {
  threads: () => api.get<SalesChatThread[]>(`${B}/threads`),
  unread: () => api.get<{ total: number }>(`${B}/unread`),
  direct: (userId: string) => api.post<SalesChatThread>(`${B}/direct`, { userId }),
  messages: (threadId: string, before?: string | null) =>
    api.get<SalesChatPage>(`${B}/threads/${threadId}/messages`, before ? { before, limit: CHAT_PAGE } : { limit: CHAT_PAGE }),
  send: (threadId: string, body: SalesChatSendInput) => api.post<SalesChatMessage>(`${B}/threads/${threadId}/messages`, body),
  read: (threadId: string) => api.post<void>(`${B}/threads/${threadId}/read`),
};

const CHAT = [...salesTeamKeys.root, 'chat'] as const;
export const chatKeys = {
  all: CHAT,
  threads: [...CHAT, 'threads'] as const,
  unread: [...CHAT, 'unread'] as const,
  messages: (threadId: string) => [...CHAT, 'messages', threadId] as const,
};

export const useChatThreads = () => useQuery({ queryKey: chatKeys.threads, queryFn: chatApi.threads, refetchInterval: 120_000 });
/** The Chat tab's badge. The stream keeps it fresh; the poll is a backup. */
export const useChatUnread = (enabled = true) =>
  useQuery({ queryKey: chatKeys.unread, queryFn: chatApi.unread, enabled, refetchInterval: 60_000, staleTime: 15_000 });

/** Newest page first in `pages`; messagesOf() puts them in chat order. */
export const useChatMessages = (threadId: string | null) => useInfiniteQuery({
  queryKey: chatKeys.messages(threadId ?? 'none'),
  queryFn: ({ pageParam }) => chatApi.messages(threadId!, pageParam),
  initialPageParam: null as string | null,
  getNextPageParam: (last: SalesChatPage) => last.nextBefore ?? undefined,
  enabled: !!threadId,
});

/** All loaded pages as one list, oldest first, each message once. */
export function messagesOf(data: InfiniteData<SalesChatPage> | undefined): SalesChatMessage[] {
  if (!data) return [];
  const seen = new Set<string>();
  const out: SalesChatMessage[] = [];
  for (const page of [...data.pages].reverse()) {
    for (const m of page.messages) {
      if (seen.has(m.id)) continue;
      seen.add(m.id);
      out.push(m);
    }
  }
  return out.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

/** Put a message I just sent at the end of the newest page (the refetch confirms it). */
export function appendMessage(qc: QueryClient, m: SalesChatMessage): void {
  qc.setQueryData<InfiniteData<SalesChatPage>>(chatKeys.messages(m.threadId), (old) => {
    if (!old || !old.pages.length) return old;
    const [first, ...rest] = old.pages;
    if (first!.messages.some((x) => x.id === m.id)) return old;
    return { ...old, pages: [{ ...first!, messages: [...first!.messages, m] }, ...rest] };
  });
}

/** After a message or a read: the list, the badge and (when given) the thread. */
export function refreshChat(qc: QueryClient, threadId?: string | null): void {
  void qc.invalidateQueries({ queryKey: chatKeys.threads });
  void qc.invalidateQueries({ queryKey: chatKeys.unread });
  if (threadId) void qc.invalidateQueries({ queryKey: chatKeys.messages(threadId) });
}

export function useSendChat(threadId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: SalesChatSendInput) => chatApi.send(threadId, body),
    onSuccess: (m) => { appendMessage(qc, m); refreshChat(qc); },
  });
}

/** Mark a thread read; the list and the badge drop to zero at once. */
export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (threadId: string) => chatApi.read(threadId),
    onMutate: (threadId) => {
      const list = qc.getQueryData<SalesChatThread[]>(chatKeys.threads);
      const was = list?.find((t) => t.id === threadId)?.unread ?? 0;
      if (list && was) qc.setQueryData<SalesChatThread[]>(chatKeys.threads, list.map((t) => (t.id === threadId ? { ...t, unread: 0 } : t)));
      if (was) qc.setQueryData<{ total: number }>(chatKeys.unread, (u) => (u ? { total: Math.max(0, u.total - was) } : u));
    },
    onSettled: () => refreshChat(qc),
  });
}
