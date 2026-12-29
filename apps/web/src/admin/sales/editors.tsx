import type { FlowAction, SalesCondition, SalesMeta, SalesTemplate } from '@lexdraft/types';
import { blankAction, conditionFor, opsFor, valueLabel, withOp } from './describe';

// Condition and action editors shared by the automation editor and the flow editor.

const row: React.CSSProperties = { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' };

export function ConditionsEditor({ meta, value, onChange, emptyText = 'No conditions: it applies to every lead.' }: {
  meta: SalesMeta;
  value: SalesCondition[];
  onChange: (next: SalesCondition[]) => void;
  emptyText?: string;
}) {
  const set = (i: number, c: SalesCondition) => onChange(value.map((x, j) => (j === i ? c : x)));
  return (
    <div className="col" style={{ gap: 8 }}>
      {value.length === 0 && <p className="muted" style={{ fontSize: 12, margin: 0 }}>{emptyText}</p>}
      {value.map((c, i) => {
        const field = meta.conditionFields.find((f) => f.key === c.field);
        const options = field?.options ?? null;
        return (
          <div key={i} style={row}>
            <select className="input" aria-label="Field" value={c.field} onChange={(e) => set(i, conditionFor(meta, e.target.value))} style={{ width: 160 }}>
              {meta.conditionFields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
            </select>
            <select className="input" aria-label="Test" value={c.op} onChange={(e) => set(i, withOp(c, e.target.value as SalesCondition['op']))} style={{ width: 110 }}>
              {opsFor(meta, c.field).map((o) => <option key={o.op} value={o.op}>{o.label}</option>)}
            </select>
            {options ? (
              c.op === 'in' ? (
                <div style={{ ...row, gap: 4 }} role="group" aria-label="Values">
                  {options.map((o) => {
                    const list = Array.isArray(c.value) ? c.value : [];
                    const on = list.includes(o);
                    return (
                      <button key={o} type="button" className="badge" aria-pressed={on}
                        style={{ cursor: 'pointer', background: on ? 'var(--text-primary)' : undefined, color: on ? 'var(--bg-surface)' : undefined }}
                        onClick={() => {
                          const next = on ? list.filter((x) => x !== o) : [...list, o];
                          set(i, { ...c, value: next.length ? next : [o] });
                        }}>
                        {valueLabel(meta, c.field, o)}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <select className="input" aria-label="Value" value={String(c.value)} onChange={(e) => set(i, { ...c, value: e.target.value })} style={{ width: 170 }}>
                  {options.map((o) => <option key={o} value={o}>{valueLabel(meta, c.field, o)}</option>)}
                </select>
              )
            ) : (
              <input className="input" type="number" aria-label="Value" value={Number(c.value)} min={0}
                onChange={(e) => set(i, { ...c, value: Number(e.target.value) })} style={{ width: 120 }} />
            )}
            <button type="button" className="btn btn-ghost btn-sm" aria-label="Remove condition" onClick={() => onChange(value.filter((_, j) => j !== i))}>Remove</button>
          </div>
        );
      })}
      <div>
        <button type="button" className="btn btn-sm" disabled={value.length >= 10}
          onClick={() => onChange([...value, conditionFor(meta, meta.conditionFields[0]?.key ?? 'stage')])}>
          + Add condition
        </button>
      </div>
    </div>
  );
}

const RULE_ACTIONS: FlowAction['type'][] = ['SEND_MESSAGE', 'CREATE_TASK', 'NOTIFY_ASSIGNEE', 'NOTIFY_MANAGERS', 'SET_FOLLOW_UP'];
const FLOW_ACTIONS: FlowAction['type'][] = [...RULE_ACTIONS, 'SET_TEMPERATURE', 'SET_STAGE'];

export function ActionsEditor({ meta, templates, value, onChange, flow = false }: {
  meta: SalesMeta;
  templates: SalesTemplate[];
  value: FlowAction[];
  onChange: (next: FlowAction[]) => void;
  /** Flows can also set temperature and stage. */
  flow?: boolean;
}) {
  const types = flow ? FLOW_ACTIONS : RULE_ACTIONS;
  const set = (i: number, a: FlowAction) => onChange(value.map((x, j) => (j === i ? a : x)));
  return (
    <div className="col" style={{ gap: 10 }}>
      {value.map((a, i) => (
        <div key={i} className="col" style={{ gap: 6, padding: 10, border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}>
          <div style={row}>
            <select className="input" aria-label="Action" value={a.type} onChange={(e) => set(i, blankAction(e.target.value as FlowAction['type'], templates))} style={{ flex: 1, minWidth: 200 }}>
              {types.map((t) => <option key={t} value={t}>{meta.actionLabels[t]}</option>)}
            </select>
            <button type="button" className="btn btn-ghost btn-sm" aria-label="Remove action" onClick={() => onChange(value.filter((_, j) => j !== i))}>Remove</button>
          </div>
          <ActionFields meta={meta} templates={templates} action={a} onChange={(next) => set(i, next)} />
        </div>
      ))}
      <div>
        <button type="button" className="btn btn-sm" disabled={value.length >= 10} onClick={() => onChange([...value, blankAction('CREATE_TASK', templates)])}>
          + Add action
        </button>
      </div>
    </div>
  );
}

/** One action: what to do, and its own inputs (a node on the Wireflow canvas). */
export function ActionEditor({ meta, templates, value, onChange, flow = false }: {
  meta: SalesMeta;
  templates: SalesTemplate[];
  value: FlowAction;
  onChange: (next: FlowAction) => void;
  flow?: boolean;
}) {
  const types = flow ? FLOW_ACTIONS : RULE_ACTIONS;
  return (
    <div className="col" style={{ gap: 10 }}>
      <label className="col" style={{ gap: 4, fontSize: 12 }}>
        What to do
        <select className="input" value={value.type} onChange={(e) => onChange(blankAction(e.target.value as FlowAction['type'], templates))}>
          {types.map((t) => <option key={t} value={t}>{meta.actionLabels[t]}</option>)}
        </select>
      </label>
      <ActionFields meta={meta} templates={templates} action={value} onChange={onChange} />
    </div>
  );
}

function ActionFields({ meta, templates, action: a, onChange }: { meta: SalesMeta; templates: SalesTemplate[]; action: FlowAction; onChange: (a: FlowAction) => void }) {
  switch (a.type) {
    case 'SEND_MESSAGE':
      return (
        <label className="col" style={{ gap: 4, fontSize: 12 }}>
          Template
          <select className="input" value={a.templateKey} onChange={(e) => onChange({ ...a, templateKey: e.target.value })}>
            {!templates.some((t) => t.key === a.templateKey) && <option value={a.templateKey}>{a.templateKey || 'Choose a template'}</option>}
            {templates.filter((t) => t.active || t.key === a.templateKey).map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}
          </select>
        </label>
      );
    case 'CREATE_TASK':
      return (
        <div style={row}>
          <label className="col" style={{ gap: 4, fontSize: 12, flex: 1, minWidth: 180 }}>
            Task
            <input className="input" value={a.title} maxLength={120} onChange={(e) => onChange({ ...a, title: e.target.value })} />
          </label>
          <label className="col" style={{ gap: 4, fontSize: 12, width: 110 }}>
            Due in (hours)
            <input className="input" type="number" min={0} max={720} value={a.dueInHours} onChange={(e) => onChange({ ...a, dueInHours: Number(e.target.value) })} />
          </label>
          <label className="col" style={{ gap: 4, fontSize: 12, width: 120 }}>
            Priority
            <select className="input" value={a.priority ?? 'NORMAL'} onChange={(e) => onChange({ ...a, priority: e.target.value as 'LOW' | 'NORMAL' | 'HIGH' })}>
              <option value="LOW">Low</option><option value="NORMAL">Normal</option><option value="HIGH">High</option>
            </select>
          </label>
        </div>
      );
    case 'NOTIFY_ASSIGNEE':
    case 'NOTIFY_MANAGERS':
      return (
        <label className="col" style={{ gap: 4, fontSize: 12 }}>
          Alert text
          <input className="input" value={a.title} maxLength={120} onChange={(e) => onChange({ ...a, title: e.target.value })} />
        </label>
      );
    case 'SET_FOLLOW_UP':
      return (
        <label className="col" style={{ gap: 4, fontSize: 12, width: 160 }}>
          Follow up in (hours)
          <input className="input" type="number" min={0} max={2160} value={a.inHours} onChange={(e) => onChange({ ...a, inHours: Number(e.target.value) })} />
        </label>
      );
    case 'SET_TEMPERATURE':
      return (
        <select className="input" aria-label="Temperature" value={a.temperature} onChange={(e) => onChange({ ...a, temperature: e.target.value as typeof a.temperature })} style={{ width: 160 }}>
          {meta.temperatures.map((t) => <option key={t} value={t}>{valueLabel(meta, 'temperature', t)}</option>)}
        </select>
      );
    case 'SET_STAGE':
      return (
        <>
          <select className="input" aria-label="Stage" value={a.stage} onChange={(e) => onChange({ ...a, stage: e.target.value as typeof a.stage })} style={{ width: 200 }}>
            {meta.stages.filter((s) => s.key !== 'LOST').map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
          <p className="muted" style={{ fontSize: 11, margin: 0 }}>Lost needs a reason, so it can only be set by hand.</p>
        </>
      );
  }
}

/** On / off switch used on rule and flow cards. */
export function Switch({ on, label, disabled, onToggle }: { on: boolean; label: string; disabled?: boolean; onToggle: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={onToggle} className="btn btn-sm"
      style={{ minWidth: 64, background: on ? 'var(--text-primary)' : undefined, color: on ? 'var(--bg-surface)' : undefined }}>
      {on ? 'On' : 'Off'}
    </button>
  );
}
