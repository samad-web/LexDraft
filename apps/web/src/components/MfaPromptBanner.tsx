import { useState } from 'react';
import { useUIStore } from '@/store/ui';
import { useMfaStatus } from '@/hooks/useMfa';
import { MfaEnrollmentModal } from './MfaEnrollmentModal';

/**
 * Banner for admins (DifAi superadmins and firm admins) who have not set up
 * two-step login yet (review item 18). Shown in the app and in the /admin
 * console.
 *
 *  - During the 14 days: "Set up two-step login by <date>." Everything works.
 *  - After them: admin features are refused until it is set up; the rest of
 *    the app keeps working.
 *
 * Sources: the `/me/mfa/status` answer (state + graceEndsAt), or, before it
 * loads, the `forceMfaEnrollment` flag set from the sign-in response.
 * Non-admins and MFA_EXEMPT_EMAILS accounts never see it.
 */
export function formatSetupDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
}

export function MfaPromptBanner() {
  const forceMfaEnrollment = useUIStore((s) => s.forceMfaEnrollment);
  const status = useMfaStatus();
  const [open, setOpen] = useState(false);

  const data = status.data;
  const serverDemands = data?.required === true && data?.enrolled === false;
  const visible = data ? serverDemands : forceMfaEnrollment;
  if (!visible) return null;

  const overdue = data?.state === 'setup_required';
  const by = data?.graceEndsAt ? formatSetupDate(data.graceEndsAt) : '';

  return (
    <>
      <div
        role="alert"
        aria-live="polite"
        style={{
          background: overdue ? 'var(--danger-bg, #fdecea)' : 'var(--warning-bg, #fff7e6)',
          borderBottom: `1px solid ${overdue ? 'var(--danger, #b3261e)' : 'var(--warning, #b8860b)'}`,
          color: 'var(--text-primary)',
          padding: '10px 20px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 12,
          fontSize: 13,
          lineHeight: 1.4,
        }}
      >
        <span style={{ flex: '1 1 240px' }}>
          <strong style={{ fontWeight: 600 }}>
            {overdue
              ? 'Set up two-step login to use admin features.'
              : by ? `Set up two-step login by ${by}.` : 'Set up two-step login.'}
          </strong>{' '}
          <span style={{ color: 'var(--text-secondary)' }}>
            {overdue
              ? 'Your other work is not affected. It takes about a minute with an authenticator app on your phone.'
              : 'Admin accounts sign in with their password and a code from an authenticator app on their phone.'}
          </span>
        </span>
        <button
          type="button"
          className="btn btn-sm btn-primary"
          style={{ whiteSpace: 'nowrap' }}
          onClick={() => setOpen(true)}
        >
          Set up now
        </button>
      </div>
      <MfaEnrollmentModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}
