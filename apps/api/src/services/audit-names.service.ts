// Names for the admin audit log (admin UX review 2026-12-29): the page showed
// `firm · 306bf575` and raw emails. This looks up the firm / user / template
// names behind the ids in one query per kind, so the page can say
// "Nair & Associates" and "Owner Review" instead.
import type { AuditLogEntry } from '@lexdraft/types';
import { db } from '../db/client';

export interface AuditNameLookup {
  /** firm id → firm name */
  firms: Map<string, string>;
  /** user id → { name, firm name } */
  users: Map<string, { name: string; firmName: string | null }>;
  /** template id → template name */
  templates: Map<string, string>;
  /** demo booking id → { the booker's name, their firm name } (fix round 3: showed "no longer exists") */
  demos?: Map<string, { name: string; firmName: string | null }>;
  /** sales lead id → lead name */
  leads?: Map<string, string>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Sales audit actions whose target id is a lead (fix round 4). Since then they are written with
 *  target type 'lead'; flow / rule / template / run / settings rows stay 'platform'. */
export const SALES_LEAD_ACTIONS: ReadonlySet<string> = new Set([
  'sales.lead.create', 'sales.lead.update', 'sales.lead.delete', 'sales.stage', 'sales.message.send', 'sales.phone.reveal',
  // Review round 5: a call logged on the lead.
  'sales.contact.log',
]);
export const salesAuditTargetType = (action: string): 'lead' | 'platform' => (SALES_LEAD_ACTIONS.has(action) ? 'lead' : 'platform');

/** Rows written before fix round 4: every sales row had target type 'platform', a lead's id
 *  as the target for lead actions. Their uuid is looked up against crm_leads (no match = no name). */
const isLegacySalesRow = (e: AuditLogEntry) => e.targetType === 'platform' && typeof e.action === 'string' && e.action.startsWith('sales.');

/** The ids to look up, by kind (only well-formed uuids). */
export function auditIdsToResolve(entries: AuditLogEntry[]): { firmIds: string[]; userIds: string[]; templateIds: string[]; demoIds: string[]; leadIds: string[] } {
  const firm = new Set<string>(), user = new Set<string>(), template = new Set<string>(), demo = new Set<string>(), lead = new Set<string>();
  for (const e of entries) {
    if (e.actorUserId && UUID.test(e.actorUserId)) user.add(e.actorUserId);
    if (!e.targetId || !UUID.test(e.targetId)) continue;
    if (e.targetType === 'firm') firm.add(e.targetId);
    else if (e.targetType === 'user') user.add(e.targetId);
    else if (e.targetType === 'template') template.add(e.targetId);
    else if (e.targetType === 'demo_request') demo.add(e.targetId);
    else if (e.targetType === 'lead' || isLegacySalesRow(e)) lead.add(e.targetId);
  }
  return { firmIds: [...firm], userIds: [...user], templateIds: [...template], demoIds: [...demo], leadIds: [...lead] };
}

/** Adds targetName / targetFirmName / actorName from the lookup. Pure. */
export function applyAuditNames(entries: AuditLogEntry[], lookup: AuditNameLookup): AuditLogEntry[] {
  return entries.map((e) => {
    let targetName: string | null = null;
    let targetFirmName: string | null = null;
    if (e.targetId) {
      if (e.targetType === 'firm') targetName = lookup.firms.get(e.targetId) ?? null;
      else if (e.targetType === 'user') {
        const u = lookup.users.get(e.targetId);
        targetName = u?.name ?? null;
        targetFirmName = u?.firmName ?? null;
      } else if (e.targetType === 'template') targetName = lookup.templates.get(e.targetId) ?? null;
      else if (e.targetType === 'demo_request') {
        const d = lookup.demos?.get(e.targetId);
        targetName = d?.name ?? null;
        targetFirmName = d?.firmName ?? null;
      } else if (e.targetType === 'lead' || isLegacySalesRow(e)) targetName = lookup.leads?.get(e.targetId) ?? null;
    }
    // A deleted firm/user has no row any more: fall back to a name the
    // payload carried (most admin writes include it).
    if (!targetName && e.payload) {
      const p = e.payload as Record<string, unknown>;
      const fromPayload = [p.firmName, p.firm, p.name, p.userName, p.email].find((v) => typeof v === 'string' && v.trim());
      if (typeof fromPayload === 'string') targetName = fromPayload.trim();
    }
    const actorName = e.actorUserId ? lookup.users.get(e.actorUserId)?.name ?? null : null;
    return { ...e, targetName, targetFirmName, actorName };
  });
}

/** The "name" an audit payload saved. Payloads may be stored as JSON text inside jsonb. */
export function savedName(payload: unknown): string | null {
  let p: unknown = payload;
  if (typeof p === 'string') { try { p = JSON.parse(p); } catch { return null; } }
  if (!p || typeof p !== 'object') return null;
  const n = (p as Record<string, unknown>).name;
  return typeof n === 'string' && n.trim() ? n.trim() : null;
}

export const auditNamesService = {
  /** Same entries with names added. Without a database, returns them as-is. */
  async decorate(entries: AuditLogEntry[]): Promise<AuditLogEntry[]> {
    const sql = db();
    if (!sql || entries.length === 0) return entries;
    const { firmIds, userIds, templateIds, demoIds, leadIds } = auditIdsToResolve(entries);
    const [firms, users, templates, demos, leads, savedLeads] = await Promise.all([
      firmIds.length
        ? sql<{ id: string; name: string }[]>`select id::text as id, name from firms where id = any(${firmIds}::uuid[])`
        : Promise.resolve([]),
      userIds.length
        ? sql<{ id: string; name: string; firm_name: string | null }[]>`
            select u.id::text as id, coalesce(nullif(u.name, ''), u.email) as name, f.name as firm_name
            from users u left join firms f on f.id = u.firm_id
            where u.id = any(${userIds}::uuid[])`
        : Promise.resolve([]),
      templateIds.length
        ? sql<{ id: string; name: string }[]>`select id::text as id, name from document_templates where id = any(${templateIds}::uuid[])`
        : Promise.resolve([]),
      demoIds.length
        ? sql<{ id: string; name: string; firm_name: string | null }[]>`
            select id::text as id, coalesce(nullif(name, ''), email) as name, firm_name from demo_requests where id = any(${demoIds}::uuid[])`
        : Promise.resolve([]),
      leadIds.length
        ? sql<{ id: string; name: string }[]>`select id::text as id, name from crm_leads where id = any(${leadIds}::uuid[])`
        : Promise.resolve([]),
      // A deleted lead: the name its "added" / "deleted" audit row saved, so its other rows
      // (stage, edit, message) stay readable too.
      leadIds.length
        ? sql<{ id: string; payload: unknown }[]>`
            select target_id::text as id, payload from audit_log
            where target_id = any(${leadIds}::uuid[]) and action in ('sales.lead.delete', 'sales.lead.create')
            order by created_at desc`
        : Promise.resolve([]),
    ]);
    const savedLeadNames = new Map<string, string>();
    for (const r of savedLeads) {
      const name = savedName(r.payload);
      if (name && !savedLeadNames.has(r.id)) savedLeadNames.set(r.id, name);
    }
    return applyAuditNames(entries, {
      firms: new Map(firms.map((r) => [r.id, r.name])),
      users: new Map(users.map((r) => [r.id, { name: r.name, firmName: r.firm_name }])),
      templates: new Map(templates.map((r) => [r.id, r.name])),
      demos: new Map(demos.map((r) => [r.id, { name: r.name, firmName: r.firm_name }])),
      leads: new Map([...savedLeadNames, ...leads.map((r) => [r.id, r.name] as [string, string])]),
    });
  },
};
