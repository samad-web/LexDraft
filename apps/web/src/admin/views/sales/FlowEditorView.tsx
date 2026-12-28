import { createContext, memo, useCallback, useContext, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Background, Controls, Handle, MiniMap, Position, ReactFlow, ReactFlowProvider, useEdgesState, useNodesState,
  type Connection, type Edge, type EdgeChangeset, type Node, type NodeChangeset, type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Skeleton } from '@lexdraft/ui';
import type {
  FlowActionData, FlowConditionData, FlowEdge, FlowGraph, FlowMessageData, FlowNodeData, FlowNodeType, FlowStartData,
  FlowWaitData, FlowWaitReplyData, SalesMeta, SalesStage, SalesTemplate, WaFlow,
} from '@lexdraft/types';
import { useConfirm } from '@/components/ConfirmDialog';
import { useUIStore } from '@/store/ui';
import {
  errorText, problemsFrom, salesApi, salesKeys, useFlow, useRuns, useSalesMeta, useSalesMutation, useSalesTemplates,
} from '../../sales-queries';
import { duration } from '../../sales/describe';
import { ActionsEditor, ConditionsEditor, Switch } from '../../sales/editors';
import {
  MAX_BUTTONS, MAX_BUTTON_LENGTH, PALETTE, STEP_LABEL, blankStep, connect, keepValidEdges, newStepId, outputsOf, removeOptionEdges, summarizeStep,
} from '../../sales/flow-graph';
import { SalesHeader } from '../../sales/SalesHeader';
import { ProblemList } from './FlowsView';
import { Runs } from './LeadPanel';

// The flow editor: a canvas of steps (@xyflow/react, loaded only on this page),
// a side panel to edit the selected step, and the flow's runs.

type StepNode = Node<{ step: FlowNodeData }, FlowNodeType>;

const Ctx = createContext<{ meta: SalesMeta | undefined; templates: SalesTemplate[] }>({ meta: undefined, templates: [] });

export default function FlowEditorView() {
  const { id = '' } = useParams();
  const flow = useFlow(id);
  const meta = useSalesMeta();
  const templates = useSalesTemplates();

  return (
    <div className="col" style={{ gap: 16 }}>
      <SalesHeader title="WhatsApp flow" actions={<Link className="btn btn-ghost btn-sm" to="/admin/sales/flows">All flows</Link>} />
      {flow.isLoading || meta.isLoading || templates.isLoading ? <Skeleton height={520} />
        : flow.isError || !flow.data || !meta.data ? <p role="alert" className="body-sm">{errorText(flow.error ?? meta.error, 'Couldn’t load this flow.')}</p>
        : (
          <Ctx.Provider value={{ meta: meta.data, templates: templates.data ?? [] }}>
            <ReactFlowProvider>
              <FlowEditor key={flow.data.id} flow={flow.data} meta={meta.data} templates={templates.data ?? []} />
            </ReactFlowProvider>
          </Ctx.Provider>
        )}
      {flow.data && <FlowRuns flowId={flow.data.id} />}
    </div>
  );
}

const toNodes = (g: FlowGraph): StepNode[] =>
  g.nodes.map((n) => ({ id: n.id, type: n.type, position: n.position, data: { step: n.data }, deletable: n.type !== 'start' }));
const toEdges = (g: FlowGraph): Edge[] => g.edges.map((e) => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle ?? 'next' }));
const plainEdges = (edges: Edge[]): FlowEdge[] => edges.map((e) => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle ?? 'next' }));
const toGraph = (nodes: StepNode[], edges: Edge[]): FlowGraph => ({
  nodes: nodes.map((n) => ({ id: n.id, type: n.type as FlowNodeType, position: { x: Math.round(n.position.x), y: Math.round(n.position.y) }, data: n.data.step })),
  edges: plainEdges(edges),
});

function FlowEditor({ flow, meta, templates }: { flow: WaFlow; meta: SalesMeta; templates: SalesTemplate[] }) {
  const showToast = useUIStore((s) => s.showToast);
  const confirm = useConfirm();
  const [nodes, setNodes, onNodesChangeBase] = useNodesState<StepNode>(toNodes(flow.graph));
  const [edges, setEdges, onEdgesChangeBase] = useEdgesState<Edge>(toEdges(flow.graph));
  const [name, setName] = useState(flow.name);
  const [description, setDescription] = useState(flow.description ?? '');
  const [stopStages, setStopStages] = useState<SalesStage[]>(flow.settings.stopStages);
  const [dirty, setDirty] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const save = useSalesMutation(
    (patch: Parameters<typeof salesApi.updateFlow>[1]) => salesApi.updateFlow(flow.id, patch),
    [salesKeys.flows, salesKeys.flow(flow.id)],
  );

  const onNodesChange = useCallback((changes: NodeChangeset<StepNode>) => {
    if (changes.toArray().some((c) => c.type !== 'select' && c.type !== 'dimensions')) setDirty(true);
    onNodesChangeBase(changes);
  }, [onNodesChangeBase]);
  const onEdgesChange = useCallback((changes: EdgeChangeset<Edge>) => {
    if (changes.toArray().some((c) => c.type !== 'select')) setDirty(true);
    onEdgesChangeBase(changes);
  }, [onEdgesChangeBase]);
  const onConnect = useCallback((c: Connection) => {
    setEdges((es) => toEdges({ nodes: [], edges: connect(plainEdges(es), { source: c.source, target: c.target, sourceHandle: c.sourceHandle ?? null }) }));
    setDirty(true);
  }, [setEdges]);

  // Edges show the output they leave from ("Yes", "No reply"...).
  const shownEdges = useMemo(() => {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    return edges.map((e) => {
      const from = byId.get(e.source);
      const label = from ? outputsOf(from.type as FlowNodeType, from.data.step).find((o) => o.id === e.sourceHandle)?.label : '';
      return { ...e, label: label || undefined, selected: e.id === selectedEdge };
    });
  }, [nodes, edges, selectedEdge]);

  const node = nodes.find((n) => n.id === selected) ?? null;

  function updateStep(id: string, step: FlowNodeData, edgeFix?: (es: FlowEdge[]) => FlowEdge[]) {
    const next = nodes.map((n) => (n.id === id ? { ...n, data: { step } } : n));
    setNodes(next);
    setEdges((es) => {
      const fixed = edgeFix ? edgeFix(plainEdges(es)) : plainEdges(es);
      return toEdges({ nodes: [], edges: keepValidEdges(fixed, next.map((n) => ({ id: n.id, type: n.type as FlowNodeType, data: n.data.step }))) });
    });
    setDirty(true);
  }

  function addStep(type: FlowNodeType) {
    const id = newStepId(type, nodes.map((n) => n.id));
    const anchor = node ?? nodes.reduce<StepNode | null>((low, n) => (!low || n.position.y > low.position.y ? n : low), null);
    const position = anchor ? { x: anchor.position.x, y: anchor.position.y + 140 } : { x: 0, y: 0 };
    setNodes((ns) => [...ns.map((n) => ({ ...n, selected: false })), { id, type, position, data: { step: blankStep(type, meta, templates) }, selected: true }]);
    setSelected(id);
    setDirty(true);
  }

  function deleteStep(id: string) {
    setNodes((ns) => ns.filter((n) => n.id !== id));
    setEdges((es) => es.filter((e) => e.source !== id && e.target !== id));
    setSelected(null);
    setDirty(true);
  }

  const patchBody = () => ({ name: name.trim(), description: description.trim() || null, graph: toGraph(nodes, edges), settings: { stopStages } });

  function doSave(after?: () => void) {
    setError(null);
    setProblems(null);
    save.mutate(patchBody(), {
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
      const r = await salesApi.flowProblems(flow.id);
      setProblems(r.problems);
    } catch (err) {
      setError(errorText(err, 'Couldn’t check the flow'));
    }
  }

  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="card" style={{ padding: 14, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label className="col" style={{ gap: 4, fontSize: 12, flex: '1 1 220px' }}>Name
          <input className="input" value={name} maxLength={120} onChange={(e) => { setName(e.target.value); setDirty(true); }} />
        </label>
        <label className="col" style={{ gap: 4, fontSize: 12, flex: '2 1 300px' }}>What it is for
          <input className="input" value={description} maxLength={500} onChange={(e) => { setDescription(e.target.value); setDirty(true); }} />
        </label>
        <ActiveSwitch flow={flow} dirty={dirty} />
        <button type="button" className="btn btn-sm" onClick={() => (dirty ? doSave(() => void check()) : void check())} disabled={save.isPending}>
          {dirty ? 'Save and check' : 'Check'}
        </button>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => doSave()} disabled={save.isPending || !dirty}>
          {save.isPending ? 'Saving…' : dirty ? 'Save' : 'Saved'}
        </button>
      </div>

      {problems && (problems.length ? <ProblemList problems={problems} /> : <p role="status" className="body-sm" style={{ margin: 0 }}>No problems found. It can be switched on.</p>)}
      {error && <p role="alert" className="body-sm" style={{ margin: 0, fontWeight: 600 }}>{error}</p>}

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }} role="toolbar" aria-label="Add a step">
        <span className="muted" style={{ fontSize: 12 }}>Add a step:</span>
        {PALETTE.map((t) => <button key={t} type="button" className="btn btn-sm" onClick={() => addStep(t)}>+ {STEP_LABEL[t]}</button>)}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 340px', gap: 12, alignItems: 'start' }}>
        <div className="card" style={{ height: 560, padding: 0, overflow: 'hidden' }}>
          <ReactFlow<StepNode, Edge>
            nodes={nodes} edges={shownEdges} nodeTypes={NODE_TYPES}
            onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={onConnect}
            onNodeClick={(_e, n) => { setSelected(n.id); setSelectedEdge(null); }}
            onEdgeClick={(_e, ed) => { setSelectedEdge(ed.id); setSelected(null); }}
            onPaneClick={() => { setSelected(null); setSelectedEdge(null); }}
            onNodesDelete={(gone) => { if (gone.some((n) => n.id === selected)) setSelected(null); }}
            deleteKeyCode={['Backspace', 'Delete']}
            fitView fitViewOptions={{ padding: 0.2 }} proOptions={{ hideAttribution: true }}
            defaultEdgeOptions={{ style: { stroke: 'var(--text-primary)' } }}>
            <Background gap={20} />
            <Controls showInteractive={false} />
            <MiniMap pannable zoomable />
          </ReactFlow>
        </div>

        <aside className="card" style={{ padding: 14, maxHeight: 560, overflowY: 'auto' }} aria-label="Step settings">
          {node ? (
            <div className="col" style={{ gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <strong style={{ flex: 1 }}>{STEP_LABEL[node.type as FlowNodeType]}</strong>
                {node.type !== 'start' && (
                  <button type="button" className="btn btn-sm" onClick={async () => {
                    if (await confirm({ title: 'Delete this step?', message: 'Its connections go too.', confirmLabel: 'Delete step', danger: true })) deleteStep(node.id);
                  }}>Delete step</button>
                )}
              </div>
              <StepEditor key={node.id} nodeId={node.id} type={node.type as FlowNodeType} data={node.data.step} meta={meta} templates={templates}
                onChange={(step, edgeFix) => updateStep(node.id, step, edgeFix)} />
            </div>
          ) : selectedEdge ? (
            <div className="col" style={{ gap: 10 }}>
              <strong>Connection</strong>
              <button type="button" className="btn btn-sm" onClick={() => { setEdges((es) => es.filter((e) => e.id !== selectedEdge)); setSelectedEdge(null); setDirty(true); }}>
                Remove connection
              </button>
            </div>
          ) : (
            <div className="col" style={{ gap: 12 }}>
              <p className="muted body-sm" style={{ margin: 0 }}>
                Click a step to change it. Drag from a dot at the bottom of a step to the top of another to connect them. Select a step or connection and press Delete to remove it.
              </p>
              <StopStages meta={meta} value={stopStages} onChange={(v) => { setStopStages(v); setDirty(true); }} />
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function ActiveSwitch({ flow, dirty }: { flow: WaFlow; dirty: boolean }) {
  const showToast = useUIStore((s) => s.showToast);
  const [problems, setProblems] = useState<string[]>([]);
  const toggle = useSalesMutation((active: boolean) => salesApi.updateFlow(flow.id, { active }), [salesKeys.flows, salesKeys.flow(flow.id)]);
  return (
    <div className="col" style={{ gap: 4, fontSize: 12 }}>
      <span>Switched {flow.active ? 'on' : 'off'}</span>
      <Switch on={flow.active} label="Flow on or off" disabled={toggle.isPending || dirty}
        onToggle={() => {
          setProblems([]);
          toggle.mutate(!flow.active, {
            onError: (err) => {
              const list = problemsFrom(err);
              if (list.length) { setProblems(list); showToast({ type: 'amber', text: `Fix ${list.length} thing${list.length > 1 ? 's' : ''} first: ${list[0]}` }); }
              else showToast({ type: 'vermillion', text: errorText(err, 'Couldn’t change the flow') });
            },
          });
        }} />
      {dirty && <span className="muted" style={{ fontSize: 11 }}>Save first</span>}
      {problems.length > 0 && <span className="muted" style={{ fontSize: 11 }}>{problems.length} to fix: press Check</span>}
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

// ---- step editor (side panel) -----------------------------------------------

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
            <span className="muted" style={{ fontSize: 11 }}>To follow the button they tap, put a Wait-for-reply step next with the same options.</span>
          </div>
        </div>
      );
    }
    case 'wait': {
      const d = data as FlowWaitData;
      return (
        <label className="col" style={field}>Wait (minutes)
          <input className="input" type="number" min={1} value={d.minutes} onChange={(e) => onChange({ minutes: Math.max(1, Math.round(Number(e.target.value) || 1)) })} />
          <span className="muted">{duration(d.minutes || 0)}</span>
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
        <div className="col" style={field}>Yes when all of these match
          <ConditionsEditor meta={meta} value={d.conditions ?? []} onChange={(conditions) => onChange({ conditions })} emptyText="Add at least one check." />
        </div>
      );
    }
    case 'action': {
      const d = data as FlowActionData;
      return (
        <div className="col" style={field}>Do these
          <ActionsEditor meta={meta} templates={templates} value={d.actions ?? []} onChange={(actions) => onChange({ actions })} flow />
        </div>
      );
    }
    case 'end':
      return <p className="muted body-sm" style={{ margin: 0 }}>The flow finishes here.</p>;
  }
}

// ---- canvas nodes -------------------------------------------------------------

const StepCard = memo(function StepCard({ id, type, data, selected }: NodeProps<StepNode>) {
  const { meta, templates } = useContext(Ctx);
  const t = type as FlowNodeType;
  const outs = outputsOf(t, data.step);
  return (
    <div data-step={id} style={{
      width: 220, background: 'var(--bg-surface)', color: 'var(--text-primary)', borderRadius: 10, fontSize: 12,
      border: `${selected ? 2 : 1}px solid ${selected ? 'var(--text-primary)' : 'var(--border-strong)'}`, padding: '8px 10px 14px',
    }}>
      {t !== 'start' && <Handle type="target" position={Position.Top} />}
      <div className="eyebrow" style={{ fontSize: 10 }}>{STEP_LABEL[t]}</div>
      <div style={{ marginTop: 2, lineHeight: 1.4, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical' }}>
        {summarizeStep({ type: t, data: data.step }, meta, templates)}
      </div>
      {outs.length > 1 && (
        <div style={{ display: 'flex', justifyContent: 'space-around', marginTop: 6, gap: 2 }}>
          {outs.map((o) => <span key={o.id} className="muted" style={{ fontSize: 9, flex: 1, textAlign: 'center', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{o.label}</span>)}
        </div>
      )}
      {outs.map((o, i) => (
        <Handle key={o.id} id={o.id} type="source" position={Position.Bottom} style={{ left: `${((i + 1) / (outs.length + 1)) * 100}%` }} />
      ))}
    </div>
  );
});

const NODE_TYPES = { start: StepCard, message: StepCard, wait: StepCard, wait_reply: StepCard, condition: StepCard, action: StepCard, end: StepCard };

// ---- runs ---------------------------------------------------------------------

function FlowRuns({ flowId }: { flowId: string }) {
  const runs = useRuns(flowId);
  return (
    <section className="card" style={{ padding: 14 }} aria-label="Runs">
      <h2 style={{ fontSize: 15, fontWeight: 600, margin: '0 0 10px' }}>Leads in this flow</h2>
      {runs.isLoading ? <Skeleton height={60} />
        : runs.isError ? <p role="alert" className="body-sm">{errorText(runs.error, 'Couldn’t load the runs.')}</p>
        : <Runs runs={runs.data ?? []} showLead />}
    </section>
  );
}

