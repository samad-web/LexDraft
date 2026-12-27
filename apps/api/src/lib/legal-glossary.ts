// =============================================================================
// Legal word lists for translated drafts (build-docs/features/regional-languages.md).
//
// The translator is told to use these terms, so a draft uses the words the courts
// of that State use, the same way every time. Added 2026-12-26 after a test of all
// 84 formats in Tamil found terms such as "custody" rendered as காப்புரிமை
// (copyright) and "proviso" rendered three different ways.
//
// A term with no settled equivalent is written in the language with the English
// term in brackets after it, the usual practice in bilingual pleadings.
// =============================================================================

import type { DraftLang } from '../services/draft-translate.service';

type Glossary = ReadonlyArray<readonly [english: string, term: string]>;

const TA: Glossary = [
  // parties
  ['Petitioner', 'மனுதாரர்'],
  ['Respondent', 'எதிர்மனுதாரர்'],
  ['Plaintiff', 'வாதி'],
  ['Defendant', 'பிரதிவாதி'],
  ['Complainant', 'புகார்தாரர்'],
  ['Accused (A1, A2 …)', 'எதிரி (முதல் எதிரி, இரண்டாம் எதிரி …)'],
  ['Appellant', 'மேல்முறையீட்டாளர்'],
  ['Deponent', 'சத்தியப் பிரமாணம் செய்பவர்'],
  ['Advocate', 'வழக்கறிஞர்'],
  ['Surety', 'பிணையாளர்'],
  ['Landlord (of a building)', 'கட்டட உரிமையாளர்'],
  ['Tenant (of a building)', 'வாடகைதாரர்'],
  ['Vendor / Purchaser', 'கிரயம் கொடுப்பவர் / கிரயம் பெறுபவர்'],
  ['Executant', 'எழுதிக் கொடுப்பவர்'],
  ['S/o, D/o, W/o; "parentage" (father\'s or husband\'s name)', 'மகன், மகள், மனைவி; தந்தை/கணவர் பெயர் (keep both when the English allows both)'],
  // courts
  ['District Munsif Court', 'மாவட்ட உரிமையியல் நீதிமன்றம்'],
  ['Sub Court', 'சார்பு நீதிமன்றம்'],
  ['Principal District Court', 'முதன்மை மாவட்ட நீதிமன்றம்'],
  ['Court of Session / Sessions Court', 'அமர்வு நீதிமன்றம்'],
  ['Judicial Magistrate', 'குற்றவியல் நீதித்துறை நடுவர்'],
  ['Family Court', 'குடும்ப நல நீதிமன்றம்'],
  ['Rent Controller / Rent Court', 'வாடகைக் கட்டுப்பாட்டு அலுவலர் / வாடகை நீதிமன்றம்'],
  // documents and proceedings
  ['Plaint', 'வழக்குரை'],
  ['Written statement', 'எதிர்வழக்குரை (written statement)'],
  ['Suit', 'வழக்கு'],
  ['Affidavit', 'பிரமாணப் பத்திரம்'],
  ['Vakalatnama', 'வக்காலத்து'],
  ['Interlocutory application (I.A.)', 'இடைமனு'],
  ['Injunction / temporary injunction / permanent injunction', 'உறுத்துக் கட்டளை / இடைக்கால உறுத்துக் கட்டளை / நிரந்தர உறுத்துக் கட்டளை'],
  ['Decree', 'தீர்ப்பாணை'],
  ['Judgment', 'தீர்ப்பு'],
  ['Appeal', 'மேல்முறையீடு'],
  ['Revision', 'சீராய்வு'],
  ['Execution petition', 'நிறைவேற்று மனு'],
  ['Summons', 'அழைப்பாணை'],
  ['Warrant', 'பிடியாணை'],
  ['Contempt of court', 'நீதிமன்ற அவமதிப்பு'],
  ['Legal notice', 'வழக்கறிஞர் அறிவிப்பு'],
  ['Exhibit', 'சான்றாவணம்'],
  ['Service of a notice or summons; "served"', 'சார்வு; சார்வு செய்யப்பட்டது (not சார்பு, which means "on behalf of")'],
  ['In favour of (a deed or document executed in favour of a person)', '…க்கு எழுதிக் கொடுக்கப்படுகிறது / …பெயரில் (never ஆதரவாக, which means "in support of")'],
  ['Decree / order in favour of the plaintiff', 'வாதிக்குச் சாதகமாக (never ஆதரவாக)'],
  ['Notary public', 'நோட்டரி பப்ளிக்'],
  ['Patta', 'பட்டா'],
  ['Cause of action', 'வழக்கெழு காரணம்'],
  ['Jurisdiction', 'அதிகார வரம்பு'],
  ['Limitation', 'காலவரம்பு'],
  ['Condonation of delay', 'தாமதத்தை மன்னித்தல்'],
  ['Court fee', 'நீதிமன்றக் கட்டணம்'],
  ['Proviso', 'வரம்புரை'],
  ['Code of Civil Procedure (only where the line itself translates the name)', 'உரிமையியல் நடைமுறைச் சட்டம்'],
  // criminal
  ['Bail / anticipatory bail', 'பிணை / முன்பிணை'],
  ['Default bail (statutory bail)', 'கட்டாயப் பிணை (default bail)'],
  ['Bail bond', 'பிணைப் பத்திரம்'],
  ['Judicial custody / police custody (of an accused)', 'நீதிமன்றக் காவல் / காவல் துறைக் காவல்'],
  ['First Information Report (FIR)', 'முதல் தகவல் அறிக்கை'],
  ['Charge sheet (final report)', 'குற்றப்பத்திரிகை'],
  ['Police station', 'காவல் நிலையம்'],
  ['Quash', 'ரத்து செய்தல்'],
  // cheques
  ['Cheque / dishonour of cheque', 'காசோலை / காசோலை மறுக்கப்படுதல்'],
  ['Drawer of the cheque', 'காசோலை வழங்கியவர்'],
  ['Holder in due course', 'முறையான உடைமையாளர் (holder in due course)'],
  // family
  ['Custody of a child', 'குழந்தையின் பாதுகாவல் (never காப்புரிமை, which means copyright)'],
  ['Visitation rights', 'குழந்தையைச் சந்திக்கும் உரிமை'],
  ['Maintenance', 'ஜீவனாம்சம்'],
  ['Divorce / mutual consent', 'விவாகரத்து / பரஸ்பர சம்மதம்'],
  ['Restitution of conjugal rights', 'தாம்பத்திய உரிமைகளை மீட்டளித்தல் (restitution of conjugal rights)'],
  ['Judicial separation', 'நீதிமுறைப் பிரிவு (judicial separation)'],
  ['Domestic violence', 'குடும்ப வன்முறை'],
  // property and deeds
  ['Sale deed / agreement for sale', 'கிரயப் பத்திரம் / கிரய ஒப்பந்தம்'],
  ['Gift deed / settlement deed', 'தானப் பத்திரம் / செட்டில்மெண்ட் பத்திரம்'],
  ['Lease deed', 'குத்தகைப் பத்திரம்'],
  ['Mortgage', 'அடமானம்'],
  ['Release / relinquishment deed', 'விடுதலைப் பத்திரம்'],
  ['Partnership deed', 'கூட்டாண்மைப் பத்திரம்'],
  ['Power of attorney', 'அதிகார ஆவணம் (power of attorney)'],
  ['Will', 'உயில்'],
  ['Schedule property', 'அட்டவணைச் சொத்து'],
  ['Easement / right of way', 'பாத்தியதை உரிமை (easement) / வழிப் பாத்தியதை'],
  ['Eviction', 'வெளியேற்றம்'],
  ['Tenantable (a shop or office)', 'பயன்படுத்தத் தகுந்த நிலையில் (not குடியிருக்கத் தகுந்த, which is only for a residence)'],
  ['Witness', 'சாட்சி'],
];

const GLOSSARIES: Partial<Record<DraftLang, Glossary>> = { TA };

/** The word list as prompt text, or '' for a language without one yet. */
export function glossaryPrompt(lang: DraftLang): string {
  const g = GLOSSARIES[lang];
  if (!g) return '';
  return `\n\nUse these terms (English → term) wherever the English line has the concept:\n${g.map(([en, t]) => `- ${en} → ${t}`).join('\n')}`;
}
