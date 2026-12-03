/**
 * Owner 2026-12-03: the five parked features open for everyone except Ananth.
 * A firm with a user listed in COMING_SOON_EMAILS gets `comingSoon` on every
 * member's user object; every other firm does not. Real Postgres.
 */
import { vi } from 'vitest';

vi.mock('../../env', async (orig) => {
  const real = (await orig<{ env: Record<string, unknown> }>()).env;
  return { env: { ...real, comingSoonEmails: ['parked-owner@integration.test'] } };
});
vi.mock('../../lib/email-check', async (orig) => ({ ...(await orig<object>()), assertDeliverableEmail: async () => undefined }));

import { describe, expect, it } from 'vitest';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { authService } from '../auth.service';

const sql = () => getIntegrationSql();

describe('coming-soon flag', () => {
  it('the listed owner AND a teammate in the same firm are marked; another firm is not', async () => {
    const parked = await authService.signUp({ email: 'Parked-Owner@integration.test', password: 'Old-pass-123', name: 'Ananth', role: 'solo' });
    const firm_id = (await sql()<{ firm_id: string }[]>`select firm_id from users where id = ${parked.user.id}::uuid`)[0]!.firm_id;
    const [mate] = await sql()<{ id: string }[]>`
      insert into users (firm_id, name, email, role, status, password_hash) values (${firm_id}::uuid, 'Mate', 'mate@integration.test', 'Associate', 'active', 'x') returning id`;
    const other = await authService.signUp({ email: 'customer@integration.test', password: 'Old-pass-123', name: 'Customer', role: 'solo' });

    expect((await authService.getById(parked.user.id))?.comingSoon).toBe(true);
    expect((await authService.getById(mate!.id))?.comingSoon).toBe(true);
    expect((await authService.getById(other.user.id))?.comingSoon).toBeUndefined();
  });
});
