import { useEffect, useMemo, useState } from 'react';
import { Background, Controls, ReactFlow, useReactFlow, type Edge } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Icon } from '@lexdraft/ui';
import type { AutomationRule, AutomationRuleInput, SalesAction, SalesMeta, SalesTemplate, SalesTrigger } from '@lexdraft/types';
import { useConfirm } from '@/components/ConfirmDialog';
import { useUIStore } from '@/store/ui';
import { errorText, salesApi, salesKeys, useSalesMutation } from '../sales-queries';
import { blankAction, describeAction, describeCondition, describeTrigger, duration, fmtDateTime } from './describe';
import { ActionEditor, ConditionsEditor, Switch } from './editors';
import { WF_CSS, WF_EDGE_OPTIONS, WF_NODE_TYPES, WfActions, WfDrawer, WfPicker, type PickOption, type WfNode, type WfView } from './wf-nodes';
import { actionIcon, moveAction, ruleEdges, ruleNodes, triggerIcon } from './workflow-layout';

// An automation rule as nodes: WHEN (trigger) → ONLY IF → each action in order.
// A rule is always a straight line; waiting, asking and branching are what
// WhatsApp flows are for. Must be inside a ReactFlowProvider.

type Panel = { kind: 'node'; id: string } | { kind: 'pick' } | null;

export const ACTION_PICKS: PickOption[] = [
  { key: 'SEND_MESSAGE', icon: 'chat', label: 'Send WhatsApp template', hint: 'A message template. Outside 24 hours of their last message it goes as the approved Wasi template.' },
  { key: 'CREATE_TASK', icon: 'tasks', label: 'Create follow-up task', hint: 'A task for the person the lead is assigned to, due in so many hours.' },
  { key: 'NOTIFY_ASSIGNEE', icon: 'bell', label: 'Alert the assigned person', hint: 'A bell alert in Sales for whoever has the lead.' },
  { key: 'NOTIFY_MANAGERS', icon: 'members', label: 'Alert all admins', hint: 'A bell alert for every superadmin.' },
  { key: 'SET_FOLLOW_UP', icon: 'calendar', label: 'Set next follow-up', hint: 'Puts a follow-up date on the lead card.' },
];

const isScheduled = (meta: SalesMeta, t: SalesTrigger) => meta.triggers.find((x) => x.key === t)?.kind === 'schedule';

function draftOf(rule: AutomationRule | null, meta: SalesMeta, templates: SalesTemplate[]): AutomationRuleInput {
  return rule
    ? { name: rule.name, description: rule.description, trigger: rule.trigger, conditions: rule.conditions, actions: rule.actions, delayMinutes: rule.delayMinutes }
    : { name: 'New rule', description: '', trigger: meta.triggers[0]?.key ?? 'LEAD_CREATED', conditions: [], actions: [blankAction('CREATE_TASK', templates) as SalesAction], delayMinutes: 0 };
}

export function RuleCanvas({ rule, meta, templates, onDirtyChange, onSaved, onDeleted }: {
  /** null: a new rule, saved switched off. */
  rule: AutomationRule | null;
  meta: SalesMeta;
  templates: SalesTemplate[];
  onDirtyChange?: (dirty: boolean) => void;
  onSaved?: (rule: AutomationRule) => void;
  onDeleted?: () => void;
}) {
  const confirm = useConfirm();
  const showToast = useUIStore((s) => s.showToast);
  const rf = useReactFlow();
  const [f, setF] = useState<AutomationRuleInput>(() => draftOf(rule, meta, templates));
  const [dirty, setDirty] = useState(rule === null);
  const [panel, setPanel] = useState<Panel>(rule === null ? { kind: 'node', id: 'trigger' } : null);
  const [error, setError] = useState<string | null>(null);
  const save = useSalesMutation((body: AutomationRuleInput) => (rule ? salesApi.updateRule(rule.id, body) : salesApi.createRule({ ...body, active: false })), [salesKeys.rules]);
  const del = useSalesMutation(() => salesApi.deleteRule(rule!.id), [salesKeys.rules]);
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);

  const change = (next: AutomationRuleInput) => { setF(next); setDirty(true); };
  const scheduled = isScheduled(meta, f.trigger);
  const minutes = f.delayMinutes ?? 0;
  const conditions = f.conditions ?? [];

  const nodes = useMemo<WfNode[]>(() => ruleNodes(f).map((spec) => {
    const last = spec.kind === 'action' && spec.index === f.actions.length - 1;
    let view: WfView;
    if (spec.kind === 'trigger') {
      view = { icon: triggerIcon(f.trigger), title: describeTrigger(meta, f.trigger, minutes), subtitle: 'Trigger', kind: 'trigger', outputs: [{ id: 'next', label: '' }], hasInput: false, connected: ['next'], off: rule ? !rule.active : true };
    } else if (spec.kind === 'filter') {
      view = {
        icon: 'search', title: conditions.length ? 'Only if' : 'Every lead',
        subtitle: conditions.length ? conditions.map((c) => describeCondition(meta, c)).join(' and ') : 'No conditions',
        kind: 'step', outputs: [{ id: 'next', label: '' }], hasInput: true, connected: ['next'],
      };
    } else {
      const a = f.actions[spec.index!]!;
      view = {
        icon: actionIcon(a.type), title: meta.actionLabels[a.type], subtitle: describeAction(a, meta, templates).replace(/^Send WhatsApp /, ''),
        kind: 'step', outputs: [{ id: 'next', label: '' }], hasInput: true, connected: last ? [] : ['next'],
        canAdd: last && f.actions.length < 10, canDelete: f.actions.length > 1,
        problem: a.type === 'SEND_MESSAGE' && !templates.some((t) => t.active && t.key === a.templateKey) ? 'Choose a template that is switched on' : null,
      };
    }
    return { id: spec.id, type: 'wf', position: spec.position, data: { view }, draggable: false, connectable: false, deletable: false, selected: panel?.kind === 'node' && panel.id === spec.id };
  }), [f, meta, templates, minutes, conditions, rule, panel]);
  const edges = useMemo<Edge[]>(() => ruleEdges(f), [f]);

  const actions = useMemo(() => ({
    onAdd: () => setPanel({ kind: 'pick' }),
    onDelete: (id: string) => {
      const i = Number(id.replace('action-', ''));
      setF((cur) => ({ ...cur, actions: cur.actions.filter((_a, j) => j !== i) }));
      setDirty(true);
      setPanel(null);
    },
  }), []);

  function addAction(type: SalesAction['type']) {
    const next = { ...f, actions: [...f.actions, blankAction(type, templates) as SalesAction] };
    change(next);
    setPanel({ kind: 'node', id: `action-${next.actions.length - 1}` });
    setTimeout(() => void rf.fitView({ padding: 0.3, maxZoom: 1, duration: 300 }), 30);
  }

  const problem = !f.name.trim() || f.name.trim().length < 3 ? 'Give the rule a name of at least 3 letters.'
    : f.actions.length === 0 ? 'Add at least one action.'
    : scheduled && minutes < 5 ? 'The time must be at least 5 minutes (click the trigger).'
    : null;

  function doSave() {
    if (problem) { setError(problem); return; }
    setError(null);
    const body: AutomationRuleInput = { ...f, name: f.name.trim(), description: f.description?.trim() || null, delayMinutes: scheduled ? minutes : 0 };
    save.mutate(body, {
      onSuccess: (saved) => { setDirty(false); showToast({ type: 'sage', text: rule ? 'Rule saved' : 'Rule saved, switched off' }); onSaved?.(saved); },
      onError: (err) => setError(errorText(err, 'Couldn’t save the rule')),
    });
  }

  const selected = panel?.kind === 'node' ? panel.id : null;
  const actionIndex = selected?.startsWith('action-') ? Number(selected.slice(7)) : null;

  return (
    <div className="col" style={{ gap: 10 }}>
      <style>{WF_CSS}</style>
      <div className="card" style={{ padding: 12, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label className="col" style={{ gap: 4, fontSize: 12, flex: '1 1 220px' }}>Rule name
          <input className="input" value={f.name} maxLength={100} onChange={(e) => change({ ...f, name: e.target.value })} />
        </label>
        <label className="col" style={{ gap: 4, fontSize: 12, flex: '2 1 260px' }}>What it is for
          <input className="input" value={f.description ?? ''} maxLength={300} onChange={(e) => change({ ...f, description: e.target.value })} />
        </label>
        {rule && <RuleSwitch rule={rule} dirty={dirty} />}
        {rule && (
          <button type="button" className="btn btn-sm" disabled={del.isPending}
            onClick={async () => {
              if (await confirm({ title: `Delete “${rule.name}”?`, message: 'The rule stops for good. Tasks and messages it already made stay.', confirmLabel: 'Delete rule', danger: true })) {
                del.mutate(undefined, { onSuccess: () => { showToast({ type: 'sage', text: 'Rule deleted' }); onDeleted?.(); }, onError: (err) => setError(errorText(err, 'Couldn’t delete the rule')) });
              }
            }}>Delete</button>
        )}
        <button type="button" className="btn btn-primary btn-sm" onClick={doSave} disabled={save.isPending || !dirty}>
          {save.isPending ? 'Saving…' : dirty ? (rule ? 'Save' : 'Save (switched off)') : 'Saved'}
        </button>
      </div>
      {error && <p role="alert" className="body-sm" style={{ margin: 0, fontWeight: 600 }}>{error}</p>}

      <div className="card wf-canvas" style={{ position: 'relative', height: 'max(460px, calc(100vh - 420px))', padding: 0, overflow: 'hidden' }} data-testid="rule-canvas">
        <WfActions.Provider value={actions}>
          <ReactFlow<WfNode, Edge>
            nodes={nodes} edges={edges} nodeTypes={WF_NODE_TYPES}
            nodesDraggable={false} nodesConnectable={false} deleteKeyCode={null}
            onNodeClick={(_e, n) => setPanel({ kind: 'node', id: n.id })}
            onPaneClick={() => setPanel(null)}
            defaultEdgeOptions={WF_EDGE_OPTIONS}
            fitView fitViewOptions={{ padding: 0.3, maxZoom: 1 }} minZoom={0.3} proOptions={{ hideAttribution: true }}>
            <Background gap={24} size={1.5} />
            <Controls showInteractive={false} />
          </ReactFlow>
        </WfActions.Provider>

        {panel?.kind === 'pick' && (
          <WfDrawer title="Then also…" onClose={() => setPanel(null)}>
            <WfPicker options={ACTION_PICKS} onPick={(k) => addAction(k as SalesAction['type'])} />
          </WfDrawer>
        )}
        {selected === 'trigger' && (
          <WfDrawer title="When (trigger)" onClose={() => setPanel(null)}>
            <label className="col" style={{ gap: 4, fontSize: 12 }}>Starts when
              <select className="input" aria-label="Trigger" value={f.trigger}
                onChange={(e) => {
                  const trigger = e.target.value as SalesTrigger;
                  change({ ...f, trigger, delayMinutes: isScheduled(meta, trigger) ? Math.max(5, f.delayMinutes || 1440) : 0 });
                }}>
                {meta.triggers.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
              </select>
            </label>
            {scheduled && (
              <label className="col" style={{ gap: 4, fontSize: 12 }}>
                {f.trigger === 'APPOINTMENT_REMINDER' ? 'Minutes before the call' : 'Minutes with no contact'}
                <input className="input" type="number" min={5} step={5} value={minutes} onChange={(e) => change({ ...f, delayMinutes: Number(e.target.value) })} />
                <span className="muted">{minutes >= 5 ? duration(minutes) : 'at least 5'} · 60 = 1 hour, 1440 = 1 day</span>
              </label>
            )}
            <p className="muted" style={{ fontSize: 12, margin: 0 }}>Each rule runs once per event for a lead: a repeated webhook or a retry never runs it twice.</p>
          </WfDrawer>
        )}
        {selected === 'filter' && (
          <WfDrawer title="Only if (all must match)" onClose={() => setPanel(null)}>
            <ConditionsEditor meta={meta} value={conditions} onChange={(c) => change({ ...f, conditions: c })} />
          </WfDrawer>
        )}
        {actionIndex !== null && f.actions[actionIndex] && (
          <WfDrawer title={`Action ${actionIndex + 1} of ${f.actions.length}`} onClose={() => setPanel(null)}>
            <ActionEditor key={actionIndex} meta={meta} templates={templates} value={f.actions[actionIndex]!}
              onChange={(a) => change({ ...f, actions: f.actions.map((x, j) => (j === actionIndex ? (a as SalesAction) : x)) })} />
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-sm" disabled={actionIndex === 0}
                onClick={() => { change({ ...f, actions: moveAction(f.actions, actionIndex, -1) }); setPanel({ kind: 'node', id: `action-${actionIndex - 1}` }); }}>Move earlier</button>
              <button type="button" className="btn btn-sm" disabled={actionIndex === f.actions.length - 1}
                onClick={() => { change({ ...f, actions: moveAction(f.actions, actionIndex, 1) }); setPanel({ kind: 'node', id: `action-${actionIndex + 1}` }); }}>Move later</button>
              <button type="button" className="btn btn-sm" disabled={f.actions.length <= 1} onClick={() => actions.onDelete(`action-${actionIndex}`)}>
                <Icon name="trash" size={14} /> Delete
              </button>
            </div>
          </WfDrawer>
        )}
      </div>
      <p className="muted" style={{ fontSize: 12, margin: 0 }}>
        A rule runs left to right: the trigger, the check, then each action in order. Press <strong>+</strong> after the last action to add another. To wait, ask a question or branch, use a WhatsApp flow.
        {rule && <> · Ran {rule.runCount} time{rule.runCount === 1 ? '' : 's'}, last {fmtDateTime(rule.lastRunAt)}</>}
      </p>
      {rule?.lastError && (
        <p className="body-sm" style={{ margin: 0, padding: '6px 10px', border: '1px dashed var(--border-strong)', borderRadius: 'var(--radius-sm)' }}>
          Last problem ({fmtDateTime(rule.lastError.createdAt)}): {rule.lastError.detail ?? 'no details'}
        </p>
      )}
    </div>
  );
}

export function RuleSwitch({ rule, dirty }: { rule: AutomationRule; dirty: boolean }) {
  const confirm = useConfirm();
  const showToast = useUIStore((s) => s.showToast);
  const toggle = useSalesMutation((active: boolean) => salesApi.updateRule(rule.id, { active }), [salesKeys.rules]);
  const [checking, setChecking] = useState(false);

  async function onToggle() {
    const turnOn = !rule.active;
    if (turnOn && rule.trigger === 'NO_RESPONSE') {
      // Its first run catches every quiet lead at once: say how many first.
      setChecking(true);
      let leads: number | null = null;
      try { leads = (await salesApi.ruleReach(rule.id)).leads; } catch { leads = null; }
      setChecking(false);
      const what = rule.actions.some((a) => a.type === 'SEND_MESSAGE') ? 'message' : 'act on';
      const ok = await confirm({
        title: `Switch on “${rule.name}”?`,
        message: leads === null
          ? `Couldn’t count the leads it matches. It will ${what} every lead with no contact for ${duration(rule.delayMinutes)} on its first run.`
          : `This will ${what} ${leads} lead${leads === 1 ? '' : 's'} on its first run.`,
        confirmLabel: 'Switch on',
      });
      if (!ok) return;
    }
    toggle.mutate(turnOn, { onError: (err) => showToast({ type: 'vermillion', text: errorText(err, 'Couldn’t change the rule') }) });
  }

  return (
    <div className="col" style={{ gap: 4, fontSize: 12 }}>
      <span>{dirty ? 'Save first' : `Switched ${rule.active ? 'on' : 'off'}`}</span>
      <Switch on={rule.active} name={rule.name || 'this rule'} disabled={toggle.isPending || checking || dirty} onToggle={() => void onToggle()} />
    </div>
  );
}
