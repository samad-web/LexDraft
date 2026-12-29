/**
 * Transactional email + in-app notifications for advocates (firm users).
 *
 * Wraps `jobs.enqueue('email.send', …)`. Each event has a single dispatch
 * function that:
 *
 *   1. Resolves the recipient (case owner or firm admins).
 *   2. Enqueues the job. Failures are logged, never thrown - notifications
 *      are observability-grade, not a correctness gate on the originating
 *      mutation.
 *
 * No SMTP provider is wired yet - the underlying handler in `jobs.service`
 * just logs. When credentials land, swap that handler and every event here
 * begins delivering with no further changes.
 */

import { db } from '../db/client';
import { jobs } from './jobs.service';
import { logger } from '../logger';
import { linkedRowVisibleClause } from './case-access';
import type { AppNotification, NotificationTone } from '@lexdraft/types';
import type { AdvocateSyncTally } from './ecourts-sync-runs.service';
import type { EfilingTally } from './efiling-tracker.service';

interface UserLookup { id: string; name: string; email: string; firmId: string }

async function loadUser(userId: string): Promise<UserLookup | null> {
  const sql = db();
  if (!sql) return null;
  const rows = await sql<Array<{ id: string; name: string; email: string | null; firm_id: string }>>`
    select id, name, email, firm_id
    from users
    where id = ${userId}::uuid and (status is null or status = 'active')
    limit 1
  `;
  const row = rows[0];
  if (!row || !row.email) return null;
  return { id: row.id, name: row.name, email: row.email, firmId: row.firm_id };
}

/** Active firm users with their ids and emails — needed when
 *  the caller also persists an in-app notification (which is keyed by user id).
 *  Firm admins first, capped at 5. */
async function loadFirmRecipientUsers(firmId: string): Promise<Array<{ id: string; email: string }>> {
  const sql = db();
  if (!sql) return [];
  const rows = await sql<Array<{ id: string; email: string | null }>>`
    select id, email from users
    where firm_id = ${firmId}::uuid
      and (status is null or status = 'active')
    order by case when role = 'Firm Admin' then 0 else 1 end, email
    limit 5
  `;
  return rows
    .filter((r): r is { id: string; email: string } => !!r.email)
    .map((r) => ({ id: r.id, email: r.email }));
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * 0144: which of these users may see the case - by its id, else (diary rows,
 * filings named only by title) by its title, as linkedRowVisibleClause rules.
 * One query for all of them. When no visibility rule applies in the firm (the
 * default) every user passes, so recipients stay exactly as before. Jobs that
 * tell a user about a case filter their recipients through this.
 */
export async function usersWhoSeeCase(
  firmId: string,
  userIds: readonly string[],
  link: { caseId?: string | null; caseLabel?: string | null },
): Promise<Set<string>> {
  const ids = [...new Set(userIds)].filter((id) => UUID_RE.test(id));
  const caseId = link.caseId && UUID_RE.test(link.caseId) ? link.caseId : null;
  const label = (link.caseLabel ?? '').trim() || null;
  const sql = db();
  if (!sql || ids.length === 0 || (!caseId && !label) || !UUID_RE.test(firmId)) return new Set(ids);
  const cols = ids.map((id, i) =>
    `${linkedRowVisibleClause({ caseIdCol: 'x.case_id', labelCol: 'x.label', firmCol: 'x.firm_id' }, id)} as v${i}`,
  ).join(', ');
  try {
    const rows = await sql.unsafe<Array<Record<string, boolean>>>(
      `select ${cols} from (select $1::uuid as case_id, $2::text as label, $3::uuid as firm_id) x`,
      [caseId, label, firmId],
    );
    const row = rows[0] ?? {};
    return new Set(ids.filter((_id, i) => row[`v${i}`] === true));
  } catch (err) {
    // Fail closed: better a missed notification than one about a hidden case.
    logger.warn({ err, firmId, caseId }, 'notifications: could not check who may see the case');
    return new Set();
  }
}

/** The recipients (in order) who may see the case; see usersWhoSeeCase. */
export async function recipientsWhoSeeCase<T extends { id: string }>(
  firmId: string,
  recipients: readonly T[],
  link: { caseId?: string | null; caseLabel?: string | null },
): Promise<T[]> {
  if (recipients.length === 0) return [];
  const ok = await usersWhoSeeCase(firmId, recipients.map((r) => r.id), link);
  return recipients.filter((r) => ok.has(r.id));
}

/** Who hears about a matter: its owner when they're still an active user,
 *  otherwise the firm admins (same rule every case event here follows).
 *  0144: with `link` (the case id and/or title), only people who may see
 *  that case - the owner if they can, else the firm admins who can. Without
 *  a rule on in the firm this is exactly the list above. */
export async function resolveCaseRecipients(
  firmId: string,
  ownerUserId: string | null | undefined,
  link?: { caseId?: string | null; caseLabel?: string | null },
): Promise<Array<{ id: string; email: string }>> {
  if (ownerUserId) {
    const u = await loadUser(ownerUserId);
    if (u) {
      const owner = [{ id: u.id, email: u.email }];
      if (!link) return owner;
      const seen = await recipientsWhoSeeCase(firmId, owner, link);
      if (seen.length > 0) return seen;
    }
  }
  const firm = await loadFirmRecipientUsers(firmId);
  return link ? recipientsWhoSeeCase(firmId, firm, link) : firm;
}

interface SendArgs {
  to: string;
  subject: string;
  body: string;
}

async function send(args: SendArgs): Promise<void> {
  try {
    await jobs.enqueue('email.send', args);
  } catch (err) {
    // Never bubble - the calling mutation has already succeeded.
    logger.warn({ err, to: args.to, subject: args.subject }, 'notifications: enqueue failed');
  }
}

// ---------------------------------------------------------------------------
// In-app notification feed (migration 0061). Server-persisted rows the web
// bell/panel reads via GET /notifications. Kept independent of the email path
// above — an event may raise an in-app row, an email, or both. Like the email
// helpers, create() never throws into the caller: a notification is
// observability-grade, not a correctness gate on the originating mutation.
// ---------------------------------------------------------------------------

interface CreateNotificationInput {
  firmId: string;
  userId: string;
  title: string;
  body?: string;
  tone?: NotificationTone;
  icon?: string;
  view?: string;
  /** When set, upserts on (user_id, dedupe_key) so a repeated event (e.g. the
   *  nightly sync touching the same case) refreshes the existing row instead of
   *  stacking duplicates. The refreshed row is bumped back to unread. */
  dedupeKey?: string;
  /** What a repeat of the same dedupeKey does (daily-brief.md):
   *  'always' (default) refreshes the row and pushes again; 'never' keeps the
   *  first one and does not push; 'if-changed' refreshes and pushes only when
   *  the title or body differ. */
  repeat?: 'always' | 'never' | 'if-changed';
}

interface NotificationRow {
  id: string;
  tone: NotificationTone;
  icon: string;
  title: string;
  body: string;
  view: string;
  read_at: string | Date | null;
  created_at: string | Date;
}

function rowToDto(r: NotificationRow): AppNotification {
  const iso = (v: string | Date): string => (v instanceof Date ? v.toISOString() : v);
  return {
    id: r.id,
    tone: r.tone,
    icon: r.icon,
    title: r.title,
    body: r.body,
    view: r.view,
    unread: r.read_at == null,
    createdAt: iso(r.created_at),
  };
}

export const notificationsStore = {
  /** Insert (or upsert on dedupeKey) an in-app notification. Returns the id, or
   *  null when there's no DB or the write failed. */
  async create(input: CreateNotificationInput): Promise<string | null> {
    const sql = db();
    if (!sql) return null;
    try {
      const rows = await sql<Array<{ id: string }>>`
        insert into notifications (firm_id, user_id, tone, icon, title, body, view, dedupe_key)
        values (
          ${input.firmId}::uuid, ${input.userId}::uuid,
          ${input.tone ?? 'cobalt'}, ${input.icon ?? 'bell'},
          ${input.title}, ${input.body ?? ''}, ${input.view ?? 'dashboard'},
          ${input.dedupeKey ?? null}
        )
        on conflict (user_id, dedupe_key) where dedupe_key is not null
        ${input.repeat === 'never' ? sql`do nothing` : sql`do update set
          title = excluded.title,
          body = excluded.body,
          tone = excluded.tone,
          icon = excluded.icon,
          view = excluded.view,
          read_at = null,
          created_at = now()
        ${input.repeat === 'if-changed'
          ? sql`where notifications.title is distinct from excluded.title or notifications.body is distinct from excluded.body`
          : sql``}`}
        returning id
      `;
      const id = rows[0]?.id ?? null;
      // web-push: the same notice in the phone notification bar (fire-and-forget).
      if (id) {
        void import('./push.service')
          .then(({ pushService }) => pushService.sendToUser(input.userId, { title: input.title, body: input.body, view: input.view, tag: input.dedupeKey ?? id }))
          .catch(() => undefined);
      }
      return id;
    } catch (err) {
      logger.warn({ err, userId: input.userId }, 'notificationsStore.create failed');
      return null;
    }
  },

  /** Newest-first feed for one user. Caps at `limit` (default 50). */
  async listForUser(userId: string, limit = 50): Promise<AppNotification[]> {
    const sql = db();
    if (!sql) return [];
    const rows = await sql<Array<NotificationRow>>`
      select id, tone, icon, title, body, view, read_at, created_at
      from notifications
      where user_id = ${userId}::uuid
      order by created_at desc
      limit ${Math.min(Math.max(limit, 1), 200)}
    `;
    return rows.map(rowToDto);
  },

  async unreadCount(userId: string): Promise<number> {
    const sql = db();
    if (!sql) return 0;
    const rows = await sql<Array<{ n: number }>>`
      select count(*)::int as n from notifications
      where user_id = ${userId}::uuid and read_at is null
    `;
    return rows[0]?.n ?? 0;
  },

  /** Mark one notification read. Scoped to the owner so a user can't touch
   *  another user's rows. Returns true when a row was updated. */
  async markRead(userId: string, id: string): Promise<boolean> {
    const sql = db();
    if (!sql) return false;
    const rows = await sql<Array<{ id: string }>>`
      update notifications set read_at = coalesce(read_at, now())
      where id = ${id}::uuid and user_id = ${userId}::uuid
      returning id
    `;
    return rows.length > 0;
  },

  /** Mark every unread notification for the user read. Returns the count. */
  async markAllRead(userId: string): Promise<number> {
    const sql = db();
    if (!sql) return 0;
    const rows = await sql<Array<{ id: string }>>`
      update notifications set read_at = now()
      where user_id = ${userId}::uuid and read_at is null
      returning id
    `;
    return rows.length;
  },
};

// ---------------------------------------------------------------------------
// Events. Each event ignores wiring failures (no rethrow) and is keyed off
// the spec's §6.4 recipient table. Add new events here so the call sites
// remain one-liners.
// ---------------------------------------------------------------------------

export const notify = {
  /**
   * A nightly eCourts sync detected a change on a matter — notify the firm
   * side (case owner if resolvable, else firm admins). Fire-and-forget like
   * every other event: a wiring failure logs and never bubbles into the
   * sync batch. No per-user preference gate — this is firm-internal, not a
   * client-portal opt-out surface.
   */
  async caseUpdatedFromEcourts(
    firmId: string,
    summary: {
      matterTitle: string;
      cnr: string;
      /** Human-readable lines describing what moved, e.g.
       *  "Next hearing: 2026-08-20 → 2026-09-14". */
      changes: string[];
      ownerUserId?: string | null;
      /** Case id — used to build a per-day dedupe key so re-runs upsert. */
      caseId?: string;
      /** yyyy-mm-dd of the run, folded into the dedupe key. Caller passes the
       *  batch date so the key is deterministic across the run. */
      runDate?: string;
    },
  ): Promise<void> {
    // Resolve recipient user rows: prefer the matter owner, else firm admins.
    // We need user *ids* (for the in-app row) as well as emails.
    // 0144: never tell someone about a case hidden from them.
    const recipients = await resolveCaseRecipients(firmId, summary.ownerUserId, {
      caseId: summary.caseId, caseLabel: summary.matterTitle,
    });

    const body = summary.changes.join(' · ');
    for (const r of recipients) {
      // In-app row (deduped per case per run-day so a nightly re-run refreshes
      // rather than stacks).
      await notificationsStore.create({
        firmId,
        userId: r.id,
        tone: 'cobalt',
        icon: 'ecourts',
        title: `Case update: ${summary.matterTitle}`,
        body,
        view: 'cases',
        dedupeKey: summary.caseId ? `ecourts-sync:${summary.caseId}:${summary.runDate ?? ''}` : undefined,
      });
      // Email (best-effort; no-op until SMTP is configured).
      await send({
        to: r.email,
        subject: `Case update from eCourts: ${summary.matterTitle}`,
        body: [
          `The scheduled eCourts sync found new activity on:`,
          `  Matter: ${summary.matterTitle}`,
          `  CNR:    ${summary.cnr}`,
          ``,
          `What changed:`,
          ...summary.changes.map((c) => `  • ${c}`),
          ``,
          `Open the matter in DifAi for the full updated record.`,
        ].join('\n'),
      });
    }
  },

  /**
   * After every scheduled eCourts run (09:00 / 19:00 IST) and each of its
   * retries: one in-app summary per advocate covering their matters. Deduped
   * per (slot, date) so a retry rewrites the same row - and bumps it back to
   * unread - rather than stacking a new one every 30 minutes.
   */
  async ecourtsSyncSummary(
    firmId: string,
    userId: string,
    s: {
      slot: 'morning' | 'evening' | 'manual';
      runDate: string;
      tally: AdvocateSyncTally;
      retrying: boolean;
      finalAttempt: boolean;
    },
  ): Promise<void> {
    const t = s.tally;
    if (t.total === 0) return;
    const when = s.slot === 'morning' ? 'Morning (9 AM)' : s.slot === 'evening' ? 'Evening (7 PM)' : 'Manual';
    const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
    const nextSlot = s.slot === 'morning' ? '7 PM today' : '9 AM tomorrow';

    let tone: NotificationTone;
    let title: string;
    const parts: string[] = [];

    if (t.synced === 0 && t.unreachable > 0) {
      // Nothing got through - eCourts itself is down.
      tone = 'amber';
      title = `${when} eCourts update delayed: eCourts is not responding`;
      parts.push(
        s.retrying
          ? `Could not reach eCourts for your ${plural(t.unreachable, 'case', 'cases')}. Retrying automatically every 30 minutes.`
          : `eCourts stayed unreachable after repeated retries. Next automatic update at ${nextSlot}.`,
      );
      parts.push('Your cases still show the last successfully synced details.');
    } else {
      const needsAttention = t.unreachable + t.notFound + t.errored;
      tone = needsAttention > 0 ? 'amber' : t.changed > 0 ? 'cobalt' : 'sage';
      // "All 0 cases up to date" (seen live when every CNR was not found) is
      // wrong - only claim "up to date" when nothing needs attention.
      title = t.changed > 0
        ? `${when} eCourts update: ${plural(t.changed, 'case', 'cases')} changed`
        : needsAttention > 0
          ? `${when} eCourts update: ${needsAttention === 1 ? '1 case needs' : `${needsAttention} cases need`} attention`
          : `${when} eCourts update: all ${plural(t.synced, 'case', 'cases')} up to date`;
      parts.push(`${t.synced} of ${t.total} synced`);
      if (t.changed > 0) {
        const names = t.changedTitles.join(', ');
        parts.push(`${t.changed} updated${names ? ` (${names}${t.changed > t.changedTitles.length ? ', …' : ''})` : ''}`);
      }
      if (t.notFound > 0) parts.push(`${t.notFound} not found on eCourts. Check the CNR`);
      if (t.errored > 0) parts.push(`${t.errored} could not be synced`);
      if (t.unreachable > 0) {
        parts.push(s.retrying ? `${t.unreachable} unreachable, retrying in 30 min` : `${t.unreachable} unreachable, next try ${nextSlot}`);
      }
    }

    await notificationsStore.create({
      firmId,
      userId,
      tone,
      icon: 'ecourts',
      title,
      body: parts.join(' · '),
      view: 'cases',
      dedupeKey: `ecourts-run:${s.slot}:${s.runDate}`,
    });
  },

  /** A matter saved while eCourts was down (or just added) got its first
   *  successful fetch in the background. In-app only. */
  async ecourtsCaseLinked(
    firmId: string,
    info: { caseId: string; matterTitle: string; cnr: string; hearings: number; ownerUserId?: string | null },
  ): Promise<void> {
    const recipients = await resolveCaseRecipients(firmId, info.ownerUserId, { caseId: info.caseId });
    for (const r of recipients) {
      await notificationsStore.create({
        firmId,
        userId: r.id,
        tone: 'sage',
        icon: 'ecourts',
        title: `Connected to eCourts: ${info.matterTitle}`,
        body: `CNR ${info.cnr} · ${info.hearings} hearing${info.hearings === 1 ? '' : 's'} imported. It will refresh at 9 AM and 7 PM daily.`,
        view: 'cases',
        dedupeKey: `ecourts-link:${info.caseId}`,
      });
    }
  },

  /** eCourts answered but has no record for the matter's CNR on either tier. */
  async ecourtsCaseNotFound(
    firmId: string,
    info: { caseId: string; matterTitle: string; cnr: string; ownerUserId?: string | null },
  ): Promise<void> {
    const recipients = await resolveCaseRecipients(firmId, info.ownerUserId, { caseId: info.caseId });
    for (const r of recipients) {
      await notificationsStore.create({
        firmId,
        userId: r.id,
        tone: 'amber',
        icon: 'ecourts',
        title: `CNR not found on eCourts: ${info.matterTitle}`,
        body: `eCourts has no record for ${info.cnr}. Check the CNR on the matter. A newly registered case can take a day or two to appear, and DifAi will keep checking at each scheduled update.`,
        view: 'cases',
        dedupeKey: `ecourts-link:${info.caseId}`,
      });
    }
  },

  /** The eFiling tracker found an e-filed case registered on eCourts. */
  async efilingRegistered(
    firmId: string,
    info: { filingId: string; caseId: string; matterTitle: string; cnr: string; ownerUserId?: string | null },
  ): Promise<void> {
    const recipients = await resolveCaseRecipients(firmId, info.ownerUserId, { caseId: info.caseId });
    for (const r of recipients) {
      await notificationsStore.create({
        firmId,
        userId: r.id,
        tone: 'sage',
        icon: 'ecourts',
        title: `Registered by the court: ${info.matterTitle}`,
        body: `Your e-filed case is on eCourts as CNR ${info.cnr}. DifAi has connected the matter; hearings and orders will now refresh at 9 AM and 7 PM daily.`,
        view: `efiling?filing=${info.filingId}`,
        dedupeKey: `efiling-filing:${info.filingId}`,
      });
    }
  },

  /** Several eCourts cases match an e-filed case; the advocate must choose. */
  async efilingNeedsChoice(
    firmId: string,
    info: { filingId: string; matterTitle: string; count: number; ownerUserId?: string | null },
  ): Promise<void> {
    const recipients = await resolveCaseRecipients(firmId, info.ownerUserId, { caseLabel: info.matterTitle });
    for (const r of recipients) {
      await notificationsStore.create({
        firmId,
        userId: r.id,
        tone: 'amber',
        icon: 'ecourts',
        title: `Confirm the eCourts case for: ${info.matterTitle}`,
        body: `${info.count} registered cases on eCourts match this e-filing. Open eFiling and pick the right one. DifAi won't guess.`,
        view: `efiling?filing=${info.filingId}`,
        dedupeKey: `efiling-filing:${info.filingId}`,
      });
    }
  },

  /** The registry raised an objection, seen on filing.ecourts.gov.in (efiling-portal-sync). */
  async efilingObjection(
    firmId: string,
    info: { filingId: string; matterTitle: string; objections: string; ownerUserId?: string | null },
  ): Promise<void> {
    const recipients = await resolveCaseRecipients(firmId, info.ownerUserId, { caseLabel: info.matterTitle });
    for (const r of recipients) {
      await notificationsStore.create({
        firmId,
        userId: r.id,
        tone: 'amber',
        icon: 'ecourts',
        title: `Objection on eFiling: ${info.matterTitle}`,
        body: `${info.objections.slice(0, 300)}. Cure it on filing.ecourts.gov.in and re-submit.`,
        view: `efiling?filing=${info.filingId}`,
        dedupeKey: `efiling-objection:${info.filingId}`,
      });
    }
  },

  /** The objection is no longer listed on filing.ecourts.gov.in. */
  async efilingObjectionCleared(
    firmId: string,
    info: { filingId: string; matterTitle: string; ownerUserId?: string | null },
  ): Promise<void> {
    const recipients = await resolveCaseRecipients(firmId, info.ownerUserId, { caseLabel: info.matterTitle });
    for (const r of recipients) {
      await notificationsStore.create({
        firmId,
        userId: r.id,
        tone: 'sage',
        icon: 'ecourts',
        title: `Objection cleared: ${info.matterTitle}`,
        body: 'The eFiling portal no longer lists an objection on this filing. DifAi marked it re-filed.',
        view: `efiling?filing=${info.filingId}`,
        dedupeKey: `efiling-objection:${info.filingId}`,
      });
    }
  },

  /**
   * After each 09:00 / 19:00 eFiling tracking run (and its retries): one
   * summary per advocate with open filings. Deduped per (slot, date).
   */
  async efilingTrackingSummary(
    firmId: string,
    userId: string,
    s: { slot: 'morning' | 'evening' | 'manual'; runDate: string; tally: EfilingTally; retrying: boolean },
  ): Promise<void> {
    const t = s.tally;
    const when = s.slot === 'morning' ? 'Morning (9 AM)' : s.slot === 'evening' ? 'Evening (7 PM)' : 'Manual';
    const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
    const parts: string[] = [];
    if (t.registeredNow > 0) {
      const names = t.registeredTitles.join(', ');
      parts.push(`${t.registeredNow} registered${names ? ` (${names}${t.registeredNow > t.registeredTitles.length ? ', …' : ''})` : ''}`);
    }
    if (t.needsChoice > 0) parts.push(`${t.needsChoice} need you to confirm the eCourts match`);
    if (t.objected > 0) parts.push(`${plural(t.objected, 'objection', 'objections')} to cure`);
    if (t.needsData > 0) parts.push(`${t.needsData} missing court or party details`);
    if (t.awaiting > 0) parts.push(`${t.awaiting} awaiting registration`);
    if (t.stale > 0) parts.push(`${t.stale} unregistered for 3+ weeks. Check with the registry`);
    if (t.readyNotSubmitted > 0) parts.push(`${t.readyNotSubmitted} prepared or on the portal but not yet final-submitted`);
    if (t.unreachable > 0) parts.push(s.retrying ? `eCourts not responding for ${t.unreachable}, retrying in 30 min` : `eCourts not responding for ${t.unreachable}, next check ${s.slot === 'morning' ? '7 PM' : '9 AM'}`);
    if (parts.length === 0) return;

    const attention = t.needsChoice + t.objected + t.needsData + t.stale + t.unreachable > 0;
    await notificationsStore.create({
      firmId,
      userId,
      tone: attention ? 'amber' : t.registeredNow > 0 ? 'sage' : 'cobalt',
      icon: 'ecourts',
      title: t.registeredNow > 0
        ? `${when} eFiling update: ${plural(t.registeredNow, 'case', 'cases')} registered`
        : `${when} eFiling update: ${plural(t.open, 'open filing', 'open filings')}`,
      body: parts.join(' · '),
      view: 'efiling',
      dedupeKey: `efiling-run:${s.slot}:${s.runDate}`,
    });
  },

  /**
   * A case's next hearing is coming up within the reminder window. In-app
   * only (the user chose not to add email/SMS/WhatsApp here - those need a
   * paid provider and separate setup). Deduped per (case, hearing date) so
   * the daily scan that calls this doesn't stack a fresh row every day
   * between now and the hearing - it refreshes the same row back to unread
   * instead, which is the effect an advocate actually wants from a
   * reminder re-surfacing.
   */
  /** Court Diary "remind N days before" (reminders.md). Diary entries have no
   *  owner column, so the firm's people hear about it. */
  async diaryReminder(
    firmId: string,
    entry: { id: string; caseLabel: string; hearingDate: string; daysUntil: number; caseId?: string | null },
  ): Promise<void> {
    const when = entry.daysUntil <= 0 ? 'today' : entry.daysUntil === 1 ? 'tomorrow' : `in ${entry.daysUntil} days`;
    // 0144: only people who may see the entry's case.
    const recipients = await recipientsWhoSeeCase(firmId, await loadFirmRecipientUsers(firmId), {
      caseId: entry.caseId ?? null, caseLabel: entry.caseLabel,
    });
    for (const r of recipients) {
      await notificationsStore.create({
        firmId,
        userId: r.id,
        tone: 'amber',
        icon: 'calendar',
        title: `Reminder: ${entry.caseLabel} - next date ${when}`.slice(0, 160),
        body: `Next date on ${entry.hearingDate} (Court Diary).`,
        view: 'diary',
        dedupeKey: `diary-reminder:${entry.id}:${entry.hearingDate}`,
      });
    }
  },

  async hearingReminder(
    firmId: string,
    reminder: {
      matterTitle: string;
      caseId: string;
      hearingDate: string; // yyyy-mm-dd
      daysUntil: number;
      ownerUserId?: string | null;
    },
  ): Promise<void> {
    // 0144: never remind someone of a hearing on a case hidden from them.
    const recipients = await resolveCaseRecipients(firmId, reminder.ownerUserId, {
      caseId: reminder.caseId, caseLabel: reminder.matterTitle,
    });

    const when = reminder.daysUntil <= 0 ? 'today' : reminder.daysUntil === 1 ? 'tomorrow' : `in ${reminder.daysUntil} days`;
    for (const r of recipients) {
      await notificationsStore.create({
        firmId,
        userId: r.id,
        tone: 'amber',
        icon: 'calendar',
        title: `Hearing ${when}: ${reminder.matterTitle}`,
        body: `Next hearing on ${reminder.hearingDate}.`,
        view: 'cases',
        dedupeKey: `hearing-reminder:${reminder.caseId}:${reminder.hearingDate}`,
      });
    }
  },

  /**
   * A payment-provider webhook changed the firm's billing status. In-app
   * only, same contract as hearingReminder — fire-and-forget, never throws.
   * Dedupe key omitted on purpose: unlike a hearing date, a second
   * `past_due` event a day later is new information worth a fresh row.
   */
  async planStatusChanged(
    firmId: string,
    change: { planStatus: 'trial' | 'active' | 'past_due' | 'cancelled'; renewsAt?: string | null },
  ): Promise<void> {
    const recipients = await loadFirmRecipientUsers(firmId);
    const tone: NotificationTone = change.planStatus === 'active' ? 'sage'
      : change.planStatus === 'past_due' ? 'amber' : 'vermillion';
    const title = change.planStatus === 'active' ? 'Payment received'
      : change.planStatus === 'past_due' ? 'Payment past due'
      : change.planStatus === 'cancelled' ? 'Subscription cancelled'
      : 'Trial started';
    const body = change.renewsAt ? `Plan renews ${change.renewsAt}.` : '';
    for (const r of recipients) {
      await notificationsStore.create({
        // Plan & subscription live under Settings; there is no /app/billing route.
        firmId, userId: r.id, tone, icon: 'credit-card', title, body, view: 'settings',
      });
    }
  },

  // ----- Contract review workflow -----------------------------------------
  // No per-user preferences yet for these - firm-side internal workflow,
  // not subject to client-portal opt-outs. Same fire-and-forget contract:
  // failures log a warn and never bubble back to the originating mutation.

  /** A reviewer was assigned (or re-assigned). The assignee gets the ping. */
  async reviewAssigned(
    assigneeId: string,
    summary: { reviewTitle: string; assignerName: string },
  ): Promise<void> {
    const u = await loadUser(assigneeId);
    if (!u) return;
    await send({
      to: u.email,
      subject: `You've been assigned a contract review: ${summary.reviewTitle}`,
      body: [
        `Hi ${u.name},`,
        ``,
        `${summary.assignerName} assigned you to review the contract:`,
        `  ${summary.reviewTitle}`,
        ``,
        `Open the Review tab in DifAi to read the AI findings, leave comments, and approve or request changes.`,
      ].join('\n'),
    });
  },

  /** Decision recorded - notify whoever requested the review. */
  async reviewDecided(
    requesterId: string,
    summary: {
      reviewTitle: string;
      decision: 'approved' | 'changes_requested';
      reviewerName: string;
    },
  ): Promise<void> {
    const u = await loadUser(requesterId);
    if (!u) return;
    const verb = summary.decision === 'approved' ? 'approved' : 'requested changes on';
    await send({
      to: u.email,
      subject: `${summary.reviewerName} ${verb} your review: ${summary.reviewTitle}`,
      body: [
        `Hi ${u.name},`,
        ``,
        `${summary.reviewerName} ${verb} the contract review:`,
        `  ${summary.reviewTitle}`,
        ``,
        summary.decision === 'approved'
          ? 'The review is now marked approved.'
          : 'Open the review to see the comments and decide your next steps.',
      ].join('\n'),
    });
  },

  /** A comment was posted on a review. Notify the assignee, the requester,
   *  and (if this is a reply) the parent comment's author. Author skips
   *  themselves so they don't get an email for their own post. */
  async reviewCommentPosted(
    recipientIds: ReadonlyArray<string>,
    summary: {
      reviewTitle: string;
      commenterName: string;
      preview: string;
      isReply: boolean;
    },
  ): Promise<void> {
    // De-dupe and resolve once; one user can't appear twice as a recipient.
    const unique = Array.from(new Set(recipientIds.filter(Boolean)));
    for (const id of unique) {
      const u = await loadUser(id);
      if (!u) continue;
      await send({
        to: u.email,
        subject: summary.isReply
          ? `${summary.commenterName} replied on ${summary.reviewTitle}`
          : `${summary.commenterName} commented on ${summary.reviewTitle}`,
        body: [
          `Hi ${u.name},`,
          ``,
          `${summary.commenterName} ${summary.isReply ? 'replied to a comment' : 'added a comment'} on the review:`,
          `  ${summary.reviewTitle}`,
          ``,
          `  "${summary.preview}"`,
          ``,
          `Open the review in DifAi to read the full thread and respond.`,
        ].join('\n'),
      });
    }
  },
};
