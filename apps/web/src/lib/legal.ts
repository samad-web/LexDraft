// Operator details and the current Terms + Privacy version. Kept out of
// LegalView so the consent screen doesn't pull the legal pages into the main
// bundle. LEGAL_VERSION must equal TERMS_VERSION in apps/api/src/lib/legal.ts.

export const OPERATOR = {
  name: 'Sirah Digital',
  form: 'a sole proprietorship',
  gstin: '33CVVPM9805M1ZO',
  address: 'SY No. 203/10B, Featherlite, 200 Feet Road, Zamin Pallavaram, Chennai 600044, Tamil Nadu, India',
  email: 'support@sirahdigital.in',
  // A designation, not a person's name (owner, on the advocate's advice, 2026-12-29).
  grievanceOfficer: 'Grievance Officer, Sirah Digital',
  city: 'Chennai',
  highCourt: 'High Court of Judicature at Madras',
} as const;

export const LEGAL_VERSION = '1.2';
export const LEGAL_EFFECTIVE = '16 November 2026';
