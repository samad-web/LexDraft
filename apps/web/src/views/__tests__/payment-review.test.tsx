/**
 * Code review item 23: a payment whose amount does not match the order is held
 * for review on the server (billing state `paymentReview`). The screens the
 * buyer lands on after paying say so instead of spinning on "Confirming".
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAYMENT_REVIEW_MESSAGE } from '@/hooks/useBilling';
import { BillingView } from '../BillingView';
import { ConfirmingPayment, OnboardingView } from '../OnboardingView';

const store = new Map<string, string>();
beforeEach(() => {
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});
afterEach(() => { store.clear(); vi.unstubAllGlobals(); });

function render(el: ReactNode, path: string, billing?: unknown) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } });
  if (billing) qc.setQueryData(['billing'], billing);
  return renderToStaticMarkup(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[path]}>{el}</MemoryRouter></QueryClientProvider>);
}

const billing = (paymentReview: { at: string } | null) => ({
  plans: [], packs: [], paymentsEnabled: true, canManage: true, paymentReview,
  current: {
    planTier: 'Solo', planStatus: 'trial', freePlan: false, trialEndsAt: null, renewsAt: null, billingCycle: 'monthly',
    selectedPlan: 'advocate', subscribed: false, seats: 1, munshiSeats: 0,
  },
});
// The apostrophe in "We'll" is HTML-escaped in static markup.
const shown = (html: string) => html.replace(/&#x27;/g, "'").includes(PAYMENT_REVIEW_MESSAGE);

describe('payment held for review', () => {
  it('the message promises a fix within one working day', () => {
    expect(PAYMENT_REVIEW_MESSAGE).toBe("We received your payment and are checking it. We'll sort it out within one working day.");
  });

  it('sign-up, back from Razorpay: "checking it" instead of "Confirming your payment…"', () => {
    const held = render(<OnboardingView />, '/onboarding?checkout=paid', billing({ at: '2026-12-29T10:00:00.000Z' }));
    expect(shown(held)).toBe(true);
    expect(held).not.toContain('Confirming your payment');
    const normal = render(<OnboardingView />, '/onboarding?checkout=paid', billing(null));
    expect(normal).toContain('Confirming your payment');
    expect(shown(normal)).toBe(false);
  });

  it('ConfirmingPayment: the review state stops the wait', () => {
    expect(shown(render(<ConfirmingPayment underReview />, '/onboarding'))).toBe(true);
    expect(render(<ConfirmingPayment />, '/onboarding')).toContain('Confirming your payment');
  });

  it('Plan & billing, back from paying: the review notice replaces "update in a few seconds"', () => {
    const held = render(<BillingView />, '/app/billing?checkout=paid', billing({ at: '2026-12-29T10:00:00.000Z' }));
    expect(shown(held)).toBe(true);
    expect(held).not.toContain('update in a few seconds');
    const normal = render(<BillingView />, '/app/billing?checkout=paid', billing(null));
    expect(normal).toContain('update in a few seconds');
  });

  it('the Billing page stops polling once the payment is under review', () => {
    const src = readFileSync(resolve(__dirname, '..', 'BillingView.tsx'), 'utf8');
    expect(src).toContain('if (underReview) { setWaiting(false); return; }');
  });
});
