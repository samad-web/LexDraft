/**
 * Hand-off-case modal - the cross-firm counterpart to CaseLeadHandover's
 * in-firm teammate dropdown. Opened from the case detail view when the
 * advocate can't attend and needs to pass the whole matter to someone
 * outside the firm, who may not have a DifAi account yet.
 *
 * Two target modes:
 *   - Teammate: same dropdown/flow as CaseLeadHandover (existingUserId).
 *   - Outside advocate: generates a shareable link + QR code (`open_link`
 *     target kind) bound to B's WhatsApp number. A shares it however they
 *     like; only someone who passes the OTP for that number can accept, so
 *     a forwarded link is useless to anyone else.
 */

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import QRCode from 'qrcode';
import { useTeammates } from '@/hooks/useAssignments';
import { useRequestHandover, type HandoverRequest } from '@/hooks/useCoCounsel';
import { useUIStore } from '@/store/ui';
import { Modal, Field } from './Modal';
import { publicOrigin } from '@/lib/origin';

type Mode = 'teammate' | 'external';

interface Props {
  open: boolean;
  onClose: () => void;
  caseId: string;
  caseTitle?: string;
}

/** wa.me link to the number the handover is bound to, with the message filled in. */
export function waLink(phone: string | null | undefined, caseTitle: string | undefined, url: string): string | null {
  const digits = (phone ?? '').replace(/\D/g, '');
  if (digits.length < 10) return null;
  const to = digits.length === 10 ? `91${digits}` : digits;
  const text = `${caseTitle ? `Please take over "${caseTitle}" for me on DifAi.` : 'Please take over a case for me on DifAi.'} Open this link and verify this WhatsApp number to see the case: ${url}`;
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}

function acceptUrl(token: string): string {
  return `${publicOrigin()}/co-counsel/accept/${token}`;
}

export function HandOffCaseModal({ open, onClose, caseId, caseTitle }: Props) {
  const teammates = useTeammates();
  const requestHandover = useRequestHandover(caseId);
  const showToast = useUIStore((s) => s.showToast);

  const [mode, setMode] = useState<Mode>('teammate');
  const [teammateId, setTeammateId] = useState('');
  const [phone, setPhone] = useState('');
  const [reason, setReason] = useState('');
  const [urgency, setUrgency] = useState<'normal' | 'urgent'>('urgent');
  const [link, setLink] = useState<HandoverRequest | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  const teammateOptions = useMemo(() => teammates.data ?? [], [teammates.data]);

  // Render the QR once a link exists - toDataURL is async (canvas encode).
  useEffect(() => {
    if (!link?.shareToken) {
      setQrDataUrl(null);
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(acceptUrl(link.shareToken), { margin: 1, width: 240 })
      .then((url) => { if (!cancelled) setQrDataUrl(url); })
      .catch(() => { if (!cancelled) setQrDataUrl(null); });
    return () => { cancelled = true; };
  }, [link?.shareToken]);

  const reset = () => {
    setMode('teammate');
    setTeammateId('');
    setPhone('');
    setReason('');
    setUrgency('urgent');
    setLink(null);
    setQrDataUrl(null);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      if (mode === 'teammate') {
        await requestHandover.mutateAsync({ target: { existingUserId: teammateId }, reason: reason.trim() || undefined, urgency });
        showToast({ type: 'sage', text: 'Matter handed off' });
        handleClose();
        return;
      }

      // External: generate the shareable link/QR. Stay in the modal so the
      // advocate can copy/scan it before closing - this isn't a terminal
      // action like the teammate path, so we don't auto-close.
      const created = await requestHandover.mutateAsync({ target: { open: true, phone: phone.trim() }, reason: reason.trim() || undefined, urgency });
      setLink(created);
    } catch (err) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error
        ?? 'Could not hand off this matter';
      showToast({ type: 'vermillion', text: msg });
    }
  };

  const handleCopyLink = async () => {
    if (!link?.shareToken) return;
    try {
      await navigator.clipboard.writeText(acceptUrl(link.shareToken));
      showToast({ type: 'sage', text: 'Link copied' });
    } catch {
      showToast({ type: 'vermillion', text: 'Could not copy the link - select and copy it manually' });
    }
  };

  // Web Share API - only present on mobile browsers / some desktop browsers
  // with OS share-sheet integration (Android Chrome, iOS Safari, recent
  // Windows/macOS Chrome+Edge). Feature-detected: `canShare` is undefined on
  // unsupported browsers, so the button simply doesn't render there and Copy
  // remains the only option - no broken click handler left dangling.
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleNativeShare = async () => {
    if (!link?.shareToken) return;
    try {
      await navigator.share({
        title: caseTitle ? `Take over "${caseTitle}" on DifAi` : 'Case handover on DifAi',
        text: reason.trim() || 'You’ve been asked to take over a matter on DifAi.',
        url: acceptUrl(link.shareToken),
      });
    } catch (err) {
      // AbortError fires when the user dismisses the share sheet - not an error.
      if ((err as Error)?.name !== 'AbortError') {
        showToast({ type: 'vermillion', text: 'Could not open the share sheet - try Copy instead' });
      }
    }
  };

  // Server normalises/validates; this only keeps the button off until 10 digits are in.
  const canSubmit = mode === 'teammate' ? !!teammateId : phone.replace(/\D/g, '').length >= 10;

  // Once a link has been generated, the modal shows the share step instead
  // of the form - there's nothing left to fill in.
  if (link?.shareToken) {
    return (
      <Modal
        open={open}
        onClose={handleClose}
        eyebrow="Handover"
        title="Share this link"
        description="Send it to the advocate however you like - WhatsApp, SMS, in person. They get read access to this case only, and nothing else in your firm."
        footer={<button type="button" className="btn btn-primary" onClick={handleClose}>Done</button>}
      >
        <div className="cs-share">
          {qrDataUrl && (
            <span className="cs-share-qr">
              <img
                src={qrDataUrl}
                alt="QR code to accept this case handover"
                width={200}
                height={200}
              />
            </span>
          )}
          {/* One tap: opens WhatsApp to the bound number with the link typed in (owner, 2026-11-18). */}
          {waLink(link.targetPhone, caseTitle, acceptUrl(link.shareToken)) && (
            <a
              className="btn btn-primary"
              style={{ width: '100%', justifyContent: 'center' }}
              href={waLink(link.targetPhone, caseTitle, acceptUrl(link.shareToken))!}
              target="_blank"
              rel="noopener noreferrer"
            >
              Send on WhatsApp
            </a>
          )}
          {canNativeShare && (
            <button
              type="button"
              className="btn"
              style={{ width: '100%' }}
              onClick={() => { void handleNativeShare(); }}
            >
              Other ways to share…
            </button>
          )}
          <div className="cs-share-link">
            <input className="input" readOnly value={acceptUrl(link.shareToken)} onFocus={(e) => e.currentTarget.select()} />
            <button type="button" className="btn" onClick={() => { void handleCopyLink(); }}>Copy</button>
          </div>
          <p className="cs-hint" style={{ margin: 0 }}>
            Only the WhatsApp number ending {link.targetPhone?.slice(-4) ?? '····'} can accept. The link works once and
            expires in 7 days. You can remove their access any time from the Co-counsel tab.
          </p>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      eyebrow="Handover"
      title={caseTitle ? `Hand off "${caseTitle}"` : 'Hand off this matter'}
      description="Can't attend? Pass the whole case - including hearings and notes an accepting advocate needs - to someone else."
      onSubmit={handleSubmit}
      footer={
        <>
          <button type="button" className="btn" onClick={handleClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={!canSubmit || requestHandover.isPending}>
            {requestHandover.isPending
              ? (mode === 'teammate' ? 'Sending…' : 'Generating…')
              : (mode === 'teammate' ? 'Hand off matter' : 'Generate link')}
          </button>
        </>
      }
    >
      <Field label="HAND OFF TO" required wide>
        <div className="cs-seg" role="group" aria-label="Hand off to">
          <button type="button" aria-pressed={mode === 'teammate'} onClick={() => setMode('teammate')}>
            A colleague in my firm
          </button>
          <button type="button" aria-pressed={mode === 'external'} onClick={() => setMode('external')}>
            An advocate outside my firm
          </button>
        </div>
      </Field>

      {mode === 'teammate' ? (
        <Field label="COLLEAGUE" required wide>
          <select
            className="input"
            value={teammateId}
            onChange={(e) => setTeammateId(e.target.value)}
            disabled={teammates.isLoading}
            required
          >
            <option value="">Select a colleague…</option>
            {teammateOptions.map((t) => (
              <option key={t.id} value={t.id}>{t.name} · {t.role}</option>
            ))}
          </select>
        </Field>
      ) : (
        <Field
          label="THEIR WHATSAPP NUMBER"
          required
          wide
          help="Only this number can accept the link. They get read access to this one case - no other cases, clients or documents of your firm."
        >
          <input
            id="handoff-phone"
            className="input"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="98765 43210"
            required
          />
        </Field>
      )}

      <Field label="REASON" wide help="Shown to the receiving advocate so they can step in without a call.">
        <textarea
          className="input"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={3}
          style={{ height: 'auto', resize: 'vertical' }}
          placeholder="e.g. Medical emergency, can't make today's hearing…"
        />
      </Field>

      <Field label="URGENCY" wide>
        <div className="cs-seg" role="group" aria-label="Urgency">
          <button type="button" aria-pressed={urgency === 'urgent'} onClick={() => setUrgency('urgent')}>
            Urgent - today
          </button>
          <button type="button" aria-pressed={urgency === 'normal'} onClick={() => setUrgency('normal')}>
            Normal
          </button>
        </div>
      </Field>
    </Modal>
  );
}
