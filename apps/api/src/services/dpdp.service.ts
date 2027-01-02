/**
 * DPDP Act 2023 compliance service.
 *
 * Backs the `/api/me/dpdp/*` data-principal endpoints - export, deletion
 * request, deletion cancellation, and the consent ledger. Also exposes two
 * background-job handlers (`purgeDueDeletions`, `purgeExpiredAuditEntries`)
 * that the orchestrator wires into pg-boss on a daily cron.
 *
 * Soft-delete semantics:
 *   - Calling `requestDeletion` sets `deleted_at = now()` on the user row
 *     AND on every row the user authored (drafts), then sets
 *     `scheduled_purge_at = now() + retention`. The user is also moved to
 *     status='deactivated' so they can't sign back in.
 *   - Tenant-owned data (clients, cases, etc.) is firm-scoped and NOT
 *     soft-deleted just because one user wants to leave - that would purge
 *     the firm's case files. Only the user's personal artefacts (drafts,
 *     consent entries, the user row itself) are flagged.
 *   - `cancelDeletion` clears both flags as long as `scheduled_purge_at` is
 *     still in the future.
 *   - `purgeDueDeletions` hard-deletes anything whose `scheduled_purge_at`
 *     has passed. Runs daily.
 */

import type { AuditAction, AuditTargetType } from '@lexdraft/types';
import { db } from '../db/client';
import { logger } from '../logger';
import { auditService } from './audit.service';
import { appleTokens } from './apple-tokens.service';
import { salesHooks } from './sales/pipeline.service';
import { caseIdVisible, caseVisible, linkedRowVisible } from './case-access';
import { firmIdForUser, invalidateTenantCache } from './tenant';
import { NotFoundError, ConflictError, UnprocessableEntityError } from '../lib/errors';
import { decryptField } from '../lib/field-crypto';
import { storage } from './storage.service';
import type {
  ConsentRecord,
  DeletionRequest,
  ExportedUser,
  RecordConsentInput,
  UserDataExport,
} from '../types/dpdp.types';

interface ConsentRow {
  id: string;
  user_id: string | null;
  firm_id: string | null;
  consent_type: string;
  consent_version: string;
  granted: boolean;
  ip: string | null;
  user_agent: string | null;
  created_at: Date;
}

/** consent_log.consent_type of the WhatsApp tips and updates choice. */
export const WHATSAPP_UPDATES_CONSENT = 'whatsapp_updates';

function consentRowToRecord(r: ConsentRow): ConsentRecord {
  return {
    id: r.id,
    userId: r.user_id,
    firmId: r.firm_id,
    consentType: r.consent_type,
    consentVersion: r.consent_version,
    granted: r.granted,
    ip: r.ip,
    userAgent: r.user_agent,
    createdAt: r.created_at.toISOString(),
  };
}

interface UserRow {
  id: string;
  email: string;
  name: string;
  role: string;
  status: string | null;
  firm_id: string | null;
  created_at: Date;
  last_seen_at: Date | null;
  deleted_at: Date | null;
  scheduled_purge_at: Date | null;
}

/**
 * The `clients` dump below is a raw `select *` (same resilience-over-schema-
 * drift rationale as the rest of this export). Two columns need handling
 * before they reach the data-subject export: `email` is ciphertext and must
 * be decrypted back to the real address, and `email_lookup_hash` is an
 * internal lookup artefact (not data about the person) that shouldn't appear
 * in their export at all.
 */
function redactClientRow(row: unknown): unknown {
  if (!row || typeof row !== 'object') return row;
  const { email_lookup_hash, ...rest } = row as Record<string, unknown>;
  void email_lookup_hash;
  const email = 'email' in rest ? decryptField(rest['email'] as string | null) : undefined;
  return { ...rest, ...(('email' in rest) ? { email } : {}) };
}

function userRowToExported(r: UserRow): ExportedUser {
  return {
    id: r.id,
    email: r.email,
    name: r.name,
    role: r.role,
    status: r.status,
    firmId: r.firm_id,
    createdAt: r.created_at.toISOString(),
    lastSeenAt: r.last_seen_at ? r.last_seen_at.toISOString() : null,
  };
}

/** Maximum retention window the data principal can request. One year is more
 *  than enough head-room for accidental-deletion recovery; longer means rows
 *  that are conceptually "deleted" linger in the operational database. */
const MAX_RETENTION_DAYS = 365;
/** DPDP doesn't fix a number - 30 days is industry standard for SaaS and
 *  matches our internal SLA for honouring a recovery request. */
const DEFAULT_RETENTION_DAYS = 30;

/** Cast helper for DPDP-specific audit actions. The packages/types
 *  AuditAction union doesn't yet include these - we're intentionally not
 *  mutating that file (orchestrator owns it). */
function dpdpAction(name: string): AuditAction {
  return name as AuditAction;
}

function dpdpTarget(name: string): AuditTargetType {
  return name as AuditTargetType;
}

/** Best-effort row dump. Falls back to an empty array if the table doesn't
 *  exist in the current DB revision - the export should still succeed even
 *  on a partially-migrated dev box. The `query` callback returns whatever the
 *  postgres-js template tag returns (a thenable that resolves to a row array);
 *  we don't constrain it here so the SQL stays readable at the call site. */
async function safeQuery(
  query: () => unknown,
  tableName: string,
): Promise<unknown[]> {
  try {
    const out = (await query()) as unknown;
    return Array.isArray(out) ? out : [];
  } catch (err) {
    logger.warn({ err, table: tableName }, 'dpdp export: table dump skipped');
    return [];
  }
}

export const dpdpService = {
  /**
   * Dump every row the data principal can claim ownership of. User-personal
   * rows (drafts, consents, audit entries authored by them) are scoped by
   * `user_id`; firm-shared rows (clients, cases, …) are scoped by the user's
   * `firm_id` because under our tenancy model that's the data the user
   * legally has access to.
   */
  async exportUser(userId: string, opts: { ip?: string | null; userAgent?: string | null } = {}): Promise<UserDataExport> {
    const sql = db();
    if (!sql) {
      throw new UnprocessableEntityError('Database not configured');
    }

    const [userRow] = await sql<UserRow[]>`
      select id, email, name, role, status, firm_id, created_at, last_seen_at,
             deleted_at, scheduled_purge_at
      from users
      where id = ${userId}::uuid
      limit 1
    `;
    if (!userRow) throw new NotFoundError('User not found');

    const firmId = userRow.firm_id;

    // Per-table dumps. We intentionally `select *` then strip sensitive
    // columns (password_hash) in JS - keeps this resilient against schema
    // drift without having to maintain a column allow-list for every table.
    const drafts = await safeQuery(() => sql`
      select * from drafts where user_id = ${userId}::uuid order by created_at desc
    `, 'drafts');

    const auditEntries = await safeQuery(() => sql`
      select id, actor_user_id, actor_email, action, target_type, target_id,
             payload, created_at, retain_until
      from audit_log
      where actor_user_id = ${userId}::uuid
      order by created_at desc
      limit 5000
    `, 'audit_log');

    // Firm-scoped data. Skipped when the user isn't attached to a firm.
    // Case-linked rows follow case visibility (migration 0144): the export
    // holds only the cases (and their documents, tasks, ...) this user can
    // see in the app. With no rule on, that is the whole firm, as before.
    let documents: unknown[] = [];
    let clients: unknown[] = [];
    let cases: unknown[] = [];
    let clauses: unknown[] = [];
    let diary: unknown[] = [];
    let tasks: unknown[] = [];
    let invoices: unknown[] = [];
    let expenses: unknown[] = [];
    let leads: unknown[] = [];
    let limitations: unknown[] = [];
    let physicalDocuments: unknown[] = [];
    // my-notes: every note this person wrote (on a case or not), in any firm.
    const notes = await safeQuery(() => sql`select * from case_notes where author_user_id = ${userId}::uuid order by created_at`, 'case_notes');

    if (firmId) {
      [
        documents, clients, cases, clauses, diary, tasks,
        invoices, expenses, leads, limitations, physicalDocuments,
      ] = await Promise.all([
        safeQuery(() => sql`select d.* from documents d where d.firm_id = ${firmId}::uuid and ${linkedRowVisible(sql, { caseIdCol: 'd.case_id', labelCol: 'd.case_label', firmCol: 'd.firm_id' }, userId)}`, 'documents'),
        safeQuery(() => sql`select * from clients            where firm_id = ${firmId}::uuid`, 'clients')
          .then((rows) => rows.map(redactClientRow)),
        safeQuery(() => sql`select c.* from cases c where c.firm_id = ${firmId}::uuid and ${caseVisible(sql, 'c', userId)}`, 'cases'),
        safeQuery(() => sql`select * from clauses            where firm_id = ${firmId}::uuid`, 'clauses'),
        safeQuery(() => sql`select de.* from diary_entries de where de.firm_id = ${firmId}::uuid and ${linkedRowVisible(sql, { caseIdCol: 'de.case_id', labelCol: 'de.case_label', firmCol: 'de.firm_id' }, userId)}`, 'diary_entries'),
        safeQuery(() => sql`select t.* from tasks t where t.firm_id = ${firmId}::uuid and ${linkedRowVisible(sql, { caseIdCol: 't.case_id', labelCol: 't.case_label', firmCol: 't.firm_id' }, userId)}`, 'tasks'),
        safeQuery(() => sql`select i.* from invoices i where i.firm_id = ${firmId}::uuid and ${caseIdVisible(sql, 'i.case_id', userId)}`, 'invoices'),
        safeQuery(() => sql`select e.* from expenses e where e.firm_id = ${firmId}::uuid and ${linkedRowVisible(sql, { caseIdCol: 'e.case_id', labelCol: 'e.case_label', firmCol: 'e.firm_id' }, userId)}`, 'expenses'),
        safeQuery(() => sql`select * from leads              where firm_id = ${firmId}::uuid`, 'leads'),
        safeQuery(() => sql`select l.* from limitations l where l.firm_id = ${firmId}::uuid and ${linkedRowVisible(sql, { caseIdCol: 'l.case_id', labelCol: 'l.case_label', firmCol: 'l.firm_id' }, userId)}`, 'limitations'),
        safeQuery(() => sql`select pd.* from physical_documents pd where pd.firm_id = ${firmId}::uuid and ${linkedRowVisible(sql, { caseIdCol: 'pd.case_id', labelCol: 'pd.case_label', firmCol: 'pd.firm_id' }, userId)}`, 'physical_documents'),
      ]);
    }

    const consentRows = (await safeQuery(() => sql<ConsentRow[]>`
      select id, user_id, firm_id, consent_type, consent_version, granted, ip,
             user_agent, created_at
      from consent_log
      where user_id = ${userId}::uuid
      order by created_at desc
    `, 'consent_log')) as ConsentRow[];

    // Redact password_hash if it slipped into the user dump.
    const userOut = userRowToExported(userRow);

    const payload: UserDataExport = {
      exportedAt: new Date().toISOString(),
      user: userOut,
      drafts,
      documents,
      clients,
      cases,
      clauses,
      diary,
      tasks,
      invoices,
      expenses,
      leads,
      limitations,
      physicalDocuments,
      notes,
      audit_entries: auditEntries,
      consents: consentRows.map(consentRowToRecord),
    };

    // Estimate size for the audit row - full stringify would be heavy on
    // large dumps, but a rough length is plenty for compliance reporting.
    const approxBytes = JSON.stringify({
      drafts: drafts.length,
      documents: documents.length,
      cases: cases.length,
      audit: auditEntries.length,
    }).length;

    await sql`
      insert into data_export_log (user_id, requested_at, completed_at, total_bytes, ip, user_agent)
      values (${userId}::uuid, now(), now(), ${approxBytes}, ${opts.ip ?? null}, ${opts.userAgent ?? null})
    `;

    await auditService.write({
      actorUserId: userId,
      actorEmail: userRow.email,
      action: dpdpAction('user.dpdp.export'),
      targetType: dpdpTarget('user'),
      targetId: userId,
      payload: {
        drafts: drafts.length,
        documents: documents.length,
        cases: cases.length,
        clients: clients.length,
        clauses: clauses.length,
        diary: diary.length,
        tasks: tasks.length,
        invoices: invoices.length,
        expenses: expenses.length,
        leads: leads.length,
        limitations: limitations.length,
        physicalDocuments: physicalDocuments.length,
        notes: notes.length,
        auditEntries: auditEntries.length,
        consents: consentRows.length,
      },
    });

    return payload;
  },

  /**
   * Soft-delete the user and schedule a hard-delete after the retention
   * window. Returns the cancellation deadline so the UI can render a
   * "you have N days to undo" banner.
   */
  async requestDeletion(
    userId: string,
    input: { retentionDays?: number },
    actor: { id: string; email: string },
  ): Promise<DeletionRequest> {
    const sql = db();
    if (!sql) throw new UnprocessableEntityError('Database not configured');

    const retentionDays = Math.min(
      Math.max(input.retentionDays ?? DEFAULT_RETENTION_DAYS, 1),
      MAX_RETENTION_DAYS,
    );

    const [userRow] = await sql<UserRow[]>`
      select id, email, name, role, status, firm_id, created_at, last_seen_at,
             deleted_at, scheduled_purge_at
      from users
      where id = ${userId}::uuid
      limit 1
    `;
    if (!userRow) throw new NotFoundError('User not found');

    if (userRow.deleted_at) {
      // Already pending - treat the second call as idempotent. Return what
      // we have rather than throwing, since the UI might re-issue on retry.
      const scheduledIso = userRow.scheduled_purge_at?.toISOString() ?? new Date().toISOString();
      return {
        scheduledPurgeAt: scheduledIso,
        retentionDays,
        canCancelUntil: scheduledIso,
      };
    }

    let scheduledPurgeAt: string = '';

    await sql.begin(async (tx) => {
      // Flag the user row + flip status so sign-ins fail at the auth layer.
      const [updated] = await tx<{ scheduled_purge_at: Date }[]>`
        update users
        set deleted_at = now(),
            scheduled_purge_at = now() + make_interval(days => ${retentionDays}),
            status = 'deactivated',
            updated_at = now()
        where id = ${userId}::uuid
        returning scheduled_purge_at
      `;
      scheduledPurgeAt = updated!.scheduled_purge_at.toISOString();

      // Soft-delete the rows the user personally authored. Firm-shared data
      // (clients/cases/etc.) is intentionally untouched - the firm still
      // owns it after one user leaves.
      await tx`
        update drafts
        set deleted_at = now(),
            scheduled_purge_at = now() + make_interval(days => ${retentionDays})
        where user_id = ${userId}::uuid and deleted_at is null
      `;
      // The account is deactivated, so the phone can't unregister its push
      // token any more: drop every push subscription (web + native) here so
      // hearing and reminder pushes stop at once (review 1230).
      await tx`delete from push_subscriptions where user_id = ${userId}::uuid`;
    });

    invalidateTenantCache(userId);

    // Sign in with Apple: revoke the user's Apple token now (App Store
    // 5.1.1(v)). Best-effort, never throws; a failed call is retried by the
    // purge job. Signing in with Apple again after a cancel re-authorises.
    await appleTokens.revokeForUser(userId);

    await auditService.write({
      actorUserId: actor.id,
      actorEmail: actor.email,
      action: dpdpAction('user.dpdp.deletion_requested'),
      targetType: dpdpTarget('user'),
      targetId: userId,
      payload: { retentionDays, scheduledPurgeAt },
    });

    return {
      scheduledPurgeAt,
      retentionDays,
      canCancelUntil: scheduledPurgeAt,
    };
  },

  /**
   * Reverse a pending deletion. 404s if no deletion is pending; 409s if the
   * purge deadline has already passed (data may already be gone).
   */
  async cancelDeletion(userId: string, actor: { id: string; email: string }): Promise<void> {
    const sql = db();
    if (!sql) throw new UnprocessableEntityError('Database not configured');

    interface PendingRow {
      id: string;
      email: string;
      deleted_at: Date | null;
      scheduled_purge_at: Date | null;
    }
    const userRows = await sql<PendingRow[]>`
      select id, email, deleted_at, scheduled_purge_at
      from users
      where id = ${userId}::uuid
      limit 1
    `;
    const userRow = userRows[0];
    if (!userRow) throw new NotFoundError('User not found');
    if (!userRow.deleted_at) throw new NotFoundError('No pending deletion');
    if (userRow.scheduled_purge_at && userRow.scheduled_purge_at.getTime() <= Date.now()) {
      throw new ConflictError('Retention window has already elapsed; deletion is in progress');
    }

    await sql.begin(async (tx) => {
      await tx`
        update users
        set deleted_at = null,
            scheduled_purge_at = null,
            status = 'active',
            updated_at = now()
        where id = ${userId}::uuid
      `;
      await tx`
        update drafts
        set deleted_at = null,
            scheduled_purge_at = null
        where user_id = ${userId}::uuid and deleted_at is not null
      `;
    });

    invalidateTenantCache(userId);

    await auditService.write({
      actorUserId: actor.id,
      actorEmail: actor.email,
      action: dpdpAction('user.dpdp.deletion_cancelled'),
      targetType: dpdpTarget('user'),
      targetId: userId,
      payload: null,
    });
  },

  /** Append a row to the consent ledger. Caller is responsible for
   *  capturing ip / user-agent off the request and passing them in. */
  async recordConsent(input: RecordConsentInput): Promise<ConsentRecord> {
    const sql = db();
    if (!sql) throw new UnprocessableEntityError('Database not configured');

    // Resolve firmId server-side if the caller didn't pass one explicitly.
    const firmId = input.firmId ?? (await firmIdForUser(input.userId));

    const [row] = await sql<ConsentRow[]>`
      insert into consent_log (user_id, firm_id, consent_type, consent_version, granted, ip, user_agent)
      values (
        ${input.userId}::uuid,
        ${firmId}::uuid,
        ${input.consentType},
        ${input.consentVersion},
        ${input.granted},
        ${input.ip ?? null},
        ${input.userAgent ?? null}
      )
      returning id, user_id, firm_id, consent_type, consent_version, granted, ip, user_agent, created_at
    `;
    const record = consentRowToRecord(row!);
    // WhatsApp tips and updates (whatsapp-nurture-v2.md): copied to the user's
    // sales lead, and a yes recorded on Wasi. Fire-and-forget: never fails this.
    if (input.consentType === WHATSAPP_UPDATES_CONSENT) salesHooks.whatsappConsent(input.userId, input.granted, 'settings');

    // Resolve the actor's email for the audit row. We do this AFTER the
    // ledger write so the consent record itself is durable even if the
    // user lookup races a concurrent purge.
    const [actorRow] = await sql<{ email: string }[]>`
      select email from users where id = ${input.userId}::uuid limit 1
    `;

    // Audit the consent so we can prove WHO recorded it, not just what was
    // stored in the ledger row.
    await auditService.write({
      actorUserId: input.userId,
      actorEmail: actorRow?.email ?? '',
      action: dpdpAction('user.dpdp.consent_recorded'),
      targetType: dpdpTarget('user'),
      targetId: input.userId,
      payload: {
        consentType: input.consentType,
        consentVersion: input.consentVersion,
        granted: input.granted,
      },
    });

    return record;
  },

  /** Read the ledger for a single user, newest first. */
  async listConsents(userId: string): Promise<ConsentRecord[]> {
    const sql = db();
    if (!sql) return [];
    const rows = await sql<ConsentRow[]>`
      select id, user_id, firm_id, consent_type, consent_version, granted, ip,
             user_agent, created_at
      from consent_log
      where user_id = ${userId}::uuid
      order by created_at desc
      limit 500
    `;
    return rows.map(consentRowToRecord);
  },

  /**
   * Background-job handler. Hard-deletes rows whose `scheduled_purge_at`
   * has elapsed across every user-owned table. Idempotent - re-running it
   * just deletes whatever's newly eligible.
   *
   * Tables are processed in dependency order: child rows first (drafts),
   * then the user row last. The `on delete cascade` on most FKs would
   * eventually catch stragglers, but explicit ordering keeps the audit
   * trail clean (we delete drafts as drafts, not as a side-effect).
   */
  async purgeDueDeletions(): Promise<{ purged: number; blocked?: number }> {
    const sql = db();
    if (!sql) return { purged: 0 };

    let total = 0;

    // Soft-deleted child rows first.
    const childTables = [
      'drafts', 'documents', 'clauses', 'leads', 'invoices', 'expenses',
      'limitations', 'diary_entries', 'tasks', 'physical_documents',
      'clients', 'cases',
    ];

    for (const table of childTables) {
      try {
        const rows = await sql<{ id: string }[]>`
          delete from ${sql(table)}
          where scheduled_purge_at is not null and scheduled_purge_at <= now()
          returning id
        `;
        total += rows.length;
        if (rows.length > 0) {
          logger.info({ table, count: rows.length }, 'dpdp.purgeDueDeletions: hard-deleted rows');
        }
      } catch (err) {
        // Table may not exist on older deployments; log and continue.
        logger.warn({ err, table }, 'dpdp.purgeDueDeletions: skipped table');
      }
    }

    // Apple tokens a deletion request could not revoke (Apple unreachable,
    // or the key was added later): last try before the row goes.
    try {
      const due = await sql<{ id: string }[]>`
        select id from users
        where scheduled_purge_at is not null and scheduled_purge_at <= now()
          and apple_refresh_token is not null
      `;
      for (const u of due) await appleTokens.revokeForUser(u.id);
    } catch (err) {
      logger.warn({ err }, 'dpdp.purgeDueDeletions: Apple token revoke skipped');
    }

    // Finally, the user rows themselves, one person at a time. A row that
    // must be kept (for example a case note the person wrote: the author key
    // refuses the delete) stops only that person's erasure; everyone else
    // due today is still erased, and the stuck one is tried again next run
    // and logged each time. (Before 2026-12-31 one statement deleted every
    // due user, so one refusal stopped them all.)
    let due: Array<{ id: string; email: string }> = [];
    try {
      due = await sql<Array<{ id: string; email: string }>>`
        select id, email from users
        where scheduled_purge_at is not null and scheduled_purge_at <= now()
        order by scheduled_purge_at
      `;
    } catch (err) {
      logger.warn({ err }, 'dpdp.purgeDueDeletions: could not list due users');
    }
    let purgedUsers = 0;
    let blocked = 0;
    for (const u of due) {
      let noteFiles: Array<string | null> = [];
      try {
        let stillDue = false;
        await sql.begin(async (tx) => {
          // Lock the person first: a cancellation, or another run, at the
          // same moment waits or is seen; nothing is deleted for someone no
          // longer due.
          const [row] = await tx<Array<{ id: string }>>`
            select id from users
            where id = ${u.id}::uuid and scheduled_purge_at is not null and scheduled_purge_at <= now()
            for update
          `;
          if (!row) return;
          stillDue = true;
          // my-notes: notes on no case belong only to the person being
          // erased, and so do their files. Same transaction as the user row,
          // so a refused erasure keeps them too.
          noteFiles = (await tx<Array<{ storage_key: string | null }>>`
            delete from case_notes where case_id is null and author_user_id = ${u.id}::uuid
            returning storage_key
          `).map((r) => r.storage_key);
          await tx`delete from users where id = ${u.id}::uuid`;
        });
        if (!stillDue) continue; // cancelled, or erased by another run
      } catch (err) {
        blocked += 1;
        const e = err as { code?: string; table_name?: string; constraint_name?: string };
        logger.warn({ err, userId: u.id, code: e.code, table: e.table_name ?? null, constraint: e.constraint_name ?? null }, 'dpdp.purgeDueDeletions: this user could not be erased yet (a row that must be kept still points at them); others go on');
        continue;
      }
      for (const key of noteFiles) {
        if (!key) continue;
        try { await storage().delete(key); } catch (err) { logger.warn({ err, userId: u.id }, 'dpdp.purgeDueDeletions: note file not removed'); }
      }
      purgedUsers += 1;
      total += 1;
      invalidateTenantCache(u.id);
      await auditService.write({
        actorUserId: u.id,
        actorEmail: u.email,
        action: dpdpAction('user.dpdp.purged'),
        targetType: dpdpTarget('user'),
        targetId: u.id,
        payload: { reason: 'retention_window_elapsed' },
      }).catch((err) => logger.warn({ err, userId: u.id }, 'dpdp.purgeDueDeletions: audit write failed'));
    }
    if (purgedUsers > 0 || blocked > 0) {
      logger.info({ count: purgedUsers, blocked }, 'dpdp.purgeDueDeletions: user rows');
    }

    return { purged: total, blocked };
  },

  /** Background-job handler. Drops audit rows past their `retain_until`
   *  deadline. Returns the count deleted. */
  async purgeExpiredAuditEntries(): Promise<{ purged: number }> {
    const sql = db();
    if (!sql) return { purged: 0 };
    try {
      const rows = await sql<{ id: string }[]>`
        delete from audit_log
        where retain_until is not null and retain_until <= now()
        returning id
      `;
      if (rows.length > 0) {
        logger.info({ count: rows.length }, 'dpdp.purgeExpiredAuditEntries: purged audit rows');
      }
      return { purged: rows.length };
    } catch (err) {
      logger.warn({ err }, 'dpdp.purgeExpiredAuditEntries: failed');
      return { purged: 0 };
    }
  },
};
