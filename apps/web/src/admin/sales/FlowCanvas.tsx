import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background, Controls, MiniMap, ReactFlow, useEdgesState, useNodesInitialized, useNodesState, useReactFlow,
  type Connection, type Edge, type EdgeChangeset, type Node, type NodeChangeset,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Icon } from '@lexdraft/ui';
import type {
  FlowActionData, FlowConditionData, FlowEdge, FlowGraph, FlowManualData, FlowMessageData, FlowNodeData, FlowNodeType, FlowStartData,
  FlowWaitData, FlowWaitReplyData, SalesMeta, SalesStage, SalesTemplate, WaFlow,
} from '@lexdraft/types';
import { useUIStore } from '@/store/ui';
import { errorText, problemsFrom, salesApi, salesKeys, useSalesMutation } from '../sales-queries';
import { describeCondition, duration } from './describe';
import { ActionsEditor, ConditionsEditor, Switch } from './editors';
import {
  MAX_BUTTONS, MAX_BUTTON_LENGTH, PALETTE, STEP_LABEL, blankStep, connect, keepValidEdges, newStepId, outputsOf, removeOptionEdges, summarizeStep,
} from './flow-graph';
import { WF_CSS, WF_EDGE_OPTIONS, WF_NODE_TYPES, WfActions, WfDrawer, WfPicker, type PickOption, type WfNode, type WfView } from './wf-nodes';
import { placeAfter, readsLeftToRight, stepIcon, stepProblem, tidyLayout, type XY } from './workflow-layout';
import { FlowTestDialog } from './FlowTestDialog';

// A WhatsApp flow as nodes (n8n style). Press + on a node to add the next
// step, drag from a dot to a dot to connect, click a node to change it.
// Must be inside a ReactFlowProvider.

/** Below this, node names are too small to read. */
const MIN_READABLE_ZOOM = 0.7;

type StepData = { step: FlowNodeData; stepType: FlowNodeType };
type StepNode = Node<StepData, 'wf'>;

type Panel =
  | { kind: 'node'; id: string }
  | { kind: 'edge'; id: string }
  | { kind: 'pick'; from: { id: string; handle: string } | null }
  | { kind: 'settings' }
  | null;

/** The steps the picker offers, in words. */
export const STEP_PICKS: PickOption[] = [
  { key: 'message', icon: 'chat', label: 'Send WhatsApp message', hint: 'A message template, or your own words within 24 hours of their last message. Can carry reply buttons.' },
  { key: 'manual', icon: 'user', label: 'Manual step (a person sends it)', hint: 'Makes a task for the lead’s owner with the message filled in. They send it from their phone in one tap and mark it done; the flow then carries on.' },
  { key: 'wait', icon: 'limitation', label: 'Wait', hint: 'Pause for minutes, hours or days, then carry on.' },
  { key: 'wait_reply', icon: 'inbox', label: 'Wait for reply', hint: 'Wait for their answer and follow it: one output per answer, plus “any other reply” and “no reply”.' },
  { key: 'condition', icon: 'swap', label: 'Check (if / else)', hint: 'Split by the lead: stage, temperature, source, account type… Yes goes one way, No the other.' },
  { key: 'action', icon: 'flag', label: 'Do something', hint: 'Make a task, alert the team, set a follow-up, mark hot or cold, or move the stage.' },
  { key: 'end', icon: 'check', label: 'End', hint: 'The flow finishes here.' },
];

const toNodes = (g: FlowGraph): StepNode[] =>
  g.nodes.map((n) => ({ id: n.id, type: 'wf', position: n.position, data: { step: n.data, stepType: n.type }, deletable: n.type !== 'start' }));
const toEdges = (es: FlowEdge[]): Edge[] => es.map((e) => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle ?? 'next' }));
const plainEdges = (edges: Edge[]): FlowEdge[] => edges.map((e) => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle ?? 'next' }));
const toGraph = (nodes: StepNode[], edges: Edge[]): FlowGraph => ({
  nodes: nodes.map((n) => ({ id: n.id, type: n.data.stepType, position: { x: Math.round(n.position.x), y: Math.round(n.position.y) }, data: n.data.step })),
  edges: plainEdges(edges),
});

/** Saved positions, or a tidy left-to-right layout when the flow was drawn top to bottom. */
function initialNodes(g: FlowGraph): StepNode[] {
  const nodes = toNodes(g);
  const saved = new Map(g.nodes.map((n) => [n.id, n.position]));
  if (readsLeftToRight(saved, g.edges)) return nodes;
  return withTidyPositions(nodes, g.edges);
}

function withTidyPositions(nodes: StepNode[], edges: FlowEdge[]): StepNode[] {
  const order = (source: string, handle: string) => {
    const n = nodes.find((x) => x.id === source);
    return n ? outputsOf(n.data.stepType, n.data.step).findIndex((o) => o.id === handle) : 0;
  };
  const pos = tidyLayout(nodes.map((n) => n.id), edges, nodes.find((n) => n.data.stepType === 'start')?.id, order);
  return nodes.map((n) => ({ ...n, position: pos.get(n.id) ?? n.position }));
}

/** Node title, shown under the tile. The summary goes under it. */
function stepTitle(type: FlowNodeType, data: FlowNodeData, meta: SalesMeta): string {
  switch (type) {
    case 'start': {
      const d = data as FlowStartData;
      return d.trigger === 'MANUAL' ? 'Started by hand' : d.trigger === 'KEYWORD' ? `They send “${d.keyword || '…'}”` : meta.triggers.find((t) => t.key === d.trigger)?.label ?? d.trigger;
    }
    case 'message': return 'Send WhatsApp';
    case 'manual': return 'Manual step';
    case 'wait': return `Wait ${duration((data as FlowWaitData).minutes || 0)}`;
    case 'wait_reply': return 'Wait for reply';
    case 'condition': return 'Check';
    case 'action': {
      const acts = (data as FlowActionData).actions ?? [];
      return acts.length ? `${meta.actionLabels[acts[0]!.type]}${acts.length > 1 ? ` +${acts.length - 1}` : ''}` : 'Do something';
    }
    case 'end': return 'End';
  }
}

function startSubtitle(d: FlowStartData, meta: SalesMeta): string {
  const conds = d.conditions ?? [];
  return conds.length ? `Only if ${conds.map((c) => describeCondition(meta, c)).join(' and ')}` : 'Any lead';
}

export function FlowCanvas({ flow, meta, templates, onDirtyChange }: {
  flow: WaFlow; meta: SalesMeta; templates: SalesTemplate[]; onDirtyChange?: (dirty: boolean) => void;
}) {
  const showToast = useUIStore((s) => s.showToast);
  const rf = useReactFlow();
  const [nodes, setNodes, onNodesChangeBase] = useNodesState<StepNode>(initialNodes(flow.graph));
  const [edges, setEdges, onEdgesChangeBase] = useEdgesState<Edge>(toEdges(flow.graph.edges));
  const [name, setName] = useState(flow.name);
  const [description, setDescription] = useState(flow.description ?? '');
  const [stopStages, setStopStages] = useState<SalesStage[]>(flow.settings.stopStages);
  const [dirty, setDirty] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [problems, setProblems] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const save = useSalesMutation(
    (patch: Parameters<typeof salesApi.updateFlow>[1]) => salesApi.updateFlow(flow.id, patch),
    [salesKeys.flows, salesKeys.flow(flow.id)],
  );
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);

  // Open at a size people can read: the whole flow if it fits, else its start, and pan from there.
  const box = useRef<HTMLDivElement>(null);
  const ready = useNodesInitialized();
  const viewed = useRef(false);
  useEffect(() => {
    if (!ready || viewed.current) return;
    viewed.current = true;
    void (async () => {
      await rf.fitView({ padding: 0.2, maxZoom: 1 });
      if (rf.getZoom() >= MIN_READABLE_ZOOM) return;
      const start = nodes.find((n) => n.data.stepType === 'start') ?? nodes[0];
      if (!start) return;
      const z = 0.85;
      await rf.setViewport({ x: 70 - start.position.x * z, y: (box.current?.clientHeight ?? 600) / 2 - (start.position.y + 46) * z, zoom: z });
    })();
  }, [ready, rf, nodes]);

  const templateKeys = useMemo(() => new Set(templates.filter((t) => t.active).map((t) => t.key)), [templates]);

  const onNodesChange = useCallback((changes: NodeChangeset<WfNode>) => {
    if (changes.toArray().some((c) => c.type !== 'select' && c.type !== 'dimensions')) setDirty(true);
    onNodesChangeBase(changes as unknown as NodeChangeset<StepNode>);
  }, [onNodesChangeBase]);
  const onEdgesChange = useCallback((changes: EdgeChangeset<Edge>) => {
    if (changes.toArray().some((c) => c.type !== 'select')) setDirty(true);
    onEdgesChangeBase(changes);
  }, [onEdgesChangeBase]);
  const onConnect = useCallback((c: Connection) => {
    setEdges((es) => toEdges(connect(plainEdges(es), { source: c.source, target: c.target, sourceHandle: c.sourceHandle ?? null })));
    setDirty(true);
  }, [setEdges]);

  // What each tile shows: icon, title, summary, outputs, and which outputs are free (+).
  const shownNodes = useMemo<WfNode[]>(() => nodes.map((n) => {
    const { stepType: t, step } = n.data;
    const outs = outputsOf(t, step);
    const view: WfView = {
      icon: stepIcon(t, step),
      title: stepTitle(t, step, meta),
      subtitle: t === 'end' ? undefined : t === 'wait' ? 'then carry on' : t === 'start' ? startSubtitle(step as FlowStartData, meta) : summarizeStep({ type: t, data: step }, meta, templates),
      kind: t === 'start' ? 'trigger' : t === 'end' ? 'end' : 'step',
      outputs: outs.map((o) => ({ id: o.id, label: o.label })),
      hasInput: t !== 'start',
      connected: edges.filter((e) => e.source === n.id).map((e) => e.sourceHandle ?? 'next'),
      problem: stepProblem(t, step, templateKeys),
      canAdd: true,
      canDelete: t !== 'start',
    };
    return { ...n, data: { ...n.data, view } } as unknown as WfNode;
  }), [nodes, edges, meta, templates, templateKeys]);

  const shownEdges = useMemo(() => edges.map((e) => ({
    ...e,
    selected: panel?.kind === 'edge' && panel.id === e.id,
    style: panel?.kind === 'edge' && panel.id === e.id ? { stroke: 'var(--text-primary)', strokeWidth: 3 } : undefined,
  })), [edges, panel]);

  const selectedNode = panel?.kind === 'node' ? nodes.find((n) => n.id === panel.id) ?? null : null;

  function updateStep(id: string, step: FlowNodeData, edgeFix?: (es: FlowEdge[]) => FlowEdge[]) {
    const next = nodes.map((n) => (n.id === id ? { ...n, data: { ...n.data, step } } : n));
    setNodes(next);
    setEdges((es) => {
      const fixed = edgeFix ? edgeFix(plainEdges(es)) : plainEdges(es);
      return toEdges(keepValidEdges(fixed, next.map((n) => ({ id: n.id, type: n.data.stepType, data: n.data.step }))));
    });
    setDirty(true);
  }

  function addStep(type: FlowNodeType, from: { id: string; handle: string } | null) {
    const id = newStepId(type, nodes.map((n) => n.id));
    const taken: XY[] = nodes.map((n) => n.position);
    const source = from ? nodes.find((n) => n.id === from.id) : null;
    let position: XY;
    if (source) {
      const outs = outputsOf(source.data.stepType, source.data.step);
      position = placeAfter(source.position, Math.max(0, outs.findIndex((o) => o.id === from!.handle)), outs.length, taken);
    } else {
      // Not hung from a node: to the right of everything, on the start's row.
      const right = nodes.reduce((m, n) => Math.max(m, n.position.x), 0);
      position = placeAfter({ x: right, y: nodes.find((n) => n.data.stepType === 'start')?.position.y ?? 0 }, 0, 1, taken);
    }
    setNodes((ns) => [...ns.map((n) => ({ ...n, selected: false })), { id, type: 'wf', position, data: { step: blankStep(type, meta, templates), stepType: type }, selected: true }]);
    if (source) setEdges((es) => toEdges(connect(plainEdges(es), { source: source.id, target: id, sourceHandle: from!.handle })));
    setPanel({ kind: 'node', id });
    setDirty(true);
    // Bring the new node into view.
    setTimeout(() => void rf.setCenter(position.x + 46, position.y + 46, { zoom: Math.max(rf.getZoom(), 0.8), duration: 300 }), 30);
  }

  const deleteStep = useCallback((id: string) => {
    setNodes((ns) => ns.filter((n) => n.id !== id));
    setEdges((es) => es.filter((e) => e.source !== id && e.target !== id));
    setPanel((p) => (p?.kind === 'node' && p.id === id ? null : p));
    setDirty(true);
  }, [setNodes, setEdges]);

  const actions = useMemo(() => ({
    onAdd: (nodeId: string, handle: string) => setPanel({ kind: 'pick', from: { id: nodeId, handle } }),
    onDelete: deleteStep,
  }), [deleteStep]);

  function tidy() {
    setNodes((ns) => withTidyPositions(ns, plainEdges(edges)));
    setDirty(true);
    setTimeout(() => void rf.fitView({ padding: 0.2, duration: 300 }), 30);
  }

  function doSave(after?: () => void) {
    setError(null);
    setProblems(null);
    save.mutate({ name: name.trim(), description: description.trim() || null, graph: toGraph(nodes, edges), settings: { stopStages } }, {
      onSuccess: () => { setDirty(false); showToast({ type: 'sage', text: 'Flow saved' }); after?.(); },
      onError: (err) => {
        const list = problemsFrom(err);
        if (list.length) setProblems(list);
        else setError(errorText(err, 'Couldn’t save the flow'));
      },
    });
  }

  async function check() {
    setError(null);
    try {
      setProblems((await salesApi.flowProblems(flow.id)).problems);
    } catch (err) {
      setError(errorText(err, 'Couldn’t check the flow'));
    }
  }

  const pickFrom = panel?.kind === 'pick' ? panel.from : null;
  const pickOptions = pickFrom
    ? STEP_PICKS
    : STEP_PICKS.filter((p) => PALETTE.includes(p.key as FlowNodeType));

  return (
    <div className="col" style={{ gap: 10 }}>
      <style>{WF_CSS}</style>
      <div className="card" style={{ padding: 12, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label className="col" style={{ gap: 4, fontSize: 12, flex: '1 1 200px' }}>Flow name
          <input className="input" value={name} maxLength={120} onChange={(e) => { setName(e.target.value); setDirty(true); }} />
        </label>
        <label className="col" style={{ gap: 4, fontSize: 12, flex: '2 1 260px' }}>What it is for
          <input className="input" value={description} maxLength={500} onChange={(e) => { setDescription(e.target.value); setDirty(true); }} />
        </label>
        <FlowSwitch flow={flow} dirty={dirty} />
        <button type="button" className="btn btn-sm" onClick={() => (dirty ? doSave(() => void check()) : void check())} disabled={save.isPending}>
          {dirty ? 'Save and check' : 'Check'}
        </button>
        <button type="button" className="btn btn-sm" onClick={() => setTesting(true)} disabled={dirty}
          title={dirty ? 'Save first: the test runs the saved flow' : 'Run the whole flow on your own WhatsApp number now, waits skipped'}>
          Test on my phone
        </button>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => doSave()} disabled={save.isPending || !dirty}>
          {save.isPending ? 'Saving…' : dirty ? 'Save' : 'Saved'}
        </button>
      </div>

      {problems && (problems.length
        ? <div role="alert" className="body-sm" style={{ padding: '8px 12px', border: '1px dashed var(--border-strong)', borderRadius: 'var(--radius-sm)' }}>
            <strong>Fix this first:</strong>
            <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{problems.map((p, i) => <li key={i}>{p}</li>)}</ul>
          </div>
        : <p role="status" className="body-sm" style={{ margin: 0 }}>No problems found. It can be switched on.</p>)}
      {error && <p role="alert" className="body-sm" style={{ margin: 0, fontWeight: 600 }}>{error}</p>}
      {testing && <FlowTestDialog flow={flow} onClose={() => setTesting(false)} />}

      <div ref={box} className="card wf-canvas" style={{ position: 'relative', height: 'max(560px, calc(100vh - 300px))', padding: 0, overflow: 'hidden' }} data-testid="flow-canvas">
        <WfActions.Provider value={actions}>
          <ReactFlow<WfNode, Edge>
            nodes={shownNodes} edges={shownEdges} nodeTypes={WF_NODE_TYPES}
            onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={onConnect}
            onNodeClick={(_e, n) => setPanel({ kind: 'node', id: n.id })}
            onEdgeClick={(_e, ed) => setPanel({ kind: 'edge', id: ed.id })}
            onPaneClick={() => setPanel(null)}
            onNodesDelete={(gone) => setPanel((p) => (p?.kind === 'node' && gone.some((n) => n.id === p.id) ? null : p))}
            deleteKeyCode={['Backspace', 'Delete']}
            defaultEdgeOptions={WF_EDGE_OPTIONS}
            minZoom={0.25} proOptions={{ hideAttribution: true }}>
            <Background gap={24} size={1.5} />
            <Controls showInteractive={false} />
            <MiniMap pannable zoomable />
          </ReactFlow>
        </WfActions.Provider>

        <div style={{ position: 'absolute', top: 12, left: 12, display: 'flex', gap: 6, zIndex: 4, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setPanel({ kind: 'pick', from: null })}>
            <Icon name="plus" size={14} /> Add node
          </button>
          <button type="button" className="btn btn-sm" style={{ background: 'var(--bg-surface)' }} onClick={tidy}>Tidy up</button>
          <button type="button" className="btn btn-sm" style={{ background: 'var(--bg-surface)' }} onClick={() => setPanel({ kind: 'settings' })}>When it stops</button>
        </div>

        {panel?.kind === 'pick' && (
          <WfDrawer title="What happens next?" onClose={() => setPanel(null)}>
            {!pickFrom && <p className="muted" style={{ fontSize: 12, margin: 0 }}>It is added on its own. Drag from the dot on the right of a node to the dot on its left to connect it, or use the + on a node instead.</p>}
            <WfPicker options={pickOptions} onPick={(k) => addStep(k as FlowNodeType, pickFrom)} />
          </WfDrawer>
        )}
        {selectedNode && (
          <WfDrawer title={STEP_LABEL[selectedNode.data.stepType]} onClose={() => setPanel(null)}>
            <StepEditor key={selectedNode.id} nodeId={selectedNode.id} type={selectedNode.data.stepType} data={selectedNode.data.step} meta={meta} templates={templates}
              onChange={(step, edgeFix) => updateStep(selectedNode.id, step, edgeFix)} />
            {selectedNode.data.stepType !== 'start' && (
              <button type="button" className="btn btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => deleteStep(selectedNode.id)}>
                <Icon name="trash" size={14} /> Delete this node
              </button>
            )}
            <p className="muted" style={{ fontSize: 11, margin: 0 }}>Changes show on the canvas straight away. Press Save to keep them.</p>
          </WfDrawer>
        )}
        {panel?.kind === 'edge' && (
          <WfDrawer title="Connection" onClose={() => setPanel(null)}>
            <button type="button" className="btn btn-sm" style={{ alignSelf: 'flex-start' }}
              onClick={() => { setEdges((es) => es.filter((e) => e.id !== panel.id)); setPanel(null); setDirty(true); }}>
              Remove connection
            </button>
          </WfDrawer>
        )}
        {panel?.kind === 'settings' && (
          <WfDrawer title="When the flow stops" onClose={() => setPanel(null)}>
            <StopStages meta={meta} value={stopStages} onChange={(v) => { setStopStages(v); setDirty(true); }} />
          </WfDrawer>
        )}
      </div>
      <p className="muted" style={{ fontSize: 12, margin: 0 }}>
        Drag the empty canvas to move around (the small map shows where you are). Press <strong>+</strong> on a node to add the next step. Drag from a dot on the right of a node to the dot on the left of another to connect them. Click a node to change it; select a node or line and press Delete to remove it.
      </p>
    </div>
  );
}

function FlowSwitch({ flow, dirty }: { flow: WaFlow; dirty: boolean }) {
  const showToast = useUIStore((s) => s.showToast);
  const toggle = useSalesMutation((active: boolean) => salesApi.updateFlow(flow.id, { active }), [salesKeys.flows, salesKeys.flow(flow.id)]);
  return (
    <div className="col" style={{ gap: 4, fontSize: 12 }}>
      <span>{dirty ? 'Save first' : `Switched ${flow.active ? 'on' : 'off'}`}</span>
      <Switch on={flow.active} label="Flow on or off" disabled={toggle.isPending || dirty}
        onToggle={() => toggle.mutate(!flow.active, {
          onError: (err) => {
            const list = problemsFrom(err);
            showToast(list.length
              ? { type: 'amber', text: `Fix ${list.length} thing${list.length > 1 ? 's' : ''} first: ${list[0]}` }
              : { type: 'vermillion', text: errorText(err, 'Couldn’t change the flow') });
          },
        })} />
    </div>
  );
}

function StopStages({ meta, value, onChange }: { meta: SalesMeta; value: SalesStage[]; onChange: (v: SalesStage[]) => void }) {
  return (
    <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
      <legend className="eyebrow" style={{ marginBottom: 6 }}>Stop the flow when the lead reaches</legend>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
        {meta.stages.map((s) => {
          const on = value.includes(s.key);
          return (
            <button key={s.key} type="button" className="badge" aria-pressed={on}
              style={{ cursor: 'pointer', background: on ? 'var(--text-primary)' : undefined, color: on ? 'var(--bg-surface)' : undefined }}
              onClick={() => onChange(on ? value.filter((k) => k !== s.key) : [...value, s.key])}>
              {s.label}
            </button>
          );
        })}
      </div>
      <p className="muted" style={{ fontSize: 11, margin: '6px 0 0' }}>A STOP message from the customer always ends it.</p>
    </fieldset>
  );
}

// ---- node settings (the drawer) -------------------------------------------------

function StepEditor({ nodeId, type, data, meta, templates, onChange }: {
  nodeId: string; type: FlowNodeType; data: FlowNodeData; meta: SalesMeta; templates: SalesTemplate[];
  onChange: (next: FlowNodeData, edgeFix?: (es: FlowEdge[]) => FlowEdge[]) => void;
}) {
  const field = { gap: 4, fontSize: 12 } as const;
  switch (type) {
    case 'start': {
      const d = data as FlowStartData;
      const events = meta.triggers.filter((t) => t.kind === 'event');
      return (
        <div className="col" style={{ gap: 10 }}>
          <label className="col" style={field}>Starts when
            <select className="input" value={d.trigger} onChange={(e) => onChange({ ...d, trigger: e.target.value as FlowStartData['trigger'] })}>
              <option value="MANUAL">Started by hand only</option>
              <option value="KEYWORD">They send a keyword</option>
              {events.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
          </label>
          {d.trigger === 'KEYWORD' && (
            <label className="col" style={field}>Keyword
              <input className="input" maxLength={40} value={d.keyword ?? ''} placeholder="DEMO" onChange={(e) => onChange({ ...d, keyword: e.target.value })} />
            </label>
          )}
          <div className="col" style={field}>Only for leads where (all must match)
            <ConditionsEditor meta={meta} value={d.conditions ?? []} onChange={(conditions) => onChange({ ...d, conditions })} emptyText="Any lead." />
          </div>
        </div>
      );
    }
    case 'message': {
      const d = data as FlowMessageData;
      const useText = d.templateKey == null;
      const tpl = templates.find((t) => t.key === d.templateKey);
      return (
        <div className="col" style={{ gap: 10 }}>
          <div style={{ display: 'flex', gap: 12, fontSize: 12 }}>
            <label><input type="radio" checked={!useText} onChange={() => onChange({ ...d, templateKey: templates.find((t) => t.active)?.key ?? '', text: null })} /> Template</label>
            <label><input type="radio" checked={useText} onChange={() => onChange({ ...d, templateKey: null, text: d.text ?? '' })} /> Own words</label>
          </div>
          {useText ? (
            <label className="col" style={field}>Message
              <textarea className="input" rows={5} maxLength={1024} value={d.text ?? ''} onChange={(e) => onChange({ ...d, text: e.target.value })} />
              <span className="muted" style={{ fontSize: 11 }}>Own words go only within 24 hours of their last message. Use a template with a Wasi template for later.</span>
            </label>
          ) : (
            <label className="col" style={field}>Template
              <select className="input" value={d.templateKey ?? ''} onChange={(e) => onChange({ ...d, templateKey: e.target.value })}>
                <option value="">Choose a template</option>
                {templates.map((t) => <option key={t.key} value={t.key}>{t.name}{t.active ? '' : ' (off)'}{t.wasiTemplate ? '' : ' (24h only)'}</option>)}
              </select>
              {tpl && <span className="muted" style={{ fontSize: 12, whiteSpace: 'pre-wrap', padding: 8, border: '1px solid var(--border-subtle)', borderRadius: 8 }}>{tpl.body}</span>}
            </label>
          )}
          <div className="col" style={field}>Reply buttons (up to {MAX_BUTTONS}, {MAX_BUTTON_LENGTH} letters each, 24h only)
            {(d.buttons ?? []).map((b, i) => (
              <div key={i} style={{ display: 'flex', gap: 6 }}>
                <input className="input" style={{ flex: 1 }} maxLength={MAX_BUTTON_LENGTH} value={b} aria-label={`Button ${i + 1}`}
                  onChange={(e) => onChange({ ...d, buttons: d.buttons.map((x, j) => (j === i ? e.target.value : x)) })} />
                <button type="button" className="btn btn-ghost btn-sm" aria-label={`Remove button ${i + 1}`} onClick={() => onChange({ ...d, buttons: d.buttons.filter((_x, j) => j !== i) })}>✕</button>
              </div>
            ))}
            {(d.buttons ?? []).length < MAX_BUTTONS && (
              <button type="button" className="btn btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => onChange({ ...d, buttons: [...(d.buttons ?? []), ''] })}>+ Button</button>
            )}
            <span className="muted" style={{ fontSize: 11 }}>To follow the button they tap, add a Wait-for-reply node next with the same answers.</span>
          </div>
        </div>
      );
    }
    case 'manual': {
      const d = data as FlowManualData;
      const useText = d.templateKey == null;
      const tpl = templates.find((t) => t.key === d.templateKey);
      const hours = Math.round((d.timeoutMinutes || 0) / 60);
      return (
        <div className="col" style={{ gap: 10 }}>
          <p className="muted" style={{ fontSize: 12, margin: 0, lineHeight: 1.5 }}>
            A person sends this one. The lead’s owner (or every admin, when nobody is assigned) gets a task with the message filled in,
            opens WhatsApp in one tap, sends it and marks the task done. Then the flow carries on along “Done”.
          </p>
          <label className="col" style={field}>Task title
            <input className="input" maxLength={120} value={d.title} placeholder="Call, then send the plans" onChange={(e) => onChange({ ...d, title: e.target.value })} />
          </label>
          <div style={{ display: 'flex', gap: 12, fontSize: 12 }}>
            <label><input type="radio" checked={!useText} onChange={() => onChange({ ...d, templateKey: templates.find((t) => t.active)?.key ?? '', text: null })} /> Template</label>
            <label><input type="radio" checked={useText} onChange={() => onChange({ ...d, templateKey: null, text: d.text ?? '' })} /> Own words</label>
          </div>
          {useText ? (
            <label className="col" style={field}>Message to send
              <textarea className="input" rows={5} maxLength={1024} value={d.text ?? ''} onChange={(e) => onChange({ ...d, text: e.target.value })} />
              <span className="muted" style={{ fontSize: 11 }}>{'{{name}}'} and the other variables are filled in for each lead.</span>
            </label>
          ) : (
            <label className="col" style={field}>Template
              <select className="input" value={d.templateKey ?? ''} onChange={(e) => onChange({ ...d, templateKey: e.target.value })}>
                <option value="">Choose a template</option>
                {templates.map((t) => <option key={t.key} value={t.key}>{t.name}{t.active ? '' : ' (off)'}</option>)}
              </select>
              {tpl && <span className="muted" style={{ fontSize: 12, whiteSpace: 'pre-wrap', padding: 8, border: '1px solid var(--border-subtle)', borderRadius: 8 }}>{tpl.body}</span>}
            </label>
          )}
          <label className="col" style={field}>If not done, carry on after (hours)
            <input className="input" type="number" min={1} max={720} value={hours}
              onChange={(e) => onChange({ ...d, timeoutMinutes: Math.min(720, Math.max(1, Math.round(Number(e.target.value) || 1))) * 60 })} />
            <span className="muted">{duration(d.timeoutMinutes || 0)}, then “Not done in time” (or “Done” when that output is not connected)</span>
          </label>
        </div>
      );
    }
    case 'wait': {
      const d = data as FlowWaitData;
      return (
        <label className="col" style={field}>Wait (minutes)
          <input className="input" type="number" min={1} value={d.minutes} onChange={(e) => onChange({ minutes: Math.max(1, Math.round(Number(e.target.value) || 1)) })} />
          <span className="muted">{duration(d.minutes || 0)} · 60 = 1 hour, 1440 = 1 day</span>
        </label>
      );
    }
    case 'wait_reply': {
      const d = data as FlowWaitReplyData;
      return (
        <div className="col" style={{ gap: 10 }}>
          <div className="col" style={field}>Answers to follow (each gets its own output)
            {(d.options ?? []).map((o, i) => (
              <div key={i} style={{ display: 'flex', gap: 6 }}>
                <input className="input" style={{ flex: 1 }} maxLength={MAX_BUTTON_LENGTH} value={o} aria-label={`Answer ${i + 1}`}
                  onChange={(e) => onChange({ ...d, options: d.options.map((x, j) => (j === i ? e.target.value : x)) })} />
                <button type="button" className="btn btn-ghost btn-sm" aria-label={`Remove answer ${i + 1}`}
                  onClick={() => onChange({ ...d, options: d.options.filter((_x, j) => j !== i) }, (es) => removeOptionEdges(es, nodeId, i))}>✕</button>
              </div>
            ))}
            {(d.options ?? []).length < 10 && (
              <button type="button" className="btn btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => onChange({ ...d, options: [...(d.options ?? []), ''] })}>+ Answer</button>
            )}
            <span className="muted" style={{ fontSize: 11 }}>A reply matches by button text, the option number, or a word in it. Anything else goes to “Any other reply”.</span>
          </div>
          <label className="col" style={field}>Give up after (minutes, at least 5)
            <input className="input" type="number" min={5} value={d.timeoutMinutes}
              onChange={(e) => onChange({ ...d, timeoutMinutes: Math.max(5, Math.round(Number(e.target.value) || 5)) })} />
            <span className="muted">{duration(d.timeoutMinutes || 0)}, then “No reply”</span>
          </label>
        </div>
      );
    }
    case 'condition': {
      const d = data as FlowConditionData;
      return (
        <div className="col" style={field}>Yes when all of these match, otherwise No
          <ConditionsEditor meta={meta} value={d.conditions ?? []} onChange={(conditions) => onChange({ conditions })} emptyText="Add at least one check." />
        </div>
      );
    }
    case 'action': {
      const d = data as FlowActionData;
      return (
        <div className="col" style={field}>Do these, in order
          <ActionsEditor meta={meta} templates={templates} value={d.actions ?? []} onChange={(actions) => onChange({ actions })} flow />
        </div>
      );
    }
    case 'end':
      return <p className="muted body-sm" style={{ margin: 0 }}>The flow finishes here.</p>;
  }
}
