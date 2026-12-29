import { useEffect, useState, type FormEvent } from 'react';
import { DatePicker } from '@lexdraft/ui';
import { useAdjournHearing } from '@/hooks/useCalendar';
import { useUIStore } from '@/store/ui';
import { Modal, Field } from './Modal';

// =============================================================================
// AdjournHearingModal - "Adjourned to <date>". Marks the hearing adjourned
// (with an optional reason); the server adds the hearing on the new date,
// moves the case's next date and logs it in the case's diary.
// =============================================================================

export interface AdjournTarget {
  id: string;
  /** YYYY-MM-DD, or empty when the hearing has no date. */
  date: string;
  caseLabel: string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function localIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function dayAfter(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + 1);
  return localIso(d);
}

export function niceDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

export function AdjournHearingModal({
  target,
  onClose,
}: {
  target: AdjournTarget | null;
  onClose: () => void;
}) {
  const adjourn = useAdjournHearing();
  const showToast = useUIStore((s) => s.showToast);
  const [to, setTo] = useState('');
  const [reason, setReason] = useState('');

  const today = localIso(new Date());
  // The new date is after the hearing's own date, and not in the past.
  const min = target?.date && dayAfter(target.date) > today ? dayAfter(target.date) : today;

  useEffect(() => {
    if (!target) return;
    setTo('');
    setReason('');
  }, [target]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!target) return;
    if (!to || to < min) {
      showToast({ type: 'vermillion', text: `Pick the new date (${niceDate(min)} or later).` });
      return;
    }
    try {
      await adjourn.mutateAsync({ id: target.id, to, ...(reason.trim() ? { reason: reason.trim() } : {}) });
      showToast({ type: 'sage', text: `Adjourned to ${niceDate(to)}. Next hearing added.` });
      onClose();
    } catch (err) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error
        ?? (err as Error).message
        ?? 'Could not record the adjournment';
      showToast({ type: 'vermillion', text: msg });
    }
  };

  return (
    <Modal
      open={!!target}
      onClose={onClose}
      eyebrow="Adjourned"
      title={target?.caseLabel || 'Adjourn hearing'}
      description={
        target?.date
          ? `The hearing on ${niceDate(target.date)} was adjourned. The next hearing is added and the case's next date moves to it.`
          : "The next hearing is added and the case's next date moves to it."
      }
      width={480}
      onSubmit={submit}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={adjourn.isPending}>
            {adjourn.isPending ? 'Saving…' : 'Save'}
          </button>
        </>
      }
    >
      <div className="col" style={{ gap: 12 }}>
        <Field label="ADJOURNED TO" required>
          <DatePicker value={to} onChange={setTo} min={min} placeholder="Pick the new date" />
        </Field>
        <Field label="REASON" hint="Optional">
          <textarea
            className="input"
            rows={3}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="At the request of the respondent…"
          />
        </Field>
      </div>
    </Modal>
  );
}
