/**
 * Owner 2026-12-25: "after plan choosing straightly it should go to the
 * payment". The plan screen's button goes to payment; practice + ID details
 * are asked after payment on /finish-profile, saved to the same columns the
 * superadmin user details show.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OnboardingProfile } from '@lexdraft/types';
import { OnboardingView } from '../OnboardingView';

const store = new Map<string, string>();
beforeEach(() => {
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});
afterEach(() => { store.clear(); vi.unstubAllGlobals(); });

const src = (p: string) => readFileSync(resolve(__dirname, '../..', p), 'utf8');

function render(el: ReactNode, path = '/onboarding', profile?: OnboardingProfile, billing?: unknown) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } });
  if (profile) qc.setQueryData(['onboarding-profile'], profile);
  if (billing) qc.setQueryData(['billing'], billing);
  return renderToStaticMarkup(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[path]}>{el}</MemoryRouter></QueryClientProvider>);
}

describe('sign-up: plan -> payment', () => {
  it('the plan screen button goes to payment, with no practice or ID step before it', () => {
    store.set('difai-plan-pick', JSON.stringify({ plan: 'advocate', at: Date.now() }));
    const html = render(<OnboardingView />);
    expect(html).toContain('Continue to payment');
    expect(html).toContain('Step 1 of 3');
    expect(html).toContain('>Payment<');
    expect(html).toContain('Practice and ID details, after payment');
    expect(html).not.toContain('Upload your');
    expect(html).not.toContain('Primary court');
  });

  it('Chambers / Firm ask the firm name on the plan screen (the server needs it before payment)', () => {
    store.set('difai-plan-pick', JSON.stringify({ plan: 'chambers', at: Date.now() }));
    const html = render(<OnboardingView />);
    expect(html).toContain('id="onb-firm0"');
    // Chambers is called chambers, never "firm" (owner 2026-12-26).
    expect(html).toContain('Enter your chambers name');
    expect(html).toContain('Chambers name');
    expect(html).not.toContain('Firm name');
  });

  it('the plan call sends only plan, cycle, kind and firm / college', () => {
    const view = src('views/OnboardingView.tsx');
    const finish = view.slice(view.indexOf('const finish = () => {'), view.indexOf('const saveDetails'));
    expect(finish).not.toMatch(/idDocument|gstin|addressLine|primaryCourt|practiceAreas/);
    expect(view).toContain("if (step === 0) { finish(); return; } // plan -> payment (owner 2026-12-25)");
  });
});

describe('after payment: /finish-profile', () => {
  const base: OnboardingProfile = { accountType: 'advocate', hasIdDocument: false, complete: false, firm: 'Asha Rao (Solo)', city: 'Chennai' };

  it('shows the practice step first, with Skip to verification', () => {
    const html = render(<OnboardingView mode="profile" />, '/finish-profile', base);
    expect(html).toContain('Finish your profile');
    expect(html).toContain('Step 1 of 2');
    expect(html).toContain('Tell us about your practice');
    // Prefill runs in an effect (checked in the browser run); the code is wired:
    expect(src('views/OnboardingView.tsx')).toContain("setFirm(p.firm ?? '');");
    expect(html).toContain('Skip to verification');
    expect(html).not.toContain('Skip for now');
    expect(html).not.toContain('skip and finish later');
    // Skip never opens the app: it goes on to Verification (owner 2026-12-26).
    expect(src('views/OnboardingView.tsx')).toContain("onClick={() => { setStep(2); window.scrollTo({ top: 0 }); }} disabled={busy}>");
    expect(html).not.toContain('Continue to payment');
  });

  it('saves through POST /onboarding/profile and every route reaches it', () => {
    expect(src('hooks/useBilling.ts')).toContain("api.post<OnboardingProfile>('/onboarding/profile', body)");
    const app = src('App.tsx');
    expect(app).toContain("if (location.pathname === '/finish-profile') {");
    expect(app).toContain('<OnboardingView mode="profile" />');
    expect(app).toContain("'/finish-profile?from=payment'");
    expect(app).toContain('<FinishProfileBanner enabled={!actAs && !isAdminRoute} />');
    expect(src('views/BillingView.tsx')).toContain("navigate('/finish-profile', { replace: true })");
    expect(src('../nginx.conf')).toMatch(/\|finish-profile\|/);
  });
});

describe('Back button on every setup page (owner 2026-12-25)', () => {
  it('the plan page has Back to sign-in', () => {
    const html = render(<OnboardingView />);
    expect(html).toContain('Back to sign-in');
  });
  it('the payment page goes back to the plan; plan grid and payment edit go back where they came from', () => {
    const v = src('views/OnboardingView.tsx');
    expect(v).toContain('<BackButton onClick={onEdit} label="Back to plan" />');
    expect(v).toContain("label={changingPlan && prePicked ? 'Back' : editing && paymentPending ? 'Back to payment' : 'Back to sign-in'}");
    expect(v).toContain("void signOut().then(() => navigate('/auth', { replace: true }));");
    expect(v).toContain('<BackButton onClick={() => setStep(1)} disabled={busy} />');
  });
});

describe('superadmin sees everything from the profile step (owner 2026-12-25)', () => {
  it('Users page detail + CSV list the verification fields and can open the ID file', () => {
    const v = src('admin/views/UsersView.tsx');
    for (const row of ["['Profile', profileStatus(u)]", "['ID document',", "['ID number', u.idDocumentNumber ?? '']", "['ID file', u.hasIdDocument ? 'Uploaded' : '']", "['GSTIN', u.gstin ?? '']", "['Address', u.addressLine ?? '']", "['PIN code', u.pincode ?? '']", "['Primary court', u.primaryCourt ?? '']", "['Practice areas', u.practiceAreas ?? '']", "['Firm', u.firmName ?? '']"]) {
      expect(v).toContain(row);
    }
    expect(v).toContain('openIdDocument(detail.id)');
    expect(src('admin/api.ts')).toContain('/admin/users/${id}/id-document');
  });
});

describe('team plans open on Firm Overview after setup (owner 2026-12-26)', () => {
  it('Chambers / Firm go to /app/firm, Advocate to /app/dashboard, from every exit of setup', () => {
    const v = src('views/OnboardingView.tsx');
    expect(v).toContain("const home = current?.selectedPlan === 'chambers' || current?.selectedPlan === 'law_firm' ? '/app/firm' : '/app/dashboard';");
    expect(v).not.toContain("navigate('/app/dashboard'");
    expect(v.match(/navigate\(home, \{ replace: true \}\)/g)?.length).toBe(4);
    expect(v).toContain("navigate(r.checkoutError ? '/app/billing' : home, { replace: true });");
  });
  it('"Enter your chambers / firm name" jumps to the box under the plans', () => {
    const v = src('views/OnboardingView.tsx');
    expect(v).toContain("problem === nameProblem && step === 0 ?");
    expect(v).toContain("document.getElementById('onb-firm0')");
  });
});

describe('finish-profile follows the plan bought (owner 2026-12-26)', () => {
  const firmProfile: OnboardingProfile = { accountType: 'firm', hasIdDocument: false, complete: false, firm: 'Sayed & Co' };
  const billingFor = (selectedPlan: string) => ({ paymentsEnabled: true, current: { selectedPlan, subscribed: true, freePlan: false } });

  it('Chambers: plan named, team size fixed at 3, firm wording, 3 steps ending with Your team', () => {
    const html = render(<OnboardingView mode="profile" />, '/finish-profile', firmProfile, billingFor('chambers'));
    expect(html).toContain('Your Chambers plan is active, for up to 3 advocates.');
    expect(html).toContain('Tell us about your chambers');
    expect(html).toContain('Your chambers');
    expect(html).toContain('Chambers name');
    expect(html).toContain('your chambers, verification');
    expect(html).not.toMatch(/[Ff]irm name|about your firm|Your firm/);
    expect(html).toContain('Step 1 of 3');
    expect(html).toContain('Your team');
    expect(html).toContain('Invite up to 2 advocates');
    expect(html).toContain('value="Up to 3 advocates"');
    expect(html).not.toContain('people</option>');
    expect(html).toContain('<strong>Chambers plan</strong>');
  });

  it('Firm: up to 8 advocates, invite up to 7', () => {
    const html = render(<OnboardingView mode="profile" />, '/finish-profile', firmProfile, billingFor('law_firm'));
    expect(html).toContain('Your Firm plan is active, for up to 8 advocates.');
    expect(html).toContain('value="Up to 8 advocates"');
    expect(html).toContain('Invite up to 7 advocates');
    expect(html).toContain('Tell us about your firm');
    expect(html).toContain('Firm name');
  });

  it('Advocate: practice wording, two steps, no team size, no team step', () => {
    const base: OnboardingProfile = { accountType: 'advocate', hasIdDocument: false, complete: false };
    const html = render(<OnboardingView mode="profile" />, '/finish-profile', base, billingFor('advocate'));
    expect(html).toContain('Your Advocate plan is active, for one advocate.');
    expect(html).toContain('Tell us about your practice');
    expect(html).toContain('Step 1 of 2');
    expect(html).not.toContain('Team size');
    expect(html).not.toContain('Your team');
  });

  it('team plans save the team size from the plan, then go on to invite; the invite step uses the members invitations', () => {
    const v = src('views/OnboardingView.tsx');
    expect(v).toContain("const PLAN_TEAM_SIZE: Partial<Record<BillingPlanId, string>> = { chambers: '2-3', law_firm: '4-8' };");
    expect(v).toContain('if (teamPlan) { setStep(3); window.scrollTo({ top: 0 }); return; }');
    expect(v).toContain("{step === 3 && teamPlan && <InviteTeam plan={teamPlan} firm={firm.trim()} />}");
    expect(v).toContain("await create.mutateAsync({ email: r.email.trim(), role: r.role });");
    expect(v).toContain('Invite later');
  });
});

describe('Chambers is named chambers in the app too (owner 2026-12-26)', () => {
  it('the overview page is Chambers Overview on the Practice tier, Firm Overview on Firm', async () => {
    const { overviewLabel, visibleNavGroups } = await import('@/components/shell/nav-config');
    expect(overviewLabel('Practice')).toBe('Chambers Overview');
    expect(overviewLabel('Firm')).toBe('Firm Overview');
    const item = (plan: 'Practice' | 'Firm') => visibleNavGroups(['firm.dashboard.view'], plan).flatMap((g) => g.items).find((i) => i.id === 'firm');
    expect(item('Practice')?.label).toBe('Chambers Overview');
    expect(item('Firm')?.label).toBe('Firm Overview');
    expect(src('views/FirmDashboardView.tsx')).not.toContain('>Firm overview<');
  });
});

describe('verification: only GSTIN is optional (owner 2026-12-26)', () => {
  it('ID number, enrolment, ID upload, street, city, state and pincode block Save; GSTIN only when invalid', () => {
    const v = src('views/OnboardingView.tsx');
    const block = v.slice(v.indexOf('// Verification: everything is required except GSTIN'), v.indexOf('const toggleArea'));
    for (const msg of ["'Enter your enrolment number'", '`Upload your ${doc.label}`', "'Enter your street address'", "'Enter your city'", "'Choose your state'", "'Enter your 6-digit pincode'", "'Enter a valid GSTIN or leave it empty'"]) {
      expect(block).toContain(msg);
    }
    expect(block).toContain('docNumberProblem(doc.value, docNumber)');
    expect(block).toContain('gstin.trim() &&'); // empty GSTIN passes
    for (const label of ['"Enrolment number" required', '"Street address" required', '"City" required', '"State" required', '"Pincode" required', 'className="label required">Upload your']) {
      expect(v).toContain(label);
    }
    expect(v).not.toContain('Enrolment number (optional)');
    expect(v).toContain('label="GSTIN (optional)"');
  });
});
