import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Skeleton } from '@lexdraft/ui';
import type { FlowRunSummary, SalesLead, SalesLeadPatch, SalesMeta, SalesStage } from '@lexdraft/types';
import { useConfirm } from '@/components/ConfirmDialog';
import { useUIStore } from '@/store/ui';
import {
  LEAD_VIEWS, errorText, salesApi, salesKeys, useFlows, useLead, useRunSteps, useSalesMutation, useSalesTemplates,
} from '../../sales-queries';
import {
  MESSAGE_STATUS_LABEL, RUN_STATUS_LABEL, accountLabel, fmtDateTime, moneyExact, sourceLabel, tempLabel, windowOpen,
} from '../../sales/describe';
import { LostReasonModal } from './LostReasonModal';

// The lead's page, as a drawer over the board: details, stage, WhatsApp,
// calls and notes, tasks, flow runs and the timeline.

const section: React.CSSProperties = { borderTop: '1px solid var(--border-subtle)', paddingTop: 14 };
const h3: React.CSSProperties = { fontSize: 13, fontWeight: 600, margin: '0 0 8px' };

export function LeadPanel({ leadId, meta, onClose }: { leadId: string; meta: SalesMeta; onClose: () => void }) {
  const { data, isLoading, isError, error } = useLead(leadId);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <>
      <div onClick={onClose} aria-hidden style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.25)', zIndex: 40 }} />
      <aside role="dialog" aria-modal="true" aria-label={data ? `Lead ${data.lead.name}` : 'Lead'}
        style={{ position: 'fixed', top: 0, right: 0, bottom: 0, width: 'min(560px, 100vw)', background: 'var(--bg-surface)', zIndex: 41,
          borderLeft: '1px solid var(--border-strong)', overflowY: 'auto', padding: 20, boxShadow: '0 0 24px rgba(0,0,0,0.12)' }}>
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close">Close</button>
        </div>
        {isLoading ? <div className="col">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} height={40} />)}</div>
          : isError || !data ? <p role="alert" className="body-sm">{errorText(error, 'Couldn’t load this lead.')}</p>
          : <LeadBody detail={data} meta={meta} onDeleted={onClose} />}
      </aside>
    </>
  );
}

function LeadBody({ detail, meta, onDeleted }: { detail: NonNullable<ReturnType<typeof useLead>['data']>; meta: SalesMeta; onDeleted: () => void }) {
  const { lead } = detail;
  const confirm = useConfirm();
  const showToast = useUIStore((s) => s.showToast);
  const toastErr = (err: unknown, fallback: string) => showToast({ type: 'vermillion', text: errorText(err, fallback) });
  const [losing, setLosing] = useState(false);
  const move = useSalesMutation((b: { stage: SalesStage; lostReason?: string }) => salesApi.moveStage(lead.id, b), LEAD_VIEWS);
  const del = useSalesMutation(() => salesApi.deleteLead(lead.id), LEAD_VIEWS);

  return (
    <div className="col" style={{ gap: 16 }}>
      <div>
        <div className="eyebrow">{lead.code} · {sourceLabel(lead.source)}</div>
        <h2 className="display-md" style={{ margin: '4px 0' }}>{lead.name}</h2>
        <div className="body-sm">
          <a href={`https://wa.me/${lead.phone.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer">{lead.phone}</a>
          {lead.email && <> · <a href={`mailto:${lead.email}`}>{lead.email}</a></>}
        </div>
        {lead.firmId && <div className="body-sm"><Link to={`/admin/firms/${lead.firmId}`}>Open their DifAi account</Link></div>}
        {lead.lostReason && lead.stage === 'LOST' && <p className="body-sm">Lost: {lead.lostReason}</p>}
        {lead.stage === 'WON' && <p className="body-sm">Paid since {fmtDateTime(lead.wonAt)}{lead.dealValue ? ` · ${moneyExact(lead.dealValue)} a month` : ''}</p>}
      </div>

      <label className="col" style={{ gap: 4, fontSize: 13 }}>
        Stage
        <select className="input" value={lead.stage} disabled={move.isPending}
          onChange={(e) => {
            const to = e.target.value as SalesStage;
            if (to === 'LOST') setLosing(true);
            else move.mutate({ stage: to }, { onError: (err) => toastErr(err, 'Could not move the lead') });
          }}>
          {meta.stages.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
      </label>
      {losing && <LostReasonModal name={lead.name} onCancel={() => setLosing(false)}
        onConfirm={(reason) => { setLosing(false); move.mutate({ stage: 'LOST', lostReason: reason }, { onError: (err) => toastErr(err, 'Could not move the lead') }); }} />}

      <Details lead={lead} meta={meta} />
      <Contact lead={lead} />
      <WhatsApp lead={lead} />
      <StartFlow lead={lead} />
      <Tasks detail={detail} />
      <Runs runs={detail.runs} />
      <Messages detail={detail} />

      <div style={section}>
        <h3 style={h3}>Timeline</h3>
        {detail.activities.length === 0 ? <p className="muted body-sm">Nothing yet.</p> : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }} className="col">
            {detail.activities.map((a) => (
              <li key={a.id} style={{ fontSize: 13 }}>
                <div><strong>{a.title}</strong></div>
                {a.body && <div style={{ whiteSpace: 'pre-wrap' }}>{a.body}</div>}
                <div className="muted" style={{ fontSize: 11 }}>{fmtDateTime(a.createdAt)}{a.userName ? ` · ${a.userName}` : ''}</div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div style={section}>
        <button type="button" className="btn btn-sm" disabled={del.isPending}
          onClick={async () => {
            const ok = await confirm({ title: `Delete ${lead.name}?`, message: 'The lead, its timeline, messages, tasks and flow runs are deleted. Their DifAi account, if any, is not touched.', confirmLabel: 'Delete lead', danger: true });
            if (ok) del.mutate(undefined, { onSuccess: onDeleted, onError: (err) => toastErr(err, 'Couldn’t delete the lead') });
          }}>Delete lead</button>
      </div>
    </div>
  );
}

function Details({ lead, meta }: { lead: SalesLead; meta: SalesMeta }) {
  const showToast = useUIStore((s) => s.showToast);
  const save = useSalesMutation((patch: SalesLeadPatch) => salesApi.updateLead(lead.id, patch), LEAD_VIEWS);
  const patch = (p: SalesLeadPatch) => save.mutate(p, { onError: (err) => showToast({ type: 'vermillion', text: errorText(err, 'Couldn’t save') }) });
  const [note, setNote] = useState(lead.note ?? '');
  useEffect(() => setNote(lead.note ?? ''), [lead.note]);
  const followUp = lead.nextFollowUpAt ? new Date(new Date(lead.nextFollowUpAt).getTime() + 5.5 * 3_600_000).toISOString().slice(0, 16) : '';
  const field = { gap: 4, fontSize: 12 } as const;

  return (
    <div style={section} className="col">
      <h3 style={h3}>Details</h3>
      <div className="grid-2">
        <label className="col" style={field}>Temperature
          <select className="input" value={lead.temperature} onChange={(e) => patch({ temperature: e.target.value as SalesLead['temperature'] })}>
            {meta.temperatures.map((t) => <option key={t} value={t}>{tempLabel(t)}</option>)}
          </select>
        </label>
        <label className="col" style={field}>Assigned to
          <select className="input" value={lead.assignedToId ?? ''} onChange={(e) => patch({ assignedToId: e.target.value || null })}>
            <option value="">Nobody (all admins get alerts)</option>
            {meta.team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </label>
        <label className="col" style={field}>Who they are
          <select className="input" value={lead.accountType ?? ''} onChange={(e) => patch({ accountType: (e.target.value || null) as SalesLead['accountType'] })}>
            <option value="">Not sure yet</option>
            {meta.accountTypes.map((a) => <option key={a} value={a}>{accountLabel(a)}</option>)}
          </select>
        </label>
        <label className="col" style={field}>Monthly value (Rs)
          <input className="input" type="number" min={0} defaultValue={lead.value ?? ''} key={`v${lead.value}`}
            onBlur={(e) => { const v = e.target.value === '' ? null : Number(e.target.value); if (v !== lead.value) patch({ value: v }); }} />
        </label>
        <label className="col" style={field}>City
          <input className="input" defaultValue={lead.city ?? ''} key={`c${lead.city}`} onBlur={(e) => { if ((e.target.value || null) !== lead.city) patch({ city: e.target.value || null }); }} />
        </label>
        <label className="col" style={field}>Email
          <input className="input" type="email" defaultValue={lead.email ?? ''} key={`e${lead.email}`} onBlur={(e) => { if ((e.target.value || null) !== lead.email) patch({ email: e.target.value || null }); }} />
        </label>
        <label className="col" style={field}>Next follow-up (IST)
          <input className="input" type="datetime-local" value={followUp}
            onChange={(e) => patch({ nextFollowUpAt: e.target.value ? new Date(`${e.target.value}:00+05:30`).toISOString() : null })} />
        </label>
        <div className="col" style={field}>
          WhatsApp messages
          <button type="button" role="switch" aria-checked={lead.messageOptIn} className="btn btn-sm"
            onClick={() => patch({ messageOptIn: !lead.messageOptIn })}>
            {lead.messageOptIn ? 'On: automated messages allowed' : 'Off: they said STOP'}
          </button>
        </div>
      </div>
      <label className="col" style={field}>Note
        <textarea className="input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => { if (note !== (lead.note ?? '')) patch({ note: note || null }); }} />
      </label>
      <p className="muted" style={{ fontSize: 11, margin: 0 }}>Added {fmtDateTime(lead.createdAt)} · last spoken to {fmtDateTime(lead.lastContactAt)} · last WhatsApp from them {fmtDateTime(lead.lastInboundAt)}</p>
    </div>
  );
}

function Contact({ lead }: { lead: SalesLead }) {
  const [text, setText] = useState('');
  const showToast = useUIStore((s) => s.showToast);
  const call = useSalesMutation((note: string) => salesApi.logContact(lead.id, note), LEAD_VIEWS);
  const note = useSalesMutation((n: string) => salesApi.addNote(lead.id, n), LEAD_VIEWS);
  const done = () => setText('');
  const onError = (err: unknown) => showToast({ type: 'vermillion', text: errorText(err, 'Couldn’t save') });
  return (
    <div style={section} className="col">
      <h3 style={h3}>Call or note</h3>
      <textarea className="input" rows={2} placeholder="What did they say?" value={text} onChange={(e) => setText(e.target.value)} aria-label="Call or note text" />
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="btn btn-sm btn-primary" disabled={call.isPending} onClick={() => call.mutate(text, { onSuccess: done, onError })}>Log a call</button>
        <button type="button" className="btn btn-sm" disabled={note.isPending || !text.trim()} onClick={() => note.mutate(text, { onSuccess: done, onError })}>Add note</button>
      </div>
      <p className="muted" style={{ fontSize: 11, margin: 0 }}>A call counts as contact, and moves a new lead to Contacted.</p>
    </div>
  );
}

function WhatsApp({ lead }: { lead: SalesLead }) {
  const templates = useSalesTemplates();
  const showToast = useUIStore((s) => s.showToast);
  const [mode, setMode] = useState<'template' | 'text'>('template');
  const [templateKey, setTemplateKey] = useState('');
  const [text, setText] = useState('');
  const send = useSalesMutation((b: { templateKey?: string | null; text?: string | null }) => salesApi.sendMessage(lead.id, b), LEAD_VIEWS);
  const open = windowOpen(lead.lastInboundAt);
  const active = (templates.data ?? []).filter((t) => t.active);
  const chosen = active.find((t) => t.key === templateKey);

  if (!lead.messageOptIn) {
    return <div style={section}><h3 style={h3}>WhatsApp</h3><p className="body-sm">They said STOP. Switch WhatsApp messages back on only if they ask for it.</p></div>;
  }
  return (
    <div style={section} className="col">
      <h3 style={h3}>Send a WhatsApp message</h3>
      {!open && (
        <p className="body-sm" style={{ margin: 0, padding: '6px 10px', border: '1px dashed var(--border-strong)', borderRadius: 'var(--radius-sm)' }}>
          More than 24 hours since they last wrote. WhatsApp only allows a template that has an approved Wasi template now.
        </p>
      )}
      <div style={{ display: 'flex', gap: 12, fontSize: 13 }}>
        <label><input type="radio" checked={mode === 'template'} onChange={() => setMode('template')} /> Template</label>
        <label><input type="radio" checked={mode === 'text'} onChange={() => setMode('text')} disabled={!open} /> Own words{!open ? ' (not now)' : ''}</label>
      </div>
      {mode === 'template' ? (
        <>
          <select className="input" aria-label="Template" value={templateKey} onChange={(e) => setTemplateKey(e.target.value)}>
            <option value="">Choose a template</option>
            {active.map((t) => <option key={t.key} value={t.key}>{t.name}{!open && !t.wasiTemplate ? ' (no Wasi template: will fail)' : ''}</option>)}
          </select>
          {chosen && <p className="muted" style={{ fontSize: 12, whiteSpace: 'pre-wrap', margin: 0 }}>{chosen.body}</p>}
        </>
      ) : (
        <textarea className="input" rows={3} maxLength={1024} value={text} onChange={(e) => setText(e.target.value)} aria-label="Message" />
      )}
      <div>
        <button type="button" className="btn btn-sm btn-primary"
          disabled={send.isPending || (mode === 'template' ? !templateKey : !text.trim())}
          onClick={() => send.mutate(mode === 'template' ? { templateKey } : { text }, {
            onSuccess: (r) => { setText(''); showToast({ type: 'sage', text: r.status === 'SIMULATED' ? 'Saved (test mode: not sent)' : 'Sent' }); },
            onError: (err) => showToast({ type: 'vermillion', text: errorText(err, 'Not sent') }),
          })}>
          {send.isPending ? 'Sending…' : 'Send'}
        </button>
      </div>
    </div>
  );
}

function StartFlow({ lead }: { lead: SalesLead }) {
  const flows = useFlows();
  const showToast = useUIStore((s) => s.showToast);
  const [flowId, setFlowId] = useState('');
  const start = useSalesMutation((id: string) => salesApi.startFlowForLead(lead.id, id), LEAD_VIEWS);
  const active = (flows.data ?? []).filter((f) => f.active);
  return (
    <div style={section} className="col">
      <h3 style={h3}>Start a WhatsApp flow</h3>
      {active.length === 0 ? <p className="muted body-sm">No flow is switched on. <Link to="/admin/sales/flows">See the flows</Link></p> : (
        <div style={{ display: 'flex', gap: 8 }}>
          <select className="input" aria-label="Flow" value={flowId} onChange={(e) => setFlowId(e.target.value)} style={{ flex: 1 }}>
            <option value="">Choose a flow</option>
            {active.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
          <button type="button" className="btn btn-sm" disabled={!flowId || start.isPending}
            onClick={() => start.mutate(flowId, {
              onSuccess: (r) => showToast({ type: r.started ? 'sage' : 'amber', text: r.started ? 'Flow started' : 'Not started: already in this flow, opted out, or at a stage where it stops' }),
              onError: (err) => showToast({ type: 'vermillion', text: errorText(err, 'Couldn’t start the flow') }),
            })}>Start</button>
        </div>
      )}
    </div>
  );
}

function Tasks({ detail }: { detail: NonNullable<ReturnType<typeof useLead>['data']> }) {
  const toggle = useSalesMutation((b: { id: string; done: boolean }) => salesApi.setTaskDone(b.id, b.done), LEAD_VIEWS);
  if (detail.tasks.length === 0) return null;
  return (
    <div style={section}>
      <h3 style={h3}>Tasks</h3>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }} className="col">
        {detail.tasks.map((t) => (
          <li key={t.id} style={{ fontSize: 13 }}>
            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              <input type="checkbox" checked={t.done} onChange={(e) => toggle.mutate({ id: t.id, done: e.target.checked })} />
              <span style={{ textDecoration: t.done ? 'line-through' : undefined }}>
                {t.title}<span className="muted"> · due {fmtDateTime(t.dueAt)}{t.priority === 'HIGH' ? ' · high' : ''}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Runs({ runs, showLead = false }: { runs: FlowRunSummary[]; showLead?: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const showToast = useUIStore((s) => s.showToast);
  const stop = useSalesMutation((id: string) => salesApi.stopRun(id), [...LEAD_VIEWS, salesKeys.flows]);
  if (runs.length === 0) return showLead ? <p className="muted body-sm">No runs yet.</p> : null;
  return (
    <div style={showLead ? undefined : section}>
      {!showLead && <h3 style={h3}>WhatsApp flows</h3>}
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }} className="col">
        {runs.map((r) => (
          <li key={r.id} style={{ fontSize: 13, borderBottom: '1px solid var(--border-subtle)', paddingBottom: 6 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <strong style={{ flex: 1 }}>{showLead ? r.leadName : r.flowName}</strong>
              <span className="badge">{RUN_STATUS_LABEL[r.status] ?? r.status}</span>
              <button type="button" className="btn btn-ghost btn-sm" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>Steps</button>
              {(r.status === 'ACTIVE' || r.status === 'WAITING_REPLY') && (
                <button type="button" className="btn btn-sm" disabled={stop.isPending}
                  onClick={() => stop.mutate(r.id, { onError: (err) => showToast({ type: 'vermillion', text: errorText(err, 'Couldn’t stop') }) })}>Stop</button>
              )}
            </div>
            <div className="muted" style={{ fontSize: 11 }}>
              Started {fmtDateTime(r.startedAt)}
              {r.nextRunAt && (r.status === 'ACTIVE' || r.status === 'WAITING_REPLY') ? ` · next step ${fmtDateTime(r.nextRunAt)}` : ''}
              {r.stopReason ? ` · ${r.stopReason}` : ''}
            </div>
            {open === r.id && <RunSteps runId={r.id} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

function RunSteps({ runId }: { runId: string }) {
  const { data, isLoading } = useRunSteps(runId);
  if (isLoading) return <Skeleton height={30} />;
  if (!data?.length) return <p className="muted" style={{ fontSize: 12 }}>No steps yet.</p>;
  return (
    <ol style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 12 }}>
      {data.map((s) => (
        <li key={s.id}>{s.nodeType.replace('_', ' ')}: {s.outcome}{s.detail ? ` (${s.detail})` : ''} <span className="muted">{fmtDateTime(s.createdAt)}</span></li>
      ))}
    </ol>
  );
}

function Messages({ detail }: { detail: NonNullable<ReturnType<typeof useLead>['data']> }) {
  if (detail.messages.length === 0) return null;
  return (
    <div style={section}>
      <h3 style={h3}>WhatsApp messages</h3>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }} className="col">
        {detail.messages.map((m) => (
          <li key={m.id} style={{ alignSelf: m.direction === 'IN' ? 'flex-start' : 'flex-end', maxWidth: '88%', fontSize: 13,
            padding: '8px 10px', borderRadius: 10, border: '1px solid var(--border-subtle)', background: m.direction === 'IN' ? 'var(--bg-surface-2)' : 'var(--bg-surface)' }}>
            <div style={{ whiteSpace: 'pre-wrap' }}>{m.body}</div>
            <div className="muted" style={{ fontSize: 11, marginTop: 4 }}>
              {fmtDateTime(m.createdAt)} · <strong>{MESSAGE_STATUS_LABEL[m.status] ?? m.status}</strong>{m.automated ? ' · automated' : ''}{m.templateKey ? ` · ${m.templateKey}` : ''}
            </div>
            {m.error && <div style={{ fontSize: 11, marginTop: 2 }}>Why: {m.error}</div>}
          </li>
        ))}
      </ul>
    </div>
  );
}

