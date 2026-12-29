import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { SalesMe, SalesMeeting, SalesMeetingInput, SalesMeetingMode } from '@lexdraft/types';
import { Modal } from '@/components/Modal';
import { useUIStore } from '@/store/ui';
import { errorCode, errorText, salesTeamApi } from '../api';
import { fromLocalInput, isManager, modeLabel, toLocalInput } from '../format';
import { refreshMeetings } from '../queries';

const MODES: SalesMeetingMode[] = ['VISIT', 'VIDEO', 'PHONE', 'WHATSAPP', 'EVENT'];
const DURATIONS = [15, 30, 45, 60, 90, 120];

export interface MeetingDraft {
  mode: SalesMeetingMode;
  startsAt: string;
  durationMin: number;
  address: string;
  mapUrl: string;
  joinUrl: string;
  note: string;
  assignedToId: string;
}

export function meetingProblems(d: MeetingDraft, now = Date.now()): string[] {
  const out: string[] = [];
  const at = fromLocalInput(d.startsAt);
  if (!at) out.push('Pick the date and time.');
  else if (new Date(at).getTime() < now - 60_000) out.push('Pick a time in the future.');
  if (d.mode === 'VISIT' && !d.address.trim()) out.push('Add the office address for a visit.');
  if (d.mode === 'VIDEO' && d.joinUrl.trim() && !/^https:\/\//i.test(d.joinUrl.trim())) out.push('The join link must start with https://');
  if (d.mapUrl.trim() && !/^https:\/\//i.test(d.mapUrl.trim())) out.push('The map link must start with https://');
  return out;
}

/** The plain message for a refused booking. */
export const bookingError = (err: unknown) =>
  errorCode(err) === 'slot_taken' ? 'That time is already taken. Pick another time.' : errorText(err, 'Could not save the meeting.');

/** Phase 2: 409 rep_away ("Priya is off that day", "That is outside Priya's working hours (10:00–19:00)"). */
export const repAwayMessage = (err: unknown): string | null =>
  errorCode(err) === 'rep_away' ? errorText(err, 'That person is away at that time.') : null;

/** What goes to the API. allowAway = "Book anyway" after a rep_away answer. */
export function meetingBody(d: MeetingDraft, o: { manager: boolean; allowAway?: boolean }): Omit<SalesMeetingInput, 'leadId'> {
  return {
    mode: d.mode,
    startsAt: fromLocalInput(d.startsAt)!,
    durationMin: d.durationMin,
    address: d.mode === 'VISIT' ? d.address.trim() || null : null,
    mapUrl: d.mode === 'VISIT' ? d.mapUrl.trim() || null : null,
    joinUrl: d.mode === 'VIDEO' ? d.joinUrl.trim() || null : null,
    note: d.note.trim() || null,
    ...(o.manager && d.assignedToId ? { assignedToId: d.assignedToId } : {}),
    ...(o.allowAway ? { allowAway: true } : {}),
  };
}

/** Book a new meeting, or change one. */
export function saveMeeting(d: MeetingDraft, o: { leadId: string; meeting?: SalesMeeting; manager: boolean; allowAway?: boolean }): Promise<SalesMeeting> {
  const body = meetingBody(d, o);
  return o.meeting ? salesTeamApi.updateMeeting(o.meeting.id, body) : salesTeamApi.bookMeeting({ leadId: o.leadId, ...body });
}

/** The person is off or outside their hours then: say so, and offer to book anyway. */
export function AwayNotice({ message, pending, onBookAnyway }: { message: string; pending?: boolean; onBookAnyway: () => void }) {
  return (
    <div className="sl-banner sl-away" role="alert" style={{ margin: 0 }}>
      <span><strong>{message}.</strong> Pick another time or person, or book it anyway.</span>
      <button type="button" className="btn" disabled={pending} onClick={onBookAnyway}>{pending ? 'Booking…' : 'Book anyway'}</button>
    </div>
  );
}

/** Book a meeting for a lead, or change one (reschedule). */
export function MeetingSheet({ leadId, leadName, me, meeting, onClose }: {
  leadId: string; leadName: string; me: SalesMe | undefined; meeting?: SalesMeeting; onClose: () => void;
}) {
  const [d, setD] = useState<MeetingDraft>(() => ({
    mode: meeting?.mode ?? 'VIDEO',
    startsAt: toLocalInput(meeting?.startsAt),
    durationMin: meeting?.durationMin ?? 30,
    address: meeting?.address ?? '',
    mapUrl: meeting?.mapUrl ?? '',
    joinUrl: meeting?.joinUrl ?? '',
    note: meeting?.note ?? '',
    assignedToId: meeting?.assignedToId ?? '',
  }));
  const [tried, setTried] = useState(false);
  const [away, setAway] = useState<string | null>(null);
  const qc = useQueryClient();
  const showToast = useUIStore((s) => s.showToast);
  // A change to the form asks again (the new time or person may be fine).
  const up = <K extends keyof MeetingDraft>(k: K, v: MeetingDraft[K]) => { setD({ ...d, [k]: v }); setAway(null); };
  const manager = isManager(me?.role);

  const save = useMutation({
    mutationFn: (allowAway: boolean) => saveMeeting(d, { leadId, meeting, manager, allowAway }),
    onSuccess: () => {
      setAway(null);
      refreshMeetings(qc, leadId);
      showToast({ type: 'sage', text: meeting ? 'Meeting moved' : 'Meeting booked' });
      onClose();
    },
    onError: (err) => setAway(repAwayMessage(err)),
  });

  const problems = meetingProblems(d);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!problems.length) save.mutate(false);
  };

  return (
    <Modal open onClose={onClose} eyebrow={leadName} title={meeting ? 'Change the meeting' : 'Book a meeting'} width={520} onSubmit={submit}
      footer={
        <div className="sl-stack" style={{ marginTop: 16 }}>
          {tried && problems.length > 0 && <div className="sl-error" role="alert">{problems.join(' ')}</div>}
          {away ? <AwayNotice message={away} pending={save.isPending} onBookAnyway={() => save.mutate(true)} />
            : save.isError && <div className="sl-error" data-tone="danger" role="alert">{bookingError(save.error)}</div>}
          <div className="sl-composer-row">
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={save.isPending}>{save.isPending ? 'Saving…' : meeting ? 'Save' : 'Book'}</button>
          </div>
        </div>
      }
    >
      <div className="sl-stack">
        <div className="sl-field">
          <label htmlFor="mt-mode">How</label>
          <select id="mt-mode" className="input" value={d.mode} onChange={(e) => up('mode', e.target.value as SalesMeetingMode)}>
            {(me?.labels.meetingModes.map((m) => m.key) ?? MODES).map((m) => <option key={m} value={m}>{modeLabel(me, m)}</option>)}
          </select>
        </div>
        <div className="sl-two sl-when-row">
          <div className="sl-field">
            <label htmlFor="mt-at">Date and time</label>
            <input id="mt-at" className="input" type="datetime-local" required value={d.startsAt} onChange={(e) => up('startsAt', e.target.value)} />
          </div>
          <div className="sl-field">
            <label htmlFor="mt-dur">Length</label>
            <select id="mt-dur" className="input" value={d.durationMin} onChange={(e) => up('durationMin', Number(e.target.value))}>
              {DURATIONS.map((m) => <option key={m} value={m}>{m < 60 ? `${m} min` : `${m / 60} h`}</option>)}
            </select>
          </div>
        </div>
        {d.mode === 'VISIT' && (
          <>
            <div className="sl-field">
              <label htmlFor="mt-addr">Office address</label>
              <textarea id="mt-addr" className="input" rows={2} value={d.address} onChange={(e) => up('address', e.target.value)} />
            </div>
            <div className="sl-field">
              <label htmlFor="mt-map">Map link <span className="hint">(optional)</span></label>
              <input id="mt-map" className="input" type="url" inputMode="url" placeholder="https://maps.google.com/…" value={d.mapUrl} onChange={(e) => up('mapUrl', e.target.value)} />
            </div>
          </>
        )}
        {d.mode === 'VIDEO' && (
          <div className="sl-field">
            <label htmlFor="mt-join">Join link <span className="hint">(optional)</span></label>
            <input id="mt-join" className="input" type="url" inputMode="url" placeholder="https://meet.google.com/…" value={d.joinUrl} onChange={(e) => up('joinUrl', e.target.value)} />
          </div>
        )}
        {manager && me && (
          <div className="sl-field">
            <label htmlFor="mt-who">Who goes</label>
            <select id="mt-who" className="input" value={d.assignedToId} onChange={(e) => up('assignedToId', e.target.value)}>
              <option value="">The deal's owner</option>
              {me.team.map((t) => <option key={t.id} value={t.id}>{t.name}{t.available ? '' : ' (away)'}</option>)}
            </select>
          </div>
        )}
        <div className="sl-field">
          <label htmlFor="mt-note">Note <span className="hint">(optional)</span></label>
          <input id="mt-note" className="input" value={d.note} onChange={(e) => up('note', e.target.value)} />
        </div>
      </div>
    </Modal>
  );
}
