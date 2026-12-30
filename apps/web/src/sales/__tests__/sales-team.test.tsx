/** DifAi Sales dashboard (/sales, build-docs/features/sales-team.md): routing,
 *  sign-in with the two-step code, Today, the lead chat, the after-meeting
 *  form, the Accept pop-up, manager-only tabs and the phone layout.
 *  The API is mocked at the app's api helper (no network). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SalesAlert } from '@lexdraft/types';
import { assignedAlert, lead, me, meeting, thread, today } from './fixtures';

const h = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() },
  ui: {
    showToast: () => undefined, mfaGate: null as null | 'setup' | 'verify', setMfaGate: () => undefined,
    setForceMfaEnrollment: () => undefined, theme: 'light', setTheme: () => undefined, toggleTheme: () => undefined,
  },
  auth: { user: null as Record<string, unknown> | null, token: null as string | null, actAs: null, setSession: () => undefined, clear: () => undefined },
}));
vi.mock('@/lib/api', () => ({ api: h.api, apiClient: { defaults: { baseURL: '' } } }));
vi.mock('@/store/ui', () => {
  const useUIStore = (sel: (s: typeof h.ui) => unknown) => sel(h.ui);
  useUIStore.getState = () => h.ui;
  return { useUIStore };
});
// zustand serves its initial state to a server render, so the stores are plain objects here.
vi.mock('@/store/auth', () => {
  const useAuthStore = (sel: (s: typeof h.auth) => unknown) => sel(h.auth);
  useAuthStore.getState = () => h.auth;
  return { useAuthStore };
});
// The real Modal renders through a portal, which a static render cannot do.
vi.mock('@/components/Modal', () => ({
  Modal: ({ title, eyebrow, description, children, footer, onSubmit }: {
    title: string; eyebrow?: string; description?: string; children: ReactNode; footer?: ReactNode; onSubmit?: () => void;
  }) => (
    <div role="dialog" aria-label={title}>
      {eyebrow && <div>{eyebrow}</div>}
      <h2>{title}</h2>
      {description && <p>{description}</p>}
      {onSubmit ? <form>{children}{footer}</form> : <>{children}{footer}</>}
    </div>
  ),
}));

import { gateFor, salesTeamKeys } from '../api';
import { salesRedirect, tabActive, tabsFor, canOpenSales } from '../routing';
import { SalesApp } from '../SalesApp';
import { SalesShell, SalesTabs } from '../SalesShell';
import { loginStep, salesSignIn, SalesLoginView } from '../views/SalesLoginView';
import { TodayList, sortToday } from '../views/TodayView';
import { LeadPage } from '../views/LeadView';
import { BlockedBox, Bubbles, chatOrder } from '../components/ChatPanel';
import { OutcomeForm } from '../components/OutcomeSheet';
import { AssignmentDialog, acceptAssignment } from '../components/AssignmentPopup';
import { revealPhone, sendWithCheck } from '../queries';
import { telHref } from '../format';
import { blankOutcome, outcomeInput, validateOutcome, type OutcomeDraft } from '../outcome';
import { handleSalesEvent, needsAck, parseSse } from '../stream';
import { appPathFromUrl } from '@/hooks/useNativePush';

const client = (seed: Array<[readonly unknown[], unknown]> = []) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  for (const [k, v] of seed) qc.setQueryData(k, v);
  return qc;
};
const render = (ui: ReactNode, { at = '/sales', qc = client() }: { at?: string; qc?: QueryClient } = {}) =>
  renderToStaticMarkup(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[at]}>{ui}</MemoryRouter></QueryClientProvider>);

const signIn = (user: Record<string, unknown> | null) => { h.auth.user = user; h.auth.token = user ? 'tok' : null; };

beforeEach(() => {
  for (const f of Object.values(h.api)) f.mockReset();
  h.ui.mfaGate = null;
  signIn(null);
});

// ---------------------------------------------------------------------------
describe('routing', () => {
  it('a sales account opening /app, /admin, /onboarding or / goes to /sales', () => {
    for (const p of ['/app/dashboard', '/app', '/admin', '/admin/sales', '/onboarding', '/', '/auth', '/finish-profile']) {
      expect(salesRedirect(p, { salesRole: 'rep' }), p).toBe('/sales');
    }
    expect(salesRedirect('/app/cases', { salesRole: 'manager' })).toBe('/sales');
  });

  it('stays put inside /sales, on the legal pages, and for everyone else', () => {
    expect(salesRedirect('/sales', { salesRole: 'rep' })).toBeNull();
    expect(salesRedirect('/sales/leads/l1', { salesRole: 'rep' })).toBeNull();
    expect(salesRedirect('/privacy', { salesRole: 'rep' })).toBeNull();
    expect(salesRedirect('/app/dashboard', {})).toBeNull();
    expect(salesRedirect('/app/dashboard', null)).toBeNull();
    // Not a prefix match on "/salesforce".
    expect(salesRedirect('/salesforce', { salesRole: 'rep' })).toBe('/sales');
  });

  it('App.tsx sends sales staff away before the terms, AI consent and onboarding gates', () => {
    const app = readFileSync(resolve(__dirname, '../../App.tsx'), 'utf8');
    const at = app.indexOf('salesRedirect(location.pathname, user)');
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(app.indexOf('if (isPublic) {'));
    expect(at).toBeLessThan(app.indexOf('if (user.needsTermsAcceptance'));
    expect(at).toBeLessThan(app.indexOf("location.pathname.startsWith('/onboarding')"));
    expect(app).toMatch(/import\('@\/sales\/SalesApp'\)/); // lazy chunk
  });

  it('nginx serves the app shell for /sales deep links', () => {
    const nginx = readFileSync(resolve(__dirname, '../../../nginx.conf'), 'utf8');
    expect(nginx).toMatch(/location ~ \^\/\([^)]*\bsales\b[^)]*\)\(\/\|\$\)/);
  });

  it('a signed-in user without sales access sees a clear "no sales access" page', () => {
    signIn({ id: 'u-adv', name: 'Adv', email: 'adv@x.test', role: 'Solo Advocate' });
    const html = render(<SalesApp />, { at: '/sales' });
    expect(html).toContain('No sales access');
    expect(html).toContain('not on the DifAi sales team');
    expect(html).toContain('Sign in with a sales account');
    expect(canOpenSales({ isSuperadmin: true })).toBe(true);
    expect(canOpenSales({ salesRole: 'rep' }, true)).toBe(false); // impersonating
  });

  it('signed out, /sales goes to the sales sign-in', () => {
    const html = render(<SalesApp />, { at: '/sales/login' });
    expect(html).toContain('DifAi Sales');
    expect(html).toContain('aria-label="Sign in to DifAi Sales"');
  });

  it('a phone alert tap may open a /sales page (and nothing off-site)', () => {
    expect(appPathFromUrl('/sales/leads/l1')).toBe('/sales/leads/l1');
    expect(appPathFromUrl('/sales')).toBe('/sales');
    expect(appPathFromUrl('/salesforce')).toBeNull();
    expect(appPathFromUrl('/sales//evil.example')).toBeNull();
  });

  it('API refusals map to the right screen', () => {
    const e = (status: number, code?: string) => ({ response: { status, data: { code } } });
    expect(gateFor(e(401))).toBe('sign_in');
    expect(gateFor(e(403, 'mfa_setup_required'))).toBe('mfa_setup');
    expect(gateFor(e(403, 'mfa_verification_required'))).toBe('mfa_verify');
    expect(gateFor(e(403, 'sales_access_required'))).toBe('no_access');
    expect(gateFor(e(500))).toBeNull();
  });
});

// ---------------------------------------------------------------------------
describe('sign-in', () => {
  it('posts email + password to /auth/sales/sign-in', async () => {
    h.api.post.mockResolvedValueOnce({ mfaRequired: true, challengeId: 'c1', expiresAt: '2026-12-30T05:00:00Z' });
    const r = await salesSignIn({ email: 'priya@difai.test', password: 'Secret#123' });
    expect(h.api.post).toHaveBeenCalledWith('/auth/sales/sign-in', { email: 'priya@difai.test', password: 'Secret#123' });
    expect(loginStep(r)).toBe('code');
  });

  it('a fresh staff account goes to the authenticator set-up; others to the dashboard', () => {
    const user = { id: 'u', name: 'P', email: 'p@x', role: 'Sales' } as never;
    expect(loginStep({ user, token: 't', mustEnrollMfa: true })).toBe('setup');
    expect(loginStep({ user, token: 't', mustEnrollMfa: true, mfaSetupRequired: true })).toBe('setup');
    expect(loginStep({ user, token: 't' })).toBe('done');
  });

  it('shows email and password, with the email filled in from the set-password link', () => {
    const html = render(<SalesLoginView />, { at: '/sales/login?email=priya%40difai.test&set=1' });
    expect(html).toContain('type="email"');
    expect(html).toContain('value="priya@difai.test"');
    expect(html).toContain('type="password"');
    expect(html).toContain('Password set. Sign in to continue.');
  });

  it('after the password, the two-step code step', () => {
    const html = render(<SalesLoginView initialChallenge={{ challengeId: 'c1', expiresAt: new Date(Date.now() + 300_000).toISOString() }} />, { at: '/sales/login' });
    expect(html).toContain('Enter the code from your authenticator app');
    expect(html).toContain('autoComplete="one-time-code"');
  });

  it('a staff session without two-step login gets the set-up screen, not the dashboard', () => {
    signIn({ id: 'u-rep', name: 'Priya', email: 'p@x', role: 'Sales', salesRole: 'rep' });
    h.ui.mfaGate = 'setup';
    const html = render(<SalesApp />, { at: '/sales' });
    expect(html).toContain('Set up two-step login');
    expect(html).not.toContain('sl-tabs');
  });
});

// ---------------------------------------------------------------------------
describe('Today', () => {
  const html = render(<TodayList today={today()} me={me()} onOutcome={() => undefined} />);

  it('lists the day in time order with the counts on top', () => {
    expect(sortToday(today().items).map((i) => i.leadId)).toEqual(['l3', 'l4', 'l1', 'l2']);
    expect(html.indexOf('Advocate Suresh')).toBeLessThan(html.indexOf('Advocate Divya'));
    expect(html.indexOf('Advocate Divya')).toBeLessThan(html.indexOf('Advocate Ramesh'));
    expect(html.indexOf('Advocate Ramesh')).toBeLessThan(html.indexOf('Advocate Lakshmi'));
    expect(html).toContain('<b>1</b><span>Meetings</span>');
    expect(html).toContain('<span>Overdue</span>');
  });

  it('marks overdue rows and shows the masked number only', () => {
    expect(html).toContain('data-overdue="true"');
    expect(html).toContain('sl-pill sl-pill-ink">Overdue');
    expect(html).toContain('+91 97•••••300');
    expect(html).not.toMatch(/\+91 9\d{9}/);
  });

  it('each row has Call, WhatsApp and Open; a new deal has Accept', () => {
    expect((html.match(/> Call</g) ?? []).length).toBe(3);
    expect(html).toContain('href="/sales/leads/l3?tab=chat"');
    expect(html).toContain('href="/sales/leads/l3"');
    expect(html).toContain('>Accept</button>');
    expect(html).toContain('Map</a>');
  });

  it('Call reveals the number (logged by the API) and dials it', async () => {
    h.api.post.mockResolvedValueOnce({ phone: '+91 98765 43210' });
    const phone = await revealPhone('l1');
    expect(h.api.post).toHaveBeenCalledWith('/sales/leads/l1/reveal-phone');
    expect(telHref(phone)).toBe('tel:+919876543210');
  });
});

// ---------------------------------------------------------------------------
describe('lead page and chat', () => {
  const seeded = () => client([
    [salesTeamKeys.thread('l1'), thread()],
    [salesTeamKeys.templates, [{ key: 'demo_confirm', name: 'Demo confirmation', body: 'Your demo is booked, {{name}}.' }]],
  ]);

  it('shows the header, the chat bubbles oldest first and the composer', () => {
    const html = render(<LeadPage lead={lead()} me={me()} initialTab="chat" />, { at: '/sales/leads/l1', qc: seeded() });
    expect(html).toContain('Advocate Ramesh');
    expect(html).toContain('+91 98•••••210');
    expect(html).toContain('Reveal and call');
    expect(html).toContain('data-dir="IN"');
    expect(html).toContain('data-dir="OUT"');
    expect(html.indexOf('Hi, I booked a demo.')).toBeLessThan(html.indexOf('Hello Ramesh'));
    expect(html).toContain('Demo confirmation');
    expect(html).toContain('only approved templates can go out');
    expect(chatOrder(thread().messages).map((m) => m.id)).toEqual(['w1', 'w2']);
  });

  it('a pending deal shows Accept and Return', () => {
    const html = render(<LeadPage lead={lead({ acceptedAt: null, acceptDueAt: '2026-12-30T05:00:00Z' })} me={me()} />, { qc: seeded() });
    expect(html).toContain('New deal for you.');
    expect(html).toContain('>Accept</button>');
    expect(html).toContain('>Return</button>');
  });

  it('a blocked message (24-hour rule) is not sent: the reason shows with the by-hand way', async () => {
    h.api.post.mockResolvedValueOnce({ body: 'Hi', missing: [], windowOpen: false, blocked: 'They have not written in 24 hours. Use a template.', sendMode: 'live' });
    const r = await sendWithCheck('l1', { text: 'Hi' });
    expect(h.api.post).toHaveBeenCalledTimes(1);
    expect(h.api.post).toHaveBeenCalledWith('/sales/leads/l1/messages/preview', { text: 'Hi' });
    expect(r).toEqual({ status: 'blocked', reason: 'They have not written in 24 hours. Use a template.', body: 'Hi' });
    const html = render(<BlockedBox result={r as Extract<typeof r, { status: 'blocked' }>} leadId="l1" templateKey={null} onDone={() => undefined} />);
    expect(html).toContain('Use a template.');
    expect(html).toContain('Open in WhatsApp');
    expect(html).toContain('Mark as sent');
  });

  it('an allowed message goes to /messages after the check', async () => {
    h.api.post
      .mockResolvedValueOnce({ body: 'Hi', missing: [], windowOpen: true, blocked: null, sendMode: 'live' })
      .mockResolvedValueOnce({ status: 'SENT' });
    expect(await sendWithCheck('l1', { templateKey: 'demo_confirm' })).toEqual({ status: 'sent' });
    expect(h.api.post).toHaveBeenLastCalledWith('/sales/leads/l1/messages', { templateKey: 'demo_confirm' });
  });

  it('an empty thread asks to start with a template', () => {
    expect(renderToStaticMarkup(<Bubbles messages={[]} />)).toContain('No messages yet');
  });

  it('a meeting without its form opens the form', () => {
    // Static render: the effect does not run, so check the trigger it uses.
    const html = render(<LeadPage lead={lead({ meetings: [meeting({ outcomeMissing: true })] })} me={me()} initialTab="meetings" />, { qc: seeded() });
    expect(html).toContain('Fill the meeting form');
  });
});

// ---------------------------------------------------------------------------
describe('after-meeting form', () => {
  const fill = (over: Partial<OutcomeDraft> = {}): OutcomeDraft => ({
    ...blankOutcome({ mode: 'VISIT' }), held: 'held', interest: 'HOT', nextStep: 'Send the price', nextStepAt: '2099-01-05T11:00',
    advocates: '2', juniors: '1', clerks: '0', objection: 'price', consentAsked: 'yes', consentGiven: 'yes', ...over,
  });

  it('every required field is checked', () => {
    const e = validateOutcome(blankOutcome({ mode: 'VISIT' }));
    expect(Object.keys(e).sort()).toEqual(['consentAsked', 'held', 'interest', 'nextStep', 'nextStepAt', 'objection', 'officeSize'].sort());
    expect(outcomeInput(blankOutcome({ mode: 'VISIT' }))).toBeNull();
  });

  it('the next-step date is needed unless the deal closes with this form', () => {
    expect(validateOutcome(fill({ nextStepAt: '' })).nextStepAt).toBeTruthy();
    expect(validateOutcome(fill({ nextStepAt: '2020-01-01T10:00' })).nextStepAt).toMatch(/future/);
    expect(validateOutcome(fill({ nextStepAt: '', stage: 'WON' })).nextStepAt).toBeUndefined();
    expect(validateOutcome(fill({ nextStepAt: '', stage: 'LOST', lostReason: 'Too costly' })).nextStepAt).toBeUndefined();
    expect(validateOutcome(fill({ stage: 'LOST' })).lostReason).toBeTruthy();
    expect(outcomeInput(fill({ nextStepAt: '', stage: 'WON' }))?.outcome.nextStepAt).toBeNull();
  });

  it('consent: asked needs an answer; not asked means not given', () => {
    expect(validateOutcome(fill({ consentGiven: '' })).consentGiven).toBeTruthy();
    const body = outcomeInput(fill({ consentAsked: 'no', consentGiven: '' }))!;
    expect(body.outcome.consentAsked).toBe(false);
    expect(body.outcome.consentGiven).toBe(false);
  });

  it('office size must be whole numbers; a reschedule needs the new time', () => {
    expect(validateOutcome(fill({ advocates: '-1' })).officeSize).toBeTruthy();
    expect(validateOutcome(fill({ juniors: '1.5' })).officeSize).toBeTruthy();
    expect(validateOutcome(fill({ held: 'rescheduled' })).rescheduleTo).toBeTruthy();
    expect(outcomeInput(fill({ held: 'rescheduled', rescheduleTo: '2099-01-06T10:00' }))?.rescheduleTo).toMatch(/^2099-01-06/);
  });

  it('builds the contract body, optional fields only when filled', () => {
    const body = outcomeInput(fill({ trialRequested: 'yes', courts: ['high_court'], stage: 'DEMO_DONE' }))!;
    expect(body.stage).toBe('DEMO_DONE');
    expect(body.outcome).toMatchObject({
      held: 'held', mode: 'VISIT', interest: 'HOT', nextStep: 'Send the price', officeSize: { advocates: 2, juniors: 1, clerks: 0 },
      objection: 'price', consentAsked: true, consentGiven: true, trialRequested: true, courts: ['high_court'],
    });
    expect(body.outcome).not.toHaveProperty('paid');
    expect(body.outcome).not.toHaveProperty('notes');
  });

  it('required questions come first, the rest under "More details"', () => {
    const html = render(<OutcomeForm meeting={meeting()} me={me()} draft={blankOutcome({ mode: 'VISIT' })} setDraft={() => undefined} errors={validateOutcome(blankOutcome({ mode: 'VISIT' }))} />);
    const more = html.indexOf('More details');
    for (const q of ['Did the meeting happen?', 'Interest', 'Next step', 'Office size', 'Main objection', 'WhatsApp tips']) {
      expect(html.indexOf(q), q).toBeGreaterThan(-1);
      expect(html.indexOf(q), q).toBeLessThan(more);
    }
    expect(html.indexOf('Practice area')).toBeGreaterThan(more);
    expect(html).toContain('<option value="price">Price</option>');
    expect(html).toContain('Write the next step.');
  });
});

// ---------------------------------------------------------------------------
describe('assignment pop-up', () => {
  it('shows the new deal with Accept, Open and Return', () => {
    const html = render(<AssignmentDialog alert={assignedAlert()} busy={false} error={null} onAccept={() => undefined} onOpen={() => undefined} onReturn={() => undefined} onLater={() => undefined} />);
    expect(html).toContain('Advocate Divya');
    expect(html).not.toContain('New deal: New lead');
    expect(html).not.toContain('New lead for you:');
    expect(html).toContain('Coimbatore · booked a demo');
    expect(html).toContain('>Accept</button>');
    expect(html).toContain('>Open</button>');
    expect(html).toContain('>Return</button>');
  });

  it('Accept calls the accept endpoint and marks the alert read', async () => {
    h.api.post.mockResolvedValue(undefined);
    await acceptAssignment(assignedAlert());
    expect(h.api.post).toHaveBeenNthCalledWith(1, '/sales/leads/l4/accept');
    expect(h.api.post).toHaveBeenNthCalledWith(2, '/sales/notifications/n1/read');
  });

  it('a live alert lands in the bell list, and only assignments wait for Accept', () => {
    const qc = client([[salesTeamKeys.notifications, []]]);
    const seen: SalesAlert[] = [];
    handleSalesEvent(qc, { type: 'alert', alert: assignedAlert() }, { onAlert: (a) => seen.push(a) });
    expect(seen.map((a) => a.id)).toEqual(['n1']);
    expect(qc.getQueryData<SalesAlert[]>(salesTeamKeys.notifications)?.map((a) => a.id)).toEqual(['n1']);
    expect(needsAck(assignedAlert())).toBe(true);
    expect(needsAck(assignedAlert({ kind: 'meeting_soon', ackRequired: false }))).toBe(false);
    expect(needsAck(assignedAlert({ ackedAt: '2026-12-30T04:31:00Z' }))).toBe(false);
  });

  it('reads server-sent events split across chunks', () => {
    const a = parseSse(': ping\n\ndata: {"type":"lead.updated","leadId":"l1"}\n\ndata: {"type":"mess');
    expect(a.events).toEqual([{ type: 'lead.updated', leadId: 'l1' }]);
    const b = parseSse(`${a.rest}age.created","leadId":"l1","messageId":"w3"}\n\n`);
    expect(b.events).toEqual([{ type: 'message.created', leadId: 'l1', messageId: 'w3' }]);
    expect(b.rest).toBe('');
  });
});

// ---------------------------------------------------------------------------
describe('roles and layout', () => {
  it('reps do not get the manager tabs', () => {
    expect(tabsFor('rep').map((t) => t.label)).toEqual(['Today', 'Deals', 'Calendar', 'Chat', 'Me']);
    expect(tabsFor('manager').map((t) => t.label)).toEqual(['Today', 'Deals', 'Calendar', 'Chat', 'Missed', 'Team']);
    expect(tabActive(tabsFor('rep')[2]!, '/sales/meetings')).toBe(true);
    expect(tabsFor('owner').map((t) => t.label)).toContain('Team');
    const rep = render(<SalesTabs me={me('rep')} pathname="/sales" />);
    expect(rep).not.toContain('Missed');
    expect(rep).not.toContain('/sales/team');
    const mgr = render(<SalesTabs me={me('manager')} pathname="/sales/missed" />);
    expect(mgr).toContain('aria-current="page" href="/sales/missed"');
  });

  it('phone layout: bottom tab bar, header with the bell, side nav for wide screens', () => {
    signIn({ id: 'u-rep', name: 'Priya', email: 'priya@difai.test', role: 'Sales', salesRole: 'rep' });
    const html = render(
      <Routes><Route path="/sales" element={<SalesShell me={me('rep')} />}><Route index element={<p>today page</p>} /></Route></Routes>,
      { qc: client([[salesTeamKeys.notifications, []]]) },
    );
    expect(html).toContain('<nav class="sl-tabs" aria-label="Sales">');
    expect(html).toContain('<a aria-current="page" href="/sales">');
    expect(html).toContain('aria-label="Alerts"');
    expect(html).toContain('class="sl-side"');
    expect(html).toContain('today page');
    expect(html).toContain('Available for new deals');
    expect(html).not.toContain('Missed');
  });

  it('the CSS is phone first: fixed bottom tabs, side nav from 900px, 44px targets, 16px inputs', () => {
    const css = readFileSync(resolve(__dirname, '../sales-team.css'), 'utf8');
    expect(css).toMatch(/\.sl-tabs \{[^}]*position: fixed;[^}]*bottom: 0;/);
    expect(css).toMatch(/@media \(min-width: 900px\) \{[^@]*\.sl-tabs \{ display: none; \}/);
    expect(css).toMatch(/\.sl-app \.btn \{ min-height: 44px; \}/);
    expect(css).toMatch(/font-size: 16px/);
    expect(css).not.toMatch(/#[0-9a-f]{3,6}\b/i); // tokens only
  });
});
