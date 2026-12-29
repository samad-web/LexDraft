import { describe, expect, it } from 'vitest';
import { COL_W, ROW_H, moveAction, placeAfter, readsLeftToRight, ruleEdges, ruleNodes, stepIcon, stepProblem, tidyLayout, triggerIcon } from '../workflow-layout';

describe('tidy layout (left to right)', () => {
  // start → message → wait_reply ─┬ yes → end-a
  //                               └ no  → end-b
  const ids = ['start', 'msg', 'ask', 'a', 'b', 'lonely'];
  const edges = [
    { source: 'start', target: 'msg', sourceHandle: 'next' },
    { source: 'msg', target: 'ask', sourceHandle: 'next' },
    { source: 'ask', target: 'b', sourceHandle: 'opt:1' },
    { source: 'ask', target: 'a', sourceHandle: 'opt:0' },
  ];
  const order = (_s: string, h: string) => (h.startsWith('opt:') ? Number(h.slice(4)) : 0);
  const pos = tidyLayout(ids, edges, 'start', order);

  it('puts each step one column right of the step before it', () => {
    expect(pos.get('start')!.x).toBe(0);
    expect(pos.get('msg')!.x).toBe(COL_W);
    expect(pos.get('ask')!.x).toBe(2 * COL_W);
    expect(pos.get('a')!.x).toBe(3 * COL_W);
  });

  it('keeps the main path on one row', () => {
    expect(pos.get('msg')!.y).toBe(pos.get('start')!.y);
    expect(pos.get('ask')!.y).toBe(pos.get('start')!.y);
  });

  it('stacks branches in output order, centred on the step they leave', () => {
    expect(pos.get('a')!.y).toBeLessThan(pos.get('b')!.y);
    expect(pos.get('b')!.y - pos.get('a')!.y).toBe(ROW_H);
    expect((pos.get('a')!.y + pos.get('b')!.y) / 2).toBe(pos.get('ask')!.y);
  });

  it('puts steps not connected to the start in a last column', () => {
    expect(pos.get('lonely')!.x).toBe(4 * COL_W);
  });

  it('a step several branches join goes right of all of them, between their rows', () => {
    // start → check ─ yes → m1 ─────────────→ wait
    //                └ no → check2 ─ yes → m2 ┘
    const p = tidyLayout(['s', 'c', 'm1', 'c2', 'm2', 'w'], [
      { source: 's', target: 'c' }, { source: 'c', target: 'm1', sourceHandle: 'yes' }, { source: 'c', target: 'c2', sourceHandle: 'no' },
      { source: 'c2', target: 'm2', sourceHandle: 'yes' }, { source: 'm1', target: 'w' }, { source: 'm2', target: 'w' },
    ], 's', (_s, h) => (h === 'no' ? 1 : 0));
    expect(p.get('w')!.x).toBeGreaterThan(p.get('m2')!.x);
    expect(p.get('w')!.y).toBe((p.get('m1')!.y + p.get('m2')!.y) / 2);
  });

  it('survives a loop back to an earlier step', () => {
    const p = tidyLayout(['s', 'w', 'm'], [{ source: 's', target: 'w' }, { source: 'w', target: 'm' }, { source: 'm', target: 'w' }], 's');
    expect([p.get('s')!.x, p.get('w')!.x, p.get('m')!.x]).toEqual([0, COL_W, 2 * COL_W]);
  });
});

describe('reads left to right', () => {
  it('a flow drawn top to bottom does not, so it gets tidied', () => {
    const top = new Map([['a', { x: 0, y: 0 }], ['b', { x: 0, y: 140 }], ['c', { x: 0, y: 280 }]]);
    expect(readsLeftToRight(top, [{ source: 'a', target: 'b' }, { source: 'b', target: 'c' }])).toBe(false);
  });
  it('a flow drawn left to right does', () => {
    const side = new Map([['a', { x: 0, y: 0 }], ['b', { x: 270, y: 0 }]]);
    expect(readsLeftToRight(side, [{ source: 'a', target: 'b' }])).toBe(true);
  });
  it('a lone start node is fine', () => {
    expect(readsLeftToRight(new Map([['a', { x: 0, y: 0 }]]), [])).toBe(true);
  });
});

describe('placing a new node', () => {
  it('goes one column right, on the row of its output', () => {
    expect(placeAfter({ x: 0, y: 0 }, 0, 1, [])).toEqual({ x: COL_W, y: 0 });
    expect(placeAfter({ x: 0, y: 0 }, 0, 2, [])).toEqual({ x: COL_W, y: -ROW_H / 2 });
    expect(placeAfter({ x: 0, y: 0 }, 1, 2, [])).toEqual({ x: COL_W, y: ROW_H / 2 });
  });
  it('moves down instead of covering another node', () => {
    expect(placeAfter({ x: 0, y: 0 }, 0, 1, [{ x: COL_W, y: 0 }])).toEqual({ x: COL_W, y: ROW_H });
  });
});

describe('rules as nodes', () => {
  const rule = { actions: [{ type: 'CREATE_TASK' as const, title: 'Call', dueInHours: 1 }, { type: 'NOTIFY_MANAGERS' as const, title: 'Look' }] };
  it('trigger → only if → each action, in one straight line', () => {
    expect(ruleNodes(rule).map((n) => n.id)).toEqual(['trigger', 'filter', 'action-0', 'action-1']);
    expect(new Set(ruleNodes(rule).map((n) => n.position.y))).toEqual(new Set([0]));
    expect(ruleEdges(rule).map((e) => `${e.source}>${e.target}`)).toEqual(['trigger>filter', 'filter>action-0', 'action-0>action-1']);
  });
  it('moves an action earlier or later, and not past the ends', () => {
    expect(moveAction(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
    expect(moveAction(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b']);
    expect(moveAction(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
  });
});

describe('node icons and problems', () => {
  it('every trigger and step has an icon', () => {
    for (const t of ['LEAD_CREATED', 'STAGE_CHANGED', 'TEMPERATURE_CHANGED', 'MESSAGE_RECEIVED', 'APPOINTMENT_BOOKED', 'APPOINTMENT_REMINDER', 'NO_RESPONSE', 'KEYWORD', 'MANUAL'] as const) {
      expect(triggerIcon(t)).toBeTruthy();
    }
    expect(stepIcon('message', { buttons: [] })).toBe('chat');
    expect(stepIcon('start', { trigger: 'KEYWORD', conditions: [] })).toBe('chat');
  });
  it('flags a message with nothing to send, an unknown template and a missing keyword', () => {
    const keys = new Set(['welcome']);
    expect(stepProblem('message', { templateKey: null, text: '', buttons: [] }, keys)).toMatch(/template or write/);
    expect(stepProblem('message', { templateKey: 'gone', buttons: [] }, keys)).toMatch(/switched off/);
    expect(stepProblem('message', { templateKey: 'welcome', buttons: [] }, keys)).toBeNull();
    expect(stepProblem('start', { trigger: 'KEYWORD', keyword: ' ', conditions: [] }, keys)).toMatch(/keyword/);
    expect(stepProblem('wait', { minutes: 5 }, keys)).toBeNull();
  });
});
