import { afterEach, describe, expect, it, vi } from 'vitest';

// iPhone app: agree to the AI providers once per account (App Store 5.1.2(i)).
const env = vi.hoisted(() => ({ platform: 'web' }));
vi.mock('@capacitor/core', async (orig) => {
  const real = await orig<typeof import('@capacitor/core')>();
  return {
    ...real,
    Capacitor: { ...real.Capacitor, getPlatform: () => env.platform, isNativePlatform: () => env.platform !== 'web' },
  };
});

import { AI_CONSENT_TYPE, AI_CONSENT_VERSION, hasAiConsent } from '../../components/AiConsent';

afterEach(() => { env.platform = 'web'; });

const row = (granted: boolean, createdAt: string, consentVersion = AI_CONSENT_VERSION, consentType = AI_CONSENT_TYPE) =>
  ({ consentType, consentVersion, granted, createdAt });

describe('hasAiConsent', () => {
  it('no record: ask', () => expect(hasAiConsent([])).toBe(false));
  it('granted record for this version: done', () => expect(hasAiConsent([row(true, '2026-12-26T10:00:00Z')])).toBe(true));
  it('the latest record wins', () => {
    expect(hasAiConsent([row(true, '2026-12-26T10:00:00Z'), row(false, '2026-12-27T10:00:00Z')])).toBe(false);
    expect(hasAiConsent([row(false, '2026-12-26T10:00:00Z'), row(true, '2026-12-27T10:00:00Z')])).toBe(true);
  });
  it('an older version or another consent type does not count', () => {
    expect(hasAiConsent([row(true, '2026-12-26T10:00:00Z', '0')])).toBe(false);
    expect(hasAiConsent([row(true, '2026-12-26T10:00:00Z', AI_CONSENT_VERSION, 'terms_privacy')])).toBe(false);
  });
});
