/**
 * phase2-4 follow-ups to the sync review (2026-12-28):
 *  - a suspended / removed account is out at once; a role change applies
 *  - renaming a client keeps their cases
 *  - whoever adds a matter leads it
 *  - changing a matter's next date removes the hearing made from the old date
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { casesService } from '../cases.service';
import { clientsService } from '../clients.service';
import { hearingsService, materializeCaseHearings } from '../hearings.service';
import { dropLiveUserCache, liveUser, accountIsOff } from '../live-user.service';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser, type SeededFirm } from '../../__tests__/integration-fixtures';

let firm: SeededFirm;
let cnrSeq = 0;
const matter = (title: string, over: Record<string, unknown> = {}) => ({
  cnr: `TEST/P2/${++cnrSeq}`, title, court: 'City Civil Court', stage: 'Pleadings', client: 'Client',
  status: 'Active' as const, next: '', type: 'civil', visibleToClient: false, ...over,
});
function day(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

beforeAll(async () => {
  firm = await seedFirm('Phase2 Firm');
});

describe('the live account, not the token', () => {
  it('suspended, deactivated and deleted accounts are off; a role change shows', async () => {
    const sql = getIntegrationSql();
    const u = await seedUser(firm.id, { role: 'Associate' });
    expect(await liveUser(u.id)).toMatchObject({ active: true, role: 'Associate' });

    await sql`update users set status = 'suspended', role = 'Partner' where id = ${u.id}::uuid`;
    expect((await liveUser(u.id))?.active).toBe(true); // cached for a few seconds
    dropLiveUserCache(u.id);
    expect(await liveUser(u.id)).toMatchObject({ active: false, role: 'Partner' });
    expect(await accountIsOff(u.id)).toBe(true);

    await sql`update users set status = 'active' where id = ${u.id}::uuid`;
    dropLiveUserCache(u.id);
    expect(await accountIsOff(u.id)).toBe(false);

    await sql`delete from users where id = ${u.id}::uuid`;
    dropLiveUserCache(u.id);
    expect(await liveUser(u.id)).toBeNull();
    expect(await accountIsOff(u.id)).toBe(true);
  });
});

describe('renaming a client keeps their cases', () => {
  it('moves the cases filed under the old name, case and spaces ignored', async () => {
    const sql = getIntegrationSql();
    const client = await clientsService.create({ name: 'Old Client Pvt Ltd', type: 'Corporate', status: 'active', lastContact: day(0), email: '' } as never, firm.id);
    const a = await casesService.create(matter('Client Case A', { client: 'Old Client Pvt Ltd' }), firm.id);
    const b = await casesService.create(matter('Client Case B', { client: ' old client pvt ltd ' }), firm.id);
    const other = await casesService.create(matter('Other Client Case', { client: 'Someone Else' }), firm.id);
    const renamed = await clientsService.update(client.id, { name: 'New Client LLP' }, firm.id);
    expect(renamed?.name).toBe('New Client LLP');
    const rows = await sql<Array<{ id: string; client: string }>>`
      select id, client from cases where id in (${a.id}::uuid, ${b.id}::uuid, ${other.id}::uuid)`;
    const by = Object.fromEntries(rows.map((r) => [r.id, r.client]));
    expect(by[a.id]).toBe('New Client LLP');
    expect(by[b.id]).toBe('New Client LLP');
    expect(by[other.id]).toBe('Someone Else');
    expect(renamed?.mattersOpen).toBe(2);
  });
});

describe('whoever adds a matter leads it', () => {
  it('is set as lead once, and never overrides an existing lead', async () => {
    const sql = getIntegrationSql();
    const me = await seedUser(firm.id);
    const colleague = await seedUser(firm.id);
    const c = await casesService.create(matter('Lead Matter'), firm.id);
    await casesService.makeCreatorLead(c.id, me.id, firm.id);
    await casesService.makeCreatorLead(c.id, colleague.id, firm.id);
    const leads = await sql<Array<{ user_id: string }>>`
      select user_id from case_assignments where case_id = ${c.id}::uuid and role_on_case = 'lead'`;
    expect(leads.map((l) => l.user_id)).toEqual([me.id]);
  });

  it("a user from another firm can't be made lead", async () => {
    const sql = getIntegrationSql();
    const elsewhere = await seedFirm('Phase2 Elsewhere');
    const stranger = await seedUser(elsewhere.id);
    const c = await casesService.create(matter('No Stranger Lead'), firm.id);
    await casesService.makeCreatorLead(c.id, stranger.id, firm.id);
    const leads = await sql`select 1 from case_assignments where case_id = ${c.id}::uuid`;
    expect(leads.length).toBe(0);
  });
});

describe('changing the next date', () => {
  it('removes the hearing made from the old date, keeps typed-in hearings', async () => {
    const sql = getIntegrationSql();
    const c = await casesService.create(matter('Moving Date Matter', { next: day(10) }), firm.id);
    await materializeCaseHearings(firm.id, c.id);
    await hearingsService.create({ case: c.title, caseId: c.id, time: '11:00', court: 'X', purpose: 'Mention', status: 'upcoming', date: day(20) }, firm.id);

    await casesService.update(c.id, { next: day(15) }, firm.id);
    await materializeCaseHearings(firm.id, c.id);
    const rows = await sql<Array<{ d: string; source: string }>>`
      select to_char(hearing_date, 'YYYY-MM-DD') as d, source from hearings where case_id = ${c.id}::uuid order by hearing_date`;
    expect(rows).toEqual([
      { d: day(15), source: 'next-date' },
      { d: day(20), source: 'manual' },
    ]);
  });
});

describe('a deleted case still holding its CNR', () => {
  it('says where it is instead of "already in your matters"', async () => {
    const sql = getIntegrationSql();
    const c = await casesService.create(matter('Binned Matter', { cnr: 'TNCH010099992026' }), firm.id);
    await sql`update cases set deleted_at = now() where id = ${c.id}::uuid`;
    await expect(casesService.create(matter('Re-added', { cnr: 'TNCH010099992026' }), firm.id))
      .rejects.toMatchObject({ code: 'duplicate_cnr_deleted' });
  });
});
