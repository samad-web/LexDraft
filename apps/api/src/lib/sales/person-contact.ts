/**
 * "Contacted" means a person at DifAi reached the lead (admin-accuracy.md).
 * One rule, used by the response-time figure, the "Leads nobody has
 * contacted" bucket, the leads list filter (?contact=none) and the call list.
 * Migration 0162 repaired crm_leads.last_contact_at with the same rule (as
 * plain SQL, it cannot import this file: keep the two in step).
 *
 *   person contact = a CALL whose outcome reached them (not "No answer",
 *   "Busy / cut the call" or "Wrong number"), or a MESSAGE sent by a user, or
 *   "WhatsApp sent from a phone…" (incl. flow manual steps), or (review round 5)
 *   a PERSON's own update: they moved the lead to Contacted or a later stage
 *   (the STAGE_CHANGE row carries their user id), or set its linked demo
 *   request to contacted, done or won (a SYSTEM row "Demo request set to …"
 *   with their user id). Automations and the system never count.
 *
 *   Stored rows are covered without a migration: the "not contacted" rule reads
 *   crm_leads.last_contact_at AND these timeline rows, so a lead a person moved
 *   on before round 5 (no last_contact_at) counts as contacted too.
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
import { CLOSED_STAGES, STAGES } from './stages';
import { FREE_NOW } from '../paid-now';

type Sql = NonNullable<ReturnType<typeof db>>;
type Frag = PendingQuery<Row[]>;

/** Timeline titles of the calls that did not reach the person ("Call: No answer", …). */
export const NO_CONTACT_CALL_TITLES = Object.values(CALL_OUTCOMES).filter((o) => !o.contact).map((o) => `Call: ${o.label}`);

/** Stages that mean "a person has reached them" when a PERSON moves the lead there (review round 5):
 *  Contacted and every later stage, Paid included. Lost / Disqualified are not contact. */
export const PERSON_CONTACT_STAGES = ['CONTACTED', 'QUALIFIED', 'DEMO_BOOKED', 'DEMO_DONE', 'PLAN_CHOSEN', 'WON'] as const;
export const isPersonContactStage = (s: string): boolean => (PERSON_CONTACT_STAGES as readonly string[]).includes(s);

/** Timeline title endings of a move into a contact stage: moveStage writes "Stage New → Contacted". */
export const CONTACT_STAGE_TITLE_PATTERNS = PERSON_CONTACT_STAGES.map((k) => `Stage % → ${STAGES[k].label}`);

/** A move back to New: "Stage Contacted → New". */
export const UNDO_TITLE_PATTERN = `Stage % → ${STAGES.NEW.label}`;

/** Linked demo request statuses a person sets that mean they reached the lead, and the timeline
 *  title written for each (pipeline.service syncDemoStatus). */
export const DEMO_CONTACT_STATUS_LABELS: Record<string, string> = { contacted: 'Contacted', demoed: 'Demo done', won: 'Won' };
export const demoContactTitle = (status: string): string | null =>
  DEMO_CONTACT_STATUS_LABELS[status] ? `Demo request set to ${DEMO_CONTACT_STATUS_LABELS[status]}` : null;
export const DEMO_CONTACT_TITLES = Object.keys(DEMO_CONTACT_STATUS_LABELS).map((k) => demoContactTitle(k)!);

/** SQL boolean on a crm_activities row (alias, e.g. 'a'): a person at DifAi reached the lead. */
export function personContactActivity(sql: Sql, alias = 'a'): Frag {
  const a = sql(alias);
  return sql`((${a}.type = 'CALL' and ${a}.title <> all(${NO_CONTACT_CALL_TITLES}::text[]))
    or (${a}.type = 'MESSAGE' and (${a}.user_id is not null or ${a}.title like 'WhatsApp sent from a phone%'))
    or (${a}.type = 'STAGE_CHANGE' and ${a}.user_id is not null and ${a}.title like any(${CONTACT_STAGE_TITLE_PATTERNS}::text[])
        -- A move undone by a person within 10 minutes (moved back to New) was a mis-click, not contact.
        -- An automatic move back to New does not cancel a real contact (round 5d).
        and not exists (select 1 from crm_activities und where und.lead_id = ${a}.lead_id and und.type = 'STAGE_CHANGE' and und.user_id is not null
                        and und.created_at > ${a}.created_at and und.created_at <= ${a}.created_at + interval '10 minutes'
                        and und.title like ${UNDO_TITLE_PATTERN}))
    or (${a}.type = 'SYSTEM' and ${a}.user_id is not null and ${a}.title = any(${DEMO_CONTACT_TITLES}::text[])))`;
}

/** The same activity rule in code (unit tests). undoneByPerson: a person moved the lead back to New
 *  within 10 minutes of this stage move (the SQL rule looks that up in the timeline). */
export function isPersonContactActivity(a: { type: string; title: string; userId: string | null; undoneByPerson?: boolean }): boolean {
  if (a.type === 'CALL') return !NO_CONTACT_CALL_TITLES.includes(a.title);
  if (a.type === 'MESSAGE') return a.userId != null || a.title.startsWith('WhatsApp sent from a phone');
  if (a.type === 'STAGE_CHANGE') return a.userId != null && !a.undoneByPerson && PERSON_CONTACT_STAGES.some((k) => a.title.startsWith('Stage ') && a.title.endsWith(` → ${STAGES[k].label}`));
  if (a.type === 'SYSTEM') return a.userId != null && DEMO_CONTACT_TITLES.includes(a.title);
  return false;
}

/** SQL boolean on crm_leads (alias, e.g. 'l'): a person has contacted the lead: last_contact_at is set,
 *  or its timeline has a person-contact row (older rows from before last_contact_at was set on a stage move). */
export function leadPersonContacted(sql: Sql, alias = 'l'): Frag {
  const a = sql(alias);
  return sql`(${a}.last_contact_at is not null or exists (select 1 from crm_activities pca
    where pca.lead_id = ${a}.id and ${personContactActivity(sql, 'pca')}))`;
}

/** SQL timestamptz on crm_leads: the last time a person contacted the lead (null = never). */
export function leadLastPersonContact(sql: Sql, alias = 'l'): Frag {
  const a = sql(alias);
  return sql`greatest(${a}.last_contact_at, (select max(plc.created_at) from crm_activities plc
    where plc.lead_id = ${a}.id and ${personContactActivity(sql, 'plc')}))`;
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

/** SQL boolean on crm_leads (alias, e.g. 'l'): open, more than 24 hours old, never contacted by a person
 *  (leadPersonContacted: no last_contact_at and no person-contact row on its timeline), and no free
 *  account running (leadHasFreeAccount). */
export function leadNotContacted(sql: Sql, alias = 'l'): Frag {
  const a = sql(alias);
  return sql`(${a}.stage <> all(${CLOSED_STAGES}::text[]) and ${a}.created_at < now() - interval '24 hours'
    and not ${leadPersonContacted(sql, alias)} and not ${leadHasFreeAccount(sql, alias)})`;
}

/** The same rule in code (unit tests, rows already read). `personContact`: the lead's timeline has a
 *  person-contact row (isPersonContactActivity). */
export function isLeadNotContacted(l: {
  stage: string; createdAt: string | Date; lastContactAt: string | Date | null; freeAccount?: boolean | null; personContact?: boolean | null;
}, now = new Date()): boolean {
  return !(CLOSED_STAGES as string[]).includes(l.stage) && l.lastContactAt == null && !l.personContact && !l.freeAccount
    && new Date(l.createdAt).getTime() < now.getTime() - 24 * 3600_000;
}
