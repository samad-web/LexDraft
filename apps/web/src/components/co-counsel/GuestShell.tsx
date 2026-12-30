/**
 * The whole app for a co-counsel guest without a plan (lib/guest-mode.ts):
 * a slim bar and the matters shared with them. No sidebar, menu, search or
 * other features, so there is nothing else to open.
 */

import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { Wordmark } from '@/components/brand/Logo';
import { useSignOut } from '@/hooks/useAuth';
import { useAuthStore } from '@/store/auth';
import { GUEST_HOME } from '@/lib/guest-mode';

export function GuestShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const signOut = useSignOut();
  const name = useAuthStore((s) => s.user?.name);
  // The phone apps sell no plans (store rules): no "Choose a plan" there.
  const native = Capacitor.isNativePlatform();
  return (
    <div className="guest-shell" style={{ minHeight: '100%', display: 'flex', flexDirection: 'column' }}>
      <header
        style={{
          display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12,
          padding: 'calc(10px + env(safe-area-inset-top, 0px)) max(16px, env(safe-area-inset-right, 0px)) 10px max(16px, env(safe-area-inset-left, 0px))',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <Link to={GUEST_HOME} aria-label="Shared with you" style={{ display: 'inline-flex', alignItems: 'center', color: 'inherit' }}>
          <Wordmark height={22} />
        </Link>
        <span className="body-sm muted" style={{ flex: '1 1 160px', minWidth: 0 }}>
          Shared with you{name ? <>, {name}</> : null}. Read-only.
        </span>
        {!native && (
          <button type="button" className="btn btn-primary" onClick={() => navigate('/onboarding')}>
            Choose a plan
          </button>
        )}
        <button type="button" className="btn" onClick={signOut}>Sign out</button>
      </header>
      {!native && (
        <p role="note" className="body-xs muted" style={{ margin: 0, padding: '8px 16px', borderBottom: '1px solid var(--border-subtle)' }}>
          You can open only the matters shared with you. To use DifAi for your own matters, choose a plan.
        </p>
      )}
      <main className="content" id="main-content" tabIndex={-1} style={{ flex: 1 }}>
        {children}
      </main>
    </div>
  );
}
