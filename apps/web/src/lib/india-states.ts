/**
 * Canonical list of Indian states and union territories.
 * Includes indicative stamp duty + registration rates per instrument type.
 *
 * Rates are *baseline* figures suitable for an estimator - they vary by
 * gender, locality (urban / rural / municipal), instrument value, and recent
 * notifications. Always defer to the Sub-Registrar's schedule at registration.
 *
 * Update schedule: review against state finance department circulars annually
 * (most states notify FY revisions in March / April).
 */

export type IndiaStateType = 'state' | 'ut';

export interface InstrumentRates {
  /** Sale deed / conveyance. */
  sale: number;
  /** Long-term lease (10y+). Short leases differ - use this as a proxy. */
  lease: number;
  /** Mortgage with possession. Without possession is typically lower. */
  mortgage: number;
  /** Gift between non-blood relatives. Blood relatives often get a concession. */
  gift: number;
}

export interface IndiaStateInfo {
  /** ISO 3166-2:IN code (without the 'IN-' prefix). */
  code: string;
  name: string;
  type: IndiaStateType;
  /** Stamp duty as a percentage of dutiable value. */
  stampPct: InstrumentRates;
  /** Registration fee as a percentage of dutiable value. */
  registrationPct: number;
  /** Statutory maximum registration fee in INR, where the State caps it. */
  registrationCapInr?: number;
  /** Source / caveat for the registration fee, shown next to the estimate. */
  registrationNote?: string;
}

const D_LEASE = 0.5;
const D_MORTGAGE = 0.5;
const D_GIFT = 3.0;

export const INDIA_STATES: ReadonlyArray<IndiaStateInfo> = [
  // ---- States ----
  { code: 'AP', name: 'Andhra Pradesh', type: 'state', stampPct: { sale: 5.0, lease: D_LEASE, mortgage: D_MORTGAGE, gift: 2.0 }, registrationPct: 1.0 },
  { code: 'AR', name: 'Arunachal Pradesh', type: 'state', stampPct: { sale: 6.0, lease: D_LEASE, mortgage: D_MORTGAGE, gift: D_GIFT }, registrationPct: 1.0 },
  { code: 'AS', name: 'Assam', type: 'state', stampPct: { sale: 8.25, lease: 1.0, mortgage: 1.0, gift: 5.0 }, registrationPct: 1.0 },
  { code: 'BR', name: 'Bihar', type: 'state', stampPct: { sale: 6.0, lease: 1.0, mortgage: 1.0, gift: 5.7 }, registrationPct: 2.0 },
  { code: 'CG', name: 'Chhattisgarh', type: 'state', stampPct: { sale: 5.0, lease: D_LEASE, mortgage: D_MORTGAGE, gift: D_GIFT }, registrationPct: 4.0 },
  { code: 'GA', name: 'Goa', type: 'state', stampPct: { sale: 5.0, lease: 1.0, mortgage: D_MORTGAGE, gift: D_GIFT }, registrationPct: 3.0 },
  { code: 'GJ', name: 'Gujarat', type: 'state', stampPct: { sale: 4.9, lease: 1.0, mortgage: 0.25, gift: 4.9 }, registrationPct: 1.0 },
  { code: 'HR', name: 'Haryana', type: 'state', stampPct: { sale: 7.0, lease: 1.5, mortgage: D_MORTGAGE, gift: 5.0 }, registrationPct: 1.0 },
  { code: 'HP', name: 'Himachal Pradesh', type: 'state', stampPct: { sale: 6.0, lease: 1.0, mortgage: D_MORTGAGE, gift: D_GIFT }, registrationPct: 2.0 },
  { code: 'JH', name: 'Jharkhand', type: 'state', stampPct: { sale: 4.0, lease: D_LEASE, mortgage: D_MORTGAGE, gift: D_GIFT }, registrationPct: 3.0 },
  { code: 'KA', name: 'Karnataka', type: 'state', stampPct: { sale: 5.6, lease: 0.5, mortgage: 0.5, gift: 5.0 }, registrationPct: 1.0 },
  { code: 'KL', name: 'Kerala', type: 'state', stampPct: { sale: 8.0, lease: 1.0, mortgage: D_MORTGAGE, gift: D_GIFT }, registrationPct: 2.0 },
  { code: 'MP', name: 'Madhya Pradesh', type: 'state', stampPct: { sale: 7.5, lease: 1.0, mortgage: D_MORTGAGE, gift: 2.5 }, registrationPct: 3.0 },
  // Registration fee: IGR Maharashtra Table of Fees, Article 1 - about 1% of
  // the value, maximum Rs 30,000 (unchanged as of Dec 2026; a rise to
  // Rs 50,000 was reported as under consideration in July 2026).
  { code: 'MH', name: 'Maharashtra', type: 'state', stampPct: { sale: 5.0, lease: 0.5, mortgage: 0.5, gift: 3.0 }, registrationPct: 1.0, registrationCapInr: 30000,
    registrationNote: 'Maharashtra registration fee: 1% of the value, capped at ₹30,000 (IGR Maharashtra Table of Fees). A rise in the cap was under consideration in 2026: check the current IGR table.' },
  { code: 'MN', name: 'Manipur', type: 'state', stampPct: { sale: 7.0, lease: D_LEASE, mortgage: D_MORTGAGE, gift: D_GIFT }, registrationPct: 1.0 },
  { code: 'ML', name: 'Meghalaya', type: 'state', stampPct: { sale: 9.9, lease: 1.0, mortgage: D_MORTGAGE, gift: D_GIFT }, registrationPct: 0 },
  { code: 'MZ', name: 'Mizoram', type: 'state', stampPct: { sale: 9.0, lease: D_LEASE, mortgage: D_MORTGAGE, gift: D_GIFT }, registrationPct: 1.0 },
  { code: 'NL', name: 'Nagaland', type: 'state', stampPct: { sale: 8.25, lease: 1.0, mortgage: D_MORTGAGE, gift: D_GIFT }, registrationPct: 1.0 },
  { code: 'OD', name: 'Odisha', type: 'state', stampPct: { sale: 5.0, lease: 1.0, mortgage: D_MORTGAGE, gift: 3.0 }, registrationPct: 2.0 },
  { code: 'PB', name: 'Punjab', type: 'state', stampPct: { sale: 7.0, lease: 1.5, mortgage: D_MORTGAGE, gift: 5.0 }, registrationPct: 1.0 },
  { code: 'RJ', name: 'Rajasthan', type: 'state', stampPct: { sale: 6.0, lease: 1.0, mortgage: D_MORTGAGE, gift: 2.5 }, registrationPct: 1.0 },
  { code: 'SK', name: 'Sikkim', type: 'state', stampPct: { sale: 5.0, lease: D_LEASE, mortgage: D_MORTGAGE, gift: 1.0 }, registrationPct: 1.0 },
  // Registration fee cut from 4% to 2% for sale, exchange, gift and
  // settlement among non-family members from 01-04-2023 (TN Registration
  // Department Policy Note 2024-25, alongside the guideline-value restoration).
  { code: 'TN', name: 'Tamil Nadu', type: 'state', stampPct: { sale: 7.0, lease: 1.0, mortgage: 1.0, gift: 7.0 }, registrationPct: 2.0,
    registrationNote: 'Tamil Nadu registration fee: 2% for sale, exchange, gift and non-family settlement since 1 April 2023 (TN Registration Department Policy Note 2024-25). A further 1% concession for women buyers of property up to ₹10 lakh was announced in 2025: verify on tnreginet.gov.in.' },
  { code: 'TS', name: 'Telangana', type: 'state', stampPct: { sale: 5.0, lease: D_LEASE, mortgage: D_MORTGAGE, gift: D_GIFT }, registrationPct: 0.5 },
  { code: 'TR', name: 'Tripura', type: 'state', stampPct: { sale: 5.0, lease: D_LEASE, mortgage: D_MORTGAGE, gift: D_GIFT }, registrationPct: 1.0 },
  { code: 'UP', name: 'Uttar Pradesh', type: 'state', stampPct: { sale: 7.0, lease: 1.0, mortgage: D_MORTGAGE, gift: 7.0 }, registrationPct: 1.0 },
  { code: 'UK', name: 'Uttarakhand', type: 'state', stampPct: { sale: 5.0, lease: 1.0, mortgage: D_MORTGAGE, gift: 5.0 }, registrationPct: 2.0 },
  { code: 'WB', name: 'West Bengal', type: 'state', stampPct: { sale: 7.0, lease: 1.0, mortgage: D_MORTGAGE, gift: 0.5 }, registrationPct: 1.0 },

  // ---- Union Territories ----
  { code: 'AN', name: 'Andaman & Nicobar Islands', type: 'ut', stampPct: { sale: 5.0, lease: D_LEASE, mortgage: D_MORTGAGE, gift: D_GIFT }, registrationPct: 1.0 },
  { code: 'CH', name: 'Chandigarh', type: 'ut', stampPct: { sale: 6.0, lease: 1.5, mortgage: D_MORTGAGE, gift: 5.0 }, registrationPct: 1.0 },
  { code: 'DH', name: 'Dadra & Nagar Haveli and Daman & Diu', type: 'ut', stampPct: { sale: 4.0, lease: D_LEASE, mortgage: D_MORTGAGE, gift: D_GIFT }, registrationPct: 1.0 },
  { code: 'DL', name: 'Delhi', type: 'ut', stampPct: { sale: 6.0, lease: 2.0, mortgage: 0.5, gift: 4.0 }, registrationPct: 1.0 },
  { code: 'JK', name: 'Jammu & Kashmir', type: 'ut', stampPct: { sale: 7.0, lease: 1.0, mortgage: D_MORTGAGE, gift: D_GIFT }, registrationPct: 1.2 },
  { code: 'LA', name: 'Ladakh', type: 'ut', stampPct: { sale: 7.0, lease: 1.0, mortgage: D_MORTGAGE, gift: D_GIFT }, registrationPct: 1.2 },
  { code: 'LD', name: 'Lakshadweep', type: 'ut', stampPct: { sale: 4.0, lease: D_LEASE, mortgage: D_MORTGAGE, gift: D_GIFT }, registrationPct: 1.0 },
  // Puducherry Registration Department fee table (regn.py.gov.in, services
  // page / Citizen Charter): conveyance and gift 10% stamp duty, mortgage
  // with possession 3%; registration fee 1.5% (mortgage capped at Rs 5,000).
  { code: 'PY', name: 'Puducherry', type: 'ut', stampPct: { sale: 10.0, lease: 1.0, mortgage: 3.0, gift: 10.0 }, registrationPct: 1.5,
    registrationNote: 'Puducherry: 10% stamp duty on sale and gift, registration fee 1.5% (mortgage registration capped at ₹5,000), per the Registration Department fee table (regn.py.gov.in). Women permanently residing in Puducherry get a 50% stamp duty remission (order of 06-10-2022). Lease duty depends on the term.' },
];

/** Other codes in use for the same State. The API's state-fees.json uses
 *  'TG' for Telangana (its vehicle code since 2024) while this list keeps
 *  'TS', which saved profiles may already hold - so both must resolve. */
const CODE_ALIASES: Readonly<Record<string, string>> = { TG: 'TS' };

export const INDIA_STATES_BY_CODE: Readonly<Record<string, IndiaStateInfo>> = Object.freeze(
  (() => {
    const acc = INDIA_STATES.reduce<Record<string, IndiaStateInfo>>((m, s) => {
      m[s.code] = s;
      return m;
    }, {});
    for (const [alias, code] of Object.entries(CODE_ALIASES)) acc[alias] = acc[code]!;
    return acc;
  })(),
);

export interface RegistrationFee {
  /** Fee in whole rupees. */
  fee: number;
  pct: number;
  capInr?: number;
  /** True when the percentage exceeded the State cap and the cap applies. */
  capped: boolean;
  note?: string;
}

/** Registration fee on a dutiable value, applying the State's cap (e.g.
 *  Maharashtra: 1% up to Rs 30,000). */
export function registrationFee(code: string, value: number): RegistrationFee {
  const info = INDIA_STATES_BY_CODE[code];
  const pct = info?.registrationPct ?? 0;
  const raw = Math.round(Math.max(0, value) * (pct / 100));
  const cap = info?.registrationCapInr;
  const capped = typeof cap === 'number' && raw > cap;
  return { fee: capped ? cap : raw, pct, capInr: cap, capped, note: info?.registrationNote };
}

/** Convenience for `<Select>` components that just need code/name pairs. */
export function indiaStateOptions(): Array<{ value: string; label: string }> {
  return INDIA_STATES.map((s) => ({ value: s.code, label: s.name }));
}
