import { useState } from 'react';
import { WHATSAPP_TIPS_CARD_ENABLED } from '@/lib/feature-flags';
import { useSetWhatsAppTips, useWhatsAppTips, WHATSAPP_TIPS_TEXT } from '@/hooks/useWhatsAppTips';

/**
 * One-tap WhatsApp opt-in for the plan-choice screen AFTER sign-up (nurture v2).
 * Never on the sign-up forms (owner removed that box 2026-12-25, e08ba0d).
 * Rendered only while WHATSAPP_TIPS_CARD_ENABLED is true (off: owner decision pending).
 *
 * "Yes, send tips" records the same consent as the Settings switch;
 * "No thanks" hides the card in this browser for good.
 */

export const WHATSAPP_TIPS_CARD_DISMISSED_KEY = 'difai-whatsapp-tips-card-dismissed';

export function whatsAppTipsCardDismissed(): boolean {
  try {
    return localStorage.getItem(WHATSAPP_TIPS_CARD_DISMISSED_KEY) === '1';
  } catch {
    return false; // storage blocked: the card may show again, nothing else breaks
  }
}

export function dismissWhatsAppTipsCard(): void {
  try {
    localStorage.setItem(WHATSAPP_TIPS_CARD_DISMISSED_KEY, '1');
  } catch {
    /* storage blocked: hidden for this visit only */
  }
}

export function WhatsAppTipsCard() {
  if (!WHATSAPP_TIPS_CARD_ENABLED) return null;
  return <WhatsAppTipsCardBody />;
}

function WhatsAppTipsCardBody() {
  const [dismissed, setDismissed] = useState(whatsAppTipsCardDismissed);
  const tips = useWhatsAppTips();
  const save = useSetWhatsAppTips();

  // Already said yes (here or in Settings), said no, or the choice is still
  // loading: nothing to ask.
  if (dismissed || tips.isLoading || tips.data) return null;

  return (
    <section
      aria-labelledby="wa-tips-title"
      style={{ marginTop: 18, padding: '14px 16px', border: '1px solid var(--border-default)', borderRadius: 'var(--radius-md)', maxWidth: 680 }}
    >
      <h2 id="wa-tips-title" style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>Get 3 short set-up tips on WhatsApp?</h2>
      <p className="body-sm" style={{ margin: '6px 0 12px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>{WHATSAPP_TIPS_TEXT}</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-primary btn-sm" disabled={save.isPending} onClick={() => save.mutate(true)}>
          Yes, send tips
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={save.isPending}
          onClick={() => { dismissWhatsAppTipsCard(); setDismissed(true); }}
        >
          No thanks
        </button>
      </div>
    </section>
  );
}
