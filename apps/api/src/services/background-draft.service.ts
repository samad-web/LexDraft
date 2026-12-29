import crypto from 'node:crypto';
import type { SaveDraftRequest, SavedDraft } from '@lexdraft/types';
import { db } from '../db/client';
import { countWords } from '../lib/credit-costs';
import type { ClientWatch } from '../lib/client-watch';
import { HttpError } from '../lib/errors';
import { logger } from '../logger';
import { creditService, type CreditCtx } from './credit.service';
import { draftsService } from './drafts.service';
import { notificationsStore } from './notifications.service';

// =============================================================================
// Background drafts: a full draft keeps generating after the advocate's tab
// closes or their signal drops, and is saved to My drafts when it finishes.
//
// No job queue: the work stays in the API process, as the request handler's
// own promise running on after the connection closed. On SIGTERM (a deploy)
// the API stops taking new drafts and gives the running ones up to a minute
// to finish (drain); one still running then is lost, logged, and never
// charged (the charge is taken only once the draft is saved).
//
// Rules (owner-approved, 2026-12-29):
// - The client leaving mid-draft moves the run to the background, if the user
//   has a free slot (at most `perUser` at once). Otherwise it is dropped as
//   before.
// - A background draft that finishes is saved as one of the advocate's drafts,
//   then charged as delivered (same word price). Saving fails -> no charge.
//   Charging fails -> the saved copy is removed, so nothing is given free.
// - The AI failing, an empty result, or the time limit -> nothing saved,
//   nothing charged.
// - An explicit Stop (POST /drafting/cancel with the run id) is never
//   continued: the route keeps today's rule (a stream pays for the words
//   already sent).
// - A background draft that ends without being saved (dropped, or lost with
//   its process: a crash, or a deploy's drain running out) is never silent:
//   the advocate gets a notice that nothing was charged and to draft it
//   again. Each background run has a row in background_draft_runs (migration
//   0154) with a heartbeat, so another API process can tell a lost one.
// =============================================================================

export const backgroundDraftLimits = {
  /** Background drafts one user may have running at once. */
  perUser: 2,
  /** Hard limit on a draft's run (counted from the request), after which a
   *  background draft is dropped and not charged. */
  timeLimitMs: 10 * 60_000,
};

export interface DraftRun {
  /** The client's run id (for an explicit cancel), or null. */
  readonly id: string | null;
  /** True once the client left and the run took a background slot. */
  readonly background: boolean;
  /** The advocate pressed Stop. */
  readonly cancelled: boolean;
  /** A background run went past the time limit. */
  readonly timedOut: boolean;
  /** cancelled || timedOut: the route must stop and not save. */
  stopped(): boolean;
  /** Resolves once the run is stopped (a cancel, or the time limit). */
  readonly whenStopped: Promise<void>;
  /** Frees the run (and its background slot). Call once the handler is done. */
  end(): void;
}

interface RunState {
  run: DraftRun;
  cancel(): boolean;
}

const runs = new Map<string, RunState>();
const backgroundCount = new Map<string, number>();

/** Every draft run not ended yet (with or without a run id), for the drain. */
interface LiveRun {
  userId: string; runId: string | null; startedAt: number; run: DraftRun;
  /** Its background_draft_runs row, once it moved to the background. */
  row: Promise<string | null> | null;
}
const live = new Set<LiveRun>();
/** Called whenever a run ends (wakes a waiting drain). */
const onRunEnded = new Set<() => void>();
/** Set by drain(): the API is shutting down and takes no new drafts. */
let closing = false;

/** A draft asked for while the API is shutting down (a deploy). */
export class ServerRestartingError extends HttpError {
  constructor() {
    super(503, 'DifAi is restarting for an update. Please try again in a minute.', { code: 'server_restarting', expose: true });
  }
}
/**
 * Stops that arrived before their draft request did (Stop pressed at once:
 * the cancel and the draft travel on different connections, so either can
 * reach us first). Kept briefly; the draft request then starts cancelled.
 */
const earlyCancels = new Map<string, number>();
const EARLY_CANCEL_MS = 60_000;
const EARLY_CANCEL_MAX = 5_000;

function rememberEarlyCancel(key: string): void {
  const now = Date.now();
  for (const [k, at] of earlyCancels) {
    if (now - at <= EARLY_CANCEL_MS && earlyCancels.size < EARLY_CANCEL_MAX) break;
    earlyCancels.delete(k); // oldest first (Map keeps insertion order)
  }
  earlyCancels.set(key, now);
}

/** True (once) when a Stop for this run came in before the run started. */
function takeEarlyCancel(key: string): boolean {
  const at = earlyCancels.get(key);
  if (at === undefined) return false;
  earlyCancels.delete(key);
  return Date.now() - at <= EARLY_CANCEL_MS;
}

const runKey = (userId: string, runId: string) => `${userId}:${runId}`;
/** Notification dedupe key prefix of a finished background draft. */
const AWAY_PREFIX = 'bgdraft:';
/** ...and of one that could not finish (must not start with AWAY_PREFIX). */
const UNFINISHED_PREFIX = 'bgdraft-unfinished:';

// ---- background_draft_runs (migration 0154) ---------------------------------
// Best effort throughout: a failed write is logged and never reaches the draft.

/** This API process (a deploy briefly runs two side by side). */
const INSTANCE_ID = crypto.randomUUID();
export const backgroundDraftLedger = {
  heartbeatMs: 30_000,
  /** No heartbeat for this long: the process running it is gone. */
  staleMs: 3 * 60_000,
  sweepMs: 60_000,
};
/** Rows this process has open (heartbeat targets). */
const openRows = new Set<string>();
/** Runs saveFinished saved (their row ends 'saved'). */
const savedRuns = new WeakSet<DraftRun>();
let heartbeat: NodeJS.Timeout | null = null;

type Outcome = 'saved' | 'dropped' | 'cancelled' | 'lost';

async function openRow(userId: string): Promise<string | null> {
  const sql = db();
  if (!sql) return null;
  try {
    const [row] = await sql<Array<{ id: string }>>`
      insert into background_draft_runs (user_id, firm_id, instance_id)
      select u.id, u.firm_id, ${INSTANCE_ID} from users u where u.id = ${userId}::uuid
      returning id`;
    if (!row) return null;
    openRows.add(row.id);
    if (!heartbeat) {
      heartbeat = setInterval(() => void beat(), backgroundDraftLedger.heartbeatMs);
      heartbeat.unref?.();
    }
    return row.id;
  } catch (err) {
    logger.warn({ err, userId }, 'background draft: could not record the run');
    return null;
  }
}

async function beat(): Promise<void> {
  if (openRows.size === 0) {
    if (heartbeat) clearInterval(heartbeat);
    heartbeat = null;
    return;
  }
  const sql = db();
  if (!sql) return;
  try {
    await sql`
      update background_draft_runs set heartbeat_at = now()
      where id = any(${[...openRows]}::uuid[]) and ended_at is null`;
  } catch (err) {
    logger.warn({ err }, 'background draft: heartbeat failed');
  }
}

/** Ends a row (once) and tells the advocate when it ended unsaved. */
async function closeRow(id: string | null, outcome: Outcome): Promise<void> {
  if (!id) return;
  openRows.delete(id);
  const sql = db();
  if (!sql) return;
  try {
    const rows = await sql<Array<{ id: string; user_id: string; firm_id: string | null }>>`
      update background_draft_runs set ended_at = now(), outcome = ${outcome}
      where id = ${id}::uuid and ended_at is null
      returning id, user_id, firm_id`;
    if (outcome === 'dropped' || outcome === 'lost') await notifyUnfinished(rows, outcome);
  } catch (err) {
    logger.warn({ err, id, outcome }, 'background draft: could not record how the run ended');
  }
}

async function notifyUnfinished(
  rows: Array<{ id: string; user_id: string; firm_id: string | null }>,
  outcome: 'dropped' | 'lost',
): Promise<void> {
  for (const r of rows) {
    if (!r.firm_id) continue;
    await notificationsStore.create({
      firmId: r.firm_id,
      userId: r.user_id,
      tone: 'amber',
      icon: 'draft',
      title: 'Your draft could not finish',
      body: outcome === 'lost'
        ? 'A draft you left running stopped when DifAi restarted. Nothing was charged. Please draft it again.'
        : 'A draft you left running could not be finished. Nothing was charged. Please draft it again.',
      view: 'draft',
      dedupeKey: `${UNFINISHED_PREFIX}${r.id}`,
      repeat: 'never',
    }).catch((err) => logger.warn({ err, userId: r.user_id }, 'background draft: the unfinished notice failed'));
  }
}

let sweeper: NodeJS.Timeout | null = null;

/** What `race` returns when the run was stopped before the work finished. */
export const STOPPED = Symbol('draft run stopped');

export interface FinishedDraft {
  ctx: CreditCtx & { userId: string };
  run: DraftRun;
  route: string;
  docType: string;
  text: string;
  language?: SaveDraftRequest['language'];
  tone?: SaveDraftRequest['tone'];
  fields?: Record<string, string>;
  draftDate?: string;
  /** Case title to file the draft under ('' = none). */
  matter?: string;
  /** The case the request named (and the advocate can see): files the draft
   *  by id, so two cases with the same title can't be mixed up (0152). */
  caseId?: string;
  /** The same `delivered` flag the route's own charge uses (streams: true). */
  delivered: boolean;
  /** Words to charge when they differ from `text` (a pipeline's blocks, as
   *  its foreground charge counts them, without the added headings). */
  words?: number;
}

export const backgroundDrafts = {
  /**
   * Starts tracking one draft request. Create it as soon as the user is known;
   * `end()` it in a finally. When the client goes, the run moves to the
   * background if a slot is free.
   */
  begin(userId: string, runId: string | null | undefined, client: ClientWatch): DraftRun {
    if (closing) throw new ServerRestartingError();
    const startedAt = Date.now();
    let background = false;
    let cancelled = false;
    let timedOut = false;
    let ended = false;
    let timer: NodeJS.Timeout | null = null;
    let resolveStopped!: () => void;
    const whenStopped = new Promise<void>((r) => { resolveStopped = r; });
    const key = runId ? runKey(userId, runId) : null;

    const run: DraftRun = {
      id: runId ?? null,
      get background() { return background; },
      get cancelled() { return cancelled; },
      get timedOut() { return timedOut; },
      stopped: () => cancelled || timedOut,
      whenStopped,
      end() {
        if (ended) return;
        ended = true;
        if (timer) clearTimeout(timer);
        if (background) {
          const n = (backgroundCount.get(userId) ?? 1) - 1;
          if (n > 0) backgroundCount.set(userId, n); else backgroundCount.delete(userId);
          const outcome: Outcome = savedRuns.has(run) ? 'saved' : cancelled ? 'cancelled' : 'dropped';
          if (outcome === 'dropped') logger.info({ userId, timedOut }, 'background draft ended unsaved: the advocate is told');
          void entry.row?.then((id) => closeRow(id, outcome));
        }
        if (key && runs.get(key)?.run === run) runs.delete(key);
        live.delete(entry);
        for (const fn of onRunEnded) fn();
      },
    };
    const entry: LiveRun = { userId, runId: runId ?? null, startedAt, run, row: null };
    live.add(entry);
    const state: RunState = {
      run,
      cancel() {
        if (ended || cancelled) return false;
        cancelled = true;
        resolveStopped();
        return true;
      },
    };
    if (key) {
      runs.set(key, state);
      if (takeEarlyCancel(key)) state.cancel();
    }

    client.onGone(() => {
      if (ended || cancelled || background) return;
      const n = backgroundCount.get(userId) ?? 0;
      if (n >= backgroundDraftLimits.perUser) {
        logger.info({ userId, running: n }, 'background drafts: no free slot, the draft is dropped as before');
        return;
      }
      backgroundCount.set(userId, n + 1);
      background = true;
      entry.row = openRow(userId);
      const left = Math.max(0, startedAt + backgroundDraftLimits.timeLimitMs - Date.now());
      timer = setTimeout(() => {
        if (ended) return;
        timedOut = true;
        logger.warn({ userId, limitMs: backgroundDraftLimits.timeLimitMs }, 'background draft hit the time limit: dropped, not charged');
        resolveStopped();
      }, left);
      timer.unref?.();
      logger.info({ userId }, 'client left mid-draft: the draft continues in the background');
    });
    return run;
  },

  /** The advocate pressed Stop. True when a running draft was found. A Stop
   *  for a run not seen yet is remembered for a minute, in case it overtook
   *  its draft request. */
  cancel(userId: string, runId: string): boolean {
    const key = runKey(userId, runId);
    const state = runs.get(key);
    if (!state) { rememberEarlyCancel(key); return false; }
    return state.cancel();
  },

  /** Waits for `work`, or for the run to be stopped (whichever comes first). */
  race<T>(run: DraftRun, work: Promise<T>): Promise<Awaited<T> | typeof STOPPED> {
    return Promise.race([work, run.whenStopped.then((): typeof STOPPED => STOPPED)]);
  },

  /**
   * Shutdown (SIGTERM): take no new drafts, and wait up to `ms` for the ones
   * running (in the background, or still streaming to a connected advocate)
   * to finish. Resolves with the runs still going at the deadline; they are
   * logged here and lost with the process (never charged).
   */
  async drain(ms: number): Promise<Array<{ userId: string; runId: string | null; background: boolean; runningMs: number }>> {
    closing = true;
    if (live.size > 0) {
      logger.info({ running: live.size, waitMs: ms }, 'shutdown: waiting for running drafts to finish');
      await new Promise<void>((resolve) => {
        const done = () => { clearTimeout(timer); onRunEnded.delete(check); resolve(); };
        const check = () => { if (live.size === 0) done(); };
        const timer = setTimeout(done, ms);
        onRunEnded.add(check);
      });
    }
    const now = Date.now();
    const still = [...live];
    const dropped = still.map((l) => ({ userId: l.userId, runId: l.runId, background: l.run.background, runningMs: now - l.startedAt }));
    for (const d of dropped) logger.warn(d, 'shutdown: a draft was still running and is lost (not saved, not charged)');
    if (!dropped.length) logger.info('shutdown: no draft running');
    // Tell the advocates now (bounded); any row left open is swept as lost by
    // the next API process once its heartbeat is stale.
    const told = Promise.all(still.filter((l) => l.row).map((l) => l.row!.then((id) => closeRow(id, 'lost'))));
    await Promise.race([told, new Promise((r) => setTimeout(r, 3_000).unref?.())]);
    if (heartbeat) clearInterval(heartbeat);
    heartbeat = null;
    return dropped;
  },

  /**
   * Background runs whose process went away (no heartbeat for staleMs): marked
   * lost, the advocate told. Also forgets rows older than 30 days. Safe to run
   * in two processes at once (each row is claimed once). Returns how many
   * were marked lost.
   */
  async sweep(staleMs = backgroundDraftLedger.staleMs): Promise<number> {
    const sql = db();
    if (!sql) return 0;
    try {
      const rows = await sql<Array<{ id: string; user_id: string; firm_id: string | null }>>`
        update background_draft_runs set ended_at = now(), outcome = 'lost'
        where ended_at is null
          and heartbeat_at < now() - make_interval(secs => ${staleMs / 1000})
          and not (id = any(${[...openRows]}::uuid[]))
        returning id, user_id, firm_id`;
      if (rows.length) {
        logger.warn({ lost: rows.length }, 'background drafts lost with an API process: the advocates are told');
        await notifyUnfinished(rows, 'lost');
      }
      await sql`delete from background_draft_runs where started_at < now() - interval '30 days'`;
      return rows.length;
    } catch (err) {
      logger.warn({ err }, 'background draft sweep failed');
      return 0;
    }
  },

  /** Starts the sweep (every sweepMs, first run at once). Called by the API's
   *  entry point, not on import, so tests run it by hand. */
  startSweeper(): void {
    if (sweeper) return;
    void this.sweep();
    sweeper = setInterval(() => void this.sweep(), backgroundDraftLedger.sweepMs);
    sweeper.unref?.();
  },

  /** Drafts running now, in the background or not (for tests and logs). */
  live(): number {
    return live.size;
  },

  /** Background drafts one user has running now (for tests and logs). */
  running(userId: string): number {
    return backgroundCount.get(userId) ?? 0;
  },

  /**
   * A background draft finished: save it, charge it as delivered, tell the
   * advocate. Returns the saved draft, or null when it was dropped (never
   * charged then). Never throws.
   */
  async saveFinished(d: FinishedDraft): Promise<SavedDraft | null> {
    const { ctx, run, route } = d;
    const log = { route, userId: ctx.userId };
    if (!run.background || run.stopped()) {
      logger.info(log, 'draft finished after the client left, not in the background: not charged');
      return null;
    }
    const words = d.words ?? countWords(d.text);
    if (words === 0 || !d.text.trim() || !ctx.firmId) {
      logger.info(log, 'background draft came back empty: nothing saved, not charged');
      return null;
    }
    let saved: SavedDraft;
    try {
      saved = await draftsService.create({
        title: `${d.docType}, finished while you were away`,
        docType: d.docType,
        language: d.language ?? 'EN',
        tone: d.tone ?? 'Professional',
        fields: d.fields ?? {},
        editedHtml: '',
        bodyText: d.text,
        ...(d.draftDate ? { draftDate: d.draftDate } : {}),
        ...(d.matter ? { matter: d.matter } : {}),
        ...(d.caseId ? { caseId: d.caseId } : {}),
      }, { userId: ctx.userId });
    } catch (err) {
      logger.error({ ...log, err }, 'background draft: saving failed, not charged');
      return null;
    }
    try {
      await creditService.meterDraft(ctx, `text:${crypto.randomUUID()}`, words, null, { delivered: d.delivered });
      savedRuns.add(run);
    } catch (err) {
      // meterDraft is one transaction: a throw took nothing. Don't keep a free copy.
      logger.warn({ ...log, err, draftId: saved.id }, 'background draft: charging failed, the saved copy is removed');
      await draftsService.remove(saved.id, { userId: ctx.userId })
        .catch((e) => logger.error({ ...log, err: e, draftId: saved.id }, 'background draft: removing the uncharged copy failed'));
      return null;
    }
    await notificationsStore.create({
      firmId: ctx.firmId,
      userId: ctx.userId,
      tone: 'sage',
      icon: 'draft',
      title: 'Your draft is ready',
      body: `Your ${d.docType} draft finished while you were away. Open it.`,
      view: `draft?draft=${encodeURIComponent(saved.id)}`,
      dedupeKey: `${AWAY_PREFIX}${saved.id}`,
      repeat: 'never',
    });
    logger.info({ ...log, draftId: saved.id, words }, 'background draft saved and charged');
    return saved;
  },

  /** Background drafts the advocate has not opened yet (unread notices, last 7 days). */
  async away(userId: string): Promise<Array<{ notificationId: string; draftId: string; docType: string; finishedAt: string }>> {
    const sql = db();
    if (!sql) return [];
    const rows = await sql<Array<{ notification_id: string; draft_id: string; doc_type: string; created_at: string | Date }>>`
      select n.id as notification_id, d.id as draft_id, d.doc_type, n.created_at
      from notifications n
      join drafts d on d.id::text = substr(n.dedupe_key, ${AWAY_PREFIX.length + 1}) and d.user_id = ${userId}::uuid
      where n.user_id = ${userId}::uuid and n.read_at is null
        and left(n.dedupe_key, ${AWAY_PREFIX.length}) = ${AWAY_PREFIX}
        and n.created_at > now() - interval '7 days'
      order by n.created_at desc
      limit 5`;
    return rows.map((r) => ({
      notificationId: r.notification_id,
      draftId: r.draft_id,
      docType: r.doc_type,
      finishedAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
    }));
  },
};
