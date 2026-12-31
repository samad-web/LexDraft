import { useEffect, useRef, useState } from 'react';
import { Icon } from '@lexdraft/ui';
import { useNet, usePhoneOnline } from '@/lib/connectivity';
import { useOutbox } from '@/lib/court/outbox';
import { useAuthStore } from '@/store/auth';

export const BACK_ONLINE_MS = 4_000;

/** Text for the thin bar at the top (court-mode-connectivity). */
export function bannerText(status: 'online' | 'offline', justBack: boolean, waiting = 0, sent = 0, phoneOnline = false): string | null {
  const w = waiting ? ` ${waiting} change${waiting === 1 ? '' : 's'} waiting to send.` : '';
  if (status === 'offline' && phoneOnline) return `Can't reach DifAi. Saved cases open in Court Mode.${w} Check your signal or wait a moment.`;
  if (status === 'offline') return `Offline. Saved cases open in Court Mode.${w} Turn on mobile data or Wi-Fi to use everything.`;
  if (justBack) return sent ? `Back online · ${sent} change${sent === 1 ? '' : 's'} sent ✓` : 'Back online';
  return null;
}

/** Thin bar while DifAi is offline (no signal or lagging); "Back online" for
 *  a few seconds when the connection is steady again. */
export function OfflineBanner() {
  const status = useNet((s) => s.status);
  const phoneOnline = usePhoneOnline();
  const waiting = useOutbox((s) => s.pending);
  const sent = useOutbox((s) => s.lastSent);
  const [justBack, setJustBack] = useState(false);
  const was = useRef(status);

  useEffect(() => {
    const cameBack = was.current === 'offline' && status === 'online';
    was.current = status;
    if (!cameBack) return undefined;
    setJustBack(true);
    const t = setTimeout(() => setJustBack(false), BACK_ONLINE_MS);
    return () => clearTimeout(t);
  }, [status]);

  const signInAgain = useAuthStore((s) => s.signInAgain);
  const base = bannerText(status, justBack, waiting, sent, phoneOnline);
  // A sign-in that ran out, offline: one bar says both (court-offline).
  const text = base && status === 'offline' && signInAgain ? `${base} Your sign-in ran out: sign in again when you have internet.` : base;
  if (!text) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="offline-banner"
      style={{
        background: 'var(--bg-inverse)',
        color: 'var(--bg-base)',
        padding: '6px 16px',
        fontSize: 13,
        fontWeight: 500,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
      }}
    >
      <Icon name={status === 'offline' ? 'globe' : 'check'} size={14} />
      <span style={{ textAlign: 'center' }}>{text}</span>
    </div>
  );
}
