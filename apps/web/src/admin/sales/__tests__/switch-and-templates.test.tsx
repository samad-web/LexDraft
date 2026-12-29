/** Admin UX review 2026-12-29: an on/off control says its state and its
 *  action apart; the WhatsApp templates page can be searched and filtered,
 *  and its cards start collapsed. */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import type { SalesTemplate } from '@lexdraft/types';

vi.mock('@/store/ui', () => ({ useUIStore: (sel: (s: { showToast: () => void }) => unknown) => sel({ showToast: () => undefined }) }));
vi.mock('@/components/ConfirmDialog', () => ({ useConfirm: () => async () => false }));

import { OnOffSwitch } from '../OnOffSwitch';
import { Switch } from '../editors';
import { filterTemplates, templateCategory, templatePreview, EMPTY_TEMPLATE_FILTER } from '../template-filter';
import { TemplateCard } from '../../views/sales/SalesTemplatesView';

const render = (ui: ReactNode) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

describe('OnOffSwitch', () => {
  it('off: shows "Off", aria-checked false, label says the action', () => {
    const html = render(<OnOffSwitch on={false} name="Sign-up flow" onToggle={() => undefined} />);
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="false"');
    expect(html).toContain('aria-label="Switch on Sign-up flow"');
    expect(html).toContain('>Off<');
  });

  it('on: shows "On", aria-checked true, label "Switch off …"', () => {
    const html = render(<OnOffSwitch on name="Sign-up flow" onToggle={() => undefined} />);
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('aria-label="Switch off Sign-up flow"');
    expect(html).toContain('>On<');
    expect(html).toContain('onoff is-on');
  });

  it('custom state words and a fixed label (Free launch: Open / Locked)', () => {
    const html = render(<OnOffSwitch on={false} onText="Open" offText="Locked" label="Open Drafting for free accounts" onToggle={() => undefined} />);
    expect(html).toContain('>Locked<');
    expect(html).toContain('aria-label="Open Drafting for free accounts"');
  });

  it('the shared sales Switch uses it (flows, rules, flow editor)', () => {
    const html = render(<Switch on={false} name="Day 0 rule" onToggle={() => undefined} />);
    expect(html).toContain('aria-label="Switch on Day 0 rule"');
    expect(html).not.toContain('btn btn-sm');
  });
});

const tpl = (id: string, extra: Partial<SalesTemplate> = {}): SalesTemplate => ({
  id, key: `key_${id}`, name: `Template ${id}`, body: `Hi {{name}}\n\nSecond line ${id}`, wasiTemplate: null, active: true, updatedAt: '2026-12-29T14:58:00Z', ...extra,
});
const list: SalesTemplate[] = [
  tpl('a', { name: 'Demo call reminder', key: 'demo_reminder', category: 'UTILITY', approvalStatus: 'approved' }),
  tpl('b', { name: 'Day 0 · came from a Meta ad', key: 'open_meta_v2', wasiTemplate: 'difai_open_meta_v2', category: 'MARKETING', approvalStatus: 'not_submitted' }),
  tpl('c', { name: 'Old welcome', key: 'welcome', active: false, category: null }),
];
const ids = (xs: SalesTemplate[]) => xs.map((t) => t.id);

describe('filterTemplates', () => {
  it('no filter: everything', () => {
    expect(ids(filterTemplates(list, EMPTY_TEMPLATE_FILTER, undefined))).toEqual(['a', 'b', 'c']);
  });
  it('search matches name, key, message and Wasi name, every word, any case', () => {
    expect(ids(filterTemplates(list, { ...EMPTY_TEMPLATE_FILTER, q: 'META' }, undefined))).toEqual(['b']);
    expect(ids(filterTemplates(list, { ...EMPTY_TEMPLATE_FILTER, q: 'demo_rem' }, undefined))).toEqual(['a']);
    expect(ids(filterTemplates(list, { ...EMPTY_TEMPLATE_FILTER, q: 'old WELCOME' }, undefined))).toEqual(['c']);
    expect(ids(filterTemplates(list, { ...EMPTY_TEMPLATE_FILTER, q: 'difai_open' }, undefined))).toEqual(['b']);
    expect(ids(filterTemplates(list, { ...EMPTY_TEMPLATE_FILTER, q: 'nothing like this' }, undefined))).toEqual([]);
  });
  it('category: no category counts as Marketing', () => {
    expect(templateCategory(list[2]!)).toBe('MARKETING');
    expect(ids(filterTemplates(list, { ...EMPTY_TEMPLATE_FILTER, category: 'MARKETING' }, undefined))).toEqual(['b', 'c']);
    expect(ids(filterTemplates(list, { ...EMPTY_TEMPLATE_FILTER, category: 'UTILITY' }, undefined))).toEqual(['a']);
  });
  it('status: on / off and Meta approval', () => {
    expect(ids(filterTemplates(list, { ...EMPTY_TEMPLATE_FILTER, status: 'off' }, undefined))).toEqual(['c']);
    expect(ids(filterTemplates(list, { ...EMPTY_TEMPLATE_FILTER, status: 'on' }, undefined))).toEqual(['a', 'b']);
    expect(ids(filterTemplates(list, { ...EMPTY_TEMPLATE_FILTER, status: 'approved' }, undefined))).toEqual(['a']);
    expect(ids(filterTemplates(list, { ...EMPTY_TEMPLATE_FILTER, status: 'not_submitted', category: 'MARKETING' }, undefined))).toEqual(['b', 'c']);
  });
  it('preview is the first non-empty line', () => {
    expect(templatePreview('\n  Hi {{name}}  \nmore')).toBe('Hi {{name}}');
  });
});

describe('TemplateCard', () => {
  const noop = () => undefined;
  it('collapsed: first line only, "Show message", every action still there', () => {
    const html = render(<TemplateCard template={list[1]!} wasi={undefined} open={false} onToggle={noop} onTest={noop} onEdit={noop} />);
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('Show message');
    expect(html).toContain('Hi {{name}}');
    expect(html).not.toContain('Second line b');
    expect(html).toContain('>Send test<');
    expect(html).toContain('>Edit<');
    expect(html).toContain('Submit for approval');
    expect(html).toContain('Marketing');
  });
  it('open: whole message, Wasi name and the change date in India time', () => {
    const html = render(<TemplateCard template={list[1]!} wasi={undefined} open onToggle={noop} onTest={noop} onEdit={noop} />);
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('Second line b');
    expect(html).toContain('Wasi template: difai_open_meta_v2');
    expect(html).toContain('Changed 29 Dec 2026, 8:28 pm');
  });
  it('an off template says so', () => {
    const html = render(<TemplateCard template={list[2]!} wasi={undefined} open={false} onToggle={noop} onTest={noop} onEdit={noop} />);
    expect(html).toContain('tpl-card is-off');
    expect(html).toContain('>Off<');
  });
});
