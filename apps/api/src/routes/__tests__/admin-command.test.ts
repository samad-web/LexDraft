// admin-command-center.md: GET /admin/command-center is superadmin-only, shapes
// every bucket with counts + deep links, and one broken table never breaks the rest.
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminCommandCenter } from '@lexdraft/types';

type Rows = Array<Record<string, unknown>>;
const state = vi.hoisted(() => ({
  enabled: true,
  /** First matching fragment wins; a function may throw to simulate a missing table. */
  answers: [] as Array<[string, Rows | (() => Rows)]>,
  queries: [] as string[],
}));

vi.mock('../../db/client', () => ({
  db: () => {
    if (!state.enabled) return null;
    return (strings: TemplateStringsArray) => {
      const text = strings.join('?').replace(/\s+/g, ' ');
      state.queries.push(text);
      const hit = state.answers.find(([frag]) => text.includes(frag));
      if (!hit) return Promise.resolve([]);
      try {
        return Promise.resolve(typeof hit[1] === 'function' ? hit[1]() : hit[1]);
      } catch (err) {
        return Promise.reject(err);
      }
    };
  },
}));

import { adminCommandRouter } from '../admin-command.routes';
import { BUCKET_ORDER, endOfTodayIst, groupSignupChannels } from '../../services/admin-command.service';

let server: Server;
let base = '';
let who: 'superadmin' | 'user' | 'impersonating' | 'none' = 'superadmin';

beforeAll(() => {
  const app = express();
  app.use((req, _res, next) => {
    if (who !== 'none') {
      (req as unknown as { user: unknown }).user = {
        id: '00000000-0000-4000-8000-000000000001', email: 'owner@difai.test',
        isSuperadmin: who !== 'user', ...(who === 'impersonating' ? { actAs: { userId: 'x' } } : {}),
      };
    }
    next();
  });
  app.use('/admin/command-center', adminCommandRouter);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/admin/command-center`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));
beforeEach(() => { state.enabled = true; state.answers = []; state.queries = []; who = 'superadmin'; });

const get = async () => {
  const res = await fetch(base);
  return { status: res.status, body: (await res.json()) as AdminCommandCenter & { error?: string } };
};
const bucket = (b: AdminCommandCenter, key: string) => b.buckets.find((x) => x.key === key)!;

describe('access', () => {
  it.each([['none', 401], ['user', 403], ['impersonating', 403]] as const)('%s → %i', async (w, code) => {
    who = w;
    expect((await get()).status).toBe(code);
  });
});

describe('buckets', () => {
  it('returns every bucket in the fixed order with counts, items and deep links', async () => {
    state.answers = [
      ["l.stage = 'NEW' and l.last_contact_at is null", [
        { id: 'lead-1', name: 'Adv. Meera', source: 'DEMO', city: 'Chennai', created_at: new Date('2026-12-27T05:00:00Z'), total: 3 },
      ]],
      ['from billing_events e where e.kind in', [
        { id: 'ev-1', firm_id: 'firm-9', name: 'Rao Chambers', kind: 'payment_mismatch', amount_inr: 699, created_at: new Date('2026-12-28T10:00:00Z'), total: 1 },
      ]],
      ['from error_log e', [
        { id: 'e1', error_name: 'TypeError', message: 'x is undefined', n: 4, last_at: new Date('2026-12-29T08:00:00Z'), total: 6 },
      ]],
      ['coalesce(f.mrr_inr, 0) = 0', [
        { id: 'firm-c', name: 'Adv. GDR', selected_plan: 'advocate', custom_plan_name: null, renews_at: new Date('2036-12-28T00:00:00Z'), total: 2 },
      ]],
    ];
    const { status, body } = await get();
    expect(status).toBe(200);
    expect(body.buckets.map((b) => b.key)).toEqual(BUCKET_ORDER);

    const leads = bucket(body, 'leads_uncontacted');
    expect(leads).toMatchObject({ count: 3, severity: 'urgent', to: '/admin/sales/leads' });
    expect(leads.items[0]).toMatchObject({ title: 'Adv. Meera', detail: 'Demo booking · Chennai', to: '/admin/sales?lead=lead-1' });

    const pay = bucket(body, 'payment_problems');
    expect(pay.items[0]).toMatchObject({ title: 'Rao Chambers', to: '/admin/firms/firm-9' });
    expect(pay.items[0]!.detail).toContain('Paid amount did not match');

    expect(bucket(body, 'errors_24h')).toMatchObject({ count: 6 });
    expect(bucket(body, 'errors_24h').items[0]!.detail).toBe('TypeError · 4 times');
    expect(bucket(body, 'free_accounts')).toMatchObject({ count: 2, to: '/admin/complimentary' });
    expect(bucket(body, 'demos')).toMatchObject({ count: 0, items: [] });
  });

  it('overdue follow-ups turn the bucket urgent and say how many', async () => {
    state.answers = [['from crm_leads l where l.next_follow_up_at is not null', [
      { id: 'l1', name: 'A', stage: 'QUALIFIED', next_follow_up_at: new Date(Date.now() - 3600_000), total: 2, overdue: 1 },
      { id: 'l2', name: 'B', stage: 'NEW', next_follow_up_at: new Date(Date.now() + 600_000), total: 2, overdue: 1 },
    ]]];
    const f = bucket((await get()).body, 'followups_due');
    expect(f.severity).toBe('urgent');
    expect(f.hint).toMatch(/1 overdue/);
    expect(f.items.map((i) => i.detail)).toEqual(['Overdue · Qualified', 'Due today · New']);
  });

  it('a missing table marks only that bucket unavailable', async () => {
    state.answers = [
      ['from crm_message_templates', () => { throw new Error('relation "crm_message_templates" does not exist'); }],
      ['from demo_requests d', [{ id: 'd1', name: 'Kumar', firm_name: 'K & Co', scheduled_at: new Date(), total: 1, today: 1 }]],
    ];
    const { status, body } = await get();
    expect(status).toBe(200);
    expect(bucket(body, 'templates_unapproved').unavailable).toBe(true);
    expect(bucket(body, 'demos')).toMatchObject({ count: 1, severity: 'today' });
    expect(bucket(body, 'demos').unavailable).toBeUndefined();
  });

  it('lead counts come back in board order with zeros filled in', async () => {
    state.answers = [
      ['select source, count(*)::int as n from crm_leads', [{ source: 'WHATSAPP', n: 5 }, { source: 'SIGNUP', n: 2 }]],
      ['select stage, count(*)::int as n', [{ stage: 'NEW', n: 4, value: 2796 }, { stage: 'WON', n: 1, value: 699 }]],
      ["filter (where stage <> 'DISQUALIFIED')", [{ total: 7, new7: 3 }]],
    ];
    const { body } = await get();
    expect(body.leads!.total).toBe(7);
    expect(body.leads!.bySource[0]).toEqual({ key: 'WHATSAPP', label: 'WhatsApp', count: 5 });
    expect(body.leads!.byStage[0]).toMatchObject({ key: 'NEW', label: 'New', count: 4, value: 2796 });
    expect(body.leads!.byStage.find((s) => s.key === 'CONTACTED')!.count).toBe(0);
    expect(body.leads!.byStage.some((s) => s.key === 'DISQUALIFIED')).toBe(false);
  });

  it('no database: every bucket unavailable, never a 500', async () => {
    state.enabled = false;
    const { status, body } = await get();
    expect(status).toBe(200);
    expect(body.buckets.every((b) => b.unavailable)).toBe(true);
    expect(body.leads).toBeNull();
  });
});

describe('helpers', () => {
  it('end of today is next midnight in India', () => {
    expect(endOfTodayIst(new Date('2026-12-29T10:00:00Z')).toISOString()).toBe('2026-12-29T18:30:00.000Z');
    // 20:00 UTC is already 01:30 on the 30th in India.
    expect(endOfTodayIst(new Date('2026-12-29T20:00:00Z')).toISOString()).toBe('2026-12-30T18:30:00.000Z');
  });

  it('groups sign-ups by channel and counts the unrecorded ones', () => {
    const g = groupSignupChannels([
      { came_from: { ref: 'www.google.com' } },
      { came_from: { ref: 'www.google.com' } },
      { came_from: { utm_source: 'instagram', utm_medium: 'paid' } },
      { came_from: { utm_source: 'whatsapp' } },
      { came_from: null },
    ], 30);
    expect(g).toMatchObject({ days: 30, total: 5, unknown: 1 });
    expect(g.rows[0]).toEqual({ channel: 'organic_search', label: 'Organic search', count: 2 });
    expect(g.rows.map((r) => r.channel).sort()).toEqual(['organic_search', 'paid_social', 'whatsapp']);
  });
});
