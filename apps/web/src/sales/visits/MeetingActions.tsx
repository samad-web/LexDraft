import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { SalesMe, SalesMeeting, SalesTeamLeadDetail, SalesVisitActionResult, SalesVisitMessages } from '@lexdraft/types';
import { Modal } from '@/components/Modal';
import { useUIStore } from '@/store/ui';
import { errorText } from '../api';
import { OutcomeSheet } from '../components/OutcomeSheet';
import { refreshLead, refreshMeetings } from '../queries';
import { useVisitMessages, visitsApi } from './api';
import {
  FAR_M, LOCATION_NOTE, WAITING_APPROVAL, fmtDistance, geoHelp, messageText, readLocation, runVisitAction, showIntroduce, templateReady, visitButtons,
  visitStateLines, type GeoProblem,
} from './logic';

// Buttons on a meeting (Phase 2): send the confirmation or reminder to the
// lead, "On my way", Check in / Check out for visits. Shown in the lead's
// Meetings tab and in the meeting list (the calendar uses it too).

/** Re-renders every minute, so buttons appear when their time comes. */
function useMinute(fixed?: Date): Date {
  const [now, setNow] = useState(() => fixed ?? new Date());
  useEffect(() => {
    if (fixed) return undefined;
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, [fixed]);
  return fixed ?? now;
}

/** How to allow location (shown when the phone refused or could not find it). */
export function GeoHelp({ problem, onClose }: { problem: GeoProblem; onClose?: () => void }) {
  const h = geoHelp(problem);
  return (
    <div className="sl-visit-help" role="alert">
      <strong>{h.title}</strong>
      <ul>{h.steps.map((s) => <li key={s}>{s}</li>)}</ul>
      {onClose && <button type="button" className="btn" onClick={onClose}>OK</button>}
    </div>
  );
}

/** A button that sends a WhatsApp template: disabled while Meta has not approved it (live mode). */
function MessageButton({ label, ready, busy, onClick }: { label: string; ready: boolean; busy: boolean; onClick: () => void }) {
  return (
    <button type="button" className="btn sl-visit-btn" disabled={!ready || busy} onClick={onClick}
      aria-label={ready ? label : `${label}: ${WAITING_APPROVAL}`}>
      <span>{busy ? 'Sending…' : label}</span>
      {!ready && <span className="sl-visit-wait">{WAITING_APPROVAL}</span>}
    </button>
  );
}

type Busy = 'confirm' | 'remind' | 'onMyWay' | 'checkIn' | 'checkOut' | null;

export function MeetingActions({ meeting, me, now: fixedNow, messages: fixedMessages }: {
  meeting: SalesMeeting; me: SalesMe | undefined;
  /** Tests only. */
  now?: Date; messages?: SalesVisitMessages;
}) {
  const now = useMinute(fixedNow);
  const q = useVisitMessages();
  const messages = fixedMessages ?? q.data;
  const qc = useQueryClient();
  const showToast = useUIStore((s) => s.showToast);
  const [asking, setAsking] = useState<'onMyWay' | 'checkIn' | null>(null);
  const [geo, setGeo] = useState<GeoProblem | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [formFor, setFormFor] = useState<SalesMeeting | null>(null);

  const b = visitButtons(meeting, me, now);
  const lines = visitStateLines(meeting);
  const any = b.confirm || b.remind || b.onMyWay || b.checkIn || b.checkOut;
  if (!any && !lines.length && !formFor && !geo) return null;

  const toast = (ok: boolean, text: string) => showToast({ type: ok ? 'sage' : 'vermillion', text, durationMs: ok ? 4000 : 7000 });
  const run = async (what: Busy, fn: () => Promise<SalesVisitActionResult>, fallback: string): Promise<SalesVisitActionResult | null> => {
    setBusy(what);
    try {
      return await runVisitAction(fn, {
        onError: (err) => toast(false, errorText(err, fallback)),
        refresh: () => refreshMeetings(qc, meeting.leadId),
      });
    } finally {
      setBusy(null);
    }
  };

  const send = async (template: 'visit_confirmed' | 'meeting_reminder') => {
    const what = template === 'visit_confirmed' ? 'Confirmation' : 'Reminder';
    const r = await run(template === 'visit_confirmed' ? 'confirm' : 'remind', () => visitsApi.send(meeting.id, template), `Could not send the ${what.toLowerCase()}.`);
    const t = messageText(r?.message, what);
    if (t) toast(t.ok, t.text);
  };

  const onMyWay = async (notifyLead: boolean) => {
    setAsking(null);
    const r = await run('onMyWay', () => visitsApi.onMyWay(meeting.id, notifyLead), 'Could not save that. Try again.');
    if (!r) return;
    const t = messageText(r.message, 'Message to the client');
    toast(t ? t.ok : true, t ? `On your way. ${t.text}` : 'On your way. Drive safely.');
  };

  const checkIn = async () => {
    setAsking(null);
    setGeo(null);
    setBusy('checkIn');
    let here: { lat: number; lng: number; accuracyM: number | null };
    try {
      here = await readLocation();
    } catch (err) {
      setBusy(null);
      setGeo((err as { problem?: GeoProblem }).problem ?? 'unavailable');
      return;
    }
    const r = await run('checkIn', () => visitsApi.checkIn(meeting.id, here), 'Could not check in. Try again.');
    if (!r) return;
    const d = r.meeting.checkIn?.distanceM;
    if (d != null && d > FAR_M) toast(false, `Checked in, but ${fmtDistance(d)} from the map pin. Your manager is told; check the map link on the meeting.`);
    else toast(true, d == null ? 'Checked in. This meeting has no map pin to compare.' : `Checked in · ${fmtDistance(d)} from the map pin.`);
  };

  const checkOut = async () => {
    const r = await run('checkOut', () => visitsApi.checkOut(meeting.id), 'Could not check out. Try again.');
    if (!r) return;
    toast(true, 'Checked out. Now fill the meeting form.');
    // Opens the after-meeting form, as "Fill the meeting form" does.
    if (r.meeting.status === 'SCHEDULED' && !r.meeting.outcome) setFormFor(r.meeting);
  };

  const lang = meeting.leadLanguage;
  const onWayReady = templateReady(messages, 'visit_on_my_way', lang);
  return (
    <div className="sl-visit">
      {lines.length > 0 && (
        <ul className="sl-visit-state" aria-label="Visit">
          {lines.map((l) => (
            <li key={l.text} data-far={l.far || undefined}>{l.far && <span aria-hidden="true">⚠ </span>}{l.text}</li>
          ))}
        </ul>
      )}
      {geo && <GeoHelp problem={geo} onClose={() => setGeo(null)} />}
      {any && (
        <div className="sl-visit-actions">
          {b.checkIn && (
            <button type="button" className="btn btn-primary sl-visit-btn" disabled={!!busy} onClick={() => setAsking('checkIn')}>
              {busy === 'checkIn' ? 'Finding you…' : 'Check in'}
            </button>
          )}
          {b.checkOut && (
            <button type="button" className="btn btn-primary sl-visit-btn" disabled={!!busy} onClick={() => void checkOut()}>
              {busy === 'checkOut' ? 'Saving…' : 'Check out'}
            </button>
          )}
          {b.onMyWay && (
            <button type="button" className="btn sl-visit-btn" disabled={!!busy} onClick={() => setAsking('onMyWay')}>
              {busy === 'onMyWay' ? 'Saving…' : 'On my way'}
            </button>
          )}
          {b.remind && <MessageButton label="Send reminder" ready={templateReady(messages, 'meeting_reminder', lang)} busy={busy === 'remind'} onClick={() => void send('meeting_reminder')} />}
          {b.confirm && <MessageButton label="Send confirmation" ready={templateReady(messages, 'visit_confirmed', lang)} busy={busy === 'confirm'} onClick={() => void send('visit_confirmed')} />}
        </div>
      )}

      {asking === 'onMyWay' && (
        <Modal open onClose={() => setAsking(null)} title="Tell the client on WhatsApp?" width={420}
          description={`${meeting.leadName} gets a WhatsApp message that you are on the way.`}
          footer={(
            <div className="sl-visit-dialog-actions">
              <button type="button" className="btn btn-primary" disabled={!onWayReady} onClick={() => void onMyWay(true)}>
                {onWayReady ? 'Yes' : WAITING_APPROVAL}
              </button>
              <button type="button" className="btn" onClick={() => void onMyWay(false)}>No</button>
            </div>
          )}>
          <p className="body-sm" style={{ margin: 0 }}>Either way, your manager can see that you are on the way.</p>
        </Modal>
      )}
      {asking === 'checkIn' && (
        <Modal open onClose={() => setAsking(null)} title="Check in for this visit" width={420}
          footer={(
            <div className="sl-visit-dialog-actions">
              <button type="button" className="btn btn-primary" onClick={() => void checkIn()}>Share my location and check in</button>
              <button type="button" className="btn" onClick={() => setAsking(null)}>Not now</button>
            </div>
          )}>
          <p className="sl-visit-note">{LOCATION_NOTE}</p>
          <p className="body-sm" style={{ margin: 0 }}>Your phone will ask to share your location. Choose Allow.</p>
        </Modal>
      )}
      {formFor && <OutcomeSheet meeting={formFor} me={me} onClose={() => setFormFor(null)} />}
    </div>
  );
}

/** Lead page: "Introduce yourself" (rep_changed) for a deal that just came to you from someone else. */
export function IntroduceButton({ lead, me, now, messages: fixedMessages }: {
  lead: SalesTeamLeadDetail; me: SalesMe | undefined;
  /** Tests only. */
  now?: Date; messages?: SalesVisitMessages;
}) {
  const q = useVisitMessages();
  const qc = useQueryClient();
  const showToast = useUIStore((s) => s.showToast);
  const [busy, setBusy] = useState(false);
  if (!showIntroduce(lead, me, now)) return null;
  const ready = templateReady(fixedMessages ?? q.data, 'rep_changed', lead.language);
  const go = async () => {
    setBusy(true);
    try {
      const r = await visitsApi.introduce(lead.id);
      const t = messageText(r.message, 'Your introduction');
      if (t) showToast({ type: t.ok ? 'sage' : 'vermillion', text: t.text });
      refreshLead(qc, lead.id);
    } catch (err) {
      showToast({ type: 'vermillion', text: errorText(err, 'Could not send it. Try again.') });
    } finally {
      setBusy(false);
    }
  };
  return <MessageButton label="Introduce yourself" ready={ready} busy={busy} onClick={() => void go()} />;
}
