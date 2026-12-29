import { memo, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Background, Controls, Handle, MarkerType, MiniMap, Position, ReactFlow, ReactFlowProvider, type Edge, type Node, type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Icon, Skeleton } from '@lexdraft/ui';
import { errorText, useFlows, useRules, useSalesMeta, useSalesSettings, useSalesTemplates } from '../../sales-queries';
import { SalesHeader } from '../../sales/SalesHeader';
import { NODE_WIDTH, buildWireflow, type WireNodeData } from '../../sales/wireflow';

// Sales · Wireflow: the whole system as one node diagram (n8n style), built
// from the live rules and flows. Click a rule or flow to open it.

type WireFlowNode = Node<WireNodeData & Record<string, unknown>, 'wire'>;

export default function WireflowView() {
  const meta = useSalesMeta();
  const rules = useRules();
  const flows = useFlows();
  const templates = useSalesTemplates();
  const settings = useSalesSettings();
  const loading = meta.isLoading || rules.isLoading || flows.isLoading || templates.isLoading;
  const error = meta.error ?? rules.error ?? flows.error ?? templates.error;

  return (
    <div className="col" style={{ gap: 16 }}>
      <SalesHeader
        title="Wireflow"
        intro="Every way a lead comes in, what each rule and WhatsApp flow does with it, and where it ends up. It is drawn from the rules and flows as they are now. Click a rule, flow or the pipeline to open it."
      />
      {loading ? <Skeleton height={640} />
        : error || !meta.data ? <p role="alert" className="body-sm">{errorText(error, 'Couldn’t load the wireflow.')}</p>
        : (
          <ReactFlowProvider>
            <Wireflow
              graph={buildWireflow({
                meta: meta.data, rules: rules.data ?? [], flows: flows.data ?? [], templates: templates.data ?? [], sendMode: settings.data?.sendMode,
              })}
            />
          </ReactFlowProvider>
        )}
    </div>
  );
}

function Wireflow({ graph }: { graph: ReturnType<typeof buildWireflow> }) {
  const navigate = useNavigate();
  const [showOff, setShowOff] = useState(true);

  const { nodes, edges } = useMemo(() => {
    const hidden = new Set(showOff ? [] : graph.nodes.filter((n) => !n.data.on && (n.data.kind === 'rule' || n.data.kind === 'flow')).map((n) => n.id));
    const nodes: WireFlowNode[] = graph.nodes
      .filter((n) => !hidden.has(n.id))
      .map((n) => ({ id: n.id, type: 'wire', position: n.position, data: n.data as WireFlowNode['data'], draggable: true, connectable: false }));
    const edges: Edge[] = graph.edges
      .filter((e) => !hidden.has(e.source) && !hidden.has(e.target))
      .map((e) => ({
        id: e.id, source: e.source, target: e.target, label: e.label, animated: e.on && !e.loop,
        style: {
          stroke: e.on ? 'var(--text-primary)' : 'var(--border-strong)', strokeWidth: e.on ? 1.5 : 1,
          strokeDasharray: !e.on || e.loop ? '6 4' : undefined, opacity: e.on ? 1 : 0.7,
        },
        markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: e.on ? 'var(--text-primary)' : 'var(--border-strong)' },
        labelStyle: { fontSize: 10, fill: 'var(--text-secondary)' },
        labelBgStyle: { fill: 'var(--bg-surface)' },
        labelBgPadding: [4, 2] as [number, number],
      }));
    return { nodes, edges };
  }, [graph, showOff]);

  const counts = useMemo(() => {
    const of = (k: string) => graph.nodes.filter((n) => n.data.kind === k);
    return { rulesOn: of('rule').filter((n) => n.data.on).length, rules: of('rule').length, flowsOn: of('flow').filter((n) => n.data.on).length, flows: of('flow').length };
  }, [graph]);

  return (
    <div className="col" style={{ gap: 10 }}>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        <span className="body-sm">{counts.rulesOn} of {counts.rules} rules on · {counts.flowsOn} of {counts.flows} flows on</span>
        <label className="body-sm" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <input type="checkbox" checked={showOff} onChange={(e) => setShowOff(e.target.checked)} />
          Show rules and flows that are switched off
        </label>
        <span className="muted" style={{ fontSize: 12, flex: 1, minWidth: 260 }} aria-label="Legend">
          Moving line: live · Grey dashed: switched off · Dashed loop: starts the pipeline again, at most 3 deep
        </span>
      </div>
      <div className="card" style={{ height: 'min(78vh, 760px)', minHeight: 520, padding: 0, overflow: 'hidden' }} data-testid="wireflow-canvas">
        <ReactFlow<WireFlowNode, Edge>
          nodes={nodes} edges={edges} nodeTypes={NODE_TYPES}
          nodesConnectable={false} edgesFocusable={false} elementsSelectable
          onNodeClick={(_e, n) => { if (n.data.href) navigate(n.data.href); }}
          fitView fitViewOptions={{ padding: 0.08 }} minZoom={0.2} proOptions={{ hideAttribution: true }}>
          <Background gap={22} />
          <Controls showInteractive={false} />
          <MiniMap pannable zoomable nodeStrokeWidth={2} />
        </ReactFlow>
      </div>
      <SafetyNotes />
    </div>
  );
}

const WireCard = memo(function WireCard({ data, selected }: NodeProps<WireFlowNode>) {
  const clickable = !!data.href;
  return (
    <div
      data-kind={data.kind}
      title={clickable ? 'Click to open' : undefined}
      style={{
        width: NODE_WIDTH, background: 'var(--bg-surface)', color: 'var(--text-primary)', borderRadius: 12, fontSize: 12,
        border: `${selected ? 2 : 1}px solid ${selected ? 'var(--text-primary)' : 'var(--border-strong)'}`,
        borderLeftWidth: data.kind === 'source' ? 4 : selected ? 2 : 1,
        opacity: data.on ? 1 : 0.55, cursor: clickable ? 'pointer' : 'default', padding: '10px 12px',
        boxShadow: data.kind === 'source' || data.kind === 'output' ? '0 1px 3px rgba(0,0,0,.08)' : undefined,
      }}>
      {data.inputs && <Handle type="target" position={Position.Left} isConnectable={false} />}
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <span aria-hidden style={{
          width: 34, height: 34, flex: 'none', borderRadius: 8, border: '1px solid var(--border-strong)',
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <Icon name={data.icon} size={16} />
        </span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <span className="eyebrow" style={{ fontSize: 9, flex: 1 }}>{data.badge}</span>
            {(data.kind === 'rule' || data.kind === 'flow') && (
              <span style={{ fontSize: 9, fontWeight: 700, padding: '1px 6px', borderRadius: 999, border: '1px solid var(--border-strong)' }}>
                {data.on ? 'ON' : 'OFF'}
              </span>
            )}
          </div>
          <div style={{ fontWeight: 600, lineHeight: 1.3, marginTop: 2 }}>{data.title}</div>
          {data.subtitle && <div className="muted" style={{ fontSize: 11, lineHeight: 1.4 }}>{data.subtitle}</div>}
        </div>
      </div>
      {data.lines && data.lines.length > 0 && (
        <ul style={{ listStyle: 'none', margin: '6px 0 0', padding: 0 }}>
          {data.lines.map((l) => (
            <li key={l} className="muted" style={{ fontSize: 11, lineHeight: 1.45, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }} title={l}>{l}</li>
          ))}
        </ul>
      )}
      {data.outputs && <Handle type="source" position={Position.Right} isConnectable={false} />}
    </div>
  );
});

const NODE_TYPES = { wire: WireCard };

/** The guide's rules, in words, under the diagram. */
function SafetyNotes() {
  return (
    <section className="card" style={{ padding: 14 }} aria-label="Rules the system keeps">
      <strong className="body-sm">Rules the wiring keeps</strong>
      <ul className="body-sm" style={{ margin: '6px 0 0', paddingLeft: 18, lineHeight: 1.6 }}>
        <li>Only the pipeline (moveStage) changes a lead’s stage. Every move is logged on the lead.</li>
        <li>Each rule runs once per event. A repeated webhook or a retry never sends twice.</li>
        <li>If an automation fails, the sign-up, payment or booking that started it still goes through.</li>
        <li>Nobody who sent STOP gets an automatic message, and no message goes out with a blank name or link.</li>
        <li>No automatic messages between 21:00 and 09:00, unless the customer has just written to us.</li>
        <li>Rules and flows can start each other at most 3 deep, so they can’t loop forever.</li>
      </ul>
    </section>
  );
}
