import type { SalesTemplate } from '@lexdraft/types';
import { metaApproval, type MetaApproval } from './describe';

// Search and filters for the WhatsApp templates page (admin UX review
// 2026-12-29: the page was ~11,800 px of cards with no way to find one).

export type TemplateCategoryFilter = '' | 'MARKETING' | 'UTILITY';
export type TemplateStatusFilter = '' | 'on' | 'off' | MetaApproval;

export interface TemplateFilter {
  q: string;
  category: TemplateCategoryFilter;
  status: TemplateStatusFilter;
}

export const EMPTY_TEMPLATE_FILTER: TemplateFilter = { q: '', category: '', status: '' };

/** Older rows have no category: the API treats them as MARKETING. */
export const templateCategory = (t: SalesTemplate): 'MARKETING' | 'UTILITY' => (t.category === 'UTILITY' ? 'UTILITY' : 'MARKETING');

export const CATEGORY_LABEL: Record<'MARKETING' | 'UTILITY', string> = {
  MARKETING: 'Marketing',
  UTILITY: 'Utility',
};

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');

/** Templates that match the search (name, key, message, Wasi name) and both filters. */
export function filterTemplates(
  templates: SalesTemplate[],
  f: TemplateFilter,
  wasi: Array<{ name: string; status: string }> | undefined,
): SalesTemplate[] {
  const words = norm(f.q.trim()).split(/\s+/).filter(Boolean);
  return templates.filter((t) => {
    if (f.category && templateCategory(t) !== f.category) return false;
    if (f.status === 'on' && !t.active) return false;
    if (f.status === 'off' && t.active) return false;
    if (f.status && f.status !== 'on' && f.status !== 'off' && metaApproval(t, wasi) !== f.status) return false;
    if (words.length === 0) return true;
    const hay = norm([t.name, t.key, t.body, t.wasiTemplate ?? '', t.footer ?? ''].join(' '));
    return words.every((w) => hay.includes(w));
  });
}

/** First non-empty line of the message, for the collapsed card. */
export function templatePreview(body: string): string {
  return body.split('\n').map((l) => l.trim()).find(Boolean) ?? '';
}
