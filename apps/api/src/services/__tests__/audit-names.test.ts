// Admin UX review 2026-12-29: the audit log shows firm / user / template
// names instead of `firm · 306bf575`.
import { describe, expect, it } from 'vitest';
import type { AuditLogEntry } from '@lexdraft/types';
import { applyAuditNames, auditIdsToResolve, salesAuditTargetType, savedName } from '../audit-names.service';

const F = '306bf575-0000-4000-8000-000000000001';
const U = '529b8a38-0000-4000-8000-000000000002';
const A = 'aaaaaaaa-0000-4000-8000-000000000003';
const T = 'bbbbbbbb-0000-4000-8000-000000000004';
const entry = (over: Partial<AuditLogEntry>): AuditLogEntry => ({
  id: 'x', actorUserId: A, actorEmail: 'owner@difai.test', action: 'firm.update', targetType: 'firm',
  targetId: F, payload: null, createdAt: '2026-12-29T00:00:00Z', ...over,
});

const lookup = {
  firms: new Map([[F, 'Nair & Associates']]),
  users: new Map([[U, { name: 'Meera Patel', firmName: 'Nair & Associates' }], [A, { name: 'Owner Review', firmName: 'DifAi HQ' }]]),
  templates: new Map([[T, 'Bail application']]),
};

describe('audit names', () => {
  it('collects the ids to look up, by kind, skipping non-uuids', () => {
    const ids = auditIdsToResolve([
      entry({}),
      entry({ targetType: 'user', targetId: U }),
      entry({ targetType: 'template', targetId: T }),
      entry({ targetType: 'case', targetId: 'not-a-uuid', actorUserId: '' }),
    ]);
    expect(ids).toEqual({ firmIds: [F], userIds: [A, U], templateIds: [T], demoIds: [], leadIds: [] });
  });

  it('demo bookings and leads are looked up too (fix round 3: they read "no longer exists")', () => {
    const D = 'dddddddd-0000-4000-8000-000000000005';
    const L = 'eeeeeeee-0000-4000-8000-000000000006';
    const ids = auditIdsToResolve([
      entry({ action: 'demo.internal', targetType: 'demo_request', targetId: D }),
      entry({ action: 'lead.internal', targetType: 'lead', targetId: L }),
    ]);
    expect(ids.demoIds).toEqual([D]);
    expect(ids.leadIds).toEqual([L]);
    const [demo, lead] = applyAuditNames([
      entry({ action: 'demo.internal', targetType: 'demo_request', targetId: D, payload: { internal: true } }),
      entry({ action: 'lead.internal', targetType: 'lead', targetId: L, payload: { internal: false } }),
    ], { ...lookup, demos: new Map([[D, { name: 'Test Booker', firmName: 'ABC Chambers' }]]), leads: new Map([[L, 'XYZ Lead']]) });
    expect(demo).toMatchObject({ targetName: 'Test Booker', targetFirmName: 'ABC Chambers' });
    expect(lead).toMatchObject({ targetName: 'XYZ Lead' });
  });

  it('sales rows on a lead are written as target type lead; flows, rules, templates stay platform (fix round 4)', () => {
    for (const a of ['sales.lead.create', 'sales.lead.update', 'sales.lead.delete', 'sales.stage', 'sales.message.send', 'sales.phone.reveal']) {
      expect(salesAuditTargetType(a)).toBe('lead');
    }
    for (const a of ['sales.flow.start', 'sales.flow.stop', 'sales.rule.create', 'sales.template.update', 'sales.settings.update']) {
      expect(salesAuditTargetType(a)).toBe('platform');
    }
  });

  it('older sales rows (target type platform, a lead uuid) resolve against the leads (fix round 4)', () => {
    const L = 'eeeeeeee-0000-4000-8000-000000000007';
    const FLOW = 'ffffffff-0000-4000-8000-000000000008';
    const rows = [
      entry({ action: 'sales.stage', targetType: 'platform', targetId: L, payload: { stage: 'CONTACTED' } }),
      entry({ action: 'sales.rule.create', targetType: 'platform', targetId: FLOW, payload: { name: 'No reply in 2 days' } }),
      entry({ action: 'sales.settings.update', targetType: 'platform', targetId: null, payload: { sendMode: 'live' } }),
      entry({ action: 'platform.ai.paused', targetType: 'platform', targetId: F }),
    ];
    // Only sales.* rows with a uuid are looked up as leads; other platform rows are not.
    expect(auditIdsToResolve(rows).leadIds).toEqual([L, FLOW]);
    expect(auditIdsToResolve(rows).firmIds).toEqual([]);
    const [stage, rule, settings, ai] = applyAuditNames(rows, { ...lookup, leads: new Map([[L, 'ABC Lead']]) });
    expect(stage!.targetName).toBe('ABC Lead');
    // No lead with that id: the payload name still applies, as before.
    expect(rule!.targetName).toBe('No reply in 2 days');
    expect(settings!.targetName).toBeNull();
    expect(ai!.targetName).toBeNull();
  });

  it('a deleted lead keeps its name from the payload', () => {
    const gone = '99999999-0000-4000-8000-00000000000a';
    const [row] = applyAuditNames([entry({ action: 'sales.lead.delete', targetType: 'lead', targetId: gone, payload: { name: 'XYZ Lead' } })], { ...lookup, leads: new Map() });
    expect(row!.targetName).toBe('XYZ Lead');
  });

  it('adds target, target firm and actor names', () => {
    const [firm, user, tpl] = applyAuditNames([
      entry({}),
      entry({ targetType: 'user', targetId: U }),
      entry({ targetType: 'template', targetId: T }),
    ], lookup);
    expect(firm).toMatchObject({ targetName: 'Nair & Associates', targetFirmName: null, actorName: 'Owner Review' });
    expect(user).toMatchObject({ targetName: 'Meera Patel', targetFirmName: 'Nair & Associates' });
    expect(tpl).toMatchObject({ targetName: 'Bail application' });
  });

  it('a deleted firm falls back to the name in the payload, else null', () => {
    const gone = '99999999-0000-4000-8000-000000000009';
    const [withName, without] = applyAuditNames([
      entry({ targetId: gone, payload: { firm: 'Adv. Vikram Sharma' } }),
      entry({ targetId: gone, payload: { credits: 10 }, actorUserId: '' }),
    ], lookup);
    expect(withName!.targetName).toBe('Adv. Vikram Sharma');
    expect(without!.targetName).toBeNull();
    expect(without!.actorName).toBeNull();
  });
});

describe('savedName', () => {
  it('reads the name from an object or from JSON text, and nothing else', () => {
    expect(savedName({ name: 'ABC Lead' })).toBe('ABC Lead');
    expect(savedName(JSON.stringify({ name: ' XYZ Lead ' }))).toBe('XYZ Lead');
    expect(savedName('not json')).toBeNull();
    expect(savedName({ stage: 'CONTACTED' })).toBeNull();
    expect(savedName(null)).toBeNull();
  });
});
