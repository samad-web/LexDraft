// Admin UX review 2026-12-29: the audit log shows firm / user / template
// names instead of `firm · 306bf575`.
import { describe, expect, it } from 'vitest';
import type { AuditLogEntry } from '@lexdraft/types';
import { applyAuditNames, auditIdsToResolve } from '../audit-names.service';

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
