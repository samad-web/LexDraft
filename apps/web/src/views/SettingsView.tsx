import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ErrorState, Icon, Select, type SelectOption } from '@lexdraft/ui';
import { useAuthStore } from '@/store/auth';
import { useSignOut } from '@/hooks/useAuth';
import { useMfaStatus, useMfaDisable } from '@/hooks/useMfa';
import { useConfirm } from '@/components/ConfirmDialog';
import { useUIStore } from '@/store/ui';
import { Capacitor } from '@capacitor/core';
import { lockEnabled, setLockEnabled, useLockStore } from '@/lib/app-lock';
import { MfaEnrollmentModal } from '@/components/MfaEnrollmentModal';
import { PillNav } from '@/components/PillNav';
import { PageHeader } from '@/components/PageHeader';
import { DeletionConfirmModal } from '@/components/DeletionConfirmModal';
import {
  useCancelDeletion,
  useConsentHistory,
  useDeletionStatus,
  useExportMyData,
  useRequestDeletion,
  type ConsentRecord,
} from '@/hooks/useDpdp';
import { LetterheadsPanel } from '@/components/letterhead/LetterheadsPanel';
import { LANGUAGES, findLanguage } from '@/lib/languages';
import { useUpdatePreferences } from '@/hooks/useMePreferences';
import { useUrlTab } from '@/hooks/useUrlTab';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { usePushNotifications, type PushState } from '@/hooks/usePush';
import { useNativePushStatus, type NativePushState } from '@/hooks/useNativePush';
import { api } from '@/lib/api';
import { GoogleButton } from '@/components/GoogleWhatsAppVerify';
import { googleSignInAvailable } from '@/lib/google';

type TabId = 'account' | 'letterhead' | 'privacy';

const TABS: ReadonlyArray<{ id: TabId; label: string }> = [
  { id: 'account', label: 'Account' },
  { id: 'letterhead', label: 'Letterhead' },
  { id: 'privacy', label: 'Privacy & Data' },
];
const TAB_IDS: readonly TabId[] = TABS.map((t) => t.id);

export function SettingsView() {
  // Tabbed layout - "Account" holds the existing identity/security/session
  // cards, "Privacy & Data" holds the DPDP §11 surface (export, consents,
  // deletion). Routing-level deeplinks aren't wired yet; local state is fine
  // since these are sibling concerns on the same screen.
  const [tab, setTab] = useUrlTab<TabId>(TAB_IDS, 'account');

  return (
    <div className="col stagger fm-view fm-settings">
      <PageHeader
        title="Settings"
        description="Your account, security, language, letterheads and privacy choices."
      />

      <PillNav items={TABS} value={tab} onChange={setTab} ariaLabel="Settings section" />

      {tab === 'account' && <AccountPanel />}
      {tab === 'letterhead' && <LetterheadsPanel />}
      {tab === 'privacy' && <PrivacyPanel />}
    </div>
  );
}

/// -- Account tab (existing surface, unchanged behaviourally) ----------------

/** One settings row: a title + description on the left, the controls on the
 *  right (stacked on tablets and phones). */
function SettingsRow({
  eyebrow,
  title,
  description,
  children,
  danger,
  flush,
}: {
  eyebrow?: string;
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
  danger?: boolean;
  flush?: boolean;
}) {
  return (
    <section className={`fm-set-row${danger ? ' is-danger' : ''}`}>
      <div className="fm-set-intro">
        {eyebrow && <div className="fm-eyebrow">{eyebrow}</div>}
        <h2 className="fm-set-title">{title}</h2>
        {description && <p className="fm-set-desc">{description}</p>}
      </div>
      <div className={`fm-set-card${flush ? ' is-flush' : ''}`}>{children}</div>
    </section>
  );
}

interface CalendarFeed { on: boolean; https?: string; webcal?: string }

/** hearings-calendar-feed (owner 2026-11-25): the firm's hearings in Apple
 *  Calendar (iPhone, iPad, Mac), Google Calendar or Outlook, kept up to date. */
function CalendarFeedPanel() {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const showToast = useUIStore((s) => s.showToast);
  const feed = useQuery({ queryKey: ['calendar-feed'], queryFn: () => api.get<CalendarFeed>('/calendar-feed') });
  const set = (data: CalendarFeed) => qc.setQueryData(['calendar-feed'], data);
  const turnOn = useMutation({ mutationFn: (reset: boolean) => api.post<CalendarFeed>('/calendar-feed', { reset }), onSuccess: set });
  const turnOff = useMutation({ mutationFn: () => api.delete<CalendarFeed>('/calendar-feed'), onSuccess: set });
  const busy = turnOn.isPending || turnOff.isPending;
  const f = feed.data;
  // Calendar page → "Add to my calendar" lands here (/app/settings#calendar).
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (window.location.hash === '#calendar' && feed.isSuccess) ref.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [feed.isSuccess]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(f?.https ?? '');
      showToast({ type: 'sage', text: 'Link copied. In Google Calendar: Other calendars → + → From URL. In Outlook: Add calendar → Subscribe from web.' });
    } catch {
      showToast({ type: 'amber', text: 'Couldn’t copy. Long-press the Apple Calendar button to copy its link instead.' });
    }
  };
  const reset = async () => {
    const ok = await confirm({
      title: 'Reset the calendar link?',
      message: 'Calendars subscribed with the old link stop updating. Add the new link on each device again.',
      confirmLabel: 'Reset link',
    });
    if (ok) turnOn.mutate(true, { onSuccess: () => showToast({ type: 'sage', text: 'New link made. The old one no longer works.' }) });
  };

  return (
    <div id="calendar" ref={ref}>
      <SettingsRow
        eyebrow="Calendar"
        title="Hearings in your calendar"
        description={f?.on
          ? 'On. Your hearings show in the calendar you added them to and update by themselves about every hour. Anyone with this link can see them, so keep it to yourself; Reset makes a new one.'
          : 'See the firm’s hearings in Apple Calendar on iPhone, iPad and Mac, or in Google Calendar or Outlook, updated by themselves. Apple or Google keep a copy of the case names, courts and dates in your calendar account.'}
      >
        <div className="fm-set-actions" style={{ flexWrap: 'wrap', gap: 8 }}>
          {!f?.on ? (
            <button className="btn btn-primary" disabled={busy || feed.isLoading} onClick={() => turnOn.mutate(false)}>
              {turnOn.isPending ? 'Turning on…' : 'Add hearings to my calendar'}
            </button>
          ) : (
            <>
              <a className="btn btn-primary" href={f.webcal}>Open in Apple Calendar</a>
              <button className="btn" onClick={() => void copy()}>Copy link (Google / Outlook)</button>
              <button className="btn btn-ghost" disabled={busy} onClick={() => void reset()}>Reset link</button>
              <button className="btn btn-ghost" disabled={busy} onClick={() => turnOff.mutate(undefined, { onSuccess: () => showToast({ type: 'sage', text: 'Calendar link turned off.' }) })}>
                Turn off
              </button>
            </>
          )}
        </div>
      </SettingsRow>
    </div>
  );
}

/** web-push (owner 2026-11-19): DifAi notices in the phone / computer notification bar. */
function PhoneNotificationsPanel() {
  const push = usePushNotifications();
  const showToast = useUIStore((s) => s.showToast);
  const text: Record<PushState, string> = {
    on: 'On for this device. Hearings, assigned work and eCourts updates also show in the notification bar.',
    off: 'Get hearing reminders, assigned work and eCourts updates in this device’s notification bar.',
    blocked: 'Notifications are blocked for DifAi in this browser. Allow them in the browser’s site settings, then turn this on.',
    'ios-install': 'On iPhone or iPad: tap Share → Add to Home Screen, open DifAi from the Home Screen, then turn this on here.',
    unsupported: 'This browser can’t show notifications. Use Chrome on Android or a desktop browser.',
    unavailable: 'Phone notifications aren’t switched on for DifAi yet. Please try again later.',
  };
  return (
    <SettingsRow eyebrow="Notifications" title="Phone notifications" description={text[push.state]}>
      <div className="fm-set-actions">
        {push.state === 'on' ? (
          <button className="btn" disabled={push.busy} onClick={() => { void push.disable(); }}>Turn off on this device</button>
        ) : (
          <button
            className="btn btn-primary"
            disabled={push.busy || push.state === 'unsupported' || push.state === 'ios-install'}
            onClick={() => {
              void push.enable()
                .then((s) => showToast(s === 'on' ? { type: 'sage', text: 'Phone notifications are on' } : { type: 'amber', text: text[s] }))
                .catch(() => showToast({ type: 'vermillion', text: 'Could not turn on notifications. Try again.' }));
            }}
          >
            {push.busy ? 'Turning on…' : 'Turn on phone notifications'}
          </button>
        )}
      </div>
    </SettingsRow>
  );
}

/** The Android / iPhone app's own notifications (mobile-push.md): the web-push
 *  row above can't work in the app, so this one shows the phone's permission,
 *  asks from a tap, and sends a test notification to check it end to end. */
function AppNotificationsPanel() {
  const push = useNativePushStatus();
  const showToast = useUIStore((s) => s.showToast);
  const phone = push.platform === 'ios' ? 'iPhone' : 'phone';
  const text: Record<NativePushState, string> = {
    checking: 'Checking notifications on this phone…',
    granted: `On for this ${phone}. Hearing reminders, assigned work and eCourts updates show as notifications.`,
    prompt: `Get hearing reminders, assigned work and eCourts updates as notifications on this ${phone}.`,
    denied: push.platform === 'ios'
      ? 'Notifications are off for DifAi. Turn them on in the iPhone Settings app: Settings › Apps › DifAi › Notifications.'
      : 'Notifications are off for DifAi. Turn them on in Android Settings › Apps › DifAi › Notifications.',
    'update-app': 'Update DifAi from the App Store to get notifications on this iPhone.',
    unsupported: 'Notifications aren’t available in this version of the app.',
  };
  if (push.state === 'unsupported') return null;
  return (
    <SettingsRow eyebrow="Notifications" title="Phone notifications" description={text[push.state]}>
      <div className="fm-set-actions">
        {push.state === 'granted' ? (
          <button
            className="btn"
            disabled={push.busy}
            onClick={() => {
              void push.sendTest()
                .then((r) => showToast({ type: r.ok ? 'sage' : 'amber', text: r.text }))
                .catch(() => showToast({ type: 'vermillion', text: 'Couldn’t send a test notification. Try again in a few minutes.' }));
            }}
          >
            {push.busy ? 'Sending…' : 'Send test notification'}
          </button>
        ) : push.state === 'prompt' ? (
          <button
            className="btn btn-primary"
            disabled={push.busy}
            onClick={() => {
              void push.enable().then((s) => {
                if (s === 'granted') showToast({ type: 'sage', text: 'Notifications are on' });
                else if (s === 'denied') showToast({ type: 'amber', text: text.denied });
              });
            }}
          >
            {push.busy ? 'Turning on…' : 'Turn on notifications'}
          </button>
        ) : null}
      </div>
    </SettingsRow>
  );
}

function AccountPanel() {
  const user = useAuthStore((s) => s.user);
  const signOut = useSignOut();
  const navigate = useNavigate();

  return (
    <div className="fm-set">
      <SettingsRow
        eyebrow="Account"
        title="Your profile"
        description="The name, email and role shown on matters, drafts and the audit log."
        flush
      >
        <div className="fm-kv">
          <Row label="Name" value={user?.name || '-'} />
          <Row label="Email" value={user?.email || '-'} />
          <Row label="Role" value={user?.role || '-'} />
          {user?.firm && <Row label={user.plan === 'Solo' ? 'Practice' : user.plan === 'Practice' ? 'Chambers' : 'Firm'} value={user.firm} />}
        </div>
      </SettingsRow>

      <TrialStatusPanel />

      <SecurityPanel />

      <GoogleConnectPanel />

      {Capacitor.isNativePlatform() && <AppLockPanel />}

      <LanguagePreferencePanel />

      {Capacitor.isNativePlatform() ? <AppNotificationsPanel /> : <PhoneNotificationsPanel />}

      <CalendarFeedPanel />

      <DailyBriefPanel />

      <SettingsRow
        eyebrow="Session"
        title="Sign out"
        description="Ends this session on this device. Your work stays saved."
      >
        <div className="fm-set-actions">
          <button
            className="btn"
            onClick={() => {
              signOut();
              navigate('/');
            }}
          >
            <Icon name="logout" size={14} /> Sign out
          </button>
        </div>
      </SettingsRow>
    </div>
  );
}

/** "Connect Google": lets a password account sign in with Google too. Google
 *  sign-in never links an account by email on its own (signup-hardening.md). */
function GoogleConnectPanel() {
  const user = useAuthStore((s) => s.user);
  const showToast = useUIStore((s) => s.showToast);
  const connect = useMutation({
    mutationFn: (credential: string) => api.post<{ connected: true }>('/auth/google/connect', { credential }),
    onSuccess: () => showToast({ type: 'sage', text: 'Google connected. You can sign in with Google now.' }),
  });
  if (!googleSignInAvailable() || !user) return null;
  return (
    <SettingsRow
      eyebrow="Sign-in"
      title="Sign in with Google"
      description={`Connect the Google account for ${user.email} to sign in with Google as well as your password.`}
    >
      <div className="fm-set-actions" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 8 }}>
        <GoogleButton onCredential={(c) => connect.mutate(c)} text="continue_with" loginHint={user.email} />
        {connect.isPending && <span className="body-sm muted">Connecting…</span>}
        {connect.isError && <span role="alert" className="body-sm">{(connect.error as Error | null)?.message ?? 'Could not connect Google.'}</span>}
      </div>
    </SettingsRow>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="fm-kv-row">
      <span className="fm-kv-label">{label}</span>
      <span className="fm-kv-value">{value}</span>
    </div>
  );
}

// ---- Trial / plan-status panel --------------------------------------------
//
// Surfaces the firm's trial state so the user can see when it ends and start
// the conversion conversation from Settings (instead of only via the
// dashboard-wide banner). Renders for trial firms only; paid/legacy firms
// see nothing — the standard billing panel takes over (still TBD).

const TRIAL_DAYS = 14;

function TrialStatusPanel() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  if (!user || user.planStatus !== 'trial' || !user.trialEndsAt) return null;

  const endsAt = new Date(user.trialEndsAt);
  if (Number.isNaN(endsAt.getTime())) return null;
  const msLeft = endsAt.getTime() - Date.now();
  const daysLeft = Math.ceil(msLeft / (24 * 60 * 60 * 1000));
  const expired = msLeft <= 0;
  const isDemo = !!user.isDemo;
  const usedPct = expired ? 100 : Math.max(4, Math.min(100, Math.round(((TRIAL_DAYS - daysLeft) / TRIAL_DAYS) * 100)));

  const ends = endsAt.toLocaleString('en-IN', {
    day: 'numeric', month: 'long', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });

  return (
    <SettingsRow
      eyebrow={isDemo ? 'Demo session' : 'Trial'}
      title="Plan status"
      description={isDemo
        ? 'This is a sandbox account so you can explore DifAi.'
          + (Capacitor.isNativePlatform() ? '' : ' Convert to a real account any time: your existing work carries over.')
        : Capacitor.isNativePlatform()
          ? 'Your current plan and when it ends.'
          : 'After the trial, pick a plan to keep going. We do not ask for card details until you choose.'}
    >
      <div>
        <div className="fm-figure">
          {expired ? 'Ended' : daysLeft}
          <small>
            {expired
              ? (isDemo ? 'Demo session ended' : 'Trial ended')
              : (isDemo ? `day${daysLeft === 1 ? '' : 's'} of demo remaining` : `day${daysLeft === 1 ? '' : 's'} of trial remaining`)}
          </small>
        </div>
      </div>
      <div className="fm-trial-track" aria-hidden><span style={{ width: `${usedPct}%` }} /></div>
      <div className="fm-kv">
        <div className="fm-kv-row">
          <span className="fm-kv-label">Ends</span>
          <span className="fm-kv-value">{ends}</span>
        </div>
      </div>
      {/* No purchase prompts in the Android app (Play payments policy). */}
      {!Capacitor.isNativePlatform() && (
        <div className="fm-set-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigate('/app/billing')}
          >
            {isDemo ? 'Convert to real account' : 'See plans & upgrade'}
          </button>
        </div>
      )}
    </SettingsRow>
  );
}

// ---- Language preference panel --------------------------------------------
//
// Sets the default language used by AI-facing features (currently just Mock
// Arguments — the picker on the session-setup screen pre-fills from here,
// and the user can still override per-session). PATCH /me/preferences round-
// trips the choice; the auth store is refreshed in-place by the hook so
// the new default shows up immediately wherever it's read.

function LanguagePreferencePanel() {
  const user = useAuthStore((s) => s.user);
  const update = useUpdatePreferences();
  const showToast = useUIStore((s) => s.showToast);
  const current = user?.defaultLanguageCode ?? 'en-IN';
  const [value, setValue] = useState<string>(current);
  const dirty = value !== current;

  return (
    <SettingsRow
      eyebrow="Language"
      title="AI language"
      description="Default for AI-facing features. Today this drives Mock Arguments: opposing counsel will argue in this language and the review will be written in it. You can still pick a different language per session."
    >
      <div style={{ maxWidth: 440 }}>
        <Select
          value={value}
          onChange={(v) => setValue(v)}
          options={LANGUAGES.map<SelectOption>((l) => ({
            value: l.code,
            label: `${l.englishName} (${l.nativeName})`,
            hint: l.voiceSupport === 'full'    ? 'VOICE'
                : l.voiceSupport === 'partial' ? 'VOICE·PARTIAL'
                :                                'TEXT',
          }))}
        />
      </div>
      <div className="fm-set-actions">
        <button
          type="button"
          className="btn"
          disabled={!dirty || update.isPending}
          onClick={() => {
            update.mutate(
              { defaultLanguageCode: value },
              {
                onSuccess: () =>
                  showToast({ type: 'sage', text: 'Default language updated' }),
                onError: (err) =>
                  showToast({
                    type: 'vermillion',
                    text:
                      err instanceof Error
                        ? err.message
                        : 'Could not update language preference',
                  }),
              },
            );
          }}
        >
          {update.isPending ? 'Saving…' : 'Save language'}
        </button>
        <span className="fm-status-sub">
          Currently <strong style={{ color: 'var(--text-primary)' }}>{findLanguage(current).englishName}</strong>
        </span>
      </div>
    </SettingsRow>
  );
}

// ---- App lock (Android build) ---------------------------------------------

/** Daily brief on/off (daily-brief.md): 07:00 today's list, evening tomorrow's. */
function DailyBriefPanel() {
  const qc = useQueryClient();
  const showToast = useUIStore((s) => s.showToast);
  const q = useQuery({ queryKey: ['daily-brief'], queryFn: () => api.get<{ on: boolean }>('/notifications/brief') });
  const save = useMutation({
    mutationFn: (on: boolean) => api.put<{ on: boolean }>('/notifications/brief', { on }),
    onSuccess: (r) => qc.setQueryData(['daily-brief'], r),
    onError: () => showToast({ type: 'vermillion', text: 'Could not save. Try again.' }),
  });
  if (!q.data) return null;
  const on = q.data.on;
  return (
    <SettingsRow
      eyebrow="Notifications"
      title="Daily brief"
      description="Every morning at 7 AM: today's hearings, tasks and reminders. Every evening after the 7 PM eCourts update: tomorrow's hearings."
    >
      <div className="fm-status-line">
        <span className={`fm-status-mark${on ? '' : ' is-off'}`} aria-hidden><Icon name={on ? 'check' : 'bell'} size={16} /></span>
        <div><div className="fm-status-title">{on ? 'Daily brief is on' : 'Daily brief is off'}</div></div>
      </div>
      <div className="fm-set-actions">
        <button type="button" className={on ? 'btn btn-sm btn-ghost' : 'btn btn-primary'} onClick={() => save.mutate(!on)} disabled={save.isPending}>
          {on ? 'Turn off daily brief' : 'Turn on daily brief'}
        </button>
      </div>
    </SettingsRow>
  );
}

function AppLockPanel() {
  const [on, setOn] = useState(lockEnabled);
  const busy = useLockStore((s) => s.busy);
  const insecure = useLockStore((s) => s.insecureDevice);
  const showToast = useUIStore((s) => s.showToast);
  // iPhone: Face ID and a passcode, not "fingerprint" and "Android settings".
  const ios = Capacitor.getPlatform() === 'ios';

  const toggle = async () => {
    if (await setLockEnabled(!on)) setOn(!on);
    else showToast({ type: 'vermillion', text: 'App lock is still on' });
  };

  return (
    <SettingsRow
      eyebrow="This phone"
      title="App lock"
      description={ios
        ? 'Ask for Face ID or your iPhone passcode when DifAi opens or returns after a minute away.'
        : 'Ask for your fingerprint, face or phone PIN when DifAi opens or returns after a minute away.'}
    >
      <div className="fm-status-line">
        <span className={`fm-status-mark${on ? '' : ' is-off'}`} aria-hidden><Icon name={on ? 'check' : 'shield'} size={16} /></span>
        <div>
          <div className="fm-status-title">{on ? 'App lock is on' : 'App lock is off'}</div>
          {insecure && <div className="fm-status-sub">{ios
            ? 'This iPhone has no passcode. Set one in Settings › Face ID & Passcode to protect client data.'
            : 'This phone has no screen lock. Set one in Android settings to protect client data.'}</div>}
        </div>
      </div>
      <div className="fm-set-actions">
        <button type="button" className={on ? 'btn btn-sm btn-ghost' : 'btn btn-primary'} onClick={() => void toggle()} disabled={busy}>
          {on ? 'Turn off app lock' : 'Turn on app lock'}
        </button>
      </div>
    </SettingsRow>
  );
}

// ---- Security & MFA panel -------------------------------------------------

/**
 * Renders one of three states:
 *   - "loading"       - the /me/mfa/status query is in flight (rare; <300ms)
 *   - "not-enrolled"  - CTA to set up. If `required` is also true, a
 *                       banner reinforces that the role mandates it.
 *   - "enrolled"      - confirmation strip + disable / regenerate actions
 */
function SecurityPanel() {
  const status = useMfaStatus();
  const disableMfa = useMfaDisable();
  const confirm = useConfirm();
  const showToast = useUIStore((s) => s.showToast);
  const [enrollOpen, setEnrollOpen] = useState(false);

  // Re-running enrolment is the way users "regenerate" backup codes. The
  // server replaces the existing factor + codes atomically, so opening the
  // same modal in an already-enrolled state Just Works.
  const openEnroll = () => setEnrollOpen(true);

  const handleDisable = async () => {
    const ok = await confirm({
      title: 'Disable two-factor authentication?',
      message:
        'Your account will rely on Google sign-in alone. If your role requires MFA, you will be forced to re-enrol on next sign-in.',
      confirmLabel: 'Disable',
      cancelLabel: 'Keep enabled',
      danger: true,
    });
    if (!ok) return;
    disableMfa.mutate(undefined, {
      onSuccess: () =>
        showToast({ type: 'amber', text: 'Two-factor authentication disabled' }),
      onError: () =>
        showToast({ type: 'vermillion', text: 'Could not disable MFA' }),
    });
  };

  return (
    <>
      <SettingsRow
        eyebrow="Security & MFA"
        title="Two-factor authentication"
        description="A one-time code from an authenticator app on your phone, on top of Google sign-in."
      >
        {status.isPending && (
          <div className="fm-status-sub">Checking MFA status…</div>
        )}

        {status.isError && (
          <ErrorState
            variant="inline"
            title="Couldn't load MFA status"
            description="Check your connection and try again."
            onRetry={() => status.refetch()}
          />
        )}

        {status.data && !status.data.enrolled && (
          <>
            <div className="fm-status-line">
              <span className="fm-status-mark is-off" aria-hidden><Icon name="shield" size={16} /></span>
              <div>
                <div className="fm-status-title">Not set up</div>
                <div className="fm-status-sub">Signing in with Google only</div>
              </div>
            </div>
            {status.data.required && (
              <div role="alert" className="fm-required">
                <span className="fm-error-mark" aria-hidden>!</span>
                <div>
                  <strong>Your role requires two-factor authentication.</strong>{' '}
                  <span>Set it up now to avoid losing access on next sign-in.</span>
                </div>
              </div>
            )}
            <p>
              Two-factor authentication adds a one-time code from your phone
              on top of Google sign-in. It takes about a minute to set up.
            </p>
            <div className="fm-set-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={openEnroll}
              >
                Set up two-factor authentication
              </button>
            </div>
          </>
        )}

        {status.data && status.data.enrolled && (
          <>
            <div className="fm-status-line">
              <span className="fm-status-mark" aria-hidden><Icon name="check" size={16} /></span>
              <div>
                <div className="fm-status-title">MFA is active</div>
                {status.data.enrolledAt && (
                  <div className="fm-status-sub">Enrolled {formatDate(status.data.enrolledAt)}</div>
                )}
              </div>
            </div>
            <div className="fm-set-actions">
              <button
                type="button"
                className="btn btn-sm"
                onClick={openEnroll}
                title="Re-runs enrolment, which issues a new secret and a new set of backup codes."
              >
                Regenerate backup codes
              </button>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={handleDisable}
                disabled={disableMfa.isPending}
              >
                {disableMfa.isPending ? 'Disabling…' : 'Disable MFA'}
              </button>
            </div>
          </>
        )}
      </SettingsRow>

      <MfaEnrollmentModal open={enrollOpen} onClose={() => setEnrollOpen(false)} />
    </>
  );
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

// ---- Privacy & Data tab (DPDP §11) ----------------------------------------
//
// Four sections, in order, satisfying DPDP §11 (data principal rights -
// access, erasure, grievance).

function PrivacyPanel() {
  const user = useAuthStore((s) => s.user);
  const showToast = useUIStore((s) => s.showToast);

  const exportMutation = useExportMyData();
  const { data: pendingDeletion } = useDeletionStatus();
  const requestDeletion = useRequestDeletion();
  const cancelDeletion = useCancelDeletion();
  const { data: consents = [], isLoading: consentsLoading } = useConsentHistory();

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  return (
    <div className="fm-set">
      {/* a) Export my data --------------------------------------------------- */}
      <SettingsRow
        eyebrow="Export"
        title="Export my data"
        description="Honours your right of access under DPDP §11."
      >
        <p>
          Download all of your personal data we hold - drafts, profile, audit
          entries, consent history.
        </p>
        <div className="fm-set-actions">
          <button
            type="button"
            className="btn"
            disabled={exportMutation.isPending}
            onClick={async () => {
              try {
                await exportMutation.mutateAsync();
                showToast({ type: 'sage', text: 'Export downloaded.' });
              } catch (err) {
                showToast({
                  type: 'vermillion',
                  text: err instanceof Error ? err.message : 'Export failed. Try again.',
                });
              }
            }}
          >
            <Icon name="download" size={14} />
            {exportMutation.isPending ? 'Preparing export…' : 'Download my data (.json)'}
          </button>
        </div>
      </SettingsRow>

      {/* b) Consent history -------------------------------------------------- */}
      <SettingsRow
        eyebrow="Consent ledger"
        title="Consent history"
        description="A tamper-evident log of the consents you have granted or revoked."
        flush={!consentsLoading && consents.length > 0}
      >
        {consentsLoading ? (
          <div className="fm-status-sub">Loading consent history…</div>
        ) : consents.length === 0 ? (
          <div className="fm-status-sub">
            No consent records yet - these appear when you accept or revise terms.
          </div>
        ) : (
          <ConsentTable rows={consents} />
        )}
      </SettingsRow>

      {/* c) Delete my account ------------------------------------------------ */}
      <SettingsRow
        eyebrow="Danger zone"
        title="Delete my account permanently"
        description="Your data is marked for deletion and purged after the retention window."
        danger
      >
        {pendingDeletion ? (
          <PendingDeletionState
            scheduledPurgeAt={pendingDeletion.scheduledPurgeAt}
            isCancelling={cancelDeletion.isPending}
            onCancel={async () => {
              try {
                await cancelDeletion.mutateAsync();
                showToast({ type: 'sage', text: 'Deletion cancelled.' });
              } catch (err) {
                showToast({
                  type: 'vermillion',
                  text:
                    err instanceof Error
                      ? err.message
                      : 'Could not cancel deletion.',
                });
              }
            }}
          />
        ) : (
          <>
            <p>
              Your data will be marked for deletion and permanently purged after
              the retention window. Until then you can cancel.
            </p>
            <div className="fm-set-actions">
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  setDeleteError(null);
                  setDeleteOpen(true);
                }}
              >
                Request deletion
              </button>
            </div>
          </>
        )}
      </SettingsRow>

      {/* d) About this data -------------------------------------------------- */}
      <AboutDataCard />

      <DeletionConfirmModal
        open={deleteOpen}
        onClose={() => {
          if (requestDeletion.isPending) return;
          setDeleteOpen(false);
        }}
        userEmail={user?.email ?? ''}
        submitting={requestDeletion.isPending}
        error={deleteError}
        onConfirm={async ({ retentionDays }) => {
          setDeleteError(null);
          try {
            await requestDeletion.mutateAsync({ retentionDays });
            setDeleteOpen(false);
            showToast({
              type: 'amber',
              text: 'Deletion scheduled. You can cancel from this page.',
            });
          } catch (err) {
            setDeleteError(
              err instanceof Error
                ? err.message
                : 'Could not schedule deletion. Try again.',
            );
          }
        }}
      />
    </div>
  );
}

// -- Privacy sub-components -------------------------------------------------

function ConsentTable({ rows }: { rows: ConsentRecord[] }) {
  return (
    <table className="tbl fm-tbl">
      <thead>
        <tr>
          <th>Type</th>
          <th>Version</th>
          <th>Status</th>
          <th>Recorded</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <td><span className="fm-cell-title" style={{ textTransform: 'capitalize' }}>{r.consentType.replace(/_/g, ' ')}</span></td>
            <td><span className="fm-code">{r.consentVersion}</span></td>
            <td>
              <span className={`fm-pill ${r.granted ? 'is-solid' : 'is-dashed'}`}>
                {r.granted ? 'Granted' : 'Revoked'}
              </span>
            </td>
            <td>
              <span className="fm-date">
                {new Date(r.createdAt).toLocaleString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function PendingDeletionState({
  scheduledPurgeAt,
  isCancelling,
  onCancel,
}: {
  scheduledPurgeAt: string;
  isCancelling: boolean;
  onCancel: () => void;
}) {
  const date = new Date(scheduledPurgeAt);
  const dateStr = Number.isNaN(date.getTime())
    ? scheduledPurgeAt
    : date.toLocaleString('en-IN', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
  return (
    <>
      <div className="fm-required">
        <span className="fm-error-mark" aria-hidden>!</span>
        <div>
          Deletion scheduled for <strong>{dateStr}</strong>. <span>You can cancel until then.</span>
        </div>
      </div>
      <div className="fm-set-actions">
        <button
          type="button"
          className="btn"
          disabled={isCancelling}
          onClick={onCancel}
        >
          {isCancelling ? 'Cancelling…' : 'Cancel deletion'}
        </button>
      </div>
    </>
  );
}

function AboutDataCard() {
  const [open, setOpen] = useState(false);
  return (
    <SettingsRow
      eyebrow="Reference"
      title="About this data"
      description="Your rights under the Digital Personal Data Protection Act 2023."
    >
      <button
        type="button"
        className="fm-disclose"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        <span>{open ? 'Hide details' : 'Show details'}</span>
        <Icon name="chevron" size={16} />
      </button>
      {open && (
        <div className="fm-prose">
          <p>
            Under the Digital Personal Data Protection Act 2023 (DPDP §11) you
            have the right to access a copy of your personal data, request
            correction or erasure of inaccurate data, and seek grievance
            redressal through our Grievance Officer.
          </p>
          <p>
            Exports are generated on demand and are not retained server-side
            once downloaded. Deletion requests honour a retention window so you
            can cancel if requested in error.
          </p>
          <p>
            For full terms, see our{' '}
            <a href="/privacy">Privacy Policy</a>{' '}
            and{' '}
            <a href="/terms">Terms of Service</a>
            .
          </p>
        </div>
      )}
    </SettingsRow>
  );
}
