/** Admin polish 2026-12-29: a rule's on/off switch is named after the rule;
 *  the test-mode note on the WhatsApp templates page points down the page. */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import type { AutomationRule } from '@lexdraft/types';

vi.mock('@/store/ui', () => ({ useUIStore: (sel: (s: { showToast: () => void }) => unknown) => sel({ showToast: () => undefined }) }));
vi.mock('@/components/ConfirmDialog', () => ({ useConfirm: () => async () => false }));
vi.mock('../../sales-queries', async (orig) => ({
  ...(await orig<typeof import('../../sales-queries')>()),
  useSalesSettings: () => ({ data: { sendMode: 'simulated' } }),
  useNotifications: () => ({ data: [] }),
}));

import { RuleSwitch } from '../RuleCanvas';
import { SalesHeader } from '../SalesHeader';

const render = (ui: ReactNode, path = '/admin/sales') => renderToStaticMarkup(
  <MemoryRouter initialEntries={[path]}><QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider></MemoryRouter>,
);

describe('RuleSwitch', () => {
  it('names the rule in the accessible label', () => {
    const rule = { id: 'r1', name: 'No reply in 2 days', active: false } as unknown as AutomationRule;
    const html = render(<RuleSwitch rule={rule} dirty={false} />);
    expect(html).toContain('aria-label="Switch on No reply in 2 days"');
    expect(html).not.toContain('Rule on or off');
  });
});

describe('test-mode note', () => {
  it('elsewhere: points to the WhatsApp templates page', () => {
    const html = render(<SalesHeader title="Leads" />, '/admin/sales/leads');
    expect(html).toContain('href="/admin/sales/templates"');
    expect(html).toContain('on the <a');
  });
  it('on the WhatsApp templates page: points below, no link to the same page', () => {
    const html = render(<SalesHeader title="WhatsApp templates" />, '/admin/sales/templates');
    expect(html).toContain('href="#tpl-settings-title"');
    expect(html).toContain('below.');
    expect(html).not.toContain('href="/admin/sales/templates"');
  });
});
