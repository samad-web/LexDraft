import { useEffect, useState } from 'react';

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
}

export const CODE_DELAY_NOTE = 'WhatsApp codes can take 2–3 minutes to arrive.';

export function CodeWait({ expiresAt, resendAfterSeconds, sentAt, onResend, resending }: CodeWaitProps) {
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
      {expired ? (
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
