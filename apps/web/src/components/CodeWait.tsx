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

export function CodeWait({ expiresAt, resendAfterSeconds, sentAt, onResend, resending, challengeId }: CodeWaitProps) {
  const delivery = useCodeDelivery(challengeId);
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
        <p role="alert" className="body-sm auth-field-error" style={{ margin: 0, fontWeight: 600, lineHeight: 1.5 }}>{NOT_DELIVERED_NOTE}</p>
      ) : expired ? (
        <p role="alert" className="body-sm" style={{ margin: 0, fontWeight: 600 }}>This code has expired. Send a new one.</p>
      ) : (
        <p className="body-sm" role="status" style={{ margin: 0, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          {CODE_DELAY_NOTE} Use it within the time given in the WhatsApp message.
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
