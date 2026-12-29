/**
 * Sales team alerts: the pop-up (build-docs/features/sales-team.md).
 *
 * One call reaches a person every way they can be reached:
 *   1. a crm_notifications row (kind, ack_required, meeting_id: migration 0170),
 *   2. a live 'alert' event on their open /api/sales/stream (pop-up at once),
 *   3. phone push (web push + Android FCM: push.service.ts sendToUser),
 *   4. email, for the kinds that must not be missed (assigned, accept_timeout).
 *
 * Every sales feature calls alertSales / publishSales / salesManagerIds from
 * here and nowhere else, so the channels stay in one place.
 *
 * FOUNDATION STUB: writes the notification row only. The alerts agent
 * replaces the bodies (stream, push, email) without changing the signatures.
 */
import type { SalesAlertKind, SalesStreamEvent } from '@lexdraft/types';
import { db } from '../../db/client';

export interface SalesAlertInput {
  kind: SalesAlertKind;
  title: string;
  body?: string | null;
  leadId?: string | null;
  meetingId?: string | null;
  /** The pop-up stays until answered (assignment: Accept / Return). */
  ackRequired?: boolean;
}

/** Alert these people. Never throws: an alert failure must not undo the work that caused it. */
export async function alertSales(userIds: string[], alert: SalesAlertInput): Promise<void> {
  const sql = db();
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!sql || !ids.length) return;
  try {
    for (const userId of ids) {
      await sql`
        insert into crm_notifications (user_id, lead_id, meeting_id, title, body, kind, ack_required)
        values (${userId}::uuid, ${alert.leadId ?? null}, ${alert.meetingId ?? null}, ${alert.title},
                ${alert.body ?? null}, ${alert.kind}, ${!!alert.ackRequired})`;
    }
  } catch {
    // Logged by the full implementation.
  }
}

/** Live event to these people's open sales dashboards (no row, no push). */
export async function publishSales(_userIds: string[], _event: SalesStreamEvent): Promise<void> {
  // Implemented by the alerts agent (SSE + LISTEN/NOTIFY, like team-chat-realtime.ts).
}

/**
 * Who gets "manager" alerts: active sales managers; when there are none,
 * active superadmins (the owner stays the backup).
 */
export async function salesManagerIds(): Promise<string[]> {
  const sql = db();
  if (!sql) return [];
  const managers = await sql<Array<{ id: string }>>`
    select u.id from users u join sales_staff s on s.user_id = u.id
     where u.sales_role = 'manager' and u.status = 'active' and s.removed_at is null`;
  if (managers.length) return managers.map((r) => r.id);
  const admins = await sql<Array<{ id: string }>>`
    select id from users where is_superadmin and status = 'active'`;
  return admins.map((r) => r.id);
}
