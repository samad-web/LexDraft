import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { DemoBooker } from '../demo/DemoBooker';
import { todayIst } from '@/lib/demo-booking';

// Owner 2026-12-27: the demo page should look like DifAi, not Google's box.

describe('DemoBooker', () => {
  it('shows the brand panel and marks only the days with free times', () => {
    const today = todayIst();
    const qc = new QueryClient();
    qc.setQueryData(['demo', 'slots'], {
      minutes: 45, timeZone: 'Asia/Kolkata',
      days: [{ date: today, slots: [new Date(Date.now() + 5 * 3600_000).toISOString()] }],
    });
    const html = renderToStaticMarkup(createElement(QueryClientProvider, { client: qc },
      createElement(DemoBooker, { minutes: 45, onUnavailable: vi.fn() })));
    expect(html).toContain('See DifAi draft your next matter.');
    expect(html).toContain('45 min');
    expect(html).toContain('Google Meet');
    expect(html.match(/data-open=""/g)).toHaveLength(1);
    expect(html).toContain('Choose a time');
  });
});
