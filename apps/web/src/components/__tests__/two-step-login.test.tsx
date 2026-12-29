/** Two-step login for admins (review item 18): the banner, the dialog the
 *  api client opens on 403, and the code step at sign-in. */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  status: undefined as undefined | Record<string, unknown>,
  force: false,
  gate: null as null | 'verify' | 'setup',
}));

vi.mock('@/store/ui', () => {
  const store = () => ({
    forceMfaEnrollment: state.force,
    mfaGate: state.gate,
    setMfaGate: (g: 'verify' | 'setup' | null) => { state.gate = g; },
    setForceMfaEnrollment: () => undefined,
    showToast: () => undefined,
  });
  const useUIStore = Object.assign((sel: (s: ReturnType<typeof store>) => unknown) => sel(store()), { getState: store });
  return { useUIStore };
});
vi.mock('@/hooks/useMfa', () => ({
  useMfaStatus: () => ({ data: state.status }),
  useMfaVerify: () => ({ mutate: () => undefined, isPending: false, isError: false, error: null }),
  useMfaVerifyChallenge: () => ({ mutate: () => undefined, isPending: false, isError: false, error: null }),
  useMfaEnrollStart: () => ({ mutate: () => undefined, isPending: true }),
  useMfaEnrollConfirm: () => ({ mutate: () => undefined, isPending: false, error: null }),
}));
// Modals portal into document.body; render their content inline here.
vi.mock('@/components/Modal', () => ({
  Modal: ({ open, title, description, children }: { open: boolean; title: string; description?: string; children: unknown }) =>
    open ? <div data-modal>{title}<p>{description}</p>{children as never}</div> : null,
}));
vi.mock('../Modal', () => ({
  Modal: ({ open, title, description, children }: { open: boolean; title: string; description?: string; children: unknown }) =>
    open ? <div data-modal>{title}<p>{description}</p>{children as never}</div> : null,
}));

import { MfaPromptBanner, formatSetupDate } from '../MfaPromptBanner';
import { MfaGateDialog } from '../MfaGateDialog';
import { MfaChallengeStep } from '../MfaChallengeStep';

/** The words people see (no tags, ids or styles). */
const words = (html: string) => html.replace(/<[^>]*>/g, ' ');

describe('MfaPromptBanner', () => {
  it('is not shown to a non-admin', () => {
    state.status = { enrolled: false, required: false, state: 'not_required', graceEndsAt: null };
    expect(renderToStaticMarkup(<MfaPromptBanner />)).toBe('');
  });

  it('is not shown to an admin who has it set up', () => {
    state.status = { enrolled: true, required: true, state: 'enrolled', graceEndsAt: null };
    expect(renderToStaticMarkup(<MfaPromptBanner />)).toBe('');
  });

  it('during the 14 days says "Set up two-step login by <date>"', () => {
    state.status = { enrolled: false, required: true, state: 'grace', graceEndsAt: '2027-01-12T10:00:00.000Z' };
    const html = renderToStaticMarkup(<MfaPromptBanner />);
    expect(html).toContain(`Set up two-step login by ${formatSetupDate('2027-01-12T10:00:00.000Z')}.`);
    expect(html).toContain('January');
    expect(html).toContain('Set up now');
    expect(words(html)).not.toMatch(/two-factor|MFA/i);
  });

  it('after the 14 days says admin features need it and other work is fine', () => {
    state.status = { enrolled: false, required: true, state: 'setup_required', graceEndsAt: '2026-12-01T00:00:00.000Z' };
    const html = renderToStaticMarkup(<MfaPromptBanner />);
    expect(html).toContain('Set up two-step login to use admin features.');
    expect(html).toContain('Your other work is not affected.');
  });

  it('before the status loads, follows the sign-in flag', () => {
    state.status = undefined;
    state.force = true;
    expect(renderToStaticMarkup(<MfaPromptBanner />)).toContain('Set up two-step login');
    state.force = false;
    expect(renderToStaticMarkup(<MfaPromptBanner />)).toBe('');
  });
});

describe('MfaGateDialog', () => {
  it('shows nothing until an admin route is refused', () => {
    state.gate = null;
    expect(renderToStaticMarkup(<MfaGateDialog />)).toBe('');
  });

  it('asks for the code from the authenticator app (mfa_verification_required)', () => {
    state.gate = 'verify';
    const html = renderToStaticMarkup(<MfaGateDialog />);
    expect(html).toContain('Enter the code from your authenticator app');
    expect(html).toContain('Use a backup code instead');
    expect(html).toContain('Not now');
  });

  it('goes to set-up (mfa_setup_required) and says why', () => {
    state.gate = 'setup';
    const html = renderToStaticMarkup(<MfaGateDialog />);
    expect(html).toContain('Set up two-step login');
    expect(html).toContain('Admin features need two-step login now. Your other work is not affected.');
    state.gate = null;
  });
});

describe('MfaChallengeStep (sign-in, web and phone apps)', () => {
  it('asks in plain words for the code from the authenticator app', () => {
    const html = renderToStaticMarkup(
      <MfaChallengeStep
        challengeId="c"
        expiresAt={new Date(Date.now() + 300_000).toISOString()}
        onSuccess={() => undefined}
        onCancel={() => undefined}
      />,
    );
    expect(html).toContain('TWO-STEP LOGIN');
    expect(html).toContain('Enter the code from your authenticator app');
    expect(html).toContain('Use a backup code instead');
    expect(words(html)).not.toMatch(/two-factor|TOTP|MFA/i);
  });
});
