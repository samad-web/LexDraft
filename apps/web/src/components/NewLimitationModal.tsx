import { useEffect, useState, type FormEvent } from 'react';
import { CasePicker, type CasePick, type PickedCase } from '@/components/CasePicker';
import { useCases } from '@/hooks/useCases';
import { applyCasePick, limitationBody, lockedCnr } from '@/lib/limitation-form';
import { DatePicker } from '@lexdraft/ui';
import { useCreateLimitation, useUpdateLimitation, type LimitationRow } from '@/hooks/useLimitations';
import { useUIStore } from '@/store/ui';
import { Modal, Field } from './Modal';
import { isIOSUI } from '@/lib/ios-ui';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Edit this deadline instead of adding a new one. */
  limitation?: LimitationRow | null;
  /** Adding from a case page: that case is picked already. */
  forCase?: PickedCase | null;
}

function inDays(d: number): string {
  const x = new Date();
  x.setDate(x.getDate() + d);
  return x.toISOString().slice(0, 10);
}

export function NewLimitationModal({ open, onClose, limitation = null, forCase = null }: Props) {
  const create = useCreateLimitation();
  const update = useUpdateLimitation();
  const editing = limitation !== null;
  const showToast = useUIStore((s) => s.showToast);

  // The case this deadline is for: picked from the advocate's cases (by id),
  // or a typed name for a case not in DifAi yet (saved as before).
  const [pick, setPick] = useState<CasePick>({ caseId: null, label: '' });
  const [cnr, setCnr] = useState('');
  const [filingType, setFilingType] = useState('');
  const [forum, setForum] = useState('');
  const [deadline, setDeadline] = useState<string>(inDays(30));
  const [filedBy, setFiledBy] = useState('');
  // The case picked last: its CNR / court are replaced when another is picked.
  const [lastPicked, setLastPicked] = useState<PickedCase | null>(null);
  const cases = useCases();
  // A picked case's own CNR is the one saved: show it, not editable here.
  const caseCnr = lockedCnr(pick, limitation, cases.data ?? []);

  const reset = () => {
    setPick({ caseId: null, label: '' });
    setLastPicked(null);
    setCnr('');
    setFilingType('');
    setForum('');
    setDeadline(inDays(30));
    setFiledBy('');
  };

  // Load the deadline being edited each time the form opens for it.
  useEffect(() => {
    if (!open || !limitation) return;
    setPick({ caseId: limitation.caseId ?? null, label: limitation.caseLabel });
    setLastPicked(null);
    setCnr(limitation.cnr);
    setFilingType(limitation.filingType);
    setForum(limitation.forum);
    setDeadline(limitation.deadline);
    setFiledBy(limitation.filedBy);
  }, [open, limitation]);

  // Opened from a case page: start with that case and its CNR / court.
  useEffect(() => {
    if (!open || limitation || !forCase) return;
    setPick({ caseId: forCase.id, label: forCase.title });
    setLastPicked(forCase);
    setCnr((forCase.cnr ?? '').trim());
    setForum((forCase.court ?? '').trim());
    // Only when it opens (or the case changes), not on every parent render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, limitation, forCase?.id]);

  const onPickCase = (next: CasePick, picked: PickedCase | null) => {
    // Editing: until another case is picked, the "last" case is the row's own.
    const rowCase = limitation?.caseId ? (cases.data ?? []).find((c) => c.id === limitation.caseId) ?? null : null;
    const out = applyCasePick({ pick, cnr, forum, lastPicked: lastPicked ?? rowCase }, next, picked);
    setPick(out.pick);
    setCnr(out.cnr);
    setForum(out.forum);
    setLastPicked(out.lastPicked);
  };

  const pending = create.isPending || update.isPending;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const body = limitationBody({ pick, cnr, filingType, forum, deadline, filedBy }, limitation);
      if (limitation) {
        const saved = await update.mutateAsync({ id: limitation.id, patch: body });
        showToast({ type: 'sage', text: `Deadline saved for ${saved.caseLabel}` });
      } else {
        const created = await create.mutateAsync(body);
        showToast({ type: 'sage', text: `Deadline added for ${created.caseLabel}` });
      }
      reset();
      onClose();
    } catch (err) {
      const msg =
        (err as { response?: { data?: { error?: string } }; message?: string })?.response?.data?.error
        ?? (err as Error).message
        ?? (editing ? 'Could not save the deadline' : 'Failed to add deadline');
      showToast({ type: 'vermillion', text: msg });
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      eyebrow={editing ? 'Edit deadline' : 'Add deadline'}
      title={editing ? 'Edit limitation' : 'Track a limitation'}
      description="Required fields marked with *."
      onSubmit={handleSubmit}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={pending}>
            {pending ? 'Saving…' : editing ? 'Save changes' : 'Add deadline'}
          </button>
        </>
      }
    >
      <Field label="CASE" required wide>
        <CasePicker value={pick} onChange={onPickCase} required allowFreeText autoFocus={!editing && !forCase && !isIOSUI()} />
      </Field>
      <div className="form-row">
        <Field label="CNR" hint={caseCnr ? 'From the case' : 'Optional'}>
          <input
            className="input mono"
            value={caseCnr || cnr}
            onChange={(e) => setCnr(e.target.value)}
            readOnly={!!caseCnr}
            placeholder="e.g. KAHC0100012345/2024"
          />
        </Field>
        <Field label="DEADLINE" required>
          <DatePicker value={deadline} onChange={setDeadline} />
        </Field>
        <Field label="FILING TYPE" required>
          <input
            className="input"
            value={filingType}
            onChange={(e) => setFilingType(e.target.value)}
            placeholder="e.g. Reply to written statement"
            required
          />
        </Field>
        <Field label="FORUM">
          <input
            className="input"
            value={forum}
            onChange={(e) => setForum(e.target.value)}
            placeholder="e.g. High Court of Karnataka"
          />
        </Field>
        <Field label="FILED BY (INITIALS)" wide>
          <input
            className="input"
            value={filedBy}
            onChange={(e) => setFiledBy(e.target.value)}
            placeholder="e.g. RM"
          />
        </Field>
      </div>
    </Modal>
  );
}
