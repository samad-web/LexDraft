/**
 * Did WhatsApp deliver it? (build-docs/features/whatsapp-nurture-v2.md)
 *
 * Wasi does not send DifAi delivery receipts for sales messages, so every
 * message stayed "Sent" even when Meta refused it (the first phone test,
 * 2026-12-29: 18 of 19 refused with 131049). This asks Wasi for each recent
 * sales message (GET /api/v1/messages/:id/status) and records the answer:
 *  - Delivered / Read move the message on (never back);
 *  - Not delivered: status FAILED with Meta's reason in words, a line on the
 *    lead's timeline and on the flow run; a refused UTILITY message (demo,
 *    payment) also alerts the lead's owner and makes a HIGH call task, because
 *    the customer is waiting for it; 131050 (they stopped marketing from us
 *    in WhatsApp) is recorded as "Stop promotions".
 * A FAILED message no longer counts toward the marketing caps (COUNTED_STATUSES).
 * Each side effect happens once: only the update that moves a row to FAILED does them.
 * Run by the sales.run job every 5 minutes, and at the end of a flow test.
 */
import { logger } from '../../logger';
import { whatsappService } from '../whatsapp.service';
import { addActivity, findLead, sqlOrThrow } from './leads.repo';
import { notifyAssignee, stopMarketing } from './messaging';

/** Meta's error codes for a message it did not deliver, in words. */
const META_REASONS: Record<number, string> = {
  131049: 'Meta held it back: this person had already had as many promotional messages as Meta allows for now',
  131050: 'this person turned off promotional messages from DifAi in WhatsApp',
  131026: 'the number cannot get WhatsApp messages (not on WhatsApp, an old app, or terms not accepted)',
  131047: 'more than 24 hours since the customer last wrote, and it was not a template',
  131048: 'Meta\'s spam limit for this number was reached',
  131056: 'too many messages to this number in a short time',
  130472: 'Meta left this number out as part of a WhatsApp experiment',
  131042: 'a payment problem on the WhatsApp Business account',
  131031: 'the WhatsApp Business account is locked',
  132001: 'the template does not exist on Meta',
  132015: 'the template is paused by Meta',
  132016: 'the template is disabled by Meta',
  131053: 'the attached media could not be sent',
};

export function deliveryReason(code: number | null): string {
  const words = code !== null ? META_REASONS[code] : undefined;
  if (words) return `Not delivered: ${words} (Meta ${code})`;
  return code !== null ? `Not delivered (Meta ${code})` : 'Not delivered (no reason given)';
}

const RANK: Record<string, number> = { QUEUED: 0, SENT: 1, DELIVERED: 2, READ: 3 };
const TO_OURS: Record<string, string> = { queued: 'QUEUED', accepted: 'QUEUED', pending: 'QUEUED', sent: 'SENT', delivered: 'DELIVERED', read: 'READ', failed: 'FAILED', undelivered: 'FAILED' };

interface Row { id: string; wasi_id: string; lead_id: string | null; flow_run_id: string | null; template_key: string | null; category: string | null; status: string; created_at: Date }

export interface DeliveryCheck { checked: number; delivered: number; read: number; failed: number; unknown: number }

/**
 * Checks recent outgoing sales messages that are not yet Delivered / Read /
 * Failed (last 48 hours: every run for the first 2 hours, then hourly).
 * `runId`: only that flow run's messages (a flow test), whatever their age.
 */
export async function checkDeliveries(opts: { now?: Date; limit?: number; runId?: string; pauseMs?: number } = {}): Promise<DeliveryCheck> {
  const sql = sqlOrThrow();
  const now = opts.now ?? new Date();
  const out: DeliveryCheck = { checked: 0, delivered: 0, read: 0, failed: 0, unknown: 0 };
  const hourly = now.getUTCMinutes() < 5;
  const rows = opts.runId
    ? await sql<Row[]>`
        select id, wasi_id, lead_id, flow_run_id, template_key, category, status, created_at from crm_messages
        where flow_run_id = ${opts.runId}::uuid and direction = 'OUT' and wasi_id is not null and status in ('QUEUED', 'SENT', 'DELIVERED')
        order by created_at`
    : await sql<Row[]>`
        select id, wasi_id, lead_id, flow_run_id, template_key, category, status, created_at from crm_messages
        where direction = 'OUT' and wasi_id is not null and status in ('QUEUED', 'SENT')
          and created_at > ${new Date(now.getTime() - 48 * 3_600_000)} and created_at < ${new Date(now.getTime() - 30_000)}
          and (created_at > ${new Date(now.getTime() - 2 * 3_600_000)} or ${hourly})
        order by created_at desc limit ${opts.limit ?? 150}`;
  for (const r of rows) {
    const st = await whatsappService.messageStatus(r.wasi_id).catch(() => null);
    out.checked++;
    const ours = st ? TO_OURS[st.status] : undefined;
    if (!st || !ours) { out.unknown++; continue; }
    if (ours === 'FAILED') {
      if (await markFailed(r, st.metaErrorCode)) out.failed++;
    } else if ((RANK[ours] ?? 0) > (RANK[r.status] ?? 0)) {
      await sql`update crm_messages set status = ${ours} where id = ${r.id}::uuid and status = any(${Object.keys(RANK).filter((k) => RANK[k]! < RANK[ours]!)}::text[])`;
      if (ours === 'DELIVERED') out.delivered++;
      if (ours === 'READ') out.read++;
    }
    if (opts.pauseMs ?? 100) await new Promise((res) => setTimeout(res, opts.pauseMs ?? 100));
  }
  return out;
}

/** Records one refused message. True only for the call that moved it to FAILED (the side effects run once). */
async function markFailed(r: Row, code: number | null): Promise<boolean> {
  const sql = sqlOrThrow();
  const reason = deliveryReason(code);
  const moved = await sql`update crm_messages set status = 'FAILED', error = ${reason.slice(0, 500)} where id = ${r.id}::uuid and status <> 'FAILED' returning id`;
  if (!moved.length) return false;
  try {
    const label = r.template_key ? `“${r.template_key}”` : 'A message';
    if (r.flow_run_id) {
      // On the run's message step that sent it, so the run log shows it.
      const [step] = await sql<{ node_id: string }[]>`
        select node_id from wa_flow_steps where run_id = ${r.flow_run_id}::uuid and node_type = 'message' and outcome = 'sent' and created_at <= ${new Date(r.created_at.getTime() + 5_000)}
        order by created_at desc, id desc limit 1`;
      await sql`insert into wa_flow_steps (run_id, node_id, node_type, outcome, detail)
        values (${r.flow_run_id}::uuid, ${step?.node_id ?? 'unknown'}, 'message', 'not delivered', ${`${label}: ${reason}`.slice(0, 1000)})`;
    }
    const lead = r.lead_id ? await findLead(r.lead_id) : null;
    if (!lead) return true;
    await addActivity(lead.id, { type: 'SYSTEM', title: `WhatsApp did not deliver ${label}`, body: reason });
    if (code === 131050 && !lead.marketing_opt_out_at) await stopMarketing(lead, 'turned off in WhatsApp');
    if (r.category === 'UTILITY') {
      // The customer is waiting for this one (a demo, a payment): a person follows up.
      await sql`insert into crm_tasks (lead_id, assigned_to_id, title, due_at, priority)
        values (${lead.id}::uuid, ${lead.assigned_to_id}, ${`Call: WhatsApp did not deliver ${label} · ${lead.name}`.slice(0, 200)}, ${new Date(Date.now() + 2 * 3_600_000)}, 'HIGH')`;
      await notifyAssignee(lead, 'WhatsApp message not delivered', `${lead.name} · ${lead.code}: ${label} was not delivered. ${reason}. Call or message them yourself.`).catch(() => undefined);
    }
  } catch (err) {
    logger.warn({ err, messageId: r.id }, 'sales: recording a refused message failed');
  }
  return true;
}
