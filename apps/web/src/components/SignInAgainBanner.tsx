import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Icon } from '@lexdraft/ui';
import { probe, useNet } from '@/lib/connectivity';
import { useOutbox } from '@/lib/court/outbox';
import { useAuthStore } from '@/store/auth';

/** Text for the bar (pure, tested). */
export function signInAgainText(offline: boolean, waiting: number): string {
  const w = waiting ? ` ${waiting} change${waiting === 1 ? '' : 's'} will send after you sign in.` : '';
  return offline
    ? `Your sign-in ran out. Court Mode and saved cases work offline.${w} Sign in again when you have internet.`
    : `Your sign-in ran out. Court Mode and saved cases still work.${w}`;
}

/** court-offline (owner 2026-12-29): the sign-in ran out but the advocate is
 *  not thrown out. This bar says so and offers to sign in again; offline the
 *  button waits for signal. */
export function SignInAgainBanner() {
  const signInAgain = useAuthStore((s) => s.signInAgain);
  const offline = useNet((s) => s.status === 'offline');
  const waiting = useOutbox((s) => s.pending + s.failed);
  const navigate = useNavigate();
  const location = useLocation();
  // Offline, the offline bar says it (one bar, one count).
  if (!signInAgain || offline) return null;
  return (
    <div role="status" aria-live="polite" style={{
      background: 'var(--bg-elevated, var(--bg-base))', borderBottom: '1px solid var(--border-subtle)',
      padding: '8px 16px', fontSize: 14, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 10,
    }}>
      <Icon name="key" size={14} />
      <span>{signInAgainText(offline, waiting)}</span>
      {!offline && (
        <button type="button" className="btn btn-sm btn-primary" onClick={() => navigate('/auth', { state: { from: location } })}>
          Sign in again
        </button>
      )}
    </div>
  );
}

/** On the sign-in screen with no signal: instead of a form that can only fail,
 *  say what works (court-offline 2026-12-29). Someone whose sign-in ran out
 *  goes back to Court Mode without signing in. The page makes no call of its
 *  own, so it checks the signal once when it opens. */
export function OfflineSignInNote() {
  const offline = useNet((s) => s.status === 'offline');
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();
  useEffect(() => { void probe(); }, []);
  if (!offline) return null;
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="offline-signin-title" style={{
      position: 'fixed', inset: 0, zIndex: 1000, background: 'var(--bg-base, #fff)', color: 'var(--text-primary, #111)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: 'max(24px, env(safe-area-inset-top)) 24px max(24px, env(safe-area-inset-bottom))',
    }}>
      <div style={{ maxWidth: 420, textAlign: 'center' }} className="col">
        <Icon name="globe" size={28} />
        <h1 id="offline-signin-title" style={{ fontSize: 24, margin: '12px 0 8px' }}>You're offline</h1>
        {user ? (
          <>
            <p style={{ margin: '0 0 16px' }}>You don't need to sign in to use Court Mode and your saved cases. Sign in again when you have internet.</p>
            <button type="button" className="btn btn-primary" onClick={() => navigate('/app/court')}>Open Court Mode</button>
          </>
        ) : (
          <>
            <p style={{ margin: '0 0 16px' }}>Signing in needs internet the first time on this device. After that, DifAi works in court without it.</p>
            <button type="button" className="btn" onClick={() => void probe()}>Try again</button>
          </>
        )}
      </div>
    </div>
  );
}
