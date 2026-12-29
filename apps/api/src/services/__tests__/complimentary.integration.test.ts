/**
 * Free (complimentary) accounts against real Postgres
 * (build-docs/features/complimentary-accounts.md). Needs TEST_DATABASE_URL.
 */
import { vi } from 'vitest';

vi.mock('../email.service', () => ({ emailService: { send: vi.fn(async () => true) } }));

import crypto from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser } from '../../__tests__/integration-fixtures';
import { adminBillingService } from '../admin-billing.service';
import { billingService } from '../billing.service';
import { complimentaryService } from '../complimentary.service';
import { firm360Service } from '../firm360.service';
import * as pipeline from '../sales/pipeline.service';

const sql = () => getIntegrationSql();
const admin = { id: '', email: 'support@example.test' };
let n = 0;
const email = () => `comp-${Date.now()}-${++n}@integration.test`;
const phone = () => `98${String(10_000_000 + Math.floor(Math.random() * 89_999_999)).slice(0, 8)}`;

beforeEach(async () => {
  await sql()`update firms set status = 'suspended'::firm_status`; // isolate counts
  if (!admin.id) {
    const a = await seedFirm('Admin firm', 'Firm');
    admin.id = (await seedUser(a.id, { isSuperadmin: true })).id;
  }
});

describe('grant a new free account', () => {
  it('creates the firm + owner exactly like the script, one ₹0 complimentary event, an audit row, a lead and 3 tasks', async () => {
    const mail = email();
    const r = await complimentaryService.grant({
      mode: 'new', key: crypto.randomUUID(), name: 'Asha Rao', email: mail, phone: phone(), plan: 'advocate',
      creditsPerMonth: 100_000, until: null, note: 'Bar association office bearer', requestedBy: 'Riyaz',
    }, admin);
    expect(r.created).toBe(true);
    const [f] = await sql()<Array<Record<string, unknown>>>`
      select plan_status, free_plan, selected_plan, mrr_inr, credit_allowance, complimentary, complimentary_granted_by,
             complimentary_requested_by, renews_at > now() + interval '9 years' as ten_years from firms where id = ${r.firmId}::uuid`;
    expect(f).toMatchObject({ plan_status: 'active', free_plan: false, selected_plan: 'advocate', mrr_inr: 0, complimentary: true,
      complimentary_granted_by: admin.id, complimentary_requested_by: 'Riyaz', ten_years: true });
    expect(Number(f!.credit_allowance)).toBe(100_000);
    const [u] = await sql()<Array<{ onboarded: boolean; account_type: string; password_hash: string; role: string }>>`
      select onboarded_at is not null as onboarded, account_type, password_hash, role from users where id = ${r.userId}::uuid`;
    expect(u).toMatchObject({ onboarded: true, account_type: 'advocate', role: 'Solo Advocate' });
    expect(u!.password_hash).toMatch(/^\$2[aby]\$10\$/);
    expect(JSON.stringify(r)).not.toContain(u!.password_hash);

    const events = await sql()<Array<{ kind: string; amount_paise: string }>>`select kind, amount_paise from billing_events where firm_id = ${r.firmId}::uuid`;
    expect(events).toEqual([{ kind: 'complimentary', amount_paise: '0' }]);
    const audits = await sql()<Array<{ action: string; payload: Record<string, unknown> }>>`
      select action, payload from audit_log where target_id = ${r.firmId} and action like 'firm.complimentary.%'`;
    expect(audits.map((a) => a.action)).toEqual(['firm.complimentary.grant']);
    expect(JSON.stringify(audits[0]!.payload)).not.toMatch(/\$2[aby]\$/);

    const tasks = await sql()<Array<{ title: string; assigned_to_id: string; lead_id: string | null }>>`
      select title, assigned_to_id, lead_id from crm_tasks where firm_id = ${r.firmId}::uuid order by due_at`;
    expect(tasks).toHaveLength(3);
    expect(tasks.every((t) => t.assigned_to_id === admin.id && t.lead_id === r.leadId)).toBe(true);
    // ...and they are in the sales Tasks list.
    const listed = await pipeline.listTasks({ assignedToId: admin.id });
    expect(listed.filter((t) => tasks.some((x) => x.title === t.title))).toHaveLength(3);
    const [lead] = await sql()<Array<{ source: string; stage: string }>>`select source, stage from crm_leads where id = ${r.leadId}::uuid`;
    expect(lead).toMatchObject({ source: 'REFERRAL', stage: 'NEW' });
  });

  it('a double submit (same key) gives one account', async () => {
    const key = crypto.randomUUID();
    const input = { mode: 'new' as const, key, name: 'Ravi K', email: email(), plan: 'chambers' as const, creditsPerMonth: 5000, until: null, note: 'Pilot' };
    const [a, b] = await Promise.all([complimentaryService.grant(input, admin), complimentaryService.grant(input, admin)]);
    expect(a.firmId).toBe(b.firmId);
    expect([a.duplicate, b.duplicate].sort()).toEqual([false, true]);
    const counted = await sql()<Array<{ c: number }>>`select count(*)::int as c from billing_events where provider_ref = ${`comp:${key}`}`;
    expect(counted[0]!.c).toBe(1);
  });
});

describe('free accounts are never revenue', () => {
  it('excluded from paying firms, MRR, plan mix paid counts, stuck sign-ups; counted apart', async () => {
    const r = await complimentaryService.grant({ mode: 'new', key: crypto.randomUUID(), name: 'Free One', email: email(), plan: 'advocate',
      creditsPerMonth: 100_000, until: null, note: 'Goodwill' }, admin);
    const s = await billingService.adminSummary();
    expect(s.payingFirms).toBe(0);
    expect(s.mrrInr).toBe(0);
    expect(s.complimentaryFirms).toBe(1);
    const o = await firm360Service.overview();
    expect(o.mrrInr).toBe(0);
    expect(o.complimentaryFirms).toBe(1);
    expect(o.planMix.find((p) => p.plan === 'complimentary')).toMatchObject({ firms: 1, paidFirms: 0 });
    expect(o.stuckSignups.some((x) => x.firmId === r.firmId)).toBe(false);
    const page = await adminBillingService.activity({ status: 'paid' });
    expect(page.items.some((x) => x.firmId === r.firmId)).toBe(false);
    const free = await adminBillingService.activity({ status: 'free' });
    expect(free.items.some((x) => x.firmId === r.firmId)).toBe(true);
  });
});

describe('convert, extend, end', () => {
  it('converts an unpaid sign-up, extends it with a new end task, then ends it (audited, tasks closed)', async () => {
    const f = await seedFirm('Unpaid Co', 'Solo');
    const owner = await seedUser(f.id, { email: email() });
    await sql()`update firms set plan_status = 'trial', selected_plan = 'advocate' where id = ${f.id}::uuid`;
    const until = new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);
    const g = await complimentaryService.grant({ mode: 'existing', key: crypto.randomUUID(), firmId: f.id, plan: 'advocate',
      creditsPerMonth: 300, until, note: 'Demo account for a senior' }, admin);
    expect(g).toMatchObject({ created: false, userId: owner.id });
    expect((await sql()<Array<{ c: number }>>`select count(*)::int as c from crm_tasks where firm_id = ${f.id}::uuid and not done`)[0]!.c).toBe(4);

    const later = new Date(Date.now() + 120 * 86_400_000).toISOString().slice(0, 10);
    await complimentaryService.update(f.id, { until: later, creditsPerMonth: 500, reason: 'More time' }, admin);
    const endTasks = await sql()<Array<{ ref_key: string; done: boolean }>>`
      select ref_key, done from crm_tasks where firm_id = ${f.id}::uuid and ref_key like '%:end:%' order by created_at`;
    expect(endTasks).toEqual([{ ref_key: `comp:${f.id}:end:${until}`, done: true }, { ref_key: `comp:${f.id}:end:${later}`, done: false }]);

    const list = await complimentaryService.list();
    const row = list.items.find((i) => i.firmId === f.id)!;
    expect(row).toMatchObject({ state: 'active', creditsPerMonth: 500, ownerId: owner.id });

    await complimentaryService.end(f.id, 'Stopped practising', admin);
    const [after] = await sql()<Array<{ complimentary: boolean; ended: boolean; expired: boolean }>>`
      select complimentary, complimentary_ended_at is not null as ended, renews_at <= now() as expired from firms where id = ${f.id}::uuid`;
    expect(after).toEqual({ complimentary: false, ended: true, expired: true });
    expect((await sql()<Array<{ c: number }>>`select count(*)::int as c from crm_tasks where firm_id = ${f.id}::uuid and not done`)[0]!.c).toBe(0);
    const actions = (await sql()<Array<{ action: string }>>`
      select action from audit_log where target_id = ${f.id} and action like 'firm.complimentary.%' order by created_at`).map((a) => a.action);
    expect(actions).toEqual(['firm.complimentary.grant', 'firm.complimentary.update', 'firm.complimentary.end']);
    const timeline = await adminBillingService.firmTimeline(f.id);
    expect(timeline.items.map((i) => i.label)).toContain('Free account ended');
  });

  it('refuses a firm that is paying now', async () => {
    const f = await seedFirm('Paying Co', 'Solo');
    await seedUser(f.id, { email: email() });
    await sql()`update firms set plan_status = 'active', selected_plan = 'advocate', mrr_inr = 699, renews_at = now() + interval '20 days' where id = ${f.id}::uuid`;
    await expect(complimentaryService.grant({ mode: 'existing', key: crypto.randomUUID(), firmId: f.id, plan: 'advocate',
      creditsPerMonth: 100, until: null, note: 'x y z' }, admin)).rejects.toMatchObject({ code: 'paying' });
  });
});

describe('migration 0147 backfill', () => {
  it('marks a firm the old script made (₹0 complimentary event, mrr 0) as free and reclassifies its event', async () => {
    const f = await seedFirm('Script Co', 'Solo');
    await seedUser(f.id, { email: email() });
    await sql()`update firms set plan_status = 'active', selected_plan = 'advocate', mrr_inr = 0, credit_allowance = 100000,
      renews_at = now() + interval '10 years', complimentary = false where id = ${f.id}::uuid`;
    await sql()`insert into billing_events (firm_id, kind, plan, amount_inr, amount_paise, provider, note, created_at)
      values (${f.id}::uuid, 'subscription_active', 'advocate', 0, 0, 'manual', 'complimentary', '2026-12-28T10:00:00Z')`;
    const file = await readFile(resolve(__dirname, '..', '..', '..', 'migrations', '0147_complimentary_accounts.sql'), 'utf8');
    await sql().unsafe(file);
    const [row] = await sql()<Array<{ complimentary: boolean; until: Date | null; at: Date }>>`
      select complimentary, complimentary_until as until, complimentary_granted_at as at from firms where id = ${f.id}::uuid`;
    expect(row!.complimentary).toBe(true);
    expect(row!.until).toBeNull();
    expect(row!.at.toISOString()).toBe('2026-12-28T10:00:00.000Z');
    const [e] = await sql()<Array<{ kind: string }>>`select kind from billing_events where firm_id = ${f.id}::uuid`;
    expect(e!.kind).toBe('complimentary');
  });
});
