import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ReactFlowProvider } from '@xyflow/react';
import { Icon, Skeleton, type IconName } from '@lexdraft/ui';
import type { AutomationRule, FlowStartData, SalesMeta, WaFlow } from '@lexdraft/types';
import { useConfirm } from '@/components/ConfirmDialog';
import { errorText, useFlows, useRules, useRuns, useSalesMeta, useSalesTemplates } from '../../sales-queries';
import { describeTrigger } from '../../sales/describe';
import { FlowCanvas } from '../../sales/FlowCanvas';
import { RuleCanvas } from '../../sales/RuleCanvas';
import { SalesHeader } from '../../sales/SalesHeader';
import { WF_CSS } from '../../sales/wf-nodes';
import { triggerIcon } from '../../sales/workflow-layout';
import { NewFlowModal } from './FlowsView';
import { Runs } from './LeadPanel';

// Sales · Wireflow: every WhatsApp flow and automation rule as nodes (n8n
// style). Pick one on the left; press + on a node to add the next one, drag
// between the dots to connect, click a node to change it, then Save.
// ?flow=<id> or ?rule=<id> (or ?rule=new) says which one is open.

export default function WireflowView() {
  const meta = useSalesMeta();
  const rules = useRules();
  const flows = useFlows();
  const templates = useSalesTemplates();
  const confirm = useConfirm();
  const [params, setParams] = useSearchParams();
  const [addingFlow, setAddingFlow] = useState(false);
  const dirty = useRef(false);
  const onDirtyChange = useCallback((d: boolean) => { dirty.current = d; }, []);

  // Warn before closing the tab with unsaved changes.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  const loading = meta.isLoading || rules.isLoading || flows.isLoading || templates.isLoading;
  const error = meta.error ?? rules.error ?? flows.error ?? templates.error;
  const flowList = flows.data ?? [];
  const ruleList = rules.data ?? [];

  const flowParam = params.get('flow');
  const ruleParam = params.get('rule');
  const openFlow = flowParam ? flowList.find((f) => f.id === flowParam) ?? null
    : !ruleParam ? flowList[0] ?? null : null;
  const openRule = ruleParam && ruleParam !== 'new' ? ruleList.find((r) => r.id === ruleParam) ?? null
    : !flowParam && !ruleParam && !flowList.length ? ruleList[0] ?? null : null;
  const newRule = ruleParam === 'new';

  async function leaveOk() {
    if (!dirty.current) return true;
    const ok = await confirm({ title: 'Leave without saving?', message: 'Your changes to this one are not saved yet.', confirmLabel: 'Leave without saving', danger: true });
    if (ok) dirty.current = false;
    return ok;
  }
  async function open(next: { flow: string } | { rule: string }) {
    if (await leaveOk()) setParams(next);
  }

  return (
    <div className="col" style={{ gap: 16 }}>
      <style>{WF_CSS}</style>
      <SalesHeader
        title="Wireflow"
        intro={<>Every WhatsApp flow and automation rule, drawn as nodes. Pick one on the left. Press <strong>+</strong> on a node to add the next step, drag from a dot to a dot to connect, and click a node to change it. Nothing changes until you press Save, and new ones start switched off.</>}
      />
      {loading ? <Skeleton height={640} />
        : error || !meta.data ? <p role="alert" className="body-sm">{errorText(error, 'Couldn’t load the wireflow.')}</p>
        : (
          // Two columns on a computer; on a phone the list sits above the
          // editor (it was squeezed to ~70 px and the page scrolled sideways).
          <div className="wf-layout">
            <p className="wf-phone-note" role="note">
              <Icon name="monitor" size={14} /> Drawing flows works best on a computer. On a phone you can read each flow and rule, and switch it on or off.
            </p>
            <nav className="card col wf-list" aria-label="Flows and rules">
              <ListSection title="WhatsApp flows" addLabel="New flow" onAdd={async () => { if (await leaveOk()) setAddingFlow(true); }}>
                {flowList.length === 0 && <p className="muted" style={{ fontSize: 12, margin: '0 10px' }}>No flows yet.</p>}
                {flowList.map((f) => (
                  <ListItem key={f.id} current={openFlow?.id === f.id} on={f.active} name={f.name}
                    icon={triggerIcon(startOf(f)?.trigger ?? 'MANUAL')} line={flowTrigger(f, meta.data!)} onClick={() => void open({ flow: f.id })} />
                ))}
              </ListSection>
              <ListSection title="Automation rules" addLabel="New rule" onAdd={() => void open({ rule: 'new' })}>
                {ruleList.map((r) => (
                  <ListItem key={r.id} current={openRule?.id === r.id} on={r.active} name={r.name}
                    icon={triggerIcon(r.trigger)} line={describeTrigger(meta.data, r.trigger, r.delayMinutes)} onClick={() => void open({ rule: r.id })} />
                ))}
                {newRule && <ListItem current on={false} name="New rule (not saved)" icon="plus" line="Set it up on the right" onClick={() => {}} />}
              </ListSection>
            </nav>

            <main className="col" style={{ gap: 14, minWidth: 0 }}>
              {openFlow ? (
                <>
                  <ReactFlowProvider key={`flow-${openFlow.id}`}>
                    <FlowCanvas key={openFlow.id} flow={openFlow} meta={meta.data} templates={templates.data ?? []} onDirtyChange={onDirtyChange} />
                  </ReactFlowProvider>
                  <FlowRuns flowId={openFlow.id} />
                </>
              ) : openRule || newRule ? (
                <ReactFlowProvider key={`rule-${openRule?.id ?? 'new'}`}>
                  <RuleCanvas key={openRule?.id ?? 'new'} rule={openRule} meta={meta.data} templates={templates.data ?? []}
                    onDirtyChange={onDirtyChange}
                    onSaved={(saved: AutomationRule) => { dirty.current = false; if (!openRule) setParams({ rule: saved.id }); }}
                    onDeleted={() => { dirty.current = false; setParams({}); }} />
                </ReactFlowProvider>
              ) : (
                <p className="muted body-sm">{flowParam || ruleParam ? 'That flow or rule no longer exists.' : 'Nothing here yet. Make a flow or a rule on the left.'}</p>
              )}
              <SafetyNotes />
            </main>
          </div>
        )}
      {addingFlow && <NewFlowModal onClose={() => setAddingFlow(false)} onCreated={(f) => { setAddingFlow(false); setParams({ flow: f.id }); }} />}
    </div>
  );
}

const startOf = (f: WaFlow) => f.graph.nodes.find((n) => n.type === 'start')?.data as FlowStartData | undefined;

function flowTrigger(f: WaFlow, meta: SalesMeta): string {
  const s = startOf(f);
  if (!s || s.trigger === 'MANUAL') return 'Started by hand';
  if (s.trigger === 'KEYWORD') return `They send “${s.keyword || '…'}”`;
  return meta.triggers.find((t) => t.key === s.trigger)?.label ?? s.trigger;
}

function ListSection({ title, addLabel, onAdd, children }: { title: string; addLabel: string; onAdd: () => void; children: React.ReactNode }) {
  return (
    <section className="col" style={{ gap: 4 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '0 4px 4px' }}>
        <span className="eyebrow" style={{ flex: 1 }}>{title}</span>
        <button type="button" className="btn btn-sm" onClick={onAdd}><Icon name="plus" size={12} /> {addLabel}</button>
      </div>
      {children}
    </section>
  );
}

function ListItem({ current, on, name, line, icon, onClick }: {
  current: boolean; on: boolean; name: string; line: string; icon: IconName; onClick: () => void;
}) {
  return (
    <button type="button" className="wf-list-item" aria-current={current} onClick={onClick}>
      <span aria-hidden style={{ width: 30, height: 30, flex: 'none', borderRadius: 8, border: '1.5px solid var(--border-strong)', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: on ? 1 : 0.55 }}>
        <Icon name={icon} size={15} />
      </span>
      <span className="col" style={{ gap: 1, minWidth: 0, flex: 1 }}>
        <span style={{ fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
        <span className="muted" style={{ fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{line}</span>
      </span>
      <span className="wf-pill" style={on ? { background: 'var(--text-primary)', color: 'var(--bg-surface)', borderColor: 'var(--text-primary)' } : undefined}>{on ? 'On' : 'Off'}</span>
    </button>
  );
}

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

/** The guide's rules, in words, under the canvas. */
function SafetyNotes() {
  return (
    <section className="card" style={{ padding: 14 }} aria-label="Rules the system keeps">
      <strong className="body-sm">Rules every flow and rule keeps</strong>
      <ul className="body-sm" style={{ margin: '6px 0 0', paddingLeft: 18, lineHeight: 1.6 }}>
        <li>Only the pipeline changes a lead’s stage. Every move is logged on the lead.</li>
        <li>Each rule runs once per event. A repeated webhook or a retry never sends twice.</li>
        <li>If an automation fails, the sign-up, payment or booking that started it still goes through.</li>
        <li>Nobody who sent STOP gets an automatic message, and no message goes out with a blank name or link.</li>
        <li>No automatic messages between 21:00 and 09:00, unless the customer has just written to us.</li>
        <li>Rules and flows can start each other at most 3 deep, so they can’t loop forever.</li>
      </ul>
    </section>
  );
}
