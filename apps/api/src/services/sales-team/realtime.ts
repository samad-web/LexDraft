/**
 * Live events for the sales dashboard (build-docs/features/sales-team.md):
 * Server-Sent Events on GET /api/sales/stream, fanned out across replicas with
 * Postgres LISTEN/NOTIFY. Same pattern as team-chat-realtime.ts:
 *
 *   1. Work commits, then publishSales(userIds, event) NOTIFYs 'sales_events'
 *      with recipient ids and a small reference event (an alert travels as its
 *      id only, never its text; NOTIFY payloads are capped at 8000 bytes).
 *   2. Every replica hears it; one with no open stream for a recipient drops
 *      it; otherwise it loads the alert (only that user's own row) and writes
 *      the frame to that user's streams.
 *
 * postgres.js multiplexes every sql.listen() channel on the one LISTEN
 * connection the cache broadcaster opened: no extra pool slot. Without
 * DATABASE_URL, delivery is in-process.
 *
 * Frames: `event: <type>\ndata: <SalesStreamEvent JSON>\n\n`; ': ping' comment
 * every 25 s (keeps Caddy from idling the stream out); ': ready' on connect.
 */
import type { Response } from 'express';
import type { SalesAlert, SalesStreamEvent } from '@lexdraft/types';
import { db } from '../../db/client';
import { logger } from '../../logger';

const CHANNEL = 'sales_events';
const HEARTBEAT_MS = 25_000;
// 150 uuids * ~39 bytes stays well inside the 8000-byte NOTIFY cap.
const RECIPIENTS_PER_NOTIFY = 150;
/** At most this many open streams per person (tabs, phone, laptop). */
const MAX_STREAMS_PER_USER = 6;

/** An event as it travels over NOTIFY: an alert is only its id. */
export type SalesRefEvent =
  | { type: 'alert'; alertId: string }
  | Exclude<SalesStreamEvent, { type: 'alert' }>;

interface Envelope {
  to: string[];
  event: SalesRefEvent;
}

type AlertLoader = (userId: string, alertId: string) => Promise<SalesAlert | null>;

const clients = new Map<string, Set<Response>>();
let loadAlert: AlertLoader | null = null;
let listener: { unlisten?: () => Promise<void> } | null = null;
let starting: Promise<void> | null = null;

function write(res: Response, chunk: string): void {
  res.write(chunk);
  // compression() buffers responses; flush so frames leave at once.
  (res as Response & { flush?: () => void }).flush?.();
}

const frame = (event: SalesStreamEvent): string => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;

async function deliverLocal(envelope: Envelope): Promise<void> {
  const targets = envelope.to.filter((id) => clients.has(id));
  if (!targets.length) return;
  const ref = envelope.event;
  for (const userId of targets) {
    let event: SalesStreamEvent;
    if (ref.type === 'alert') {
      // The row is loaded for this user only: an alert id never shows someone else's alert.
      const alert = loadAlert ? await loadAlert(userId, ref.alertId) : null;
      if (!alert) continue;
      event = { type: 'alert', alert };
    } else {
      event = ref;
    }
    const chunk = frame(event);
    for (const res of clients.get(userId) ?? []) {
      try { write(res, chunk); } catch (err) { logger.warn({ err, userId }, 'sales stream: write failed'); }
    }
  }
}

function toRef(event: SalesStreamEvent): SalesRefEvent {
  return event.type === 'alert' ? { type: 'alert', alertId: event.alert.id } : event;
}

export const salesRealtime = {
  /** alerts.ts registers how to load one user's alert by id. */
  setAlertLoader(fn: AlertLoader): void {
    loadAlert = fn;
  },

  /** Attach an SSE response for a user. Returns the detach function. */
  attach(userId: string, res: Response): () => void {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let set = clients.get(userId);
    if (!set) { set = new Set(); clients.set(userId, set); }
    // Too many streams for one person: close the oldest.
    if (set.size >= MAX_STREAMS_PER_USER) {
      const oldest = set.values().next().value as Response | undefined;
      if (oldest) { set.delete(oldest); try { oldest.end(); } catch { /* closed */ } }
    }
    set.add(res);
    // The first stream on this replica opens the LISTEN (idempotent); ': ready'
    // once events can arrive.
    let open = true;
    void salesRealtime.start()
      .catch((err) => logger.warn({ err }, 'sales_events LISTEN failed'))
      .finally(() => { if (open) { try { write(res, ': ready\n\n'); } catch { /* closed */ } } });

    const heartbeat = setInterval(() => {
      try { write(res, ': ping\n\n'); } catch { /* closed; detach handles it */ }
    }, HEARTBEAT_MS);

    return () => {
      open = false;
      clearInterval(heartbeat);
      const s = clients.get(userId);
      if (!s) return;
      s.delete(res);
      if (s.size === 0) clients.delete(userId);
    };
  },

  /** Open streams for this user on this replica (tests, health). */
  streamsFor(userId: string): number {
    return clients.get(userId)?.size ?? 0;
  },

  /** Fan an event out on every replica. Never throws: the dashboards refetch on reconnect. */
  async publish(to: string[], event: SalesStreamEvent): Promise<void> {
    const recipients = [...new Set(to.filter(Boolean))];
    if (!recipients.length) return;
    const ref = toRef(event);
    const sql = db();
    if (!sql) {
      await deliverLocal({ to: recipients, event: ref }).catch((err) => logger.warn({ err }, 'sales stream: delivery failed'));
      return;
    }
    for (let i = 0; i < recipients.length; i += RECIPIENTS_PER_NOTIFY) {
      const envelope: Envelope = { to: recipients.slice(i, i + RECIPIENTS_PER_NOTIFY), event: ref };
      try {
        await sql.notify(CHANNEL, JSON.stringify(envelope));
      } catch (err) {
        logger.warn({ err, type: event.type }, 'sales_events NOTIFY failed');
      }
    }
  },

  /** LISTEN on 'sales_events'. Called at boot (index.ts) and by the first attach. */
  async start(): Promise<void> {
    if (starting) return starting;
    const sql = db();
    if (!sql) { starting = Promise.resolve(); return starting; }
    starting = (async () => {
      listener = await sql.listen(CHANNEL, (raw: string) => {
        let envelope: Envelope;
        try {
          envelope = JSON.parse(raw) as Envelope;
        } catch {
          logger.warn('sales_events: dropped a non-JSON payload');
          return;
        }
        if (!Array.isArray(envelope?.to) || !envelope.event) return;
        void deliverLocal(envelope).catch((err) => logger.warn({ err }, 'sales_events: delivery failed'));
      });
      logger.info({ channel: CHANNEL }, 'sales_events LISTEN started');
    })().catch((err) => {
      starting = null;
      throw err;
    });
    return starting;
  },

  /** Ends every open stream (so server.close() does not wait on them) and stops listening. */
  async stop(): Promise<void> {
    for (const set of clients.values()) {
      for (const res of set) {
        try { res.end(); } catch { /* already closed */ }
      }
    }
    clients.clear();
    const l = listener;
    listener = null;
    starting = null;
    if (!l) return;
    try { await l.unlisten?.(); } catch (err) { logger.warn({ err }, 'sales_events: unlisten failed'); }
  },
};
