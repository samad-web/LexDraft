import { useState } from 'react';
import { Modal } from '@/components/Modal';

/** Lost needs a reason. */
export function LostReasonModal({ name, onCancel, onConfirm }: { name: string; onCancel: () => void; onConfirm: (reason: string) => void }) {
  const [reason, setReason] = useState('');
  const ok = reason.trim().length > 0;
  return (
    <Modal open onClose={onCancel} title={`Why was ${name} lost?`} width={460}
      onSubmit={(e) => { e.preventDefault(); if (ok) onConfirm(reason.trim()); }}
      footer={<>
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={!ok}>Mark as lost</button>
      </>}>
      <label className="col" style={{ gap: 6, fontSize: 13 }}>
        Reason (needed)
        <input className="input" name="reason" required maxLength={500} autoFocus value={reason} onChange={(e) => setReason(e.target.value)}
          placeholder="For example: chose another app, price, not an advocate" />
      </label>
    </Modal>
  );
}
