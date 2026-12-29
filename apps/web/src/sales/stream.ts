import { useEffect } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { SalesAlert, SalesStreamEvent } from '@lexdraft/types';
import { apiClient } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { salesTeamKeys as K } from './api';
import { refreshChat } from './chat/chatApi';
import { refreshLead, refreshMeetings } from './queries';

// Live pop-ups for /sales: one SSE connection (GET /api/sales/stream) per tab,
// opened with fetch so the bearer header goes with it (as team chat does).

const RECONNECT_DELAYS_MS = [1_000, 2_000, 5_000, 10_000, 30_000];

/** Splits an SSE buffer into complete events. Returns the events and what is left over. */
export function parseSse(buffer: string): { events: unknown[]; rest: string } {
  const events: unknown[] = [];
  let rest = buffer.replace(/\r\n/g, '\n');
  let sep = rest.indexOf('\n\n');
  while (sep !== -1) {
    const chunk = rest.slice(0, sep);
    rest = rest.slice(sep + 2);
    sep = rest.indexOf('\n\n');
    let data = '';
    for (const line of chunk.split('\n')) if (line.startsWith('data:')) data += line.slice(5).trim();
    if (!data) continue; // heartbeat comment
    try { events.push(JSON.parse(data)); } catch { /* not JSON: skip */ }
  }
  return { events, rest };
}

/** An assignment that waits for Accept / Return. */
export const needsAck = (a: SalesAlert) => a.ackRequired && !a.ackedAt && a.kind === 'assigned' && !!a.leadId;

export interface StreamHandlers {
  /** A pop-up alert for this person. */
  onAlert: (alert: SalesAlert) => void;
  /** A new team chat message (for the toast while you are elsewhere). */
  onChat?: (e: { threadId: string; messageId: string }) => void;
}

/** Applies one live event: refresh what it touches, and hand alerts on. */
export function handleSalesEvent(qc: QueryClient, e: SalesStreamEvent, h: StreamHandlers): void {
  switch (e.type) {
    case 'alert':
      // Put it in the bell list at once; the refetch confirms it.
      qc.setQueryData<SalesAlert[]>(K.notifications, (old) => (old ? [e.alert, ...old.filter((a) => a.id !== e.alert.id)] : [e.alert]));
      void qc.invalidateQueries({ queryKey: K.notifications });
      refreshLead(qc, e.alert.leadId);
      h.onAlert(e.alert);
      break;
    case 'lead.updated':
      refreshLead(qc, e.leadId);
      // The deal may have moved away from this person: an open Accept pop-up for it closes.
      void qc.invalidateQueries({ queryKey: K.notifications });
      break;
    case 'meeting.updated':
      refreshMeetings(qc, e.leadId);
      break;
    case 'availability.updated':
      // Working hours or time off changed (Phase 2): the calendar and the person pages.
      void qc.invalidateQueries({ queryKey: [...K.root, 'availability'] });
      void qc.invalidateQueries({ queryKey: [...K.meetingsAll, 'calendar'] });
      break;
    case 'message.created':
      void qc.invalidateQueries({ queryKey: K.thread(e.leadId) });
      void qc.invalidateQueries({ queryKey: K.lead(e.leadId) });
      void qc.invalidateQueries({ queryKey: K.today });
      break;
    case 'chat.message':
      // The list, the Chat badge and the open conversation (if it is this one).
      refreshChat(qc, e.threadId);
      h.onChat?.({ threadId: e.threadId, messageId: e.messageId });
      break;
    case 'chat.read':
      // Read on another device: the badge drops here too.
      refreshChat(qc);
      break;
    default:
      break;
  }
}

const isStreamEvent = (v: unknown): v is SalesStreamEvent =>
  !!v && typeof v === 'object' && typeof (v as { type?: unknown }).type === 'string';

/** Mount once in the sales shell. */
export function useSalesStream(enabled: boolean, h: StreamHandlers): void {
  const qc = useQueryClient();
  const token = useAuthStore((s) => s.token);
  const onAlert = h.onAlert;
  const onChat = h.onChat;

  useEffect(() => {
    if (!token || !enabled) return;
    const controller = new AbortController();
    const base = (apiClient.defaults.baseURL ?? '').replace(/\/+$/, '');
    let attempt = 0;
    let connectedBefore = false;

    const run = async (): Promise<void> => {
      while (!controller.signal.aborted) {
        try {
          const res = await fetch(`${base}/api/sales/stream`, {
            headers: { accept: 'text/event-stream', authorization: `Bearer ${token}` },
            signal: controller.signal,
          });
          // Signed out, no access or two-step login needed: retrying won't help.
          if (res.status === 401 || res.status === 403) return;
          if (!res.ok || !res.body) throw new Error(`stream ${res.status}`);
          // Anything sent while we were away: refresh once.
          if (connectedBefore) void qc.invalidateQueries({ queryKey: K.root });
          connectedBefore = true;
          attempt = 0;
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const { events, rest } = parseSse(buffer);
            buffer = rest;
            for (const ev of events) if (isStreamEvent(ev)) handleSalesEvent(qc, ev, onChat ? { onAlert, onChat } : { onAlert });
          }
        } catch {
          if (controller.signal.aborted) return;
        }
        const delay = RECONNECT_DELAYS_MS[Math.min(attempt, RECONNECT_DELAYS_MS.length - 1)]!;
        attempt += 1;
        await new Promise((r) => setTimeout(r, delay));
      }
    };
    void run();
    return () => controller.abort();
  }, [qc, token, enabled, onAlert, onChat]);
}
