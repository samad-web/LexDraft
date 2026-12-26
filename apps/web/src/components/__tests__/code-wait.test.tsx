import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CODE_DELAY_NOTE, CodeSentTo, CodeWait } from '../CodeWait';
import { TermsAgree } from '../TermsConsent';

// Sign-up code screen (owner 2026-12-22): slow WhatsApp codes, resend, expiry.
// Owner 2026-12-23: no countdown on the page (the WhatsApp message gives the
// time), Start and Google stay off until Terms is ticked, Google sign-ups
// have no password.

const src = (p: string) => readFileSync(resolve(__dirname, '../..', p), 'utf8');
const render = (expiresInSec: number, sentSecAgo: number, resending = false) => renderToStaticMarkup(createElement(CodeWait, {
  expiresAt: new Date(Date.now() + expiresInSec * 1000).toISOString(),
  resendAfterSeconds: 30, sentAt: Date.now() - sentSecAgo * 1000, onResend: () => undefined, resending,
}));

describe('CodeWait', () => {
  it('waiting: says codes can take 2–3 minutes, defers to the WhatsApp message’s time, Resend waits for the server’s seconds', () => {
    const html = render(600, 0);
    expect(html).toContain(CODE_DELAY_NOTE);
    expect(CODE_DELAY_NOTE).toBe('WhatsApp codes can take 2–3 minutes to arrive.');
    expect(html).toContain('Use it within the time given in the WhatsApp message.');
    expect(html).not.toMatch(/\d+:\d\d/);
    expect(html).toMatch(/disabled="">Resend code in (30|29)s</);
  });

  it('after resendAfterSeconds: Resend code is enabled', () => {
    const html = render(500, 31);
    expect(html).toContain('>Resend code<');
    expect(html).not.toContain('disabled=""');
  });

  it('expired: says so and offers Resend at once (not only "request a new one")', () => {
    const html = render(-1, 5);
    expect(html).toContain('This code has expired. Send a new one.');
    expect(html).toContain('>Resend code<');
    expect(html).not.toContain('disabled=""');
    expect(html).not.toContain(CODE_DELAY_NOTE);
  });

  it('while a new code is being sent the button says so', () => {
    expect(render(500, 40, true)).toContain('disabled="">Sending…<');
  });
});

describe('every sign-up code screen uses it', () => {
  it('AuthView (main /auth?signup=1 form, email + Google) and GoogleWhatsAppVerify (/signup, invite, co-counsel)', () => {
    const auth = src('views/AuthView.tsx');
    expect(auth).toContain('<CodeWait');
    expect(auth).toContain('onResend={resendSignupCode}');
    expect(auth).toContain('resendAfterSeconds={suChallenge.resendAfterSeconds}');
    const g = src('components/GoogleWhatsAppVerify.tsx');
    expect(g).toContain('<CodeWait');
    expect(g).toContain('resendAfterSeconds: r.resendAfterSeconds');
  });
});

describe('Create account with the Terms box unticked', () => {
  it('Start stays off until the box is ticked; the hint shows and the box can be focused', () => {
    const auth = src('views/AuthView.tsx');
    expect(auth).toContain('disabled={suSending || !agreedTerms}');
    expect(auth).not.toContain('<div className="auth-foot">');
    expect(auth).toContain('Tick the Terms box to continue');
    expect(auth).toContain('<TermsAgree id="su-terms"');
    expect(auth).toContain("termsHint && !agreedTerms ? 'auth-terms-hint'");
    // Google's form still needs Terms before the account is made.
    expect(auth).toContain('|| !agreedTerms) return;');
    expect(renderToStaticMarkup(createElement(TermsAgree, { checked: false, onChange: () => undefined, id: 'su-terms' }))).toContain('id="su-terms"');
  });
});

describe('Google sign-up asks no password', () => {
  it('the password field is hidden for a Google sign-up and none is sent', () => {
    const auth = src('views/AuthView.tsx');
    expect(auth).toContain('{!googleSignup && (<>');
    expect(auth).toContain("(!googleSignup && suProblems.password)");
    expect(auth).toContain("{ signupToken: v.signupToken, name: suName.trim(), role: 'solo'");
    const signup = src('views/SignupView.tsx');
    expect(signup).not.toContain('NewPasswordFields');
    expect(signup).not.toContain('password:');
  });
});

describe('Sign up with Google opens Google on both cards (owner 2026-12-25)', () => {
  it('both cards render the real Google button, no stand-in or redirect link', () => {
    const auth = src('views/AuthView.tsx');
    expect(auth).toContain('<GoogleButton onCredential={handleGoogleCredential} text="signup_with"');
    expect(auth).toContain('<GoogleButton onCredential={(c) => handleGoogleCredential(c, true)} text="signup_with"');
    expect(auth).toContain("const fromSignup = asSignup || tab === 'signup';");
    expect(auth).not.toContain('auth-google-off');
    expect(auth).not.toContain('startGoogleSignup');
    expect(auth).not.toContain('agreedTerms ? (');
    expect(auth).toContain('Add your WhatsApp number and tick the Terms box.');
  });
});

describe('Code screen says when WhatsApp could not deliver (owner 2026-12-25)', () => {
  it('both code screens pass the challenge id, and CodeWait shows the note on failed', () => {
    expect(src('views/AuthView.tsx')).toContain('challengeId={suChallenge.challengeId}');
    expect(src('components/GoogleWhatsAppVerify.tsx')).toContain('challengeId={challenge.id}');
    const cw = src('components/CodeWait.tsx');
    expect(cw).toContain('/auth/phone-code/${challengeId}/delivery');
    expect(cw).toContain("delivery === 'failed' ?");
    expect(cw).toContain('WhatsApp could not deliver the code to this number.');
  });
});

describe('the code also goes by email (owner 2026-12-26)', () => {
  const wait = (extra: Record<string, unknown>) => renderToStaticMarkup(createElement(CodeWait, {
    expiresAt: new Date(Date.now() + 600_000).toISOString(), resendAfterSeconds: 30, sentAt: Date.now(),
    onResend: () => undefined, resending: false, ...extra,
  }));
  const sent = (extra: Record<string, unknown>) => renderToStaticMarkup(createElement(CodeSentTo, { phone: '+919876543210', ...extra }));

  it('both sent: names the number and the email, either code works', () => {
    expect(sent({ emailedTo: 's****@gmail.com' })).toContain('and by email to <strong class="mono">s****@gmail.com</strong>. Either code works.');
    expect(wait({ emailedTo: 's****@gmail.com' })).toContain('The email code usually arrives sooner (check Spam too).');
  });

  it('WhatsApp refused the number: says the code went by email only', () => {
    expect(sent({ emailedTo: 's****@gmail.com', whatsappSent: false })).toContain('WhatsApp could not take this number, so we emailed a 6-digit code to');
    const html = wait({ emailedTo: 's****@gmail.com', whatsappSent: false });
    expect(html).toContain('The email can take a minute to arrive. Check your Spam folder too.');
    expect(html).not.toContain(CODE_DELAY_NOTE);
  });

  it('no email sent: the old WhatsApp-only text', () => {
    expect(sent({})).toBe('Enter the 6-digit code we sent on WhatsApp to <strong class="mono">+919876543210</strong>.');
    expect(wait({})).not.toContain('email');
  });
});
