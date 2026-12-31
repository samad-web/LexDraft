import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import type { CaseNote } from '@lexdraft/types';

vi.mock('@/lib/api', () => ({ api: { get: vi.fn(), post: vi.fn() }, apiClient: { defaults: {} } }));

import { LeftBehindNotes } from '../LeftBehindNotes';

// Owner 2026-12-30: notes on no case left by a former member stay with the
// firm; firm admins see them on the Notes page and add them to a case.

function render(items: CaseNote[], enabled = true, locked?: string): string {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  qc.setQueryData(['notes-left-behind', ''], { items, ...(locked ? { locked } : {}) });
  return renderToStaticMarkup(createElement(QueryClientProvider, { client: qc }, createElement(LeftBehindNotes, { enabled })));
}

const NOTE = {
  id: 'n1', caseId: null, authorId: 'u1', authorName: 'Priya Raman', visibility: 'private', source: 'typed',
  title: 'Court 2', body: 'Witness list <pending>', createdAt: '2026-12-20T10:00:00Z', updatedAt: '2026-12-20T10:00:00Z',
} as unknown as CaseNote;

describe('LeftBehindNotes', () => {
  it('lists the note, who wrote it, and offers to add it to a case', () => {
    const html = render([NOTE]);
    expect(html).toContain('Notes left by former members');
    expect(html).toContain('Only firm admins see this.');
    expect(html).toContain('Court 2');
    expect(html).toContain('Priya Raman');
    expect(html).toContain('Add to a case');
    expect(html).toContain('Witness list &lt;pending&gt;'); // text, never markup
  });

  it('two-step login not done: one line and a button to do it, no notes', () => {
    const setup = render([], true, 'mfa_setup_required');
    expect(setup).toContain('shown to firm admins after two-step login');
    expect(setup).toContain('Set up two-step login');
    expect(render([], true, 'mfa_verification_required')).toContain('Enter the code');
    expect(render([], false, 'mfa_setup_required')).toBe('');
  });

  it('shows nothing when there are none, or for someone who is not a firm admin', () => {
    expect(render([])).toBe('');
    expect(render([NOTE], false)).toBe('');
  });

  it('the Notes page turns it on only for firm admins (admin.users)', () => {
    const src = readFileSync(join(__dirname, '../../../views/NotesView.tsx'), 'utf8');
    expect(src).toContain("const isFirmAdmin = useCan('admin.users');");
    expect(src).toContain('<LeftBehindNotes enabled={isFirmAdmin} />');
  });
  it('asks before adding (naming the case and co-counsel), hides Add with no signal, re-reads the list after a refusal', () => {
    const src = readFileSync(join(__dirname, '../LeftBehindNotes.tsx'), 'utf8');
    expect(src).toContain('Add this note to <strong>{picked.title}</strong>? Everyone on that case, including co-counsel, will see it.');
    expect(src).toContain('{!offline && picked && (');
    expect(src).toContain('{!offline && !picked && (');
    const hook = readFileSync(join(__dirname, '../../../hooks/useMyNotes.ts'), 'utf8');
    expect(hook).toMatch(/onSettled: \(note\) => \{\s+void qc\.invalidateQueries\(\{ queryKey: \['notes-left-behind'\] \}\)/);
    expect(hook).toContain('retry: false,');
  });
});
