import { useEffect, useRef, useState } from 'react';
import { Icon } from '@lexdraft/ui';
import { useNet } from '@/lib/connectivity';

export const BACK_ONLINE_MS = 4_000;

/** Text for the thin bar at the top (court-mode-connectivity). */
export function bannerText(status: 'online' | 'offline', justBack: boolean): string | null {
  if (status === 'offline') return 'Offline. Saved cases still open. Turn on mobile data to use everything.';
  return justBack ? 'Back online' : null;
}

/** Thin bar while DifAi is offline (no signal or lagging); "Back online" for
 *  a few seconds when the connection is steady again. */
export function OfflineBanner() {
  const status = useNet((s) => s.status);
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

  const text = bannerText(status, justBack);
  if (!text) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 60,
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
      <span>{text}</span>
    </div>
  );
}
