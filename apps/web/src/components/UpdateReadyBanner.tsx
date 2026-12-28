import { useEffect, useState } from 'react';
import { Icon } from '@lexdraft/ui';
import { applyReadyUpdate, isUpdateReady, UPDATE_READY_EVENT } from '@/lib/app-update';

/**
 * quick-win: the phone app downloads new versions quietly and used them only
 * on the next start (or after 30+ minutes away), so an advocate who keeps
 * DifAi open never knew a fix was waiting. This bar says so and restarts on
 * request. Never shown on the website (it is always the latest there).
 */
export function UpdateReadyBanner() {
  const [ready, setReady] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    const check = () => { void isUpdateReady().then((r) => { if (alive) setReady(r); }).catch(() => undefined); };
    check();
    window.addEventListener(UPDATE_READY_EVENT, check);
    return () => { alive = false; window.removeEventListener(UPDATE_READY_EVENT, check); };
  }, []);

  if (!ready || dismissed) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: 'sticky', top: 0, zIndex: 59,
        background: 'var(--bg-inverse)', color: 'var(--bg-base)',
        padding: '6px 16px', fontSize: 13, fontWeight: 500,
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, flexWrap: 'wrap',
      }}
    >
      <Icon name="check" size={14} />
      <span>A new version of DifAi is ready.</span>
      <button
        type="button"
        className="btn btn-sm"
        disabled={busy}
        onClick={() => { setBusy(true); void applyReadyUpdate().finally(() => setBusy(false)); }}
      >
        {busy ? 'Restarting…' : 'Restart now'}
      </button>
      <button type="button" className="btn btn-ghost btn-sm" style={{ color: 'inherit' }} onClick={() => setDismissed(true)}>
        Later
      </button>
    </div>
  );
}
