import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useNet } from '@/lib/connectivity';
import { isIOSApp } from '@/lib/google';
import { useSignOut } from '@/hooks/useAuth';
import { Wordmark } from '@/components/brand/Logo';

// Consent before AI features send data to third-party AI providers
// (App Store guideline 5.1.2(i); build-docs/features/ios-app.md). iPhone app
// only: shown once per account after the Terms screen, saved as a DPDP
// consent record ("ai_processing") so a reinstall or a second iPhone does not
// ask again. The providers listed here match Privacy Policy section 4.

export const AI_CONSENT_TYPE = 'ai_processing';
export const AI_CONSENT_VERSION = '1';

type ConsentRow = { consentType: string; consentVersion: string; granted: boolean; createdAt: string };

const localKey = (userId: string) => `difai.aiConsent.${userId}`;

/** True when this account has a granted ai_processing record for the current version. */
export function hasAiConsent(rows: ConsentRow[]): boolean {
  const latest = rows
    .filter((r) => r.consentType === AI_CONSENT_TYPE && r.consentVersion === AI_CONSENT_VERSION)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];
  return !!latest?.granted;
}

/** 'needed' shows the screen; 'ok' lets the app through; 'loading' waits. Off the iPhone app: always 'ok'. */
export function useAiConsentState(userId: string | undefined, skip: boolean): 'ok' | 'needed' | 'loading' {
  const ios = isIOSApp();
  const local = !!userId && ios && localStorage.getItem(localKey(userId)) === AI_CONSENT_VERSION;
  const enabled = ios && !!userId && !skip && !local;
  const offline = useNet((s) => s.status === 'offline');
  const openedRef = useRef(false);
  const q = useQuery({
    queryKey: ['ai-consent', userId],
    queryFn: () => api.get<{ items: ConsentRow[] }>('/me/dpdp/consents'),
    enabled,
    retry: 1,
    staleTime: Infinity,
  });
  if (!enabled) return 'ok';
  // No signal: no AI can run offline, so Court Mode opens; the question comes
  // once the answer is in. Once the app has opened, a background check never
  // swaps it for the loading screen (that would lose an open form or pad).
  if (!q.data && (offline || q.fetchStatus === 'paused')) { openedRef.current = true; return 'ok'; }
  if (q.isPending) return openedRef.current ? 'ok' : 'loading';
  if (q.data && hasAiConsent(q.data.items)) {
    localStorage.setItem(localKey(userId!), AI_CONSENT_VERSION);
    return 'ok';
  }
  return 'needed';
}

/** Shown instead of the iPhone app until the user agrees. Sign out is the other choice. */
export function AiConsentView({ userId }: { userId: string }) {
  const signOut = useSignOut();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const agree = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.post('/me/dpdp/consent', { consentType: AI_CONSENT_TYPE, consentVersion: AI_CONSENT_VERSION, granted: true });
      localStorage.setItem(localKey(userId), AI_CONSENT_VERSION);
      await qc.invalidateQueries({ queryKey: ['ai-consent', userId] });
    } catch (e) {
      setError((e as Error)?.message || 'Could not save your answer. Check your connection and try again.');
      setBusy(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-base)', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <main role="dialog" aria-modal="true" aria-labelledby="ai-consent-title" style={{ maxWidth: 520, width: '100%', border: '1px solid var(--border-subtle)', borderRadius: 12, padding: 24, background: 'var(--bg-surface, var(--bg-base))' }}>
        <div style={{ fontSize: 20, marginBottom: 16 }}><Wordmark /></div>
        <h1 id="ai-consent-title" className="heading-md" style={{ margin: '0 0 8px' }}>AI services in DifAi</h1>
        <p className="body-sm" style={{ color: 'var(--text-secondary)', lineHeight: 1.6, margin: '0 0 12px' }}>
          When you use an AI feature, DifAi sends what that feature needs (your instructions, the text or documents you
          choose, and the case details involved) to these AI providers, only to produce your result:
        </p>
        <ul className="body-sm" style={{ color: 'var(--text-secondary)', lineHeight: 1.6, margin: '0 0 12px', paddingLeft: 20 }}>
          <li><strong>Anthropic (Claude)</strong>, United States: drafting, research, case help and the other AI features.</li>
          <li><strong>OpenAI</strong>, United States: contract review.</li>
        </ul>
        <p className="body-sm" style={{ color: 'var(--text-secondary)', lineHeight: 1.6, margin: '0 0 4px' }}>
          They do not use it to train their models, and they delete it within 30 days. Nothing is sent until you use an
          AI feature. Details are in our{' '}
          <a href="https://difai.in/privacy" target="_blank" rel="noopener noreferrer" style={{ color: 'inherit', textDecoration: 'underline' }}>Privacy Policy</a>.
        </p>
        {error && <div role="alert" className="body-sm" style={{ marginTop: 12, color: 'var(--danger, var(--text-primary))' }}>{error}</div>}
        <div style={{ display: 'flex', gap: 12, marginTop: 20, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-primary btn-pill" disabled={busy} onClick={agree}>
            {busy ? 'Saving…' : 'Agree and continue'}
          </button>
          <button type="button" className="btn btn-pill" disabled={busy} onClick={() => signOut()}>
            Sign out
          </button>
        </div>
        <p className="body-xs" style={{ color: 'var(--text-tertiary)', lineHeight: 1.55, margin: '16px 0 0' }}>
          DifAi is built around these AI features, so you need to agree to use the app.
        </p>
      </main>
    </div>
  );
}
