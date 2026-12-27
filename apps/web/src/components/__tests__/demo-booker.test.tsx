import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { DemoBooker } from '../demo/DemoBooker';

// Owner 2026-12-27: the demo page should look like DifAi, laid out like the
// NUSI form ("this is how it should be").

const render = (meet: boolean) => {
  const qc = new QueryClient();
  qc.setQueryData(['demo', 'slots'], {
    minutes: 45, timeZone: 'Asia/Kolkata',
    days: [
      { date: '2027-01-04', slots: ['2027-01-04T06:30:00.000Z', '2027-01-04T10:30:00.000Z'] },
      { date: '2027-01-05', slots: ['2027-01-05T06:30:00.000Z'] },
    ],
  });
  return renderToStaticMarkup(createElement(QueryClientProvider, { client: qc },
    createElement(DemoBooker, { minutes: 45, meet, onUnavailable: vi.fn() })));
};

describe('DemoBooker', () => {
  it('has the NUSI fields in order, a day strip, and books only after the number is verified', () => {
    const html = render(false);
    const order = ['Your name', 'City', 'Phone / WhatsApp', 'Email', 'How many people in your practice?',
      'I am an advocate enrolled with a Bar Council', 'What is the purpose of the call?', 'When should we call you?'];
    const at = order.map((t) => html.indexOf(t));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(html).toContain('Just me');
    expect(html).toContain('2–5 people');
    expect(html).toContain('6 or more');
    expect(html).toContain('0 / 10 words minimum');
    expect(html).toMatch(/MON<\/span><strong>04 Jan/);
    expect(html).toMatch(/TUE<\/span><strong>05 Jan/);
    expect(html).toContain('All times are IST · 45-minute call');
    expect(html).toContain('Book a call with us');
    expect(html).toContain('Verify your number to book');
    expect(html).toMatch(/<button type="submit" class="db-cta" disabled=""/);
    expect(html).toContain('>Verify<');
  });
  it('says Google Meet when the calendar is connected', () => {
    expect(render(true)).toContain('45-minute Google Meet call');
  });
});
