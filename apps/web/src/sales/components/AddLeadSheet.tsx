import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { SalesMe, SalesNewLeadInput } from '@lexdraft/types';
import { Modal } from '@/components/Modal';
import { useUIStore } from '@/store/ui';
import { errorText, salesTeamApi } from '../api';
import { isManager } from '../format';
import { refreshLead } from '../queries';
import { LanguageOptions } from '../calendar/LanguageSelect';

type Origin = NonNullable<SalesNewLeadInput['origin']>;
const ORIGINS: Array<{ key: Origin; label: string }> = [
  { key: 'walk_in', label: 'Walk-in' }, { key: 'event', label: 'Event' }, { key: 'referral', label: 'Referral' }, { key: 'other', label: 'Other' },
];
const SOURCE: Record<Origin, SalesNewLeadInput['source']> = { walk_in: 'MANUAL', event: 'MANUAL', referral: 'REFERRAL', other: 'OTHER' };

/** Indian mobile (10 digits, optional +91 / 0) or a full international number. */
export function phoneProblem(p: string): string | null {
  const digits = p.replace(/[^\d]/g, '');
  if (!digits) return 'Add the phone number.';
  if (p.trim().startsWith('+')) return digits.length >= 8 && digits.length <= 15 ? null : 'Check the phone number.';
  const local = digits.replace(/^(91|0)(?=\d{10}$)/, '');
  return /^[6-9]\d{9}$/.test(local) ? null : 'Use a 10-digit mobile number.';
}

export function newLeadBody(f: { name: string; phone: string; email: string; city: string; origin: Origin; note: string; assignedToId: string; language?: string }, manager: boolean): SalesNewLeadInput {
  const digits = f.phone.replace(/[^\d]/g, '');
  const phone = f.phone.trim().startsWith('+') ? `+${digits}` : `+91${digits.replace(/^(91|0)(?=\d{10}$)/, '')}`;
  return {
    name: f.name.trim(),
    phone,
    email: f.email.trim() || null,
    city: f.city.trim() || null,
    source: SOURCE[f.origin],
    origin: f.origin,
    note: f.note.trim() || null,
    ...(manager && f.assignedToId ? { assignedToId: f.assignedToId } : {}),
    ...(f.language ? { language: f.language } : {}),
  };
}

/** A lead met in person: walk-in, event or referral. A rep's new lead is theirs. */
export function AddLeadSheet({ me, onClose }: { me: SalesMe | undefined; onClose: () => void }) {
  const [f, setF] = useState({ name: '', phone: '', email: '', city: '', origin: 'walk_in' as Origin, note: '', assignedToId: '', language: '' });
  const [tried, setTried] = useState(false);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const showToast = useUIStore((s) => s.showToast);
  const manager = isManager(me?.role);
  const create = useMutation({
    mutationFn: () => salesTeamApi.createLead(newLeadBody(f, manager)),
    onSuccess: (lead) => {
      refreshLead(qc, null);
      showToast({ type: 'sage', text: 'Lead added' });
      onClose();
      if (lead?.id) navigate(`/sales/leads/${lead.id}`);
    },
  });
  const nameMissing = !f.name.trim();
  const phoneErr = phoneProblem(f.phone);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!nameMissing && !phoneErr) create.mutate();
  };
  const up = (k: keyof typeof f, v: string) => setF({ ...f, [k]: v });
  return (
    <Modal open onClose={onClose} title="Add a lead" description="Someone you met: a walk-in, an event or a referral." width={520} onSubmit={submit}
      footer={
        <div className="sl-stack" style={{ marginTop: 16 }}>
          {create.isError && <div className="sl-error" data-tone="danger" role="alert">{errorText(create.error, 'Could not add the lead.')}</div>}
          <div className="sl-composer-row">
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={create.isPending}>{create.isPending ? 'Adding…' : 'Add lead'}</button>
          </div>
        </div>
      }
    >
      <div className="sl-stack">
        <div className="sl-field">
          <label htmlFor="nl-name">Name</label>
          <input id="nl-name" className="input" autoComplete="off" value={f.name} onChange={(e) => up('name', e.target.value)} aria-invalid={tried && nameMissing} />
          {tried && nameMissing && <div className="sl-field-error" role="alert">Add their name.</div>}
        </div>
        <div className="sl-field">
          <label htmlFor="nl-phone">WhatsApp number</label>
          <input id="nl-phone" className="input" type="tel" inputMode="tel" autoComplete="off" placeholder="98765 43210" value={f.phone} onChange={(e) => up('phone', e.target.value)} aria-invalid={tried && !!phoneErr} />
          {tried && phoneErr && <div className="sl-field-error" role="alert">{phoneErr}</div>}
        </div>
        <div className="sl-two">
          <div className="sl-field"><label htmlFor="nl-city">City</label><input id="nl-city" className="input" value={f.city} onChange={(e) => up('city', e.target.value)} /></div>
          <div className="sl-field">
            <label htmlFor="nl-origin">Met at</label>
            <select id="nl-origin" className="input" value={f.origin} onChange={(e) => up('origin', e.target.value)}>
              {ORIGINS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
            </select>
          </div>
        </div>
        <div className="sl-field">
          <label htmlFor="nl-language">Language <span className="hint">(optional)</span></label>
          <select id="nl-language" className="input" value={f.language} onChange={(e) => up('language', e.target.value)}><LanguageOptions /></select>
        </div>
        <div className="sl-field"><label htmlFor="nl-email">Email <span className="hint">(optional)</span></label><input id="nl-email" className="input" type="email" inputMode="email" value={f.email} onChange={(e) => up('email', e.target.value)} /></div>
        {manager && me && (
          <div className="sl-field">
            <label htmlFor="nl-who">Give to</label>
            <select id="nl-who" className="input" value={f.assignedToId} onChange={(e) => up('assignedToId', e.target.value)}>
              <option value="">Unassigned</option>
              {me.team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
        )}
        <div className="sl-field"><label htmlFor="nl-note">Note <span className="hint">(optional)</span></label><textarea id="nl-note" className="input" rows={2} value={f.note} onChange={(e) => up('note', e.target.value)} /></div>
      </div>
    </Modal>
  );
}
