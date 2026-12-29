/**
 * "Contacted" means a person at DifAi reached the lead (admin-accuracy.md).
 * One rule, used by the response-time figure, the "Leads nobody has
 * contacted" bucket, the leads list filter (?contact=none) and the call list.
 * Migration 0162 repaired crm_leads.last_contact_at with the same rule (as
 * plain SQL, it cannot import this file: keep the two in step).
 *
 *   person contact = a CALL whose outcome reached them (not "No answer",
 *   "Busy / cut the call" or "Wrong number"), or a MESSAGE sent by a user, or
 *   "WhatsApp sent from a phone…" (incl. flow manual steps).
 *
 *   not contacted = an OPEN lead (any open stage, PLAN_CHOSEN included: not
 *   Paid, Lost or Disqualified), created more than 24 hours ago, with no
 *   person contact (last_contact_at is null), whose firm has no free account
 *   running (FREE_NOW: DifAi gave them the account, so they are treated like
 *   converted, fix round 3).
 */
import type { PendingQuery, Row } from 'postgres';
import type { db } from '../../db/client';
import { CALL_OUTCOMES } from './follow-up';
import { CLOSED_STAGES } from './stages';
import { FREE_NOW } from '../paid-now';

type Sql = NonNullable<ReturnType<typeof db>>;
type Frag = PendingQuery<Row[]>;

/** Timeline titles of the calls that did not reach the person ("Call: No answer", …). */
export const NO_CONTACT_CALL_TITLES = Object.values(CALL_OUTCOMES).filter((o) => !o.contact).map((o) => `Call: ${o.label}`);

/** SQL boolean on a crm_activities row (alias, e.g. 'a'): a person at DifAi reached the lead. */
export function personContactActivity(sql: Sql, alias = 'a'): Frag {
  const a = sql(alias);
  return sql`((${a}.type = 'CALL' and ${a}.title <> all(${NO_CONTACT_CALL_TITLES}::text[]))
    or (${a}.type = 'MESSAGE' and (${a}.user_id is not null or ${a}.title like 'WhatsApp sent from a phone%')))`;
}

/** SQL boolean on crm_leads (alias, e.g. 'l'): the lead's firm (crm_leads.firm_id, or the
 *  firm of its user) has a free account running now (FREE_NOW). Such people are treated like
 *  converted: not in "Leads nobody has contacted", the follow-ups due or the call list. */
export function leadHasFreeAccount(sql: Sql, alias = 'l'): Frag {
  const a = sql(alias);
  // FREE_NOW is written on `firms f`: the subquery names its firm f (it only reads the lead from outside).
  return sql`coalesce(exists (select 1 from firms f
    where (f.id = ${a}.firm_id or f.id = (select lfu.firm_id from users lfu where lfu.id = ${a}.user_id))
      and ${sql.unsafe(FREE_NOW)}), false)`;
}

/** SQL boolean on crm_leads (alias, e.g. 'l'): open, more than 24 hours old, never contacted by a person,
 *  and no free account running (leadHasFreeAccount). */
export function leadNotContacted(sql: Sql, alias = 'l'): Frag {
  const a = sql(alias);
  return sql`(${a}.stage <> all(${CLOSED_STAGES}::text[]) and ${a}.created_at < now() - interval '24 hours'
    and ${a}.last_contact_at is null and not ${leadHasFreeAccount(sql, alias)})`;
}

/** The same rule in code (unit tests, rows already read). */
export function isLeadNotContacted(l: { stage: string; createdAt: string | Date; lastContactAt: string | Date | null; freeAccount?: boolean | null },
  now = new Date()): boolean {
  return !(CLOSED_STAGES as string[]).includes(l.stage) && l.lastContactAt == null && !l.freeAccount
    && new Date(l.createdAt).getTime() < now.getTime() - 24 * 3600_000;
}
