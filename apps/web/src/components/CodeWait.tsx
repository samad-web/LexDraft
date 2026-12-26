import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

// =============================================================================
// While a WhatsApp sign-up code is on its way (owner 2026-12-22): say it can
// take a few minutes, count down to the code's expiry, and offer "Resend
// code" once the server allows it (resendAfterSeconds). An expired code gets
// a Resend button, not only a message. Any unexpired code of the same sign-up
// still works after a resend (phone-otp.service), so a slow first code is fine.
// No countdown on the page (owner 2026-12-23: "whatsapp code count mismatching",
// "follow the original time which meta gives"): the WhatsApp message states
// the code's time; the page only says when this code no longer works.
// =============================================================================

export interface CodeWaitProps {
  /** From the API: when this code stops working. */
  expiresAt: string;
  /** From the API: seconds before another code may be asked for. */
  resendAfterSeconds: number;
  /** When this code was asked for (client clock), for the resend wait. */
  sentAt: number;
  onResend: () => void;
  resending: boolean;
  /** The code's challenge id: the screen asks the server whether WhatsApp
   *  delivered it, and says so when it could not (owner 2026-12-25). */
  challengeId?: string;
  /** Masked email a second code also went to (owner 2026-12-26), or null. */
  emailedTo?: string | null;
  /** False when WhatsApp refused the number; only the email code was sent. */
  whatsappSent?: boolean;
}

/** "Enter the code we sent on WhatsApp to X (and by email to Y)". */
export function CodeSentTo({ phone, emailedTo, whatsappSent = true, strongStyle }: {
  phone: string; emailedTo?: string | null; whatsappSent?: boolean; strongStyle?: React.CSSProperties;
}) {
  if (!whatsappSent && emailedTo) {
    return <>WhatsApp could not take this number, so we emailed a 6-digit code to <strong className="mono" style={strongStyle}>{emailedTo}</strong>.</>;
  }
  return (
    <>
      Enter the 6-digit code we sent on WhatsApp to <strong className="mono" style={strongStyle}>{phone}</strong>
      {emailedTo ? <> and by email to <strong className="mono" style={strongStyle}>{emailedTo}</strong>. Either code works.</> : '.'}
    </>
  );
}

export const NOT_DELIVERED_NOTE =
  'WhatsApp could not deliver the code to this number. Check that it is a WhatsApp number, then change it.';
const DELIVERY_POLL_MS = 6000;
const DELIVERY_POLL_FOR_MS = 4 * 60_000;

/** 'failed' once WhatsApp says the code could not be delivered. */
export function useCodeDelivery(challengeId: string | undefined): 'pending' | 'delivered' | 'failed' {
  const [state, setState] = useState<'pending' | 'delivered' | 'failed'>('pending');
  useEffect(() => {
    setState('pending');
    if (!challengeId) return;
    let stopped = false;
    const startedAt = Date.now();
    let timer: number | undefined;
    const ask = async () => {
      try {
        const r = await api.get<{ status: 'pending' | 'delivered' | 'failed' }>(`/auth/phone-code/${challengeId}/delivery`);
        if (stopped) return;
        if (r.status !== 'pending') { setState(r.status); return; }
      } catch { /* keep asking */ }
      if (!stopped && Date.now() - startedAt < DELIVERY_POLL_FOR_MS) timer = window.setTimeout(ask, DELIVERY_POLL_MS);
    };
    timer = window.setTimeout(ask, DELIVERY_POLL_MS);
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [challengeId]);
  return state;
}

export const CODE_DELAY_NOTE = 'WhatsApp codes can take 2–3 minutes to arrive.';

export function CodeWait({ expiresAt, resendAfterSeconds, sentAt, onResend, resending, challengeId, emailedTo = null, whatsappSent = true }: CodeWaitProps) {
  const delivery = useCodeDelivery(whatsappSent ? challengeId : undefined);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const expiresIn = Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now) / 1000));
  const resendIn = Math.max(0, Math.ceil((sentAt + resendAfterSeconds * 1000 - now) / 1000));
  const expired = expiresIn === 0;
  const canResend = (expired || resendIn === 0) && !resending;

  return (
    <div className="code-wait" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {delivery === 'failed' ? (
        <p role="alert" className="body-sm auth-field-error" style={{ margin: 0, fontWeight: 600, lineHeight: 1.5 }}>
          {emailedTo ? `WhatsApp could not deliver the code to this number. Use the code we emailed to ${emailedTo} (check Spam too).` : NOT_DELIVERED_NOTE}
        </p>
      ) : expired ? (
        <p role="alert" className="body-sm" style={{ margin: 0, fontWeight: 600 }}>This code has expired. Send a new one.</p>
      ) : !whatsappSent ? (
        <p className="body-sm" role="status" style={{ margin: 0, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          The email can take a minute to arrive. Check your Spam folder too.
        </p>
      ) : (
        <p className="body-sm" role="status" style={{ margin: 0, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          {CODE_DELAY_NOTE} Use it within the time given in the WhatsApp message.
          {emailedTo ? ' The email code usually arrives sooner (check Spam too).' : ''}
        </p>
      )}
      <div>
        <button type="button" className="btn btn-sm" disabled={!canResend} onClick={onResend}>
          {resending ? 'Sending…' : canResend ? 'Resend code' : `Resend code in ${resendIn}s`}
        </button>
      </div>
    </div>
  );
}
