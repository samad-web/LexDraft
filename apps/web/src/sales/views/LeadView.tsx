import { useEffect, useState, type FormEvent } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { SalesCallOutcome, SalesMe, SalesMeeting, SalesStage, SalesTeamLeadDetail, SalesTemperature } from '@lexdraft/types';
import { useUIStore } from '@/store/ui';
import { errorCode, errorMeetingId, errorText, salesTeamApi } from '../api';
import { AssignSelect, CallButton, Loading, LoadError, TempMark } from '../components/bits';
import { ChatPanel } from '../components/ChatPanel';
import { MeetingSheet } from '../components/MeetingSheet';
import { OutcomeSheet } from '../components/OutcomeSheet';
import { ReturnSheet } from '../components/AssignmentPopup';
import { fmtWhen, fromLocalInput, isManager, modeLabel, stageLabel, TEMP_LABEL, toLocalInput } from '../format';
import { refreshLead, refreshMeetings, useAccept, useLead, useSalesViewer } from '../queries';
import { IntroduceButton, MeetingActions } from '../visits/MeetingActions';
import { AskAboutDeal } from '../chat/AskAboutDeal';
import { LeadLanguageSelect } from '../calendar/LanguageSelect';

type Tab = 'chat' | 'work' | 'meetings' | 'history';
const TABS: Array<{ key: Tab; label: string }> = [
  { key: 'chat', label: 'Chat' }, { key: 'work', label: 'Work' }, { key: 'meetings', label: 'Meetings' }, { key: 'history', label: 'History' },
];

/** The rep this lead waits on to accept. */
export const waitingForMe = (lead: SalesTeamLeadDetail, meId: string | undefined) =>
  !!lead.acceptDueAt && !lead.acceptedAt && !!meId && lead.assignedToId === meId;

/** The meeting whose after-meeting form is missing (the oldest first). */
export const missingOutcome = (meetings: SalesMeeting[]) =>
  [...meetings].filter((m) => m.outcomeMissing).sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0] ?? null;

export function LeadHeader({ lead, me, onReturn }: { lead: SalesTeamLeadDetail; me: SalesMe | undefined; onReturn: () => void }) {
  const accept = useAccept();
  const showToast = useUIStore((s) => s.showToast);
  const pending = waitingForMe(lead, me?.id);
  return (
    <section className="sl-card sl-lead-head sl-stack" aria-label="Deal">
      <div>
        <h2>{lead.name}</h2>
        <div className="sl-meta" style={{ marginTop: 4 }}>
          {lead.city && <span>{lead.city}</span>}
          <span>{stageLabel(me, lead.stage)}</span>
          <TempMark t={lead.temperature} />
          <span className="mono">{lead.phoneMasked}</span>
          <span className="body-xs">{lead.code}</span>
        </div>
        {isManager(me?.role) && <div className="sl-row-sub" style={{ marginTop: 4 }}>With {lead.assignedToName ?? 'nobody (Unassigned)'}</div>}
      </div>
      {pending && (
        <div className="sl-banner" role="status" style={{ margin: 0 }}>
          <span><strong>New deal for you.</strong> Accept it{lead.acceptDueAt ? ` by ${fmtWhen(lead.acceptDueAt)}` : ''}, or give it back.</span>
          <button type="button" className="btn btn-primary" disabled={accept.isPending}
            onClick={() => accept.mutate(lead.id, { onError: (err) => showToast({ type: 'vermillion', text: errorText(err, 'Could not accept.') }) })}>
            {accept.isPending ? 'Accepting…' : 'Accept'}
          </button>
          <button type="button" className="btn" onClick={onReturn}>Return</button>
        </div>
      )}
      <div className="sl-row-actions">
        <CallButton leadId={lead.id} label="Reveal and call" />
        {!pending && lead.assignedToId === me?.id && <button type="button" className="btn" onClick={onReturn}>Give back</button>}
        {me && <AskAboutDeal lead={lead} me={me} />}
        {!pending && <IntroduceButton lead={lead} me={me} />}
      </div>
      {isManager(me?.role) && me && (
        <div className="sl-field"><label htmlFor="lead-assign">Deal owner</label><AssignSelect lead={lead} team={me.team} /></div>
      )}
      <LeadLanguageSelect lead={lead} />
      {lead.facts && (
        <div className="sl-meta">
          <span>{lead.facts.signedUp ? 'Has a DifAi account' : 'No account yet'}</span>
          {lead.facts.paid && <span className="sl-pill sl-pill-ink">Paid</span>}
          <span>{lead.facts.drafts} drafts</span><span>{lead.facts.cases} cases</span>
        </div>
      )}
    </section>
  );
}

function CallLog({ lead, me }: { lead: SalesTeamLeadDetail; me: SalesMe | undefined }) {
  const outcomes = me?.labels.callOutcomes ?? [];
  const [outcome, setOutcome] = useState<SalesCallOutcome>(outcomes[0]?.key ?? 'spoke');
  const [note, setNote] = useState('');
  const [callBack, setCallBack] = useState('');
  const qc = useQueryClient();
  const showToast = useUIStore((s) => s.showToast);
  const log = useMutation({
    mutationFn: () => salesTeamApi.logContact(lead.id, { outcome, note: note.trim() || null, callBackAt: fromLocalInput(callBack) }),
    onSuccess: () => { refreshLead(qc, lead.id); setNote(''); setCallBack(''); showToast({ type: 'sage', text: 'Call saved' }); },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); log.mutate(); };
  return (
    <form className="sl-card sl-stack" onSubmit={submit} aria-label="Log a call">
      <h3 className="sl-section-title" style={{ margin: 0 }}>Log a call</h3>
      <div className="sl-field">
        <label htmlFor="call-outcome">What happened</label>
        <select id="call-outcome" className="input" value={outcome} onChange={(e) => setOutcome(e.target.value as SalesCallOutcome)}>
          {outcomes.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
        </select>
      </div>
      <div className="sl-field"><label htmlFor="call-note">Note</label><textarea id="call-note" className="input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></div>
      {(outcome === 'call_back' || outcome === 'no_answer' || outcome === 'busy') && (
        <div className="sl-field"><label htmlFor="call-back">Call back at</label><input id="call-back" className="input" type="datetime-local" value={callBack} onChange={(e) => setCallBack(e.target.value)} /></div>
      )}
      {log.isError && <div className="sl-error" data-tone="danger" role="alert">{errorText(log.error, 'Could not save the call.')}</div>}
      <button type="submit" className="btn btn-primary" disabled={log.isPending}>{log.isPending ? 'Saving…' : 'Save call'}</button>
    </form>
  );
}

function NoteBox({ leadId }: { leadId: string }) {
  const [note, setNote] = useState('');
  const qc = useQueryClient();
  const add = useMutation({ mutationFn: () => salesTeamApi.addNote(leadId, note.trim()), onSuccess: () => { setNote(''); refreshLead(qc, leadId); } });
  return (
    <form className="sl-card sl-stack" onSubmit={(e) => { e.preventDefault(); if (note.trim()) add.mutate(); }} aria-label="Add a note">
      <h3 className="sl-section-title" style={{ margin: 0 }}>Note</h3>
      <textarea className="input" aria-label="Note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      {add.isError && <div className="sl-error" data-tone="danger" role="alert">{errorText(add.error, 'Could not save the note.')}</div>}
      <button type="submit" className="btn" disabled={!note.trim() || add.isPending}>Add note</button>
    </form>
  );
}

function FollowUp({ lead }: { lead: SalesTeamLeadDetail }) {
  const [at, setAt] = useState(toLocalInput(lead.nextFollowUpAt));
  const [temp, setTemp] = useState<SalesTemperature>(lead.temperature);
  useEffect(() => { setAt(toLocalInput(lead.nextFollowUpAt)); setTemp(lead.temperature); }, [lead.nextFollowUpAt, lead.temperature]);
  const qc = useQueryClient();
  const showToast = useUIStore((s) => s.showToast);
  const save = useMutation({
    mutationFn: () => salesTeamApi.updateLead(lead.id, { nextFollowUpAt: fromLocalInput(at), temperature: temp }),
    onSuccess: () => { refreshLead(qc, lead.id); showToast({ type: 'sage', text: 'Saved' }); },
  });
  const changed = at !== toLocalInput(lead.nextFollowUpAt) || temp !== lead.temperature;
  return (
    <form className="sl-card sl-stack" onSubmit={(e) => { e.preventDefault(); save.mutate(); }} aria-label="Follow-up">
      <h3 className="sl-section-title" style={{ margin: 0 }}>Next follow-up</h3>
      <div className="sl-two">
        <div className="sl-field"><label htmlFor="fu-at">When</label><input id="fu-at" className="input" type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} /></div>
        <div className="sl-field">
          <label htmlFor="fu-temp">Temperature</label>
          <select id="fu-temp" className="input" value={temp} onChange={(e) => setTemp(e.target.value as SalesTemperature)}>
            {(['HOT', 'WARM', 'COLD'] as const).map((t) => <option key={t} value={t}>{TEMP_LABEL[t]}</option>)}
          </select>
        </div>
      </div>
      {save.isError && <div className="sl-error" data-tone="danger" role="alert">{errorText(save.error, 'Could not save.')}</div>}
      <button type="submit" className="btn" disabled={!changed || save.isPending}>Save</button>
    </form>
  );
}

function StagePicker({ lead, me, onOutcomeNeeded }: { lead: SalesTeamLeadDetail; me: SalesMe | undefined; onOutcomeNeeded: (meetingId: string | null) => void }) {
  const [stage, setStage] = useState<SalesStage>(lead.stage);
  const [reason, setReason] = useState('');
  useEffect(() => setStage(lead.stage), [lead.stage]);
  const qc = useQueryClient();
  const showToast = useUIStore((s) => s.showToast);
  const move = useMutation({
    mutationFn: () => salesTeamApi.moveStage(lead.id, { stage, ...(stage === 'LOST' || stage === 'DISQUALIFIED' ? { lostReason: reason.trim() } : {}) }),
    onSuccess: () => { refreshLead(qc, lead.id); setReason(''); showToast({ type: 'sage', text: `Moved to ${stageLabel(me, stage)}` }); },
    onError: (err) => {
      if (errorCode(err) === 'outcome_required') onOutcomeNeeded(errorMeetingId(err));
    },
  });
  const needReason = (stage === 'LOST' || stage === 'DISQUALIFIED') && !reason.trim();
  return (
    <form className="sl-card sl-stack" onSubmit={(e) => { e.preventDefault(); if (stage !== lead.stage && !needReason) move.mutate(); }} aria-label="Stage">
      <h3 className="sl-section-title" style={{ margin: 0 }}>Stage</h3>
      <select className="input" aria-label="Stage" value={stage} onChange={(e) => setStage(e.target.value as SalesStage)}>
        {(me?.labels.stages ?? [{ key: lead.stage, label: lead.stage }]).map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
      </select>
      {(stage === 'LOST' || stage === 'DISQUALIFIED') && (
        <div className="sl-field"><label htmlFor="stage-reason">Why?</label><input id="stage-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></div>
      )}
      {move.isError && errorCode(move.error) !== 'outcome_required' && <div className="sl-error" data-tone="danger" role="alert">{errorText(move.error, 'Could not move the deal.')}</div>}
      {move.isError && errorCode(move.error) === 'outcome_required' && <div className="sl-error" role="alert">Fill the after-meeting form first.</div>}
      <button type="submit" className="btn" disabled={stage === lead.stage || needReason || move.isPending}>Move</button>
    </form>
  );
}

function Tasks({ lead }: { lead: SalesTeamLeadDetail }) {
  const qc = useQueryClient();
  const done = useMutation({ mutationFn: (id: string) => salesTeamApi.setTaskDone(id, true), onSuccess: () => refreshLead(qc, lead.id) });
  const open = lead.tasks.filter((t) => !t.done);
  return (
    <section className="sl-card" aria-label="Tasks">
      <h3 className="sl-section-title" style={{ marginTop: 0 }}>Tasks</h3>
      {open.length === 0 ? <div className="body-sm">No open tasks.</div> : (
        <ul className="sl-history">
          {open.map((t) => (
            <li key={t.id} style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <strong>{t.title}</strong>
                <span className="sl-row-sub" style={{ display: 'block' }}>Due {fmtWhen(t.dueAt)}{new Date(t.dueAt).getTime() < Date.now() ? ' · overdue' : ''}</span>
                {t.message && <span className="sl-row-sub" style={{ display: 'block', whiteSpace: 'pre-wrap' }}>{t.message}</span>}
              </span>
              <button type="button" className="btn btn-sm" disabled={done.isPending} onClick={() => done.mutate(t.id)}>Done</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Meetings({ lead, me, onBook, onChange, onOutcome }: {
  lead: SalesTeamLeadDetail; me: SalesMe | undefined; onBook: () => void; onChange: (m: SalesMeeting) => void; onOutcome: (m: SalesMeeting) => void;
}) {
  const qc = useQueryClient();
  const showToast = useUIStore((s) => s.showToast);
  const cancel = useMutation({
    mutationFn: (id: string) => salesTeamApi.updateMeeting(id, { status: 'CANCELLED' }),
    onSuccess: () => { refreshMeetings(qc, lead.id); showToast({ type: 'sage', text: 'Meeting cancelled' }); },
    onError: (err) => showToast({ type: 'vermillion', text: errorText(err, 'Could not cancel.') }),
  });
  const list = [...lead.meetings].sort((a, b) => b.startsAt.localeCompare(a.startsAt));
  return (
    <section className="sl-stack" aria-label="Meetings">
      <button type="button" className="btn btn-primary" onClick={onBook}>Book a meeting</button>
      {list.length === 0 ? <div className="sl-card sl-empty">No meetings yet.</div> : (
        <ul className="sl-list">
          {list.map((m) => (
            <li key={m.id} className="sl-card sl-row">
              <div>
                <div className="sl-row-title">{modeLabel(me, m.mode)} · {fmtWhen(m.startsAt)}</div>
                <div className="sl-meta">
                  <span>{m.durationMin} min</span>
                  <span className="sl-pill">{m.status === 'SCHEDULED' ? 'Booked' : m.status === 'HELD' ? 'Held' : m.status === 'NO_SHOW' ? 'No-show' : m.status === 'RESCHEDULED' ? 'Moved' : 'Cancelled'}</span>
                  {m.outcomeMissing && <span className="sl-pill sl-pill-ink">Form missing</span>}
                  {m.assignedToName && isManager(me?.role) && <span>{m.assignedToName}</span>}
                </div>
                {m.address && <div className="sl-row-sub">{m.address}</div>}
                {(m.mapUrl || (m.joinUrl)) && (
                  <div className="sl-row-links">
                    {m.mapUrl && <a className="btn" href={m.mapUrl} target="_blank" rel="noreferrer">Map</a>}
                    {m.joinUrl && <a className="btn" href={m.joinUrl} target="_blank" rel="noreferrer">Join the call</a>}
                  </div>
                )}
                {m.note && <div className="sl-row-sub">{m.note}</div>}
              </div>
              <div className="sl-row-actions">
                {m.outcomeMissing && <button type="button" className="btn btn-primary" onClick={() => onOutcome(m)}>Fill the meeting form</button>}
                {m.status === 'SCHEDULED' && !m.outcomeMissing && !m.checkIn && (
                  <>
                    <button type="button" className="btn" onClick={() => onChange(m)}>Change</button>
                    <button type="button" className="btn" disabled={cancel.isPending} onClick={() => cancel.mutate(m.id)}>Cancel meeting</button>
                  </>
                )}
                {m.outcome && <button type="button" className="btn" onClick={() => onOutcome(m)}>See the form</button>}
              </div>
              <MeetingActions meeting={m} me={me} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function History({ lead }: { lead: SalesTeamLeadDetail }) {
  return (
    <section className="sl-card" aria-label="History">
      {lead.note && <p className="body-sm" style={{ marginTop: 0, whiteSpace: 'pre-wrap' }}>{lead.note}</p>}
      <h3 className="sl-section-title" style={{ marginTop: 0 }}>Activity</h3>
      {lead.activities.length === 0 ? <div className="body-sm">Nothing yet.</div> : (
        <ul className="sl-history">
          {lead.activities.map((a) => (
            <li key={a.id}>
              <strong>{a.title}</strong>
              {a.body && <div style={{ whiteSpace: 'pre-wrap' }}>{a.body}</div>}
              <div className="body-xs">{fmtWhen(a.createdAt)}{a.userName ? ` · ${a.userName}` : ''}</div>
            </li>
          ))}
        </ul>
      )}
      {lead.assignments.length > 0 && (
        <>
          <h3 className="sl-section-title">Hand-overs</h3>
          <ul className="sl-history">
            {lead.assignments.map((a) => (
              <li key={a.id}>
                {a.toName ? `To ${a.toName}` : 'To Unassigned'}{a.fromName ? ` from ${a.fromName}` : ''}{a.byName ? ` by ${a.byName}` : ''}
                {a.note && <div>{a.note}</div>}
                <div className="body-xs">{fmtWhen(a.createdAt)}</div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** The lead page body, given the data (the tests render this). */
export function LeadPage({ lead, me, initialTab = 'work' }: { lead: SalesTeamLeadDetail; me: SalesMe | undefined; initialTab?: Tab }) {
  const [params] = useSearchParams();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [booking, setBooking] = useState<SalesMeeting | 'new' | null>(null);
  const [outcomeFor, setOutcomeFor] = useState<SalesMeeting | null>(null);
  const [shown, setShown] = useState<string[]>([]);
  const [returning, setReturning] = useState(false);

  // A meeting without its form opens the form once per visit (or ?outcome=<id>).
  useEffect(() => {
    if (outcomeFor) return;
    const wanted = params.get('outcome');
    const m = (wanted && lead.meetings.find((x) => x.id === wanted && x.outcomeMissing)) || missingOutcome(lead.meetings);
    if (m && !shown.includes(m.id) && lead.assignedToId === me?.id) {
      setShown((s) => [...s, m.id]);
      setOutcomeFor(m);
    }
  }, [lead.meetings, lead.assignedToId, me?.id, params, shown, outcomeFor]);

  const left: Exclude<Tab, 'chat'> = tab === 'chat' ? 'work' : tab;
  const openOutcome = (meetingId: string | null) => {
    const m = (meetingId && lead.meetings.find((x) => x.id === meetingId)) || missingOutcome(lead.meetings);
    if (m) setOutcomeFor(m);
  };

  return (
    <>
      <LeadHeader lead={lead} me={me} onReturn={() => setReturning(true)} />
      <div className="sl-seg sl-lead-tabs" role="group" aria-label="Lead sections" data-tab={tab} style={{ marginTop: 12 }}>
        {TABS.map((t) => (
          <button key={t.key} type="button" data-key={t.key} className={t.key === 'chat' ? 'sl-tab-chat' : undefined}
            aria-pressed={tab === t.key} onClick={() => setTab(t.key)}>{t.label}</button>
        ))}
      </div>
      <div className="sl-lead-grid">
        <div className={`sl-stack${tab === 'chat' ? ' sl-hide-phone' : ''}`}>
          {left === 'work' && (
            <>
              <CallLog lead={lead} me={me} />
              <FollowUp lead={lead} />
              <StagePicker lead={lead} me={me} onOutcomeNeeded={openOutcome} />
              <Tasks lead={lead} />
              <NoteBox leadId={lead.id} />
            </>
          )}
          {left === 'meetings' && (
            <Meetings lead={lead} me={me} onBook={() => setBooking('new')} onChange={(m) => setBooking(m)} onOutcome={setOutcomeFor} />
          )}
          {left === 'history' && <History lead={lead} />}
        </div>
        <div className={tab === 'chat' ? undefined : 'sl-hide-phone'}>
          <ChatPanel leadId={lead.id} />
        </div>
      </div>
      {booking && (
        <MeetingSheet leadId={lead.id} leadName={lead.name} me={me} {...(booking === 'new' ? {} : { meeting: booking })} onClose={() => setBooking(null)} />
      )}
      {outcomeFor && <OutcomeSheet meeting={outcomeFor} me={me} onClose={() => setOutcomeFor(null)} />}
      {returning && <ReturnSheet leadId={lead.id} leadName={lead.name} me={me} onClose={() => setReturning(false)} />}
    </>
  );
}

export function LeadView() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const me = useSalesViewer();
  const lead = useLead(id);
  if (lead.isPending) return <Loading />;
  if (lead.isError) {
    return lead.error && (lead.error as { response?: { status?: number } }).response?.status === 404
      ? <div className="sl-card sl-empty">This deal is not yours, or it no longer exists.</div>
      : <LoadError error={lead.error} retry={() => void lead.refetch()} />;
  }
  const t = params.get('tab');
  const initial: Tab = t === 'chat' || t === 'meetings' || t === 'history' ? t : 'work';
  return <LeadPage key={id} lead={lead.data} me={me} initialTab={initial} />;
}
