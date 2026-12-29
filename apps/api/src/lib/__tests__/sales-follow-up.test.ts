import { describe, expect, it } from 'vitest';
import type { FlowGraph } from '@lexdraft/types';
import {
  channelOfLead, compareLeads, dueTodayIst, endOfIstDay, fillTemplate, startOfIstDay, nextActionOf, sendBlockReason, waMeLink, type SortableLead,
} from '../sales/follow-up';
import { flowProblems, handlesOf, hasLoopWithoutWait, graphSchema } from '../sales/schema';

const HOUR = 3_600_000;
// 2026-12-29 11:00 IST
const NOW = new Date(Date.UTC(2026, 11, 29, 5, 30));

function lead(p: Partial<SortableLead> & { name: string }): SortableLead {
  const base = { stage: 'CONTACTED', temperature: 'COLD', nextFollowUpAt: null, lastContactAt: NOW, value: null, createdAt: NOW, ...p } as SortableLead;
  return { ...base, next: nextActionOf(base, NOW) };
}

describe('leads list order: what to do next', () => {
  it('end of the IST day', () => {
    expect(endOfIstDay(NOW).toISOString()).toBe('2026-12-29T18:30:00.000Z');
  });

  it('"Due today" = every follow-up dated today in IST, also one already overdue', () => {
    expect(startOfIstDay(NOW).toISOString()).toBe('2026-12-28T18:30:00.000Z');
    // 8:28 pm IST yesterday / 9:00 am today (passed) / 8:28 pm today / 00:30 tomorrow
    expect(dueTodayIst(new Date(Date.UTC(2026, 11, 28, 14, 58)), NOW)).toBe(false);
    expect(dueTodayIst(new Date(Date.UTC(2026, 11, 29, 3, 30)), NOW)).toBe(true);
    expect(dueTodayIst(new Date(Date.UTC(2026, 11, 29, 14, 58)), NOW)).toBe(true);
    expect(dueTodayIst(new Date(Date.UTC(2026, 11, 29, 19, 0)), NOW)).toBe(false);
    expect(dueTodayIst(null, NOW)).toBe(false);
    // Just after midnight IST (18:45 UTC) "today" is the new IST day.
    const lateNight = new Date(Date.UTC(2026, 11, 29, 18, 45));
    expect(dueTodayIst(new Date(Date.UTC(2026, 11, 29, 14, 58)), lateNight)).toBe(false);
  });

  it('classifies each lead', () => {
    expect(lead({ name: 'a', nextFollowUpAt: new Date(NOW.getTime() - HOUR) }).next).toBe('overdue');
    expect(lead({ name: 'b', nextFollowUpAt: new Date(NOW.getTime() + 5 * HOUR) }).next).toBe('today');
    expect(lead({ name: 'c', nextFollowUpAt: new Date(NOW.getTime() + 30 * HOUR) }).next).toBe('later');
    expect(lead({ name: 'd', temperature: 'HOT' }).next).toBe('hot');
    expect(lead({ name: 'e', stage: 'NEW', lastContactAt: null }).next).toBe('new');
    expect(lead({ name: 'f', stage: 'NEW' }).next).toBe('later'); // contacted already
    expect(lead({ name: 'g', stage: 'LOST', nextFollowUpAt: new Date(NOW.getTime() - HOUR) }).next).toBe('closed');
    expect(lead({ name: 'h', stage: 'WON', temperature: 'HOT' }).next).toBe('later');
    expect(lead({ name: 'i', stage: 'WON', nextFollowUpAt: new Date(NOW.getTime() - HOUR) }).next).toBe('overdue');
  });

  it('sorts overdue, today, hot, new, the rest by newest, closed last', () => {
    const list = [
      lead({ name: 'rest-old', createdAt: new Date(NOW.getTime() - 48 * HOUR) }),
      lead({ name: 'lost', stage: 'LOST' }),
      lead({ name: 'new', stage: 'NEW', lastContactAt: null }),
      lead({ name: 'today-late', nextFollowUpAt: new Date(NOW.getTime() + 6 * HOUR) }),
      lead({ name: 'hot', temperature: 'HOT' }),
      lead({ name: 'overdue-recent', nextFollowUpAt: new Date(NOW.getTime() - HOUR) }),
      lead({ name: 'today-soon', nextFollowUpAt: new Date(NOW.getTime() + HOUR) }),
      lead({ name: 'overdue-oldest', nextFollowUpAt: new Date(NOW.getTime() - 50 * HOUR) }),
      lead({ name: 'rest-new', createdAt: new Date(NOW.getTime() - HOUR) }),
    ];
    expect([...list].sort(compareLeads('next')).map((l) => l.name)).toEqual([
      'overdue-oldest', 'overdue-recent', 'today-soon', 'today-late', 'hot', 'new', 'rest-new', 'rest-old', 'lost',
    ]);
  });

  it('other sorts', () => {
    const a = lead({ name: 'Bala', value: 699, createdAt: new Date(NOW.getTime() - 2 * HOUR) });
    const b = lead({ name: 'arun', value: null, createdAt: new Date(NOW.getTime() - HOUR), nextFollowUpAt: new Date(NOW.getTime() + HOUR) });
    const c = lead({ name: 'Chitra', value: 3699, createdAt: new Date(NOW.getTime() - 3 * HOUR) });
    expect([a, b, c].sort(compareLeads('name')).map((l) => l.name)).toEqual(['arun', 'Bala', 'Chitra']);
    expect([a, b, c].sort(compareLeads('value')).map((l) => l.name)).toEqual(['Chitra', 'Bala', 'arun']);
    expect([a, b, c].sort(compareLeads('newest')).map((l) => l.name)).toEqual(['arun', 'Bala', 'Chitra']);
    expect([a, b, c].sort(compareLeads('oldest')).map((l) => l.name)).toEqual(['Chitra', 'Bala', 'arun']);
    expect([a, b, c].sort(compareLeads('followup'))[0]!.name).toBe('arun');
  });
});

describe('where a lead came from', () => {
  it('uses the first visit, else the lead source', () => {
    expect(channelOfLead({ ref: 'www.google.com' }, 'SIGNUP')).toBe('organic_search');
    expect(channelOfLead({ utm_source: 'instagram', utm_medium: 'paid' }, 'SIGNUP')).toBe('paid_social');
    expect(channelOfLead(null, 'WHATSAPP')).toBe('whatsapp');
    expect(channelOfLead(null, 'REFERRAL')).toBe('referral');
    expect(channelOfLead(null, 'DEMO')).toBeNull();
  });
});

describe('manual follow-up messages', () => {
  it('fills variables and lists the empty ones', () => {
    expect(fillTemplate('Hi {{name}}, from {{ city }}', { name: 'Ravi', city: '' })).toEqual({ text: 'Hi Ravi, from [city]', missing: ['city'] });
  });

  it('wa.me link with the message typed in', () => {
    expect(waMeLink('+91 98765 43210', 'Hi Ravi & co')).toBe('https://wa.me/919876543210?text=Hi%20Ravi%20%26%20co');
    expect(waMeLink('+919876543210')).toBe('https://wa.me/919876543210');
  });

  it('explains why Send now is off (the 24-hour rule)', () => {
    const ok = { optIn: true, windowOpen: false, isTemplate: true, hasWasiTemplate: true, missing: [], sendMode: 'live' as const };
    expect(sendBlockReason(ok)).toBeNull();
    expect(sendBlockReason({ ...ok, optIn: false })).toMatch(/STOP/);
    expect(sendBlockReason({ ...ok, missing: ['firm'] })).toMatch(/\{\{firm\}\}/);
    expect(sendBlockReason({ ...ok, isTemplate: false })).toMatch(/only an approved template/);
    expect(sendBlockReason({ ...ok, hasWasiTemplate: false })).toMatch(/not approved by Meta/);
    expect(sendBlockReason({ ...ok, isTemplate: false, windowOpen: true })).toBeNull();
    expect(sendBlockReason({ ...ok, hasWasiTemplate: false, sendMode: 'simulated' })).toBeNull();
  });
});

describe('Manual step in flows', () => {
  const pos = { x: 0, y: 0 };
  const graph = (manual: Record<string, unknown>, edges: FlowGraph['edges']): FlowGraph => ({
    nodes: [
      { id: 'start', type: 'start', position: pos, data: { trigger: 'MANUAL', conditions: [] } },
      { id: 'm', type: 'manual', position: pos, data: manual as never },
      { id: 'end', type: 'end', position: pos, data: {} },
    ],
    edges,
  });
  const data = { title: 'Call and send the plans', templateKey: 'followup_nudge', timeoutMinutes: 1440 };

  it('has a Done and a Not-done-in-time output', () => {
    expect(handlesOf({ type: 'manual', data: data as never })).toEqual(['next', 'timeout']);
  });

  it('passes the shape check and the switch-on checks', () => {
    const g = graph(data, [
      { id: 'e1', source: 'start', target: 'm' }, { id: 'e2', source: 'm', target: 'end', sourceHandle: 'next' },
      { id: 'e3', source: 'm', target: 'end', sourceHandle: 'timeout' },
    ]);
    expect(() => graphSchema.parse(g)).not.toThrow();
    expect(flowProblems(g, new Set(['followup_nudge']))).toEqual([]);
    expect(flowProblems(g, new Set())).toContain('A Manual step uses the template "followup_nudge", which does not exist or is switched off.');
    expect(flowProblems(graph({ ...data, templateKey: null, text: '' }, [{ id: 'e1', source: 'start', target: 'm' }, { id: 'e2', source: 'm', target: 'end' }]), new Set()))
      .toContain('A Manual step has no template or text.');
  });

  it('refuses a time limit under an hour', () => {
    expect(() => graphSchema.parse(graph({ ...data, timeoutMinutes: 10 }, []))).toThrow();
  });

  it('counts as a wait in a loop', () => {
    const g: FlowGraph = {
      nodes: [
        { id: 'start', type: 'start', position: pos, data: { trigger: 'MANUAL', conditions: [] } },
        { id: 'msg', type: 'message', position: pos, data: { templateKey: 'x', text: null, buttons: [] } },
        { id: 'm', type: 'manual', position: pos, data: data as never },
      ],
      edges: [{ id: 'a', source: 'start', target: 'msg' }, { id: 'b', source: 'msg', target: 'm' }, { id: 'c', source: 'm', target: 'msg', sourceHandle: 'timeout' }],
    };
    expect(hasLoopWithoutWait(g)).toBe(false);
  });
});
