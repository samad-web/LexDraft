/**
 * Sales team alerts: the pop-up (build-docs/features/sales-team.md).
 *
 * One call reaches a person every way they can be reached:
 *   1. a crm_notifications row (kind, ack_required, meeting_id: migration 0170),
 *   2. a live 'alert' event on their open /api/sales/stream (pop-up at once),
 *   3. phone push (web push + Android FCM: push.service.ts sendToUser), opening
 *      /sales/leads/<id> for sales staff and /admin/sales?lead=<id> for a
 *      superadmin,
 *   4. email, for the kinds that must not be missed (assigned, accept_timeout),
 *      or when the caller asks for it (the pipeline's older alerts did).
 *
 * Every sales feature calls alertSales / publishSales / salesManagerIds from
 * here and nowhere else, so the channels stay in one place. Paused or
 * removed people get nothing.
 */
import type { SalesAlert, SalesAlertKind, SalesStreamEvent } from '@lexdraft/types';
import { db } from '../../db/client';
import { env } from '../../env';
import { logger } from '../../logger';
import { emailService } from '../email.service';
import { pushService } from '../push.service';
import { salesRealtime } from './realtime';

export interface SalesAlertInput {
  kind: SalesAlertKind;
  title: string;
  body?: string | null;
  leadId?: string | null;
  meetingId?: string | null;
  /** The pop-up stays until answered (assignment: Accept / Return). */
  ackRequired?: boolean;
  /** Also email it (assigned and accept_timeout always are). */
  email?: boolean;
}

/** Kinds that are always emailed too. */
const EMAILED: ReadonlySet<SalesAlertKind> = new Set(['assigned', 'accept_timeout']);

interface AlertRow {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  lead_id: string | null;
  meeting_id: string | null;
  ack_required: boolean;
  acked_at: Date | null;
  read: boolean;
  created_at: Date;
}

const KINDS: readonly SalesAlertKind[] = ['assigned', 'accept_timeout', 'returned', 'meeting_soon', 'lead_replied', 'task_overdue', 'time_off', 'info'];

export function toAlert(r: AlertRow): SalesAlert {
  return {
    id: r.id,
    kind: (KINDS as readonly string[]).includes(r.kind) ? (r.kind as SalesAlertKind) : 'info',
    title: r.title,
    body: r.body,
    leadId: r.lead_id,
    meetingId: r.meeting_id,
    ackRequired: r.ack_required,
    ackedAt: r.acked_at ? r.acked_at.toISOString() : null,
    read: r.read,
    createdAt: r.created_at.toISOString(),
  };
}

const ALERT_COLUMNS = 'id, kind, title, body, lead_id, meeting_id, ack_required, acked_at, read, created_at';

const base = () => env.webPublicBaseUrl.replace(/\/$/, '');

/** Where an alert opens: the sales dashboard for staff, the admin pipeline for a superadmin. */
export function alertPath(who: { salesRole: string | null }, leadId: string | null | undefined): string {
  if (who.salesRole) return leadId ? `/sales/leads/${leadId}` : '/sales';
  return leadId ? `/admin/sales?lead=${leadId}` : '/admin/sales';
}

// One user's alert by id (the stream loads it for that user only).
salesRealtime.setAlertLoader(async (userId, alertId) => {
  const sql = db();
  if (!sql) return null;
  const [r] = await sql<AlertRow[]>`
    select ${sql.unsafe(ALERT_COLUMNS)} from crm_notifications
     where id = ${alertId}::uuid and user_id = ${userId}::uuid`;
  return r ? toAlert(r) : null;
});

/** Alert these people. Never throws: an alert failure must not undo the work that caused it. */
export async function alertSales(userIds: string[], alert: SalesAlertInput): Promise<void> {
  const sql = db();
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!sql || !ids.length) return;
  let people: Array<{ id: string; email: string; sales_role: string | null }>;
  try {
    // Only people who can still sign in: not paused, not removed.
    people = await sql<Array<{ id: string; email: string; sales_role: string | null }>>`
      select u.id, u.email, u.sales_role from users u
       where u.id = any(${ids}::uuid[]) and u.status = 'active'
         and not exists (select 1 from sales_staff s where s.user_id = u.id and s.removed_at is not null)`;
  } catch (err) {
    logger.warn({ err, kind: alert.kind }, 'sales alert: could not load recipients');
    return;
  }
  const title = alert.title.slice(0, 200);
  const body = alert.body ? alert.body.slice(0, 1000) : null;
  const sendEmail = EMAILED.has(alert.kind) || !!alert.email;
  for (const person of people) {
    let row: AlertRow | undefined;
    try {
      [row] = await sql<AlertRow[]>`
        insert into crm_notifications (user_id, lead_id, meeting_id, title, body, kind, ack_required)
        values (${person.id}::uuid, ${alert.leadId ?? null}, ${alert.meetingId ?? null}, ${title},
                ${body}, ${alert.kind}, ${!!alert.ackRequired})
        returning ${sql.unsafe(ALERT_COLUMNS)}`;
    } catch (err) {
      logger.warn({ err, kind: alert.kind, userId: person.id }, 'sales alert: could not save');
      continue;
    }
    if (!row) continue;
    const path = alertPath({ salesRole: person.sales_role }, alert.leadId);
    try {
      await salesRealtime.publish([person.id], { type: 'alert', alert: toAlert(row) });
    } catch (err) {
      logger.warn({ err, userId: person.id }, 'sales alert: live event failed');
    }
    // Not awaited: a slow push service must not hold up the work that caused the alert.
    void Promise.resolve()
      .then(() => pushService.sendToUser(person.id, {
        title, body: body ?? undefined, url: path,
        tag: `sales-${alert.kind}-${alert.leadId ?? alert.meetingId ?? row!.id}`,
      }))
      .catch((err) => logger.warn({ err, userId: person.id }, 'sales alert: push failed'));
    if (sendEmail && env.hasSmtp) {
      const text = `${body ? `${body}\n\n` : ''}Open: ${base()}${path}`;
      void emailService.send({ to: person.email, subject: `DifAi sales: ${title}`, body: text })
        .catch((err) => logger.warn({ err, userId: person.id }, 'sales alert: email failed'));
    }
  }
}

/** Live event to these people's open sales dashboards (no row, no push). Never throws. */
export async function publishSales(userIds: string[], event: SalesStreamEvent): Promise<void> {
  try {
    await salesRealtime.publish(userIds, event);
  } catch (err) {
    logger.warn({ err, type: event.type }, 'sales: live event failed');
  }
}

/**
 * Phone push only: no crm_notifications row, no live 'alert' (team chat uses
 * this, so the bell is not flooded). Only people who can still sign in. The
 * url must be a /sales link (push.service.ts allows only those). Never throws.
 */
export async function pushSales(userIds: string[], msg: { title: string; body?: string; url: string; tag?: string }): Promise<void> {
  const sql = db();
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!sql || !ids.length) return;
  try {
    const people = await sql<Array<{ id: string }>>`
      select u.id from users u
       where u.id = any(${ids}::uuid[]) and u.status = 'active'
         and not exists (select 1 from sales_staff s where s.user_id = u.id and s.removed_at is not null)`;
    for (const p of people) {
      await pushService.sendToUser(p.id, { title: msg.title.slice(0, 120), body: msg.body, url: msg.url, tag: msg.tag })
        .catch((err) => logger.warn({ err, userId: p.id }, 'sales push failed'));
    }
  } catch (err) {
    logger.warn({ err }, 'sales push: could not load recipients');
  }
}

/**
 * Who gets "manager" alerts: active sales managers (not removed); when there
 * are none, active superadmins (the owner stays the backup).
 */
export async function salesManagerIds(): Promise<string[]> {
  const sql = db();
  if (!sql) return [];
  const managers = await sql<Array<{ id: string }>>`
    select u.id from users u join sales_staff s on s.user_id = u.id
     where u.sales_role = 'manager' and u.status = 'active' and s.removed_at is null
     order by u.created_at`;
  if (managers.length) return managers.map((r) => r.id);
  const admins = await sql<Array<{ id: string }>>`
    select id from users where is_superadmin and status = 'active' order by created_at`;
  return admins.map((r) => r.id);
}

// ---- the caller's own alerts (GET /api/sales/notifications) ---------------

export async function listAlerts(userId: string, opts: { unread?: boolean; limit?: number } = {}): Promise<SalesAlert[]> {
  const sql = db();
  if (!sql) return [];
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 50);
  const rows = await sql<AlertRow[]>`
    select ${sql.unsafe(ALERT_COLUMNS)} from crm_notifications
     where user_id = ${userId}::uuid ${opts.unread ? sql`and not read` : sql``}
     order by created_at desc, id desc
     limit ${limit}`;
  return rows.map(toAlert);
}

/** Mark one of the caller's alerts read. False when it is not theirs. */
export async function markAlertRead(userId: string, alertId: string): Promise<boolean> {
  const sql = db();
  if (!sql) return false;
  const rows = await sql`
    update crm_notifications set read = true
     where id = ${alertId}::uuid and user_id = ${userId}::uuid
    returning id`;
  return rows.length > 0;
}

/** Mark all of the caller's alerts read; returns how many changed. */
export async function markAllAlertsRead(userId: string): Promise<number> {
  const sql = db();
  if (!sql) return 0;
  const rows = await sql`
    update crm_notifications set read = true where user_id = ${userId}::uuid and not read returning id`;
  return rows.length;
}
