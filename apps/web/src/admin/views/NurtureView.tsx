import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Skeleton } from '@lexdraft/ui';
import type {
  NurtureLead, NurtureManualReason, NurtureMessage, NurtureQueueItem, NurtureSegment, NurtureStatus, NurtureTrack,
} from '@lexdraft/types';
import {
  useCreateMessage, useDeleteMessage, useEnroll, useLeadAction, useLeadNote, useNurtureCandidates, useNurtureLead,
  useNurtureLeads, useNurtureMessages, useNurtureOverview, useSendStep, useSkipStep, useUpdateMessage,
  useUpdateNurtureSettings, useSendTest, useApprovedForClients, type LeadAction, type LeadFilter,
} from '../nurture-queries';
import { useUIStore } from '@/store/ui';
import { useConfirm } from '@/components/ConfirmDialog';
import { Modal } from '@/components/Modal';

// =============================================================================
// WhatsApp nurture (build-docs/features/whatsapp-nurture.md): a 7-day message
// flow for every new sign-up. A step goes out on its own through Wasi when it
// has an approved template (and the lead opted in); otherwise it waits in
// "Send today" for one tap that opens WhatsApp with the text filled in.
// =============================================================================

const dateFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
const dateTimeFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const fmtDate = (iso: string) => dateFmt.format(new Date(iso));
const fmtDateTime = (iso: string) => dateTimeFmt.format(new Date(iso));

export const PROFILE_LABEL: Record<NurtureLead['profile'], string> = {
  solo: 'Solo advocate', chambers: 'Chambers', firm: 'Law firm', student: 'Student', unknown: 'Not set up yet',
};
export const TRACK_LABEL: Record<NurtureTrack, string> = { unpaid: 'Not paid yet', paid: 'Paid', student: 'Student' };
const SEGMENT_LABEL: Record<NurtureSegment, string> = { all: 'Everyone', solo: 'Solo advocates', chambers: 'Chambers', firm: 'Law firms' };
const STATUS_LABEL: Record<NurtureStatus, string> = {
  active: 'In flow', paused: 'Paused', stopped: 'Stopped', opted_out: 'Opted out', completed: 'Finished',
};
export const REASON_LABEL: Record<NurtureManualReason, string> = {
  auto_off: 'Auto-send is off',
  no_template: 'No approved template yet',
  no_opt_in: 'No WhatsApp opt-in',
  auto_pending: 'Goes out on its own (10:00–19:00)',
  auto_failed: 'Auto-send failed',
};
const TRACKS: NurtureTrack[] = ['unpaid', 'paid', 'student'];
const TABS = [
  { id: 'today', label: 'Send today' },
  { id: 'leads', label: 'Leads' },
  { id: 'messages', label: 'Messages' },
  { id: 'settings', label: 'Settings' },
] as const;
type TabId = (typeof TABS)[number]['id'];

const errText = (err: unknown, fallback: string) => (err as Error)?.message || fallback;

export function NurtureView() {
  const [params, setParams] = useSearchParams();
  const tab = (TABS.find((t) => t.id === params.get('tab'))?.id ?? 'today') as TabId;
  const [openLead, setOpenLead] = useState<string | null>(null);

  return (
    <div className="col stagger" style={{ gap: 24 }}>
      <header>
        <div className="eyebrow" style={{ marginBottom: 8 }}>Clients &amp; users · WhatsApp nurture</div>
        <h1 className="display-md">WhatsApp nurture</h1>
        <p className="muted" style={{ fontSize: 13, marginTop: 8, maxWidth: 680, lineHeight: 1.55 }}>
          Every new sign-up gets a 7-day flow of WhatsApp messages: “finish your plan” until they pay, first-draft tips once
          they have, and a separate set for students. A step goes out on its own when it has an approved Wasi template;
          anything else waits here for one tap that opens WhatsApp with the message filled in.
        </p>
      </header>

      <div role="tablist" aria-label="Nurture sections" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`btn btn-sm${tab === t.id ? ' btn-primary' : ''}`}
            onClick={() => setParams(t.id === 'today' ? {} : { tab: t.id }, { replace: true })}
          >
            {t.label}
          </button>
        ))}
      </div>

      <ApprovalBanner onGo={(t) => setParams({ tab: t }, { replace: true })} />

      {tab === 'today' && <TodayTab onOpenLead={setOpenLead} />}
      {tab === 'leads' && <LeadsTab onOpenLead={setOpenLead} />}
      {tab === 'messages' && <MessagesTab />}
      {tab === 'settings' && <SettingsTab />}

      <LeadModal id={openLead} onClose={() => setOpenLead(null)} />
    </div>
  );
}

/** Until the owner has tested and approved, nothing goes to clients (server enforces it too). */
function ApprovalBanner({ onGo }: { onGo: (tab: 'messages' | 'settings') => void }) {
  const { data } = useNurtureOverview();
  if (!data || data.settings.approvedForClients) return null;
  const tested = !!data.settings.lastTestAt;
  return (
    <section className="card" role="status" style={{ padding: 20, border: '1px solid var(--text-primary)' }}>
      <h2 className="heading-md" style={{ marginBottom: 6 }}>Not live for clients yet</h2>
      <p className="body-sm" style={{ lineHeight: 1.55 }}>
        Nothing is sent to clients and nobody joins the flow until you approve. {tested ? <>Step 1 done: test sent on {fmtDateTime(data.settings.lastTestAt!)}.</> : <>Step 1: send yourself a test from the Messages tab.</>} Step 2: approve in Settings.
      </p>
      <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
        <button type="button" className={`btn btn-sm${tested ? '' : ' btn-primary'}`} onClick={() => onGo('messages')}>1. Send a test</button>
        <button type="button" className={`btn btn-sm${tested ? ' btn-primary' : ''}`} onClick={() => onGo('settings')}>2. Approve for clients</button>
      </div>
    </section>
  );
}

// ---- send helpers -----------------------------------------------------------

/** Records the step, then opens the chat. The tab is opened first (inside the
 *  click) so the browser does not block it as a pop-up. */
function useOpenWhatsApp() {
  const send = useSendStep();
  const showToast = useUIStore((s) => s.showToast);
  return {
    pending: send.isPending,
    open: (lead: Pick<NurtureLead, 'enrollmentId' | 'name'>, day: number, resend = false) => {
      const tab = window.open('', '_blank');
      send.mutate({ id: lead.enrollmentId, day, channel: 'manual', resend }, {
        onSuccess: (r) => {
          if (r.waLink && tab) { tab.opener = null; tab.location.href = r.waLink; } else if (r.waLink) window.location.href = r.waLink;
          showToast({ type: 'cobalt', text: resend ? `Day ${day} opened again for ${lead.name}` : `Day ${day} marked sent to ${lead.name}` });
        },
        onError: (err) => { tab?.close(); showToast({ type: 'vermillion', text: errText(err, 'Couldn’t open WhatsApp') }); },
      });
    },
  };
}

function useAutoSend() {
  const send = useSendStep();
  const showToast = useUIStore((s) => s.showToast);
  return {
    pending: send.isPending,
    send: (lead: Pick<NurtureLead, 'enrollmentId' | 'name'>, day: number) => send.mutate({ id: lead.enrollmentId, day, channel: 'auto' }, {
      onSuccess: () => showToast({ type: 'cobalt', text: `Day ${day} sent to ${lead.name} through Wasi` }),
      onError: (err) => showToast({ type: 'vermillion', text: errText(err, 'Couldn’t send') }),
    }),
  };
}

// ---- Send today -------------------------------------------------------------

function TodayTab({ onOpenLead }: { onOpenLead: (id: string) => void }) {
  const { data, isLoading, isError, error, refetch } = useNurtureOverview();
  if (isLoading) return <Skeleton height={240} />;
  if (isError || !data) {
    return (
      <section className="card" role="alert" style={{ padding: 24 }}>
        <p style={{ marginBottom: 12 }}>Couldn’t load the nurture list. {errText(error, '')}</p>
        <button type="button" className="btn btn-sm" onClick={() => void refetch()}>Try again</button>
      </section>
    );
  }
  const needsYou = data.queue.filter((q) => q.reason !== 'auto_pending');
  const automatic = data.queue.filter((q) => q.reason === 'auto_pending');
  return (
    <>
      <div className="grid-auto-sm" style={{ gap: 20 }}>
        <Tile label="In the flow" value={data.stats.active} sub="Leads getting messages now" />
        <Tile label="Waiting for you" value={data.stats.dueManual} sub="Send these from WhatsApp" />
        <Tile label="Sent today" value={data.stats.sentToday} sub={`${data.stats.sentWeek} in the last 7 days`} />
        <Tile label="Paid while in flow" value={data.stats.convertedMonth} sub={`Last 30 days · ${data.stats.optedOut} opted out`} />
      </div>
      {!data.settings.autoEnroll && (
        <p className="body-sm" role="status"><strong>New sign-ups are not being added on their own.</strong> Turn it on in Settings, or add leads from the Leads tab.</p>
      )}
      <section className="card" style={{ padding: 0 }} aria-labelledby="needs-h">
        <div style={{ padding: '20px 24px 12px' }}>
          <h2 id="needs-h" className="heading-lg">Send today · {needsYou.length}</h2>
          <p className="body-sm muted" style={{ marginTop: 4 }}>
            “Open WhatsApp” marks the step sent and opens the chat with the message filled in. Press send in WhatsApp.
          </p>
        </div>
        {needsYou.length === 0
          ? <p className="muted" style={{ padding: '0 24px 24px' }}>Nothing to send by hand right now.</p>
          : needsYou.map((q) => <QueueRow key={`${q.lead.enrollmentId}-${q.day}`} item={q} onOpenLead={onOpenLead} />)}
      </section>
      {automatic.length > 0 && (
        <section className="card" style={{ padding: 0 }} aria-labelledby="auto-h">
          <div style={{ padding: '20px 24px 12px' }}>
            <h2 id="auto-h" className="heading-lg">Going out on their own · {automatic.length}</h2>
            <p className="body-sm muted" style={{ marginTop: 4 }}>Approved template and opt-in: sent within 15 minutes, between 10:00 and 19:00 IST.</p>
          </div>
          {automatic.map((q) => <QueueRow key={`${q.lead.enrollmentId}-${q.day}`} item={q} onOpenLead={onOpenLead} />)}
        </section>
      )}
    </>
  );
}

function Tile({ label, value, sub }: { label: string; value: number; sub: string }) {
  return (
    <div className="card" style={{ padding: 'var(--space-6)' }}>
      <div className="eyebrow" style={{ marginBottom: 10 }}>{label}</div>
      <div className="display-md tabular" style={{ marginBottom: 6 }}>{value}</div>
      <div className="body-sm muted">{sub}</div>
    </div>
  );
}

function QueueRow({ item, onOpenLead }: { item: NurtureQueueItem; onOpenLead: (id: string) => void }) {
  const wa = useOpenWhatsApp();
  const skip = useSkipStep();
  const showToast = useUIStore((s) => s.showToast);
  const { lead, day } = item;
  return (
    <div style={{ display: 'flex', gap: 16, padding: '14px 24px', borderTop: '1px solid var(--border-subtle)', flexWrap: 'wrap', alignItems: 'flex-start' }}>
      <div style={{ flex: '1 1 320px', minWidth: 0 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
          <button type="button" style={{ fontWeight: 600, padding: 0, background: 'none', border: 0, cursor: 'pointer', color: 'inherit', textDecoration: 'underline' }} onClick={() => onOpenLead(lead.enrollmentId)}>
            {lead.name}
          </button>
          <span className="body-sm muted">{PROFILE_LABEL[lead.profile]} · {TRACK_LABEL[lead.track]}</span>
          <span className="badge mono" style={{ fontSize: 9 }}>DAY {day}</span>
        </div>
        <p className="body-sm" style={{ whiteSpace: 'pre-wrap', marginTop: 6, lineHeight: 1.5 }}>{item.body}</p>
        <p className="body-xs muted" style={{ marginTop: 4 }}>
          {REASON_LABEL[item.reason]}{item.lastError ? `: ${item.lastError}` : ''}
        </p>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-primary btn-sm" disabled={wa.pending} onClick={() => wa.open(lead, day)}>Open WhatsApp</button>
        <button
          type="button"
          className="btn btn-sm"
          disabled={skip.isPending}
          onClick={() => skip.mutate({ id: lead.enrollmentId, day }, {
            onSuccess: () => showToast({ type: 'cobalt', text: `Day ${day} skipped for ${lead.name}` }),
            onError: (err) => showToast({ type: 'vermillion', text: errText(err, 'Couldn’t skip') }),
          })}
        >
          Skip
        </button>
      </div>
    </div>
  );
}

// ---- Leads ------------------------------------------------------------------

export function Progress({ lead }: { lead: Pick<NurtureLead, 'plannedDays' | 'doneDays' | 'dueDay'> }) {
  return (
    <span style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap' }} aria-label={`Sent days ${lead.doneDays.join(', ') || 'none'}`}>
      {lead.plannedDays.map((d) => {
        const done = lead.doneDays.includes(d);
        const due = lead.dueDay === d;
        return (
          <span
            key={d}
            className="mono"
            title={done ? `Day ${d}: sent or skipped` : due ? `Day ${d}: due now` : `Day ${d}: later`}
            style={{
              fontSize: 10, padding: '1px 5px', borderRadius: 4,
              border: `1px solid ${done || due ? 'var(--text-primary)' : 'var(--border-subtle)'}`,
              background: done ? 'var(--bg-inverse)' : 'transparent',
              color: done ? 'var(--text-inverse)' : due ? 'var(--text-primary)' : 'var(--text-tertiary)',
              fontWeight: due ? 700 : 400,
            }}
          >
            D{d}
          </span>
        );
      })}
    </span>
  );
}

function LeadsTab({ onOpenLead }: { onOpenLead: (id: string) => void }) {
  const [filter, setFilter] = useState<LeadFilter>('active');
  const { data: leads, isLoading } = useNurtureLeads(filter);
  return (
    <>
      <section className="card" style={{ padding: 0 }} aria-labelledby="leads-h">
        <div style={{ padding: '20px 24px 12px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <h2 id="leads-h" className="heading-lg" style={{ flex: 1 }}>Leads in the flow{leads ? ` · ${leads.length}` : ''}</h2>
          <label className="body-sm" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            Show
            <select className="input" style={{ width: 'auto' }} value={filter} onChange={(e) => setFilter(e.target.value as LeadFilter)}>
              <option value="active">In flow</option>
              <option value="paused">Paused</option>
              <option value="ended">Finished, stopped, opted out</option>
              <option value="all">All</option>
            </select>
          </label>
        </div>
        {isLoading ? <div style={{ padding: 24 }}><Skeleton height={120} /></div>
          : !leads?.length ? <p className="muted" style={{ padding: '0 24px 24px' }}>No leads here.</p>
          : (
            <div style={{ overflowX: 'auto' }}>
              <table className="tbl">
                <thead><tr><th>Name</th><th>Account</th><th>Stage</th><th>Started</th><th>Messages</th><th>Status</th><th>Opt-in</th></tr></thead>
                <tbody>
                  {leads.map((l) => (
                    <tr key={l.enrollmentId} style={{ cursor: 'pointer' }} onClick={() => onOpenLead(l.enrollmentId)}>
                      <td>
                        <button type="button" style={{ padding: 0, background: 'none', border: 0, font: 'inherit', fontWeight: 500, color: 'inherit', cursor: 'pointer', textAlign: 'left' }} onClick={(e) => { e.stopPropagation(); onOpenLead(l.enrollmentId); }}>
                          {l.name}
                        </button>
                        <div className="body-xs muted">{l.firm}</div>
                      </td>
                      <td>{PROFILE_LABEL[l.profile]}</td>
                      <td>{TRACK_LABEL[l.track]}{l.convertedAt ? ' · paid in flow' : ''}</td>
                      <td>{fmtDate(l.startedAt)}{l.round > 1 ? ` · round ${l.round}` : ''}</td>
                      <td><Progress lead={l} /></td>
                      <td>{STATUS_LABEL[l.status]}</td>
                      <td>{l.optedIn === true ? 'Yes' : l.optedIn === false ? <strong>No</strong> : 'Not asked'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </section>
      <CandidatesCard />
    </>
  );
}

function CandidatesCard() {
  const { data: rows, isLoading } = useNurtureCandidates();
  const approved = useApprovedForClients();
  const enroll = useEnroll();
  const showToast = useUIStore((s) => s.showToast);
  return (
    <section className="card" style={{ padding: 0 }} aria-labelledby="cand-h">
      <div style={{ padding: '20px 24px 12px' }}>
        <h2 id="cand-h" className="heading-lg">Sign-ups not in the flow{rows ? ` · ${rows.length}` : ''}</h2>
        <p className="body-sm muted" style={{ marginTop: 4 }}>
          Account owners from the last 60 days with a verified WhatsApp number. “Start” begins their 7 days from today.
        </p>
      </div>
      {isLoading ? <div style={{ padding: 24 }}><Skeleton height={80} /></div>
        : !rows?.length ? <p className="muted" style={{ padding: '0 24px 24px' }}>Everyone is already in the flow.</p>
        : (
          <div style={{ overflowX: 'auto' }}>
            <table className="tbl">
              <thead><tr><th>Name</th><th>Account</th><th>Paid</th><th>Signed up</th><th>Before</th><th /></tr></thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.userId}>
                    <td style={{ fontWeight: 500 }}>{c.name}<div className="body-xs muted">{c.email}</div></td>
                    <td>{PROFILE_LABEL[c.profile]}</td>
                    <td>{c.paid ? 'Yes' : 'No'}</td>
                    <td>{fmtDate(c.signedUpAt)}</td>
                    <td>{c.pastStatus ? STATUS_LABEL[c.pastStatus] : '—'}</td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={enroll.isPending || !approved}
                        title={approved ? undefined : 'Approve the messages in Settings first'}
                        onClick={() => enroll.mutate(c.userId, {
                          onSuccess: () => showToast({ type: 'cobalt', text: `${c.name} is in the nurture flow from day 0` }),
                          onError: (err) => showToast({ type: 'vermillion', text: errText(err, 'Couldn’t add') }),
                        })}
                      >
                        {c.pastStatus ? 'Start again' : 'Start'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </section>
  );
}

// ---- One lead ---------------------------------------------------------------

function LeadModal({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data, isLoading } = useNurtureLead(id);
  const act = useLeadAction();
  const saveNote = useLeadNote();
  const wa = useOpenWhatsApp();
  const auto = useAutoSend();
  const confirm = useConfirm();
  const showToast = useUIStore((s) => s.showToast);
  const [note, setNote] = useState<string | null>(null);
  const approved = useApprovedForClients();

  const lead = data?.lead;
  const run = async (action: LeadAction) => {
    if (!lead) return;
    const ask: Partial<Record<LeadAction, { title: string; message: string; confirmLabel: string }>> = {
      stop: { title: `Stop messages to ${lead.name}?`, message: 'No more steps go out. You can start them again later.', confirmLabel: 'Stop' },
      opt_out: { title: `Mark ${lead.name} as opted out?`, message: 'Use this when they reply STOP or ask not to be messaged. It is saved as their consent record and the flow stops.', confirmLabel: 'Mark opted out' },
      restart: { title: `Start ${lead.name}'s 7 days again?`, message: 'They begin again at day 0 today. Earlier sends stay in the history.', confirmLabel: 'Start again' },
      opt_in: { title: `Record that ${lead.name} agreed to WhatsApp messages?`, message: 'Only if they said yes, for example in a chat with you. Saved as their consent record, so steps with a template can go out on their own.', confirmLabel: 'Record yes' },
    };
    const q = ask[action];
    if (q && !(await confirm(q))) return;
    act.mutate({ id: lead.enrollmentId, action }, {
      onSuccess: () => showToast({ type: 'cobalt', text: 'Saved' }),
      onError: (err) => showToast({ type: 'vermillion', text: errText(err, 'Couldn’t save') }),
    });
  };
  const close = () => { setNote(null); onClose(); };

  return (
    <Modal open={!!id} onClose={close} eyebrow="WhatsApp nurture" title={lead?.name ?? 'Lead'} width={720}>
      {isLoading || !data || !lead ? <Skeleton height={200} /> : (
        <div className="col" style={{ gap: 20 }}>
          <dl style={{ display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '6px 16px', margin: 0 }} className="body-sm">
            <dt className="muted">Email</dt><dd style={{ margin: 0 }}>{lead.email}</dd>
            <dt className="muted">WhatsApp</dt><dd style={{ margin: 0 }} className="mono">{lead.phone ?? '—'}</dd>
            <dt className="muted">Practice</dt><dd style={{ margin: 0 }}>{lead.firm || '—'} · {PROFILE_LABEL[lead.profile]}</dd>
            <dt className="muted">Stage</dt><dd style={{ margin: 0 }}>{TRACK_LABEL[lead.track]}{lead.convertedAt ? ` · paid on ${fmtDate(lead.convertedAt)} while in the flow` : ''}</dd>
            <dt className="muted">Signed up</dt><dd style={{ margin: 0 }}>{fmtDateTime(lead.signedUpAt)}</dd>
            <dt className="muted">Flow</dt><dd style={{ margin: 0 }}>{STATUS_LABEL[lead.status]} · started {fmtDateTime(lead.startedAt)}{lead.round > 1 ? ` (round ${lead.round})` : ''}</dd>
            <dt className="muted">Opt-in</dt><dd style={{ margin: 0 }}>{lead.optedIn === true ? 'Agreed to WhatsApp messages' : lead.optedIn === false ? <strong>Opted out</strong> : 'Did not tick the box at sign-up'}</dd>
          </dl>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {lead.status === 'active' && <button type="button" className="btn btn-sm" disabled={act.isPending} onClick={() => void run('pause')}>Pause</button>}
            {lead.status === 'paused' && <button type="button" className="btn btn-sm" disabled={act.isPending} onClick={() => void run('resume')}>Resume</button>}
            {(lead.status === 'active' || lead.status === 'paused') && <button type="button" className="btn btn-sm" disabled={act.isPending} onClick={() => void run('stop')}>Stop</button>}
            <button type="button" className="btn btn-sm" disabled={act.isPending} onClick={() => void run('restart')}>Start again from day 0</button>
            {lead.optedIn !== true && <button type="button" className="btn btn-sm" disabled={act.isPending} onClick={() => void run('opt_in')}>They said yes</button>}
            {lead.status !== 'opted_out' && <button type="button" className="btn btn-sm" disabled={act.isPending} onClick={() => void run('opt_out')}>They said STOP</button>}
          </div>

          <section aria-labelledby="steps-h">
            <h3 id="steps-h" className="heading-md" style={{ marginBottom: 8 }}>Messages for this lead</h3>
            <p className="body-xs muted" style={{ marginBottom: 8 }}>Send any step at any time. A step already sent opens again without counting twice.</p>
            <div className="col" style={{ gap: 8 }}>
              {data.steps.map((s) => {
                const done = lead.doneDays.includes(s.day);
                return (
                  <div key={s.day} style={{ border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)', padding: '10px 12px' }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <span className="badge mono" style={{ fontSize: 9 }}>DAY {s.day}</span>
                      <span className="body-xs muted" style={{ flex: 1 }}>{done ? 'Sent or skipped' : lead.dueDay === s.day ? <strong>Due now</strong> : 'Not sent'}</span>
                      <button type="button" className="btn btn-sm" disabled={wa.pending || !approved} title={approved ? undefined : 'Approve the messages in Settings first'} onClick={() => wa.open(lead, s.day, done)}>{done ? 'Open again' : 'Open WhatsApp'}</button>
                      {s.hasTemplate && !done && <button type="button" className="btn btn-sm" disabled={auto.pending || !approved} onClick={() => auto.send(lead, s.day)}>Send via Wasi</button>}
                    </div>
                    <p className="body-sm" style={{ whiteSpace: 'pre-wrap', marginTop: 6, lineHeight: 1.5 }}>{s.body}</p>
                  </div>
                );
              })}
              {!data.steps.length && <p className="muted body-sm">No messages are set for this lead’s stage. Add them in Messages.</p>}
            </div>
          </section>

          <section aria-labelledby="note-h">
            <h3 id="note-h" className="heading-md" style={{ marginBottom: 8 }}>Note</h3>
            <textarea className="input" rows={2} value={note ?? lead.note ?? ''} onChange={(e) => setNote(e.target.value)} placeholder="What they said, when to call…" />
            <button
              type="button"
              className="btn btn-sm"
              style={{ marginTop: 8 }}
              disabled={note === null || saveNote.isPending}
              onClick={() => saveNote.mutate({ id: lead.enrollmentId, note: note ?? '' }, {
                onSuccess: () => { setNote(null); showToast({ type: 'cobalt', text: 'Note saved' }); },
                onError: (err) => showToast({ type: 'vermillion', text: errText(err, 'Couldn’t save the note') }),
              })}
            >
              Save note
            </button>
          </section>

          <section aria-labelledby="hist-h">
            <h3 id="hist-h" className="heading-md" style={{ marginBottom: 8 }}>History</h3>
            {!data.sends.length ? <p className="muted body-sm">Nothing sent yet.</p> : (
              <table className="tbl">
                <thead><tr><th>When</th><th>Step</th><th>How</th><th>Result</th></tr></thead>
                <tbody>
                  {data.sends.map((s) => (
                    <tr key={s.id}>
                      <td>{fmtDateTime(s.createdAt)}</td>
                      <td>Day {s.day}{s.round > 1 ? ` · round ${s.round}` : ''}</td>
                      <td>{s.channel === 'auto' ? 'Wasi' : 'Own WhatsApp'}{s.sentByEmail ? ` · ${s.sentByEmail}` : ''}</td>
                      <td>{s.status === 'failed' ? <strong>Failed: {s.error}</strong> : s.status === 'skipped' ? 'Skipped' : s.status === 'sending' ? 'Sending' : 'Sent'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
      )}
    </Modal>
  );
}

// ---- Messages ---------------------------------------------------------------

/** Meta template body: our {name} becomes {{name}}. */
export const metaTemplateText = (body: string) => body.replace(/\{(name|firm|link)\}/g, '{{$1}}');

function MessagesTab() {
  const { data: messages, isLoading } = useNurtureMessages();
  const { data: overview } = useNurtureOverview();
  const [adding, setAdding] = useState(false);
  const [testPhone, setTestPhone] = useState<string | null>(null);
  const phone = testPhone ?? overview?.settings.testPhone ?? '';
  if (isLoading) return <Skeleton height={240} />;
  return (
    <>
      <section className="card" style={{ padding: 24 }}>
        <h2 className="heading-lg" style={{ marginBottom: 8 }}>How messages work</h2>
        <ul className="body-sm" style={{ lineHeight: 1.6, paddingLeft: 18, margin: 0 }}>
          <li><strong>{'{name}'}</strong> = first name, <strong>{'{firm}'}</strong> = practice name, <strong>{'{link}'}</strong> = the page to finish payment (not paid yet) or the app (paid).</li>
          <li>An “Everyone” message goes to all accounts on that stage. Add a Solo, Chambers or Law firm version to replace it for that kind of account.</li>
          <li>To make a step go out on its own: create the template in Wasi with “Copy for Meta”, wait for Meta to approve it, then enter its name here. The template’s variables must be called name, firm and link.</li>
        </ul>
        <button type="button" className="btn btn-primary btn-sm" style={{ marginTop: 16 }} onClick={() => setAdding(true)}>Add a message</button>
      </section>
      <section className="card" style={{ padding: 24 }} aria-labelledby="test-h">
        <h2 id="test-h" className="heading-lg" style={{ marginBottom: 8 }}>Test on your own number</h2>
        <p className="body-sm muted" style={{ marginBottom: 12, maxWidth: 640, lineHeight: 1.55 }}>
          “Send test” on any message opens WhatsApp to this number with the message filled in (name shown as “Test”).
          “Test via Wasi” sends the approved template for real. Clients get nothing from a test.
        </p>
        <label className="body-sm" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          Your WhatsApp number
          <input className="input mono" style={{ width: 200 }} inputMode="tel" value={phone} onChange={(e) => setTestPhone(e.target.value)} placeholder="98765 43210" />
        </label>
      </section>
      {TRACKS.map((track) => {
        const rows = (messages ?? []).filter((m) => m.track === track);
        return (
          <section key={track} className="card" style={{ padding: 24 }} aria-labelledby={`track-${track}`}>
            <h2 id={`track-${track}`} className="heading-lg" style={{ marginBottom: 4 }}>{TRACK_LABEL[track]}</h2>
            <p className="body-sm muted" style={{ marginBottom: 16 }}>
              {track === 'unpaid' ? 'Signed up, has not paid. Moves to “Paid” the moment they pay.' : track === 'paid' ? 'Paid accounts: get them to their first draft.' : 'Students, paid or not.'}
            </p>
            <div className="col" style={{ gap: 12 }}>
              {rows.length ? rows.map((m) => <MessageEditor key={m.id} message={m} testPhone={phone} />) : <p className="muted body-sm">No messages on this stage.</p>}
            </div>
          </section>
        );
      })}
      <AddMessageModal open={adding} onClose={() => setAdding(false)} />
    </>
  );
}

function MessageEditor({ message, testPhone }: { message: NurtureMessage; testPhone: string }) {
  const update = useUpdateMessage();
  const test = useSendTest();
  const del = useDeleteMessage();
  const confirm = useConfirm();
  const showToast = useUIStore((s) => s.showToast);
  const [body, setBody] = useState(message.body);
  const [tpl, setTpl] = useState(message.wasiTemplate ?? '');
  const dirty = body !== message.body || tpl !== (message.wasiTemplate ?? '');

  const save = (patch: { body?: string; wasiTemplate?: string | null; active?: boolean }, done: string) =>
    update.mutate({ id: message.id, patch }, {
      onSuccess: () => showToast({ type: 'cobalt', text: done }),
      onError: (err) => showToast({ type: 'vermillion', text: errText(err, 'Couldn’t save') }),
    });

  return (
    <div style={{ border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)', padding: 14, opacity: message.active ? 1 : 0.6 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
        <span className="badge mono" style={{ fontSize: 9 }}>DAY {message.day}</span>
        <span className="body-sm" style={{ fontWeight: 600, flex: 1 }}>{SEGMENT_LABEL[message.segment]}</span>
        <span className="body-xs muted">{message.wasiTemplate ? 'Goes out on its own' : 'Sent by hand'}{message.active ? '' : ' · off'}</span>
      </div>
      <textarea
        className="input"
        rows={3}
        aria-label={`Day ${message.day} message for ${SEGMENT_LABEL[message.segment]}`}
        value={body}
        maxLength={1024}
        onChange={(e) => setBody(e.target.value)}
      />
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
        <label className="body-xs" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          Wasi template
          <input className="input mono" style={{ width: 220, fontSize: 12 }} value={tpl} onChange={(e) => setTpl(e.target.value)} placeholder="not approved yet" />
        </label>
        <span style={{ flex: 1 }} />
        <button
          type="button"
          className="btn btn-sm"
          disabled={test.isPending || dirty || testPhone.replace(/\D/g, '').length < 10}
          title={dirty ? 'Save the message first' : testPhone ? undefined : 'Enter your number above'}
          onClick={() => {
            const tab = window.open('', '_blank');
            test.mutate({ messageId: message.id, phone: testPhone, channel: 'manual' }, {
              onSuccess: (r) => { if (r.waLink && tab) { tab.opener = null; tab.location.href = r.waLink; } showToast({ type: 'cobalt', text: 'Test opened in WhatsApp. Press send there.' }); },
              onError: (err) => { tab?.close(); showToast({ type: 'vermillion', text: errText(err, 'Couldn’t open the test') }); },
            });
          }}
        >
          Send test
        </button>
        {message.wasiTemplate && (
          <button
            type="button"
            className="btn btn-sm"
            disabled={test.isPending || dirty || testPhone.replace(/\D/g, '').length < 10}
            onClick={() => test.mutate({ messageId: message.id, phone: testPhone, channel: 'auto' }, {
              onSuccess: () => showToast({ type: 'cobalt', text: 'Test sent through Wasi. Check your WhatsApp.' }),
              onError: (err) => showToast({ type: 'vermillion', text: errText(err, 'Wasi test failed') }),
            })}
          >
            Test via Wasi
          </button>
        )}
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            void navigator.clipboard?.writeText(metaTemplateText(body)).then(
              () => showToast({ type: 'cobalt', text: 'Copied. Paste it as the template body in Wasi.' }),
              () => showToast({ type: 'vermillion', text: 'Couldn’t copy' }),
            );
          }}
        >
          Copy for Meta
        </button>
        <button type="button" className="btn btn-sm" disabled={update.isPending} onClick={() => save({ active: !message.active }, message.active ? 'Step turned off' : 'Step turned on')}>
          {message.active ? 'Turn off' : 'Turn on'}
        </button>
        <button
          type="button"
          className="btn btn-sm"
          disabled={del.isPending}
          onClick={async () => {
            const ok = await confirm({ title: `Delete the day ${message.day} message for ${SEGMENT_LABEL[message.segment]}?`, message: 'Leads stop getting this step. Sent history is kept.', confirmLabel: 'Delete' });
            if (ok) del.mutate(message.id, { onError: (err) => showToast({ type: 'vermillion', text: errText(err, 'Couldn’t delete') }) });
          }}
        >
          Delete
        </button>
        <button type="button" className="btn btn-primary btn-sm" disabled={!dirty || update.isPending} onClick={() => save({ body, wasiTemplate: tpl.trim() || null }, 'Message saved')}>
          Save
        </button>
      </div>
    </div>
  );
}

function AddMessageModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const create = useCreateMessage();
  const showToast = useUIStore((s) => s.showToast);
  const [track, setTrack] = useState<NurtureTrack>('unpaid');
  const [segment, setSegment] = useState<NurtureSegment>('all');
  const [day, setDay] = useState(2);
  const [body, setBody] = useState('');
  const close = () => { setBody(''); create.reset(); onClose(); };
  return (
    <Modal
      open={open}
      onClose={close}
      eyebrow="WhatsApp nurture"
      title="Add a message"
      width={560}
      onSubmit={(e) => {
        e.preventDefault();
        create.mutate({ track, segment: track === 'student' ? 'all' : segment, day, body }, {
          onSuccess: () => { showToast({ type: 'cobalt', text: 'Message added' }); close(); },
        });
      }}
      footer={(
        <>
          <button type="button" className="btn" onClick={close}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={!body.trim() || create.isPending}>Add</button>
        </>
      )}
    >
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 12 }}>
        <label className="body-sm col" style={{ gap: 4 }}>Stage
          <select className="input" value={track} onChange={(e) => setTrack(e.target.value as NurtureTrack)}>
            {TRACKS.map((t) => <option key={t} value={t}>{TRACK_LABEL[t]}</option>)}
          </select>
        </label>
        <label className="body-sm col" style={{ gap: 4 }}>Who
          <select className="input" value={track === 'student' ? 'all' : segment} disabled={track === 'student'} onChange={(e) => setSegment(e.target.value as NurtureSegment)}>
            {(['all', 'solo', 'chambers', 'firm'] as const).map((s) => <option key={s} value={s}>{SEGMENT_LABEL[s]}</option>)}
          </select>
        </label>
        <label className="body-sm col" style={{ gap: 4 }}>Day
          <select className="input" value={day} onChange={(e) => setDay(Number(e.target.value))}>
            {[0, 1, 2, 3, 4, 5, 6, 7].map((d) => <option key={d} value={d}>Day {d}</option>)}
          </select>
        </label>
      </div>
      <label className="body-sm col" style={{ gap: 4 }}>Message
        <textarea className="input" rows={4} maxLength={1024} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Hi {name}, …" />
      </label>
      {create.isError && <p role="alert" className="body-sm" style={{ marginTop: 8 }}><strong>{errText(create.error, 'Couldn’t add the message')}</strong></p>}
    </Modal>
  );
}

// ---- Settings ---------------------------------------------------------------

type SwitchKey = 'autoEnroll' | 'autoSend' | 'autoSendNeedsOptIn';
const SETTING_ROWS: Array<{ key: SwitchKey; label: string; on: string; off: string }> = [
  { key: 'autoEnroll', label: 'Add new sign-ups on their own', on: 'Every new account owner with a verified WhatsApp number starts the 7 days when they sign up.', off: 'Nobody is added on their own. Add leads from the Leads tab.' },
  { key: 'autoSend', label: 'Send steps with a template on their own', on: 'Steps with an approved Wasi template go out between 10:00 and 19:00 IST. Others wait in “Send today”.', off: 'Every step waits in “Send today” for you to send from WhatsApp.' },
  { key: 'autoSendNeedsOptIn', label: 'Only send on their own to people who opted in', on: 'Automatic messages go only to people who ticked “Send me setup tips on WhatsApp” at sign-up, or told you yes. Everyone else is sent by hand.', off: 'Automatic messages go to every lead. Meta can limit or block the number if people report them, and sign-up codes go out from the same number.' },
];

function SettingsTab() {
  const { data } = useNurtureOverview();
  const update = useUpdateNurtureSettings();
  const confirm = useConfirm();
  const showToast = useUIStore((s) => s.showToast);
  if (!data) return <Skeleton height={200} />;
  const toggle = async (key: SwitchKey) => {
    const next = !data.settings[key];
    if (key === 'autoSendNeedsOptIn' && !next) {
      const ok = await confirm({
        title: 'Send automatic messages without opt-in?',
        message: 'Leads who never ticked the WhatsApp box will get template messages from the DifAi number. If people report them, Meta can limit or block the number, and sign-up codes go out from that same number.',
        confirmLabel: 'Send without opt-in',
      });
      if (!ok) return;
    }
    update.mutate({ [key]: next }, {
      onSuccess: () => showToast({ type: 'cobalt', text: 'Saved' }),
      onError: (err) => showToast({ type: 'vermillion', text: errText(err, 'Couldn’t save') }),
    });
  };
  const s0 = data.settings;
  const approve = async () => {
    if (!s0.approvedForClients) {
      const ok = await confirm({
        title: 'Approve the nurture messages for clients?',
        message: 'From now on new sign-ups join the 7-day flow and you can send to clients. Steps with an approved template go out on their own.',
        confirmLabel: 'Approve for clients',
      });
      if (!ok) return;
    } else {
      const ok = await confirm({ title: 'Stop sending to clients?', message: 'Nothing goes to clients and nobody joins until you approve again.', confirmLabel: 'Stop' });
      if (!ok) return;
    }
    update.mutate({ approvedForClients: !s0.approvedForClients }, {
      onSuccess: () => showToast({ type: 'cobalt', text: s0.approvedForClients ? 'Stopped for clients' : 'Approved: live for clients' }),
      onError: (err) => showToast({ type: 'vermillion', text: errText(err, 'Couldn’t save') }),
    });
  };
  return (
    <section className="card" style={{ padding: 24 }}>
      <h2 className="heading-lg" style={{ marginBottom: 16 }}>Settings</h2>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '12px 14px', border: '1px solid var(--text-primary)', borderRadius: 'var(--radius-sm)', marginBottom: 10 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600 }}>Approved for clients</div>
          <div className="muted" style={{ fontSize: 12 }}>
            {s0.approvedForClients
              ? `Live since ${s0.approvedAt ? fmtDateTime(s0.approvedAt) : '—'}${s0.approvedBy ? ` (${s0.approvedBy})` : ''}.`
              : s0.lastTestAt ? `Test sent ${fmtDateTime(s0.lastTestAt)}. Approve to start sending to clients.` : 'Send yourself a test from the Messages tab first.'}
          </div>
        </div>
        <span className="badge mono" style={{ fontSize: 9 }}>{s0.approvedForClients ? 'LIVE' : 'NOT LIVE'}</span>
        <button type="button" role="switch" aria-checked={s0.approvedForClients} aria-label="Approved for clients" className={`btn btn-sm${s0.approvedForClients ? '' : ' btn-primary'}`} style={{ minWidth: 92 }} disabled={update.isPending || (!s0.approvedForClients && !s0.lastTestAt)} onClick={() => void approve()}>
          {s0.approvedForClients ? 'Stop' : 'Approve'}
        </button>
      </div>
      <div className="col" style={{ gap: 10 }}>
        {SETTING_ROWS.map((s) => {
          const on = data.settings[s.key];
          return (
            <div key={s.key} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '12px 14px', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{s.label}</div>
                <div className="muted" style={{ fontSize: 12 }}>{on ? s.on : s.off}</div>
              </div>
              <span className="badge mono" style={{ fontSize: 9 }}>{on ? 'ON' : 'OFF'}</span>
              <button type="button" role="switch" aria-checked={on} aria-label={s.label} className="btn btn-sm" style={{ minWidth: 92 }} disabled={update.isPending} onClick={() => void toggle(s.key)}>
                {on ? 'Turn off' : 'Turn on'}
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
