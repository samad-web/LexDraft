import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { SalesAlert, SalesMe } from '@lexdraft/types';
import { Modal } from '@/components/Modal';
import { useUIStore } from '@/store/ui';
import { errorCode, errorStatus, errorText, salesTeamApi, salesTeamKeys } from '../api';
import { fmtWhen } from '../format';
import { refreshLead, useNotifications } from '../queries';
import { needsAck } from '../stream';

/** Accept a new deal: the lead is yours, and the alert is done. */
export async function acceptAssignment(alert: Pick<SalesAlert, 'id' | 'leadId'>): Promise<void> {
  if (!alert.leadId) return;
  await salesTeamApi.accept(alert.leadId);
  await salesTeamApi.markRead(alert.id).catch(() => undefined);
}

/** The deal is not this person's any more (moved to someone else, timed out): 404, or 403 not_assignee. */
export const dealGone = (err: unknown) =>
  errorStatus(err) === 404 || (errorStatus(err) === 403 && errorCode(err) === 'not_assignee');

/** Before Open / Return: is the deal still this person's? Other errors count as yes (the next screen says why). */
export async function stillMine(leadId: string, meId: string | undefined): Promise<boolean> {
  try {
    const lead = await salesTeamApi.lead(leadId);
    return !meId || !lead?.assignedToId || lead.assignedToId === meId;
  } catch (err) {
    return !dealGone(err);
  }
}

/** The pop-up itself (no data loading, so it can be shown anywhere). */
/** The lead's name from an alert title such as "New lead for you: Adv. X" (the API's wording). */
export function leadNameOf(title: string): string {
  return title.replace(/^(New deal|New lead for you|Meeting given to you):\s*/i, '');
}

export function AssignmentDialog({ alert, busy, error, onAccept, onOpen, onReturn, onLater }: {
  alert: SalesAlert; busy: boolean; error: string | null;
  onAccept: () => void; onOpen: () => void; onReturn: () => void; onLater: () => void;
}) {
  const name = leadNameOf(alert.title);
  return (
    <Modal open onClose={onLater} eyebrow="New deal for you" title={name} description={alert.body ?? undefined} width={460}>
      <div className="sl-stack">
        <p className="body-sm" style={{ margin: 0 }}>
          {alert.body ? '' : 'Accept soon, or it goes back to your manager. '}Sent {fmtWhen(alert.createdAt)}.
        </p>
        {error && <div className="sl-error" data-tone="danger" role="alert">{error}</div>}
        <button type="button" className="btn btn-primary btn-lg btn-block" onClick={onAccept} disabled={busy}>{busy ? 'Accepting…' : 'Accept'}</button>
        <div className="sl-composer-row">
          <button type="button" className="btn" onClick={onOpen}>Open</button>
          <button type="button" className="btn" onClick={onReturn}>Return</button>
        </div>
      </div>
    </Modal>
  );
}

/** Give a lead back to the manager, with a reason. */
export function ReturnSheet({ leadId, leadName, me, onClose, onDone }: {
  leadId: string; leadName: string; me: SalesMe | undefined; onClose: () => void; onDone?: () => void;
}) {
  const reasons = me?.labels.returnReasons ?? [];
  const [reason, setReason] = useState(reasons[0]?.key ?? 'other');
  const [note, setNote] = useState('');
  const qc = useQueryClient();
  const showToast = useUIStore((s) => s.showToast);
  const give = useMutation({
    mutationFn: () => salesTeamApi.giveBack(leadId, { reason, note: note.trim() || null }),
    onError: (err) => {
      // Not theirs any more (moved or timed out): nothing to give back, close quietly.
      if (!dealGone(err)) return;
      refreshLead(qc, leadId);
      void qc.invalidateQueries({ queryKey: salesTeamKeys.notifications });
      onDone?.();
      onClose();
    },
    onSuccess: () => {
      refreshLead(qc, leadId);
      void qc.invalidateQueries({ queryKey: salesTeamKeys.notifications });
      showToast({ type: 'sage', text: 'Given back to your manager' });
      onDone?.();
      onClose();
    },
  });
  const needNote = reason === 'other' && !note.trim();
  const submit = (e: FormEvent) => { e.preventDefault(); if (!needNote) give.mutate(); };
  return (
    <Modal open onClose={onClose} eyebrow={leadName} title="Give this deal back" width={460} onSubmit={submit}
      footer={
        <div className="sl-stack" style={{ marginTop: 16 }}>
          {give.isError && !dealGone(give.error) && <div className="sl-error" data-tone="danger" role="alert">{errorText(give.error, 'Could not give it back.')}</div>}
          <div className="sl-composer-row">
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={give.isPending || needNote}>{give.isPending ? 'Sending…' : 'Give back'}</button>
          </div>
        </div>
      }
    >
      <div className="sl-stack">
        <div className="sl-field">
          <label htmlFor="ret-reason">Why</label>
          <select id="ret-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)}>
            {reasons.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
            {!reasons.some((r) => r.key === 'other') && <option value="other">Other</option>}
          </select>
        </div>
        <div className="sl-field">
          <label htmlFor="ret-note">Note {reason !== 'other' && <span className="hint">(optional)</span>}</label>
          <textarea id="ret-note" className="input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      </div>
    </Modal>
  );
}

/** Mounted in the shell: every assignment waiting for Accept pops up, one at a time. */
export function AssignmentPopup({ me }: { me: SalesMe | undefined }) {
  const list = useNotifications();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const showToast = useUIStore((s) => s.showToast);
  const [later, setLater] = useState<string[]>([]);
  const [returning, setReturning] = useState<SalesAlert | null>(null);
  // A deal that moved away (to someone else, or back to the manager): close its pop-up quietly.
  const dismiss = (a: Pick<SalesAlert, 'id' | 'leadId'>) => {
    setLater((l) => [...l, a.id]);
    refreshLead(qc, a.leadId);
    void salesTeamApi.markRead(a.id).catch(() => undefined);
    void qc.invalidateQueries({ queryKey: salesTeamKeys.notifications });
  };
  const accept = useMutation({
    mutationFn: acceptAssignment,
    onError: (err, a) => { if (dealGone(err)) dismiss(a); },
    onSuccess: (_r, a) => {
      setLater((l) => [...l, a.id]);
      refreshLead(qc, a.leadId);
      void qc.invalidateQueries({ queryKey: salesTeamKeys.notifications });
      showToast({ type: 'sage', text: 'Accepted. The deal is yours.' });
    },
  });
  const pending = (list.data ?? []).filter((a) => needsAck(a) && !later.includes(a.id));
  const alert = pending[0];

  if (returning) {
    return (
      <ReturnSheet leadId={returning.leadId!} leadName={leadNameOf(returning.title)} me={me}
        onClose={() => setReturning(null)} onDone={() => setLater((l) => [...l, returning.id])} />
    );
  }
  if (!alert) return null;
  return (
    <AssignmentDialog
      alert={alert}
      busy={accept.isPending}
      error={accept.isError && !dealGone(accept.error) ? errorText(accept.error, 'Could not accept. Try again.') : null}
      onAccept={() => accept.mutate(alert)}
      onOpen={() => {
        setLater((l) => [...l, alert.id]);
        void stillMine(alert.leadId!, me?.id).then((mine) => (mine ? navigate(`/sales/leads/${alert.leadId}`) : dismiss(alert)));
      }}
      onReturn={() => { void stillMine(alert.leadId!, me?.id).then((mine) => (mine ? setReturning(alert) : dismiss(alert))); }}
      onLater={() => setLater((l) => [...l, alert.id])}
    />
  );
}
