import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { isPublicPath } from '@/lib/public-paths';
import {
  ContactView, DeleteAccountView, LEGAL_DOCUMENT_TITLE, LEGAL_EFFECTIVE, LEGAL_PDF_PATH, LEGAL_VERSION, LegalDocumentView, OPERATOR,
  PrivacyPolicyView, RefundPolicyView, TermsView,
} from '../LegalView';

// build-docs/features/legal-pages.md — acceptance criteria 1–6.

const html = (C: () => JSX.Element) => renderToStaticMarkup(createElement(MemoryRouter, null, createElement(C)));
const text = (s: string) => s.replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;|&#\d+;/g, ' ');
const terms = html(TermsView);
const privacy = html(PrivacyPolicyView);
const combined = html(LegalDocumentView);
const web = (p: string) => readFileSync(resolve(__dirname, '../../..', p), 'utf8');

describe('legal pages', () => {
  it('AC1: /terms has Parts A, D, E and /privacy has Parts B, C', () => {
    for (const p of ['Part A: Terms of Service', 'Part D: Cookie and Device Permissions Notice', 'Part E: Subscription, Refund and Cancellation Policy']) expect(terms).toContain(p);
    for (const p of ['Part B: Privacy Policy', 'Part C: DPDP Act Notice, Consent and Your Rights']) expect(privacy).toContain(p);
  });

  it('AC2: no unfilled [placeholder] brackets on either page', () => {
    expect(text(terms)).not.toMatch(/\[[^\]]*\]/);
    expect(text(privacy)).not.toMatch(/\[[^\]]*\]/);
  });

  it('AC2: /terms makes no "free" offer (pricing v4)', () => {
    expect(text(terms)).not.toMatch(/(?<![-\w])free\b(?! right)/i);
  });

  it('AC3: both pages name the operator, GSTIN, address and contact email', () => {
    for (const page of [terms, privacy]) {
      expect(page).toContain(OPERATOR.gstin);
      expect(page).toContain(OPERATOR.form);
      expect(page).toContain('Zamin Pallavaram');
      expect(page).toContain(`mailto:${OPERATOR.email}`);
    }
  });

  it('AC3: privacy page publishes the Grievance Officer', () => {
    expect(privacy).toContain('id="grievance-officer"');
    expect(privacy).toContain(OPERATOR.grievanceOfficer);
  });

  // Owner 2026-12-29, on the advocate's advice: no person's name on the legal
  // pages; the operator is "Sirah Digital, a sole proprietorship" with its GSTIN,
  // and the Grievance Officer is a designation.
  it('no legal page names a person: operator is a sole proprietorship, Grievance Officer is a designation', () => {
    expect(OPERATOR.form).toBe('a sole proprietorship');
    expect(OPERATOR.grievanceOfficer).toBe('Grievance Officer, Sirah Digital');
    for (const C of [TermsView, PrivacyPolicyView, LegalDocumentView, RefundPolicyView, ContactView, DeleteAccountView]) {
      expect(html(C)).not.toMatch(/riyaz|riaz/i);
    }
    expect(web('src/lib/legal.ts')).not.toMatch(/riyaz|riaz/i);
    expect(web('src/views/LegalView.tsx')).not.toMatch(/riyaz|riaz/i);
    expect(html(ContactView)).toContain(`${OPERATOR.name}, ${OPERATOR.form}`);
  });

  it('AC4: privacy page names both AI providers', () => {
    expect(privacy).toContain('Anthropic');
    expect(privacy).toContain('OpenAI');
  });

  it('edge: device notice matches the shipped app (mic + camera disclosed, no false "no microphone")', () => {
    expect(terms).toContain('Microphone');
    expect(terms).toContain('Camera');
    expect(text(terms)).not.toMatch(/does not read[^.]*microphone/i);
  });

  it('AC5: /terms and /legal/terms are app routes and nginx serves them the SPA shell', () => {
    const app = web('src/App.tsx');
    expect(app).toContain('<Route path="/terms" element={<TermsView />} />');
    expect(app).toContain('<Route path="/legal/terms" element={<Navigate to="/terms" replace />} />');
    expect(isPublicPath('/terms')).toBe(true);
    expect(web('nginx.conf')).toMatch(/\|terms\|/);
  });

  it('/legal: one document with the full Terms then the full Privacy Policy, from the same text', () => {
    expect(combined).toContain(`<h1 class="heading-lg" style="margin:0;margin-bottom:24px">${LEGAL_DOCUMENT_TITLE}</h1>`);
    expect(combined).toContain(`Version ${LEGAL_VERSION} · Effective ${LEGAL_EFFECTIVE}`);
    expect(combined).toContain(`data-legal-version="${LEGAL_VERSION}"`);
    const order = ['id="terms"', 'Part A: Terms of Service', 'Part D: Cookie and Device Permissions Notice', 'Part E: Subscription, Refund and Cancellation Policy',
      'id="privacy"', 'Part B: Privacy Policy', 'Part C: DPDP Act Notice, Consent and Your Rights', 'id="grievance-officer"'];
    const at = order.map((s) => combined.lastIndexOf(s));
    expect(at.every((i) => i > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    // Every clause of both pages, word for word.
    const body = (page: string) => text(page.slice(page.indexOf('>', page.indexOf('id="part-')) + 1));
    const rest = text(combined);
    for (const page of [terms, privacy]) {
      const clauses = body(page).split(/\s{2,}/).map((s) => s.trim()).filter((s) => s.length > 40);
      for (const c of clauses) expect(rest).toContain(c);
    }
    expect(combined).toContain(OPERATOR.gstin);
    expect(combined).toContain('a sole proprietorship');
    expect(text(combined)).not.toMatch(/\[[^\]]*\]/);
    // Links between the parts stay inside the document (and the PDF).
    expect(combined).toContain('href="#part-d"');
    expect(combined).not.toContain('href="/terms#part-d"');
    expect(combined).toContain(`href="${LEGAL_PDF_PATH}"`);
    expect(privacy).toContain('href="/terms#part-d"');
  });

  it('/legal is a public route with its own shell, and nginx serves the PDF as a file', () => {
    const app = web('src/App.tsx');
    expect(app).toContain('<Route path="/legal" element={<LegalDocumentView />} />');
    const nginx = web('nginx.conf');
    expect(nginx).toMatch(/location ~ \^\/\(privacy\|terms\|[^)]*\blegal\b[^)]*\)\$/);
    const pdfAt = nginx.indexOf('location ~* ^/legal/[^/]+\\.pdf$');
    expect(pdfAt).toBeGreaterThan(0);
    expect(pdfAt).toBeLessThan(nginx.indexOf('^/(app|admin'));
    expect(LEGAL_PDF_PATH).toBe('/legal/DifAi-Terms-and-Privacy.pdf');
  });

  it('/terms, /privacy and /contact link to the combined document and its PDF', () => {
    for (const page of [terms, privacy, html(ContactView)]) {
      expect(page).toContain('href="/legal"');
      expect(page).toContain(`href="${LEGAL_PDF_PATH}"`);
    }
  });

  it('AC6: landing, sign-up and settings link to /terms and /privacy', () => {
    expect(web('src/views/LandingView.tsx')).toContain("{ label: 'Terms', href: '/terms' }");
    // Sign-up forms link both documents through <TermsAgree> (terms-consent);
    // the sign-in card keeps its notice line.
    const auth = web('src/views/AuthView.tsx');
    expect(auth).toContain('<TermsAgree ');
    expect(auth.match(/href="\/terms"/g)?.length).toBe(1);
    expect(auth.match(/href="\/privacy"/g)?.length).toBe(1);
    const settings = web('src/views/SettingsView.tsx');
    expect(settings).toContain('<a href="/terms">Terms of Service</a>');
    expect(settings).not.toContain('/legal/terms');
  });
});
