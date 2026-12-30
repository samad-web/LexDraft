/**
 * Sending WhatsApp messages to leads, and alerts to the team (sales-pipeline.md).
 * Everything the engine needs from the rest of DifAi goes through here.
 *
 * A message is stored first, then sent, then its result saved:
 *   simulated  - stored only (the default until the owner goes live)
 *   live       - inside 24 hours of the customer's last message: free text,
 *                with reply buttons when the step has them;
 *                outside it: the template's approved Wasi template, else it fails.
 *                A nurture v2 template (seed_key 'v2') always goes as its approved
 *                Wasi template, inside the window too, so its buttons and footer
 *                are kept; not approved: SkipError 'template_not_approved'.
 *
 * Nurture v2 (whatsapp-nurture-v2.md): an AUTOMATED MARKETING message needs the
 * lead's recorded WhatsApp consent and no "Stop promotions"; UTILITY needs only
 * message_opt_in. A refusal that is not a fault throws SkipError (lib/sales/consent.ts).
 */
import crypto from 'node:crypto';
import type { SalesReplyRouter, SalesSettings } from '@lexdraft/types';
import { db } from '../../db/client';
import { env } from '../../env';
import { logger } from '../../logger';
import { whatsappService, type SalesWhatsApp } from '../whatsapp.service';
import { firstName, formatDate, formatTime, inQuietHours, renderTemplate } from '../../lib/sales/rules';
import { courtLanguage } from '../../lib/sales/court-language';
import { capFreeAt } from '../../lib/sales/caps';
import { SkipError, consentBlock, templateCategory } from '../../lib/sales/consent';
import { CONSENT_NO, CONSENT_YES } from '../../lib/sales/reply-intents';
import { addActivity, findLead, managerIds, sqlOrThrow, type LeadRow } from './leads.repo';
import { alertSales } from '../sales-team/alerts';

export type Vars = Record<string, string | number | null | undefined>;

const SETTINGS_KEY = 'sales';
const DEFAULTS: Omit<SalesSettings, 'webhookReady'> = { sendMode: 'simulated', liveSince: null, liveBy: null, testPhone: null, replyRouter: 'off' };
const REPLY_ROUTER_MODES: readonly SalesReplyRouter[] = ['off', 'tasks', 'replies'];
/** Anything but a known mode is 'off': a deploy never turns the router on by itself. */
export const replyRouterMode = (v: unknown): SalesReplyRouter => (REPLY_ROUTER_MODES.includes(v as SalesReplyRouter) ? (v as SalesReplyRouter) : 'off');
const WINDOW_MS = 24 * 3_600_000;

export async function readSettings(): Promise<SalesSettings> {
  const sql = db();
  const webhookReady = !!env.WASI_WEBHOOK_SECRET;
  if (!sql) return { ...DEFAULTS, webhookReady };
  const [r] = await sql<{ value: Partial<SalesSettings> }[]>`select value from platform_settings where key = ${SETTINGS_KEY}`;
  const merged = { ...DEFAULTS, ...(r?.value ?? {}) };
  return { ...merged, replyRouter: replyRouterMode(merged.replyRouter), webhookReady };
}

export async function writeSettings(next: Omit<SalesSettings, 'webhookReady'>, actorId: string | null): Promise<void> {
  const sql = sqlOrThrow();
  const { sendMode, liveSince, liveBy, testPhone } = next;
  const replyRouter = replyRouterMode(next.replyRouter);
  await sql`
    insert into platform_settings (key, value, updated_at, updated_by)
    values (${SETTINGS_KEY}, ${sql.json({ sendMode, liveSince, liveBy, testPhone, replyRouter } as never)}, now(), ${actorId})
    on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = excluded.updated_by`;
}

const base = () => env.webPublicBaseUrl.replace(/\/$/, '');

/**
 * Values for {{variables}} in message templates. {{rep}} is the first name of
 * the person looking after the lead; {{date}} / {{time}} default to the lead's
 * next booked meeting (a trigger or a meeting button passes its own in `extra`).
 */
export async function leadVars(lead: LeadRow, extra: Vars = {}): Promise<Vars> {
  const sql = sqlOrThrow();
  const [owner] = lead.assigned_to_id ? await sql<{ name: string }[]>`select name from users where id = ${lead.assigned_to_id}::uuid` : [];
  const [firm] = lead.firm_id ? await sql<{ name: string }[]>`select name from firms where id = ${lead.firm_id}::uuid` : [];
  const [next] = await sql<{ starts_at: Date }[]>`
    select starts_at from crm_meetings
    where lead_id = ${lead.id}::uuid and status = 'SCHEDULED' and starts_at + make_interval(mins => duration_min) > now()
    order by starts_at limit 1`;
  return {
    name: firstName(lead.name), fullName: lead.name, leadCode: lead.code, city: lead.city,
    firm: firm?.name || 'your practice', salesperson: owner?.name ?? 'the DifAi team',
    rep: owner?.name ? firstName(owner.name) : null,
    date: next ? formatDate(next.starts_at) : null,
    time: next ? formatTime(next.starts_at) : null,
    court_language: courtLanguage(lead.city),
    // Not paid yet: back to the plan step. Paid: the app. Never signed up: sign-up.
    link: lead.stage === 'WON' ? `${base()}/app` : lead.user_id ? `${base()}/onboarding` : `${base()}/signup`,
    ...extra,
  };
}

export const windowOpen = (lead: Pick<LeadRow, 'last_inbound_at'>, now = new Date()) =>
  !!lead.last_inbound_at && now.getTime() - lead.last_inbound_at.getTime() < WINDOW_MS;

interface TemplateRow { key: string; body: string; wasi_template: string | null; active: boolean; category: string | null; wasi_status: string | null; seed_key: string | null }

/**
 * A nurture v2 row (defaults-v2.ts SEED_V2) or a sales team meeting template
 * (templates-sales-team.ts): always sent as its approved Wasi template, never as free text.
 */
const isV2 = (t: Pick<TemplateRow, 'seed_key'> | null): boolean => t?.seed_key === 'v2' || t?.seed_key === 'sales_team';

/**
 * Whether sendToLead lets this template through its own gate (the v2 / sales
 * team rule in sendToLead: approved by Meta, in simulated mode too; live also
 * needs the Wasi name). Consent, opt-out and the 24-hour window come on top.
 * The meeting buttons use it for "Waiting for WhatsApp approval".
 */
export function templateSendable(t: Pick<TemplateRow, 'active' | 'seed_key' | 'wasi_status' | 'wasi_template'>, sendMode: SalesSettings['sendMode']): boolean {
  if (!t.active) return false;
  if (!isV2(t)) return true;
  if (t.wasi_status !== 'approved') return false;
  return sendMode !== 'live' || !!t.wasi_template?.trim();
}

/** A message template as the senders need it, or null. */
export async function loadTemplate(key: string): Promise<TemplateRow | null> {
  const sql = sqlOrThrow();
  const [t] = await sql<TemplateRow[]>`select key, body, wasi_template, active, category, wasi_status, seed_key from crm_message_templates where key = ${key}`;
  return t ?? null;
}

/** Statuses that mean a message left (or is leaving) for the customer: what the marketing caps count. */
export const COUNTED_STATUSES = ['QUEUED', 'SENT', 'DELIVERED', 'READ', 'SIMULATED'] as const;

/** When this lead's earlier automated-or-not MARKETING messages went, newest first (last 8 days is enough for the caps). */
export async function marketingSendTimes(leadId: string, now = new Date()): Promise<Date[]> {
  const sql = sqlOrThrow();
  const rows = await sql<{ created_at: Date }[]>`
    select created_at from crm_messages
    where lead_id = ${leadId}::uuid and direction = 'OUT' and category = 'MARKETING'
      and status = any(${COUNTED_STATUSES as unknown as string[]}::text[]) and created_at > ${new Date(now.getTime() - 8 * 86_400_000)}
    order by created_at desc`;
  return rows.map((r) => r.created_at);
}

/** Wasi error codes that are a decision, not a fault (whatsapp.service puts Wasi's reply in the message). */
const WASI_SKIP = /\b(consent_required|contact_opted_out|template_not_approved)\b/;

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
  /** Automated MARKETING: refuse (SkipError 'marketing_cap') when over the caps. Flows check the caps themselves to hold the run. */
  checkCap?: boolean;
  /** Only the STOP ALL confirmation and the wrong-number apology (free text): go even though the lead just opted out. */
  ignoreOptOut?: boolean;
}

/**
 * Sends one WhatsApp message to a lead and records it. Throws when it can't
 * (template missing, a variable empty, window closed without a template,
 * Wasi refused), so the caller records the reason. Opt-out is checked here too.
 */
export async function sendToLead(lead: LeadRow, input: SendInput): Promise<{ messageId: string; status: string }> {
  const sql = sqlOrThrow();
  if (!lead.message_opt_in && !input.ignoreOptOut) throw new Error('The customer has opted out of WhatsApp messages');
  let tpl: TemplateRow | null = null;
  if (input.templateKey) {
    tpl = await loadTemplate(input.templateKey);
    if (!tpl?.active) throw new Error(`Template "${input.templateKey}" not found or switched off`);
  }
  // Text written in a step is a session message (inside the 24-hour window): not a template category.
  const category = tpl ? templateCategory(tpl) : null;
  // MARKETING needs the lead's yes, whoever sends it (the Privacy Policy promises no promotional messages without it).
  // A person may still write free text or send a UTILITY template from the lead page.
  if (!input.ignoreOptOut) {
    const blocked = consentBlock(lead, category);
    if (blocked) throw new SkipError(blocked);
  }
  // A v2 template always goes as its approved Wasi template (buttons and footer included), so it needs Meta's approval
  // inside the window too. Older templates: outside the window only a template goes, and Meta has not approved this one.
  if (isV2(tpl) && tpl!.wasi_status !== 'approved') throw new SkipError('template_not_approved');
  if (tpl?.wasi_status && tpl.wasi_status !== 'approved' && !windowOpen(lead)) throw new SkipError('template_not_approved');
  // The Privacy Policy promises at most 1 a day / 3 a week and nothing late at night, for a person's sends too.
  // Rules send automated with checkCap. Flows send automated without it: they check caps and quiet hours themselves to hold the run.
  if (category === 'MARKETING' && (input.checkCap || !input.automated) && capFreeAt(await marketingSendTimes(lead.id), new Date())) {
    throw new SkipError('marketing_cap');
  }
  if (category === 'MARKETING' && (input.checkCap || !input.automated) && inQuietHours(new Date())) throw new SkipError('quiet_hours');
  const source = tpl?.body ?? input.text ?? '';
  if (!source.trim()) throw new Error('The message is empty');
  const vars = await leadVars(lead, input.vars);
  const body = renderTemplate(source, vars, input.templateKey ?? 'message');

  const settings = await readSettings();
  const simulated = settings.sendMode !== 'live';
  const [row] = await sql<{ id: string }[]>`
    insert into crm_messages (lead_id, phone, direction, body, template_key, status, automated, flow_run_id, sent_by, category)
    values (${lead.id}::uuid, ${lead.phone}, 'OUT', ${body}, ${input.templateKey ?? null}, ${simulated ? 'SIMULATED' : 'QUEUED'},
            ${input.automated}, ${input.flowRunId ?? null}, ${input.sentBy ?? null}, ${category})
    returning id`;
  const messageId = row!.id;
  if (simulated) return { messageId, status: 'SIMULATED' };

  try {
    let msg: SalesWhatsApp;
    if (windowOpen(lead) && !isV2(tpl)) {
      const buttons = (input.buttons ?? []).filter((b) => b.trim());
      msg = buttons.length ? { type: 'buttons', body, buttons } : { type: 'text', body };
    } else {
      const name = tpl?.wasi_template?.trim();
      if (!name && isV2(tpl)) throw new SkipError('template_not_approved');
      if (!name) throw new Error('More than 24 hours since the customer last wrote, and this message has no approved Wasi template');
      const params = await wasiParams(name);
      if (!params && isV2(tpl)) throw new SkipError('template_not_approved');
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
    const code = WASI_SKIP.exec(reason)?.[1] as 'consent_required' | 'contact_opted_out' | 'template_not_approved' | undefined;
    if (code === 'contact_opted_out') {
      // Final on Wasi's side: nothing more can go to this number.
      await sql`update crm_leads set message_opt_in = false where id = ${lead.id}::uuid`;
      await addActivity(lead.id, { type: 'SYSTEM', title: 'WhatsApp says this contact opted out: no more messages' });
    }
    if (code) throw new SkipError(code);
    throw err;
  }
}

// ---- consent ---------------------------------------------------------------

const CONSENT_TYPE = 'whatsapp_updates';
const CONSENT_VERSION = 'v2'; // v2 (2026-12-30): tips, practice tips and news on features and plans; at most 1 a day, 3 a week

/** Tell Wasi the customer's choice. Never fails the caller: a log line is enough. */
export async function wasiConsent(phone: string, status: 'opted_in' | 'opted_out', method: 'website_form' | 'whatsapp_reply' | 'other', note: string) {
  try {
    await whatsappService.setConsent(phone, status, method, note);
  } catch (err) {
    logger.warn({ err, last4: phone.slice(-4), status }, 'sales: Wasi consent not recorded');
  }
}

/** consent_log row for a choice made on WhatsApp (the app's own choices go through dpdp.service). */
async function logConsent(lead: Pick<LeadRow, 'user_id' | 'firm_id'>, granted: boolean) {
  const sql = sqlOrThrow();
  await sql`insert into consent_log (user_id, firm_id, consent_type, consent_version, granted, user_agent)
    values (${lead.user_id}::uuid, ${lead.firm_id}::uuid, ${CONSENT_TYPE}, ${CONSENT_VERSION}, ${granted}, 'whatsapp')`;
}

/**
 * The lead said yes to tips and updates. `source`: signup, settings,
 * whatsapp_reply, whatsapp_start, demo_form... Also clears "Stop promotions".
 */
export async function grantWhatsappConsent(lead: LeadRow, source: string, opts: { log?: boolean; wasi?: { method: 'website_form' | 'whatsapp_reply' | 'other'; note: string } | null } = {}) {
  const sql = sqlOrThrow();
  await sql`update crm_leads set whatsapp_consent_at = now(), whatsapp_consent_source = ${source.slice(0, 40)}, marketing_opt_out_at = null
    where id = ${lead.id}::uuid`;
  if (opts.log) await logConsent(lead, true);
  await addActivity(lead.id, { type: 'SYSTEM', title: `WhatsApp tips consent recorded (${source})` });
  if (opts.wasi !== null) await wasiConsent(lead.phone, 'opted_in', opts.wasi?.method ?? 'other', opts.wasi?.note ?? `DifAi ${source}`);
}

/**
 * No more marketing; demo and payment messages still go. Only recorded in
 * DifAi: Wasi's opted_out would block utility messages too.
 */
export async function stopMarketing(lead: LeadRow, why: string, opts: { log?: boolean } = {}) {
  const sql = sqlOrThrow();
  await sql`update crm_leads set marketing_opt_out_at = coalesce(marketing_opt_out_at, now()) where id = ${lead.id}::uuid`;
  if (opts.log) await logConsent(lead, false);
  await addActivity(lead.id, { type: 'SYSTEM', title: `No more WhatsApp tips or updates (${why})` });
}

/**
 * START after an earlier STOP / STOP ALL: messages are back on. It never
 * creates consent: marketing goes again only if the lead had consent before
 * (whatsapp_consent_at is kept by STOP). Recorded in DifAi only.
 */
export async function resumeAfterStop(lead: LeadRow): Promise<{ marketing: boolean }> {
  const sql = sqlOrThrow();
  await sql`update crm_leads set message_opt_in = true, marketing_opt_out_at = null where id = ${lead.id}::uuid`;
  if (lead.whatsapp_consent_at && lead.marketing_opt_out_at) await logConsent(lead, true);
  return { marketing: !!lead.whatsapp_consent_at };
}

/**
 * Runs `fn` while holding a per-lead advisory lock (transaction-scoped), so
 * two webhook deliveries handled at once can't both claim the same thing.
 * `fn` gets the transaction; only the claim belongs in it, not the send.
 */
export async function withLeadLock<T>(leadId: string, what: string, fn: (tx: ReturnType<typeof sqlOrThrow>) => Promise<T>): Promise<T> {
  const sql = sqlOrThrow();
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${`sales:${what}:${leadId}`}))`;
    return fn(tx as unknown as ReturnType<typeof sqlOrThrow>);
  }) as Promise<T>;
}

export const CONSENT_QUESTION = 'One quick question: may DifAi send you set-up tips, short practice tips and occasional news about DifAi features and plans on this number? At most 1 a day and 3 a week. You can reply STOP at any time.';
const ASKED_TITLE = 'Asked for WhatsApp tips consent';

/**
 * Asks a lead without consent, once ever, whether DifAi may send tips:
 * free text with the buttons "Yes, send tips" | "No thanks", so only inside
 * the 24-hour window. Returns what happened.
 */
export async function askConsent(leadId: string, opts: { sentBy?: string | null } = {}): Promise<'sent' | 'has_consent' | 'opted_out' | 'window_closed' | 'asked_before'> {
  const lead = await findLead(leadId);
  if (!lead || !lead.message_opt_in || lead.marketing_opt_out_at) return 'opted_out';
  if (lead.whatsapp_consent_at) return 'has_consent';
  if (!windowOpen(lead)) return 'window_closed';
  // Claim the ask first (the activity row), under a per-lead lock, so two callers never both ask.
  const claimed = await withLeadLock(lead.id, 'ask_consent', (tx) => tx<{ id: string }[]>`
    insert into crm_activities (lead_id, user_id, type, title)
    select ${lead.id}::uuid, ${opts.sentBy ?? null}, 'SYSTEM', ${ASKED_TITLE}
    where not exists (select 1 from crm_activities where lead_id = ${lead.id}::uuid and type = 'SYSTEM' and title = ${ASKED_TITLE})
    returning id`);
  if (!claimed.length) return 'asked_before';
  await sendToLead(lead, { text: CONSENT_QUESTION, buttons: [CONSENT_YES, CONSENT_NO], automated: true, sentBy: opts.sentBy ?? null });
  return 'sent';
}

/** Sends a template to a phone that is not a lead (the owner's test). Always real, never simulated. */
export async function sendTest(phone: string, templateKey: string, asLiveTemplate: boolean): Promise<string> {
  const tpl = await loadTemplate(templateKey);
  if (!tpl) throw new Error('Template not found');
  const sample: Vars = { name: 'Test', fullName: 'Test Advocate', firm: 'Your Chambers', city: 'Chennai', link: `${base()}/onboarding`, salesperson: 'DifAi team', rep: 'Karthik', leadCode: 'LD-00000', date: 'Mon, 5 Jan', time: '11:00 am', court_language: 'Tamil', plan_name: 'Advocate', amount: '824.82' };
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

/**
 * In-app alert for each user, plus an email so it is not missed. Goes through
 * the sales team alerts (sales-team.md): the pop-up on /sales, phone push, and
 * links that open /sales for sales staff and /admin/sales?lead= for a superadmin.
 */
export async function notifyUsers(userIds: string[], n: { title: string; body: string; leadId: string | null }): Promise<void> {
  if (!userIds.length) return;
  await alertSales(userIds, { kind: 'info', title: n.title, body: n.body, leadId: n.leadId, email: true });
}

export async function notifyAssignee(lead: LeadRow, title: string, body: string): Promise<void> {
  // Nobody assigned: tell the admins, so the alert is not lost.
  await notifyUsers(lead.assigned_to_id ? [lead.assigned_to_id] : await managerIds(), { title, body, leadId: lead.id });
}

export async function logMessageActivity(lead: LeadRow, title: string, body: string | null) {
  await addActivity(lead.id, { type: 'MESSAGE', title, body });
}
