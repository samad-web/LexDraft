import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useOnboardingProfile } from '@/hooks/useBilling';
import { useAuthStore } from '@/store/auth';

// After payment (owner 2026-12-25) practice + ID details are asked on
// /finish-profile, which can be skipped. Until the ID number is given this
// bar reminds the owner; "Later" hides it on this device for 3 days.

const KEY = 'difai.finishProfileLater';
const LATER_MS = 3 * 24 * 60 * 60 * 1000;

function hiddenUntil(): number {
  try { return Number(localStorage.getItem(KEY) ?? 0) || 0; } catch { return 0; }
}

export function FinishProfileBanner({ enabled }: { enabled: boolean }) {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const [later, setLater] = useState(() => hiddenUntil() > Date.now());
  const profile = useOnboardingProfile(enabled && !!user && !user.isSuperadmin && !later);
  if (!enabled || later || !profile.data || profile.data.complete) return null;
  return (
    <div role="note" className="finish-profile-banner" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, padding: '10px 20px', borderBottom: '1px solid var(--border-subtle)', background: 'var(--bg-surface-2)', fontSize: 13 }}>
      <span style={{ flex: 1, minWidth: 220 }}>
        <strong>Finish your profile.</strong> Add your practice details and ID so your drafts, invoices and verification are complete.
      </span>
      <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/finish-profile')}>Finish now</button>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        onClick={() => { try { localStorage.setItem(KEY, String(Date.now() + LATER_MS)); } catch { /* private mode */ } setLater(true); }}
      >
        Later
      </button>
    </div>
  );
}
