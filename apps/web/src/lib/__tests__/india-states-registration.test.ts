// QA 2026-12-29: Tamil Nadu used the pre-2023 4% registration fee, the
// Maharashtra Rs 30,000 cap was missing, Telangana showed no registration
// fee (API code 'TG' vs 'TS' here) and stamp duty said to confirm with the
// Court Fees Act.
import { describe, expect, it } from 'vitest';
import { INDIA_STATES_BY_CODE, registrationFee } from '../india-states';
import { calculatorsService } from '../../../../api/src/services/calculators.service';

describe('registration fee', () => {
  it('Tamil Nadu: 2% since 1 April 2023 - a Rs 50 lakh sale pays Rs 1,00,000', () => {
    const r = registrationFee('TN', 50_00_000);
    expect(r.pct).toBe(2);
    expect(r.fee).toBe(1_00_000);
    expect(r.capped).toBe(false);
    expect(r.note).toMatch(/1 April 2023/);
  });

  it('Maharashtra: 1% capped at Rs 30,000 - a Rs 1 crore sale pays Rs 30,000', () => {
    const r = registrationFee('MH', 1_00_00_000);
    expect(r).toMatchObject({ pct: 1, fee: 30_000, capped: true, capInr: 30_000 });
    // Below the cap it is the plain 1%.
    expect(registrationFee('MH', 20_00_000)).toMatchObject({ fee: 20_000, capped: false });
  });

  it('Telangana resolves under both TG (the API code) and TS', () => {
    expect(INDIA_STATES_BY_CODE.TG?.name).toBe('Telangana');
    expect(registrationFee('TG', 10_00_000).fee).toBe(5_000);
    expect(registrationFee('TS', 10_00_000).fee).toBe(5_000);
    // Every state the stamp-duty calculator offers has a registration entry.
    for (const s of calculatorsService.listStates()) {
      expect(INDIA_STATES_BY_CODE[s.stateCode], s.stateCode).toBeDefined();
    }
  });

  it('Puducherry: 10% stamp duty on sale and 1.5% registration (Registration Department table)', () => {
    expect(INDIA_STATES_BY_CODE.PY!.stampPct.sale).toBe(10);
    expect(registrationFee('PY', 10_00_000).fee).toBe(15_000);
    expect(calculatorsService.stampDuty({ stateCode: 'PY', instrument: 'saleDeed', considerationInr: 10_00_000 }).duty).toBe(1_00_000);
  });
});

describe('stamp duty source', () => {
  it('cites the Stamp Act, never the Court Fees Act', () => {
    for (const s of calculatorsService.listStates()) {
      const inst = s.instruments[0]!;
      const r = calculatorsService.stampDuty({ stateCode: s.stateCode, instrument: inst, considerationInr: 1_00_000 });
      expect(r.verification.source, s.stateCode).toMatch(/Stamp Act/);
      expect(r.verification.source, s.stateCode).not.toMatch(/Court.?Fees/i);
    }
    expect(calculatorsService.stampDuty({ stateCode: 'MH', instrument: 'saleDeed', considerationInr: 1 }).verification.source)
      .toMatch(/^the Maharashtra Stamp Act, 1958/);
  });
});
