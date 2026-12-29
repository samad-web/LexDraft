import { describe, expect, it } from 'vitest';
import type { AutomationRule, SalesMeta, WaFlow } from '@lexdraft/types';
import { buildWireflow, nodeHeight } from '../wireflow';
import { meta as baseMeta, templates } from './fixtures';

const meta: SalesMeta = {
  ...baseMeta,
  triggers: [
    ...baseMeta.triggers,
    { key: 'MESSAGE_RECEIVED', label: 'Customer sends a message', kind: 'event' },
    { key: 'TEMPERATURE_CHANGED', label: 'Temperature changes', kind: 'event' },
    { key: 'APPOINTMENT_BOOKED', label: 'Demo call booked', kind: 'event' },
  ],
};

const rule = (over: Partial<AutomationRule>): AutomationRule => ({
  id: 'r1', name: 'Confirm demo', description: null, trigger: 'LEAD_CREATED', conditions: [], actions: [], delayMinutes: 0,
  active: true, runCount: 0, lastRunAt: null, lastError: null, createdAt: '2026-12-28T00:00:00Z', ...over,
});

const flow = (over: Partial<WaFlow> & { start?: Record<string, unknown> }): WaFlow => {
  const { start, ...rest } = over;
  return {
    id: 'f1', name: 'Paid: first week', description: null, active: false,
    graph: {
      nodes: [
        { id: 'start', type: 'start', position: { x: 0, y: 0 }, data: { trigger: 'STAGE_CHANGED', conditions: [{ field: 'stage', op: 'eq', value: 'WON' }], ...start } as never },
        { id: 'm1', type: 'message', position: { x: 0, y: 100 }, data: { templateKey: 'welcome', buttons: [] } },
        { id: 'w1', type: 'wait_reply', position: { x: 0, y: 200 }, data: { options: ['Yes'], timeoutMinutes: 60 } },
        { id: 'a1', type: 'action', position: { x: 0, y: 300 }, data: { actions: [{ type: 'SET_STAGE', stage: 'CONTACTED' }, { type: 'SET_TEMPERATURE', temperature: 'WARM' }] } },
      ],
      edges: [],
    },
    settings: { stopStages: ['WON', 'LOST', 'DISQUALIFIED'] },
    stats: { active: 2, waiting: 1, completed: 0, stopped: 0, failed: 0 },
    createdAt: '2026-12-28T00:00:00Z', updatedAt: '2026-12-28T00:00:00Z',
    ...rest,
  };
};

const find = (g: ReturnType<typeof buildWireflow>, id: string) => g.nodes.find((n) => n.id === id);
const wire = (g: ReturnType<typeof buildWireflow>, source: string, target: string) => g.edges.filter((e) => e.source === source && e.target === target);

describe('buildWireflow', () => {
  it('always draws the sources, the pipeline and one node per trigger, wired together', () => {
    const g = buildWireflow({ meta, rules: [], flows: [], templates });
    for (const id of ['src:signup', 'src:payment', 'src:whatsapp', 'src:scheduler', 'pipeline', 'ev:LEAD_CREATED', 'ev:NO_RESPONSE']) {
      expect(find(g, id), id).toBeTruthy();
    }
    expect(wire(g, 'src:signup', 'pipeline')[0]?.label).toBe('New');
    expect(wire(g, 'src:signup', 'ev:LEAD_CREATED')).toHaveLength(1);
    expect(wire(g, 'src:payment', 'pipeline')[0]?.label).toBe('Paid');
    expect(wire(g, 'pipeline', 'ev:STAGE_CHANGED')).toHaveLength(1);
    expect(wire(g, 'src:scheduler', 'ev:APPOINTMENT_REMINDER')).toHaveLength(1);
    // The pipeline lists the stages from meta, in order.
    expect(find(g, 'pipeline')!.data.lines).toEqual(['Fresh → Spoke to → Qualified →', 'Demo booked → Demo done → Plan chosen', 'then Paid or Lost']);
    expect(find(g, 'ev:NO_RESPONSE')!.data.subtitle).toBe('Nothing listens yet');
    // No actions or outputs without rules or flows.
    expect(g.nodes.some((n) => n.data.kind === 'action' || n.data.kind === 'output')).toBe(false);
  });

  it('wires an active rule from its event to its actions and outputs, naming the template', () => {
    const g = buildWireflow({
      meta, templates,
      rules: [rule({ actions: [{ type: 'SEND_MESSAGE', templateKey: 'welcome' }, { type: 'NOTIFY_MANAGERS', title: 'New lead' }] })],
      flows: [],
    });
    expect(wire(g, 'ev:LEAD_CREATED', 'rule:r1')[0]).toMatchObject({ on: true });
    expect(wire(g, 'rule:r1', 'act:SEND_MESSAGE')[0]).toMatchObject({ on: true, label: 'Welcome' });
    expect(wire(g, 'act:SEND_MESSAGE', 'out:whatsapp')[0]?.on).toBe(true);
    expect(wire(g, 'act:NOTIFY_MANAGERS', 'out:team')).toHaveLength(1);
    expect(find(g, 'ev:LEAD_CREATED')!.data.subtitle).toBe('1 rule');
    expect(find(g, 'rule:r1')!.data).toMatchObject({ on: true, href: '/admin/sales/automations' });
    expect(find(g, 'out:whatsapp')!.data.subtitle).toContain('test mode');
  });

  it('draws a switched-off rule and its wires as off', () => {
    const g = buildWireflow({ meta, templates, flows: [], sendMode: 'live', rules: [rule({ active: false, actions: [{ type: 'CREATE_TASK', title: 'Call', dueInHours: 2 }] })] });
    expect(find(g, 'rule:r1')!.data.on).toBe(false);
    expect(wire(g, 'ev:LEAD_CREATED', 'rule:r1')[0]?.on).toBe(false);
    expect(find(g, 'act:CREATE_TASK')!.data.on).toBe(false);
    expect(wire(g, 'act:CREATE_TASK', 'out:tasks')[0]?.on).toBe(false);
  });

  it('wires a flow: its start event, replies from WhatsApp, its messages and actions, and the loops back', () => {
    const g = buildWireflow({ meta, templates, rules: [], flows: [flow({ active: true })] });
    expect(wire(g, 'ev:STAGE_CHANGED', 'flow:f1')[0]?.on).toBe(true);
    expect(wire(g, 'src:whatsapp', 'flow:f1')[0]?.label).toBe('reply');
    expect(wire(g, 'flow:f1', 'act:SEND_MESSAGE')).toHaveLength(1);
    const loop = wire(g, 'act:SET_STAGE', 'pipeline')[0];
    expect(loop).toMatchObject({ loop: true, on: true });
    expect(wire(g, 'act:SET_TEMPERATURE', 'ev:TEMPERATURE_CHANGED')[0]?.loop).toBe(true);
    const d = find(g, 'flow:f1')!.data;
    expect(d.href).toBe('/admin/sales/flows/f1');
    expect(d.subtitle).toBe('On · 1 message · 1 wait · 3 running');
    expect(d.lines).toEqual(['If Stage is Paid']);
  });

  it('wires keyword flows from the message event and manual flows from the sales team', () => {
    const g = buildWireflow({
      meta, templates, rules: [],
      flows: [flow({ id: 'k', start: { trigger: 'KEYWORD', keyword: 'demo', conditions: [] } }), flow({ id: 'm', start: { trigger: 'MANUAL', conditions: [] } })],
    });
    expect(wire(g, 'ev:MESSAGE_RECEIVED', 'flow:k')[0]?.label).toBe('“demo”');
    expect(wire(g, 'src:team', 'flow:m')[0]?.label).toBe('start a flow');
  });

  it('gives every wire two existing ends, unique ids, and no overlapping cards', () => {
    const g = buildWireflow({
      meta, templates,
      rules: [rule({}), rule({ id: 'r2', trigger: 'NO_RESPONSE', delayMinutes: 4320, actions: [{ type: 'SET_FOLLOW_UP', inHours: 24 }] })],
      flows: [flow({}), flow({ id: 'f2', start: { trigger: 'LEAD_CREATED', conditions: [] } })],
    });
    const ids = new Set(g.nodes.map((n) => n.id));
    expect(ids.size).toBe(g.nodes.length);
    expect(new Set(g.edges.map((e) => e.id)).size).toBe(g.edges.length);
    for (const e of g.edges) {
      expect(ids.has(e.source), e.id).toBe(true);
      expect(ids.has(e.target), e.id).toBe(true);
    }
    const byX = new Map<number, typeof g.nodes>();
    for (const n of g.nodes) byX.set(n.position.x, [...(byX.get(n.position.x) ?? []), n]);
    for (const list of byX.values()) {
      const sorted = [...list].sort((a, b) => a.position.y - b.position.y);
      for (let i = 1; i < sorted.length; i++) {
        expect(sorted[i]!.position.y).toBeGreaterThanOrEqual(sorted[i - 1]!.position.y + nodeHeight(sorted[i - 1]!.data));
      }
    }
    expect(find(g, 'rule:r2')!.data.subtitle).toBe('On · 72 h');
  });
});
