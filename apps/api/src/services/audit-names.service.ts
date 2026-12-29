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
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The ids to look up, by kind (only well-formed uuids). */
export function auditIdsToResolve(entries: AuditLogEntry[]): { firmIds: string[]; userIds: string[]; templateIds: string[] } {
  const firm = new Set<string>(), user = new Set<string>(), template = new Set<string>();
  for (const e of entries) {
    if (e.actorUserId && UUID.test(e.actorUserId)) user.add(e.actorUserId);
    if (!e.targetId || !UUID.test(e.targetId)) continue;
    if (e.targetType === 'firm') firm.add(e.targetId);
    else if (e.targetType === 'user') user.add(e.targetId);
    else if (e.targetType === 'template') template.add(e.targetId);
  }
  return { firmIds: [...firm], userIds: [...user], templateIds: [...template] };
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

export const auditNamesService = {
  /** Same entries with names added. Without a database, returns them as-is. */
  async decorate(entries: AuditLogEntry[]): Promise<AuditLogEntry[]> {
    const sql = db();
    if (!sql || entries.length === 0) return entries;
    const { firmIds, userIds, templateIds } = auditIdsToResolve(entries);
    const [firms, users, templates] = await Promise.all([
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
    ]);
    return applyAuditNames(entries, {
      firms: new Map(firms.map((r) => [r.id, r.name])),
      users: new Map(users.map((r) => [r.id, { name: r.name, firmName: r.firm_name }])),
      templates: new Map(templates.map((r) => [r.id, r.name])),
    });
  },
};
