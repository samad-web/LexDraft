/**
 * Land Records for TN advocates only, against real Postgres. Tests map to the
 * acceptance criteria (AC#) in build-docs/features/land-records-tn-gate.md.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser } from '../../__tests__/integration-fixtures';
import { assertLandAccess, landAccessFor } from '../../lib/land-access';
import { landRecordsAdmin } from '../land-records-admin.service';

const admin = { id: '', email: 'owner@example.test' };
let firmId: string;
let userId: string;
const setState = (s: string | null) => getIntegrationSql()`update users set state = ${s} where id = ${userId}::uuid`;

beforeEach(async () => {
  const sql = getIntegrationSql();
  await sql`delete from platform_settings where key = 'land_records'`;
  if (!admin.id) admin.id = (await seedUser((await seedFirm('Admin', 'Firm')).id)).id;
  firmId = (await seedFirm('Land firm', 'Solo')).id;
  userId = (await seedUser(firmId)).id;
});

describe('land records gate', () => {
  it('coming soon for everyone, Tamil Nadu included (owner 2026-12-22)', async () => {
    expect(await landAccessFor(userId)).toEqual({ status: 'coming_soon', state: null });
    await setState('Tamil Nadu');
    expect(await landAccessFor(userId)).toEqual({ status: 'coming_soon', state: 'Tamil Nadu' });
    await expect(assertLandAccess(userId)).rejects.toMatchObject({ status: 403, code: 'land_records_coming_soon', message: 'Land Records is coming soon.' });
  });

  it('AC4 platform off blocks a TN advocate, firm override on cannot bypass it', async () => {
    await setState('Tamil Nadu');
    await landRecordsAdmin.setEnabled(false, admin);
    expect(await landRecordsAdmin.enabled()).toBe(false);
    await landRecordsAdmin.setFirm(firmId, 'on', admin);
    await expect(assertLandAccess(userId)).rejects.toMatchObject({ code: 'land_records_disabled' });
    await landRecordsAdmin.setEnabled(true, admin);
    await expect(assertLandAccess(userId)).resolves.toBeUndefined();
  });

  it('AC5 firm override on gives access; off blocks; null is coming soon', async () => {
    await setState('Kerala');
    await landRecordsAdmin.setFirm(firmId, 'on', admin);
    expect((await landAccessFor(userId)).status).toBe('available');
    await setState('Tamil Nadu');
    await landRecordsAdmin.setFirm(firmId, 'off', admin);
    expect((await landAccessFor(userId)).status).toBe('disabled');
    await landRecordsAdmin.setFirm(firmId, null, admin);
    expect((await landAccessFor(userId)).status).toBe('coming_soon');
    expect(await landRecordsAdmin.setFirm('00000000-0000-0000-0000-000000000000', 'on', admin)).toBe(false);
  });

  it('AC6 switch and override changes are audited', async () => {
    await landRecordsAdmin.setEnabled(false, admin);
    await landRecordsAdmin.setFirm(firmId, 'off', admin);
    const rows = await getIntegrationSql()`select action from audit_log
      where (action = 'platform.land_records.set') or (action = 'firm.land_records.set' and target_id = ${firmId})`;
    expect(rows.map((r) => r.action)).toEqual(expect.arrayContaining(['platform.land_records.set', 'firm.land_records.set']));
  });
});
