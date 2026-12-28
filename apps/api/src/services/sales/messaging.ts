/**
 * Sending WhatsApp messages to leads, and alerts to the team (sales-pipeline.md).
 * Everything the engine needs from the rest of DifAi goes through here.
 *
 * A message is stored first, then sent, then its result saved:
 *   simulated  - stored only (the default until the owner goes live)
 *   live       - inside 24 hours of the customer's last message: free text,
 *                with reply buttons when the step has them;
 *                outside it: the template's approved Wasi template, else it fails.
 */
import crypto from 'node:crypto';
import type { SalesSettings } from '@lexdraft/types';
import { db } from '../../db/client';
import { env } from '../../env';
import { logger } from '../../logger';
import { emailService } from '../email.service';
import { whatsappService, type SalesWhatsApp } from '../whatsapp.service';
import { firstName, renderTemplate } from '../../lib/sales/rules';
import { addActivity, managerIds, sqlOrThrow, type LeadRow } from './leads.repo';

export type Vars = Record<string, string | number | null | undefined>;

const SETTINGS_KEY = 'sales';
const DEFAULTS: Omit<SalesSettings, 'webhookReady'> = { sendMode: 'simulated', liveSince: null, liveBy: null, testPhone: null };
const WINDOW_MS = 24 * 3_600_000;

export async function readSettings(): Promise<SalesSettings> {
  const sql = db();
  const webhookReady = !!env.WASI_WEBHOOK_SECRET;
  if (!sql) return { ...DEFAULTS, webhookReady };
  const [r] = await sql<{ value: Partial<SalesSettings> }[]>`select value from platform_settings where key = ${SETTINGS_KEY}`;
  return { ...DEFAULTS, ...(r?.value ?? {}), webhookReady };
}

export async function writeSettings(next: Omit<SalesSettings, 'webhookReady'>, actorId: string | null): Promise<void> {
  const sql = sqlOrThrow();
  const { sendMode, liveSince, liveBy, testPhone } = next;
  await sql`
    insert into platform_settings (key, value, updated_at, updated_by)
    values (${SETTINGS_KEY}, ${sql.json({ sendMode, liveSince, liveBy, testPhone } as never)}, now(), ${actorId})
    on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = excluded.updated_by`;
}

const base = () => env.webPublicBaseUrl.replace(/\/$/, '');

/** Values for {{variables}} in message templates. */
export async function leadVars(lead: LeadRow, extra: Vars = {}): Promise<Vars> {
  const sql = sqlOrThrow();
  const [owner] = lead.assigned_to_id ? await sql<{ name: string }[]>`select name from users where id = ${lead.assigned_to_id}::uuid` : [];
  const [firm] = lead.firm_id ? await sql<{ name: string }[]>`select name from firms where id = ${lead.firm_id}::uuid` : [];
  return {
    name: firstName(lead.name), fullName: lead.name, leadCode: lead.code, city: lead.city,
    firm: firm?.name || 'your practice', salesperson: owner?.name ?? 'the DifAi team',
    // Not paid yet: back to the plan step. Paid: the app. Never signed up: sign-up.
    link: lead.stage === 'WON' ? `${base()}/app` : lead.user_id ? `${base()}/onboarding` : `${base()}/signup`,
    ...extra,
  };
}

export const windowOpen = (lead: Pick<LeadRow, 'last_inbound_at'>, now = new Date()) =>
  !!lead.last_inbound_at && now.getTime() - lead.last_inbound_at.getTime() < WINDOW_MS;

interface TemplateRow { key: string; body: string; wasi_template: string | null; active: boolean }

// The Wasi template list changes rarely: keep it 10 minutes.
let wasiCache: { at: number; params: Map<string, string[]> } | null = null;
async function wasiParams(name: string): Promise<string[] | null> {
  if (!wasiCache || Date.now() - wasiCache.at > 600_000) {
    const list = await whatsappService.listTemplates();
    wasiCache = { at: Date.now(), params: new Map(list.filter((t) => t.status.toLowerCase() === 'approved').map((t) => [t.name, t.params])) };
  }
  return wasiCache.params.get(name) ?? null;
}
export function clearWasiCache() { wasiCache = null; }

export interface SendInput {
  templateKey?: string | null;
  text?: string | null;
  buttons?: string[];
  vars?: Vars;
  automated: boolean;
  flowRunId?: string | null;
  sentBy?: string | null;
}

/**
 * Sends one WhatsApp message to a lead and records it. Throws when it can't
 * (template missing, a variable empty, window closed without a template,
 * Wasi refused), so the caller records the reason. Opt-out is checked here too.
 */
export async function sendToLead(lead: LeadRow, input: SendInput): Promise<{ messageId: string; status: string }> {
  const sql = sqlOrThrow();
  if (!lead.message_opt_in) throw new Error('The customer has opted out of WhatsApp messages');
  let tpl: TemplateRow | null = null;
  if (input.templateKey) {
    const rows = await sql<TemplateRow[]>`select key, body, wasi_template, active from crm_message_templates where key = ${input.templateKey}`;
    tpl = rows[0] ?? null;
    if (!tpl?.active) throw new Error(`Template "${input.templateKey}" not found or switched off`);
  }
  const source = tpl?.body ?? input.text ?? '';
  if (!source.trim()) throw new Error('The message is empty');
  const vars = await leadVars(lead, input.vars);
  const body = renderTemplate(source, vars, input.templateKey ?? 'message');

  const settings = await readSettings();
  const simulated = settings.sendMode !== 'live';
  const [row] = await sql<{ id: string }[]>`
    insert into crm_messages (lead_id, phone, direction, body, template_key, status, automated, flow_run_id, sent_by)
    values (${lead.id}::uuid, ${lead.phone}, 'OUT', ${body}, ${input.templateKey ?? null}, ${simulated ? 'SIMULATED' : 'QUEUED'},
            ${input.automated}, ${input.flowRunId ?? null}, ${input.sentBy ?? null})
    returning id`;
  const messageId = row!.id;
  if (simulated) return { messageId, status: 'SIMULATED' };

  try {
    let msg: SalesWhatsApp;
    if (windowOpen(lead)) {
      const buttons = (input.buttons ?? []).filter((b) => b.trim());
      msg = buttons.length ? { type: 'buttons', body, buttons } : { type: 'text', body };
    } else {
      const name = tpl?.wasi_template?.trim();
      if (!name) throw new Error('More than 24 hours since the customer last wrote, and this message has no approved Wasi template');
      const params = await wasiParams(name);
      if (!params) throw new Error(`Wasi template "${name}" is not approved yet`);
      const filled: Record<string, string> = {};
      for (const p of params) {
        const v = String(vars[p] ?? '').trim();
        if (!v) throw new Error(`Wasi template "${name}" needs {{${p}}}, which has no value`);
        filled[p] = v;
      }
      msg = { type: 'template', template: name, params: filled };
    }
    const sent = await whatsappService.sendSales(lead.phone, msg, `sales-${messageId}`);
    await sql`update crm_messages set status = 'SENT', wasi_id = ${sent.id}, wamid = ${sent.wamid} where id = ${messageId}::uuid`;
    return { messageId, status: 'SENT' };
  } catch (err) {
    const reason = (err instanceof Error ? err.message : String(err)).slice(0, 500);
    await sql`update crm_messages set status = 'FAILED', error = ${reason} where id = ${messageId}::uuid`;
    throw err;
  }
}

/** Sends a template to a phone that is not a lead (the owner's test). Always real, never simulated. */
export async function sendTest(phone: string, templateKey: string, asLiveTemplate: boolean): Promise<string> {
  const sql = sqlOrThrow();
  const [tpl] = await sql<TemplateRow[]>`select key, body, wasi_template, active from crm_message_templates where key = ${templateKey}`;
  if (!tpl) throw new Error('Template not found');
  const sample: Vars = { name: 'Test', fullName: 'Test Advocate', firm: 'Your Chambers', city: 'Chennai', link: `${base()}/onboarding`, salesperson: 'DifAi team', leadCode: 'LD-00000', date: 'Mon, 5 Jan', time: '11:00 am' };
  const body = renderTemplate(tpl.body, sample, templateKey);
  let msg: SalesWhatsApp = { type: 'text', body };
  if (asLiveTemplate) {
    const name = tpl.wasi_template?.trim();
    if (!name) throw new Error('This template has no Wasi template name');
    const params = await wasiParams(name);
    if (!params) throw new Error(`Wasi template "${name}" is not approved yet`);
    msg = { type: 'template', template: name, params: Object.fromEntries(params.map((p) => [p, String(sample[p] ?? 'Test')])) };
  }
  await whatsappService.sendSales(phone, msg, `sales-test-${crypto.randomUUID()}`);
  return body;
}

/** When a flow messaged this lead in the last 10 minutes, a rule skips its own message. */
export async function flowMessagedRecently(leadId: string): Promise<boolean> {
  const sql = sqlOrThrow();
  const [r] = await sql<{ n: number }[]>`
    select count(*)::int as n from crm_messages
    where lead_id = ${leadId}::uuid and direction = 'OUT' and flow_run_id is not null and created_at > now() - interval '10 minutes'`;
  return (r?.n ?? 0) > 0;
}

/** In-app alert for each user, plus an email so it is not missed. */
export async function notifyUsers(userIds: string[], n: { title: string; body: string; leadId: string | null }): Promise<void> {
  if (!userIds.length) return;
  const sql = sqlOrThrow();
  const ids = [...new Set(userIds)];
  await sql`
    insert into crm_notifications (user_id, lead_id, title, body)
    select u, ${n.leadId}::uuid, ${n.title.slice(0, 200)}, ${n.body.slice(0, 1000)} from unnest(${ids}::uuid[]) as u`;
  const users = await sql<{ email: string }[]>`select email from users where id = any(${ids}::uuid[]) and status = 'active'`;
  const link = n.leadId ? `${base()}/admin/sales?lead=${n.leadId}` : `${base()}/admin/sales`;
  for (const u of users) {
    void emailService.send({ to: u.email, subject: `DifAi sales: ${n.title}`, body: `${n.body}\n\nOpen: ${link}` })
      .catch((err) => logger.warn({ err }, 'sales: alert email failed'));
  }
}

export async function notifyAssignee(lead: LeadRow, title: string, body: string): Promise<void> {
  // Nobody assigned: tell the admins, so the alert is not lost.
  await notifyUsers(lead.assigned_to_id ? [lead.assigned_to_id] : await managerIds(), { title, body, leadId: lead.id });
}

export async function logMessageActivity(lead: LeadRow, title: string, body: string | null) {
  await addActivity(lead.id, { type: 'MESSAGE', title, body });
}
