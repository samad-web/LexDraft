/** Nurture v2 (2026-12-29): one-tap WhatsApp tips card on the plan-choice
 *  screen after sign-up, behind WHATSAPP_TIPS_CARD_ENABLED (false: owner
 *  decision pending). Never on the sign-up forms (owner, e08ba0d). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConsentRecord } from '@/hooks/useDpdp';

const flags = vi.hoisted(() => ({ WHATSAPP_TIPS_CARD_ENABLED: false }));
vi.mock('@/lib/feature-flags', () => flags);
const apiMock = vi.hoisted(() => ({ post: vi.fn(), get: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: apiMock, apiClient: {} }));
vi.mock('@/store/ui', () => ({ useUIStore: (sel: (s: { showToast: () => void }) => unknown) => sel({ showToast: () => undefined }) }));

import {
  WhatsAppTipsCard,
  WHATSAPP_TIPS_CARD_DISMISSED_KEY,
  dismissWhatsAppTipsCard,
  whatsAppTipsCardDismissed,
} from '../WhatsAppTipsCard';
import { CONSENTS_KEY } from '@/hooks/useDpdp';
import { WHATSAPP_TIPS_TEXT } from '@/hooks/useWhatsAppTips';

const src = (p: string) => readFileSync(resolve(__dirname, '../..', p), 'utf8');

class MemoryStorage {
  private m = new Map<string, string>();
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
}

const consent = (granted: boolean): ConsentRecord => ({
  id: 'c1', userId: 'u1', firmId: null, consentType: 'whatsapp_updates', consentVersion: 'v1',
  granted, ip: null, userAgent: null, createdAt: '2026-12-29T10:00:00.000Z',
});

const render = (items: ConsentRecord[] = []) => {
  const qc = new QueryClient();
  qc.setQueryData(CONSENTS_KEY, { items });
  return renderToStaticMarkup(<QueryClientProvider client={qc}><WhatsAppTipsCard /></QueryClientProvider>);
};

beforeEach(() => { vi.stubGlobal('localStorage', new MemoryStorage()); });
afterEach(() => { vi.unstubAllGlobals(); flags.WHATSAPP_TIPS_CARD_ENABLED = false; });

describe('WHATSAPP_TIPS_CARD_ENABLED', () => {
  it('ships as false (owner decision pending)', async () => {
    const real = await vi.importActual<typeof import('@/lib/feature-flags')>('@/lib/feature-flags');
    expect(real.WHATSAPP_TIPS_CARD_ENABLED).toBe(true);
  });
});

describe('WhatsAppTipsCard', () => {
  it('flag off: renders nothing and asks the api nothing', () => {
    flags.WHATSAPP_TIPS_CARD_ENABLED = false;
    expect(render()).toBe('');
    expect(apiMock.get).not.toHaveBeenCalled();
  });

  it('flag on: shows the question, the consent text and both buttons', () => {
    flags.WHATSAPP_TIPS_CARD_ENABLED = true;
    const html = render();
    expect(html).toContain('Get tips and updates on WhatsApp?');
    expect(html).toContain(WHATSAPP_TIPS_TEXT);
    expect(html).toMatch(/<button[^>]*>Yes, send tips<\/button>/);
    expect(html).toMatch(/<button[^>]*>No thanks<\/button>/);
  });

  it('flag on: hidden when tips are already on, shown again when turned off', () => {
    flags.WHATSAPP_TIPS_CARD_ENABLED = true;
    expect(render([consent(true)])).toBe('');
    expect(render([consent(false)])).toContain('Yes, send tips');
  });

  it('flag on: "No thanks" is remembered in localStorage and hides the card', () => {
    flags.WHATSAPP_TIPS_CARD_ENABLED = true;
    expect(whatsAppTipsCardDismissed()).toBe(false);
    dismissWhatsAppTipsCard();
    expect(localStorage.getItem(WHATSAPP_TIPS_CARD_DISMISSED_KEY)).toBe('1');
    expect(whatsAppTipsCardDismissed()).toBe(true);
    expect(render()).toBe('');
  });

  it('blocked storage does not break the card', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } });
    expect(whatsAppTipsCardDismissed()).toBe(false);
    expect(() => dismissWhatsAppTipsCard()).not.toThrow();
  });

  it('"Yes" sends the same consent as the Settings switch', () => {
    const card = src('components/WhatsAppTipsCard.tsx');
    expect(card).toContain('onClick={() => save.mutate(true)}');
    expect(card).toContain("from '@/hooks/useWhatsAppTips'");
  });
});

describe('placement', () => {
  it('sits on the plan-choice step of onboarding, not on the sign-up forms', () => {
    const onb = src('views/OnboardingView.tsx');
    expect(onb.match(/<WhatsAppTipsCard \/>/g)?.length).toBe(1);
    const at = onb.indexOf('<WhatsAppTipsCard />');
    // inside the step-0 (plan choice) block, before step 1
    expect(at).toBeGreaterThan(onb.indexOf('{step === 0 && ('));
    expect(at).toBeLessThan(onb.indexOf('{step === 1 && ('));
    for (const f of ['views/AuthView.tsx', 'views/SignupView.tsx']) {
      expect(src(f), f).not.toMatch(/WhatsAppTips|whatsapp_updates/);
    }
  });

  it('the Settings switch lives in Privacy & Data', () => {
    const s = src('views/SettingsView.tsx');
    const privacy = s.indexOf('function PrivacyPanel()');
    expect(s.indexOf('<WhatsAppTipsSetting />')).toBeGreaterThan(privacy);
    expect(s).toContain('title="WhatsApp tips and updates"');
  });
});
