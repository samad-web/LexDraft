import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ErrorState, Icon, Select, type SelectOption } from '@lexdraft/ui';
import { useAuthStore } from '@/store/auth';
import { useSignOut } from '@/hooks/useAuth';
import { useMfaStatus, useMfaDisable, useMfaRegenerateBackupCodes } from '@/hooks/useMfa';
import { useConfirm } from '@/components/ConfirmDialog';
import { useUIStore } from '@/store/ui';
import { Capacitor } from '@capacitor/core';
import { lockEnabled, setLockEnabled, useLockStore } from '@/lib/app-lock';
import { BackupStep, MfaEnrollmentModal } from '@/components/MfaEnrollmentModal';
import { Modal } from '@/components/Modal';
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
import { WhatsAppTipsSetting } from '@/components/WhatsAppTipsSetting';
import { LANGUAGES, findLanguage } from '@/lib/languages';
import { useUpdatePreferences } from '@/hooks/useMePreferences';
import { useUrlTab } from '@/hooks/useUrlTab';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { usePushNotifications, type PushState } from '@/hooks/usePush';
import { useNativePushStatus, type NativePushState } from '@/hooks/useNativePush';
import { api } from '@/lib/api';
import { GoogleButton } from '@/components/GoogleWhatsAppVerify';
import { googleSignInAvailable } from '@/lib/google';
import { isIOSUI } from '@/lib/ios-ui';
import { OPERATOR } from '@/lib/legal';

/** Other ways in besides the password: the iPhone app also has Sign in with Apple. */
export function otherSignIns(ios: boolean = isIOSUI()): string {
  return ios ? 'Google or Apple' : 'Google';
}

const CONSENT_LABELS: Record<string, string> = {
  ai_processing: 'AI processing',
  terms_privacy: 'Terms and Privacy Policy',
  terms: 'Terms of Service',
  whatsapp_updates: 'WhatsApp updates',
};

/** Consent history name: "AI processing", not "Ai Processing" from the raw code. */
export function consentLabel(type: string): string {
  const known = CONSENT_LABELS[type];
  if (known) return known;
  const words = type.replace(/_/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : type;
}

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
      {/* No empty rounded card when a row has nothing to tap (iPhone check 12-30). */}
      {children != null && children !== false && <div className={`fm-set-card${flush ? ' is-flush' : ''}`}>{children}</div>}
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
  // Off in iPhone Settings, still checking, or an old app: the text says what
  // to do and there is nothing to tap here, so no empty card under it.
  const hasAction = push.state === 'granted' || push.state === 'prompt';
  return (
    <SettingsRow eyebrow="Notifications" title="Phone notifications" description={text[push.state]}>
      {hasAction && <div className="fm-set-actions">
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
      </div>}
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

// ---- Security: two-step login ---------------------------------------------

/**
 * Two-step login (TOTP). Renders one of:
 *   - loading / error
 *   - not set up: a button to set it up. For admins (required) it also says
 *     by when (the 14 days) or that admin features are waiting for it.
 *   - set up: the date, new backup codes, turn off.
 * Turning it off and new backup codes need a code entered in this sign-in;
 * if not, the server answers mfa_verification_required and MfaGateDialog
 * asks for the code first.
 */
function SecurityPanel() {
  const status = useMfaStatus();
  const disableMfa = useMfaDisable();
  const regenerate = useMfaRegenerateBackupCodes();
  const confirm = useConfirm();
  const showToast = useUIStore((s) => s.showToast);
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [newCodes, setNewCodes] = useState<string[] | null>(null);
  const [codesSaved, setCodesSaved] = useState(false);

  const isVerifyNeeded = (err: unknown) =>
    (err as { response?: { data?: { code?: string } } }).response?.data?.code === 'mfa_verification_required';

  const handleDisable = async () => {
    const required = !!status.data?.required;
    const ok = await confirm({
      title: 'Turn off two-step login?',
      message: required
        ? 'Admin accounts need two-step login. If you turn it off, admin features stop working until you set it up again.'
        : `You will sign in with only your password or ${otherSignIns()} account.`,
      confirmLabel: 'Turn off',
      cancelLabel: 'Keep it on',
      danger: true,
    });
    if (!ok) return;
    disableMfa.mutate(undefined, {
      onSuccess: () => showToast({ type: 'amber', text: 'Two-step login is off' }),
      onError: (err) => {
        if (isVerifyNeeded(err)) return; // the code dialog is open; try again after it
        showToast({ type: 'vermillion', text: 'Could not turn off two-step login' });
      },
    });
  };

  const handleNewCodes = () => {
    regenerate.mutate(undefined, {
      onSuccess: (r) => { setCodesSaved(false); setNewCodes(r.backupCodes); },
      onError: (err) => {
        if (isVerifyNeeded(err)) return;
        showToast({ type: 'vermillion', text: 'Could not make new backup codes' });
      },
    });
  };

  const graceEnds = status.data?.graceEndsAt ? formatDate(status.data.graceEndsAt) : null;

  return (
    <>
      <SettingsRow
        eyebrow="Security"
        title="Two-step login"
        description="When you sign in, DifAi also asks for a code from an authenticator app on your phone."
      >
        {status.isPending && (
          <div className="fm-status-sub">Checking two-step login…</div>
        )}

        {status.isError && (
          <ErrorState
            variant="inline"
            title="Couldn't load two-step login"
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
                <div className="fm-status-sub">Signing in with only your password or {otherSignIns()} account</div>
              </div>
            </div>
            {status.data.required && (
              <div role="alert" className="fm-required">
                <span className="fm-error-mark" aria-hidden>!</span>
                <div>
                  {status.data.state === 'setup_required' ? (
                    <>
                      <strong>Admin features are waiting for two-step login.</strong>{' '}
                      <span>Set it up to use them again. Your other work is not affected.</span>
                    </>
                  ) : (
                    <>
                      <strong>Admin accounts need two-step login{graceEnds ? `. Set it up by ${graceEnds}` : ''}.</strong>{' '}
                      <span>After that date, admin features stop until it is set up.</span>
                    </>
                  )}
                </div>
              </div>
            )}
            <p>
              You will need an authenticator app on your phone, such as Google
              Authenticator or Microsoft Authenticator. It takes about a minute.
            </p>
            <div className="fm-set-actions">
              <button type="button" className="btn btn-primary" onClick={() => setEnrollOpen(true)}>
                Set up two-step login
              </button>
            </div>
          </>
        )}

        {status.data && status.data.enrolled && (
          <>
            <div className="fm-status-line">
              <span className="fm-status-mark" aria-hidden><Icon name="check" size={16} /></span>
              <div>
                <div className="fm-status-title">Two-step login is on</div>
                <div className="fm-status-sub">
                  {status.data.enrolledAt ? `Set up ${formatDate(status.data.enrolledAt)}` : 'Set up'}
                  {typeof status.data.backupCodesLeft === 'number' ? ` · ${status.data.backupCodesLeft} backup code${status.data.backupCodesLeft === 1 ? '' : 's'} left` : ''}
                </div>
              </div>
            </div>
            <div className="fm-set-actions">
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleNewCodes}
                disabled={regenerate.isPending}
                title="Makes 8 new backup codes. The old ones stop working."
              >
                {regenerate.isPending ? 'Making codes…' : 'New backup codes'}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={handleDisable}
                disabled={disableMfa.isPending}
              >
                {disableMfa.isPending ? 'Turning off…' : 'Turn off'}
              </button>
            </div>
          </>
        )}
      </SettingsRow>

      <MfaEnrollmentModal open={enrollOpen} onClose={() => setEnrollOpen(false)} />
      <Modal
        open={!!newCodes}
        onClose={() => { if (codesSaved) setNewCodes(null); }}
        eyebrow="TWO-STEP LOGIN"
        title="Your new backup codes"
        description="Your old backup codes no longer work. These are shown only once, so save them somewhere safe."
        width={520}
      >
        {newCodes && (
          <BackupStep codes={newCodes} acked={codesSaved} setAcked={setCodesSaved} onDone={() => setNewCodes(null)} />
        )}
      </Modal>
    </>
  );
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-IN', {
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
  const qc = useQueryClient();
  const navigate = useNavigate();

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

      {/* WhatsApp set-up tips (nurture v2): consent 'whatsapp_updates' v1 ---- */}
      <SettingsRow
        eyebrow="WhatsApp"
        title="WhatsApp set-up tips"
        description="Your choice is saved in the consent history below. You can change it here at any time."
      >
        <WhatsAppTipsSetting />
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
        description={`Asks to delete your account: you are signed out and can’t sign in again, and after the waiting period your account and personal data are erased. To cancel before then, write to ${OPERATOR.email}.`}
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
              You choose the waiting period on the next screen (30 days unless
              you change it).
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
            // The account is now deactivated: every later request is refused
            // (401 account_inactive). Sign out here and say why, instead of
            // letting the next request bounce to "turned off by your firm".
            qc.clear();
            useAuthStore.getState().clear();
            navigate('/auth?reason=account_deleted', { replace: true });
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
            <td><span className="fm-cell-title">{consentLabel(r.consentType)}</span></td>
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
          Deletion scheduled for <strong>{dateStr}</strong>. <span>To cancel, write to {OPERATOR.email} before then.</span>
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
            once downloaded. Deletion requests have a waiting period, so one
            made by mistake can be cancelled: write to {OPERATOR.email}.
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
