import { describe, expect, it } from 'vitest';
import engineDocContract from '@lexdraft/types/engine-doc-contract.json';
import { mapFormToEngine, isRoutable, LABEL_TO_ENGINE_DOC, withPlaceFallback, townOf, dropUnstatedFlags } from '../engine-field-map';

describe('unstated flags (r14)', () => {
  it('test_s256_condone_absence_no_restore_without_dismissal: "restore the case" is no dismissal', () => {
    const form = { case_dismissed: 'Yes', post_for: 'evidence' };
    expect(dropUnstatedFlags(form, {}, 'restore the case and post it for evidence')).toEqual(['case_dismissed']);
    expect(form).toEqual({ post_for: 'evidence' });
    const said = { case_dismissed: 'Yes' };
    dropUnstatedFlags(said, {}, 'the complaint was dismissed for default on 28.10.2026');
    expect(said.case_dismissed).toBe('Yes');
    const edited = { case_dismissed: 'Yes' };
    dropUnstatedFlags(edited, { case_dismissed: { via: 'direct-edit' } }, '');
    expect(edited.case_dismissed).toBe('Yes');
  });
});

describe('place fallback (r14)', () => {
  it('test_agreement_for_sale_place_from_party_address: empty place takes the parties\' town, never nothing', () => {
    const f = withPlaceFallback('agreement_for_sale', {
      vendor_name: 'Mr. T. Rajendran', vendor_description: 'aged 60 years, residing at No. 4, North Street, Thanjavur',
    });
    expect(f.place).toBe('Thanjavur');
    // A bracketed placeholder is empty too.
    expect(withPlaceFallback('agreement_for_sale', { place: '[place to be provided]', vendee_description: 'No. 19, Medical College Road, Thanjavur - 613 004' }).place).toBe('Thanjavur');
    // Nothing on record -> nothing invented; a real place is kept.
    expect('place' in withPlaceFallback('agreement_for_sale', { vendor_name: 'X' })).toBe(false);
    expect(withPlaceFallback('agreement_for_sale', { place: 'Kumbakonam', vendor_description: 'Thanjavur' }).place).toBe('Kumbakonam');
  });

  it('test_place_fallback_court_town_first: the court\'s town wins over an address; factual places untouched', () => {
    const f = withPlaceFallback('x', { court_name: 'Principal District Court, Namakkal', petitioner_address: 'No. 2, Main Road, Salem', accident_place: '' }, ['place', 'accident_place']);
    expect(f.place).toBe('Namakkal');
    expect(f.accident_place).toBe('');
    expect(townOf('High Court of Judicature at Madras')).toBe('Madras');
    expect(townOf('No. 4, North Street')).toBe('');
  });
});

// The form (doc-schemas.ts vocabulary) and the engine inbound contract are
// different key sets; this proves the bridge, including the two tricky cases:
// a flat single cheque -> a `cheques` list, and form-absent fields left ABSENT
// (so the engine returns 422 "required", never an invented value).

const FORM = {
  sender_name: 'Mehta Enterprises Pvt. Ltd.',
  sender_address: 'Plot 14, Naraina, New Delhi',
  recipient_name: 'Sandeep Verma',
  recipient_address: 'B-204, Gurugram',
  cheque_no: '000456789',
  cheque_date: '2026-03-12',
  cheque_amount: '4,75,000', // grouped digits
  drawee_bank: 'HDFC Bank, Connaught Place Branch, New Delhi',
  // Presentation
  presentation_date: '2026-03-15',
  presentation_bank: 'City Union Bank, R.S. Puram Branch',
  // Dishonour — memo date vs RECEIPT date (the limitation anchor) are distinct
  dishonour_date: '2026-03-18',
  memo_received_date: '2026-03-20',
  dishonour_reason: 'Funds Insufficient',
  underlying_liability: 'Part-payment of dues for industrial supplies.',
  invoice_refs: 'Invoice INV/2025/1142',
  // Notice & service
  notice_date: '2026-03-25',
  advocate_name: 'R. Sundaravadivel',
  advocate_enrolment: 'MS/2287/2011',
  dispatch_mode: 'Registered Post Acknowledgement Due',
  dispatch_tracking: '{{ rpad_consignment_no }}',
  place: 'Coimbatore',
};

describe('engine-field-map — s.138', () => {
  it('maps the flat form into the engine contract, cheque -> list', () => {
    const { fields } = mapFormToEngine('s138_notice', FORM, {});
    expect(fields.client).toBe('Mehta Enterprises Pvt. Ltd.');
    expect(fields.recipient_name).toBe('Sandeep Verma');
    expect(Array.isArray(fields.cheques)).toBe(true);
    const cheque = (fields.cheques as any[])[0];
    expect(cheque.number).toBe('000456789');
    expect(cheque.amount).toBe(475000); // grouped digits -> int
    expect(cheque.drawer).toBe('Sandeep Verma'); // drawer = cheque issuer
    expect(cheque.payee).toBe('Mehta Enterprises Pvt. Ltd.'); // payee = client
    // bank/branch split from the combined form field
    expect(cheque.bank).toBe('HDFC Bank');
    expect(cheque.branch).toBe('Connaught Place Branch, New Delhi');
  });

  it('folds indexed extra-cheque form keys into a multi-element cheques[] list', () => {
    const multi = {
      ...FORM,
      cheque_no_2: '000102', cheque_date_2: '2026-04-25', cheque_amount_2: '3,00,000',
      drawee_bank_2: 'Karur Vysya Bank, Godown Street Branch',
      cheque_no_3: '000103', cheque_date_3: '2026-04-29', cheque_amount_3: '2,04,202',
      drawee_bank_3: 'Karur Vysya Bank, Godown Street Branch',
    };
    const { fields } = mapFormToEngine('s138_notice', multi, {});
    const cheques = fields.cheques as any[];
    expect(cheques).toHaveLength(3);
    expect(cheques[0].number).toBe('000456789');
    expect(cheques[1].number).toBe('000102');
    expect(cheques[1].amount).toBe(300000);
    expect(cheques[1].date).toBe('2026-04-25');
    expect(cheques[1].bank).toBe('Karur Vysya Bank');
    expect(cheques[2].number).toBe('000103');
    expect(cheques[2].amount).toBe(204202);
    // drawer/payee replicate onto every cheque (same parties).
    expect(cheques[1].drawer).toBe('Sandeep Verma');
    expect(cheques[1].payee).toBe('Mehta Enterprises Pvt. Ltd.');
  });

  it('a COMPLETE form maps to every engine-required field (one-pass draft)', () => {
    const { fields } = mapFormToEngine('s138_notice', FORM, {});
    // Every field the engine requires is present from the form — no 422, no extra.
    expect(fields.advocate).toBe('R. Sundaravadivel');
    expect(fields.advocate_enrolment).toBe('MS/2287/2011');
    expect(fields.presentation_date).toBe('2026-03-15');
    expect(fields.presentation_bank).toBe('City Union Bank, R.S. Puram Branch');
    expect(fields.notice_date).toBe('2026-03-25');
    expect(fields.dispatch_mode).toBe('Registered Post Acknowledgement Due');
    expect(fields.dispatch_tracking_placeholder).toBe('{{ rpad_consignment_no }}');
    expect(fields.place).toBe('Coimbatore');
  });

  it('memo DATE and memo RECEIPT date map to distinct engine fields', () => {
    const { fields } = mapFormToEngine('s138_notice', FORM, {});
    expect(fields.memo_date).toBe('2026-03-18');        // printed on the memo
    expect(fields.memo_received_date).toBe('2026-03-20'); // the limitation anchor
    expect(fields.memo_date).not.toBe(fields.memo_received_date);
  });

  it('a genuinely omitted field is left ABSENT (engine 422, not invented)', () => {
    const { memo_received_date: _omit, ...partial } = FORM;
    const { fields } = mapFormToEngine('s138_notice', partial, {});
    expect('memo_received_date' in fields).toBe(false); // -> 422 "required"
  });

  it('still accepts the fields from `extra` as a fallback', () => {
    const { memo_received_date: _drop, place: _drop2, ...partial } = FORM;
    const { fields } = mapFormToEngine('s138_notice', partial, {
      memo_received_date: '2026-03-21', place: 'Chennai',
    });
    expect(fields.memo_received_date).toBe('2026-03-21');
    expect(fields.place).toBe('Chennai');
  });

  it('a bank without a comma leaves branch absent (a 422, not a guess)', () => {
    const { fields } = mapFormToEngine('s138_notice', { ...FORM, drawee_bank: 'HDFC Bank' }, {});
    const cheque = (fields.cheques as any[])[0];
    expect(cheque.bank).toBe('HDFC Bank');
    expect('branch' in cheque).toBe(false);
  });

  it('s.138 keeps its bespoke mapper; the rest are routable via passthrough', () => {
    expect(isRoutable('s138_notice')).toBe(true);
    expect(isRoutable('plaint')).toBe(true);
    expect(isRoutable('sale_deed')).toBe(true);
    expect(isRoutable('not_a_doc_type')).toBe(false);
    expect(LABEL_TO_ENGINE_DOC['Notice u/s 138 NI Act']).toBe('s138_notice');
    expect(LABEL_TO_ENGINE_DOC['Sale Deed']).toBe('sale_deed');
  });
});

describe('engine-field-map — passthrough (non-s.138 doc types)', () => {
  it('passes form keys through as engine keys (they are the same vocabulary)', () => {
    const { fields } = mapFormToEngine('sale_deed', {
      vendor_name: 'A',
      vendee_name: 'B',
      property_desc: 'flat',
      total_consideration: 2500000,
      to_be_registered: true,
    });
    expect(fields.vendor_name).toBe('A');
    expect(fields.vendee_name).toBe('B');
    expect(fields.total_consideration).toBe(2500000);
    expect(fields.to_be_registered).toBe(true);
  });

  it('prunes blank/undefined so an omitted field stays ABSENT (engine 422)', () => {
    const { fields } = mapFormToEngine('plaint', {
      plaintiff_name: 'ABC',
      defendant_names: ['XYZ'],
      cause_of_action_place: '   ', // blank -> absent
      interest_document_ref: undefined,
    });
    expect(fields.plaintiff_name).toBe('ABC');
    expect('cause_of_action_place' in fields).toBe(false);
    expect('interest_document_ref' in fields).toBe(false);
  });

  it('merges `extra` under the form (form wins)', () => {
    const { fields } = mapFormToEngine(
      'caveat',
      { caveator_name: 'C' },
      { place: 'Chennai', caveator_name: 'ignored' },
    );
    expect(fields.caveator_name).toBe('C'); // form overrides extra
    expect(fields.place).toBe('Chennai'); // extra fills the gap
  });

  it('every LABEL_TO_ENGINE_DOC target is routable', () => {
    // Standalone affidavit keeps its picker label but is deliberately not routed
    // until its generated form is switched on (see ROUTABLE_DOC_TYPES).
    const DELIBERATELY_UNROUTED = new Set(['affidavit']);
    for (const docType of Object.values(LABEL_TO_ENGINE_DOC)) {
      if (DELIBERATELY_UNROUTED.has(docType)) continue;
      expect(isRoutable(docType), docType).toBe(true);
    }
  });

  it('the TN/Madras court forms are routable via passthrough', () => {
    // A spread across the clusters: appointment, registry, process, bail-support,
    // interlocutory, and a court-issued instrument.
    for (const docType of [
      'vakalatnama', 'coding_sheet', 'process_application', 'bail_bond',
      'surrender_petition', 'adjournment_petition', 'summons', 'court_warrant',
    ]) {
      expect(isRoutable(docType)).toBe(true);
    }
    expect(LABEL_TO_ENGINE_DOC['Vakalatnama']).toBe('vakalatnama');
    expect(LABEL_TO_ENGINE_DOC['Court Warrant / Order']).toBe('court_warrant');
    // passthrough leaves an omitted field absent (engine 422), never invented.
    const { fields } = mapFormToEngine('surrender_petition', {
      accused_name: 'V', offence_section: 's.420 IPC', crime_no: 'Cr 5/26',
      identification_marks: ['mole'], case_ref: 'CMP 1', place: 'Chennai',
      accused_address: '   ', // blank -> absent
    });
    expect(fields.accused_name).toBe('V');
    expect(Array.isArray(fields.identification_marks)).toBe(true);
    expect('accused_address' in fields).toBe(false);
  });

  it('the Phase-3 coverage types are routable via passthrough with a contract entry', () => {
    const contract = engineDocContract as Record<string, { required?: string[] }>;
    for (const [label, docType] of [
      ['Quash Petition (s.528 BNSS)', 'quash_petition'],
      ['Criminal Revision Petition', 'criminal_revision'],
      ['Criminal Appeal (Against Conviction)', 'criminal_appeal'],
      ['First Appeal (s.96 CPC)', 'civil_first_appeal'],
      ['Civil Revision Petition', 'civil_revision'],
      ['Eviction Petition (TN Rent Act 2017)', 'hrcp_eviction'],
      ['Petition to Condone Delay (s.5 Limitation Act)', 'condone_delay_petition'],
      ['Amendment Application (O.VI R.17 CPC)', 'amendment_ia'],
      ['Counter Affidavit', 'counter_affidavit'],
    ] as const) {
      expect(LABEL_TO_ENGINE_DOC[label]).toBe(docType);
      expect(isRoutable(docType)).toBe(true);
      expect(contract[docType]?.required?.length ?? 0).toBeGreaterThan(0);
    }
    // contract-driven coercion: string -> int / bool / list for the eviction petition.
    const { fields } = mapFormToEngine('hrcp_eviction', {
      landlord_names: 'Lakshmi', tenant_names: 'Kumar', monthly_rent: '15,000',
      grounds: 'arrears_of_rent', written_tenancy_agreement: 'No', place: 'Chennai',
    });
    expect(fields.monthly_rent).toBe(15000);
    expect(Array.isArray(fields.grounds)).toBe(true);
    expect(fields.written_tenancy_agreement).toBe(false);
  });

  it('imported formats (contract `imported: true`) are routable under their engine title', () => {
    const imported = Object.entries(engineDocContract as Record<string, { title?: string; imported?: boolean }>)
      .filter(([, entry]) => entry.imported === true);
    for (const [docType, entry] of imported) {
      expect(isRoutable(docType)).toBe(true);
      expect(LABEL_TO_ENGINE_DOC[entry.title as string]).toBe(docType);
    }
    // built-in labels are never displaced by an imported title
    expect(LABEL_TO_ENGINE_DOC['Court Summons']).toBe('summons');
  });
});

describe('engine-field-map — bank/branch split (s.138)', () => {
  it('splits "Bank Branch" with no comma on the word Branch', () => {
    const { fields } = mapFormToEngine('s138_notice', { drawee_bank: 'Karur Vysya Bank Godown Street Branch' }, {});
    const c = (fields.cheques as any[])[0];
    expect(c.bank).toBe('Karur Vysya Bank');
    expect(c.branch).toBe('Godown Street Branch');
  });
  it('splits on the comma when present', () => {
    const { fields } = mapFormToEngine('s138_notice', { drawee_bank: 'HDFC Bank, Connaught Place' }, {});
    const c = (fields.cheques as any[])[0];
    expect(c.bank).toBe('HDFC Bank');
    expect(c.branch).toBe('Connaught Place');
  });
  it('bank-only leaves branch absent (a legitimate 422/ask)', () => {
    const { fields } = mapFormToEngine('s138_notice', { drawee_bank: 'HDFC Bank' }, {});
    const c = (fields.cheques as any[])[0];
    expect(c.bank).toBe('HDFC Bank');
    expect('branch' in c).toBe(false);
  });
});

// Contract-driven coercion: a GENERATED passthrough form submits everything as strings
// (Yes/No select, newline textarea, numeric string). mapFormToEngine must coerce these
// to the engine's native types (bool/int/list) using the contract, so a generated form
// routes with no per-doc mapper — while still dropping blanks (deliberate absence).
describe('passthrough contract-driven coercion (regular_bail)', () => {
  const bailForm = {
    accused_name: 'Dinesh Kumar @ Dinesh',
    accused_parentage: 'S/o Kumaravel',
    age: '34', // string -> int
    occupation: 'lorry driver',
    address: '47, Kamaraj Nagar, Avadi, Chennai 600054',
    fir_no: '812/2024',
    police_station: 'Avadi',
    district: 'Tiruvallur',
    sections: 'BNS s.303(2)\nBNS s.317(2)', // newline textarea -> string[]
    custody_since: '2024-09-16',
    as_on: '2024-12-20',
    prison: 'Puzhal Central Prison',
    chargesheet_filed: 'Yes', // select -> boolean true
    court_level: 'Principal Sessions Judge, Tiruvallur',
    bail_court: 'Principal Sessions Court, Tiruvallur',
    application_date: '2024-12-20',
    place: 'Chennai',
    is_successive: 'No', // select -> boolean false
    special_statute: '', // blank -> dropped (not sent)
  };

  it('coerces strings to engine-native bool / int / list', () => {
    const { fields } = mapFormToEngine('regular_bail', bailForm);
    expect(fields.age).toBe(34);
    expect(fields.sections).toEqual(['BNS s.303(2)', 'BNS s.317(2)']);
    expect(fields.chargesheet_filed).toBe(true);
    expect(fields.is_successive).toBe(false);
  });

  it('drops blank fields so the engine 422s rather than receiving a fabricated value', () => {
    const { fields } = mapFormToEngine('regular_bail', bailForm);
    expect('special_statute' in fields).toBe(false);
  });

  it('leaves string/date fields as-is', () => {
    const { fields } = mapFormToEngine('regular_bail', bailForm);
    expect(fields.accused_name).toBe('Dinesh Kumar @ Dinesh');
    expect(fields.custody_since).toBe('2024-09-16');
  });
});

describe('s138_complaint — flat cheque keys fold into the engine cheques[] list', () => {
  // Regression: the complaint's intake collects cheques as cheque_no / cheque_date
  // / cheque_amount / drawee_bank (+ _2.._N), NOT the generic cheques_0_number fold
  // keys. Without the bespoke mapper these silently dropped and the engine refused
  // "provide the cheque details" even with every cheque on record.
  const COMPLAINT_FORM = {
    complainant_name: 'Ambeth Arivukarasan',
    accused_name: 'R. Venkatesh Bhat',
    is_payee: 'Yes',
    cheque_no: '000102', cheque_date: '2026-04-25', cheque_amount: '3,00,000',
    drawee_bank: 'Karur Vysya Bank, Godown Street Branch, Chennai',
    cheque_no_2: '000103', cheque_date_2: '2026-04-29', cheque_amount_2: '2,00,000',
    drawee_bank_2: 'Karur Vysya Bank, Godown Street Branch, Chennai',
    presentation_date: '2026-07-15', memo_date: '2026-07-15', memo_received_date: '2026-07-15',
    dishonour_reason: 'Funds Insufficient',
    notice_date: '2026-07-17', notice_dispatch_date: '2026-07-17',
    filing_date: '2026-08-24', jurisdiction_basis: 'PNB Gopalapuram within jurisdiction',
    payee_bank_branch_in_jurisdiction: 'Yes', place: 'Chennai',
    itemise_documents: 'Yes', prayer_twice_amount: 'Yes',
  };

  it('folds every flat cheque row into cheques[] with drawer=accused, payee=complainant', () => {
    const { fields } = mapFormToEngine('s138_complaint', COMPLAINT_FORM);
    const cheques = fields.cheques as Array<Record<string, unknown>>;
    expect(Array.isArray(cheques)).toBe(true);
    expect(cheques).toHaveLength(2);
    expect(cheques[0]).toMatchObject({
      number: '000102', date: '2026-04-25', amount: 300000,
      bank: 'Karur Vysya Bank', drawer: 'R. Venkatesh Bhat', payee: 'Ambeth Arivukarasan',
    });
    expect(cheques[1]!.number).toBe('000103');
  });

  it('passes the new refinement flags and other fields through', () => {
    const { fields } = mapFormToEngine('s138_complaint', COMPLAINT_FORM);
    expect(fields.itemise_documents).toBe(true);
    expect(fields.prayer_twice_amount).toBe(true);
    expect(fields.is_payee).toBe(true);
    expect(fields.notice_date).toBe('2026-07-17');
    // Flat cheque keys must NOT leak through as stray top-level fields.
    expect('cheque_no' in fields).toBe(false);
    expect('drawee_bank_2' in fields).toBe(false);
  });

  it('s138_complaint_md_as_accused_no_2: folds additional_accused_<row>_* into additional_accused[] (r10)', () => {
    const { fields } = mapFormToEngine('s138_complaint', {
      ...COMPLAINT_FORM,
      accused_is_company: 'Yes',
      additional_accused_0_name: 'Mr. A. Karthik',
      additional_accused_0_description: 'Managing Director, M/s. Sunrise Foods Private Limited',
    });
    expect(fields.accused_is_company).toBe(true);
    expect(fields.additional_accused).toEqual([
      { name: 'Mr. A. Karthik', description: 'Managing Director, M/s. Sunrise Foods Private Limited' },
    ]);
    expect('additional_accused_0_name' in fields).toBe(false);
  });
});

describe('r15 affidavit authority', () => {
  it('test_affidavit_tahsildar_from_account: an empty forum takes the authority the brief names', async () => {
    const { withAffidavitAuthority } = await import('../engine-field-map');
    const account = 'Draft a general affidavit of Mr. K. Ramesh ... to be filed before the Tahsildar, Erode.';
    for (const court_name of ['', '[court to be provided]']) {
      const form: Record<string, string> = { court_name };
      withAffidavitAuthority('affidavit', form, account);
      expect(form.court_name).toBe('Tahsildar, Erode');
    }
    const named: Record<string, string> = { court_name: 'District Munsif Court, Erode' };
    withAffidavitAuthority('affidavit', named, account);
    expect(named.court_name).toBe('District Munsif Court, Erode');
    const other: Record<string, string> = {};
    withAffidavitAuthority('plaint', other, account);
    expect(other.court_name).toBeUndefined();
  });
});

describe('b1 brief signals', () => {
  it('test_s256_condone_absence_item9: "restore the case" sets restore_sought, never case_dismissed', async () => {
    const { withBriefSignals } = await import('../engine-field-map');
    const form: Record<string, string> = { post_for: 'evidence' };
    withBriefSignals('s256_condone_absence', form, 'condone the absence on 28.10.2026; restore the case and post it for evidence');
    expect(form.restore_sought).toBe('Yes');
    expect(form.case_dismissed).toBeUndefined();
    const plain: Record<string, string> = {};
    withBriefSignals('s256_condone_absence', plain, 'condone the absence and post it for evidence');
    expect(plain.restore_sought).toBeUndefined();
  });

  it('test_quash_petition_item5: a section the brief never cites is marked for confirmation', async () => {
    const { withBriefSignals } = await import('../engine-field-map');
    const account = 'Crime No. 45 of 2026 registered on 14.02.2026 alleging cruelty and dowry harassment';
    const form: Record<string, string> = { sections: 'Section 85 of the Bharatiya Nyaya Sanhita, 2023\nSection 4 of the Dowry Prohibition Act, 1961' };
    withBriefSignals('quash_petition', form, account);
    expect(form.sections).toBe('Section 85 of the Bharatiya Nyaya Sanhita, 2023 [to be confirmed against the FIR]\n'
      + 'Section 4 of the Dowry Prohibition Act, 1961 [to be confirmed against the FIR]');
    const given: Record<string, string> = { sections: 'Section 85 BNS\nSection 4 of the Dowry Prohibition Act, 1961' };
    withBriefSignals('quash_petition', given, 'registered under sections 85 and 4 of the D.P. Act');
    expect(given.sections).toBe('Section 85 BNS\nSection 4 of the Dowry Prohibition Act, 1961');
    const ipc: Record<string, string> = { sections: '498A IPC' };
    withBriefSignals('quash_petition', ipc, 'an FIR under 498A IPC');
    expect(ipc.sections).toBe('498A IPC');
    const gap: Record<string, string> = { sections: '[sections to be provided]' };
    withBriefSignals('quash_petition', gap, account);
    expect(gap.sections).toBe('[sections to be provided]');
  });
});


describe('brief signals for the remaining v2 checklist items', () => {
  it('test_criminal_appeal_item2: appellant particulars from the brief', async () => {
    const { withBriefSignals } = await import('../engine-field-map');
    const form: Record<string, string> = {};
    withBriefSignals('criminal_appeal', form, 'My client, Mr. S. Murugesan, aged 45, a lorry driver from Manachanallur, Tiruchirappalli District, was convicted by the court.');
    expect(form).toEqual({ appellant_age: '45', appellant_occupation: 'lorry driver', appellant_address: 'Manachanallur, Tiruchirappalli District' });
  });

  it('test_specific_performance_item3: "registered" from the brief', async () => {
    const { withBriefSignals } = await import('../engine-field-map');
    const form: Record<string, string> = {};
    withBriefSignals('specific_performance', form, 'entered into a registered sale agreement dated 15.03.2025');
    expect(form.agreement_registered).toBe('Yes');
    const plain: Record<string, string> = {};
    withBriefSignals('specific_performance', plain, 'entered into a sale agreement dated 15.03.2025');
    expect(plain.agreement_registered).toBeUndefined();
  });

  it('test_indigent_application_item9_10_11: value, share, property and co-heirs from the brief', async () => {
    const { withBriefSignals } = await import('../engine-field-map');
    const form: Record<string, string> = { property_value: '[value to be provided]' };
    withBriefSignals('indigent_application', form, "partition of her husband's one-third share in the family properties, about 3 acres of dry land and a tiled house at Sankarapuram village, worth roughly Rs. 18,00,000 in all. His brothers refused any share to her or her two minor children.");
    expect(form.property_value).toBe('1800000');
    expect(form.share_claimed).toBe('one-third share');
    expect(form.suit_property_schedule).toContain('3 acres of dry land and a tiled house at Sankarapuram village');
    expect(form.co_heirs).toBe('her two minor children');
  });
});

describe('an amount with paise is never 100 times as much', () => {
  const principal = (v: string) => mapFormToEngine('plaint', { principal: v }).fields.principal;
  const cheque = (v: string) => (mapFormToEngine('s138_notice', { cheque_no: '1', cheque_amount: v }).fields.cheques as Array<{ amount: number }>)[0]!.amount;

  it.each([
    ['48,320.75', 48320], ['Rs. 48,320.75', 48320], ['50000.00', 50000], ['5,00,000.00', 500000], ['2,45,750.5', 245750], ['Rs. 2,45,750.50/-', 245750],
    ['4,75,000', 475000], ['475000', 475000], ['Rs.1,25,000/-', 125000], ['1.25.000', 125000],
    ['3,00,000 .00', 300000], ['4,75,000=00', 475000], ['Rs. 4,75,000 = 00', 475000], ['48,320 and 75 paise', 48320], ['Rs. 500 & 50 ps.', 500], ['48,320.75 paise', 48320], ['48320 paise', 48320],
  ])('%s is %i', (said, is) => {
    expect(principal(said)).toBe(is);
    expect(cheque(said)).toBe(is);
  });

  it('a rate that is not a whole number stays open; it is not 125 percent and not 12', () => {
    const rate = (v: string) => mapFormToEngine('plaint', { principal: '50000', interest_rate: v }).fields.interest_rate;
    expect(rate('12')).toBe(12);
    expect(rate('18%')).toBe(18);
    expect(rate('24.00')).toBe(24);
    expect(rate('12.5')).toBeUndefined();
    expect(rate('10.25% per annum')).toBeUndefined();
  });
});
