/**
 * Saved copies of land records, against real Postgres + local storage. Tests
 * map to the acceptance criteria (AC#) in build-docs/features/land-saved-copies.md.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser } from '../../__tests__/integration-fixtures';
import { isRecord, landKey, landSavedCopies } from '../land-saved-copies.service';
import { storage } from '../storage.service';
import type { LandResult } from '../tn-land-records.service';

const picks = { district: '04', taluk: '06/N', village: '012' };
const fields = { viewBy: 'sur' as const, surveyNo: '12', subdivNo: '3A' };
const record: LandResult = { title: 'Patta', fields: [{ label: 'Patta Number', value: '101' }], sections: [], text: '', hasPdf: true, source: 'page' };
const pdf = (n: string) => Buffer.from(`%PDF-1.4 ${n}`);
const input = (over: Partial<Parameters<typeof landSavedCopies.save>[2]> = {}) => ({
  service: 'patta' as const, picks, fields, label: 'Patta - S.No. 12/3A - Ayanavaram, Purasawalkam, Chennai',
  summary: { District: 'Chennai', Taluk: 'Purasawalkam', Village: 'Ayanavaram', 'Survey Number': '12/3A' },
  result: record, pdf: pdf('one'), ...over,
});

let firmId: string;
let userId: string;
let otherFirm: string;

beforeEach(async () => {
  firmId = (await seedFirm('Land copies firm', 'Solo')).id;
  userId = (await seedUser(firmId)).id;
  otherFirm = (await seedFirm('Other firm', 'Solo')).id;
});

describe('land saved copies', () => {
  it('AC1 a fetch keeps a copy; the same land finds it with its date; a fresh fetch replaces it', async () => {
    const first = await landSavedCopies.save(firmId, userId, input());
    expect(first).toMatchObject({ service: 'patta', label: expect.stringContaining('S.No. 12/3A') });
    const found = await landSavedCopies.find(firmId, 'patta', picks, { ...fields, surveyNo: ' 12 ', subdivNo: '3a' });
    expect(found?.id).toBe(first!.id);
    expect(Date.parse(found!.fetchedAt)).toBeGreaterThan(Date.now() - 60_000);
    expect(await landSavedCopies.find(firmId, 'a-register', picks, fields)).toBeNull();

    const again = await landSavedCopies.save(firmId, userId, input({ pdf: pdf('two') }));
    expect(again!.id).toBe(first!.id);
    const rows = await getIntegrationSql()`select count(*)::int as n from land_records_saved where firm_id = ${firmId}::uuid`;
    expect(rows[0]!.n).toBe(1);
    expect((await landSavedCopies.pdf(firmId, first!.id))!.pdf.toString()).toBe('%PDF-1.4 two');
  });

  it('AC2 saved copies open without the site: list (newest first, label search) and the PDF', async () => {
    await landSavedCopies.save(firmId, userId, input());
    await landSavedCopies.save(firmId, userId, input({ service: 'fmb', label: 'FMB Sketch - S.No. 40 - Kodambakkam', fields: { surveyNo: '40', subdivNo: '-' } }));
    const all = await landSavedCopies.list(firmId);
    expect(all.map((c) => c.service)).toEqual(['fmb', 'patta']);
    expect((await landSavedCopies.list(firmId, 'ayanavaram')).map((c) => c.service)).toEqual(['patta']);
    expect(await landSavedCopies.list(firmId, '100%_')).toEqual([]);
    const copy = await landSavedCopies.pdf(firmId, all[1]!.id);
    expect(copy?.filename).toMatch(/_saved_\d{4}-\d{2}-\d{2}\.pdf$/);
    expect(copy?.summary.Village).toBe('Ayanavaram');
  });

  it('AC3 another firm cannot find, list, open or delete it', async () => {
    const saved = await landSavedCopies.save(firmId, userId, input());
    expect(await landSavedCopies.find(otherFirm, 'patta', picks, fields)).toBeNull();
    expect(await landSavedCopies.list(otherFirm)).toEqual([]);
    expect(await landSavedCopies.pdf(otherFirm, saved!.id)).toBeNull();
    expect(await landSavedCopies.remove(otherFirm, saved!.id)).toBe(false);
    expect(await landSavedCopies.pdf(firmId, saved!.id)).not.toBeNull();
  });

  it('AC4 deleting a saved copy removes the row and the stored PDF', async () => {
    const saved = await landSavedCopies.save(firmId, userId, input());
    const rows = await getIntegrationSql()<Array<{ storage_key: string }>>`select storage_key from land_records_saved where id = ${saved!.id}::uuid`;
    const key = rows[0]!.storage_key;
    expect(await storage().getObject(key)).not.toBeNull();
    expect(await landSavedCopies.remove(firmId, saved!.id)).toBe(true);
    expect(await landSavedCopies.pdf(firmId, saved!.id)).toBeNull();
    expect(await storage().getObject(key)).toBeNull();
  });

  it('AC5 normalisation: equivalent inputs match, different land does not', () => {
    const k = landKey('patta', picks, fields);
    expect(landKey('patta', picks, { viewBy: 'sur', surveyNo: '12 ', subdivNo: ' 3a' })).toBe(k);
    expect(landKey('patta', picks, { ...fields, landType: 'R' })).toBe(k);
    expect(landKey('patta', picks, { ...fields, landType: 'N' })).not.toBe(k);
    expect(landKey('patta', picks, { ...fields, subdivNo: '3B' })).not.toBe(k);
    expect(landKey('patta', { ...picks, village: '013' }, fields)).not.toBe(k);
    expect(landKey('patta', picks, { viewBy: 'pt', pattaNo: '12' })).not.toBe(k);
    expect(landKey('tslr-extract', { ...picks, ward: '1', block: '2', survey: '7', subdiv: '1' }, {})).toBeTruthy();
    expect(landKey('tslr-extract', { ...picks, ward: '1', block: '2' }, {})).toBeNull();
  });

  it('AC6 applications and "no records" pages are never kept', async () => {
    expect(landKey('app-status', picks, fields)).toBeNull();
    expect(landKey('patta', { district: '04', taluk: '06/N' }, fields)).toBeNull();
    const noRecord: LandResult = { title: 'Patta', fields: [], sections: [{ heading: null, headers: ['x'], rows: [] }], text: 'No records found', hasPdf: true, source: 'page' };
    expect(isRecord(noRecord)).toBe(false);
    expect(isRecord({ ...noRecord, source: 'document' })).toBe(true);
    expect(await landSavedCopies.save(firmId, userId, input({ result: noRecord }))).toBeNull();
    expect(await landSavedCopies.save(firmId, userId, input({ service: 'order-copy' }))).toBeNull();
    expect(await landSavedCopies.list(firmId)).toEqual([]);
  });
});
