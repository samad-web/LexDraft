/**
 * "People on this case" (migration 0144) and the two visibility controls:
 * the Private switch on a case and the firm setting "Advocates see only
 * their own cases". See case-access.ts for the rule itself.
 *
 * Every function here is called only after the route has confirmed the
 * caller can see the case (casesRouter's :id guard), so a hidden case is a
 * 404 before it gets here.
 */

import { db } from '../db/client';
import { NotFoundError, ForbiddenError, UnprocessableEntityError } from '../lib/errors';
import { userCan } from './permissions.service';
import { canSeeCase } from './case-access';

export type OnCaseAs = 'lead' | 'collaborator' | 'observer' | 'creator' | 'task';

export interface CasePerson {
  userId: string;
  name: string;
  email: string;
  /** Firm role (Associate, Firm Admin ...). */
  role: string;
  onCaseAs: OnCaseAs;
  /** False for the lead (hand the case over instead) and for whoever added
   *  the case or holds a task on it (they stay on it through that). */
  removable: boolean;
}

export interface CasePeople {
  caseId: string;
  isPrivate: boolean;
  /** The caller may add / remove people (an admin or a lead of the case). */
  canManage: boolean;
  /** The caller may switch Private (feature matter.private). */
  canSetPrivate: boolean;
  people: CasePerson[];
}

const RANK: Record<OnCaseAs, number> = { lead: 0, collaborator: 1, observer: 2, creator: 3, task: 4 };

async function isLead(caseId: string, userId: string): Promise<boolean> {
  const sql = db();
  if (!sql) return false;
  const rows = await sql`
    select 1 from case_assignments
    where case_id = ${caseId}::uuid and user_id = ${userId}::uuid and role_on_case = 'lead'
    limit 1`;
  return rows.length > 0;
}

async function requireVisible(caseId: string, firmId: string | null): Promise<string> {
  if (!firmId || !(await canSeeCase(caseId, firmId))) throw new NotFoundError('Case not found');
  return firmId;
}

export const casePeopleService = {
  async canManage(caseId: string, actorId: string): Promise<boolean> {
    if (await userCan(actorId, 'matter.private')) return true;
    return isLead(caseId, actorId);
  },

  async list(caseId: string, firmId: string | null, actorId: string): Promise<CasePeople> {
    const fid = await requireVisible(caseId, firmId);
    const sql = db()!;
    const [c] = await sql<{ is_private: boolean }[]>`
      select is_private from cases where id = ${caseId}::uuid and firm_id = ${fid}::uuid`;
    const rows = await sql<Array<{ user_id: string; name: string; email: string; role: string; as: OnCaseAs }>>`
      select u.id as user_id, u.name, u.email, coalesce(u.role, '') as role, ca.role_on_case as as
        from case_assignments ca join users u on u.id = ca.user_id
       where ca.case_id = ${caseId}::uuid and u.firm_id = ${fid}::uuid
      union all
      select u.id, u.name, u.email, coalesce(u.role, ''), 'creator'
        from cases c join users u on u.id = c.created_by_user_id
       where c.id = ${caseId}::uuid and u.firm_id = ${fid}::uuid
      union all
      -- task assignees that the rule counts (case-access.ts)
      select distinct u.id, u.name, u.email, coalesce(u.role, ''), 'task'
        from tasks t
        join cases c on c.id = t.case_id
        join users u on u.id = t.assignee_user_id and u.firm_id = c.firm_id
        join users tc on tc.id = t.created_by_user_id and tc.firm_id = c.firm_id
       where t.case_id = ${caseId}::uuid
         and t.created_by_user_id <> t.assignee_user_id
         and (tc.id = c.created_by_user_id
              or exists (select 1 from case_assignments ca_t where ca_t.case_id = c.id and ca_t.user_id = tc.id)
              or (not c.is_private and user_is_case_admin(tc.id)))`;
    // One entry per person, their strongest link first.
    const byUser = new Map<string, CasePerson>();
    for (const r of rows.sort((a, b) => RANK[a.as] - RANK[b.as])) {
      if (byUser.has(r.user_id)) continue;
      byUser.set(r.user_id, {
        userId: r.user_id, name: r.name, email: r.email, role: r.role, onCaseAs: r.as,
        removable: r.as === 'collaborator' || r.as === 'observer',
      });
    }
    const [canManage, canSetPrivate] = await Promise.all([
      this.canManage(caseId, actorId),
      userCan(actorId, 'matter.private'),
    ]);
    return {
      caseId,
      isPrivate: c?.is_private ?? false,
      canManage,
      canSetPrivate,
      people: [...byUser.values()],
    };
  },

  async add(caseId: string, firmId: string | null, targetUserId: string, actorId: string): Promise<CasePeople> {
    const fid = await requireVisible(caseId, firmId);
    if (!(await this.canManage(caseId, actorId))) {
      throw new ForbiddenError('Only a firm admin or the lead on this case can add people to it');
    }
    const sql = db()!;
    const added = await sql`
      insert into case_assignments (case_id, user_id, role_on_case)
      select ${caseId}::uuid, u.id, 'collaborator' from users u
       where u.id = ${targetUserId}::uuid and u.firm_id = ${fid}::uuid and u.status = 'active'
      on conflict (case_id, user_id) do nothing
      returning user_id`;
    if (added.length === 0) {
      const [member] = await sql`
        select 1 from users where id = ${targetUserId}::uuid and firm_id = ${fid}::uuid and status = 'active'`;
      if (!member) throw new UnprocessableEntityError('That person is not an active member of your firm');
    }
    return this.list(caseId, fid, actorId);
  },

  async remove(caseId: string, firmId: string | null, targetUserId: string, actorId: string): Promise<CasePeople> {
    const fid = await requireVisible(caseId, firmId);
    if (!(await this.canManage(caseId, actorId))) {
      throw new ForbiddenError('Only a firm admin or the lead on this case can remove people from it');
    }
    const sql = db()!;
    const [row] = await sql<{ role_on_case: string }[]>`
      select role_on_case from case_assignments
      where case_id = ${caseId}::uuid and user_id = ${targetUserId}::uuid`;
    if (row?.role_on_case === 'lead') {
      throw new UnprocessableEntityError('Hand the case to another lead before removing this person', { code: 'is_lead' });
    }
    await sql`
      delete from case_assignments
      where case_id = ${caseId}::uuid and user_id = ${targetUserId}::uuid and role_on_case <> 'lead'`;
    return this.list(caseId, fid, actorId);
  },

  /** Switch Private. The admin who makes a case private stays on it. */
  async setPrivate(caseId: string, firmId: string | null, isPrivate: boolean, actorId: string): Promise<CasePeople> {
    const fid = await requireVisible(caseId, firmId);
    if (!(await userCan(actorId, 'matter.private'))) {
      throw new ForbiddenError('Only a firm admin can make a case private');
    }
    const sql = db()!;
    await sql.begin(async (tx) => {
      if (isPrivate) {
        await tx`
          insert into case_assignments (case_id, user_id, role_on_case)
          select ${caseId}::uuid, ${actorId}::uuid, 'collaborator'
           where not exists (select 1 from cases
                              where id = ${caseId}::uuid and created_by_user_id = ${actorId}::uuid)
          on conflict (case_id, user_id) do nothing`;
      }
      await tx`update cases set is_private = ${isPrivate} where id = ${caseId}::uuid and firm_id = ${fid}::uuid`;
    });
    return this.list(caseId, fid, actorId);
  },
};

// ---- firm setting: "Advocates see only their own cases" ------------------------

export const caseVisibilitySettings = {
  async get(firmId: string | null): Promise<{ ownCasesOnly: boolean }> {
    if (!firmId) return { ownCasesOnly: false };
    const sql = db();
    if (!sql) return { ownCasesOnly: false };
    const [row] = await sql<{ own_cases_only: boolean }[]>`
      select own_cases_only from firms where id = ${firmId}::uuid`;
    return { ownCasesOnly: row?.own_cases_only ?? false };
  },

  async set(firmId: string | null, ownCasesOnly: boolean): Promise<{ ownCasesOnly: boolean }> {
    if (!firmId) throw new UnprocessableEntityError('No firm attached');
    const sql = db();
    if (!sql) throw new UnprocessableEntityError('Database not configured');
    await sql`update firms set own_cases_only = ${ownCasesOnly} where id = ${firmId}::uuid`;
    return { ownCasesOnly };
  },
};
