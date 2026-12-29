import { describe, expect, it } from 'vitest';
import { consentLabel, otherSignIns } from '../SettingsView';

// iPhone check 2026-12-30: Settings showed "Ai Processing" / "Terms Privacy"
// (raw codes, title-cased) and said "password or Google" in the app that
// also has Sign in with Apple.
describe('Settings wording', () => {
  it('consent history uses proper names', () => {
    expect(consentLabel('ai_processing')).toBe('AI processing');
    expect(consentLabel('terms_privacy')).toBe('Terms and Privacy Policy');
    expect(consentLabel('whatsapp_updates')).toBe('WhatsApp updates');
    expect(consentLabel('some_new_type')).toBe('Some new type');
  });
  it('two-step wording names Apple only in the iPhone app', () => {
    expect(otherSignIns(true)).toBe('Google or Apple');
    expect(otherSignIns(false)).toBe('Google');
  });
});
