/**
 * Admin side of sales (sales-pipeline.md): automation rules, message
 * templates, WhatsApp flows, settings and meta. Superadmin only (routes check).
 */
import type {
  AutomationRule, FlowGraph, FlowSettings, FlowStepRecord, SalesMeta, SalesNotification, SalesReplyRouter, SalesSettings, SalesTemplate,
  SalesTemplateButton, SalesTemplateCategory, SalesTemplateInput, WaFlow, WaFlowInput, WasiApprovalStatus, WasiTemplateInfo,
} from '@lexdraft/types';
import { BadRequestError, ConflictError, HttpError, NotFoundError } from '../../lib/errors';
import { logger } from '../../logger';
import { ACCOUNT_TYPES, ACTION_LABELS, CONDITION_FIELDS, SOURCES, TEMPERATURES, TEMPLATE_VARIABLES, TRIGGERS, TRIGGER_KEYS } from '../../lib/sales/rules';
import { BOARD_STAGES, STAGES, STAGE_KEYS } from '../../lib/sales/stages';
import { flowProblems, flowSettingsSchema, graphSchema, ruleSchema } from '../../lib/sales/schema';
import { normalizePhone } from '../phone-otp.service';
import { whatsappService } from '../whatsapp.service';
import { CHANNEL_LABELS, CHANNELS } from '../../lib/traffic-channel';
import { CALL_OUTCOMES } from '../../lib/sales/follow-up';
import { managerIds, sqlOrThrow } from './leads.repo';
import { toRuleDto, type RuleRow } from './engine';
import { clearWasiCache, notifyUsers, readSettings, sendTest, writeSettings } from './messaging';
import { startFlow } from './flows.engine';
import { v2Template } from './templates-v2';
import { SEED_V2 } from './defaults-v2';
import {
  KNOWN_VARIABLES, bodyVariables, buttonProblems, createTemplate as createWasiTemplate, getTemplate as getWasiTemplate,
  listTemplates as listWasiTemplates, validateForMeta, wasiConfigured, type HeaderType, type MetaTemplateDraft, type WasiTemplateState,
} from './wasi-templates.service';

type Actor = { id: string; email: string };

export async function meta(): Promise<SalesMeta> {
  const sql = sqlOrThrow();
  // Who a lead can be given to: active superadmins and active sales staff
  // (not paused, not removed: sales-team.md).
  const team = (await sql<{ id: string; name: string; email: string; sales_role: 'rep' | 'manager' | null }[]>`
    select u.id, u.name, u.email, u.sales_role from users u
     where u.status = 'active'
       and (u.is_superadmin
            or (u.sales_role is not null
                and exists (select 1 from sales_staff s where s.user_id = u.id and s.removed_at is null)))
     order by u.name`).map((u) => ({ id: u.id, name: u.name, email: u.email, salesRole: u.sales_role }));
  return {
    stages: STAGE_KEYS.map((key) => ({ key, ...STAGES[key] })),
    boardStages: BOARD_STAGES,
    triggers: TRIGGER_KEYS.map((key) => ({ key, ...TRIGGERS[key] })),
    conditionFields: Object.entries(CONDITION_FIELDS).map(([key, f]) => ({ key, label: f.label, options: f.options ? [...f.options] : null })),
    actionLabels: ACTION_LABELS,
    temperatures: TEMPERATURES,
    sources: SOURCES,
    accountTypes: ACCOUNT_TYPES,
    templateVariables: TEMPLATE_VARIABLES,
    team,
    channels: CHANNELS.map((key) => ({ key, label: CHANNEL_LABELS[key] })),
    callOutcomes: (Object.keys(CALL_OUTCOMES) as Array<keyof typeof CALL_OUTCOMES>).map((key) => ({ key, label: CALL_OUTCOMES[key].label })),
  };
}

// ---- rules -------------------------------------------------------------------

/** Validates a whole rule, including that its templates exist. */
async function checkRule(input: unknown) {
  const sql = sqlOrThrow();
  const rule = ruleSchema.parse(input);
  const keys = [...new Set(rule.actions.flatMap((a) => (a.type === 'SEND_MESSAGE' ? [a.templateKey] : [])))];
  if (keys.length) {
    const [r] = await sql<{ n: number }[]>`select count(*)::int as n from crm_message_templates where active and key = any(${keys}::text[])`;
    if (r!.n !== keys.length) throw new BadRequestError('One of the selected templates does not exist or is switched off');
  }
  return rule;
}

export async function listRules(): Promise<AutomationRule[]> {
  const sql = sqlOrThrow();
  const rows = await sql<(RuleRow & { last_error: string | null; last_error_at: Date | null })[]>`
    select r.*, e.detail as last_error, e.created_at as last_error_at
    from automation_rules r
    left join lateral (select detail, created_at from automation_runs where rule_id = r.id and status = 'ERROR' order by created_at desc limit 1) e on true
    order by r.created_at`;
  return rows.map(toRuleDto);
}

export async function createRule(input: unknown): Promise<AutomationRule> {
  const sql = sqlOrThrow();
  const r = await checkRule(input);
  const [row] = await sql<RuleRow[]>`
    insert into automation_rules (name, description, trigger, conditions, actions, delay_minutes, active)
    values (${r.name}, ${r.description}, ${r.trigger}, ${sql.json(r.conditions as never)}, ${sql.json(r.actions as never)}, ${r.delayMinutes}, ${r.active})
    returning *`;
  return toRuleDto(row!);
}

/** `patch` may hold only the changed fields; the merged rule is validated, so a partial edit can't make it invalid. */
export async function updateRule(id: string, patch: Record<string, unknown>): Promise<AutomationRule> {
  const sql = sqlOrThrow();
  const [cur] = await sql<RuleRow[]>`select * from automation_rules where id = ${id}::uuid`;
  if (!cur) throw new NotFoundError('Automation not found');
  // Pausing must always work, even when a template the rule uses is gone.
  if (Object.keys(patch).length === 1 && patch.active === false) {
    const [row] = await sql<RuleRow[]>`update automation_rules set active = false where id = ${id}::uuid returning *`;
    return toRuleDto(row!);
  }
  const r = await checkRule({
    name: cur.name, description: cur.description, trigger: cur.trigger, conditions: cur.conditions, actions: cur.actions,
    delayMinutes: cur.delay_minutes, active: cur.active, ...patch,
  });
  const [row] = await sql<RuleRow[]>`
    update automation_rules set name = ${r.name}, description = ${r.description}, trigger = ${r.trigger},
      conditions = ${sql.json(r.conditions as never)}, actions = ${sql.json(r.actions as never)}, delay_minutes = ${r.delayMinutes}, active = ${r.active}
    where id = ${id}::uuid returning *`;
  return toRuleDto(row!);
}

/** How many open leads a no-contact rule would reach on its first run (shown before switching it on). */
export async function ruleReach(id: string): Promise<number | null> {
  const sql = sqlOrThrow();
  const [r] = await sql<RuleRow[]>`select * from automation_rules where id = ${id}::uuid`;
  if (!r) throw new NotFoundError('Automation not found');
  if (r.trigger !== 'NO_RESPONSE') return null;
  const cutoff = new Date(Date.now() - r.delay_minutes * 60_000);
  const [n] = await sql<{ n: number }[]>`
    select count(*)::int as n from crm_leads
    where stage not in ('WON', 'LOST', 'DISQUALIFIED')
      and coalesce(greatest(last_contact_at, last_inbound_at), created_at) < ${cutoff}`;
  return n!.n;
}

export async function deleteRule(id: string): Promise<void> {
  const sql = sqlOrThrow();
  const rows = await sql`delete from automation_rules where id = ${id}::uuid returning id`;
  if (!rows.length) throw new NotFoundError('Automation not found');
}

// ---- templates -----------------------------------------------------------------

export interface TemplateRow {
  id: string; key: string; name: string; body: string; wasi_template: string | null; active: boolean; updated_at: Date;
  // 0146 (nurture v2)
  category: SalesTemplateCategory | null; footer: string | null; buttons: SalesTemplateButton[] | null; samples: Record<string, string> | null;
  header_type: HeaderType | null; header_media_key: string | null; wasi_template_id: string | null; wasi_status: WasiApprovalStatus | null;
  wasi_category: string | null; wasi_reason: string | null; wasi_submitted_at: Date | null; wasi_status_at: Date | null; seed_key: string | null;
  // 0172: Meta language ('en', 'ta').
  language?: string | null;
}
const iso = (d: Date | null) => (d ? d.toISOString() : null);
/** jsonb may come back as a string on some drivers / old rows. */
function json<T>(v: unknown, fallback: T): T {
  if (typeof v === 'string') { try { return JSON.parse(v) as T; } catch { return fallback; } }
  return (v ?? fallback) as T;
}
export const toTemplate = (t: TemplateRow): SalesTemplate => ({
  id: t.id, key: t.key, name: t.name, body: t.body, wasiTemplate: t.wasi_template, active: t.active, updatedAt: t.updated_at.toISOString(),
  category: t.category ?? null,
  footer: t.footer ?? null,
  buttons: json<SalesTemplateButton[]>(t.buttons, []),
  samples: json<Record<string, string>>(t.samples, {}),
  headerType: t.header_type ?? 'NONE',
  headerMediaKey: t.header_media_key ?? null,
  wasiStatus: t.wasi_status ?? null,
  wasiCategory: t.wasi_category ?? null,
  wasiReason: t.wasi_reason ?? null,
  wasiSubmittedAt: iso(t.wasi_submitted_at ?? null),
  wasiStatusAt: iso(t.wasi_status_at ?? null),
  approvalStatus: t.wasi_status ?? 'not_submitted',
});

/** Template create / update input: the v1 fields plus what Meta needs to review it (0146). */
export interface TemplateInput extends SalesTemplateInput {
  category?: SalesTemplateCategory | null;
  footer?: string | null;
  buttons?: SalesTemplateButton[];
  samples?: Record<string, string>;
}

function checkTemplate(t: Partial<TemplateInput>) {
  if (t.key !== undefined && !/^[a-z0-9_]{1,60}$/.test(t.key)) throw new BadRequestError('The key uses lower-case letters, numbers and _ only.');
  if (t.body !== undefined) {
    if (!t.body.trim()) throw new BadRequestError('Write the message first.');
    if (t.body.length > 1024) throw new BadRequestError('WhatsApp allows 1,024 characters at most.');
    // rules.ts TEMPLATE_VARIABLES + the v2 ones (court_language, plan_name, amount).
    const bad = bodyVariables(t.body).filter((v) => !/^\w+$/.test(v) || !KNOWN_VARIABLES.has(v));
    if (bad.length) throw new BadRequestError(`Unknown variable ${bad.map((b) => `{{${b}}}`).join(', ')}.`);
  }
  if (t.wasiTemplate && !/^[a-z0-9_]{1,100}$/.test(t.wasiTemplate.trim().toLowerCase())) throw new BadRequestError('Wasi template names use lower-case letters, numbers and _ only.');
  if (t.category != null && t.category !== 'MARKETING' && t.category !== 'UTILITY') throw new BadRequestError('Choose Marketing or Utility.');
  if (t.footer != null && t.footer.trim().length > 60) throw new BadRequestError('The footer can have 60 characters at most.');
  if (t.buttons !== undefined) {
    const problems = buttonProblems(t.buttons);
    if (problems.length) throw new BadRequestError(problems.join(' '), { details: { problems } });
  }
  if (t.samples !== undefined) {
    const bad = Object.entries(t.samples).filter(([k, v]) => !/^\w{1,40}$/.test(k) || typeof v !== 'string' || v.length > 200);
    if (bad.length) throw new BadRequestError('Each sample is a short text for a {{variable}} name.');
  }
}

export async function listTemplates(): Promise<SalesTemplate[]> {
  const sql = sqlOrThrow();
  return (await sql<TemplateRow[]>`select * from crm_message_templates order by name`).map(toTemplate);
}

const cleanSamples = (s: Record<string, string>) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));

export async function createTemplate(input: TemplateInput): Promise<SalesTemplate> {
  const sql = sqlOrThrow();
  checkTemplate(input);
  const [row] = await sql<TemplateRow[]>`
    insert into crm_message_templates (key, name, body, wasi_template, active, category, footer, buttons, samples)
    values (${input.key}, ${input.name.trim()}, ${input.body.trim()}, ${input.wasiTemplate?.trim().toLowerCase() || null}, ${input.active ?? true},
            ${input.category ?? null}, ${input.footer?.trim() || null}, ${sql.json((input.buttons ?? []) as never)}, ${sql.json(cleanSamples(input.samples ?? {}) as never)})
    on conflict (key) do nothing returning *`;
  if (!row) throw new ConflictError('A template with this key already exists.');
  return toTemplate(row);
}

export async function updateTemplate(id: string, patch: Partial<Omit<TemplateInput, 'key'>>): Promise<SalesTemplate> {
  const sql = sqlOrThrow();
  checkTemplate(patch);
  const [cur] = await sql<TemplateRow[]>`select * from crm_message_templates where id = ${id}::uuid`;
  if (!cur) throw new NotFoundError('Template not found');
  if (patch.active === false) {
    const [r] = await sql<{ n: number }[]>`select count(*)::int as n from automation_rules where active and actions @> ${sql.json([{ type: 'SEND_MESSAGE', templateKey: cur.key }] as never)}`;
    if (r!.n) throw new ConflictError(`${r!.n} active automation${r!.n > 1 ? 's use' : ' uses'} this template. Pause ${r!.n > 1 ? 'them' : 'it'} first.`);
  }
  const has = (k: string) => Object.prototype.hasOwnProperty.call(patch, k);
  const [row] = await sql<TemplateRow[]>`
    update crm_message_templates set
      name = ${has('name') ? patch.name!.trim() : cur.name},
      body = ${has('body') ? patch.body!.trim() : cur.body},
      wasi_template = ${has('wasiTemplate') ? patch.wasiTemplate?.trim().toLowerCase() || null : cur.wasi_template},
      active = ${has('active') ? !!patch.active : cur.active},
      category = ${has('category') ? patch.category ?? null : cur.category},
      footer = ${has('footer') ? patch.footer?.trim() || null : cur.footer},
      buttons = ${sql.json((has('buttons') ? patch.buttons ?? [] : json(cur.buttons, [])) as never)},
      samples = ${sql.json((has('samples') ? cleanSamples(patch.samples ?? {}) : json(cur.samples, {})) as never)}
    where id = ${id}::uuid returning *`;
  clearWasiCache();
  return toTemplate(row!);
}

// ---- Meta approval through Wasi (whatsapp-nurture-v2.md) ----------------------

/** What Meta reviews, from a template row. v2 rows use their catalogue name (difai_<key>). */
export function draftFor(t: TemplateRow): MetaTemplateDraft {
  return {
    wasiName: t.wasi_template?.trim() || v2Template(t.key)?.wasiName || `difai_${t.key}`,
    category: t.category ?? 'MARKETING',
    body: t.body,
    footer: t.footer ?? null,
    buttons: json<SalesTemplateButton[]>(t.buttons, []),
    samples: json<Record<string, string>>(t.samples, {}),
    headerType: t.header_type ?? 'NONE',
    headerMediaKey: t.header_media_key ?? null,
    language: t.language ?? 'en',
  };
}

const notConfigured = () => new HttpError(503, 'Wasi is not configured on this server (WHATSAPP_PROVIDER=wasi and WASI_API_KEY), so templates cannot be sent to Meta.', { expose: true, code: 'wasi_not_configured' });
const errText = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 500);
const categoryNote = (asked: string, got: string | null) => (got && got !== asked ? `Meta gave it category ${got} (asked for ${asked}).` : null);

async function templateRow(id: string): Promise<TemplateRow> {
  const sql = sqlOrThrow();
  const [t] = await sql<TemplateRow[]>`select * from crm_message_templates where id = ${id}::uuid`;
  if (!t) throw new NotFoundError('Template not found');
  return t;
}

/**
 * Sends a template to Meta for review through Wasi (POST /api/v1/templates).
 * Refused (409) while it is pending or approved, unless `force`. The same
 * function backs the admin endpoint and scripts/nurture-v2-submit.ts.
 */
export async function submitTemplateForApproval(id: string, opts: { force?: boolean } = {}): Promise<SalesTemplate & { warnings: string[]; linked: boolean }> {
  const sql = sqlOrThrow();
  const cur = await templateRow(id);
  if (!opts.force && (cur.wasi_status === 'pending' || cur.wasi_status === 'approved')) {
    throw new ConflictError(`This template is already ${cur.wasi_status} on WhatsApp. Submit with force to send it again.`, { code: 'already_submitted' });
  }
  const draft = draftFor(cur);
  // Already on Wasi under this name (all 28 v2 templates were submitted through Wasi by hand): link it, never POST it again.
  if (wasiConfigured()) {
    let existing: WasiTemplateState | undefined;
    try {
      existing = (await listWasiTemplates()).find((x) => x.name === draft.wasiName);
    } catch (err) {
      throw new BadRequestError(`Could not check Wasi for an existing "${draft.wasiName}": ${errText(err)}`, { code: 'wasi_unreachable' });
    }
    if (existing) {
      const linked = await linkRow(cur, existing);
      const note = `Already on Wasi as "${draft.wasiName}" (${existing.status}): linked, not submitted again.`;
      return { ...toTemplate(linked), warnings: [note], linked: true };
    }
  }
  const problems = validateForMeta(draft);
  if (problems.length) throw new BadRequestError(`Meta would refuse this template: ${problems.join(' ')}`, { details: { problems } });
  if (!wasiConfigured()) throw notConfigured();

  // Claim it, so two clicks (or the script and a click) submit once.
  const [claimed] = await sql<{ id: string }[]>`
    update crm_message_templates set wasi_status = 'pending', wasi_submitted_at = now()
    where id = ${id}::uuid and wasi_status is not distinct from ${cur.wasi_status}::text returning id`;
  if (!claimed) throw new ConflictError('This template is being submitted right now. Refresh in a moment.', { code: 'already_submitted' });

  let res: Awaited<ReturnType<typeof createWasiTemplate>>;
  try {
    res = await createWasiTemplate(draft);
  } catch (err) {
    await sql`update crm_message_templates set wasi_status = ${cur.wasi_status}, wasi_submitted_at = ${cur.wasi_submitted_at} where id = ${id}::uuid`;
    throw new BadRequestError(`Wasi did not take the template: ${errText(err)}`, { code: 'wasi_refused' });
  }
  const reason = [...res.warnings, ...(res.warnings.length ? [] : [categoryNote(draft.category, res.category)].filter((x): x is string => !!x))].join(' ') || null;
  const [row] = await sql<TemplateRow[]>`
    update crm_message_templates set wasi_template = ${draft.wasiName}, wasi_template_id = ${res.id}, wasi_status = ${res.status},
      wasi_category = ${res.category}, wasi_reason = ${reason}, wasi_submitted_at = now(), wasi_status_at = now()
    where id = ${id}::uuid returning *`;
  clearWasiCache();
  return { ...toTemplate(row!), warnings: res.warnings, linked: false };
}

/** Stores what Wasi has for this template (id, name, status, category, reason, time). */
async function linkRow(cur: TemplateRow, found: WasiTemplateState): Promise<TemplateRow> {
  const sql = sqlOrThrow();
  const draft = draftFor(cur);
  const reason = found.reason ?? categoryNote(draft.category, found.category) ?? null;
  const [row] = await sql<TemplateRow[]>`
    update crm_message_templates set wasi_template = ${cur.wasi_template ?? draft.wasiName}, wasi_template_id = ${found.id ?? cur.wasi_template_id},
      wasi_status = ${found.status}, wasi_category = ${found.category ?? cur.wasi_category}, wasi_reason = ${reason}, wasi_status_at = now()
    where id = ${cur.id}::uuid returning *`;
  clearWasiCache();
  return row!;
}

/** Finds the template on Wasi: by id, else the newest with its name. */
async function findOnWasi(t: TemplateRow, list?: WasiTemplateState[]): Promise<WasiTemplateState | null> {
  const name = draftFor(t).wasiName;
  if (list) {
    const hit = (t.wasi_template_id && list.find((x) => x.id === t.wasi_template_id)) || list.find((x) => x.name === name);
    if (hit) return hit;
  }
  if (t.wasi_template_id) {
    const byId = await getWasiTemplate(t.wasi_template_id);
    if (byId) return byId;
  }
  if (list) return null;
  return (await listWasiTemplates()).find((x) => x.name === name) ?? null;
}

/** Reads Meta's verdict back from Wasi and stores it. `changed` = the status moved (only one caller sees each move). */
async function refreshRow(cur: TemplateRow, list?: WasiTemplateState[]): Promise<{ row: TemplateRow; changed: boolean; previous: WasiApprovalStatus | null }> {
  const sql = sqlOrThrow();
  const found = await findOnWasi(cur, list);
  if (!found) return { row: cur, changed: false, previous: cur.wasi_status };
  const draft = draftFor(cur);
  const status = found.status;
  const reason = found.reason ?? categoryNote(draft.category, found.category) ?? (status === cur.wasi_status ? cur.wasi_reason : null);
  const [row] = await sql<TemplateRow[]>`
    update crm_message_templates set wasi_status = ${status}, wasi_category = ${found.category ?? cur.wasi_category}, wasi_reason = ${reason},
      wasi_status_at = now(), wasi_template_id = ${found.id ?? cur.wasi_template_id}, wasi_template = ${cur.wasi_template ?? draft.wasiName}
    where id = ${cur.id}::uuid and wasi_status is not distinct from ${cur.wasi_status}::text returning *`;
  if (!row) return { row: await templateRow(cur.id), changed: false, previous: cur.wasi_status };
  const changed = status !== cur.wasi_status;
  if (changed) clearWasiCache();
  return { row, changed, previous: cur.wasi_status };
}

/** GET approval-status: refresh one template from Wasi and return it. */
export async function refreshApprovalStatus(id: string): Promise<SalesTemplate> {
  const cur = await templateRow(id);
  if (!wasiConfigured()) throw notConfigured();
  try {
    return toTemplate((await refreshRow(cur)).row);
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new BadRequestError(`Could not read the status from Wasi: ${errText(err)}`, { code: 'wasi_unreachable' });
  }
}

const SYNC_KEY = 'sales_wasi_status_sync';
const ALERT_STATUSES = new Set<WasiApprovalStatus>(['rejected', 'paused', 'disabled']);

/**
 * Job (sales.run): at most every `minIntervalMinutes`, refresh the templates
 * Meta has not decided on (pending), paused, or approved (Meta can pause or
 * disable an approved template later), plus the rows that name a Wasi template
 * but were never linked (wasi_template set, wasi_status null: the live v1
 * templates and the v2 seed), all from one list call. Tells the admins once
 * when one is rejected, paused or disabled. Null = skipped (not due, or no Wasi).
 */
export async function syncTemplateStatuses(minIntervalMinutes = 15): Promise<{ checked: number; changed: number; alerted: number } | null> {
  if (!wasiConfigured()) return null;
  const sql = sqlOrThrow();
  const [claim] = await sql<{ key: string }[]>`
    insert into platform_settings (key, value) values (${SYNC_KEY}, ${sql.json({ at: new Date().toISOString() } as never)})
    on conflict (key) do update set value = excluded.value, updated_at = now()
      where coalesce((platform_settings.value->>'at')::timestamptz, '-infinity') < now() - make_interval(mins => ${minIntervalMinutes}::int)
    returning key`;
  if (!claim) return null;
  const rows = await sql<TemplateRow[]>`
    select * from crm_message_templates
    where wasi_status in ('pending', 'paused', 'approved') or (wasi_template is not null and wasi_status is null)
    order by wasi_submitted_at nulls last, key limit 300`;
  const out = { checked: 0, changed: 0, alerted: 0 };
  if (!rows.length) return out;
  const list = await listWasiTemplates();
  for (const t of rows) {
    try {
      const r = await refreshRow(t, list);
      out.checked++;
      if (!r.changed) continue;
      out.changed++;
      const status = r.row.wasi_status;
      if (status && ALERT_STATUSES.has(status)) {
        out.alerted++;
        await notifyUsers(await managerIds(), {
          title: `WhatsApp template ${status}: ${t.name}`,
          body: `Meta ${status} the template "${draftFor(r.row).wasiName}" (${t.key}). ${r.row.wasi_reason ?? 'Wasi gave no reason.'} `
            + 'Messages that use it are skipped until it is approved. Fix it in Sales > Templates and submit it again.',
          leadId: null,
        });
      }
    } catch (err) {
      logger.warn({ err, key: t.key }, 'sales: template status refresh failed');
    }
  }
  return out;
}

export async function deleteTemplate(id: string): Promise<void> {
  const sql = sqlOrThrow();
  const [cur] = await sql<TemplateRow[]>`select * from crm_message_templates where id = ${id}::uuid`;
  if (!cur) throw new NotFoundError('Template not found');
  const [r] = await sql<{ n: number }[]>`select count(*)::int as n from automation_rules where actions @> ${sql.json([{ type: 'SEND_MESSAGE', templateKey: cur.key }] as never)}`;
  const flows = await sql<{ name: string }[]>`select name from wa_flows where graph::text like ${`%"templateKey":"${cur.key}"%`}`;
  if (r!.n || flows.length) throw new ConflictError(`This template is in use (${r!.n} automation${r!.n === 1 ? '' : 's'}${flows.length ? `, flow "${flows[0]!.name}"` : ''}). Switch it off instead.`);
  await sql`delete from crm_message_templates where id = ${id}::uuid`;
}

export async function wasiTemplates(): Promise<WasiTemplateInfo[]> {
  try {
    return await whatsappService.listTemplates();
  } catch (err) {
    throw new BadRequestError(`Could not read the Wasi templates: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/** Sends a template to the owner's own number: as text, or as its approved Wasi template. */
export async function testTemplate(id: string, rawPhone: string, asWasiTemplate: boolean, actor: Actor): Promise<{ body: string }> {
  const sql = sqlOrThrow();
  const phone = normalizePhone(rawPhone);
  const [t] = await sql<TemplateRow[]>`select * from crm_message_templates where id = ${id}::uuid`;
  if (!t) throw new NotFoundError('Template not found');
  let body: string;
  try {
    body = await sendTest(phone, t.key, asWasiTemplate);
  } catch (err) {
    throw new BadRequestError(`Test not sent: ${err instanceof Error ? err.message : String(err)}`);
  }
  const s = await readSettings();
  await writeSettings({ ...s, testPhone: phone }, actor.id);
  return { body };
}

// ---- settings ----------------------------------------------------------------

export async function updateSettings(patch: { sendMode?: 'simulated' | 'live'; replyRouter?: SalesReplyRouter }, actor: Actor): Promise<SalesSettings> {
  const cur = await readSettings();
  const next = { ...cur };
  if (patch.replyRouter) next.replyRouter = patch.replyRouter;
  if (patch.sendMode === 'live' && cur.sendMode !== 'live') {
    if (!cur.testPhone) throw new BadRequestError('Send yourself a test message first (Templates → Send test), then go live.');
    next.sendMode = 'live'; next.liveSince = new Date().toISOString(); next.liveBy = actor.email;
  }
  if (patch.sendMode === 'simulated') { next.sendMode = 'simulated'; next.liveSince = null; next.liveBy = null; }
  await writeSettings(next, actor.id);
  return readSettings();
}

// ---- flows -------------------------------------------------------------------

interface FlowRow { id: string; name: string; description: string | null; active: boolean; graph: FlowGraph; settings: Partial<FlowSettings>; created_at: Date; updated_at: Date }

async function flowStats(ids: string[]) {
  const sql = sqlOrThrow();
  const rows = await sql<{ flow_id: string; status: string; n: number }[]>`
    select flow_id, status, count(*)::int as n from wa_flow_runs where flow_id = any(${ids}::uuid[]) group by 1, 2`;
  const out = new Map<string, WaFlow['stats']>();
  for (const id of ids) out.set(id, { active: 0, waiting: 0, completed: 0, stopped: 0, failed: 0 });
  for (const r of rows) {
    const s = out.get(r.flow_id)!;
    if (r.status === 'ACTIVE') s.active += r.n; else if (r.status === 'WAITING_REPLY') s.waiting += r.n;
    else if (r.status === 'COMPLETED') s.completed += r.n; else if (r.status === 'STOPPED') s.stopped += r.n; else s.failed += r.n;
  }
  return out;
}

function toFlow(f: FlowRow, stats: WaFlow['stats']): WaFlow {
  return {
    id: f.id, name: f.name, description: f.description, active: f.active, graph: f.graph,
    settings: flowSettingsSchema.parse(f.settings ?? {}), stats, createdAt: f.created_at.toISOString(), updatedAt: f.updated_at.toISOString(),
  };
}

export async function listFlows(): Promise<WaFlow[]> {
  const sql = sqlOrThrow();
  const rows = await sql<FlowRow[]>`select * from wa_flows order by created_at`;
  const stats = await flowStats(rows.map((r) => r.id));
  return rows.map((r) => toFlow(r, stats.get(r.id)!));
}

export async function getFlow(id: string): Promise<WaFlow> {
  const sql = sqlOrThrow();
  const [f] = await sql<FlowRow[]>`select * from wa_flows where id = ${id}::uuid`;
  if (!f) throw new NotFoundError('Flow not found');
  return toFlow(f, (await flowStats([id])).get(id)!);
}

async function activeTemplateKeys(): Promise<Set<string>> {
  const sql = sqlOrThrow();
  return new Set((await sql<{ key: string }[]>`select key from crm_message_templates where active`).map((r) => r.key));
}

/**
 * Meta's status per active template, for flowProblems. A v2 row (always sent as
 * its Wasi template) with no status yet counts as not approved ('not linked yet');
 * an older row with no status is sent as before and is not a problem.
 */
async function templateWasiStatus(): Promise<Map<string, string | null>> {
  const sql = sqlOrThrow();
  const rows = await sql<{ key: string; wasi_status: string | null; seed_key: string | null }[]>`
    select key, wasi_status, seed_key from crm_message_templates where active`;
  return new Map(rows.map((r) => [r.key, r.wasi_status ?? (r.seed_key === SEED_V2 ? 'not linked yet' : null)]));
}

const problemsOf = async (graph: FlowGraph) => flowProblems(graph, await activeTemplateKeys(), await templateWasiStatus());

/** A flow is checked when it is switched on, not while it is a draft. */
async function assertActivatable(graph: FlowGraph) {
  const problems = await problemsOf(graph);
  if (problems.length) throw new BadRequestError(`Fix this before switching the flow on: ${problems.join(' ')}`, { details: { problems } });
}

export async function createFlow(input: WaFlowInput): Promise<WaFlow> {
  const sql = sqlOrThrow();
  const name = input.name?.trim();
  if (!name || name.length < 3) throw new BadRequestError('Give the flow a name of at least 3 characters.');
  const graph = graphSchema.parse(input.graph ?? { nodes: [{ id: 'start', type: 'start', position: { x: 0, y: 0 }, data: { trigger: 'MANUAL', conditions: [] } }], edges: [] }) as FlowGraph;
  const settings = flowSettingsSchema.parse(input.settings ?? {});
  if (input.active) await assertActivatable(graph);
  const [row] = await sql<FlowRow[]>`
    insert into wa_flows (name, description, active, graph, settings)
    values (${name}, ${input.description?.trim() || null}, ${!!input.active}, ${sql.json(graph as never)}, ${sql.json(settings as never)})
    returning *`;
  return getFlow(row!.id);
}

export async function updateFlow(id: string, patch: Partial<WaFlowInput>): Promise<WaFlow> {
  const sql = sqlOrThrow();
  const cur = await getFlow(id);
  const graph = patch.graph ? graphSchema.parse(patch.graph) as FlowGraph : cur.graph;
  const settings = flowSettingsSchema.parse({ ...cur.settings, ...(patch.settings ?? {}) });
  const active = patch.active ?? cur.active;
  if (active) await assertActivatable(graph);
  const name = patch.name !== undefined ? patch.name.trim() : cur.name;
  if (name.length < 3) throw new BadRequestError('Give the flow a name of at least 3 characters.');
  // A step that a live run is on must not disappear.
  if (patch.graph) {
    const ids = new Set(graph.nodes.map((n) => n.id));
    const [onGone] = await sql<{ n: number }[]>`
      select count(*)::int as n from wa_flow_runs where flow_id = ${id}::uuid and status in ('ACTIVE', 'WAITING_REPLY')
        and current_node_id is not null and current_node_id <> all(${[...ids]}::text[])`;
    if (onGone!.n) throw new ConflictError(`${onGone!.n} lead${onGone!.n > 1 ? 's are' : ' is'} on a step you removed. Stop their runs first, or keep the step.`);
  }
  await sql`
    update wa_flows set name = ${name}, description = ${patch.description !== undefined ? patch.description?.trim() || null : cur.description},
      active = ${active}, graph = ${sql.json(graph as never)}, settings = ${sql.json(settings as never)}
    where id = ${id}::uuid`;
  return getFlow(id);
}

export async function deleteFlow(id: string): Promise<void> {
  const sql = sqlOrThrow();
  const rows = await sql`delete from wa_flows where id = ${id}::uuid returning id`;
  if (!rows.length) throw new NotFoundError('Flow not found');
}

export async function flowProblemsFor(id: string): Promise<string[]> {
  const f = await getFlow(id);
  return problemsOf(f.graph);
}

/** Starts the flow for leads by hand. Returns how many started; the rest were already in it, opted out or at a stop stage. */
export async function startFlowFor(id: string, leadIds: string[], actor: Actor): Promise<{ started: number; skipped: number }> {
  const f = await getFlow(id);
  if (!f.active) throw new BadRequestError('Switch the flow on first.');
  let started = 0;
  const stamp = Date.now();
  for (const leadId of [...new Set(leadIds)].slice(0, 500)) {
    if (await startFlow(id, leadId, { refKey: `manual:${actor.id}:${stamp}:${leadId}` })) started++;
  }
  return { started, skipped: Math.min(leadIds.length, 500) - started };
}

export async function runSteps(runId: string): Promise<FlowStepRecord[]> {
  const sql = sqlOrThrow();
  const rows = await sql<{ id: string; node_id: string; node_type: FlowStepRecord['nodeType']; outcome: string; detail: string | null; created_at: Date }[]>`
    select id, node_id, node_type, outcome, detail, created_at from wa_flow_steps where run_id = ${runId}::uuid order by created_at, id`;
  return rows.map((r) => ({ id: r.id, nodeId: r.node_id, nodeType: r.node_type, outcome: r.outcome, detail: r.detail, createdAt: r.created_at.toISOString() }));
}

// ---- notifications -----------------------------------------------------------

export async function listNotifications(userId: string): Promise<SalesNotification[]> {
  const sql = sqlOrThrow();
  const rows = await sql<{ id: string; title: string; body: string | null; lead_id: string | null; read: boolean; created_at: Date }[]>`
    select id, title, body, lead_id, read, created_at from crm_notifications where user_id = ${userId}::uuid order by created_at desc limit 100`;
  return rows.map((n) => ({ id: n.id, title: n.title, body: n.body, leadId: n.lead_id, read: n.read, createdAt: n.created_at.toISOString() }));
}

export async function markNotificationsRead(userId: string, ids: string[] | 'all'): Promise<void> {
  const sql = sqlOrThrow();
  if (ids === 'all') await sql`update crm_notifications set read = true where user_id = ${userId}::uuid and not read`;
  else await sql`update crm_notifications set read = true where user_id = ${userId}::uuid and id = any(${ids}::uuid[])`;
}
