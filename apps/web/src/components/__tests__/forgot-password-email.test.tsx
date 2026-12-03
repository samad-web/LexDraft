/**
 * Forgot password by email link (forgot-password-email.md): the screen asks
 * for an email and sends a link (no WhatsApp code); the emailed link opens
 * the new-password form.
 */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { ForgotPassword } from '../ForgotPassword';

function render(el: ReactNode) {
  const qc = new QueryClient();
  return renderToStaticMarkup(<QueryClientProvider client={qc}><MemoryRouter>{el}</MemoryRouter></QueryClientProvider>);
}

describe('forgot password screen', () => {
  it('asks for the email and offers a link, never a WhatsApp code', () => {
    const html = render(<ForgotPassword email="asha@example.com" token={null} onBack={() => undefined} />);
    expect(html).toContain('We email you a link');
    expect(html).toContain('Send link');
    expect(html).toContain('value="asha@example.com"');
    expect(html).not.toMatch(/WhatsApp|6-digit/);
  });

  it('AC5: opened from the emailed link -> labelled new-password field + Save password, no email field', () => {
    const html = render(<ForgotPassword email="" token={'a'.repeat(43)} onBack={() => undefined} />);
    expect(html).toContain('aria-label="New password"');
    expect(html).toMatch(/autocomplete="new-password"/i);
    expect(html).toContain('Save password');
    expect(html).not.toContain('aria-label="Email"');
  });
});
