import crypto from 'node:crypto';
import type { TransactionSql } from 'postgres';
import type { CreditBalance } from '@lexdraft/types';
import { db } from '../db/client';
import { assertAiAllowed } from '../lib/ai-pause';
import { isNotBillable } from '../lib/billable';
import type { ClientWatch } from '../lib/client-watch';
import { HttpError } from '../lib/errors';
import { FREE_PLAN_ENDS_AT } from '../lib/free-plan';
import { draftCredits, FREE_LAUNCH_CREDITS, roundUpHalf, WORDS_PER_CREDIT, type CreditAction } from '../lib/credit-costs';
import { isPaidPlan, MUNSHI_ROLES, PLANS } from '../lib/plans';
import { logger } from '../logger';
import { auditService } from './audit.service';

// =============================================================================
// AI credits (build-docs/features/ai-credits.md, migration 0108).
//
// A firm has one shared pool: this month's plan grant (created lazily, no
// cron), Brief Packs and admin grants. Spends take from the soonest-expiring
// grant first, under row locks, so two tabs can never overspend. Every spend
// has a unique ref_key: a retried charge never counts twice, and a refund
// gives back exactly what that spend took.
// Amounts move in half credits; the code works in integer halves.
// =============================================================================

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
type Tx = TransactionSql<{}>;

export interface CreditCtx { firmId: string | null; userId: string | null }

const halves = (credits: number) => Math.round(credits * 2);
const fromHalves = (h: number) => h / 2;

export class CreditsExhaustedError extends HttpError {
  constructor(details: { balance: number; needed: number; resetsAt: string | null }) {
    super(402, `This needs ${details.needed} credit${details.needed === 1 ? '' : 's'} and ${details.balance} ${details.balance === 1 ? 'is' : 'are'} left.`, {
      code: 'credits_exhausted', details,
    });
  }
}

/** A per-user monthly cap set by DifAi (admin-per-user-usage) is reached. */
export class UserCapReachedError extends HttpError {
  constructor(details: { cap: number; used: number; needed: number; resetsAt: string | null }) {
    super(402, `Your monthly AI limit of ${details.cap} credits, set by DifAi, is reached (${details.used} used this month).`, {
      code: 'user_cap_reached', details,
    });
  }
}

interface FirmRow {
  plan_tier: 'Solo' | 'Practice' | 'Firm' | null; plan_status: string | null; free_plan: boolean | null;
  selected_plan: string | null; seats: number | null; renews_at: Date | null; trial_ends_at: Date | null;
  /** Enterprise / custom quote: monthly credits set by the superadmin (migration 0113). */
  credit_allowance?: number | string | null;
}

/** Monthly credits for the firm's plan as it stands now (munshi seats get
 *  none). One shared pool per firm, the same for every seat count. */
export function allowanceFor(f: FirmRow, now = new Date()): number {
  if (f.free_plan) return now < FREE_PLAN_ENDS_AT ? FREE_LAUNCH_CREDITS : 0;
  if (f.plan_status === 'active') {
    // A custom quote (Enterprise) set by the superadmin wins over the plan.
    if (f.credit_allowance != null) return Math.max(0, Number(f.credit_allowance));
    if (isPaidPlan(f.selected_plan)) return PLANS[f.selected_plan].credits;
    // Older plan ids and custom firms: the v5 plan of the same tier.
    if (f.plan_tier === 'Solo') return PLANS.advocate.credits;
    if (f.plan_tier === 'Practice') return PLANS.chambers.credits;
    if (f.plan_tier === 'Firm') return PLANS.law_firm.credits;
    return 0;
  }
  // A pre-v4 14-day trial still running. A v4 sign-up that hasn't paid yet
  // (selected a paid plan, no subscription) gets nothing until the webhook.
  if (f.plan_status === 'trial' && !isPaidPlan(f.selected_plan) && f.trial_ends_at && f.trial_ends_at > now) {
    return FREE_LAUNCH_CREDITS;
  }
  return 0;
}

/** This month's window. Anchored to the renewal day when there is one (also
 *  for yearly plans: credits are monthly), else the calendar month (UTC). */
export function cycleBounds(renewsAt: Date | null, now = new Date()): { start: Date; end: Date } {
  if (!renewsAt) {
    return {
      start: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
      end: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)),
    };
  }
  const at = (monthsBack: number) => {
    const d = new Date(renewsAt);
    d.setUTCMonth(d.getUTCMonth() - monthsBack);
    return d;
  };
  // Walk back from the renewal date (or forward past it) to the window holding now.
  let k = 0;
  if (renewsAt <= now) {
    while (at(-(k + 1)) <= now && k < 1200) k++;
    return { start: at(-k), end: at(-(k + 1)) };
  }
  while (at(k + 1) > now && k < 1200) k++;
  return { start: at(k + 1), end: at(k) };
}

async function loadFirm(q: Tx, firmId: string, lock = false): Promise<FirmRow | null> {
  const [f] = lock
    ? await q<FirmRow[]>`select plan_tier, plan_status, free_plan, selected_plan, seats, renews_at, trial_ends_at, credit_allowance from firms where id = ${firmId}::uuid for update`
    : await q<FirmRow[]>`select plan_tier, plan_status, free_plan, selected_plan, seats, renews_at, trial_ends_at, credit_allowance from firms where id = ${firmId}::uuid`;
  return f ?? null;
}

/** Creates (or tops up after an upgrade) this cycle's plan grant. A downgrade
 *  keeps the bigger grant until the cycle ends. Runs inside `tx`. */
async function ensurePlanGrant(tx: Tx, firmId: string, f: FirmRow, now = new Date()): Promise<{ start: Date; end: Date }> {
  const cycle = cycleBounds(f.renews_at, now);
  const allowance = allowanceFor(f, now);
  const ref = `plan:${firmId}:${cycle.start.toISOString()}`;
  await tx`
    insert into credit_grants (firm_id, source, amount, remaining, cycle_start, expires_at, ref)
    values (${firmId}::uuid, 'plan', ${allowance}, ${allowance}, ${cycle.start}, ${cycle.end}, ${ref})
    on conflict (ref) do update set
      remaining = credit_grants.remaining + greatest(excluded.amount - credit_grants.amount, 0),
      amount = greatest(credit_grants.amount, excluded.amount)`;
  // Plan credits don't carry over (Terms): when a new plan period starts (e.g.
  // a free-launch account starts paying mid-month, or switches plan), the
  // previous period's plan credits end now. Brief Packs and admin grants stay.
  await tx`
    update credit_grants set expires_at = now()
    where firm_id = ${firmId}::uuid and source = 'plan' and ref <> ${ref} and expires_at > now()`;
  return cycle;
}

interface GrantRow { id: string; remaining: string | number }

/** Takes up to `wantHalves` from the firm's live grants (soonest expiry first;
 *  Brief Packs last because they expire latest). Returns what it took. */
async function take(tx: Tx, firmId: string, wantHalves: number): Promise<{ took: number; allocations: Array<{ grant: string; amount: number }> }> {
  const grants = await tx<GrantRow[]>`
    select id, remaining from credit_grants
    where firm_id = ${firmId}::uuid and remaining > 0 and expires_at > now()
    order by expires_at, created_at
    for update`;
  let left = wantHalves;
  const allocations: Array<{ grant: string; amount: number }> = [];
  for (const g of grants) {
    if (left <= 0) break;
    const use = Math.min(left, halves(Number(g.remaining)));
    if (use <= 0) continue;
    await tx`update credit_grants set remaining = remaining - ${fromHalves(use)} where id = ${g.id}::uuid`;
    allocations.push({ grant: g.id, amount: fromHalves(use) });
    left -= use;
  }
  return { took: wantHalves - left, allocations };
}

async function availableHalves(tx: Tx, firmId: string): Promise<number> {
  const [r] = await tx<{ n: string | number | null }[]>`
    select coalesce(sum(remaining), 0) as n from credit_grants
    where firm_id = ${firmId}::uuid and expires_at > now()`;
  return halves(Number(r?.n ?? 0));
}

async function writeSpend(tx: Tx, ctx: CreditCtx, action: string, refKey: string, credits: number,
  allocations: Array<{ grant: string; amount: number }>, meta: Record<string, unknown> = {}): Promise<void> {
  await tx`
    insert into credit_ledger (firm_id, user_id, action, credits, kind, ref_key, allocations, meta)
    values (${ctx.firmId}::uuid, ${ctx.userId}, ${action}, ${credits}, 'spend', ${refKey},
            ${tx.json(allocations as never)}, ${tx.json(meta as never)})`;
}

/** Low-credit warning after a charge (credit-alerts.service); never blocks or throws. */
function lowCreditCheck(firmId: string | null): void {
  if (!firmId) return;
  void import('./credit-alerts.service').then(({ creditAlerts }) => creditAlerts.check(firmId)).catch(() => undefined);
}

export interface Charge { refKey: string; credits: number; refund: () => Promise<void> }

/** Halves this user may still spend in the firm's current cycle; null = no cap.
 *  Net of refunds (refund rows carry negative credits). */
async function userRoom(q: Tx, ctx: CreditCtx, cycleStart: Date): Promise<{ left: number; cap: number; used: number } | null> {
  if (!ctx.userId || !ctx.firmId) return null;
  const [u] = await q<{ cap: string | null; used: string }[]>`
    select u.credit_cap_month as cap,
           coalesce((select sum(l.credits) from credit_ledger l
                     where l.user_id = u.id and l.firm_id = ${ctx.firmId}::uuid and l.created_at >= ${cycleStart}), 0) as used
    from users u where u.id = ${ctx.userId}::uuid`;
  if (!u || u.cap == null) return null;
  const used = Math.max(0, Number(u.used));
  return { left: Math.max(0, halves(Number(u.cap)) - halves(used)), cap: Number(u.cap), used };
}

/** A Munshi (clerk) seat has no AI: refuse before any model call or charge. */
async function assertNotMunshi(ctx: CreditCtx): Promise<void> {
  const sql = db();
  if (!sql || !ctx.userId) return;
  const [u] = await sql<{ role: string | null }[]>`select role from users where id = ${ctx.userId}::uuid`;
  if (u && MUNSHI_ROLES.includes(u.role ?? '')) {
    throw new HttpError(403, 'Munshi seats do not include AI features.', { code: 'munshi_no_ai' });
  }
}
const noCharge = (refKey: string): Charge => ({ refKey, credits: 0, refund: async () => undefined });

export const creditService = {
  /** Balance, this month's allowance and when it resets. */
  async balance(firmId: string | null): Promise<CreditBalance> {
    const sql = db();
    if (!sql || !firmId) {
      return { balance: 0, allowance: 0, usedThisCycle: 0, topup: 0, resetsAt: null, unlimited: !sql };
    }
    const now = new Date();
    return sql.begin(async (tx) => {
      const f = await loadFirm(tx, firmId);
      if (!f) return { balance: 0, allowance: 0, usedThisCycle: 0, topup: 0, resetsAt: null, unlimited: false };
      const cycle = await ensurePlanGrant(tx, firmId, f, now);
      const [r] = await tx<{ total: string; plan_amount: string; plan_left: string; topup: string }[]>`
        select coalesce(sum(remaining) filter (where expires_at > now()), 0) as total,
               coalesce(sum(amount) filter (where source = 'plan' and cycle_start = ${cycle.start}), 0) as plan_amount,
               coalesce(sum(remaining) filter (where source = 'plan' and cycle_start = ${cycle.start}), 0) as plan_left,
               coalesce(sum(remaining) filter (where source <> 'plan' and expires_at > now()), 0) as topup
        from credit_grants where firm_id = ${firmId}::uuid`;
      return {
        balance: Number(r?.total ?? 0),
        allowance: Number(r?.plan_amount ?? 0),
        usedThisCycle: Number(r?.plan_amount ?? 0) - Number(r?.plan_left ?? 0),
        topup: Number(r?.topup ?? 0),
        resetsAt: cycle.end.toISOString(),
        unlimited: false,
      };
    });
  },

  /** Takes a fixed cost now, or throws 402 credits_exhausted (nothing taken).
   *  Call `refund()` if the AI call then fails. */
  async charge(ctx: CreditCtx, action: CreditAction, credits: number, refKey = `${action}:${crypto.randomUUID()}`,
    meta: Record<string, unknown> = {}): Promise<Charge> {
    const sql = db();
    if (!sql) return noCharge(refKey); // demo mode: no metering
    if (!ctx.firmId) throw new CreditsExhaustedError({ balance: 0, needed: credits, resetsAt: null });
    await assertNotMunshi(ctx);
    await assertAiAllowed(ctx.firmId);
    const want = halves(credits);
    const firmId = ctx.firmId;
    const out = await sql.begin(async (tx) => {
      const [seen] = await tx<{ id: string }[]>`select id from credit_ledger where ref_key = ${refKey}`;
      if (seen) return { ok: true as const };
      const f = await loadFirm(tx, firmId, true);
      if (!f) return { ok: false as const, balance: 0, resetsAt: null };
      const cycle = await ensurePlanGrant(tx, firmId, f);
      const room = await userRoom(tx, ctx, cycle.start);
      if (room && room.left < want) return { ok: false as const, cap: room, balance: 0, resetsAt: cycle.end.toISOString() };
      const have = await availableHalves(tx, firmId);
      if (have < want) return { ok: false as const, balance: fromHalves(have), resetsAt: cycle.end.toISOString() };
      const { allocations } = await take(tx, firmId, want);
      await writeSpend(tx, ctx, action, refKey, credits, allocations, meta);
      return { ok: true as const };
    });
    if (!out.ok && 'cap' in out && out.cap) throw new UserCapReachedError({ cap: out.cap.cap, used: out.cap.used, needed: credits, resetsAt: out.resetsAt });
    if (!out.ok) throw new CreditsExhaustedError({ balance: out.balance, needed: credits, resetsAt: out.resetsAt });
    lowCreditCheck(ctx.firmId);
    return { refKey, credits, refund: () => creditService.refund(refKey) };
  },

  /**
   * Charge `credits`, run `fn`, and give the credits back when nothing usable
   * reaches the advocate (code review item 24):
   * - `fn` throws (incl. a provider timeout);
   * - the result is empty or unreadable: marked with notBillable() by the
   *   service, or `opts.usable` says no. The result is still returned;
   * - `opts.client` is given and the client is gone, or goes before the
   *   response is fully sent. Pass it only for a result that lives in this
   *   response alone; leave it out when the result is saved where the advocate
   *   can reopen it at no cost (a matter brief, a contract review).
   * Refunds are idempotent: two of these together still refund once.
   */
  async withCredits<T>(ctx: CreditCtx, action: CreditAction, credits: number, fn: () => Promise<T>,
    meta: Record<string, unknown> = {}, opts: { client?: ClientWatch; usable?: (result: T) => boolean } = {}): Promise<T> {
    const c = await creditService.charge(ctx, action, credits, undefined, meta);
    const refund = () => c.refund().catch((e) => logger.error({ err: e, refKey: c.refKey }, 'credit refund failed'));
    let out: T;
    let usable: boolean;
    try {
      out = await fn();
      usable = !isNotBillable(out) && (opts.usable ? opts.usable(out) : true);
    } catch (err) {
      await refund();
      throw err;
    }
    if (!usable) {
      logger.info({ action, refKey: c.refKey }, 'AI result empty or unreadable: not charged');
      await refund();
      return out;
    }
    await creditService.refundIfUndelivered(c, opts.client, action);
    return out;
  },

  /**
   * For a result that exists only in this response (nothing saved that the
   * advocate can reopen for free): the charge is given back if the client has
   * already gone, or goes before the response is fully sent (watchClient).
   * Never refunds once the response was sent in full. Idempotent.
   */
  async refundIfUndelivered(c: Charge, client: ClientWatch | undefined, label: string): Promise<void> {
    if (!client) return;
    const giveBack = () => c.refund().then(
      () => logger.info({ label, refKey: c.refKey }, 'client left before the AI result was delivered: refunded'),
      (err: unknown) => logger.error({ err, label, refKey: c.refKey }, 'credit refund failed'),
    );
    if (client.gone()) { await giveBack(); return; }
    client.onGone(() => { void giveBack(); });
  },

  /** Credits a draft usually needs (credits-not-pages.md): median of the last
   *  50 drafts of this document type, else of any draft, else 2; at least 1,
   *  in half credits. Checked before drafting so a short pool stops up front. */
  async draftEstimate(docLabel?: string | null): Promise<number> {
    const sql = db();
    if (!sql) return 1;
    const median = async (like: string | null) => {
      const [r] = await sql<{ med: string | null }[]>`
        select percentile_cont(0.5) within group (order by needed) as med from (
          select needed from metered_drafts
          where needed > 0 and (${like}::text is null or ref_key like ${like} escape '\\')
          order by updated_at desc limit 50) t`;
      return r?.med == null ? null : Number(r.med);
    };
    const esc = (t: string) => t.replace(/[\\%_]/g, (c) => '\\' + c); // LIKE-escape with backslash
    const est = (docLabel ? await median(`intake:%:${esc(docLabel)}`) : null) ?? (await median(null)) ?? 2;
    return Math.max(1, roundUpHalf(est));
  },

  /** Throws 402 unless at least `credits` are available. Takes nothing. */
  async assertAvailable(ctx: CreditCtx, credits: number): Promise<void> {
    const sql = db();
    if (!sql) return;
    await assertNotMunshi(ctx);
    await assertAiAllowed(ctx.firmId);
    if (ctx.firmId) {
      const firmId = ctx.firmId;
      const room = await sql.begin(async (tx) => {
        const f = await loadFirm(tx, firmId);
        return f ? userRoom(tx, ctx, cycleBounds(f.renews_at).start) : null;
      });
      if (room && room.left < halves(credits)) {
        throw new UserCapReachedError({ cap: room.cap, used: room.used, needed: credits, resetsAt: null });
      }
    }
    const b = await creditService.balance(ctx.firmId);
    if (halves(b.balance) < halves(credits)) {
      throw new CreditsExhaustedError({ balance: b.balance, needed: credits, resetsAt: b.resetsAt });
    }
  },

  /** Gives back what a spend took (to the same grants). Idempotent. */
  async refund(refKey: string): Promise<void> {
    const sql = db();
    if (!sql) return;
    await sql.begin(async (tx) => {
      const [s] = await tx<Array<{ firm_id: string; user_id: string | null; action: string; credits: string; allocations: Array<{ grant: string; amount: number }> }>>`
        select firm_id, user_id, action, credits, allocations from credit_ledger where ref_key = ${refKey} and kind = 'spend' for update`;
      if (!s) return;
      const [done] = await tx<{ id: string }[]>`select id from credit_ledger where ref_key = ${`refund:${refKey}`}`;
      if (done) return;
      for (const a of s.allocations ?? []) {
        await tx`update credit_grants set remaining = least(amount, remaining + ${a.amount}) where id = ${a.grant}::uuid`;
      }
      await tx`
        insert into credit_ledger (firm_id, user_id, action, credits, kind, ref_key, allocations)
        values (${s.firm_id}::uuid, ${s.user_id}, ${s.action}, ${-Number(s.credits)}, 'refund', ${`refund:${refKey}`}, ${tx.json(s.allocations as never)})`;
    });
  },

  /**
   * Gives back everything a metered draft was charged (every `${draftKey}@n`
   * spend, see meterDraft) and marks it unpaid. For a draft the advocate never
   * received (the client left before the response was sent; review item 24).
   * Idempotent: each spend is refunded at most once.
   */
  async refundDraft(draftKey: string): Promise<void> {
    const sql = db();
    if (!sql) return;
    const prefix = `${draftKey}@`;
    const spends = await sql<{ ref_key: string }[]>`
      select ref_key from credit_ledger
      where kind = 'spend' and left(ref_key, ${prefix.length}) = ${prefix}`;
    for (const s of spends) await creditService.refund(s.ref_key);
    await sql`update metered_drafts set paid = 0, payload = null, updated_at = now() where ref_key = ${draftKey}`;
    if (spends.length) logger.info({ draftKey, spends: spends.length }, 'draft refunded: the client left before it was delivered');
  },

  /**
   * A drafted document, charged in credits (credits-not-pages.md). Re-rendering
   * the same draft is free; only growth past what it already paid costs.
   * - Enough credits: charged in full.
   * - A NEW draft bigger than the pool: delivered whole, the pool goes to 0 and
   *   DifAi absorbs the rest - but only if the pool held at least half of what
   *   the draft needs, or the text was already shown (`delivered`, streaming).
   *   Otherwise 402 credits_exhausted and nothing is charged.
   * - A re-render that grows past the pool: 402, the stored draft is unchanged.
   * - A user's DifAi cap is never absorbed: 402 user_cap_reached.
   * Nothing is locked any more (old locked drafts can still be unlocked).
   */
  async meterDraft(ctx: CreditCtx, draftKey: string, words: number, payload: unknown = null,
    opts: { delivered?: boolean } = {}): Promise<DraftMeter> {
    const sql = db();
    const needed = draftCredits(words);
    if (!sql) return { paidWords: Number.POSITIVE_INFINITY, lockedCredits: 0, paid: needed, needed };
    if (!ctx.firmId) throw new CreditsExhaustedError({ balance: 0, needed, resetsAt: null });
    const firmId = ctx.firmId;
    const meter = await sql.begin(async (tx) => {
      const f = await loadFirm(tx, firmId, true);
      const cycle = f ? await ensurePlanGrant(tx, firmId, f) : null;
      const room = cycle ? await userRoom(tx, ctx, cycle.start) : null;
      const created = await tx`
        insert into metered_drafts (ref_key, firm_id, user_id) values (${draftKey}, ${firmId}::uuid, ${ctx.userId})
        on conflict (ref_key) do nothing returning ref_key`;
      const isNew = created.length > 0;
      const [m] = await tx<{ paid: string; firm_id: string }[]>`
        select paid, firm_id from metered_drafts where ref_key = ${draftKey} for update`;
      if (m && m.firm_id !== firmId) throw new HttpError(404, 'Draft not found');
      let paidH = halves(Number(m?.paid ?? 0));
      const gap = halves(needed) - paidH;
      const resetsAt = cycle?.end.toISOString() ?? null;
      if (gap > 0) {
        if (room && room.left < gap) {
          throw new UserCapReachedError({ cap: room.cap, used: room.used, needed: fromHalves(gap), resetsAt });
        }
        const have = await availableHalves(tx, firmId);
        if (have < gap) {
          const absorbable = isNew && (opts.delivered || have * 2 >= halves(needed));
          if (!absorbable) throw new CreditsExhaustedError({ balance: fromHalves(have), needed: fromHalves(gap), resetsAt });
        }
        const { took, allocations } = have > 0 ? await take(tx, firmId, Math.min(gap, have)) : { took: 0, allocations: [] };
        const absorbed = gap - took;
        if (took > 0 || absorbed > 0) {
          await writeSpend(tx, ctx, 'draft', `${draftKey}@${paidH + gap}`, fromHalves(took), allocations,
            absorbed > 0 ? { words, absorbed: fromHalves(absorbed) } : { words });
        }
        if (absorbed > 0) logger.info({ firmId, draftKey, absorbed: fromHalves(absorbed) }, 'draft credits absorbed by DifAi (pool ran out)');
        paidH += gap;
      }
      // The hidden full text is kept only while something is locked.
      const keep = paidH < halves(needed) && payload !== null;
      await tx`
        update metered_drafts set needed = ${needed}, paid = ${fromHalves(paidH)}, total_words = ${words},
          payload = ${keep ? tx.json(payload as never) : null}, updated_at = now()
        where ref_key = ${draftKey}`;
      const paid = fromHalves(paidH);
      return {
        paid, needed,
        paidWords: paid >= needed ? Number.POSITIVE_INFINITY : paid * WORDS_PER_CREDIT,
        lockedCredits: Math.max(0, needed - paid),
      };
    });
    lowCreditCheck(firmId);
    return meter;
  },

  /** Pays the locked rest of a draft (all or nothing). 402 when it can't. */
  async unlock(ctx: CreditCtx, draftKey: string): Promise<{ payload: unknown; paid: number }> {
    const sql = db();
    if (!sql || !ctx.firmId) throw new HttpError(404, 'Draft not found');
    const firmId = ctx.firmId;
    const out = await sql.begin(async (tx) => {
      const [m] = await tx<{ paid: string; needed: string; firm_id: string; payload: unknown; total_words: number }[]>`
        select paid, needed, firm_id, payload, total_words from metered_drafts where ref_key = ${draftKey} for update`;
      if (!m || m.firm_id !== firmId) return { status: 'missing' as const };
      const gap = halves(Number(m.needed)) - halves(Number(m.paid));
      if (gap <= 0) return { status: 'ok' as const, payload: m.payload, paid: Number(m.paid) };
      const f = await loadFirm(tx, firmId, true);
      const cycle = f ? await ensurePlanGrant(tx, firmId, f) : null;
      const room = cycle ? await userRoom(tx, ctx, cycle.start) : null;
      if (room && room.left < gap) return { status: 'cap' as const, cap: room.cap, used: room.used, needed: fromHalves(gap), resetsAt: cycle?.end.toISOString() ?? null };
      const have = await availableHalves(tx, firmId);
      if (have < gap) return { status: 'short' as const, balance: fromHalves(have), needed: fromHalves(gap), resetsAt: cycle?.end.toISOString() ?? null };
      const { allocations } = await take(tx, firmId, gap);
      const paid = Number(m.needed);
      await writeSpend(tx, ctx, 'draft', `${draftKey}@${halves(paid)}`, fromHalves(gap), allocations, { words: m.total_words, unlock: true });
      await tx`update metered_drafts set paid = ${paid}, updated_at = now() where ref_key = ${draftKey}`;
      return { status: 'ok' as const, payload: m.payload, paid };
    });
    if (out.status === 'missing') throw new HttpError(404, 'Draft not found');
    if (out.status === 'cap') throw new UserCapReachedError({ cap: out.cap, used: out.used, needed: out.needed, resetsAt: out.resetsAt });
    if (out.status === 'short') throw new CreditsExhaustedError({ balance: out.balance, needed: out.needed, resetsAt: out.resetsAt });
    return { payload: out.payload, paid: out.paid };
  },

  /** DifAi sets (or clears, null) one user's monthly credit cap. Audited. */
  async setUserCap(userId: string, cap: number | null, actor: { id: string; email: string }): Promise<boolean> {
    const sql = db();
    if (!sql) return false;
    const rows = await sql`update users set credit_cap_month = ${cap} where id = ${userId}::uuid returning id`;
    if (!rows.length) return false;
    await auditService.write({ actorUserId: actor.id, actorEmail: actor.email, action: 'user.credit_cap.set',
      targetType: 'user', targetId: userId, payload: { cap } });
    return true;
  },

  /** Brief Pack / admin grant. Idempotent on `ref`. */
  async addGrant(g: { firmId: string; source: 'topup' | 'admin'; amount: number; ref: string; expiresAt: Date; note?: string | null; createdBy?: string | null }): Promise<boolean> {
    const sql = db();
    if (!sql) return false;
    const rows = await sql<{ id: string }[]>`
      insert into credit_grants (firm_id, source, amount, remaining, expires_at, ref, note, created_by)
      values (${g.firmId}::uuid, ${g.source}, ${g.amount}, ${g.amount}, ${g.expiresAt}, ${g.ref}, ${g.note ?? null}, ${g.createdBy ?? null})
      on conflict (ref) do nothing returning id`;
    return rows.length > 0;
  },
};

export interface DraftMeter {
  /** Credits this draft has paid / needs in total. */
  paid: number;
  needed: number;
  /** Words the reader may see (Infinity = the whole draft). */
  paidWords: number;
  /** Credits still needed to unlock the rest (0 = nothing locked). */
  lockedCredits: number;
}
