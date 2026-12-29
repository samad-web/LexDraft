/**
 * Admin side of sales (sales-pipeline.md): automation rules, message
 * templates, WhatsApp flows, settings and meta. Superadmin only (routes check).
 */
import type {
  AutomationRule, FlowGraph, FlowSettings, FlowStepRecord, SalesMeta, SalesNotification, SalesSettings, SalesTemplate,
  SalesTemplateInput, WaFlow, WaFlowInput, WasiTemplateInfo,
} from '@lexdraft/types';
import { BadRequestError, ConflictError, NotFoundError } from '../../lib/errors';
import { ACCOUNT_TYPES, ACTION_LABELS, CONDITION_FIELDS, SOURCES, TEMPERATURES, TEMPLATE_VARIABLES, TRIGGERS, TRIGGER_KEYS, unknownVariables } from '../../lib/sales/rules';
import { BOARD_STAGES, STAGES, STAGE_KEYS } from '../../lib/sales/stages';
import { flowProblems, flowSettingsSchema, graphSchema, ruleSchema } from '../../lib/sales/schema';
import { normalizePhone } from '../phone-otp.service';
import { whatsappService } from '../whatsapp.service';
import { CHANNEL_LABELS, CHANNELS } from '../../lib/traffic-channel';
import { CALL_OUTCOMES } from '../../lib/sales/follow-up';
import { sqlOrThrow } from './leads.repo';
import { toRuleDto, type RuleRow } from './engine';
import { clearWasiCache, readSettings, sendTest, writeSettings } from './messaging';
import { startFlow } from './flows.engine';

type Actor = { id: string; email: string };

export async function meta(): Promise<SalesMeta> {
  const sql = sqlOrThrow();
  const team = await sql<{ id: string; name: string; email: string }[]>`select id, name, email from users where is_superadmin and status = 'active' order by name`;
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
    where stage not in ('WON', 'LOST', 'DISQUALIFIED') and coalesce(last_contact_at, created_at) < ${cutoff}`;
  return n!.n;
}

export async function deleteRule(id: string): Promise<void> {
  const sql = sqlOrThrow();
  const rows = await sql`delete from automation_rules where id = ${id}::uuid returning id`;
  if (!rows.length) throw new NotFoundError('Automation not found');
}

// ---- templates -----------------------------------------------------------------

interface TemplateRow { id: string; key: string; name: string; body: string; wasi_template: string | null; active: boolean; updated_at: Date }
const toTemplate = (t: TemplateRow): SalesTemplate => ({ id: t.id, key: t.key, name: t.name, body: t.body, wasiTemplate: t.wasi_template, active: t.active, updatedAt: t.updated_at.toISOString() });

function checkTemplate(t: Partial<SalesTemplateInput>) {
  if (t.key !== undefined && !/^[a-z0-9_]{1,60}$/.test(t.key)) throw new BadRequestError('The key uses lower-case letters, numbers and _ only.');
  if (t.body !== undefined) {
    if (!t.body.trim()) throw new BadRequestError('Write the message first.');
    if (t.body.length > 1024) throw new BadRequestError('WhatsApp allows 1,024 characters at most.');
    const bad = unknownVariables(t.body);
    if (bad.length) throw new BadRequestError(`Unknown variable ${bad.map((b) => `{{${b}}}`).join(', ')}.`);
  }
  if (t.wasiTemplate && !/^[a-z0-9_]{1,100}$/.test(t.wasiTemplate.trim().toLowerCase())) throw new BadRequestError('Wasi template names use lower-case letters, numbers and _ only.');
}

export async function listTemplates(): Promise<SalesTemplate[]> {
  const sql = sqlOrThrow();
  return (await sql<TemplateRow[]>`select * from crm_message_templates order by name`).map(toTemplate);
}

export async function createTemplate(input: SalesTemplateInput): Promise<SalesTemplate> {
  const sql = sqlOrThrow();
  checkTemplate(input);
  const [row] = await sql<TemplateRow[]>`
    insert into crm_message_templates (key, name, body, wasi_template, active)
    values (${input.key}, ${input.name.trim()}, ${input.body.trim()}, ${input.wasiTemplate?.trim().toLowerCase() || null}, ${input.active ?? true})
    on conflict (key) do nothing returning *`;
  if (!row) throw new ConflictError('A template with this key already exists.');
  return toTemplate(row);
}

export async function updateTemplate(id: string, patch: Partial<Omit<SalesTemplateInput, 'key'>>): Promise<SalesTemplate> {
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
      active = ${has('active') ? !!patch.active : cur.active}
    where id = ${id}::uuid returning *`;
  clearWasiCache();
  return toTemplate(row!);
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

export async function updateSettings(patch: { sendMode?: 'simulated' | 'live' }, actor: Actor): Promise<SalesSettings> {
  const cur = await readSettings();
  const next = { ...cur };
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

/** A flow is checked when it is switched on, not while it is a draft. */
async function assertActivatable(graph: FlowGraph) {
  const problems = flowProblems(graph, await activeTemplateKeys());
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
  return flowProblems(f.graph, await activeTemplateKeys());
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
