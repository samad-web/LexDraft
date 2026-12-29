/** Admin UX review 2026-12-29: the audit log reads in plain English, shows
 *  firm / user names instead of ids, and the payload as "Key: value" lines
 *  collapsed by default. */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { AuditLogEntry } from '@lexdraft/types';
import { auditActionLabel, auditPayloadLines, auditPayloadSummary, auditTargetLabel } from '../audit-format';

const state = vi.hoisted(() => ({ entries: [] as AuditLogEntry[] }));
vi.mock('../../queries', () => ({ useAuditLog: () => ({ data: state.entries, isLoading: false }) }));

import { AuditLogView } from '../AuditLogView';

describe('auditActionLabel', () => {
  it.each([
    ['firm.complimentary.grant', 'Free account given'],
    ['firm.complimentary_granted', 'Free account given'],
    ['user.impersonate.start', 'Signed in as user'],
    ['user.mfa.reset', 'Two-step login reset'],
    ['sales.flow.stop', 'WhatsApp flow switched off'],
    ['case.create', 'Case added'],
    ['case.pipeline.node.delete', 'Case pipeline node deleted'],
    ['firm.notes_added', 'Firm: notes added'],
    ['reboot', 'Reboot'],
  ])('%s → %s', (key, label) => {
    expect(auditActionLabel(key)).toBe(label);
  });

  it('target types read as words', () => {
    expect(auditTargetLabel('template')).toBe('Document template');
    expect(auditTargetLabel('matter_brief')).toBe('Matter brief');
  });
});

describe('auditPayloadLines', () => {
  it('turns JSON into "Key: value" lines, nested keys flattened, ids last', () => {
    const lines = auditPayloadLines({ userId: 'u-1', mode: 'new', credits: 100000, plan: { tier: 'Advocate', endsAt: null }, paid: false, tags: ['a', 'b'] });
    expect(lines).toEqual([
      { key: 'Mode', value: 'new' },
      { key: 'Credits', value: '1,00,000' },
      { key: 'Plan › Tier', value: 'Advocate' },
      { key: 'Plan › Ends at', value: '-' },
      { key: 'Paid', value: 'No' },
      { key: 'Tags', value: 'a, b' },
      { key: 'User ID', value: 'u-1' },
    ]);
  });

  it('empty or missing payload has no lines; summary is a short preview', () => {
    expect(auditPayloadLines(null)).toEqual([]);
    expect(auditPayloadSummary({ firm: 'Nair & Associates', reason: 'Demo', days: 30, extra: 1 })).toBe('Firm: Nair & Associates · Reason: Demo · Days: 30');
  });
});

describe('AuditLogView', () => {
  it('shows names, a plain label and collapsed details (no raw JSON, no id)', () => {
    state.entries = [{
      id: 'a1', actorUserId: 'me', actorEmail: 'owner@difai.test', actorName: 'Owner Review',
      action: 'firm.complimentary.grant', targetType: 'firm', targetId: '306bf575-0000-4000-8000-000000000000',
      targetName: 'Nair & Associates', payload: { mode: 'new', credits: 100000 }, createdAt: '2026-12-29T14:58:00Z',
    } as AuditLogEntry];
    const html = renderToStaticMarkup(<AuditLogView />);
    expect(html).toContain('Free account given');
    expect(html).toContain('Nair &amp; Associates');
    expect(html).toContain('Owner Review');
    expect(html).toContain('29 Dec 2026, 8:28 pm');
    expect(html).toContain('<details class="audit-details">');
    expect(html).not.toContain('<details class="audit-details" open');
    expect(html).not.toContain('306bf575');
    expect(html).not.toContain('{&quot;mode');
  });

  it('a deleted target says so instead of showing its id', () => {
    state.entries = [{
      id: 'a2', actorUserId: '', actorEmail: '', action: 'user.delete', targetType: 'user',
      targetId: '529b8a38-0000-4000-8000-000000000000', targetName: null, payload: null, createdAt: '2026-12-29T14:58:00Z',
    } as AuditLogEntry];
    const html = renderToStaticMarkup(<AuditLogView />);
    expect(html).toContain('User (no longer exists)');
    expect(html).toContain('DifAi (automatic)');
  });
});
