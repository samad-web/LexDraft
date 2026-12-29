/** "Test on my phone" (services/sales/flow-test.ts): the dialog before a test starts. */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import type { WaFlow } from '@lexdraft/types';

vi.mock('@/store/ui', () => ({ useUIStore: (sel: (s: { showToast: () => void }) => unknown) => sel({ showToast: () => undefined }) }));
vi.mock('@/components/Modal', () => ({
  Modal: ({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) => (
    <div role="dialog" aria-label={title}><h2>{title}</h2><form>{children}{footer}</form></div>
  ),
}));

import { FlowTestDialog } from '../FlowTestDialog';

const flow = { id: '00000000-0000-4000-8000-000000000001', name: 'v2 Demo missed', active: false } as unknown as WaFlow;
const html = renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><FlowTestDialog flow={flow} onClose={() => undefined} /></QueryClientProvider>);

describe('flow test dialog', () => {
  it('names the flow and says the messages are real and waits are skipped', () => {
    expect(html).toContain('Test on my phone: v2 Demo missed');
    expect(html).toContain('real WhatsApp messages');
    expect(html).toContain('Waits are skipped');
  });

  it('the start button stays off until the own-number box is ticked', () => {
    expect(html).toContain('This is my own number. Record my yes to WhatsApp tips for it.');
    expect(html).toMatch(/<button type="submit" class="btn btn-primary" disabled="">Start the test<\/button>/);
  });

  it('offers the branch choices, each defaulting to the lead as it is', () => {
    for (const label of ['Office', 'Came from', 'Interested in', 'Demo', 'Drafts']) expect(html).toContain(`>${label}<`);
    expect(html).toContain('>Meta ads (Instagram / Facebook)</option>');
    expect(html).toContain('>A draft after paying</option>');
    expect(html.match(/<option value="0" selected="">As the lead is<\/option>/g)?.length).toBe(5);
  });

  it('warns that Stop promotions is real', () => {
    expect(html).toContain('Tapping “Stop promotions” really stops tips for this number.');
  });
});
