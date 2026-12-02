// court-mode-draft-edit: an offline edit never overwrites a newer version.
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../services/drafts.service', () => ({ draftsService: {} }));
import { draftChanged } from '../drafts.routes';

describe('court-mode-draft-edit: changed since the edit began?', () => {
  it('same moment (even written differently) = not changed; a later save = changed', () => {
    expect(draftChanged('2026-12-02T10:00:00.000Z', '2026-12-02T10:00:00Z')).toBe(false);
    expect(draftChanged('2026-12-02T10:05:00.000Z', '2026-12-02T10:00:00.000Z')).toBe(true);
  });
});
