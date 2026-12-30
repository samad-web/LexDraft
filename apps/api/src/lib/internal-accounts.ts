/**
 * One rule for "internal / test" accounts, used by every admin count
 * (build-docs/features/admin-accuracy.md). Internal accounts are left out of
 * sign-ups, leads, demos, payments, revenue, activity and the call lists.
 *
 * An account is internal when ANY of these is true:
 *   - the user is a superadmin, or the firm has a superadmin member;
 *   - the user is DifAi sales staff (users.sales_role 'rep' / 'manager',
 *     migration 0170; they have no firm);
 *   - an email is on BILLING_TEST_EMAILS or SIGNUP_TEST_EMAILS (any member of the firm);
 *   - a phone is on SIGNUP_TEST_PHONES (any member of the firm; compared on the last 10 digits);
 *   - firms.is_demo (sample / demo firms);
 *   - firms.internal (marked by hand on the firm page, migration 0162);
 *   - an email at a DifAi company domain (difai.in, sirahdigital.in, also
 *     sub-addresses such as qa-test+1@difai.in): COMPANY_DOMAINS.
 *
 * Leads (crm_leads.internal) and demo bookings (demo_requests.internal) can be
 * marked by hand too (migration 0162): internalLead / internalDemo.
 *
 * Complimentary (free, given by DifAi) firms are NOT internal: they are real
 * users. They stay in user / activity counts. Accounts DifAi made itself are
 * left out of "sign-ups" (lib/signups createdByDifai); a person who signed up
 * themselves and got a free account later is still a sign-up.
 *
 * Every fragment is wrapped in coalesce(..., false) so `not <fragment>` is
 * never null (a null would silently drop the row from a where clause).
 */
import type { PendingQuery, Row } from 'postgres';
import { db } from '../db/client';
import { env } from '../env';
import { PAID_NOW } from './paid-now';

type Sql = NonNullable<ReturnType<typeof db>>;
type Frag = PendingQuery<Row[]>;

export interface InternalLists {
  /** Lower-case emails from BILLING_TEST_EMAILS + SIGNUP_TEST_EMAILS. */
  emails: string[];
  /** Last 10 digits of each SIGNUP_TEST_PHONES number. */
  phones: string[];
}

/** Read at call time so a changed env (tests, a restart) is picked up. */
export function internalLists(): InternalLists {
  const emails = [...new Set([...env.razorpay.testEmails, ...env.signupTestEmails].map((e) => e.trim().toLowerCase()).filter(Boolean))];
  const phones = [...new Set(env.signupTestPhones.map(last10).filter((d) => d.length === 10))];
  return { emails, phones };
}

export function last10(phone: string | null | undefined): string {
  return (phone ?? '').replace(/\D/g, '').slice(-10);
}

/** DifAi's own email domains: an address there is a company (internal / test) address. */
export const COMPANY_DOMAINS = ['difai.in', 'sirahdigital.in'] as const;
const COMPANY_RE = new RegExp(`@([a-z0-9-]+\\.)*(${COMPANY_DOMAINS.map((d) => d.replace(/\./g, '\\.')).join('|')})$`);

/** An email at a DifAi company domain (code mirror of companyEmail()). */
export function isCompanyEmail(email: string | null | undefined): boolean {
  return COMPANY_RE.test((email ?? '').trim().toLowerCase());
}

/** SQL boolean: the email expression is at a DifAi company domain. */
export function companyEmail(sql: Sql, expr: Frag) {
  return sql`(lower(coalesce(${expr}, '')) ~ ${COMPANY_RE.source})`;
}

/** SQL: the last 10 digits of a phone column / expression. */
const digits10 = (sql: Sql, expr: Frag) => sql`right(regexp_replace(coalesce(${expr}, ''), '[^0-9]', '', 'g'), 10)`;

/** The person themself matches (superadmin, test email or test phone); no firm check. */
function personMatch(sql: Sql, alias: string, l: InternalLists) {
  const a = sql(alias);
  return sql`(coalesce(${a}.is_superadmin, false) or ${a}.sales_role is not null
    or lower(coalesce(${a}.email, '')) = any(${l.emails}::text[])
    or ${companyEmail(sql, sql`${a}.email`)}
    or ${digits10(sql, sql`${a}.phone`)} = any(${l.phones}::text[]))`;
}

/** SQL boolean: the firm (alias, e.g. 'f') is internal. */
export function internalFirm(sql: Sql, alias = 'f', l = internalLists()) {
  const a = sql(alias);
  return sql`coalesce((coalesce(${a}.internal, false) or coalesce(${a}.is_demo, false)
    or exists (select 1 from users ifm where ifm.firm_id = ${a}.id and ${personMatch(sql, 'ifm', l)})), false)`;
}

/** SQL boolean: the user (alias, e.g. 'u') is internal, themself or through their firm. */
export function internalUser(sql: Sql, alias = 'u', l = internalLists()) {
  const a = sql(alias);
  return sql`coalesce((${personMatch(sql, alias, l)}
    or exists (select 1 from firms iuf where iuf.id = ${a}.firm_id and ${internalFirm(sql, 'iuf', l)})), false)`;
}

/** SQL boolean: an email / phone (e.g. a demo request) belongs to the test lists, a company address or an internal user. */
export function internalContact(sql: Sql, emailExpr: Frag, phoneExpr: Frag | null, l = internalLists()) {
  const phone = phoneExpr ? sql`or (${digits10(sql, phoneExpr)} <> '' and ${digits10(sql, phoneExpr)} = any(${l.phones}::text[]))` : sql``;
  return sql`coalesce((lower(coalesce(${emailExpr}, '')) = any(${l.emails}::text[]) ${phone}
    or ${companyEmail(sql, emailExpr)}
    or exists (select 1 from users icu where ${emailExpr} is not null and lower(icu.email) = lower(${emailExpr})
               and ${internalUser(sql, 'icu', l)})), false)`;
}

/** SQL boolean: a demo booking (alias, e.g. 'd') marked internal by hand, or its email / phone is internal (internalContact). */
export function internalDemo(sql: Sql, alias = 'd', l = internalLists()) {
  const a = sql(alias);
  return sql`coalesce((coalesce(${a}.internal, false) or ${internalContact(sql, sql`${a}.email`, sql`${a}.phone`, l)}), false)`;
}

/** SQL boolean: a sales lead (alias, e.g. 'l') marked internal by hand (crm_leads.internal), linked to an
 *  internal user or firm, on the test lists or at a company address itself, or booked through an internal demo. */
export function internalLead(sql: Sql, alias = 'l', l = internalLists()) {
  const a = sql(alias);
  return sql`coalesce((
    coalesce(${a}.internal, false)
    or exists (select 1 from users ilu where ilu.id = ${a}.user_id and ${internalUser(sql, 'ilu', l)})
    or exists (select 1 from firms ilf where ilf.id = ${a}.firm_id and ${internalFirm(sql, 'ilf', l)})
    or lower(coalesce(${a}.email, '')) = any(${l.emails}::text[])
    or ${companyEmail(sql, sql`${a}.email`)}
    or ${digits10(sql, sql`${a}.phone`)} = any(${l.phones}::text[])
    or exists (select 1 from demo_requests ild where ild.id = ${a}.demo_request_id
               and (coalesce(ild.internal, false) or lower(ild.email) = any(${l.emails}::text[]) or ${companyEmail(sql, sql`ild.email`)}))), false)`;
}

/** SQL text: why a lead counts as internal ('marked' | 'account' | 'company_email' | 'test_list' | 'demo'), null when it is not. */
export function internalLeadReason(sql: Sql, alias = 'l', l = internalLists()) {
  const a = sql(alias);
  return sql`case
    when coalesce(${a}.internal, false) then 'marked'
    when exists (select 1 from users ilu where ilu.id = ${a}.user_id and ${internalUser(sql, 'ilu', l)})
      or exists (select 1 from firms ilf where ilf.id = ${a}.firm_id and ${internalFirm(sql, 'ilf', l)}) then 'account'
    when ${companyEmail(sql, sql`${a}.email`)} then 'company_email'
    when lower(coalesce(${a}.email, '')) = any(${l.emails}::text[]) or ${digits10(sql, sql`${a}.phone`)} = any(${l.phones}::text[]) then 'test_list'
    when exists (select 1 from demo_requests ild where ild.id = ${a}.demo_request_id
               and (coalesce(ild.internal, false) or lower(ild.email) = any(${l.emails}::text[]) or ${companyEmail(sql, sql`ild.email`)})) then 'demo'
    else null end`;
}

/** SQL text: why a demo booking counts as internal ('marked' | 'company_email' | 'test_list' | 'account'), null when it is not. */
export function internalDemoReason(sql: Sql, alias = 'd', l = internalLists()) {
  const a = sql(alias);
  return sql`case
    when coalesce(${a}.internal, false) then 'marked'
    when ${companyEmail(sql, sql`${a}.email`)} then 'company_email'
    when lower(coalesce(${a}.email, '')) = any(${l.emails}::text[])
      or (${digits10(sql, sql`${a}.phone`)} <> '' and ${digits10(sql, sql`${a}.phone`)} = any(${l.phones}::text[])) then 'test_list'
    when ${internalContact(sql, sql`${a}.email`, sql`${a}.phone`, l)} then 'account'
    else null end`;
}

/** SQL text: why a user counts as internal ('superadmin' | 'sales_team' | 'company_email' | 'test_list' | 'firm'), null when not. */
export function internalUserReason(sql: Sql, alias = 'u', l = internalLists()) {
  const a = sql(alias);
  return sql`case
    when coalesce(${a}.is_superadmin, false) then 'superadmin'
    when ${a}.sales_role is not null then 'sales_team'
    when ${companyEmail(sql, sql`${a}.email`)} then 'company_email'
    when lower(coalesce(${a}.email, '')) = any(${l.emails}::text[]) or ${digits10(sql, sql`${a}.phone`)} = any(${l.phones}::text[]) then 'test_list'
    when exists (select 1 from firms iuf where iuf.id = ${a}.firm_id and ${internalFirm(sql, 'iuf', l)}) then 'firm'
    else null end`;
}

/** SQL text: why the firm counts as internal ('marked' | 'demo' | 'superadmin' | 'test_list'), null when it is not. */
export function internalFirmReason(sql: Sql, alias = 'f', l = internalLists()) {
  const a = sql(alias);
  return sql`case
    when coalesce(${a}.internal, false) then 'marked'
    when coalesce(${a}.is_demo, false) then 'demo'
    when exists (select 1 from users irs where irs.firm_id = ${a}.id and coalesce(irs.is_superadmin, false)) then 'superadmin'
    when exists (select 1 from users irt where irt.firm_id = ${a}.id and ${personMatch(sql, 'irt', l)}) then 'test_list'
    else null end`;
}

/** PAID_NOW (paid and running) for a real customer: internal firms left out. On `firms f`. */
export function paidNowReal(sql: Sql, l = internalLists()) {
  return sql`(${sql.unsafe(PAID_NOW)}) and not ${internalFirm(sql, 'f', l)}`;
}

/** Billing event kinds that are a payment for a plan. */
export const PLAN_PAID_KINDS = ['subscription_active', 'renewed', 'plan_changed'] as const;

/** SQL boolean on billing_events (alias, e.g. 'e'): real money, not a simulated
 *  provider 'test' payment and more than ₹1 (₹1 is the live test code). A row
 *  with no amount recorded is not real money (fix round 3: it used to count). */
export function realMoney(sql: Sql, alias = 'e') {
  const a = sql(alias);
  return sql`(coalesce(${a}.provider, '') <> 'test' and coalesce(${a}.amount_paise, ${a}.amount_inr * 100, 0) > 100)`;
}

/** realMoney in code (rows already read, unit tests). */
export function isRealMoney(e: { provider: string | null; amount_paise?: number | string | null; amount_inr?: number | string | null }): boolean {
  const paise = e.amount_paise != null ? Number(e.amount_paise) : e.amount_inr != null ? Number(e.amount_inr) * 100 : 0;
  return (e.provider ?? '') !== 'test' && paise > 100;
}

/** SQL boolean on subscription_invoices (alias, e.g. 'i'): the invoice is for real
 *  money: more than ₹1 incl. GST and not for a simulated provider 'test' payment
 *  (the firm page's "Paid in total"). */
export function realInvoice(sql: Sql, alias = 'i') {
  const a = sql(alias);
  return sql`(coalesce(${a}.total_paise, 0) > 100 and not exists (select 1 from billing_events rie
    where rie.provider_ref = ${a}.razorpay_payment_id and rie.provider = 'test'))`;
}

/**
 * The one "paid" rule (analytics first payments and the funnel's "paid", the
 * Billing "Paid" chip, the weekly sign-up funnel, the call list): a plan
 * payment (PLAN_PAID_KINDS) of real money (realMoney) by a firm that is not
 * internal. On billing_events `alias` joined to firms `firmAlias`.
 */
export function realPlanPayment(sql: Sql, alias = 'e', firmAlias = 'f', l = internalLists()) {
  const a = sql(alias);
  return sql`(${a}.kind = any(${PLAN_PAID_KINDS as unknown as string[]}::text[]) and ${realMoney(sql, alias)}
    and not ${internalFirm(sql, firmAlias, l)})`;
}

// ---- the same rule in code (unit tests, and anything that already has the rows) ----

export interface InternalCheck {
  isSuperadmin?: boolean | null;
  /** DifAi sales staff (users.sales_role): always internal. */
  salesRole?: string | null;
  email?: string | null;
  phone?: string | null;
  firm?: { internal?: boolean | null; isDemo?: boolean | null; members?: Array<{ isSuperadmin?: boolean | null; email?: string | null; phone?: string | null }> } | null;
}

export function personIsInternal(p: { isSuperadmin?: boolean | null; salesRole?: string | null; email?: string | null; phone?: string | null }, l: InternalLists): boolean {
  if (p.isSuperadmin || p.salesRole) return true;
  if (p.email && l.emails.includes(p.email.trim().toLowerCase())) return true;
  if (isCompanyEmail(p.email)) return true;
  const d = last10(p.phone);
  return d.length === 10 && l.phones.includes(d);
}

/** Mirrors internalUser(): the person, or any member of their firm, or the firm's own flags. */
export function isInternalAccount(a: InternalCheck, l = internalLists()): boolean {
  if (personIsInternal(a, l)) return true;
  const f = a.firm;
  if (!f) return false;
  return !!f.internal || !!f.isDemo || (f.members ?? []).some((m) => personIsInternal(m, l));
}
