import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon, Skeleton } from '@lexdraft/ui';
import type { FlowRunSummary, SalesCallOutcome, SalesLead, SalesLeadDetail, SalesLeadPatch, SalesMeta, SalesStage, SalesTask } from '@lexdraft/types';
import { useConfirm } from '@/components/ConfirmDialog';
import { useUIStore } from '@/store/ui';
import {
  LEAD_VIEWS, errorText, salesApi, salesKeys, useFlows, useLead, useMessagePreview, useRunSteps, useSalesMutation, useSalesSettings, useSalesTemplates,
} from '../../sales-queries';
import {
  MESSAGE_STATUS_LABEL, RUN_STATUS_LABEL, accountLabel, fmtDateTime, moneyExact, sourceLabel, stageLabel, tempLabel, windowOpen,
} from '../../sales/describe';
import {
  PIPELINE, buildTimeline, channelLabel, followUpPresets, followUpText, fromIstInput, nextStepText, stageStep, toIstInput, waMeLink,
} from '../../sales/leads';
import { TempMark } from '../../sales/lead-bits';
import { LostReasonModal } from './LostReasonModal';
import { useAuthStore } from '@/store/auth';
import { LEAD_INTERNAL_REASON, useSetLeadInternal } from './internal-queries';

// =============================================================================
// The lead's page, as a drawer over the board or the list (sales-pipeline.md,
// "Lead page"): where they are in the pipeline, where they came from, the next
// step, the manual follow-up actions (send WhatsApp, open WhatsApp on your
// phone, log a call, next follow-up, note), tasks, the timeline and details.
// Every manual action writes a timeline row.
// =============================================================================

type ActionKey = 'send' | 'phone' | 'call' | 'followup' | 'note';
type Picked = { templateKey: string; text: string; mode: 'template' | 'text' };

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
      <aside role="dialog" aria-modal="true" aria-label={data ? `Lead ${data.lead.name}` : 'Lead'} className="lead-drawer">
        <div className="lead-drawer-top">
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="eyebrow">{data ? `${data.lead.code} · ${sourceLabel(data.lead.source)}` : 'Lead'}</div>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close"><Icon name="close" size={14} /> Close</button>
        </div>
        <div className="lead-drawer-body">
          {isLoading ? <div className="col">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} height={44} />)}</div>
            : isError || !data ? <p role="alert" className="body-sm">{errorText(error, 'Couldn’t load this lead.')}</p>
            : <LeadBody detail={data} meta={meta} onDeleted={onClose} />}
        </div>
      </aside>
    </>
  );
}

function useToasts() {
  const showToast = useUIStore((s) => s.showToast);
  return {
    ok: (text: string) => showToast({ type: 'sage', text }),
    err: (e: unknown, fallback: string) => showToast({ type: 'vermillion', text: errorText(e, fallback) }),
    warn: (text: string) => showToast({ type: 'amber', text }),
  };
}

function LeadBody({ detail, meta, onDeleted }: { detail: SalesLeadDetail; meta: SalesMeta; onDeleted: () => void }) {
  const { lead } = detail;
  const confirm = useConfirm();
  const toast = useToasts();
  const [action, setAction] = useState<ActionKey | null>(null);
  // An opened action (Log a call, …) can start below the fold on a phone: bring it into view.
  const actionPanel = useRef<HTMLDivElement>(null);
  useEffect(() => { if (action) revealPanel(actionPanel.current); }, [action]);
  const del = useSalesMutation(() => salesApi.deleteLead(lead.id), LEAD_VIEWS);
  const openTasks = detail.tasks.filter((t) => !t.done);
  const doneTasks = detail.tasks.filter((t) => t.done);
  const next = nextStepText(detail);
  // "Meta ads · awareness_dec2026": channel without its hint, then the campaign
  // (or the site); the raw values in the tooltip.
  const channelName = channelLabel(meta, detail.origin?.channel ?? lead.channel).replace(/\s*\(.*\)\s*$/, '');
  const cameDetail = detail.origin?.campaign || detail.origin?.source || '';
  const came = cameDetail ? `${channelName} · ${cameDetail}` : channelName;
  const cameRaw = [detail.origin?.source ? `source: ${detail.origin.source}` : '', detail.origin?.campaign ? `campaign: ${detail.origin.campaign}` : '',
    detail.origin?.landing ? `first page: ${detail.origin.landing}` : ''].filter(Boolean).join(' · ');

  return (
    <>
      <header className="col" style={{ gap: 6 }}>
        <h2 className="display-md" style={{ margin: 0, overflowWrap: 'anywhere' }}>{lead.name}</h2>
        <div className="body-sm" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <a href={`tel:${lead.phone}`}>{lead.phone}</a>
          {lead.email && <a href={`mailto:${lead.email}`} style={{ overflowWrap: 'anywhere' }}>{lead.email}</a>}
          {lead.firmId && <Link to={`/admin/firms/${lead.firmId}`}>Their DifAi account</Link>}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <TempMark t={lead.temperature} />
          <span className="badge" title={cameRaw || undefined}>{came}</span>
          {lead.accountType && <span className="badge">{accountLabel(lead.accountType)}</span>}
          {!lead.messageOptIn && <span className="badge">Said STOP on WhatsApp</span>}
          {(detail.internal?.internal ?? lead.internal) && <span className="badge badge-vermillion" title="Left out of the dashboard numbers">Internal / test</span>}
        </div>
      </header>

      <StageStepper lead={lead} meta={meta} />

      <dl className="lead-facts">
        <div><dt>Came from</dt><dd title={cameRaw || undefined}>{came}</dd></div>
        {detail.origin?.campaign && <div><dt>Campaign</dt><dd>{detail.origin.campaign}</dd></div>}
        {detail.origin?.landing && <div><dt>First page</dt><dd>{detail.origin.landing}</dd></div>}
        <div><dt>Lead source</dt><dd>{sourceLabel(lead.source)}</dd></div>
        <div><dt>Next follow-up</dt><dd>{lead.nextFollowUpAt ? followUpText(lead.nextFollowUpAt) : 'Not set'}</dd></div>
        <div><dt>Last call / message by us</dt><dd>{fmtDateTime(lead.lastContactAt)}</dd></div>
        <div><dt>Last WhatsApp from them</dt><dd>{fmtDateTime(lead.lastInboundAt)}</dd></div>
        <div><dt>Assigned to</dt><dd>{lead.assignedToId ? meta.team.find((m) => m.id === lead.assignedToId)?.name ?? 'Someone' : 'Nobody'}</dd></div>
        {lead.value ? <div><dt>Value</dt><dd>{moneyExact(lead.value)} a month</dd></div> : null}
        {lead.stage === 'WON' && <div><dt>Paid since</dt><dd>{fmtDateTime(lead.wonAt)}</dd></div>}
        {lead.stage === 'LOST' && lead.lostReason && <div><dt>Lost because</dt><dd>{lead.lostReason}</dd></div>}
      </dl>

      <section className="lead-nextstep" aria-label="Next step">
        <strong>Next step: {next.title}</strong>
        <p>{next.detail}</p>
      </section>

      <section aria-label="Follow up" className="col" style={{ gap: 10 }}>
        <div className="lead-actions" role="group" aria-label="Follow-up actions">
          {([
            ['send', 'chat', 'Send WhatsApp'], ['phone', 'arrow', 'Open in WhatsApp'], ['call', 'user', 'Log a call'],
            ['followup', 'calendar', 'Next follow-up'], ['note', 'edit', 'Add a note'],
          ] as const).map(([key, icon, label]) => (
            <button key={key} type="button" className="btn btn-sm" aria-pressed={action === key} aria-controls="lead-action-panel"
              onClick={() => setAction(action === key ? null : key)}>
              <Icon name={icon} size={14} /> {label}
            </button>
          ))}
        </div>
        {action && (
          <div id="lead-action-panel" ref={actionPanel} className="lead-action-panel">
            {action === 'send' && <SendPanel lead={lead} onDone={() => setAction(null)} />}
            {action === 'phone' && <PhonePanel lead={lead} onDone={() => setAction(null)} />}
            {action === 'call' && <CallPanel lead={lead} meta={meta} onDone={() => setAction(null)} />}
            {action === 'followup' && <FollowUpPanel lead={lead} onDone={() => setAction(null)} />}
            {action === 'note' && <NotePanel lead={lead} onDone={() => setAction(null)} />}
          </div>
        )}
      </section>

      {openTasks.length > 0 && <Tasks tasks={openTasks} title={`To do (${openTasks.length})`} />}

      <Timeline detail={detail} />

      <Details lead={lead} meta={meta} />
      <StartFlow lead={lead} />
      <Runs runs={detail.runs} />
      {doneTasks.length > 0 && <Tasks tasks={doneTasks} title={`Done tasks (${doneTasks.length})`} collapsed />}

      <InternalLeadSwitch detail={detail} />

      <div className="lead-section">
        <button type="button" className="btn btn-sm" disabled={del.isPending}
          onClick={async () => {
            const ok = await confirm({ title: `Delete ${lead.name}?`, message: 'The lead, its timeline, messages, tasks and flow runs are deleted. Their DifAi account, if any, is not touched.', confirmLabel: 'Delete lead', danger: true });
            if (ok) del.mutate(undefined, { onSuccess: onDeleted, onError: (e) => toast.err(e, 'Couldn’t delete the lead') });
          }}>Delete lead</button>
      </div>
    </>
  );
}

/** Scrolls an opened panel into view, smoothly unless the person asked for less motion. */
export function revealPanel(el: HTMLElement | null) {
  if (!el || typeof el.scrollIntoView !== 'function') return;
  const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
}

/** "Internal / test lead" switch (admin accuracy, migration 0162): superadmins only, audited lead.internal. */
export function InternalLeadSwitch({ detail }: { detail: SalesLeadDetail }) {
  const isSuperadmin = useAuthStore((s) => !!s.user?.isSuperadmin);
  const set = useSetLeadInternal(detail.lead.id);
  const toast = useToasts();
  if (!isSuperadmin || !detail.internal) return null;
  const { marked, internal, reason } = detail.internal;
  const byRule = internal && !marked;
  return (
    <section className="lead-section" aria-labelledby="lead-internal-h">
      <h3 id="lead-internal-h" className="eyebrow" style={{ margin: '0 0 8px' }}>Internal / test lead</h3>
      <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: set.isPending ? 'wait' : 'pointer', fontSize: 13 }}>
        <input type="checkbox" role="switch" aria-checked={marked} checked={marked} disabled={set.isPending} style={{ marginTop: 3 }}
          onChange={(e) => set.mutate(e.target.checked, {
            onSuccess: () => toast.ok(e.target.checked ? 'Marked internal / test: left out of the numbers' : 'Counted as a real lead again'),
            onError: (err) => toast.err(err, 'Couldn’t change the internal mark'),
          })} />
        <span>
          <strong>Internal / test lead: left out of all dashboard numbers</strong>
          <span className="muted" style={{ display: 'block', marginTop: 4 }}>
            For DifAi’s own tests and people who are not real prospects. The lead keeps working; it is hidden from the board
            and the list (unless “Show internal” is on) and left out of every count.
          </span>
        </span>
      </label>
      {byRule && (
        <p className="muted" role="note" style={{ fontSize: 13, margin: '10px 0 0' }}>
          Already left out automatically: {reason ? LEAD_INTERNAL_REASON[reason] : 'internal by the rule'}. This switch cannot count it back in.
        </p>
      )}
    </section>
  );
}

/** New → Contacted → … → Paid, in order; tap a step to move the lead there. Lost is separate and asks why. */
function StageStepper({ lead, meta }: { lead: SalesLead; meta: SalesMeta }) {
  const toast = useToasts();
  const [losing, setLosing] = useState(false);
  const move = useSalesMutation((b: { stage: SalesStage; lostReason?: string }) => salesApi.moveStage(lead.id, b), LEAD_VIEWS);
  const at = stageStep(lead.stage);
  const go = (stage: SalesStage, lostReason?: string) =>
    move.mutate({ stage, lostReason }, { onSuccess: () => toast.ok(`Moved to ${stageLabel(meta, stage)}`), onError: (e) => toast.err(e, 'Could not move the lead') });
  return (
    <section className="col" style={{ gap: 6 }} aria-label="Stage">
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <span style={{ fontSize: 12, fontWeight: 600, flex: 1 }}>Stage: {stageLabel(meta, lead.stage)}</span>
        {lead.stage !== 'LOST' && <button type="button" className="btn btn-ghost btn-sm" disabled={move.isPending} onClick={() => setLosing(true)}>Mark lost</button>}
      </div>
      <div className="lead-stepper" role="group" aria-label="Move to stage">
        {PIPELINE.map((s, i) => (
          <button key={s} type="button" disabled={move.isPending || s === lead.stage}
            data-state={s === lead.stage ? 'current' : at > i ? 'done' : 'todo'} aria-current={s === lead.stage ? 'step' : undefined}
            title={s === lead.stage ? 'Current stage' : `Move to ${stageLabel(meta, s)}`} onClick={() => go(s)}>
            {stageLabel(meta, s)}
          </button>
        ))}
      </div>
      {(lead.stage === 'LOST' || lead.stage === 'DISQUALIFIED') && <p className="muted" style={{ fontSize: 12, margin: 0 }}>{stageLabel(meta, lead.stage)}. Tap a stage to reopen the lead.</p>}
      {losing && <LostReasonModal name={lead.name} onCancel={() => setLosing(false)} onConfirm={(reason) => { setLosing(false); go('LOST', reason); }} />}
    </section>
  );
}

/** Template or own words, for Send WhatsApp and Open in WhatsApp. */
function MessagePicker({ value, onChange, textNote }: { value: Picked; onChange: (v: Picked) => void; textNote?: string }) {
  const templates = useSalesTemplates();
  const active = (templates.data ?? []).filter((t) => t.active);
  return (
    <>
      <div style={{ display: 'flex', gap: 14, fontSize: 13, flexWrap: 'wrap' }}>
        <label><input type="radio" checked={value.mode === 'template'} onChange={() => onChange({ ...value, mode: 'template' })} /> Template</label>
        <label><input type="radio" checked={value.mode === 'text'} onChange={() => onChange({ ...value, mode: 'text' })} /> Own words{textNote ? ` (${textNote})` : ''}</label>
      </div>
      {value.mode === 'template' ? (
        <select className="input" aria-label="Template" value={value.templateKey} onChange={(e) => onChange({ ...value, templateKey: e.target.value })}>
          <option value="">Choose a template</option>
          {active.map((t) => <option key={t.key} value={t.key}>{t.name}{t.wasiTemplate ? '' : ' (not approved by Meta)'}</option>)}
        </select>
      ) : (
        <textarea className="input" rows={4} maxLength={1024} value={value.text} placeholder="Write the message" aria-label="Message"
          onChange={(e) => onChange({ ...value, text: e.target.value })} />
      )}
    </>
  );
}

/** (a) Send now from DifAi's WhatsApp number, with the 24-hour rule explained. */
function SendPanel({ lead, onDone }: { lead: SalesLead; onDone: () => void }) {
  const toast = useToasts();
  const settings = useSalesSettings();
  const open = windowOpen(lead.lastInboundAt);
  const live = settings.data?.sendMode === 'live';
  const [m, setM] = useState<Picked>({ templateKey: '', text: '', mode: open ? 'text' : 'template' });
  const isTemplate = m.mode === 'template';
  const preview = useMessagePreview(lead.id, { templateKey: m.templateKey }, isTemplate && !!m.templateKey);
  const send = useSalesMutation((b: { templateKey?: string | null; text?: string | null }) => salesApi.sendMessage(lead.id, b), LEAD_VIEWS);
  const why = !lead.messageOptIn ? 'They said STOP, so nothing can be sent to them.'
    : isTemplate
      ? (!m.templateKey ? null : preview.isError ? errorText(preview.error, 'Couldn’t check this template') : preview.data?.blocked ?? null)
      : (!m.text.trim() ? null
        : live && !open ? 'More than 24 hours since they last wrote: WhatsApp allows only an approved template now. Pick a template, or use Open in WhatsApp to send it from your phone.'
        : null);
  const ready = isTemplate ? !!m.templateKey && !!preview.data && !why : !!m.text.trim() && !why;

  return (
    <>
      <strong style={{ fontSize: 13 }}>Send a WhatsApp message now</strong>
      <p className="muted" style={{ fontSize: 12, margin: 0 }}>
        {open ? 'They wrote in the last 24 hours, so your own words can go too.' : 'WhatsApp’s rule: more than 24 hours since they last wrote, so only a Meta-approved template can go from DifAi’s number.'}
        {!live ? ' Test mode is on: the message is saved, not sent.' : ''}
      </p>
      <MessagePicker value={m} onChange={setM} textNote={live && !open ? 'only within 24 hours' : undefined} />
      {isTemplate && m.templateKey && (preview.isLoading ? <Skeleton height={60} /> : preview.data && <div className="lead-preview" aria-label="Preview">{preview.data.body}</div>)}
      {why && <p className="lead-why" role="note">{why}</p>}
      <div>
        <button type="button" className="btn btn-primary btn-sm" disabled={!ready || send.isPending}
          onClick={() => send.mutate(isTemplate ? { templateKey: m.templateKey } : { text: m.text }, {
            onSuccess: (r) => { toast.ok(r.status === 'SIMULATED' ? 'Saved (test mode: not sent)' : 'Sent'); onDone(); },
            onError: (e) => toast.err(e, 'Not sent'),
          })}>
          {send.isPending ? 'Sending…' : 'Send now'}
        </button>
      </div>
    </>
  );
}

/** (b) Open WhatsApp on this phone or computer with the message typed in, then log it. */
function PhonePanel({ lead, onDone }: { lead: SalesLead; onDone: () => void }) {
  const toast = useToasts();
  const [m, setM] = useState<Picked>({ templateKey: '', text: '', mode: 'template' });
  const [opened, setOpened] = useState(false);
  const [edited, setEdited] = useState<string | null>(null);
  const preview = useMessagePreview(lead.id, { templateKey: m.templateKey }, m.mode === 'template' && !!m.templateKey);
  useEffect(() => setEdited(null), [m.templateKey, m.mode]);
  const body = m.mode === 'text' ? m.text : edited ?? preview.data?.body ?? '';
  const mark = useSalesMutation((b: { body: string; templateKey?: string | null }) => salesApi.sentByHand(lead.id, b), LEAD_VIEWS);

  return (
    <>
      <strong style={{ fontSize: 13 }}>Send it yourself from WhatsApp</strong>
      <p className="muted" style={{ fontSize: 12, margin: 0 }}>Opens WhatsApp with the message typed in. Send it from your own phone, then tap Mark as sent so it goes on the timeline. No 24-hour limit: it is a normal chat from your number.</p>
      <MessagePicker value={m} onChange={setM} />
      {m.mode === 'template' && m.templateKey && (preview.isLoading ? <Skeleton height={60} /> : (
        <label className="col" style={{ gap: 4, fontSize: 12 }}>Message (you can change it)
          <textarea className="input" rows={6} value={body} onChange={(e) => setEdited(e.target.value)} />
        </label>
      ))}
      {m.mode === 'template' && preview.data?.missing.length ? <p className="lead-why">Fill in the parts in [brackets] first: this lead has no {preview.data.missing.join(', ')}.</p> : null}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <a className={`btn btn-sm${opened ? '' : ' btn-primary'}`} href={body.trim() ? waMeLink(lead.phone, body) : undefined} target="_blank" rel="noopener noreferrer"
          aria-disabled={!body.trim()} onClick={(e) => { if (!body.trim()) e.preventDefault(); else setOpened(true); }}
          style={{ pointerEvents: body.trim() ? undefined : 'none', opacity: body.trim() ? 1 : 0.5 }}>
          <Icon name="arrow" size={14} /> Open in WhatsApp
        </a>
        <button type="button" className={`btn btn-sm${opened ? ' btn-primary' : ''}`} disabled={!body.trim() || mark.isPending}
          onClick={() => mark.mutate({ body, templateKey: m.mode === 'template' ? m.templateKey || null : null }, {
            onSuccess: () => { toast.ok('Logged as sent'); onDone(); }, onError: (e) => toast.err(e, 'Couldn’t log it'),
          })}>
          {mark.isPending ? 'Saving…' : 'Mark as sent'}
        </button>
      </div>
    </>
  );
}

/** (c) Log a call with how it went, and plan the next follow-up in the same step. */
function CallPanel({ lead, meta, onDone }: { lead: SalesLead; meta: SalesMeta; onDone: () => void }) {
  const toast = useToasts();
  const outcomes = meta.callOutcomes ?? [{ key: 'spoke' as SalesCallOutcome, label: 'Spoke to them' }];
  const [outcome, setOutcome] = useState<SalesCallOutcome>('spoke');
  const [note, setNote] = useState('');
  const [followUp, setFollowUp] = useState<string | null | undefined>(undefined);
  const call = useSalesMutation(() => salesApi.logContact(lead.id, note, { outcome, ...(followUp !== undefined ? { nextFollowUpAt: followUp } : {}) }), LEAD_VIEWS);
  return (
    <>
      <strong style={{ fontSize: 13 }}>Log a call</strong>
      <div className="sales-chips" role="radiogroup" aria-label="How did it go?">
        {outcomes.map((o) => (
          <button key={o.key} type="button" role="radio" aria-checked={outcome === o.key} className={`chip${outcome === o.key ? ' active' : ''}`} onClick={() => setOutcome(o.key)}>{o.label}</button>
        ))}
      </div>
      <textarea className="input" rows={3} placeholder="What did they say?" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Call notes" />
      <FollowUpPicker value={followUp === undefined ? lead.nextFollowUpAt : followUp} onChange={setFollowUp} label="Next follow-up" />
      <p className="muted" style={{ fontSize: 11.5, margin: 0 }}>A call that reached them counts as contact and moves a new lead to Contacted. No answer, busy or a wrong number is logged but does not count as contact.</p>
      <div>
        <button type="button" className="btn btn-primary btn-sm" disabled={call.isPending}
          onClick={() => call.mutate(undefined, { onSuccess: () => { toast.ok('Call logged'); onDone(); }, onError: (e) => toast.err(e, 'Couldn’t save') })}>
          {call.isPending ? 'Saving…' : 'Save call'}
        </button>
      </div>
    </>
  );
}

function FollowUpPicker({ value, onChange, label }: { value: string | null; onChange: (iso: string | null) => void; label: string }) {
  return (
    <div className="col" style={{ gap: 6 }}>
      <span style={{ fontSize: 12, fontWeight: 600 }}>{label}: {value ? followUpText(value) : 'not set'}</span>
      <div className="sales-chips">
        {followUpPresets().map((p) => <button key={p.label} type="button" className="chip chip-sm" onClick={() => onChange(p.iso)}>{p.label}</button>)}
        {value && <button type="button" className="chip chip-sm" onClick={() => onChange(null)}>Clear</button>}
      </div>
      <input className="input" type="datetime-local" aria-label={`${label} (IST)`} value={toIstInput(value)} onChange={(e) => onChange(fromIstInput(e.target.value))} />
    </div>
  );
}

/** (d) When to follow up next. */
function FollowUpPanel({ lead, onDone }: { lead: SalesLead; onDone: () => void }) {
  const toast = useToasts();
  const [value, setValue] = useState<string | null>(lead.nextFollowUpAt);
  const save = useSalesMutation((iso: string | null) => salesApi.updateLead(lead.id, { nextFollowUpAt: iso }), LEAD_VIEWS);
  return (
    <>
      <FollowUpPicker value={value} onChange={setValue} label="Next follow-up" />
      <div>
        <button type="button" className="btn btn-primary btn-sm" disabled={save.isPending || value === lead.nextFollowUpAt}
          onClick={() => save.mutate(value, { onSuccess: () => { toast.ok(value ? 'Follow-up set' : 'Follow-up cleared'); onDone(); }, onError: (e) => toast.err(e, 'Couldn’t save') })}>
          Save follow-up
        </button>
      </div>
    </>
  );
}

function NotePanel({ lead, onDone }: { lead: SalesLead; onDone: () => void }) {
  const toast = useToasts();
  const [text, setText] = useState('');
  const note = useSalesMutation((n: string) => salesApi.addNote(lead.id, n), LEAD_VIEWS);
  return (
    <>
      <textarea className="input" rows={3} placeholder="A note for the team" value={text} onChange={(e) => setText(e.target.value)} aria-label="Note" />
      <div>
        <button type="button" className="btn btn-primary btn-sm" disabled={note.isPending || !text.trim()}
          onClick={() => note.mutate(text, { onSuccess: () => { toast.ok('Note added'); onDone(); }, onError: (e) => toast.err(e, 'Couldn’t save') })}>Add note</button>
      </div>
    </>
  );
}

/** Tasks for this lead. A flow's Manual step shows its message with Open in WhatsApp and Mark as sent. */
export function Tasks({ tasks, title, collapsed = false }: { tasks: SalesTask[]; title: string; collapsed?: boolean }) {
  const [open, setOpen] = useState(!collapsed);
  return (
    <section className="lead-section">
      <h3 style={{ display: 'flex', alignItems: 'center' }}>
        <span style={{ flex: 1 }}>{title}</span>
        {collapsed && <button type="button" className="btn btn-ghost btn-sm" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show'}</button>}
      </h3>
      {open && <ul style={{ listStyle: 'none', margin: 0, padding: 0 }} className="col">{tasks.map((t) => <TaskItem key={t.id} task={t} />)}</ul>}
    </section>
  );
}

export function TaskItem({ task: t, assignee, leadLink = false }: { task: SalesTask; assignee?: string; leadLink?: boolean }) {
  const toast = useToasts();
  const toggle = useSalesMutation((b: { id: string; done: boolean }) => salesApi.setTaskDone(b.id, b.done), [...LEAD_VIEWS, salesKeys.flows]);
  const late = !t.done && new Date(t.dueAt).getTime() < Date.now();
  const manual = t.kind === 'MANUAL_MESSAGE';
  const onErr = (err: unknown) => toast.err(err, 'Couldn’t save');
  return (
    <li style={{ fontSize: 13, padding: '10px 0', borderBottom: '1px solid var(--border-subtle)', gap: 8 }} className="col">
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <label className="acc-check-hit">
          <input type="checkbox" checked={t.done} style={{ width: 20, height: 20, marginTop: 1, flex: 'none' }} aria-label={`Done: ${t.title}`}
            onChange={(e) => toggle.mutate({ id: t.id, done: e.target.checked }, { onError: onErr })} />
        </label>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ textDecoration: t.done ? 'line-through' : undefined, fontSize: 14 }}>
            {manual && <span className="badge" style={{ marginRight: 6 }}>Send by hand</span>}{t.title}
          </div>
          <div className="muted" style={{ fontSize: 12 }}>
            {late ? <strong style={{ color: 'var(--text-primary)' }}>Late · </strong> : null}
            Due {fmtDateTime(t.dueAt)}{t.priority === 'HIGH' ? ' · high priority' : ''}{assignee ? ` · ${assignee}` : ''}
            {t.flowName ? ` · flow “${t.flowName}”${t.flowWaiting ? ' is waiting for this' : ''}` : ''}
          </div>
        </div>
        {leadLink && t.leadId && <Link className="btn btn-ghost btn-sm" to={`/admin/sales/leads?lead=${t.leadId}`}>{t.leadName ?? 'Open lead'}</Link>}
        {leadLink && !t.leadId && t.firmId && <Link className="btn btn-ghost btn-sm" to={`/admin/firms/${t.firmId}`}>Open firm</Link>}
      </div>
      {manual && !t.done && (
        <div className="col" style={{ gap: 8, paddingLeft: 30 }}>
          {t.message ? <div className="lead-preview">{t.message}</div> : <p className="lead-why">The message could not be filled in. Open the lead and write it yourself.</p>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {t.leadPhone && (
              <a className="btn btn-sm btn-primary" href={waMeLink(t.leadPhone, t.message)} target="_blank" rel="noopener noreferrer">
                <Icon name="arrow" size={14} /> Open in WhatsApp
              </a>
            )}
            <button type="button" className="btn btn-sm" disabled={toggle.isPending}
              onClick={() => toggle.mutate({ id: t.id, done: true }, { onSuccess: () => toast.ok(t.flowWaiting ? 'Marked as sent: the flow carries on' : 'Marked as sent'), onError: onErr })}>
              Mark as sent
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

/** Activities, WhatsApp messages and flow runs, newest first. */
function Timeline({ detail }: { detail: SalesLeadDetail }) {
  const [all, setAll] = useState(false);
  const items = buildTimeline(detail);
  const shown = all ? items : items.slice(0, 15);
  return (
    <section className="lead-section" aria-label="Timeline">
      <h3>Timeline</h3>
      {items.length === 0 ? <p className="muted body-sm" style={{ margin: 0 }}>Nothing yet.</p> : (
        <ol className="lead-timeline">
          {shown.map((it) => {
            if (it.kind === 'message') {
              const m = it.message;
              return (
                <li key={it.id} data-kind="message" data-dir={m.direction}>
                  <strong>{m.direction === 'IN' ? 'WhatsApp from them' : m.automated ? 'WhatsApp sent by an automation' : 'WhatsApp sent'}</strong>
                  <div className="bubble">{m.body}</div>
                  <div className="when">
                    {fmtDateTime(m.createdAt)} · {MESSAGE_STATUS_LABEL[m.status] ?? m.status}{m.templateKey ? ` · ${m.templateKey}` : ''}{m.error ? ` · why: ${m.error}` : ''}
                  </div>
                </li>
              );
            }
            if (it.kind === 'run') {
              const r = it.run;
              return (
                <li key={it.id} data-kind="run">
                  <strong>{it.event === 'started' ? `Flow started: ${r.flowName}` : `Flow ${(RUN_STATUS_LABEL[r.status] ?? r.status).toLowerCase()}: ${r.flowName}`}</strong>
                  {it.event === 'ended' && r.stopReason && <div>{r.stopReason}</div>}
                  <div className="when">{fmtDateTime(it.at)}</div>
                </li>
              );
            }
            const a = it.activity;
            return (
              <li key={it.id} data-kind="activity">
                <strong>{a.title}</strong>
                {a.body && <div style={{ whiteSpace: 'pre-wrap' }}>{a.body}</div>}
                <div className="when">{fmtDateTime(a.createdAt)}{a.userName ? ` · ${a.userName}` : ''}</div>
              </li>
            );
          })}
        </ol>
      )}
      {items.length > 15 && <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 8 }} onClick={() => setAll(!all)}>{all ? 'Show less' : `Show all ${items.length}`}</button>}
    </section>
  );
}

function Details({ lead, meta }: { lead: SalesLead; meta: SalesMeta }) {
  const toast = useToasts();
  const [open, setOpen] = useState(false);
  const save = useSalesMutation((patch: SalesLeadPatch) => salesApi.updateLead(lead.id, patch), LEAD_VIEWS);
  const patch = (p: SalesLeadPatch) => save.mutate(p, { onError: (e) => toast.err(e, 'Couldn’t save') });
  const [note, setNote] = useState(lead.note ?? '');
  useEffect(() => setNote(lead.note ?? ''), [lead.note]);
  const field = { gap: 4, fontSize: 12 } as const;

  return (
    <section className="lead-section col">
      <h3 style={{ display: 'flex', alignItems: 'center' }}>
        <span style={{ flex: 1 }}>Details</span>
        <button type="button" className="btn btn-ghost btn-sm" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Done' : 'Edit'}</button>
      </h3>
      {!open && (lead.note ? <p style={{ whiteSpace: 'pre-wrap', fontSize: 13, margin: 0 }}>{lead.note}</p>
        : <p className="muted" style={{ fontSize: 12, margin: 0 }}>Temperature, owner, account type, value, city, email, WhatsApp on/off and a note.</p>)}
      {open && (
        <>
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
            <div className="col" style={field}>
              WhatsApp messages
              <button type="button" role="switch" aria-checked={lead.messageOptIn} className="btn btn-sm" onClick={() => patch({ messageOptIn: !lead.messageOptIn })}>
                {lead.messageOptIn ? 'On: automated messages allowed' : 'Off: they said STOP'}
              </button>
            </div>
          </div>
          <label className="col" style={field}>Note
            <textarea className="input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => { if (note !== (lead.note ?? '')) patch({ note: note || null }); }} />
          </label>
          <p className="muted" style={{ fontSize: 11, margin: 0 }}>Added {fmtDateTime(lead.createdAt)}</p>
        </>
      )}
    </section>
  );
}

function StartFlow({ lead }: { lead: SalesLead }) {
  const flows = useFlows();
  const toast = useToasts();
  const [flowId, setFlowId] = useState('');
  const start = useSalesMutation((id: string) => salesApi.startFlowForLead(lead.id, id), LEAD_VIEWS);
  const active = (flows.data ?? []).filter((f) => f.active);
  return (
    <section className="lead-section col">
      <h3>Start a WhatsApp flow</h3>
      {active.length === 0 ? <p className="muted body-sm" style={{ margin: 0 }}>No flow is switched on. <Link to="/admin/sales/wireflow">See the flows</Link></p> : (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <select className="input" aria-label="Flow" value={flowId} onChange={(e) => setFlowId(e.target.value)} style={{ flex: '1 1 200px' }}>
            <option value="">Choose a flow</option>
            {active.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
          <button type="button" className="btn btn-sm" disabled={!flowId || start.isPending}
            onClick={() => start.mutate(flowId, {
              onSuccess: (r) => (r.started ? toast.ok('Flow started') : toast.warn('Not started: already in this flow, opted out, or at a stage where it stops')),
              onError: (e) => toast.err(e, 'Couldn’t start the flow'),
            })}>Start</button>
        </div>
      )}
    </section>
  );
}

export function Runs({ runs, showLead = false }: { runs: FlowRunSummary[]; showLead?: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const toast = useToasts();
  const stop = useSalesMutation((id: string) => salesApi.stopRun(id), [...LEAD_VIEWS, salesKeys.flows]);
  if (runs.length === 0) return showLead ? <p className="muted body-sm">No runs yet.</p> : null;
  return (
    <section className={showLead ? undefined : 'lead-section'}>
      {!showLead && <h3>WhatsApp flows</h3>}
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }} className="col">
        {runs.map((r) => (
          <li key={r.id} style={{ fontSize: 13, borderBottom: '1px solid var(--border-subtle)', paddingBottom: 6 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <strong style={{ flex: 1 }}>{showLead ? r.leadName : r.flowName}</strong>
              <span className="badge">{RUN_STATUS_LABEL[r.status] ?? r.status}</span>
              <button type="button" className="btn btn-ghost btn-sm" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>Steps</button>
              {(r.status === 'ACTIVE' || r.status === 'WAITING_REPLY') && (
                <button type="button" className="btn btn-sm" disabled={stop.isPending}
                  onClick={() => stop.mutate(r.id, { onError: (e) => toast.err(e, 'Couldn’t stop') })}>Stop</button>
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
    </section>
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
