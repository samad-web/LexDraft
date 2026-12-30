import { useState } from 'react';
import { Skeleton } from '@lexdraft/ui';
import type { AutomationRule, AutomationRuleInput, SalesAction, SalesMeta, SalesTemplate, SalesTrigger } from '@lexdraft/types';
import { Modal } from '@/components/Modal';
import { useConfirm } from '@/components/ConfirmDialog';
import { useUIStore } from '@/store/ui';
import { errorText, salesApi, salesKeys, useRules, useSalesMeta, useSalesMutation, useSalesTemplates } from '../../sales-queries';
import { blankAction, describeAction, describeCondition, describeTrigger, duration, fmtDateTime } from '../../sales/describe';
import { ActionsEditor, ConditionsEditor, Switch } from '../../sales/editors';
import { SalesHeader } from '../../sales/SalesHeader';
import '../../sales/sales-ux.css';

// Automation rules: WHEN something happens, IF the lead matches, THEN do these things.

export default function AutomationsView() {
  const meta = useSalesMeta();
  const rules = useRules();
  const templates = useSalesTemplates();
  const [editing, setEditing] = useState<AutomationRule | 'new' | null>(null);

  return (
    <div className="col" style={{ gap: 20 }}>
      <SalesHeader title="Automations"
        intro="Each rule watches for something, checks the lead, then acts: sends a WhatsApp template, makes a task, or alerts the team. Rules that are off do nothing."
        actions={<button type="button" className="btn btn-primary btn-sm" onClick={() => setEditing('new')} disabled={!meta.data}>New rule</button>} />
      {rules.isLoading || meta.isLoading ? (
        <div className="col">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} height={110} />)}</div>
      ) : rules.isError || meta.isError ? (
        <p role="alert" className="body-sm">{errorText(rules.error ?? meta.error, 'Couldn’t load the rules.')}</p>
      ) : (rules.data ?? []).length === 0 ? (
        <p className="muted body-sm">No rules yet.</p>
      ) : (
        <div className="col stagger" style={{ gap: 12 }}>
          {rules.data!.map((r) => <RuleCard key={r.id} rule={r} meta={meta.data!} templates={templates.data ?? []} onEdit={() => setEditing(r)} />)}
        </div>
      )}
      {editing && meta.data && (
        <RuleEditor rule={editing === 'new' ? null : editing} meta={meta.data} templates={templates.data ?? []} onClose={() => setEditing(null)} />
      )}
    </div>
  );
}

function RuleCard({ rule, meta, templates, onEdit }: { rule: AutomationRule; meta: SalesMeta; templates: SalesTemplate[]; onEdit: () => void }) {
  const confirm = useConfirm();
  const showToast = useUIStore((s) => s.showToast);
  const toggle = useSalesMutation((active: boolean) => salesApi.updateRule(rule.id, { active }), [salesKeys.rules]);
  const [checking, setChecking] = useState(false);

  async function onToggle() {
    const turnOn = !rule.active;
    if (turnOn && rule.trigger === 'NO_RESPONSE') {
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
    <article className="card" style={{ padding: 16, opacity: rule.active ? 1 : 0.75 }}>
      <div className="sales-card-head" style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={{ fontSize: 15, fontWeight: 600, margin: 0 }}>{rule.name}</h2>
          {rule.description && <p className="muted" style={{ fontSize: 12, margin: '2px 0 0' }}>{rule.description}</p>}
        </div>
        <Switch on={rule.active} name={rule.name} disabled={toggle.isPending || checking} onToggle={() => void onToggle()} />
        <button type="button" className="btn btn-sm" onClick={onEdit}>Edit</button>
      </div>
      <dl style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 12px', fontSize: 13, margin: '12px 0 0' }}>
        <dt className="eyebrow">When</dt>
        <dd style={{ margin: 0 }}>{describeTrigger(meta, rule.trigger, rule.delayMinutes)}</dd>
        <dt className="eyebrow">If</dt>
        <dd style={{ margin: 0, display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {rule.conditions.length === 0 ? <span className="muted">Any lead</span>
            : rule.conditions.map((c, i) => <span key={i} className="badge">{describeCondition(meta, c)}</span>)}
        </dd>
        <dt className="eyebrow">Then</dt>
        <dd style={{ margin: 0 }}>
          <ol style={{ margin: 0, paddingLeft: 18 }}>{rule.actions.map((a, i) => <li key={i}>{describeAction(a, meta, templates)}</li>)}</ol>
        </dd>
      </dl>
      <p className="muted" style={{ fontSize: 11, margin: '10px 0 0' }}>
        Ran {rule.runCount} time{rule.runCount === 1 ? '' : 's'} · last {fmtDateTime(rule.lastRunAt)}
      </p>
      {rule.lastError && (
        <p className="body-sm" style={{ margin: '6px 0 0', padding: '6px 10px', border: '1px dashed var(--border-strong)', borderRadius: 'var(--radius-sm)' }}>
          Last problem ({fmtDateTime(rule.lastError.createdAt)}): {rule.lastError.detail ?? 'no details'}
        </p>
      )}
    </article>
  );
}

const isScheduled = (meta: SalesMeta, t: SalesTrigger) => meta.triggers.find((x) => x.key === t)?.kind === 'schedule';

/** Rule editor: name, WHEN, IF (all must match), THEN. */
export function RuleEditor({ rule, meta, templates, onClose }: { rule: AutomationRule | null; meta: SalesMeta; templates: SalesTemplate[]; onClose: () => void }) {
  const confirm = useConfirm();
  const showToast = useUIStore((s) => s.showToast);
  const [f, setF] = useState<AutomationRuleInput>(() => rule
    ? { name: rule.name, description: rule.description, trigger: rule.trigger, conditions: rule.conditions, actions: rule.actions, delayMinutes: rule.delayMinutes }
    : { name: '', description: '', trigger: meta.triggers[0]?.key ?? 'LEAD_CREATED', conditions: [], actions: [blankAction('CREATE_TASK', templates) as SalesAction], delayMinutes: 1440 });
  const [error, setError] = useState<string | null>(null);
  const save = useSalesMutation((body: AutomationRuleInput) => (rule ? salesApi.updateRule(rule.id, body) : salesApi.createRule(body)), [salesKeys.rules]);
  const del = useSalesMutation(() => salesApi.deleteRule(rule!.id), [salesKeys.rules]);
  const scheduled = isScheduled(meta, f.trigger);
  const minutes = f.delayMinutes ?? 0;
  const problem = !f.name.trim() ? 'Give the rule a name.'
    : f.actions.length === 0 ? 'Add at least one action.'
    : scheduled && minutes < 5 ? 'The time must be at least 5 minutes.'
    : null;

  return (
    <Modal open onClose={onClose} title={rule ? 'Edit rule' : 'New rule'} width={680}
      onSubmit={(e) => {
        e.preventDefault();
        if (problem) { setError(problem); return; }
        setError(null);
        const body: AutomationRuleInput = { ...f, name: f.name.trim(), description: f.description?.trim() || null, delayMinutes: scheduled ? minutes : 0 };
        save.mutate(body, {
          onSuccess: () => { showToast({ type: 'sage', text: 'Rule saved' }); onClose(); },
          onError: (err) => setError(errorText(err, 'Couldn’t save the rule')),
        });
      }}
      footer={<>
        {rule && (
          <button type="button" className="btn" style={{ marginRight: 'auto' }} disabled={del.isPending}
            onClick={async () => {
              if (await confirm({ title: `Delete “${rule.name}”?`, message: 'The rule stops for good. Tasks and messages it already made stay.', confirmLabel: 'Delete rule', danger: true })) {
                del.mutate(undefined, { onSuccess: onClose, onError: (err) => setError(errorText(err, 'Couldn’t delete the rule')) });
              }
            }}>Delete</button>
        )}
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</button>
      </>}>
      <div className="col" style={{ gap: 14 }}>
        <label className="col" style={{ gap: 4, fontSize: 13 }}>Name
          <input className="input" value={f.name} maxLength={120} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </label>
        <label className="col" style={{ gap: 4, fontSize: 13 }}>What it is for (optional)
          <input className="input" value={f.description ?? ''} maxLength={500} onChange={(e) => setF({ ...f, description: e.target.value })} />
        </label>

        <fieldset className="col" style={{ gap: 8, border: 0, padding: 0, margin: 0 }}>
          <legend className="eyebrow" style={{ marginBottom: 6 }}>When</legend>
          <select className="input" aria-label="Trigger" value={f.trigger}
            onChange={(e) => {
              const trigger = e.target.value as SalesTrigger;
              setF({ ...f, trigger, delayMinutes: isScheduled(meta, trigger) ? Math.max(5, f.delayMinutes || 1440) : 0 });
            }}>
            {meta.triggers.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
          </select>
          {scheduled && (
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
              {f.trigger === 'APPOINTMENT_REMINDER' ? 'Minutes before the call' : 'Minutes with no contact'}
              <input className="input" type="number" min={5} step={5} value={minutes} style={{ width: 120 }}
                onChange={(e) => setF({ ...f, delayMinutes: Number(e.target.value) })} />
              <span className="muted">{minutes >= 5 ? duration(minutes) : 'at least 5'}</span>
            </label>
          )}
        </fieldset>

        <fieldset className="col" style={{ gap: 8, border: 0, padding: 0, margin: 0 }}>
          <legend className="eyebrow" style={{ marginBottom: 6 }}>If (all must match)</legend>
          <ConditionsEditor meta={meta} value={f.conditions ?? []} onChange={(conditions) => setF({ ...f, conditions })} />
        </fieldset>

        <fieldset className="col" style={{ gap: 8, border: 0, padding: 0, margin: 0 }}>
          <legend className="eyebrow" style={{ marginBottom: 6 }}>Then</legend>
          <ActionsEditor meta={meta} templates={templates} value={f.actions} onChange={(actions) => setF({ ...f, actions: actions as SalesAction[] })} />
        </fieldset>

        {error && <p role="alert" className="body-sm" style={{ margin: 0, fontWeight: 600 }}>{error}</p>}
      </div>
    </Modal>
  );
}
