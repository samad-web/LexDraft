// Public, crawlable pages. One source for the HTML, sitemap and llms.txt.
// Rules (enforced by seo.test.mjs): title <= 60 chars, keyword first, brand
// last; description 120-155 chars ending in a concrete hook; `answer` is the
// 40-70 word direct answer engines quote. Every claim must match what the
// product does today (build-docs/MEMORY.md, 2026-11-13). `draft: true` pages
// are not built until the user has read them.

// Paid pricing switch (pricing v4, now v5: build-docs/features/pricing-v5.md).
// True since paid plans went live: it swaps the offer line on every page and
// publishes /pricing. seo.test.mjs checks both settings.
export const PRICING_LIVE = true;

// Pricing v5. Mirrors apps/api/src/lib/plans.ts (seo.test.mjs keeps them in
// step). Rupees a month / a year, GST extra; credits = AI credits a month.
export const V5 = {
  advocate: { name: 'Advocate', monthly: 699, yearly: 7689, credits: 150, seats: 1 },
  chambers: { name: 'Chambers', monthly: 1699, yearly: 18689, credits: 350, seats: 3 },
  law_firm: { name: 'Firm', monthly: 3699, yearly: 40689, credits: 750, seats: 8 },
  munshi: { name: 'Munshi seat', monthly: 149, yearly: 1639 },
};
const inr = (n) => `₹${n.toLocaleString('en-IN')}`;

/** The offer, before and after paid plans go live. */
export function offerFor(live) {
  return live
    ? {
        hook: `Plans from ${inr(V5.advocate.monthly)} + GST a month.`,
        line: `Plans from ${inr(V5.advocate.monthly)} + GST a month. Accounts on the free launch stay free until 1 June 2027.`,
        cost: `Plans start at ${inr(V5.advocate.monthly)} a month plus GST. Advocates who joined during the free launch stay free until 1 June 2027.`,
      }
    : {
        hook: 'Free for solo advocates till June 2027.',
        line: 'Free for solo advocates and law students until 1 June 2027. Firms get a 14-day trial.',
        cost: 'It is free for solo advocates and law students until 1 June 2027, and firms get a 14-day trial.',
      };
}
export const OFFER = offerFor(PRICING_LIVE);

/** @returns {Array<Record<string, any>>} */
export function buildPages(v4 = PRICING_LIVE) {
const { hook: FREE, cost: COST } = offerFor(v4);
const plans = ['advocate', 'chambers', 'law_firm'].map((k) => V5[k]);
return [
  // Libraries: the renderer adds a card for every published page of `lists`.
  {
    slug: 'legal-formats',
    kind: 'library',
    lists: 'format',
    listTitle: 'legal formats',
    nav: 'Formats',
    crumb: 'Legal formats',
    updated: '2026-11-30',
    title: 'Legal Formats for Indian Courts and Advocates | DifAi',
    description: `Legal formats for Indian advocates: notices, petitions, bail, plaints, deeds and affidavits, each part explained. ${FREE}`,
    h1: 'Legal formats for Indian advocates',
    answer:
      "This library holds DifAi's public formats for Indian courts: legal notices, bail and criminal petitions, plaints and civil applications, family petitions, deeds and affidavits. Each page shows the full layout with blanks, explains every part, names the governing sections and links the bare Act. DifAi drafts any of them with your facts, in Word and PDF.",
    body: `
<p>Pick a format below. To draft one with your client's facts, describe the matter in DifAi: it fills the format, asks for anything missing, and leaves gaps as marked blanks instead of guessing.</p>`,
    faq: [
      { q: 'Can I download these formats in Word?', a: 'Each page shows the format to read and copy. To get a finished draft with your facts as a Word or PDF file, draft it in DifAi.' },
      { q: 'Are these formats for a particular court?', a: 'They follow the layout Indian courts expect. Where a court uses its own heading or numbering, the page says so, with Madras High Court and Tamil Nadu practice shown where they differ.' },
    ],
  },
  {
    slug: 'legal-guides',
    kind: 'library',
    lists: 'guide',
    listTitle: 'legal guides',
    nav: 'Guides',
    crumb: 'Legal guides',
    updated: '2026-11-30',
    title: 'Legal Guides for Indian Advocates | DifAi',
    description: `Legal guides for Indian advocates: limitation periods, notices, cheque bounce, eCourts and BNSS, with sources. ${FREE}`,
    h1: 'Legal guides for Indian advocates',
    answer:
      "DifAi's legal guides answer the questions Indian advocates search most: limitation periods for suits, appeals and complaints, notices under Section 80 CPC and Section 138 NI Act, eCourts case status, and the new BNSS procedure. Each guide quotes the section, links the bare Act on India Code and shows the date it was last checked.",
    body: `
<p>Every guide is general information, not legal advice, and names the date it was last checked against the Act. Spotted an error on any guide? Each one has a link to report it.</p>`,
    faq: [
      { q: 'How often are the guides checked?', a: 'Each guide shows the date it was last checked against the bare Act. Guides are rechecked when the law changes.' },
      { q: 'Can DifAi work out a limitation date for me?', a: 'Yes. The DifAi limitation calculator works out the last date and tracks it with reminders.' },
    ],
  },
  {
    slug: 'legal-notice-drafting',
    kind: 'feature',
    nav: 'Notices',
    crumb: 'Legal notice drafting',
    updated: '2026-11-13',
    title: 'Legal Notice Drafting Software for Advocates | DifAi',
    description: `Draft cheque bounce, Section 80 CPC, eviction and recovery notices in Indian format in minutes. Exports to Word. ${FREE}`,
    h1: 'Legal notice drafting for Indian advocates',
    answer:
      'DifAi drafts legal notices in the formats Indian advocates use: Section 138 cheque bounce notices and replies, Section 80 CPC notices to the Government, Section 106 notices to quit, and general demand notices. You describe the facts in plain words, DifAi asks for anything missing, and you get an editable Word draft.',
    body: `
<h2>Notices DifAi drafts</h2>
<table>
<tr><th>Notice</th><th>Typical use</th></tr>
<tr><td>Section 138 NI Act demand notice</td><td>Cheque dishonoured for insufficient funds or "exceeds arrangement"</td></tr>
<tr><td>Reply to a Section 138 notice</td><td>Your client received a cheque bounce notice</td></tr>
<tr><td>Section 80 CPC notice</td><td>Before suing the Government or a public officer</td></tr>
<tr><td>Section 106 Transfer of Property Act notice</td><td>Terminating a tenancy or lease</td></tr>
<tr><td>General legal / demand notice</td><td>Money recovery, breach of contract, defamation, any other demand</td></tr>
</table>
<h2>How it works</h2>
<ol>
<li><strong>Describe the matter.</strong> Type or dictate the facts as you would brief a junior: parties, dates, amounts, what went wrong.</li>
<li><strong>Fill the gaps.</strong> DifAi checks the brief against what the notice needs (for a cheque bounce: cheque number, bank, return memo date) and asks only for what is missing.</li>
<li><strong>Get the draft.</strong> A complete notice with the statutory provisions cited, in the layout advocates use, ready to edit in Word.</li>
</ol>
<p>DifAi never invents facts. Anything you didn't provide stays as a marked blank, such as <em>[date of return memo]</em>, so nothing wrong goes out under your name.</p>
<h2>Beyond notices</h2>
<p>The same flow drafts plaints, written statements, bail applications, petitions, affidavits and deeds: 84 built-in Indian formats, and any other document on request. See <a href="/plaint-drafting">plaint and pleading drafting</a>.</p>`,
    faq: [
      { q: 'Can DifAi draft a cheque bounce notice under Section 138?', a: 'Yes. Give the cheque details, the bank return memo date and the amount, and DifAi drafts the demand notice with the 15-day payment period. It also drafts replies to a Section 138 notice.' },
      { q: 'Is the notice in a format I can edit?', a: 'Yes. Every draft downloads as a Word document, so you can change wording, add your letterhead and sign it as usual.' },
      { q: 'Does DifAi send the notice for me?', a: 'No. You review, sign and send the notice yourself by registered post, courier or email, as the law and your practice require.' },
    ],
  },
  {
    slug: 'plaint-drafting',
    kind: 'feature',
    nav: 'Pleadings',
    crumb: 'Plaint and pleading drafting',
    updated: '2026-11-13',
    title: 'Plaint & Petition Drafting Software for India | DifAi',
    description: `Plaints, written statements, bail and writ petitions in Indian court formats. Missing facts flagged, not invented. ${FREE}`,
    h1: 'Plaint, petition and pleading drafting in Indian court formats',
    answer:
      'DifAi drafts civil and criminal pleadings in Indian court formats: plaints, written statements, summary suits under Order XXXVII, injunction and eviction suits, bail and anticipatory bail applications, writ and quash petitions, and more. You give the facts once and DifAi produces a structured Word draft with cause of action, jurisdiction, valuation and prayer sections.',
    body: `
<h2>Pleadings and petitions covered</h2>
<ul>
<li><strong>Civil:</strong> plaint, written statement, summary suit (Order XXXVII CPC), specific performance, permanent injunction, ejectment, execution application, civil revision and first appeal, caveat, condonation of delay.</li>
<li><strong>Criminal:</strong> regular, anticipatory and default bail, Section 138 complaint, criminal revision and appeal, quash petition, surrender and recall petitions.</li>
<li><strong>Family:</strong> contested and mutual-consent divorce, maintenance, restitution of conjugal rights, domestic violence application.</li>
<li><strong>Constitutional and other:</strong> writ petitions, special leave petitions, transfer petitions, motor accident claims, consumer complaints.</li>
<li><strong>Deeds and affidavits:</strong> sale, gift, lease, mortgage and partnership deeds, power of attorney, wills, affidavits, vakalatnama.</li>
</ul>
<p>That is 84 built-in formats. For anything else, ask in plain words and DifAi drafts it to the same standard.</p>
<h2>Built for how advocates actually draft</h2>
<ul>
<li><strong>Structure first.</strong> Every pleading follows the order courts expect: cause title, facts, cause of action, jurisdiction, limitation, valuation and court fee, prayer, verification.</li>
<li><strong>No invented facts.</strong> Anything missing from your brief is marked as a blank for you to fill.</li>
<li><strong>Points to verify.</strong> Statutory citations are listed separately so you can check them before filing.</li>
<li><strong>Word output.</strong> Edit freely, keep your chamber's style.</li>
</ul>`,
    faq: [
      { q: 'Which courts are the formats for?', a: 'The formats follow Indian court practice, with Tamil Nadu and Madras High Court formats first and all-India law where it applies. You can also upload your own chamber formats.' },
      { q: 'Should I still check the draft?', a: 'Yes. DifAi gives you a complete first draft and lists the points to verify, but the advocate is responsible for every filing.' },
    ],
  },
  {
    slug: 'ecourts-case-status',
    kind: 'feature',
    nav: 'Case tracking',
    crumb: 'eCourts case tracking',
    updated: '2026-11-13',
    title: 'eCourts Case Status Tracker for Advocates | DifAi',
    description: `Add a CNR number once and DifAi syncs hearing dates from eCourts twice a day, with reminders before each hearing. ${FREE}`,
    h1: 'Track eCourts case status by CNR number, automatically',
    answer:
      "DifAi tracks your District Court and High Court cases through eCourts. Add each case's 16-character CNR number once; DifAi checks eCourts every morning and evening, updates the next hearing date and stage, and sends you one summary of what changed, plus a reminder before each hearing.",
    body: `
<h2>What DifAi does with a CNR number</h2>
<ul>
<li><strong>Links the case</strong> to eCourts and fills in court, parties, case type and stage.</li>
<li><strong>Syncs twice a day</strong>, at 9 AM and 7 PM IST. When eCourts is down, DifAi retries every 30 minutes instead of giving up.</li>
<li><strong>Builds your diary</strong> of hearings, judgments and filings, with a reminder the morning of each hearing.</li>
<li><strong>Sends one summary per run</strong> of what changed across all your cases, not one alert per case.</li>
</ul>
<h2>Searching eCourts</h2>
<p>You can also search eCourts by case type, by advocate Bar enrolment number, and for court orders by party, case or date, without leaving DifAi.</p>
<h2>Where is my CNR number?</h2>
<p>The CNR (Case Number Record) is a 16-character code printed on the case status page and on orders, for example <em>TNCH010012342024</em>. Each case has one, and it never changes.</p>`,
    faq: [
      { q: 'Which courts can DifAi track?', a: 'District Courts and High Courts listed on eCourts. Supreme Court and tribunal cases are not tracked automatically today.' },
      { q: 'What if eCourts is down?', a: 'DifAi retries every 30 minutes, up to seven times, and tells you if a case could not be refreshed.' },
      { q: 'Is it on my phone?', a: 'Yes. DifAi runs in the browser and as an Android app, with hearing reminders as notifications.' },
    ],
  },
  {
    slug: 'contract-review',
    kind: 'feature',
    nav: null,
    crumb: 'Contract review',
    updated: '2026-11-13',
    title: 'AI Contract Review for Indian Lawyers | DifAi',
    description: `Upload a contract, get clause-by-clause risks, a risk score and suggested redlines, then send it for approval. ${FREE}`,
    h1: 'AI contract review, clause by clause',
    answer:
      'DifAi reviews a contract clause by clause and returns each risk it finds, how serious it is, and a suggested redline or counter-clause, along with an overall risk score. You can attach the review to a matter and assign it to a colleague, who approves it or asks for changes.',
    body: `
<h2>What a review gives you</h2>
<ul>
<li><strong>Findings per clause:</strong> termination, indemnity, liability caps, payment, jurisdiction and arbitration, data protection (DPDP Act 2023), and anything unusual.</li>
<li><strong>A suggested fix</strong> for each finding: a redline or counter-clause you can adapt.</li>
<li><strong>A risk score</strong> for the contract as a whole.</li>
<li><strong>An approval step:</strong> assign the review, then record "approved" or "changes requested".</li>
</ul>
<p>The AI score is advisory. The advocate's decision is what counts, and DifAi records who made it.</p>`,
    faq: [
      { q: 'Which contracts can I review?', a: 'Any commercial contract in English: services, supply, employment, leases, NDAs, shareholder and partnership agreements.' },
      { q: 'Is my client\'s contract kept private?', a: 'Reviews are stored per firm, visible only to your firm, on servers in India.' },
    ],
  },
  {
    slug: 'limitation-calculator',
    kind: 'feature',
    nav: 'Limitation',
    crumb: 'Limitation calculator',
    updated: '2026-11-13',
    title: 'Limitation Period Calculator & Tracker India | DifAi',
    description: `Limitation Act 1963 and NI Act deadlines calculated, with alerts 90, 30, 7 and 1 day before they fall. ${FREE}`,
    h1: 'Limitation period calculator and deadline tracker',
    answer:
      'DifAi calculates limitation deadlines for the most-used articles of the Limitation Act, 1963 and the Section 138 NI Act timeline, then tracks each deadline and alerts you 90, 30, 7 and 1 day before it falls. Each result shows the article relied on, so you can check it against the bare Act.',
    body: `
<h2>How it works</h2>
<ol>
<li>Pick the type of suit or application, and enter the date the period starts (for example, the date the loan was given or the return memo was received).</li>
<li>DifAi shows the deadline, the article of Schedule I it used, and warnings, for example when the last day falls on a weekend (Section 4 may extend it to the next working day).</li>
<li>Save it against the matter. DifAi alerts you at 90, 30, 7 and 1 day, by notification and, in the last week, by email.</li>
</ol>
<h2>Cheque bounce timeline (Section 138 NI Act)</h2>
<table>
<tr><th>Step</th><th>Time allowed</th></tr>
<tr><td>Send demand notice to the drawer</td><td>Within 30 days of receiving the bank's return memo</td></tr>
<tr><td>Drawer's time to pay</td><td>15 days from receiving the notice</td></tr>
<tr><td>File the complaint</td><td>Within one month after the 15 days end</td></tr>
</table>
<p class="note">Coverage is the most-used articles, not every article. Always confirm the period for your specific facts.</p>`,
    faq: [
      { q: 'Does it cover every article of the Limitation Act?', a: 'No. It covers the most-used articles of Schedule I and the Section 138 NI Act timeline. Each result cites its article so you can verify it.' },
      { q: 'Does it account for court holidays?', a: 'It warns when a deadline lands on a weekend so you can check Section 4. Confirm court holidays with your court calendar.' },
    ],
  },
  {
    slug: 'advocate-diary',
    kind: 'feature',
    nav: null,
    crumb: 'Advocate diary app',
    updated: '2026-11-13',
    title: 'Advocate Diary App: Hearings & Case Dates | DifAi',
    description: `An advocate diary that fills itself from eCourts: hearings, judgments and filings, with reminders on Android. ${FREE}`,
    h1: 'A digital advocate diary that fills itself',
    answer:
      "DifAi's diary lists every hearing, judgment and filing date across your matters, filled in automatically from eCourts for cases with a CNR number and editable by hand for the rest. It reminds you on the morning of each hearing and lets you ask a colleague to cover a hearing you can't attend.",
    body: `
<h2>Why advocates switch from the paper diary</h2>
<ul>
<li><strong>Dates update themselves</strong> from eCourts, twice a day, so the next date is never copied wrongly.</li>
<li><strong>Filter by kind:</strong> hearings, judgments, filings.</li>
<li><strong>Ask for cover</strong> on a hearing and send the details to a colleague in one step.</li>
<li><strong>Everything links back</strong> to the matter, its documents and drafts.</li>
<li><strong>On your phone</strong> with the Android app, and in any browser.</li>
</ul>
<p>Pair it with <a href="/ecourts-case-status">eCourts case tracking</a> and the <a href="/limitation-calculator">limitation tracker</a> so no date is missed.</p>`,
    faq: [
      { q: 'Can I add cases that are not on eCourts?', a: 'Yes. Add the dates by hand; they appear in the same diary with the same reminders.' },
    ],
  },
  {
    slug: 'faq',
    kind: 'hub',
    nav: 'FAQ',
    crumb: 'FAQ',
    updated: '2026-11-13',
    title: 'DifAi FAQ: Pricing, Data, Courts, Languages',
    description: `What DifAi costs, where data is stored, which courts it tracks, how eFiling works and which languages it drafts in. ${FREE}`,
    h1: 'Frequently asked questions about DifAi',
    answer:
      `DifAi is legal drafting and practice management software for Indian advocates. ${COST} Data is stored in India. It drafts in English, tracks District and High Court cases through eCourts, and runs on the web and Android.`,
    body: '',
    faq: [
      { q: 'How much does DifAi cost?', a: v4 ? `${COST} See the pricing page for every plan.` : 'Solo advocates and law students use DifAi free until 1 June 2027. Firms get a 14-day free trial, then a paid plan.' },
      { q: 'Where is my data stored?', a: 'In India, on our servers in Mumbai, in compliance with the DPDP Act 2023. Backups are encrypted at rest and in transit.' },
      { q: 'Which courts are supported?', a: 'Case tracking works for District Courts and High Courts through eCourts. Drafting covers pleadings before courts, tribunals and commissions.' },
      { q: 'How does eFiling work?', a: 'DifAi prepares the court-ready PDF, then signs in to the eCourts eFiling portal with your own login and fills the case details. You complete the Aadhaar eSign, court-fee payment and final submit on the portal.' },
      { q: 'Which languages does DifAi draft in?', a: 'Drafting is in English today. Mock Arguments can answer in Hindi, Tamil and other Indian languages. Drafting in regional languages is planned.' },
      { q: 'Does DifAi make up facts or case law?', a: 'It is built not to. Missing facts stay as marked blanks, and statutory citations are listed for you to verify before filing.' },
      { q: 'Is there a mobile app?', a: 'Yes, an Android app with hearing reminders. On iPhone, use DifAi in the browser.' },
    ],
  },
  {
    slug: 'ai-for-advocates-india',
    kind: 'solution',
    crumb: 'AI for advocates',
    updated: '2026-11-30',
    title: 'AI for Advocates in India: Drafts and eCourts Cases | DifAi',
    description: `AI for Indian advocates: court-format drafts that never invent facts, and your eCourts cases tracked for you. ${FREE}`,
    h1: 'AI for advocates in India that drafts and tracks your cases',
    answer:
      'For an Indian advocate, useful AI has to know Indian court formats and your own cases. DifAi drafts notices, plaints, bail and writ petitions, affidavits and deeds from the facts you give, never fills in what you did not give, and keeps your District Court and High Court cases in sync with eCourts, with hearing reminders.',
    body: `
<h2>What AI can do in an advocate's day</h2>
<table>
<tr><th>Task</th><th>How DifAi helps</th></tr>
<tr><td>Drafting a notice, plaint or petition</td><td>Describe the matter in plain words or dictate it; get a complete draft in Indian court format, ready to edit in Word</td></tr>
<tr><td>A client who needs the regional language</td><td>Translate a district-court draft into 11 Indian languages, including Tamil, Hindi, Telugu and Kannada</td></tr>
<tr><td>Knowing tomorrow's hearings</td><td>Cases synced from eCourts every morning and evening; a brief of the day's hearings at 7 AM and tomorrow's list each evening</td></tr>
<tr><td>Limitation dates</td><td>Limitation Act and NI Act deadlines calculated, with alerts 90, 30, 7 and 1 day before</td></tr>
<tr><td>A long contract from a client</td><td>Clause-by-clause risks with suggested redlines</td></tr>
</table>
<h2>Where general AI chatbots go wrong for advocates</h2>
<ul>
<li><strong>They fill gaps with guesses.</strong> A made-up date or amount in a notice is worse than a blank. DifAi leaves a marked blank, such as <em>[date of return memo]</em>, and asks you for it.</li>
<li><strong>They don't know Indian formats.</strong> DifAi drafts into 84 built-in Indian court formats, with the cause title, verification and prayer where the court expects them.</li>
<li><strong>They don't know your cases.</strong> DifAi works from your matters and your eCourts data, so drafts and reminders are about your actual cases.</li>
</ul>
<h2>What stays with you</h2>
<p>You review, sign and file every document. DifAi is a drafting and practice tool for advocates; it does not give legal advice to clients or file in court for you.</p>`,
    faq: [
      { q: 'Is AI drafting safe for court documents?', a: 'It is safe when the tool does not invent facts and you review the draft. DifAi drafts only from what you give it, marks anything missing as a blank, and every draft is yours to edit before it is signed.' },
      { q: 'Can AI draft in Tamil or Hindi?', a: 'Yes. DifAi drafts in English and translates district-court drafts into 11 Indian languages, including Tamil and Hindi. High Court and Supreme Court drafts stay in English.' },
      { q: 'Do I need to be good with technology?', a: 'No. You describe the matter as you would brief a junior, by typing or dictating, and DifAi asks for anything it needs.' },
    ],
  },
  {
    slug: 'legal-drafting-software-india',
    kind: 'solution',
    crumb: 'Legal drafting software',
    updated: '2026-11-30',
    title: 'Legal Drafting Software for Indian Courts | DifAi',
    description: `Notices, plaints, bail and writ petitions, affidavits and deeds in Indian court formats. Gaps marked, not invented. ${FREE}`,
    h1: 'Legal drafting software built for Indian courts',
    answer:
      'DifAi is legal drafting software for Indian advocates. It has 84 built-in Indian court formats, from legal notices and plaints to bail applications, writ petitions, affidavits, vakalatnamas and deeds, and drafts any other document on request. You give the facts; DifAi fills the format, marks anything missing, and gives you an editable Word file.',
    body: `
<h2>What DifAi drafts</h2>
<table>
<tr><th>Family</th><th>Examples</th></tr>
<tr><td>Notices</td><td>Section 138 cheque bounce notice and reply, Section 80 CPC notice, Section 106 TPA notice to quit, general demand notice</td></tr>
<tr><td>Civil pleadings</td><td>Plaint, written statement, summary suit, injunction, specific performance, execution application, civil appeal and revision</td></tr>
<tr><td>Criminal</td><td>Regular bail, anticipatory bail, default bail, quash petition, criminal appeal and revision, Section 138 complaint</td></tr>
<tr><td>Writs and High Court</td><td>Writ petition, criminal writ, contempt petition, transfer petition, special leave petition</td></tr>
<tr><td>Family</td><td>Mutual consent and contested divorce, maintenance, domestic violence application, restitution of conjugal rights</td></tr>
<tr><td>Deeds and agreements</td><td>Sale deed, agreement for sale, lease deed, gift deed, will, power of attorney, partnership deed, relinquishment deed</td></tr>
<tr><td>Court papers</td><td>Vakalatnama, affidavit, caveat, adjournment petition, condone delay petition, memo of appearance, surety papers</td></tr>
</table>
<h2>How a draft is made</h2>
<ol>
<li><strong>Describe the matter</strong> in plain words, or dictate it.</li>
<li><strong>DifAi checks the facts</strong> against what that document needs and asks only for what is missing.</li>
<li><strong>You get the draft</strong> in the court's format, with the provisions cited, ready to edit in Word. Anything still missing stays a marked blank.</li>
</ol>
<h2>Your own documents too</h2>
<p>Open a Word or PDF file you drafted elsewhere, edit it in DifAi for a case, and download it with your own layout. District-court drafts can be translated into 11 Indian languages.</p>`,
    faq: [
      { q: 'How many formats does DifAi have?', a: '84 built-in Indian court formats, and it drafts any other document on request.' },
      { q: 'Can I edit the draft?', a: 'Yes. Every draft downloads as a Word document, and you can also edit it inside DifAi before downloading.' },
      { q: 'Does it cite the right law?', a: 'Each format cites the provisions that document rests on, such as Section 138 of the NI Act for a cheque bounce notice. You review every draft before signing it.' },
    ],
  },
  {
    slug: 'case-management-software-for-advocates',
    kind: 'solution',
    crumb: 'Case management software',
    updated: '2026-11-30',
    title: 'Case Management Software for Indian Advocates | DifAi',
    description: `Cases synced from eCourts by CNR, a hearing diary, a 7 AM brief and limitation alerts, all in one place. ${FREE}`,
    h1: 'Case management for advocates, kept in sync with eCourts',
    answer:
      'DifAi keeps each case in one place and in step with eCourts. Add the CNR number once and DifAi fills in the court, parties and stage, syncs the next hearing date every morning and evening, and reminds you before each hearing. Drafts, documents, notes and limitation dates sit with the case they belong to.',
    body: `
<h2>What each case holds</h2>
<ul>
<li><strong>From eCourts:</strong> court, parties, case type, stage and next hearing date, refreshed at 9 AM and 7 PM IST.</li>
<li><strong>Your work:</strong> drafts, uploaded documents, case notes and review copies.</li>
<li><strong>Deadlines:</strong> limitation dates with alerts 90, 30, 7 and 1 day before.</li>
</ul>
<h2>Your day with DifAi</h2>
<ul>
<li><strong>7 AM:</strong> a brief of today's hearings.</li>
<li><strong>Evening:</strong> tomorrow's hearings, after the evening eCourts sync.</li>
<li><strong>One summary per sync</strong> of what changed across all your cases, instead of one alert per case.</li>
</ul>
<h2>Courts covered</h2>
<p>District Courts and High Courts listed on eCourts. Supreme Court and tribunal cases are not tracked automatically today; you can add their hearing dates to the diary yourself.</p>
<p>See also: <a href="/ecourts-case-status">eCourts case tracking by CNR</a> and the <a href="/advocate-diary">advocate diary</a>.</p>`,
    faq: [
      { q: 'Do I have to type in my cases?', a: 'No. Add each case by its CNR number and DifAi fills in the details from eCourts.' },
      { q: 'What if eCourts is down?', a: 'DifAi retries every 30 minutes and tells you if a case could not be refreshed.' },
      { q: 'Can my junior see the same cases?', a: 'Yes, on the Chambers and Firm plans, which have 3 and 8 seats.' },
    ],
  },
  {
    slug: 'law-firm-software-india',
    kind: 'solution',
    crumb: 'Law firm software',
    updated: '2026-11-30',
    title: 'Law Firm Software in India for Chambers and Firms | DifAi',
    description: `Shared cases and drafts, tasks between advocates, Munshi seats for clerks, GST invoices and data stored in India. ${FREE}`,
    h1: 'Software for Indian chambers and law firms',
    answer:
      'DifAi gives chambers and law firms one shared place for cases, drafts and deadlines. Advocates see who made each document and who is working on it, send work to a teammate as a task, add Munshi seats for clerks, and bill clients with GST invoices. Documents are encrypted and stored in India.',
    body: `
<h2>Plans for teams</h2>
<table>
<tr><th>Plan</th><th>Seats</th><th>Price</th></tr>
<tr><td>${plans[1].name}</td><td>${plans[1].seats}</td><td>${inr(plans[1].monthly)} + GST a month</td></tr>
<tr><td>${plans[2].name}</td><td>${plans[2].seats}</td><td>${inr(plans[2].monthly)} + GST a month</td></tr>
<tr><td>${V5.munshi.name}</td><td>1 clerk</td><td>${inr(V5.munshi.monthly)} + GST a month, on any plan</td></tr>
</table>
<h2>Working as a team</h2>
<ul>
<li><strong>Shared cases and documents</strong>, with the maker of each document shown and copies kept under the original.</li>
<li><strong>"Working on this now"</strong> shows when a colleague has a document open.</li>
<li><strong>Send to teammate:</strong> hand a draft over as a task, and see when it is done.</li>
<li><strong>Munshi seats</strong> for clerks who handle filings and dates.</li>
</ul>
<h2>Billing and security</h2>
<ul>
<li>Invoices with GST, and payment receipts.</li>
<li>Documents encrypted, data stored in India, and secure links for sharing a document with a client.</li>
</ul>
<p>See all prices on the <a href="/pricing">pricing page</a>.</p>`,
    faq: [
      { q: 'Can clerks use DifAi?', a: `Yes. Add a Munshi seat for ${inr(V5.munshi.monthly)} + GST a month on any plan.` },
      { q: 'Can clients log in?', a: 'No. DifAi is for advocates and their staff. Share documents with clients through secure links or WhatsApp.' },
      { q: 'Where is our data stored?', a: 'In India. Documents are encrypted.' },
    ],
  },
  {
    slug: 'why-difai',
    kind: 'hub',
    crumb: 'Why DifAi',
    updated: '2026-11-30',
    title: 'Why Advocates Choose DifAi for Drafting and Cases | DifAi',
    description: `What DifAi is and why Indian advocates use it: drafts that never invent facts, and eCourts case tracking. ${FREE}`,
    h1: 'What is DifAi, and why advocates choose it',
    answer:
      'DifAi is an AI assistant built for Indian advocates. It drafts notices, plaints, bail and writ petitions, affidavits and deeds in Indian court formats from the facts you give, leaves a marked blank instead of guessing, and keeps your District Court and High Court cases in sync with eCourts, with hearing reminders on your phone.',
    body: `
<h2>Why advocates choose DifAi</h2>
<table>
<tr><th>What slows a chamber down</th><th>What DifAi does</th></tr>
<tr><td>Hunting for the right format and retyping it</td><td>84 built-in Indian court formats, and any other document on request, filled with your facts and downloaded in Word</td></tr>
<tr><td>General AI chatbots that make up facts or citations</td><td>Drafts only from what you give it; anything missing stays a marked blank such as <em>[date of return memo]</em>, and it asks you for it</td></tr>
<tr><td>Clients and courts that need the regional language</td><td>District-court drafts translate into 11 Indian languages, including Tamil, Hindi, Telugu, Kannada, Malayalam and Marathi</td></tr>
<tr><td>Checking eCourts case by case for the next date</td><td>Add each CNR number once; DifAi syncs every morning and evening and sends one summary of what changed</td></tr>
<tr><td>Missing a limitation date</td><td>Limitation Act and NI Act deadlines calculated, with alerts 90, 30, 7 and 1 day before</td></tr>
<tr><td>Juniors and clerks working from different copies</td><td>Team work for chambers and firms, with Munshi seats for clerks</td></tr>
</table>
<h2>Who DifAi is for</h2>
<ul>
<li><strong>Solo advocates</strong> who draft and track their own matters.</li>
<li><strong>Chambers</strong> with juniors who share drafts and the hearing diary.</li>
<li><strong>Law firms</strong> that need seats, billing and GST invoices in one place.</li>
</ul>
<h2>See it for your own practice</h2>
<p>Start with the document you draft most often: a <a href="/legal-notice-drafting">legal notice</a>, a <a href="/plaint-drafting">plaint or petition</a>, or add your cases for <a href="/ecourts-case-status">eCourts tracking</a>. Prices are on the <a href="/pricing">pricing page</a>.</p>`,
    faq: [
      { q: 'Is DifAi just ChatGPT with a legal prompt?', a: 'No. DifAi drafts into fixed Indian court formats, checks your facts against what each document needs, and leaves gaps blank instead of inventing them. It also tracks your eCourts cases, which a chatbot cannot do.' },
      { q: 'Which courts does DifAi track?', a: 'District Courts and High Courts listed on eCourts. Supreme Court and tribunal cases are not tracked automatically today.' },
      { q: 'Does DifAi work on a phone?', a: 'Yes. It runs in any browser and as an Android app, and hearing reminders arrive as phone notifications.' },
    ],
  },
  {
    slug: 'about',
    kind: 'hub',
    nav: null,
    crumb: 'About',
    updated: '2026-11-13',
    title: 'About DifAi: Legal AI Built in India by Sirah Digital',
    description: 'DifAi is legal drafting and practice management software for Indian advocates, built by Sirah Digital with Tamil Nadu advocates first.',
    h1: 'About DifAi',
    answer:
      'DifAi is legal drafting and practice management software built in India by Sirah Digital. It started with advocates in Tamil Nadu and is built around how Indian chambers work: Indian court formats, eCourts case tracking, limitation deadlines and billing in one place, with data stored in India.',
    body: `
<h2>What we believe</h2>
<ul>
<li><strong>The advocate decides.</strong> DifAi drafts and checks; it never files or sends anything on its own.</li>
<li><strong>No invented facts.</strong> A blank is better than a wrong date in a pleading.</li>
<li><strong>Indian formats, not generic templates.</strong> Drafts should read like a practising advocate wrote them.</li>
</ul>
<h2>Contact</h2>
<p>Email <a href="mailto:support@sirahdigital.in">support@sirahdigital.in</a>.</p>`,
    cta: 'Start using DifAi',
  },

  // ---- Guides: approved by the user and published 2026-11-13.
  // Quotes are from the bare Acts; links go to the Act's India Code record.
  {
    slug: 'how-to-send-legal-notice-india',
    kind: 'guide',
    nav: null,
    crumb: 'How to send a legal notice',
    updated: '2026-11-13',
    title: 'How to Send a Legal Notice in India: Step by Step | DifAi',
    description:
      'What a legal notice must contain, when the law makes one compulsory, how to send it by registered post, and what to do if the other side ignores it.',
    h1: 'How to send a legal notice in India',
    answer:
      "Draft the notice on an advocate's letterhead stating the parties, the facts, the legal basis of the claim, the exact demand and a deadline to comply, then send it by Registered Post AD or Speed Post and keep the receipts. Many civil claims need no notice by law, but suits against the Government (Section 80 CPC) and cheque bounce cases (Section 138 NI Act) do.",
    body: `
<h2>When the law makes a notice compulsory</h2>
<table>
<tr><th>Situation</th><th>Provision</th><th>Time</th></tr>
<tr><td>Suing the Government or a public officer</td><td>Section 80, Code of Civil Procedure, 1908</td><td>Wait two months after delivery before filing the suit</td></tr>
<tr><td>Cheque dishonoured</td><td>Section 138, Negotiable Instruments Act, 1881</td><td>Send within 30 days of the return memo; drawer gets 15 days to pay</td></tr>
<tr><td>Ending a lease or tenancy</td><td>Section 106, Transfer of Property Act, 1882</td><td>15 days for a month-to-month lease; six months for a year-to-year agricultural or manufacturing lease, unless the contract or local law says otherwise</td></tr>
</table>
<p>State rent control laws can change the tenancy rules, so check the law for the property's location. See the guides on <a href="/section-80-cpc-notice">Section 80 CPC notices</a> and <a href="/cheque-bounce-notice-section-138">cheque bounce notices</a>.</p>
<h2>What the notice should contain</h2>
<ol>
<li>Name and address of the sender (your client) and of each recipient.</li>
<li>The facts in date order: the agreement, the payment or act, and what went wrong.</li>
<li>The legal basis: the contract clause or statute the claim rests on.</li>
<li>The demand: the exact amount or action, with interest and costs shown separately.</li>
<li>A deadline to comply, and what your client will do if it is ignored.</li>
<li>Date, place, and the advocate's signature on the letterhead.</li>
</ol>
<h2>How to send it</h2>
<p>Send it by Registered Post with Acknowledgment Due, or Speed Post, to the recipient's last known address, and keep the postal receipt, tracking printout and returned acknowledgment card. Under Section 27 of the General Clauses Act, 1897, where a Central Act requires service by post, service is deemed effected "by properly addressing, pre-paying and posting by registered post, a letter containing the document". Courts often apply the same presumption to notices sent by registered post even where no Act requires it. Sending a copy by email as well does no harm.</p>
<h2>If the other side ignores it</h2>
<p>An unanswered notice does not stop you suing, and an ordinary notice does not extend limitation. Only a notice the law requires before suing, such as a Section 80 notice, has its period left out of the count, under Section 15(2) of the Limitation Act, 1963. Track the limitation date from the day the claim arose. See <a href="/limitation-period-money-recovery-suit">limitation for money recovery suits</a>.</p>`,
    faq: [
      { q: 'Is a legal notice compulsory before filing a civil suit?', a: 'Not in general. It is compulsory before suing the Government or a public officer (Section 80 CPC), before a cheque bounce complaint (Section 138 NI Act), and to end a lease under Section 106 of the Transfer of Property Act. Otherwise it is optional but usual.' },
      { q: 'Can I send a legal notice without an advocate?', a: 'Yes. Any person can send a notice in their own name. An advocate drafts it so the facts, the legal basis and the demand are stated correctly, because the notice is usually filed with the case later.' },
      { q: 'What if the notice comes back unclaimed or refused?', a: 'Keep the returned envelope unopened. Courts generally treat a properly addressed registered notice that was refused or left unclaimed as served, unless the recipient proves otherwise.' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908, Section 80 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
      { label: 'Negotiable Instruments Act, 1881, Section 138 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2189' },
      { label: 'Transfer of Property Act, 1882, Section 106 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/12924' },
      { label: 'General Clauses Act, 1897, Section 27 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2328' },
      { label: 'Limitation Act, 1963, Section 15(2) (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
    ],
    cta: 'Draft a legal notice with DifAi',
  },
  {
    slug: 'section-80-cpc-notice',
    kind: 'guide',
    nav: null,
    crumb: 'Section 80 CPC notice',
    updated: '2026-11-13',
    title: 'Section 80 CPC Notice to Government: Format & Rules | DifAi',
    description:
      'Who must receive a Section 80 CPC notice, what it must state, the two-month wait before you sue, and when a court lets you sue without one.',
    h1: 'Section 80 CPC notice: suing the Government',
    answer:
      "Section 80 of the Code of Civil Procedure bars a suit against the Government, or against a public officer for an act done in official capacity, until two months after a written notice is delivered. The notice must state the cause of action, the plaintiff's name, description and residence, and the relief claimed, and the plaint must say the notice was delivered.",
    body: `
<h2>What Section 80(1) says</h2>
<blockquote>No suits shall be instituted against the Government … or against a public officer in respect of any act purporting to be done by such public officer in his official capacity, until the expiration of two months next after notice in writing has been delivered to, or left at the office of [the officer named below] … stating the cause of action, the name, description and place of residence of the plaintiff and the relief which he claims; and the plaint shall contain a statement that such notice has been delivered or left.</blockquote>
<h2>Who the notice goes to</h2>
<table>
<tr><th>Suit against</th><th>Deliver to</th></tr>
<tr><td>Central Government (not a railway)</td><td>A Secretary to that Government</td></tr>
<tr><td>Central Government, relating to a railway</td><td>The General Manager of that railway</td></tr>
<tr><td>A State Government</td><td>A Secretary to that Government, or the Collector of the district</td></tr>
<tr><td>A public officer</td><td>The officer personally, or left at their office</td></tr>
</table>
<p>The Code also names the officer for the Government of Jammu and Kashmir. When the right recipient is unclear, advocates often send copies to every likely one.</p>
<h2>Suing without waiting: Section 80(2)</h2>
<p>For urgent or immediate relief, the court may give leave to file without notice, or before the two months end. It must not grant relief, interim or otherwise, until the Government or officer has had a reasonable chance to show cause. If the court finds no urgency, it returns the plaint to be presented after complying with Section 80(1).</p>
<h2>Defects in the notice: Section 80(3)</h2>
<p>A suit is not dismissed only for an error or defect in the notice if it gave the plaintiff's name, description and residence so they can be identified, reached the right office, and substantially showed the cause of action and the relief claimed.</p>
<h2>Limitation</h2>
<p>The two-month notice period is left out when counting limitation for the suit, under Section 15(2) of the Limitation Act, 1963.</p>
<p>DifAi drafts Section 80 notices to the right recipient, with the cause of action and relief stated: see <a href="/legal-notice-drafting">legal notice drafting</a>.</p>`,
    faq: [
      { q: 'How long must I wait after a Section 80 notice?', a: 'Two months from the date the notice is delivered or left at the office, unless the court gives leave under Section 80(2) for urgent relief.' },
      { q: 'Does Section 80 apply to suits against government companies?', a: 'Not usually. Section 80 covers the Government and public officers. A company owned by the Government is generally a separate legal person, so check whether it counts as the Government for your claim.' },
      { q: 'What must the plaint say about the notice?', a: 'Section 80(1) requires the plaint to state that the notice was delivered or left. Attach a copy of the notice and the proof of delivery.' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908, Section 80 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
      { label: 'Limitation Act, 1963, Section 15(2) (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
    ],
    cta: 'Draft a Section 80 notice with DifAi',
  },
  {
    slug: 'cheque-bounce-notice-section-138',
    kind: 'guide',
    nav: null,
    crumb: 'Cheque bounce notice (Section 138)',
    updated: '2026-11-13',
    title: 'Cheque Bounce Notice under Section 138: Time Limits | DifAi',
    description:
      'Send the notice within 30 days of the return memo, allow 15 days to pay, then file within a month. The Section 138 NI Act timeline, step by step.',
    h1: 'Cheque bounce notice under Section 138 NI Act',
    answer:
      "Under Section 138 of the Negotiable Instruments Act, the payee must send a written demand notice to the drawer within 30 days of receiving the bank's return memo. If the drawer does not pay within 15 days of receiving the notice, an offence is made out, and the complaint must be filed within one month after those 15 days end (Section 142).",
    body: `
<h2>The timeline</h2>
<table>
<tr><th>Step</th><th>Time allowed</th><th>Provision</th></tr>
<tr><td>Present the cheque to the bank</td><td>Within six months of its date, or within its validity, whichever is earlier (cheques are valid for three months under RBI rules)</td><td>Section 138, proviso (a)</td></tr>
<tr><td>Send the demand notice</td><td>Within 30 days of the bank's information that the cheque was returned unpaid</td><td>Section 138, proviso (b)</td></tr>
<tr><td>Drawer pays</td><td>Within 15 days of receiving the notice</td><td>Section 138, proviso (c)</td></tr>
<tr><td>File the complaint</td><td>Within one month of the day the 15 days end; the court may accept a later complaint for sufficient cause</td><td>Section 142(1)(b)</td></tr>
</table>
<h2>What the Act says about the notice</h2>
<blockquote>(b) the payee or the holder in due course of the cheque, as the case may be, makes a demand for the payment of the said amount of money by giving a notice in writing, to the drawer of the cheque, within thirty days of the receipt of information by him from the bank regarding the return of the cheque as unpaid; and<br />(c) the drawer of such cheque fails to make the payment of the said amount of money … within fifteen days of the receipt of the said notice.</blockquote>
<h2>What to put in the notice</h2>
<ul>
<li>Cheque number, date, amount and the bank and branch it was drawn on.</li>
<li>The debt or liability the cheque was given for.</li>
<li>Date of presentation, date of the return memo, and the reason given, such as "funds insufficient".</li>
<li>A demand for the cheque amount within 15 days of receipt. Show any claim for interest or costs separately, so the demand for the cheque amount stays clear.</li>
</ul>
<h2>Penalty and where to file</h2>
<p>The offence is punishable "with imprisonment for a term which may be extended to two years, or with fine which may extend to twice the amount of the cheque, or with both". For a cheque deposited through an account, the complaint is filed where the payee's bank branch is, under Section 142(2). The court may order the drawer to pay interim compensation of up to 20% of the cheque amount, under Section 143A.</p>
<p>DifAi drafts the demand notice and the reply, and its <a href="/limitation-calculator">limitation calculator</a> tracks each Section 138 deadline. See <a href="/legal-notice-drafting">legal notice drafting</a>.</p>`,
    faq: [
      { q: 'What is the time limit to send a cheque bounce notice?', a: "30 days from receiving the bank's return memo or other information that the cheque was returned unpaid, under Section 138(b) of the NI Act." },
      { q: 'What happens if the drawer pays within 15 days?', a: 'No offence under Section 138 is made out, because the offence needs the drawer to fail to pay within 15 days of receiving the notice.' },
      { q: 'Can I file the complaint after one month?', a: 'Only with an application to condone the delay. The proviso to Section 142(1)(b) lets the court take a late complaint if you show sufficient cause.' },
    ],
    sources: [
      { label: 'Negotiable Instruments Act, 1881, Sections 138, 142 and 143A (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2189' },
    ],
    cta: 'Draft a cheque bounce notice with DifAi',
  },
  {
    slug: 'case-status-by-cnr-number',
    kind: 'guide',
    nav: null,
    crumb: 'Case status by CNR number',
    updated: '2026-11-13',
    checkedAgainst: 'the official eCourts websites',
    title: 'Check Case Status by CNR Number: Web, App, SMS | DifAi',
    description:
      'Find any District or High Court case on eCourts with its 16-character CNR number: on the website, in the eCourts app, or by SMS to 9766899899.',
    h1: 'How to check case status by CNR number',
    answer:
      'To check a case by CNR number, open services.ecourts.gov.in, choose the CNR Number search, enter the 16-character CNR without hyphens or spaces, type the captcha and search. You can also SMS ECOURTS followed by a space and the CNR number to 9766899899, or use the eCourts Services app. High Court cases are on hcservices.ecourts.gov.in.',
    body: `
<h2>What a CNR number is</h2>
<p>The CNR (Case Number Record) is a unique 16-character code eCourts gives each case, such as <em>MHAU019999992015</em>, the example eCourts itself uses. It stays the same for the life of the case, even when the case number changes on transfer.</p>
<h2>Three ways to check</h2>
<table>
<tr><th>Method</th><th>How</th></tr>
<tr><td>Website</td><td><a href="https://services.ecourts.gov.in/ecourtindia_v6/" rel="noopener">services.ecourts.gov.in</a> for District and Taluka courts, or <a href="https://hcservices.ecourts.gov.in/" rel="noopener">hcservices.ecourts.gov.in</a> for High Courts. Enter the CNR and the captcha.</td></tr>
<tr><td>SMS</td><td>Send <strong>ECOURTS &lt;CNR number&gt;</strong> to <strong>9766899899</strong>, as listed on ecourts.gov.in.</td></tr>
<tr><td>App</td><td>The official eCourts Services app lets you save cases and check them again.</td></tr>
</table>
<h2>No CNR number?</h2>
<p>On the same website you can search by party name, case number, filing number, FIR number, advocate name, Act or case type, after choosing the state, district and court complex. The result shows the CNR, which you can note for next time.</p>
<h2>What the status shows</h2>
<p>The next hearing date, the stage of the case, the court and judge, the parties and advocates, the hearing history, and orders and judgments where the court has uploaded them.</p>
<h2>Checking many cases every day</h2>
<p>Checking each case by hand with a captcha takes time once you have dozens. <a href="/ecourts-case-status">DifAi tracks cases by CNR</a> automatically, twice a day, and sends one summary of what changed.</p>`,
    faq: [
      { q: 'Where do I find the CNR number of my case?', a: 'It is shown on the eCourts case status page and on orders downloaded from eCourts. If you only know the parties or case number, search eCourts by those and the result shows the CNR.' },
      { q: 'Does the CNR number work for High Court cases?', a: 'Yes. High Court cases on eCourts also have CNR numbers. Search them on hcservices.ecourts.gov.in.' },
      { q: 'Is checking case status on eCourts free?', a: 'Yes. The eCourts website and app are free. The SMS service costs a normal SMS from your phone.' },
    ],
    sources: [
      { label: 'eCourts District Court services (services.ecourts.gov.in)', url: 'https://services.ecourts.gov.in/ecourtindia_v6/' },
      { label: 'eCourts High Court services (hcservices.ecourts.gov.in)', url: 'https://hcservices.ecourts.gov.in/' },
      { label: 'eCourts portal: case status by SMS (ecourts.gov.in)', url: 'https://ecourts.gov.in/ecourts2.0/' },
    ],
    cta: 'Track your cases by CNR with DifAi',
  },
  {
    slug: 'limitation-period-money-recovery-suit',
    kind: 'guide',
    nav: null,
    crumb: 'Limitation for money recovery',
    updated: '2026-11-13',
    title: 'Limitation Period for Money Recovery Suit in India | DifAi',
    description:
      'Three years for most money suits, but the start date depends on the claim: loan, demand loan, goods sold, or an open account. Articles 1, 14, 19, 21.',
    h1: 'Limitation period for a money recovery suit',
    answer:
      'A suit to recover money in India must usually be filed within three years under the Limitation Act, 1963. What changes is when the three years start: from the date of the loan (Articles 19 and 21), the delivery of goods (Article 14), or the right to sue accruing (Article 113). A signed acknowledgment or part payment before expiry restarts the period.',
    body: `
<h2>Common money claims (Schedule, Limitation Act, 1963)</h2>
<table>
<tr><th>Article</th><th>Description of suit</th><th>Period</th><th>Time runs from</th></tr>
<tr><td>1</td><td>Balance due on a mutual, open and current account, with reciprocal demands</td><td>Three years</td><td>Close of the year in which the last item is admitted or entered in the account</td></tr>
<tr><td>14</td><td>Price of goods sold and delivered, no fixed period of credit</td><td>Three years</td><td>Date of delivery of the goods</td></tr>
<tr><td>15</td><td>Price of goods sold and delivered, on a fixed period of credit</td><td>Three years</td><td>When the period of credit expires</td></tr>
<tr><td>19</td><td>Money payable for money lent</td><td>Three years</td><td>When the loan is made</td></tr>
<tr><td>21</td><td>Money lent under an agreement that it is payable on demand</td><td>Three years</td><td>When the loan is made</td></tr>
<tr><td>22</td><td>Money deposited, payable on demand</td><td>Three years</td><td>When the demand is made</td></tr>
<tr><td>113</td><td>Any suit with no period provided elsewhere in the Schedule</td><td>Three years</td><td>When the right to sue accrues</td></tr>
</table>
<p>Article 21 surprises people: for a loan payable on demand, time runs from the date of the loan, not from the demand.</p>
<h2>What restarts the period</h2>
<ul>
<li><strong>Acknowledgment (Section 18):</strong> a written acknowledgment of the debt, signed by the debtor before the period expires, starts a fresh period from the date it was signed.</li>
<li><strong>Part payment (Section 19):</strong> a payment towards the debt or interest, made before the period expires, starts a fresh period from the payment. The payment must be acknowledged in the payer's handwriting or a writing signed by them.</li>
</ul>
<h2>Rules to remember</h2>
<ul>
<li><strong>A late suit is dismissed</strong> even if the defendant does not raise limitation (Section 3).</li>
<li><strong>Section 5 condonation does not apply to suits.</strong> It covers appeals and applications only.</li>
<li><strong>If the court is closed</strong> on the last day, you may file on the day it reopens (Section 4).</li>
<li><strong>Summary suits</strong> under Order XXXVII CPC, on written contracts and negotiable instruments, have the same limitation as an ordinary suit for the claim.</li>
</ul>
<p>Work out the date and track it with the <a href="/limitation-calculator">DifAi limitation calculator</a>.</p>`,
    faq: [
      { q: 'What is the limitation period to recover money lent?', a: 'Three years from the date the loan was made, under Article 19, or Article 21 if the loan was payable on demand.' },
      { q: 'Does sending a legal notice extend limitation?', a: 'No. An ordinary demand notice does not extend limitation. A signed acknowledgment of the debt (Section 18) or a part payment (Section 19) made before expiry does.' },
      { q: 'Can the court condone delay in filing a money suit?', a: 'No. Section 5 of the Limitation Act applies to appeals and applications, not suits. A suit filed after limitation is dismissed under Section 3.' },
    ],
    sources: [
      { label: 'Limitation Act, 1963: Sections 3, 4, 5, 18, 19 and the Schedule (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
      { label: 'Code of Civil Procedure, 1908, Order XXXVII (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
    ],
    cta: 'Track limitation deadlines with DifAi',
  },
  {
    slug: 'limitation-period-cheque-bounce-complaint',
    kind: 'guide',
    nav: null,
    crumb: 'Cheque bounce complaint limit',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Limitation for Cheque Bounce Complaint (s.138) | DifAi',
    description:
      'A Section 138 cheque bounce complaint is due within one month of the cause of action, under Section 142(1)(b) NI Act. How to count it, and late filing.',
    h1: 'Limitation period for a cheque bounce complaint',
    answer:
      'A cheque bounce complaint under Section 138 of the Negotiable Instruments Act, 1881 must be filed within one month of the date the cause of action arises, under Section 142(1)(b). The cause of action arises when the drawer fails to pay within 15 days of receiving the demand notice. The court may take a later complaint if the complainant shows sufficient cause, under the proviso.',
    body: `
<h2>The Section 138 time limits (Negotiable Instruments Act, 1881)</h2>
<table>
<tr><th>Section</th><th>Description</th><th>Period</th><th>Time runs from</th></tr>
<tr><td>138, proviso (a)</td><td>Presenting the cheque to the bank</td><td>Six months, or the period of the cheque's validity, whichever is earlier</td><td>The date on which the cheque is drawn</td></tr>
<tr><td>138, proviso (b)</td><td>Demand notice in writing to the drawer</td><td>Thirty days</td><td>Receipt of information from the bank that the cheque was returned unpaid</td></tr>
<tr><td>138, proviso (c)</td><td>Drawer's time to pay the cheque amount</td><td>Fifteen days</td><td>Receipt of the notice by the drawer</td></tr>
<tr><td>142(1)(b)</td><td>Filing the complaint</td><td>One month</td><td>The date on which the cause of action arises under proviso (c), that is, when the 15 days end without payment</td></tr>
</table>
<p>Under RBI directions, banks treat a cheque as valid for three months from its date. So in practice the cheque must be presented within three months.</p>
<h2>How to count the one month</h2>
<ul>
<li><strong>A month is a calendar month</strong>, not 30 days (Section 3(35), General Clauses Act, 1897).</li>
<li><strong>The 15 days</strong> run from the day after the drawer receives the notice. The cause of action arises on the day after those 15 days end without payment.</li>
<li><strong>Leave out the day the cause of action arises</strong>, then count one calendar month.</li>
<li><strong>Example:</strong> the notice is received on 1 March. The 15 days end on 16 March and the cause of action arises on 17 March. The complaint is due by 17 April.</li>
<li><strong>If the court is closed</strong> on the last day, the complaint filed on the next day it opens is in time (Section 10, General Clauses Act, 1897).</li>
</ul>
<h2>Filing late</h2>
<p>The proviso to Section 142(1)(b) lets the court take cognizance of a complaint filed after one month if the complainant shows sufficient cause for not filing in time. File an application to condone the delay with the complaint, and explain the whole period of delay. This proviso is the route, not Section 5 of the Limitation Act, 1963.</p>
<p>There is no matching power for the notice. A notice sent more than 30 days after the bank's information cannot support a complaint on that dishonour.</p>
<h2>Rules to remember</h2>
<ul>
<li><strong>Keep proof of every date:</strong> the bank's return memo, the postal receipt, the tracking record and the acknowledgment card.</li>
<li><strong>A notice returned "refused" or "unclaimed"</strong> at the correct address may be presumed served (Section 27, General Clauses Act, 1897). Check the latest Supreme Court position on which date to count from.</li>
<li><strong>Payment within the 15 days</strong> means no offence is made out.</li>
<li><strong>Where to file:</strong> before a Metropolitan Magistrate or a Judicial Magistrate of the first class (Section 142(1)(c)). For a cheque deposited through an account, the court where the payee's bank branch is (Section 142(2)(a)).</li>
</ul>
<p>Work out each date with the <a href="/limitation-calculator">DifAi limitation calculator</a>. For the notice itself, see the <a href="/cheque-bounce-notice-section-138">Section 138 notice guide</a>.</p>`,
    faq: [
      { q: 'What is the limitation period for filing a cheque bounce case?', a: 'One month from the date the cause of action arises, under Section 142(1)(b) of the Negotiable Instruments Act. The cause of action arises when the drawer fails to pay within 15 days of receiving the demand notice.' },
      { q: 'Can a cheque bounce complaint be filed after one month?', a: 'Yes, with an application to condone the delay. Under the proviso to Section 142(1)(b), the court may take a late complaint if the complainant shows sufficient cause for the delay.' },
      { q: 'Can the 30-day time limit for the notice be extended?', a: 'No. Section 138 has no provision to condone a late notice. A notice sent more than 30 days after the bank\'s information that the cheque was returned cannot support a complaint on that dishonour.' },
    ],
    sources: [
      { label: 'Negotiable Instruments Act, 1881: Sections 138 and 142 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2189' },
      { label: 'General Clauses Act, 1897: Sections 3(35), 10 and 27 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2328' },
    ],
    checkedAgainst: 'the Negotiable Instruments Act, 1881 and the General Clauses Act, 1897',
    cta: 'Track limitation deadlines with DifAi',
  },
  {
    slug: 'limitation-period-for-appeal',
    kind: 'guide',
    nav: null,
    crumb: 'Limitation for civil appeal',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Limitation Period for Civil Appeal under CPC | DifAi',
    description:
      'A civil appeal is due in 90 days to a High Court and 30 days to any other court, from the decree or order (Articles 116, 117). Exclusions and delay.',
    h1: 'Limitation period for a civil appeal',
    answer:
      'Under Article 116 of the Limitation Act, 1963, a civil appeal under the CPC must be filed within 90 days if it lies to a High Court and 30 days if it lies to any other court. An appeal from a High Court to the same High Court gets 30 days (Article 117). Time runs from the date of the decree or order. Delay can be condoned under Section 5.',
    body: `
<h2>Appeal periods (Schedule, Limitation Act, 1963)</h2>
<table>
<tr><th>Article</th><th>Description of appeal</th><th>Period</th><th>Time runs from</th></tr>
<tr><td>116(a)</td><td>Under the Code of Civil Procedure, 1908, to a High Court</td><td>Ninety days</td><td>The date of the decree or order</td></tr>
<tr><td>116(b)</td><td>Under the Code of Civil Procedure, 1908, to any other court</td><td>Thirty days</td><td>The date of the decree or order</td></tr>
<tr><td>117</td><td>From a decree or order of any High Court to the same court</td><td>Thirty days</td><td>The date of the decree or order</td></tr>
</table>
<p>The period depends on the court that hears the appeal, not on the type of appeal. A first appeal (Section 96 CPC) or an appeal from an order (Section 104 and Order XLIII) gets 90 days if it lies to the High Court and 30 days if it lies to the District Court. A second appeal (Section 100) always lies to the High Court, so it gets 90 days. The decree bears the date the judgment was pronounced (Order XX Rule 7 CPC).</p>
<p>Commercial disputes differ. An appeal under Section 13 of the Commercial Courts Act, 2015 is due within 60 days from the judgment or order.</p>
<h2>How to count (Section 12)</h2>
<ul>
<li><strong>Leave out the day</strong> the judgment was pronounced.</li>
<li><strong>Leave out the time needed to get a certified copy</strong> of the decree or order appealed from, and of the judgment it is based on.</li>
<li><strong>Time the court took to draw up the decree</strong> before you applied for a copy is not left out. Apply for copies promptly.</li>
<li><strong>If the court is closed</strong> on the last day, file on the day it reopens (Section 4).</li>
<li><strong>Section 14</strong> (time spent in the wrong court) covers suits and applications, not appeals. For an appeal, explain that time in a Section 5 application.</li>
</ul>
<h2>Filing late (Section 5)</h2>
<p>An appeal may be admitted after the period if the appellant satisfies the court of sufficient cause for the delay. File a condonation application with the appeal, supported by an affidavit, and explain the whole period of delay. Being misled by an order, practice or judgment of the High Court in computing the period may be sufficient cause (Explanation to Section 5).</p>
<h2>Rules to remember</h2>
<ul>
<li><strong>Count from the decree or order,</strong> not from the day you received the copy. Then add the Section 12 exclusions.</li>
<li><strong>An appeal filed late without a condonation application</strong> is dismissed (Section 3).</li>
<li><strong>A cross-objection</strong> by the respondent is due within one month of service of notice of the day fixed for hearing the appeal, or any further time the appellate court allows (Order XLI Rule 22 CPC).</li>
</ul>
<p>Work out the last date with the <a href="/limitation-calculator">DifAi limitation calculator</a> and keep it in your <a href="/advocate-diary">advocate diary</a>.</p>`,
    faq: [
      { q: 'What is the limitation period for a first appeal to the High Court?', a: 'Ninety days from the date of the decree, under Article 116(a) of the Limitation Act, 1963. The day of the judgment and the time needed to get a certified copy are left out under Section 12.' },
      { q: 'What is the limitation period for an appeal to the District Court?', a: 'Thirty days from the date of the decree or order, under Article 116(b) of the Limitation Act, 1963, plus the Section 12 exclusions.' },
      { q: 'Can delay in filing an appeal be condoned?', a: 'Yes. Under Section 5 of the Limitation Act, the court may admit a late appeal if the appellant shows sufficient cause. File a condonation application with the appeal and explain the whole delay.' },
    ],
    sources: [
      { label: 'Limitation Act, 1963: Sections 3, 4, 5, 12, 14 and Articles 116, 117 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
      { label: 'Code of Civil Procedure, 1908: Sections 96, 100, 104, Orders XX, XLI and XLIII (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
      { label: 'Commercial Courts Act, 2015: Section 13 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2156' },
    ],
    checkedAgainst: 'the Limitation Act, 1963, the Code of Civil Procedure, 1908 and the Commercial Courts Act, 2015',
    cta: 'Track limitation deadlines with DifAi',
  },
  {
    slug: 'limitation-period-criminal-appeal',
    kind: 'guide',
    nav: null,
    crumb: 'Limitation for criminal appeal',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Limitation for Criminal Appeal (Art. 114, 115) | DifAi',
    description:
      'Criminal appeal limitation: 60 days to the High Court, 30 days to other courts, 90 days for a State appeal against acquittal. Articles 114 and 115.',
    h1: 'Limitation period for a criminal appeal',
    answer:
      'Under Article 115 of the Limitation Act, 1963, an appeal against a conviction must be filed within 60 days if it lies to the High Court and 30 days if it lies to any other court, from the date of the sentence. An appeal from a death sentence gets 30 days. A State appeal against an acquittal gets 90 days (Article 114). Delay can be condoned under Section 5.',
    body: `
<h2>Criminal appeal periods (Schedule, Limitation Act, 1963)</h2>
<table>
<tr><th>Article</th><th>Description of appeal</th><th>Period</th><th>Time runs from</th></tr>
<tr><td>114(a)</td><td>Appeal from an order of acquittal by the State or the Central Government</td><td>Ninety days</td><td>The date of the order appealed from</td></tr>
<tr><td>114(b)</td><td>Appeal from an order of acquittal by a complainant, after special leave</td><td>Thirty days</td><td>The date of the grant of special leave</td></tr>
<tr><td>115(a)</td><td>Appeal from a sentence of death passed by a Court of Session, or by a High Court in its original criminal jurisdiction</td><td>Thirty days</td><td>The date of the sentence</td></tr>
<tr><td>115(b)(i)</td><td>Appeal from any other sentence, or any order other than an acquittal, to the High Court</td><td>Sixty days</td><td>The date of the sentence or order</td></tr>
<tr><td>115(b)(ii)</td><td>Appeal from any other sentence, or any order other than an acquittal, to any other court</td><td>Thirty days</td><td>The date of the sentence or order</td></tr>
</table>
<p>The Schedule still names the Code of Criminal Procedure, 1898. Its references are read as the matching provisions of the later codes. Appeals against acquittal are now under Section 419 of the Bharatiya Nagarik Suraksha Sanhita, 2023 (Section 378 CrPC). In practice, a conviction by a Magistrate is appealed to the Sessions Court within 30 days, and a conviction by a Sessions Court to the High Court within 60 days.</p>
<h2>Appeal against acquittal</h2>
<ul>
<li><strong>By the State:</strong> 90 days from the order of acquittal. An appeal to the High Court also needs the High Court's leave (Section 419(3) BNSS).</li>
<li><strong>By a complainant:</strong> first apply to the High Court for special leave. The application is due within six months of the acquittal if the complainant is a public servant, and within sixty days in every other case (Section 419(5) BNSS). Once leave is granted, the appeal is due within 30 days of the grant (Article 114(b)).</li>
</ul>
<h2>How to count (Section 12)</h2>
<ul>
<li><strong>Leave out the day</strong> the judgment was pronounced.</li>
<li><strong>Leave out the time needed to get a copy</strong> of the sentence or order appealed from, and of the judgment.</li>
<li><strong>If the court is closed</strong> on the last day, file on the day it reopens (Section 4).</li>
</ul>
<h2>Filing late (Section 5)</h2>
<p>Section 5 of the Limitation Act applies to criminal appeals and to applications for leave or special leave to appeal. File an application to condone the delay with the appeal, and explain the whole period of delay.</p>
<h2>Rules to remember</h2>
<ul>
<li><strong>Count from the date of the sentence or order,</strong> then add the Section 12 exclusions.</li>
<li><strong>For a case begun before 1 July 2024,</strong> check whether the CrPC still governs under the saving clause in Section 531 BNSS. The periods in the Limitation Act are the same either way.</li>
<li><strong>A victim's appeal</strong> under the proviso to Section 413 BNSS has no article of its own in the Schedule. Check the latest Supreme Court position before relying on any period.</li>
</ul>
<p>Work out the last date with the <a href="/limitation-calculator">DifAi limitation calculator</a> and follow the case on <a href="/ecourts-case-status">eCourts case status</a>.</p>`,
    faq: [
      { q: 'What is the limitation period for a criminal appeal to the High Court?', a: 'Sixty days from the date of the sentence or order, under Article 115(b)(i) of the Limitation Act, 1963. An appeal from a death sentence gets 30 days under Article 115(a).' },
      { q: 'What is the limitation period for a criminal appeal to the Sessions Court?', a: 'Thirty days from the date of the sentence or order, under Article 115(b)(ii) of the Limitation Act, 1963, plus the Section 12 exclusions.' },
      { q: 'What is the limitation period for an appeal against acquittal?', a: 'Ninety days from the order for an appeal by the State (Article 114(a)). A complainant must seek special leave within sixty days, or six months if a public servant, and then appeal within 30 days of the grant (Article 114(b)).' },
    ],
    sources: [
      { label: 'Limitation Act, 1963: Sections 4, 5, 12 and Articles 114, 115 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023: Sections 413, 419 and 531 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
    ],
    checkedAgainst: 'the Limitation Act, 1963 and the Bharatiya Nagarik Suraksha Sanhita, 2023',
    cta: 'Track limitation deadlines with DifAi',
  },
  {
    slug: 'limitation-period-revision-petition',
    kind: 'guide',
    nav: null,
    crumb: 'Limitation for revision',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Limitation for Revision Petition (Article 131) | DifAi',
    description:
      'A civil or criminal revision petition is due within 90 days of the decree, order or sentence, under Article 131. What is excluded, and late filing.',
    h1: 'Limitation period for a revision petition',
    answer:
      'A civil or criminal revision petition must be filed within 90 days under Article 131 of the Limitation Act, 1963. Time runs from the date of the decree, order or sentence sought to be revised. The day of the order and the time needed to get a certified copy are left out (Section 12), and the court may condone delay under Section 5.',
    body: `
<h2>Revision and review periods (Schedule, Limitation Act, 1963)</h2>
<table>
<tr><th>Article</th><th>Description of application</th><th>Period</th><th>Time runs from</th></tr>
<tr><td>131</td><td>To any court for the exercise of its powers of revision under the Code of Civil Procedure, 1908 or the Code of Criminal Procedure</td><td>Ninety days</td><td>The date of the decree, order or sentence sought to be revised</td></tr>
<tr><td>124</td><td>For a review of judgment by a court other than the Supreme Court</td><td>Thirty days</td><td>The date of the decree or order</td></tr>
</table>
<p>Article 131 names the Code of Criminal Procedure, 1898. It is read as the revision provisions of the later codes, now Section 438 of the Bharatiya Nagarik Suraksha Sanhita, 2023 (Section 397 CrPC). Do not confuse a revision with a review: a review goes to the same court that passed the order, and has only 30 days.</p>
<h2>When a revision lies</h2>
<ul>
<li><strong>Civil (Section 115 CPC):</strong> to the High Court, against a case decided by a subordinate court where no appeal lies, on a question of jurisdiction or a material irregularity. An order can be reversed only if, had it gone the applicant's way, it would have finally disposed of the suit or proceeding. Some States have amended Section 115, so check the local amendment.</li>
<li><strong>Commercial courts:</strong> no civil revision lies against an interlocutory order of a Commercial Court (Section 8, Commercial Courts Act, 2015). Raise it in the appeal against the decree.</li>
<li><strong>Criminal (Section 438 BNSS):</strong> no revision lies against an interlocutory order. If a person has applied to either the Sessions Judge or the High Court, that person cannot file a further revision before the other.</li>
</ul>
<h2>How to count (Section 12)</h2>
<ul>
<li><strong>Leave out the day</strong> the order was pronounced.</li>
<li><strong>Leave out the time needed to get a certified copy</strong> of the decree, order or sentence, and of the judgment.</li>
<li><strong>Time the court took to draw up the order</strong> before you applied for a copy is not left out.</li>
<li><strong>If the court is closed</strong> on the last day, file on the day it reopens (Section 4).</li>
</ul>
<h2>Filing late (Section 5)</h2>
<p>The court may admit a revision petition after 90 days if the petitioner shows sufficient cause for the delay. File a condonation application with the petition, supported by an affidavit, and explain the whole period of delay.</p>
<h2>Rules to remember</h2>
<ul>
<li><strong>Check first whether an appeal lies.</strong> Where it does, a civil revision under Section 115 does not.</li>
<li><strong>Count from the date of the order,</strong> not from the day you received the copy. Then add the Section 12 exclusions.</li>
<li><strong>Revision and review have different periods:</strong> 90 days and 30 days.</li>
</ul>
<p>Work out the last date with the <a href="/limitation-calculator">DifAi limitation calculator</a> and follow the case on <a href="/ecourts-case-status">eCourts case status</a>.</p>`,
    faq: [
      { q: 'What is the limitation period for a civil revision petition?', a: 'Ninety days from the date of the decree or order sought to be revised, under Article 131 of the Limitation Act, 1963, plus the Section 12 exclusions.' },
      { q: 'What is the limitation period for a criminal revision petition?', a: 'The same 90 days under Article 131, from the date of the order or sentence. Criminal revisions are now filed under Section 438 BNSS (Section 397 CrPC).' },
      { q: 'Can delay in filing a revision petition be condoned?', a: 'Yes. Under Section 5 of the Limitation Act, the court may admit a late revision petition if the petitioner shows sufficient cause and explains the whole delay.' },
    ],
    sources: [
      { label: 'Limitation Act, 1963: Sections 4, 5, 12 and Articles 124, 131 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
      { label: 'Code of Civil Procedure, 1908: Section 115 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023: Section 438 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
      { label: 'Commercial Courts Act, 2015: Section 8 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2156' },
    ],
    checkedAgainst: 'the Limitation Act, 1963, the Code of Civil Procedure, 1908, the Bharatiya Nagarik Suraksha Sanhita, 2023 and the Commercial Courts Act, 2015',
    cta: 'Track limitation deadlines with DifAi',
  },
  {
    slug: 'limitation-period-execution-of-decree',
    kind: 'guide',
    nav: null,
    crumb: 'Limitation for execution',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Limitation for Execution of Decree (12 Years) | DifAi',
    description:
      'Execute a decree within 12 years of when it becomes enforceable (Article 136). Mandatory injunction: 3 years (Article 135). Perpetual injunction: no limit.',
    h1: 'Limitation period for execution of a decree',
    answer:
      'An application to execute a civil court decree must be filed within 12 years from when the decree becomes enforceable, under Article 136 of the Limitation Act, 1963. A decree granting a mandatory injunction must be enforced within 3 years (Article 135). A decree granting a perpetual injunction has no limitation period. Section 5 condonation does not apply to execution applications under Order XXI CPC.',
    body: `
<h2>Execution periods (Schedule, Limitation Act, 1963)</h2>
<table>
<tr><th>Article</th><th>Description of application</th><th>Period</th><th>Time runs from</th></tr>
<tr><td>135</td><td>For the enforcement of a decree granting a mandatory injunction</td><td>Three years</td><td>The date of the decree, or where a date is fixed for performance, that date</td></tr>
<tr><td>136</td><td>For the execution of any decree (other than a decree granting a mandatory injunction) or order of any civil court</td><td>Twelve years</td><td>When the decree or order becomes enforceable. Where it directs payment of money or delivery of property on a certain date or at recurring periods, when the default for which execution is sought takes place</td></tr>
<tr><td>136, proviso</td><td>Enforcement or execution of a decree granting a perpetual injunction</td><td>No limit</td><td>Not subject to any period of limitation</td></tr>
</table>
<p>For a decree payable in instalments, each default starts its own 12 years for that instalment. A decree that is conditional, or that fixes a later date, becomes enforceable only when the condition is met or the date arrives.</p>
<h2>How to count</h2>
<ul>
<li><strong>Stay of execution:</strong> if a court has stayed execution, the time the stay was in force, the day it was made and the day it was withdrawn are left out (Section 15(1)).</li>
<li><strong>After an appeal,</strong> time generally runs from the appellate decree, which takes the place of the trial court's decree.</li>
<li><strong>If the court is closed</strong> on the last day, file on the day it reopens (Section 4).</li>
</ul>
<h2>Filing late</h2>
<p>Section 5 of the Limitation Act expressly excludes applications under Order XXI of the CPC. So the court cannot condone delay in an execution application. An application filed after 12 years, or 3 years for a mandatory injunction, is dismissed (Section 3).</p>
<h2>Rules to remember</h2>
<ul>
<li><strong>The 12 years run once.</strong> A dismissed or closed execution petition does not start a fresh period. Every later petition must still fall within 12 years of when the decree became enforceable.</li>
<li><strong>Notice to the judgment-debtor:</strong> if execution is sought more than two years after the date of the decree, the court must first issue a notice to show cause (Order XXI Rule 22 CPC).</li>
<li><strong>Injunction decrees</strong> are enforced by detention, attachment of property, or both (Order XXI Rule 32 CPC).</li>
<li><strong>Section 48 CPC</strong>, which once set its own 12-year limit, has been repealed. Article 136 now governs.</li>
</ul>
<p>Work out the last date with the <a href="/limitation-calculator">DifAi limitation calculator</a> and track the execution petition by <a href="/case-status-by-cnr-number">CNR number</a>.</p>`,
    faq: [
      { q: 'What is the limitation period for executing a decree?', a: 'Twelve years from when the decree becomes enforceable, under Article 136 of the Limitation Act, 1963. A decree granting a mandatory injunction must be enforced within 3 years under Article 135.' },
      { q: 'Is there a time limit to enforce a perpetual injunction?', a: 'No. The proviso to Article 136 says an application to enforce or execute a decree granting a perpetual injunction is not subject to any period of limitation.' },
      { q: 'Can delay in filing an execution petition be condoned?', a: 'No. Section 5 of the Limitation Act does not apply to applications under Order XXI of the CPC, so a late execution application cannot be saved by condonation.' },
    ],
    sources: [
      { label: 'Limitation Act, 1963: Sections 3, 4, 5, 15 and Articles 135, 136 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
      { label: 'Code of Civil Procedure, 1908: Order XXI Rules 22 and 32 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
    ],
    checkedAgainst: 'the Limitation Act, 1963 and the Code of Civil Procedure, 1908',
    cta: 'Track limitation deadlines with DifAi',
  },
  {
    slug: 'limitation-period-specific-performance',
    kind: 'guide',
    nav: null,
    crumb: 'Specific performance limitation',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Limitation Period for Specific Performance Suit | DifAi',
    description:
      'Three years under Article 54: from the date fixed for performance, or if no date is fixed, from notice that performance is refused.',
    h1: 'Limitation period for a specific performance suit',
    answer:
      'A suit for specific performance of a contract must be filed within three years under Article 54 of the Limitation Act, 1963. Time runs from the date fixed for performance. If the contract fixes no date, time runs from when the plaintiff has notice that performance is refused. Section 5 condonation does not apply to suits, so a late suit is dismissed.',
    body: `
<h2>The article that applies (Schedule, Limitation Act, 1963)</h2>
<table>
<tr><th>Article</th><th>Description of suit</th><th>Period</th><th>Time runs from</th></tr>
<tr><td>54</td><td>For specific performance of a contract</td><td>Three years</td><td>The date fixed for performance or, if no date is fixed, when the plaintiff has notice that performance is refused</td></tr>
<tr><td>55</td><td>For compensation for breach of a contract, express or implied, not specially provided for elsewhere</td><td>Three years</td><td>When the contract is broken; for successive breaches, when the breach sued on occurs; for a continuing breach, when it ceases</td></tr>
</table>
<p>Article 55 matters when the plaint also asks, in the alternative, for damages for breach of the same contract.</p>
<h2>Which limb of Article 54 applies</h2>
<ul>
<li><strong>Date fixed in the contract:</strong> three years run from that date.</li>
<li><strong>No date fixed:</strong> three years run from the day the plaintiff learns that the defendant refuses to perform. Plead that date and how the refusal was conveyed, such as a reply notice or a sale to a third party.</li>
</ul>
<h2>How to count</h2>
<ul>
<li><strong>First day left out:</strong> the day from which the period runs is excluded (Section 12(1)).</li>
<li><strong>Court closed on the last day:</strong> the suit may be filed on the day the court reopens (Section 4).</li>
<li><strong>Wrong court:</strong> time spent prosecuting the same matter in good faith in a court without jurisdiction is excluded (Section 14).</li>
<li><strong>Acknowledgment:</strong> a written acknowledgment of liability signed before expiry starts a fresh period (Section 18).</li>
</ul>
<h2>Delay</h2>
<p>Section 5 does not apply to suits. A suit filed after three years is dismissed under Section 3, even if the defendant does not raise limitation.</p>
<h2>Rules to remember</h2>
<ul>
<li><strong>Find the right limb first:</strong> a date fixed in the agreement decides the start date.</li>
<li><strong>Record the refusal date</strong> when no date is fixed, and plead it in the plaint.</li>
<li><strong>Readiness and willingness</strong> to perform must also be pleaded (Section 16(c), Specific Relief Act, 1963).</li>
</ul>
<p>Work out the last date with the <a href="/limitation-calculator">DifAi limitation calculator</a>, and see the <a href="/plaint-format">plaint format</a>.</p>`,
    faq: [
      { q: 'What is the limitation period for specific performance of an agreement to sell?', a: 'Three years under Article 54 of the Limitation Act, 1963, from the date fixed for performance or, if no date is fixed, from when the buyer has notice that the seller refuses to perform.' },
      { q: 'When does limitation start if the agreement fixes no date?', a: 'From the date the plaintiff has notice that performance is refused. Plead that date and how the refusal came to the plaintiff\'s notice.' },
      { q: 'Can delay in filing a specific performance suit be condoned?', a: 'No. Section 5 of the Limitation Act covers appeals and applications, not suits. A late suit is dismissed under Section 3.' },
    ],
    sources: [
      { label: 'Limitation Act, 1963: Sections 3, 4, 5, 12, 14, 18 and Articles 54, 55 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
    ],
    checkedAgainst: 'the Limitation Act, 1963 (Sections 3, 4, 5, 12, 14, 18 and Articles 54 and 55 of the Schedule)',
    cta: 'Track limitation deadlines with DifAi',
  },
  {
    slug: 'limitation-period-suit-for-possession',
    kind: 'guide',
    nav: null,
    crumb: 'Limitation for possession suits',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Limitation Period for Suit for Possession | DifAi',
    description:
      'Twelve years under Articles 64 and 65: from dispossession for a suit on prior possession, or from when the defendant\'s possession turns adverse.',
    h1: 'Limitation period for a suit for possession of immovable property',
    answer:
      'A suit for possession of immovable property must be filed within twelve years under the Limitation Act, 1963. Under Article 64, a suit based on previous possession runs from the date of dispossession. Under Article 65, a suit based on title runs only from when the defendant\'s possession becomes adverse to the plaintiff. Once the period expires, the owner\'s right itself is extinguished (Section 27).',
    body: `
<h2>The articles that apply (Schedule, Limitation Act, 1963)</h2>
<table>
<tr><th>Article</th><th>Description of suit</th><th>Period</th><th>Time runs from</th></tr>
<tr><td>64</td><td>For possession of immovable property based on previous possession and not on title, where the plaintiff was dispossessed while in possession</td><td>Twelve years</td><td>The date of dispossession</td></tr>
<tr><td>65</td><td>For possession of immovable property, or any interest in it, based on title</td><td>Twelve years</td><td>When the possession of the defendant becomes adverse to the plaintiff</td></tr>
<tr><td>66</td><td>For possession of immovable property where the plaintiff became entitled to possession because of a forfeiture or breach of condition</td><td>Twelve years</td><td>When the forfeiture is incurred or the condition is broken</td></tr>
<tr><td>67</td><td>By a landlord to recover possession from a tenant</td><td>Twelve years</td><td>When the tenancy is determined</td></tr>
</table>
<h2>Article 64 or Article 65</h2>
<ul>
<li><strong>Article 64</strong> suits rest on prior possession alone. The clock starts on the day of dispossession.</li>
<li><strong>Article 65</strong> suits rest on title. The plaintiff proves title. Time does not run merely because someone else is in possession; it runs only from when that possession becomes adverse. A defendant who says the suit is barred must show when and how his possession became adverse.</li>
<li><strong>Explanation to Article 65:</strong> for a remainderman, reversioner (other than a landlord) or devisee, possession becomes adverse only when their estate falls into possession; for a Hindu or Muslim entitled on the death of a Hindu or Muslim female, only when she dies.</li>
</ul>
<h2>How adverse possession is pleaded</h2>
<p>A party relying on adverse possession should plead, with dates:</p>
<ul>
<li>when and how possession began, and that it did not begin by permission, lease or licence;</li>
<li>the date from which the possession became hostile to the true owner, and who that owner is;</li>
<li>that the possession was actual, open and continuous, known to the owner, and not by force or in secret;</li>
<li>that it lasted twelve years from that date before the suit or claim.</li>
</ul>
<p>Long possession alone is not enough. A tenant, licensee or co-owner holds with the owner's consent or on the owner's behalf, so time does not run until there is a clear, open assertion of hostile title.</p>
<h2>How to count and delay</h2>
<ul>
<li><strong>Court closed on the last day:</strong> the suit may be filed on the day the court reopens (Section 4).</li>
<li><strong>Wrong court:</strong> time spent in good faith in a court without jurisdiction is excluded (Section 14).</li>
<li><strong>No condonation:</strong> Section 5 does not apply to suits. A late suit is dismissed under Section 3.</li>
</ul>
<h2>Rules to remember</h2>
<ul>
<li><strong>Expiry ends the right, not just the remedy</strong> (Section 27).</li>
<li><strong>Government suits</strong> get thirty years, counted as for a like suit by a private person (Article 112).</li>
<li><strong>Recent dispossession:</strong> a suit within six months of dispossession under Section 6 of the Specific Relief Act, 1963 needs no proof of title, but cannot be brought against the Government.</li>
</ul>
<p>Work out the last date with the <a href="/limitation-calculator">DifAi limitation calculator</a>, and see the <a href="/plaint-format">plaint format</a>.</p>`,
    faq: [
      { q: 'What is the limitation period for a suit for possession based on title?', a: 'Twelve years under Article 65 of the Limitation Act, 1963, counted from when the defendant\'s possession becomes adverse to the plaintiff, not from when the defendant entered.' },
      { q: 'What is the limitation for a suit after dispossession, without relying on title?', a: 'Twelve years from the date of dispossession under Article 64. A summary suit under Section 6 of the Specific Relief Act, 1963 must be filed within six months of dispossession.' },
      { q: 'What happens when the twelve years expire?', a: 'The suit is barred under Section 3 and, under Section 27, the owner\'s right to the property is extinguished. Section 5 condonation does not apply to suits.' },
    ],
    sources: [
      { label: 'Limitation Act, 1963: Sections 3, 4, 5, 14, 27 and Articles 64 to 67, 112 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
    ],
    checkedAgainst: 'the Limitation Act, 1963 (Sections 3, 4, 5, 14, 27 and Articles 64, 65, 66, 67 and 112 of the Schedule)',
    cta: 'Track limitation deadlines with DifAi',
  },
  {
    slug: 'limitation-period-consumer-complaint',
    kind: 'guide',
    nav: null,
    crumb: 'Limitation for consumer cases',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Limitation Period for Consumer Complaint | DifAi',
    description:
      'Two years from the date the cause of action arises, under Section 69 of the Consumer Protection Act, 2019. Later complaints need sufficient cause.',
    h1: 'Limitation period for a consumer complaint',
    answer:
      'A consumer complaint must be filed within two years from the date on which the cause of action arose, under Section 69(1) of the Consumer Protection Act, 2019. The District, State or National Commission may admit a later complaint under Section 69(2) if the complainant shows sufficient cause for the delay, but only after recording its reasons for condoning it.',
    body: `
<h2>The periods that apply (Consumer Protection Act, 2019)</h2>
<table>
<tr><th>Section</th><th>Description</th><th>Period</th><th>Time runs from</th></tr>
<tr><td>69(1)</td><td>Complaint to the District, State or National Commission</td><td>Two years</td><td>The date on which the cause of action arises</td></tr>
<tr><td>41</td><td>Appeal to the State Commission against a District Commission order</td><td>45 days</td><td>The date of the order</td></tr>
<tr><td>51(1)</td><td>Appeal to the National Commission against a State Commission order in its original jurisdiction</td><td>30 days</td><td>The date of the order</td></tr>
<tr><td>67</td><td>Appeal to the Supreme Court against a National Commission order in its original jurisdiction</td><td>30 days</td><td>The date of the order</td></tr>
</table>
<p>Each of these appeals needs a deposit of fifty per cent of the amount ordered before it is entertained, and each allows a later appeal for sufficient cause.</p>
<h2>How to count</h2>
<ul>
<li><strong>Fix the cause of action date:</strong> the day the deficiency in service, defective goods or unfair trade practice gave the right to complain, such as a refusal of a refund or a repudiation of a claim.</li>
<li><strong>First day left out:</strong> a period counted "from" a date excludes that date (Section 9, General Clauses Act, 1897).</li>
<li><strong>Commission closed on the last day:</strong> filing on the next working day is in time (Section 10, General Clauses Act, 1897).</li>
</ul>
<h2>Delay</h2>
<p>The Act has its own rule. Under Section 69(2) a late complaint may be entertained if the complainant satisfies the Commission that there was sufficient cause. No such complaint is entertained unless the Commission records its reasons for condoning the delay. File an application for condonation with an affidavit that explains the whole period of delay with dates and documents.</p>
<h2>Rules to remember</h2>
<ul>
<li><strong>Two years</strong> from the cause of action, not from a legal notice. A notice does not extend time.</li>
<li><strong>Delay needs a separate application</strong> and reasons recorded by the Commission.</li>
<li><strong>Appeals need the fifty per cent deposit</strong> as well as filing in time.</li>
</ul>
<p>Work out the last date with the <a href="/limitation-calculator">DifAi limitation calculator</a>, and see the <a href="/consumer-complaint-format">consumer complaint format</a>.</p>`,
    faq: [
      { q: 'What is the time limit to file a consumer complaint?', a: 'Two years from the date on which the cause of action arose, under Section 69(1) of the Consumer Protection Act, 2019.' },
      { q: 'Can a consumer complaint be filed after two years?', a: 'Yes, if the Commission is satisfied there was sufficient cause for the delay. Under Section 69(2) it must record its reasons for condoning the delay.' },
      { q: 'What is the time limit to appeal a District Commission order?', a: '45 days from the date of the order, to the State Commission under Section 41, with a deposit of fifty per cent of the amount ordered.' },
    ],
    sources: [
      { label: 'Consumer Protection Act, 2019: Sections 41, 51, 67 and 69 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/15256' },
      { label: 'General Clauses Act, 1897: Sections 9 and 10 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2328' },
    ],
    checkedAgainst: 'the Consumer Protection Act, 2019 (Sections 41, 51, 67 and 69) and the General Clauses Act, 1897 (Sections 9 and 10)',
    cta: 'Track limitation deadlines with DifAi',
  },
  {
    slug: 'time-limit-for-written-statement',
    kind: 'guide',
    nav: null,
    crumb: 'Written statement time limit',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Time Limit for Written Statement under CPC | DifAi',
    description:
      'Thirty days from service of summons under Order VIII Rule 1 CPC, up to 90 days with reasons, and a hard 120-day limit in commercial suits.',
    h1: 'Time limit for filing a written statement',
    answer:
      'Under Order VIII Rule 1 of the Code of Civil Procedure, 1908, a defendant must file the written statement within 30 days from service of summons. The court may allow it up to 90 days from service, for reasons recorded in writing. In a commercial suit the outer limit is 120 days, with costs, after which the right to file is forfeited.',
    body: `
<h2>The time limits (Order VIII, CPC)</h2>
<table>
<tr><th>Provision</th><th>Description</th><th>Period</th><th>Time runs from</th></tr>
<tr><td>Order VIII Rule 1</td><td>Written statement of defence, any suit</td><td>30 days</td><td>The date of service of summons on the defendant</td></tr>
<tr><td>Order VIII Rule 1, first proviso</td><td>Later filing, on a day the court specifies, for reasons recorded in writing</td><td>Not later than 90 days</td><td>The date of service of summons</td></tr>
<tr><td>Order VIII Rule 1, proviso for commercial disputes</td><td>Later filing in a commercial suit, for reasons recorded in writing and on payment of costs</td><td>Not later than 120 days</td><td>The date of service of summons; after 120 days the right is forfeited and the court cannot take it on record</td></tr>
</table>
<p>The commercial proviso applies to commercial disputes of a specified value (Rs. 3,00,000 or more), because Section 16 of the Commercial Courts Act, 2015 amends the CPC for those suits. A proviso to Order VIII Rule 10 also bars the court from extending the time in a commercial suit.</p>
<h2>Commercial and ordinary suits are treated differently</h2>
<ul>
<li><strong>Commercial suits:</strong> the 120-day limit is mandatory. After it, the written statement cannot be taken on record.</li>
<li><strong>Ordinary civil suits:</strong> courts have treated the 90-day limit as directory, not mandatory. A written statement may still be accepted after 90 days in exceptional cases, for reasons recorded and usually with costs. Do not rely on this; check the latest Supreme Court position.</li>
</ul>
<h2>How to count</h2>
<ul>
<li><strong>Start from service:</strong> the day the summons was served is left out (Section 9, General Clauses Act, 1897).</li>
<li><strong>Court closed on the last day:</strong> filing on the day it reopens is in time (Section 10, General Clauses Act, 1897).</li>
</ul>
<h2>Delay</h2>
<p>Section 5 of the Limitation Act does not govern this time. Seek leave under the proviso: file the written statement with an application, supported by an affidavit, explaining why it could not be filed in 30 days. If no written statement is filed, the court may pronounce judgment or make another order under Order VIII Rule 10.</p>
<h2>Rules to remember</h2>
<ul>
<li><strong>Diarise day 30, day 90 and, in commercial suits, day 120</strong> from service of summons.</li>
<li><strong>Counter-claim and set-off</strong> go in the written statement (Order VIII Rules 6 and 6A).</li>
<li><strong>Commercial suits</strong> also need a statement of truth and specific denials.</li>
</ul>
<p>Track the dates with the <a href="/limitation-calculator">DifAi limitation calculator</a>, and see the <a href="/written-statement-format">written statement format</a>.</p>`,
    faq: [
      { q: 'What is the time limit to file a written statement under CPC?', a: '30 days from service of summons under Order VIII Rule 1. The court may extend it up to 90 days from service for reasons recorded in writing.' },
      { q: 'Can a written statement be filed after 120 days in a commercial suit?', a: 'No. After 120 days from service of summons the defendant forfeits the right, and the court cannot take the written statement on record.' },
      { q: 'Can a written statement be filed after 90 days in an ordinary suit?', a: 'Courts have treated the 90 days as directory in non-commercial suits, so late filing may be allowed in exceptional cases with reasons and costs. Check the latest Supreme Court position before relying on it.' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908: Order VIII Rules 1, 6, 6A and 10 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
      { label: 'Commercial Courts Act, 2015: Section 16 and Schedule (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2156' },
      { label: 'General Clauses Act, 1897: Sections 9 and 10 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2328' },
    ],
    checkedAgainst: 'the Code of Civil Procedure, 1908 (Order VIII), the Commercial Courts Act, 2015 and the General Clauses Act, 1897',
    cta: 'Track limitation deadlines with DifAi',
  },
  {
    slug: 'condonation-of-delay-section-5-limitation-act',
    kind: 'guide',
    nav: null,
    crumb: 'Condonation of delay (s.5)',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Condonation of Delay under Section 5 Limitation Act | DifAi',
    description:
      'Section 5 lets a court admit a late appeal or application for sufficient cause. It does not apply to suits or Order XXI applications.',
    h1: 'Condonation of delay under Section 5 of the Limitation Act',
    answer:
      'Section 5 of the Limitation Act, 1963 lets a court admit an appeal or application filed after the limitation period if the party shows sufficient cause for not filing in time. It does not apply to suits, or to applications under Order XXI CPC in execution. The delay is counted after exclusions such as Section 12 and must be explained in an affidavit.',
    body: `
<h2>Common periods where Section 5 applies (Schedule, Limitation Act, 1963)</h2>
<table>
<tr><th>Article</th><th>Description</th><th>Period</th><th>Time runs from</th></tr>
<tr><td>116</td><td>Appeal under the CPC to a High Court</td><td>Ninety days</td><td>The date of the decree or order</td></tr>
<tr><td>116</td><td>Appeal under the CPC to any other court</td><td>Thirty days</td><td>The date of the decree or order</td></tr>
<tr><td>117</td><td>Appeal from a decree or order of a High Court to the same court</td><td>Thirty days</td><td>The date of the decree or order</td></tr>
<tr><td>122</td><td>To restore a suit or appeal dismissed for default</td><td>Thirty days</td><td>The date of dismissal</td></tr>
<tr><td>123</td><td>To set aside an ex parte decree</td><td>Thirty days</td><td>The date of the decree or, where summons was not duly served, when the applicant learns of the decree</td></tr>
<tr><td>124</td><td>For review of a judgment</td><td>Thirty days</td><td>The date of the decree or order</td></tr>
<tr><td>131</td><td>Revision under the CPC</td><td>Ninety days</td><td>The date of the decree or order sought to be revised</td></tr>
<tr><td>137</td><td>Any other application with no period provided elsewhere</td><td>Three years</td><td>When the right to apply accrues</td></tr>
</table>
<h2>What Section 5 says</h2>
<ul>
<li><strong>Covers:</strong> any appeal or any application, other than an application under Order XXI CPC.</li>
<li><strong>Test:</strong> the appellant or applicant must satisfy the court that there was sufficient cause for not filing within the period.</li>
<li><strong>Explanation:</strong> being misled by an order, practice or judgment of the High Court in working out the period may be sufficient cause.</li>
<li><strong>Does not cover suits.</strong> Under Section 3, a suit, appeal or application filed late is dismissed even if limitation is not raised as a defence, unless Sections 4 to 24 save it.</li>
</ul>
<h2>Count the delay correctly first</h2>
<ul>
<li><strong>Section 12(2):</strong> for an appeal, revision or review, leave out the day the judgment was pronounced and the time needed to obtain a certified copy of the decree or order.</li>
<li><strong>Section 4:</strong> if the court is closed on the last day, filing on the reopening day is in time.</li>
<li><strong>Section 14:</strong> time spent in good faith in a court without jurisdiction is excluded for applications.</li>
</ul>
<p>Only the days left after these exclusions need to be condoned.</p>
<h2>How the application is framed</h2>
<ol>
<li><strong>Title:</strong> application under Section 5 of the Limitation Act, 1963 to condone a delay of a stated number of days in filing the appeal or application.</li>
<li><strong>Dates:</strong> the date of the order, the date the copy was applied for and received, the last date to file, and the date of filing.</li>
<li><strong>Explanation:</strong> account for the whole period of delay, day by day or period by period, with the reason for each gap.</li>
<li><strong>Affidavit and documents:</strong> support the facts with the party's affidavit and documents such as medical certificates or correspondence.</li>
<li><strong>Prayer:</strong> to condone the delay and take the appeal or application on file.</li>
</ol>
<p>For a late appeal under the CPC, Order XLI Rule 3A requires this application, supported by affidavit, to accompany the memorandum of appeal. Notice goes to the respondent and the court decides it before hearing the appeal.</p>
<h2>Rules to remember</h2>
<ul>
<li><strong>Section 5 is for appeals and applications only,</strong> never suits, and not Order XXI applications.</li>
<li><strong>Special laws can exclude or cap it</strong> (Section 29(2)); some have their own proviso, such as Section 142(1)(b) NI Act and Section 69(2) Consumer Protection Act, 2019.</li>
<li><strong>Explain every period of delay</strong> with dates; an unexplained gap is the usual reason for refusal.</li>
</ul>
<p>Work out the last date with the <a href="/limitation-calculator">DifAi limitation calculator</a>. For suits, where Section 5 does not help, see the <a href="/limitation-period-money-recovery-suit">limitation for money recovery suits</a>.</p>`,
    faq: [
      { q: 'Does Section 5 of the Limitation Act apply to suits?', a: 'No. It applies to appeals and applications only. A suit filed after limitation is dismissed under Section 3, unless a provision in Sections 4 to 24 saves it.' },
      { q: 'What must an application for condonation of delay contain?', a: 'The number of days of delay, the key dates, an explanation for the whole period of delay, and a supporting affidavit with documents. For a CPC appeal, Order XLI Rule 3A requires it to accompany the appeal.' },
      { q: 'Does Section 5 apply to execution applications?', a: 'No. Section 5 expressly excludes applications under any provision of Order XXI of the Code of Civil Procedure, 1908.' },
    ],
    sources: [
      { label: 'Limitation Act, 1963: Sections 3, 4, 5, 12, 14, 29 and Articles 116 to 137 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
      { label: 'Code of Civil Procedure, 1908: Order XLI Rule 3A and Order XXI (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
    ],
    checkedAgainst: 'the Limitation Act, 1963 (Sections 3, 4, 5, 12, 14, 29 and Articles 116, 117, 122, 123, 124, 131 and 137) and the Code of Civil Procedure, 1908 (Order XLI Rule 3A)',
    cta: 'Track limitation deadlines with DifAi',
  },
  {
    slug: 'crpc-to-bnss-section-table',
    kind: 'guide',
    nav: null,
    crumb: 'CrPC to BNSS table',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'CrPC to BNSS Section Table (1973 to 2023) | DifAi',
    description:
      'Old CrPC sections and their BNSS numbers: FIR 154 to 173, remand 167 to 187, bail 437, 438, 439 to 480, 482, 483, and inherent powers 482 to 528.',
    h1: 'CrPC to BNSS section table',
    answer:
      'The Bharatiya Nagarik Suraksha Sanhita, 2023 (BNSS) replaced the Code of Criminal Procedure, 1973 from 1 July 2024. Key moves: the FIR went from Section 154 to 173, remand from 167 to 187, regular bail from 437 and 439 to 480 and 483, anticipatory bail from 438 to 482, and inherent powers from 482 to 528. Under Section 531, matters pending on that date continue under the CrPC.',
    body: `
<h2>FIR and investigation</h2>
<table>
<tr><th>Subject</th><th>CrPC, 1973</th><th>BNSS, 2023</th></tr>
<tr><td>Information in cognizable cases (FIR)</td><td>154(1)</td><td>173(1)</td></tr>
<tr><td>Zero FIR: information given irrespective of where the offence was committed</td><td>No express provision</td><td>173(1)</td></tr>
<tr><td>Copy of the FIR to the informant</td><td>154(2)</td><td>173(2)</td></tr>
<tr><td>Preliminary enquiry for offences punishable with 3 years or more but less than 7 years</td><td>No provision</td><td>173(3)</td></tr>
<tr><td>Refusal to record the FIR: information to the Superintendent of Police</td><td>154(3)</td><td>173(4)</td></tr>
<tr><td>Information as to non-cognizable cases</td><td>155</td><td>174</td></tr>
<tr><td>Police power to investigate a cognizable case</td><td>156</td><td>175</td></tr>
<tr><td>Magistrate ordering investigation</td><td>156(3)</td><td>175(3)</td></tr>
<tr><td>Procedure for investigation</td><td>157</td><td>176</td></tr>
<tr><td>Examination of witnesses by police</td><td>161</td><td>180</td></tr>
<tr><td>Recording of confessions and statements by a Magistrate</td><td>164</td><td>183</td></tr>
<tr><td>Medical examination of a rape victim</td><td>164A</td><td>184</td></tr>
<tr><td>Police report on completion of investigation (charge sheet)</td><td>173</td><td>193</td></tr>
<tr><td>Further investigation</td><td>173(8)</td><td>193(9)</td></tr>
<tr><td>Summons to produce a document or other thing</td><td>91</td><td>94</td></tr>
</table>
<h2>Arrest, remand and bail</h2>
<table>
<tr><th>Subject</th><th>CrPC, 1973</th><th>BNSS, 2023</th></tr>
<tr><td>When police may arrest without warrant</td><td>41</td><td>35</td></tr>
<tr><td>Notice of appearance instead of arrest</td><td>41A</td><td>35(3) to 35(6)</td></tr>
<tr><td>Right of an arrested person to meet an advocate</td><td>41D</td><td>38</td></tr>
<tr><td>Arrest how made</td><td>46</td><td>43</td></tr>
<tr><td>Person arrested to be told the grounds of arrest</td><td>50</td><td>47</td></tr>
<tr><td>Arrested person not to be detained more than 24 hours</td><td>57</td><td>58</td></tr>
<tr><td>Remand when investigation cannot be completed in 24 hours</td><td>167</td><td>187</td></tr>
<tr><td>Default bail when investigation is not completed in 60 or 90 days</td><td>167(2)</td><td>187(3)</td></tr>
<tr><td>Bail in bailable offences</td><td>436</td><td>478</td></tr>
<tr><td>Maximum detention of an undertrial prisoner</td><td>436A</td><td>479</td></tr>
<tr><td>Bail in non-bailable offences (Magistrate)</td><td>437</td><td>480</td></tr>
<tr><td>Bond to appear before the appellate court</td><td>437A</td><td>481</td></tr>
<tr><td>Anticipatory bail</td><td>438</td><td>482</td></tr>
<tr><td>Special powers of the High Court or Court of Session regarding bail</td><td>439</td><td>483</td></tr>
</table>
<h2>Cognizance, process and trial</h2>
<table>
<tr><th>Subject</th><th>CrPC, 1973</th><th>BNSS, 2023</th></tr>
<tr><td>Cognizance of offences by a Magistrate</td><td>190</td><td>210</td></tr>
<tr><td>Cognizance by a Court of Session</td><td>193</td><td>213</td></tr>
<tr><td>Sanction to prosecute judges and public servants</td><td>197</td><td>218</td></tr>
<tr><td>Examination of the complainant</td><td>200</td><td>223</td></tr>
<tr><td>Postponement of issue of process</td><td>202</td><td>225</td></tr>
<tr><td>Issue of process (summons or warrant)</td><td>204</td><td>227</td></tr>
<tr><td>Dispensing with the personal attendance of the accused</td><td>205</td><td>228</td></tr>
<tr><td>Form of summons</td><td>61</td><td>63</td></tr>
<tr><td>Form of warrant of arrest</td><td>70</td><td>72</td></tr>
<tr><td>Proclamation for a person absconding</td><td>82</td><td>84</td></tr>
<tr><td>Supply of police report and documents to the accused</td><td>207</td><td>230</td></tr>
<tr><td>Discharge and framing of charge (Sessions case)</td><td>227, 228</td><td>250, 251</td></tr>
<tr><td>Discharge and framing of charge (warrant case on police report)</td><td>239, 240</td><td>262, 263</td></tr>
<tr><td>Plea bargaining</td><td>265A to 265L</td><td>289 to 300</td></tr>
<tr><td>Power to postpone or adjourn proceedings</td><td>309</td><td>346</td></tr>
<tr><td>Power to summon or recall a witness</td><td>311</td><td>348</td></tr>
<tr><td>Examination of the accused</td><td>313</td><td>351</td></tr>
<tr><td>Proceeding against a person who appears to be guilty</td><td>319</td><td>358</td></tr>
<tr><td>Compounding of offences</td><td>320</td><td>359</td></tr>
<tr><td>Withdrawal from prosecution</td><td>321</td><td>360</td></tr>
<tr><td>Maintenance of wives, children and parents</td><td>125</td><td>144</td></tr>
</table>
<h2>Appeals, revision and other powers</h2>
<table>
<tr><th>Subject</th><th>CrPC, 1973</th><th>BNSS, 2023</th></tr>
<tr><td>No appeal unless provided for</td><td>372</td><td>413</td></tr>
<tr><td>Appeals from convictions</td><td>374</td><td>415</td></tr>
<tr><td>Appeal against acquittal</td><td>378</td><td>419</td></tr>
<tr><td>Suspension of sentence pending appeal</td><td>389</td><td>430</td></tr>
<tr><td>Revision: calling for records</td><td>397</td><td>438</td></tr>
<tr><td>High Court's powers of revision</td><td>401</td><td>442</td></tr>
<tr><td>Transfer of cases by the High Court</td><td>407</td><td>447</td></tr>
<tr><td>Victim compensation scheme</td><td>357A</td><td>396</td></tr>
<tr><td>Custody and disposal of property during trial</td><td>451</td><td>497</td></tr>
<tr><td>Limitation for taking cognizance</td><td>468</td><td>514</td></tr>
<tr><td>Extension of the period of limitation</td><td>473</td><td>519</td></tr>
<tr><td>Inherent powers of the High Court</td><td>482</td><td>528</td></tr>
<tr><td>Repeal and savings</td><td>484</td><td>531</td></tr>
</table>
<h2>Changes worth knowing</h2>
<ul>
<li><strong>FIR (Section 173):</strong> information may be given at any police station, irrespective of where the offence was committed, and by electronic communication, which the informant must sign within three days.</li>
<li><strong>Magistrate's order to investigate (Section 175(3)):</strong> the application must be supported by an affidavit made under Section 173(4), that is, after approaching the Superintendent of Police. The Magistrate may make an inquiry and consider the police officer's submission.</li>
<li><strong>Police custody (Section 187(2)):</strong> up to 15 days, in whole or in parts, at any time during the first 40 days (60-day cases) or the first 60 days (90-day cases).</li>
<li><strong>Further investigation during trial (Section 193(9) proviso):</strong> only with the court's permission, to be completed within 90 days unless the court extends it.</li>
<li><strong>Copies to the accused (Section 230):</strong> within 14 days of production or appearance.</li>
<li><strong>Discharge applications:</strong> within 60 days of commitment in a Sessions case (Section 250(1)), and within 60 days of supply of copies in a warrant case (Section 262(1)).</li>
<li><strong>Undertrial detention (Section 479):</strong> a first-time offender is released on bond after one-third of the maximum sentence. The section does not apply to offences punishable with death or life imprisonment, and Section 479(2) bars release where more than one case is pending.</li>
</ul>
<h2>Which code applies</h2>
<p>Under Section 531(2)(a) BNSS, an appeal, application, trial, inquiry or investigation pending immediately before 1 July 2024 continues under the CrPC as if the BNSS had not come into force. Anything started after that date follows the BNSS. For proceedings that straddle the date, check the latest Supreme Court position.</p>
<h2>Rules to remember</h2>
<ul>
<li><strong>Section 482 has changed meaning.</strong> Old Section 482 CrPC (inherent powers, quash petitions) is now Section 528 BNSS. Section 482 BNSS is anticipatory bail.</li>
<li><strong>Cite both numbers</strong> while courts and colleagues adjust, for example "Section 528 BNSS (old Section 482 CrPC)".</li>
<li><strong>The offence and the procedure can come from different Acts.</strong> An offence committed before 1 July 2024 stays under the Indian Penal Code, even where the procedure now follows the BNSS.</li>
<li><strong>Check the heading of old precedents</strong> before you reuse them, since the section numbers they discuss have moved.</li>
</ul>
<p>For the petitions themselves, see the <a href="/bail-application-format">bail application format</a>, the <a href="/anticipatory-bail-format">anticipatory bail format</a> and the <a href="/quash-petition-format">quash petition format</a>.</p>`,
    faq: [
      { q: 'What is Section 482 CrPC in BNSS?', a: 'Section 528 BNSS. The inherent powers of the High Court, used for quash petitions, moved from Section 482 CrPC to Section 528 BNSS. Section 482 BNSS now deals with anticipatory bail.' },
      { q: 'Which BNSS section replaced Section 156(3) CrPC?', a: 'Section 175(3) BNSS. The application to the Magistrate must be supported by an affidavit made under Section 173(4), after the information has been sent to the Superintendent of Police.' },
      { q: 'Does the BNSS apply to cases pending before 1 July 2024?', a: 'No. Under Section 531(2)(a) BNSS, an appeal, application, trial, inquiry or investigation pending immediately before 1 July 2024 continues under the CrPC as if the BNSS had not come into force.' },
    ],
    sources: [
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023: Sections 35, 173, 175, 187, 193, 478 to 483, 528 and 531 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
    ],
    checkedAgainst: 'the Bharatiya Nagarik Suraksha Sanhita, 2023 and the Code of Criminal Procedure, 1973',
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'ipc-to-bns-section-table',
    kind: 'guide',
    nav: null,
    crumb: 'IPC to BNS table',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'IPC to BNS Section Table: Old and New Sections | DifAi',
    description:
      'IPC to BNS table for the offences you charge and defend most: murder 302 to 103(1), cheating 420 to 318(4), 498A to 85, rape 376 to 64, and new offences.',
    h1: 'IPC to BNS section table',
    answer:
      'The Bharatiya Nyaya Sanhita, 2023 (BNS) replaced the Indian Penal Code, 1860 from 1 July 2024. Most offences have new numbers: murder moved from Section 302 to 103(1), cheating under 420 to 318(4), cruelty under 498A to 85, rape under 376 to 64, and criminal intimidation under 506 to 351(2) and (3). An offence committed before 1 July 2024 stays under the IPC (Section 358 BNS).',
    body: `
<h2>General principles</h2>
<table>
<tr><th>Subject</th><th>IPC, 1860</th><th>BNS, 2023</th></tr>
<tr><td>Acts done by several persons in furtherance of common intention</td><td>34</td><td>3(5)</td></tr>
<tr><td>Abetment of a thing</td><td>107</td><td>45</td></tr>
<tr><td>Criminal conspiracy: definition and punishment</td><td>120A, 120B</td><td>61(1), 61(2)</td></tr>
<tr><td>Attempt to commit offences (general)</td><td>511</td><td>62</td></tr>
</table>
<h2>Offences against the body</h2>
<table>
<tr><th>Offence</th><th>IPC, 1860</th><th>BNS, 2023</th></tr>
<tr><td>Culpable homicide</td><td>299</td><td>100</td></tr>
<tr><td>Murder</td><td>300</td><td>101</td></tr>
<tr><td>Punishment for murder</td><td>302</td><td>103(1)</td></tr>
<tr><td>Culpable homicide not amounting to murder: punishment</td><td>304</td><td>105</td></tr>
<tr><td>Causing death by negligence</td><td>304A</td><td>106(1)</td></tr>
<tr><td>Abetment of suicide</td><td>306</td><td>108</td></tr>
<tr><td>Attempt to murder</td><td>307</td><td>109</td></tr>
<tr><td>Attempt to commit culpable homicide</td><td>308</td><td>110</td></tr>
<tr><td>Hurt</td><td>319</td><td>114</td></tr>
<tr><td>Punishment for voluntarily causing hurt</td><td>323</td><td>115(2)</td></tr>
<tr><td>Grievous hurt</td><td>320</td><td>116</td></tr>
<tr><td>Punishment for voluntarily causing grievous hurt</td><td>325</td><td>117(2)</td></tr>
<tr><td>Voluntarily causing hurt by dangerous weapons or means</td><td>324</td><td>118(1)</td></tr>
<tr><td>Voluntarily causing grievous hurt by dangerous weapons or means</td><td>326</td><td>118(2)</td></tr>
<tr><td>Grievous hurt by use of acid; throwing or attempting to throw acid</td><td>326A, 326B</td><td>124(1), 124(2)</td></tr>
<tr><td>Punishment for wrongful restraint</td><td>341</td><td>126(2)</td></tr>
<tr><td>Punishment for wrongful confinement</td><td>342</td><td>127(2)</td></tr>
<tr><td>Punishment for kidnapping</td><td>363</td><td>137(2)</td></tr>
<tr><td>Kidnapping for ransom</td><td>364A</td><td>140(2)</td></tr>
</table>
<h2>Offences against women and marriage</h2>
<table>
<tr><th>Offence</th><th>IPC, 1860</th><th>BNS, 2023</th></tr>
<tr><td>Rape</td><td>375</td><td>63</td></tr>
<tr><td>Punishment for rape</td><td>376</td><td>64</td></tr>
<tr><td>Gang rape</td><td>376D</td><td>70(1)</td></tr>
<tr><td>Assault or criminal force to a woman with intent to outrage her modesty</td><td>354</td><td>74</td></tr>
<tr><td>Sexual harassment</td><td>354A</td><td>75</td></tr>
<tr><td>Assault or criminal force with intent to disrobe</td><td>354B</td><td>76</td></tr>
<tr><td>Voyeurism</td><td>354C</td><td>77</td></tr>
<tr><td>Stalking</td><td>354D</td><td>78</td></tr>
<tr><td>Word, gesture or act intended to insult the modesty of a woman</td><td>509</td><td>79</td></tr>
<tr><td>Dowry death</td><td>304B</td><td>80</td></tr>
<tr><td>Marrying again during the lifetime of husband or wife</td><td>494</td><td>82(1)</td></tr>
<tr><td>Cruelty by husband or his relatives</td><td>498A</td><td>85 (offence) and 86 (cruelty defined)</td></tr>
</table>
<h2>Offences against property</h2>
<table>
<tr><th>Offence</th><th>IPC, 1860</th><th>BNS, 2023</th></tr>
<tr><td>Theft: definition and punishment</td><td>378, 379</td><td>303(1), 303(2)</td></tr>
<tr><td>Theft in a dwelling house</td><td>380</td><td>305</td></tr>
<tr><td>Extortion: definition and punishment</td><td>383, 384</td><td>308(1), 308(2)</td></tr>
<tr><td>Punishment for robbery</td><td>392</td><td>309(4)</td></tr>
<tr><td>Punishment for dacoity</td><td>395</td><td>310(2)</td></tr>
<tr><td>Dishonest misappropriation of property</td><td>403</td><td>314</td></tr>
<tr><td>Criminal breach of trust: definition and punishment</td><td>405, 406</td><td>316(1), 316(2)</td></tr>
<tr><td>Criminal breach of trust by a public servant, banker, merchant or agent</td><td>409</td><td>316(5)</td></tr>
<tr><td>Dishonestly receiving stolen property</td><td>411</td><td>317(2)</td></tr>
<tr><td>Cheating: definition and punishment</td><td>415, 417</td><td>318(1), 318(2)</td></tr>
<tr><td>Cheating and dishonestly inducing delivery of property</td><td>420</td><td>318(4)</td></tr>
<tr><td>Punishment for cheating by personation</td><td>419</td><td>319(2)</td></tr>
<tr><td>Punishment for mischief</td><td>426</td><td>324(2)</td></tr>
<tr><td>Punishment for criminal trespass</td><td>447</td><td>329(3)</td></tr>
<tr><td>Punishment for house-trespass</td><td>448</td><td>329(4)</td></tr>
</table>
<h2>Documents, intimidation, defamation and public order</h2>
<table>
<tr><th>Offence</th><th>IPC, 1860</th><th>BNS, 2023</th></tr>
<tr><td>Making a false document</td><td>464</td><td>335</td></tr>
<tr><td>Forgery: definition and punishment</td><td>463, 465</td><td>336(1), 336(2)</td></tr>
<tr><td>Forgery for the purpose of cheating</td><td>468</td><td>336(3)</td></tr>
<tr><td>Forgery of a valuable security, will, etc.</td><td>467</td><td>338</td></tr>
<tr><td>Using as genuine a forged document or electronic record</td><td>471</td><td>340(2)</td></tr>
<tr><td>Criminal intimidation: definition and punishment</td><td>503, 506</td><td>351(1), 351(2); threat to cause death or grievous hurt, 351(3)</td></tr>
<tr><td>Intentional insult with intent to provoke breach of the peace</td><td>504</td><td>352</td></tr>
<tr><td>Defamation: definition and punishment</td><td>499, 500</td><td>356(1), 356(2)</td></tr>
<tr><td>Unlawful assembly</td><td>141</td><td>189(1)</td></tr>
<tr><td>Every member of an unlawful assembly guilty of an offence committed in prosecution of the common object</td><td>149</td><td>190</td></tr>
<tr><td>Punishment for rioting; rioting armed with a deadly weapon</td><td>147, 148</td><td>191(2), 191(3)</td></tr>
<tr><td>Promoting enmity between different groups</td><td>153A</td><td>196</td></tr>
<tr><td>Deliberate and malicious acts intended to outrage religious feelings</td><td>295A</td><td>299</td></tr>
<tr><td>Rash driving or riding on a public way</td><td>279</td><td>281</td></tr>
</table>
<h2>New offences with no IPC equivalent</h2>
<ul>
<li><strong>Section 69:</strong> sexual intercourse by deceitful means, including a false promise to marry, not amounting to rape.</li>
<li><strong>Section 103(2):</strong> murder by a group of five or more persons acting in concert on the ground of race, caste or community, sex, place of birth, language, personal belief or any other similar ground (mob lynching).</li>
<li><strong>Section 111:</strong> organised crime. <strong>Section 112:</strong> petty organised crime. <strong>Section 113:</strong> terrorist act.</li>
<li><strong>Section 304:</strong> snatching.</li>
<li><strong>Section 152:</strong> act endangering sovereignty, unity and integrity of India. Sedition under Section 124A IPC has no counterpart in the BNS; Section 152 is a new offence with different wording, so do not treat it as a renumbered 124A.</li>
</ul>
<p>Section 106(2) BNS (causing death by rash and negligent driving and escaping without reporting) was not brought into force with the rest of the Sanhita. Check whether it has been notified before you invoke it.</p>
<h2>Rules to remember</h2>
<ul>
<li><strong>Go by the date of the offence.</strong> Section 358 BNS keeps the IPC alive for offences committed before 1 July 2024, so those are still charged and punished under the IPC.</li>
<li><strong>Many IPC sections are now sub-sections.</strong> Cite the sub-section, for example 318(4) BNS, not just 318.</li>
<li><strong>Check the punishment, not just the number.</strong> Some offences carry changed punishments in the BNS, which matters for bail, limitation and the court of trial.</li>
<li><strong>Cite both numbers</strong> during the transition, for example "Section 318(4) BNS (old Section 420 IPC)".</li>
</ul>
<p>For bail and quash petitions on these offences, see the <a href="/bail-application-format">bail application format</a> and the <a href="/quash-petition-format">quash petition format</a>.</p>`,
    faq: [
      { q: 'What is Section 420 IPC in BNS?', a: 'Section 318(4) of the Bharatiya Nyaya Sanhita, 2023: cheating and dishonestly inducing delivery of property. Cheating itself is defined in Section 318(1), and simple cheating is punished under Section 318(2).' },
      { q: 'What is Section 498A IPC in BNS?', a: 'Section 85 BNS punishes cruelty by the husband or his relatives, and Section 86 defines cruelty. Dowry death, old Section 304B IPC, is Section 80 BNS.' },
      { q: 'What replaced sedition (Section 124A IPC) in BNS?', a: 'Section 124A has no counterpart in the BNS. Section 152 BNS creates a new offence of acts endangering the sovereignty, unity and integrity of India, with its own wording and punishment.' },
    ],
    sources: [
      { label: 'Bharatiya Nyaya Sanhita, 2023: Sections 3, 61 to 64, 69, 74 to 86, 100 to 118, 152, 303 to 340, 351, 356 and 358 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20062' },
    ],
    checkedAgainst: 'the Bharatiya Nyaya Sanhita, 2023 and the Indian Penal Code, 1860',
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'evidence-act-to-bsa-section-table',
    kind: 'guide',
    nav: null,
    crumb: 'Evidence Act to BSA table',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Evidence Act to BSA Section Table (65B to 63) | DifAi',
    description:
      'Evidence Act to BSA table: 65B to 63 with the Schedule certificate, confessions 24-27 to 22-23, dying declaration 32 to 26, burden of proof 101 to 104.',
    h1: 'Evidence Act to BSA section table',
    answer:
      'The Bharatiya Sakshya Adhiniyam, 2023 (BSA) replaced the Indian Evidence Act, 1872 from 1 July 2024. Key moves: electronic records under Section 65B are now Section 63, with a certificate in the Schedule form; confessions under Sections 24 to 27 are now Sections 22 and 23; the dying declaration in Section 32(1) is Section 26(a); and burden of proof, Sections 101 to 106, is now 104 to 109.',
    body: `
<h2>Relevancy, admissions and confessions</h2>
<table>
<tr><th>Subject</th><th>Evidence Act, 1872</th><th>BSA, 2023</th></tr>
<tr><td>Definitions (interpretation clause)</td><td>3</td><td>2</td></tr>
<tr><td>Facts forming part of the same transaction (res gestae)</td><td>6</td><td>4</td></tr>
<tr><td>Motive, preparation and previous or subsequent conduct</td><td>8</td><td>6</td></tr>
<tr><td>Things said or done by a conspirator in reference to the common design</td><td>10</td><td>8</td></tr>
<tr><td>Admission defined</td><td>17</td><td>15</td></tr>
<tr><td>Proof of admissions against persons making them</td><td>21</td><td>19</td></tr>
<tr><td>Confession caused by inducement, threat or promise; confession after the impression is removed; confession under promise of secrecy</td><td>24, 28, 29</td><td>22 and its two provisos</td></tr>
<tr><td>Confession to a police officer</td><td>25</td><td>23(1)</td></tr>
<tr><td>Confession while in police custody, unless before a Magistrate</td><td>26</td><td>23(2)</td></tr>
<tr><td>How much of information received from an accused may be proved (discovery)</td><td>27</td><td>Proviso to 23(2)</td></tr>
<tr><td>Confession of a co-accused in a joint trial</td><td>30</td><td>24</td></tr>
</table>
<h2>Statements, judgments and opinions</h2>
<table>
<tr><th>Subject</th><th>Evidence Act, 1872</th><th>BSA, 2023</th></tr>
<tr><td>Statement by a person who is dead or cannot be found: dying declaration</td><td>32(1)</td><td>26(a)</td></tr>
<tr><td>Evidence in a former proceeding, for proving truth of facts stated</td><td>33</td><td>27</td></tr>
<tr><td>Previous judgments relevant to bar a second suit or trial</td><td>40</td><td>34</td></tr>
<tr><td>Opinions of experts</td><td>45</td><td>39(1)</td></tr>
<tr><td>Opinion of the Examiner of Electronic Evidence</td><td>45A</td><td>39(2)</td></tr>
<tr><td>Opinion as to handwriting</td><td>47</td><td>41(1)</td></tr>
<tr><td>Facts of which the court shall take judicial notice</td><td>57</td><td>52</td></tr>
</table>
<h2>Oral, documentary and electronic evidence</h2>
<table>
<tr><th>Subject</th><th>Evidence Act, 1872</th><th>BSA, 2023</th></tr>
<tr><td>Proof of facts by oral evidence</td><td>59</td><td>54</td></tr>
<tr><td>Oral evidence must be direct</td><td>60</td><td>55</td></tr>
<tr><td>Proof of contents of documents</td><td>61</td><td>56</td></tr>
<tr><td>Primary evidence</td><td>62</td><td>57</td></tr>
<tr><td>Secondary evidence</td><td>63</td><td>58</td></tr>
<tr><td>Cases in which secondary evidence may be given</td><td>65</td><td>60</td></tr>
<tr><td>Electronic or digital record not to be denied admissibility for that reason</td><td>No provision</td><td>61</td></tr>
<tr><td>Special provisions as to evidence relating to electronic records</td><td>65A</td><td>62</td></tr>
<tr><td>Admissibility of electronic records (certificate)</td><td>65B</td><td>63</td></tr>
<tr><td>Public documents</td><td>74</td><td>74(1)</td></tr>
<tr><td>Certified copies of public documents</td><td>76</td><td>75</td></tr>
<tr><td>Evidence of terms of contracts, grants and dispositions reduced to a document</td><td>91</td><td>94</td></tr>
<tr><td>Exclusion of evidence of oral agreement</td><td>92</td><td>95</td></tr>
</table>
<h2>Burden of proof, presumptions and estoppel</h2>
<table>
<tr><th>Subject</th><th>Evidence Act, 1872</th><th>BSA, 2023</th></tr>
<tr><td>Burden of proof</td><td>101</td><td>104</td></tr>
<tr><td>On whom the burden of proof lies</td><td>102</td><td>105</td></tr>
<tr><td>Burden of proof as to a particular fact</td><td>103</td><td>106</td></tr>
<tr><td>Burden of proving a fact especially within knowledge</td><td>106</td><td>109</td></tr>
<tr><td>Birth during marriage, conclusive proof of legitimacy</td><td>112</td><td>116</td></tr>
<tr><td>Presumption as to abetment of suicide by a married woman</td><td>113A</td><td>117</td></tr>
<tr><td>Presumption as to dowry death</td><td>113B</td><td>118</td></tr>
<tr><td>Court may presume existence of certain facts</td><td>114</td><td>119</td></tr>
<tr><td>Presumption as to absence of consent in certain rape prosecutions</td><td>114A</td><td>120</td></tr>
<tr><td>Estoppel</td><td>115</td><td>121</td></tr>
</table>
<h2>Witnesses and examination</h2>
<table>
<tr><th>Subject</th><th>Evidence Act, 1872</th><th>BSA, 2023</th></tr>
<tr><td>Who may testify</td><td>118</td><td>124</td></tr>
<tr><td>Witness unable to communicate verbally</td><td>119</td><td>125</td></tr>
<tr><td>Professional communications with an advocate</td><td>126</td><td>132</td></tr>
<tr><td>Witness not excused from answering on the ground that the answer will criminate</td><td>132</td><td>137</td></tr>
<tr><td>Accomplice</td><td>133</td><td>138</td></tr>
<tr><td>Number of witnesses</td><td>134</td><td>139</td></tr>
<tr><td>Examination-in-chief, cross-examination and re-examination</td><td>137</td><td>142</td></tr>
<tr><td>Order of examinations</td><td>138</td><td>143</td></tr>
<tr><td>Leading questions</td><td>141</td><td>146(1)</td></tr>
<tr><td>Cross-examination as to previous statements in writing</td><td>145</td><td>148</td></tr>
<tr><td>Questions by a party to his own witness (hostile witness)</td><td>154</td><td>157</td></tr>
<tr><td>Impeaching the credit of a witness</td><td>155</td><td>158</td></tr>
<tr><td>Former statements to corroborate later testimony</td><td>157</td><td>160</td></tr>
<tr><td>Refreshing memory</td><td>159</td><td>162</td></tr>
<tr><td>Judge's power to put questions or order production</td><td>165</td><td>168</td></tr>
</table>
<h2>Electronic evidence under Section 63</h2>
<ul>
<li><strong>The certificate is in a set form.</strong> Section 63(4) requires a certificate in the form specified in the Schedule. Part A is filled by the party producing the record; Part B is filled by an expert.</li>
<li><strong>Two signatures:</strong> the certificate is signed by the person in charge of the computer or communication device, or of the relevant activities, and by an expert.</li>
<li><strong>File it every time:</strong> the certificate is submitted along with the electronic record at each instance where the record is submitted for admission.</li>
<li><strong>Wider scope:</strong> Section 63 covers records produced by a computer or any communication device, including semiconductor memory.</li>
</ul>
<h2>Rules to remember</h2>
<ul>
<li><strong>Pending matters stay on the old Act.</strong> Under Section 170(2) BSA, an application, trial, inquiry, investigation, proceeding or appeal pending immediately before 1 July 2024 is dealt with under the Indian Evidence Act.</li>
<li><strong>Several old sections are now provisos or sub-sections.</strong> Old Section 27 is the proviso to Section 23(2); old Sections 28 and 29 are provisos to Section 22. Cite them that way.</li>
<li><strong>The BSA applies in civil and criminal cases alike,</strong> so update affidavits of evidence and documents lists as well as criminal pleadings.</li>
<li><strong>Cite both numbers</strong> during the transition, for example "Section 63 BSA (old Section 65B of the Evidence Act)".</li>
</ul>
<p>For civil pleadings that rely on documents and electronic records, see the <a href="/plaint-format">plaint format</a> and the <a href="/written-statement-format">written statement format</a>.</p>`,
    faq: [
      { q: 'What is Section 65B of the Evidence Act in BSA?', a: 'Section 63 of the Bharatiya Sakshya Adhiniyam, 2023. The certificate must be in the form in the Schedule, with Part A filled by the party and Part B by an expert, and filed with the record each time it is submitted for admission.' },
      { q: 'Where is Section 27 of the Evidence Act in BSA?', a: 'It is the proviso to Section 23(2) BSA. So much of information received from an accused in police custody as relates distinctly to a fact discovered may be proved.' },
      { q: 'What is the dying declaration section in BSA?', a: 'Section 26(a) BSA, which replaces Section 32(1) of the Evidence Act. A statement by a person as to the cause of their death, or the circumstances of the transaction that resulted in it, is relevant where the cause of death is in question.' },
    ],
    sources: [
      { label: 'Bharatiya Sakshya Adhiniyam, 2023: Sections 2 to 63, 74 to 75, 94 to 95, 104 to 170 and the Schedule (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20063' },
    ],
    checkedAgainst: 'the Bharatiya Sakshya Adhiniyam, 2023 and the Indian Evidence Act, 1872',
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'bail-vs-anticipatory-bail',
    kind: 'guide',
    nav: null,
    crumb: 'Bail vs anticipatory bail',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Bail vs Anticipatory Bail: BNSS 480, 482, 483 | DifAi',
    description:
      'Bail or anticipatory bail? Stage, court, BNSS section (480, 482, 483), old CrPC section, conditions and the Section 482(4) bar, compared side by side.',
    h1: 'Bail vs anticipatory bail',
    answer:
      'Anticipatory bail is sought before arrest: under Section 482 of the BNSS (old Section 438 CrPC), the Sessions Court or High Court directs that the person be released on bail if arrested for a non-bailable offence. Regular bail is sought after arrest or appearance: before a Magistrate under Section 480 (old 437), or before the Sessions Court or High Court under Section 483 (old 439).',
    body: `
<h2>Regular bail and anticipatory bail compared</h2>
<table>
<tr><th>Point</th><th>Regular bail</th><th>Anticipatory bail</th></tr>
<tr><td>Stage</td><td>After arrest or detention, or when the accused appears or is brought before the court</td><td>Before arrest, when the person has reason to believe they may be arrested</td></tr>
<tr><td>BNSS section</td><td>480 (Magistrate); 483 (Sessions Court or High Court)</td><td>482</td></tr>
<tr><td>Old CrPC section</td><td>437; 439</td><td>438</td></tr>
<tr><td>Court</td><td>Magistrate under 480; Sessions Court or High Court under 483</td><td>Sessions Court or High Court only</td></tr>
<tr><td>Offences</td><td>Non-bailable offences. For bailable offences, bail is a right under Section 478 (old 436)</td><td>Non-bailable offences</td></tr>
<tr><td>What the court orders</td><td>Release of the person in custody on bail</td><td>A direction that, in the event of arrest, the person shall be released on bail</td></tr>
<tr><td>Conditions</td><td>Mandatory conditions under 480(3) for offences punishable with 7 years or more, or under Chapters VI, VII or XVII of the BNS; the court may add others</td><td>Conditions under 482(2): available for police interrogation, no inducement or threat to witnesses, not leaving India without permission, and any condition under 480(3)</td></tr>
<tr><td>Excluded offences</td><td>A Magistrate cannot grant it where there are reasonable grounds to believe the offence is punishable with death or life imprisonment, or for certain repeat offenders, unless the accused is a child, a woman, or sick or infirm (480(1))</td><td>Not available for offences under Section 65 or Section 70(2) of the BNS (482(4))</td></tr>
<tr><td>Cancellation</td><td>The court that granted it (480(5)), or the Sessions Court or High Court (483(3))</td><td>The Sessions Court or High Court (483(3))</td></tr>
</table>
<h2>Which one to file</h2>
<table>
<tr><th>Situation</th><th>Remedy</th><th>BNSS section</th></tr>
<tr><td>Not yet arrested; fears arrest for a non-bailable offence</td><td>Anticipatory bail</td><td>482</td></tr>
<tr><td>Arrested for a bailable offence</td><td>Bail as of right</td><td>478</td></tr>
<tr><td>Arrested for a non-bailable offence not punishable with death or life imprisonment</td><td>Regular bail before the Magistrate</td><td>480</td></tr>
<tr><td>Arrested for an offence punishable with death or life imprisonment, or bail refused by the Magistrate</td><td>Regular bail before the Sessions Court or High Court</td><td>483</td></tr>
<tr><td>Investigation not completed within 60 or 90 days of remand</td><td>Default bail</td><td>187(3)</td></tr>
<tr><td>Undertrial detained for half the maximum sentence (one-third for a first-time offender)</td><td>Release under the undertrial provision</td><td>479</td></tr>
</table>
<h2>Hearing the Public Prosecutor and the informant</h2>
<ul>
<li><strong>Magistrate (480(1), fourth proviso):</strong> no bail for an offence punishable with death, life imprisonment or 7 years or more without giving the Public Prosecutor an opportunity of hearing.</li>
<li><strong>Sessions Court or High Court (483(1), provisos):</strong> notice to the Public Prosecutor before granting bail for an offence triable exclusively by the Court of Session or punishable with life imprisonment, unless it is not practicable. For offences under Section 65 or 70(2) BNS, notice must be given within 15 days of receiving notice of the application.</li>
<li><strong>Informant (483(2)):</strong> for offences under Section 65 or 70(2) BNS, the presence of the informant or a person authorised by them is obligatory at the bail hearing.</li>
</ul>
<h2>Rules to remember</h2>
<ul>
<li><strong>Once arrested, anticipatory bail is gone.</strong> The remedy is regular bail under Section 480 or 483.</li>
<li><strong>If arrested after an anticipatory bail order,</strong> the person must be released on bail if prepared to give bail (482(3)). If a Magistrate taking cognizance decides to issue a warrant in the first instance, it must be a bailable warrant.</li>
<li><strong>Special Acts can bar anticipatory bail,</strong> for example Section 18 of the SC/ST (Prevention of Atrocities) Act, 1989. Check the special statute before filing.</li>
<li><strong>Section 482 BNSS is not old Section 482 CrPC.</strong> The inherent powers are now Section 528 BNSS.</li>
<li><strong>Whether to approach the Sessions Court before the High Court</strong> is a matter of practice that varies by High Court; check the latest Supreme Court position and your High Court's practice.</li>
</ul>
<p>Draft from the <a href="/anticipatory-bail-format">anticipatory bail format</a>, the <a href="/bail-application-format">bail application format</a> or the <a href="/default-bail-application-format">default bail application format</a>.</p>`,
    faq: [
      { q: 'What is the difference between bail and anticipatory bail?', a: 'Regular bail releases a person who has been arrested or is in custody, under Section 480 or 483 BNSS. Anticipatory bail is a direction, given before arrest under Section 482 BNSS, that the person be released on bail if arrested.' },
      { q: 'Can a Magistrate grant anticipatory bail?', a: 'No. Section 482 BNSS gives the power only to the High Court and the Court of Session. A Magistrate can grant regular bail under Section 480, subject to its limits.' },
      { q: 'For which offences is anticipatory bail not available under BNSS?', a: 'Section 482(4) BNSS excludes offences under Section 65 (rape of a woman under sixteen or under twelve) and Section 70(2) (gang rape of a woman under eighteen) of the Bharatiya Nyaya Sanhita. Special Acts may add their own bars.' },
    ],
    sources: [
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023: Sections 187, 478, 479, 480, 482 and 483 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
      { label: 'Bharatiya Nyaya Sanhita, 2023: Sections 65 and 70 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20062' },
    ],
    checkedAgainst: 'the Bharatiya Nagarik Suraksha Sanhita, 2023 and the Bharatiya Nyaya Sanhita, 2023',
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'zero-fir-under-bnss',
    kind: 'guide',
    nav: null,
    crumb: 'Zero FIR under BNSS',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Zero FIR under Section 173 BNSS: Rules and Remedy | DifAi',
    description:
      'Zero FIR under Section 173 BNSS: report a cognizable offence at any police station, e-FIR, preliminary enquiry, and what to do if the police refuse.',
    h1: 'Zero FIR under the BNSS',
    answer:
      'Under Section 173(1) BNSS, information about a cognizable offence can be given at any police station, irrespective of where the offence was committed. This is the zero FIR. It may be oral or electronic; an electronic one must be signed within three days. If the police refuse to record it, send it in writing by post to the Superintendent of Police (Section 173(4)), then apply to the Magistrate (Section 175(3)).',
    body: `
<h2>Section 173 BNSS at a glance</h2>
<table>
<tr><th>Provision</th><th>What it says</th><th>Old CrPC</th></tr>
<tr><td>173(1)</td><td>Information about a cognizable offence, irrespective of the area where the offence was committed, may be given orally or by electronic communication to the officer in charge of a police station.</td><td>154(1), without the words on area or electronic communication</td></tr>
<tr><td>173(1)(i)</td><td>Oral information is reduced to writing, read over to the informant, and signed by the informant.</td><td>154(1)</td></tr>
<tr><td>173(1)(ii)</td><td>Information by electronic communication is taken on record once the informant signs it within three days.</td><td>No provision</td></tr>
<tr><td>173(1), provisos</td><td>Information from a woman about offences under Sections 64 to 71, 74 to 79 or 124 of the BNS is recorded by a woman police officer or any woman officer. If she is mentally or physically disabled, it is recorded at her residence or a place of her choice, with an interpreter or special educator, and videographed.</td><td>Provisos to 154(1)</td></tr>
<tr><td>173(2)</td><td>A copy of the information as recorded is given at once, without charge, to the informant or the victim.</td><td>154(2)</td></tr>
<tr><td>173(3)</td><td>For a cognizable offence punishable with 3 years or more but less than 7 years, the officer may, with prior permission of an officer not below the rank of Deputy Superintendent of Police, hold a preliminary enquiry within 14 days to see if there is a prima facie case, or proceed with investigation where there is one.</td><td>No provision</td></tr>
<tr><td>173(4)</td><td>If the officer in charge refuses to record the information, the person aggrieved may send its substance, in writing and by post, to the Superintendent of Police. If satisfied that it discloses a cognizable offence, the SP investigates or directs an investigation; failing which, the person may apply to the Magistrate.</td><td>154(3), without the last part on the Magistrate</td></tr>
<tr><td>175(3)</td><td>A Magistrate empowered under Section 210 may order an investigation on an application supported by an affidavit made under Section 173(4), after such inquiry as the Magistrate thinks necessary and after considering the police officer's submission.</td><td>156(3)</td></tr>
</table>
<h2>If the police refuse to register the FIR</h2>
<ol>
<li><strong>Give the information at any police station.</strong> Under Section 173(1), the station need not be the one where the offence happened. Ask for your copy under Section 173(2).</li>
<li><strong>Write to the Superintendent of Police.</strong> If the station refuses, send the substance of the information in writing, by post, to the SP concerned under Section 173(4). Keep the postal receipt and tracking record.</li>
<li><strong>Apply to the Magistrate.</strong> If the SP does not act, file an application under Section 175(3) before a Magistrate empowered under Section 210. Support it with an affidavit, and attach the information, the letter to the SP and the proof of posting.</li>
</ol>
<h2>Zero FIR in practice</h2>
<ul>
<li><strong>The phrase "zero FIR" is not in the Sanhita.</strong> Its basis is the words "irrespective of the area where the offence is committed" in Section 173(1).</li>
<li><strong>Section 173 does not itself say how the FIR then reaches the police station with jurisdiction.</strong> Ask the receiving station which station it will go to, and follow up there.</li>
<li><strong>A non-cognizable offence is different.</strong> Under Section 174, the officer enters the substance in a book and refers the informant to the Magistrate, and the police cannot investigate without the Magistrate's order.</li>
</ul>
<h2>Rules to remember</h2>
<ul>
<li><strong>An e-FIR is not on record until signed.</strong> Information sent electronically must be signed by the informant within three days (Section 173(1)(ii)).</li>
<li><strong>A preliminary enquiry is limited.</strong> It applies only to offences punishable with 3 years or more but less than 7 years, needs a DSP's prior permission, and must be done within 14 days (Section 173(3)).</li>
<li><strong>Go to the SP before the Magistrate.</strong> The application under Section 175(3) must be supported by an affidavit made under Section 173(4).</li>
<li><strong>For an FIR registered before 1 July 2024,</strong> the CrPC continues to apply to a pending investigation (Section 531(2)(a) BNSS).</li>
</ul>
<p>If you act for the person named in the FIR, see the <a href="/anticipatory-bail-format">anticipatory bail format</a> and the <a href="/quash-petition-format">quash petition format</a>.</p>`,
    faq: [
      { q: 'What is a zero FIR under BNSS?', a: 'An FIR recorded at a police station that does not have jurisdiction over the place of the offence. Section 173(1) BNSS allows information about a cognizable offence to be given irrespective of the area where it was committed.' },
      { q: 'Can an FIR be filed online under BNSS?', a: 'Yes. Section 173(1) allows information by electronic communication. It is taken on record only when the informant signs it within three days.' },
      { q: 'What can I do if the police refuse to register an FIR?', a: 'Send the substance of the information in writing, by post, to the Superintendent of Police under Section 173(4) BNSS. If the SP does not act, apply to the Magistrate under Section 175(3), supported by an affidavit.' },
    ],
    sources: [
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023: Sections 173, 174, 175 and 531 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
    ],
    checkedAgainst: 'the Bharatiya Nagarik Suraksha Sanhita, 2023 and the Code of Criminal Procedure, 1973',
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'cognizable-vs-non-cognizable-offence',
    kind: 'guide',
    nav: null,
    crumb: 'Cognizable vs non-cognizable',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Cognizable vs Non-Cognizable Offence (BNSS) | DifAi',
    description:
      'Police can arrest without warrant and must register an FIR for a cognizable offence; a non-cognizable case needs a Magistrate\'s order. Section 2 BNSS.',
    h1: 'Cognizable and non-cognizable offences: the difference',
    answer:
      'A cognizable offence is one for which police may arrest without a warrant, under Section 2(1)(g) of the Bharatiya Nagarik Suraksha Sanhita, 2023 (old CrPC Section 2(c)). Police must register an FIR and may investigate. In a non-cognizable case police only record the information and need a Magistrate\'s order to investigate (Section 174). The First Schedule classifies each offence.',
    body: `
<h2>The difference at a glance (BNSS, 2023)</h2>
<table>
<tr><th>Point</th><th>Cognizable</th><th>Non-cognizable</th></tr>
<tr><td>Definition</td><td>Section 2(1)(g): police may arrest without warrant, under the First Schedule or any other law in force</td><td>Section 2(1)(o) (old CrPC Section 2(l)): police have no authority to arrest without warrant</td></tr>
<tr><td>Information to police</td><td>Section 173: recorded as an FIR, read over and signed by the informant, with a copy to the informant at no cost</td><td>Section 174(1): the substance is entered in a book and the informant is referred to the Magistrate</td></tr>
<tr><td>Investigation</td><td>Police may investigate without a Magistrate's order (Section 175)</td><td>Only on the order of a Magistrate who can try the case or commit it for trial (Section 174(2))</td></tr>
<tr><td>Arrest</td><td>Without warrant, subject to the conditions in Section 35</td><td>Only under a warrant</td></tr>
<tr><td>How it reaches court</td><td>Police report after investigation</td><td>Complaint to the Magistrate; a police report after a Magistrate-ordered investigation is treated as a complaint (Explanation to Section 2(1)(h))</td></tr>
</table>
<h2>Where to check the classification</h2>
<ul>
<li><strong>First Schedule, Part I:</strong> lists each offence under the Bharatiya Nyaya Sanhita, 2023 with columns for punishment, cognizable or non-cognizable, bailable or non-bailable, and the court that tries it.</li>
<li><strong>First Schedule, Part II:</strong> for offences under other laws. Punishable with death, life imprisonment or more than seven years: cognizable. Three years up to seven years: cognizable. Less than three years or fine only: non-cognizable.</li>
<li><strong>The special law first:</strong> if the other Act itself says whether an offence is cognizable, that governs.</li>
</ul>
<table>
<tr><th>Example (BNS, 2023)</th><th>Classification</th></tr>
<tr><td>Murder (Section 103)</td><td>Cognizable</td></tr>
<tr><td>Theft (Section 303)</td><td>Cognizable</td></tr>
<tr><td>Voluntarily causing hurt (Section 115(2))</td><td>Non-cognizable</td></tr>
</table>
<h2>When police will not act</h2>
<ul>
<li><strong>Cognizable offence, FIR refused:</strong> send the substance of the information in writing to the Superintendent of Police (Section 173(4)), then apply to the Magistrate, who may order an investigation (Section 175(3)).</li>
<li><strong>Preliminary enquiry:</strong> for a cognizable offence punishable with three years or more but less than seven years, the officer may, with a Deputy Superintendent's prior permission, hold a preliminary enquiry for up to 14 days before deciding to investigate (Section 173(3)).</li>
<li><strong>Non-cognizable offence:</strong> apply to the Magistrate for an order under Section 174(2), or file a private complaint.</li>
</ul>
<h2>Rules to remember</h2>
<ul>
<li><strong>Cognizable is not the same as non-bailable.</strong> Bailability is a separate column in the First Schedule.</li>
<li><strong>Mixed cases:</strong> if at least one offence in the case is cognizable, the whole case is treated as cognizable (Section 174(4)).</li>
<li><strong>The FIR can be lodged at any police station,</strong> whatever the area where the offence took place (Section 173(1)).</li>
<li><strong>Information sent electronically</strong> is taken on record once the informant signs it within three days (Section 173(1)).</li>
</ul>
<p>For the next step after arrest, see the <a href="/bail-application-format">bail application format</a>.</p>`,
    faq: [
      { q: 'What is the difference between a cognizable and a non-cognizable offence?', a: 'For a cognizable offence police may arrest without a warrant and investigate without a Magistrate\'s order. For a non-cognizable offence they cannot arrest without a warrant and need a Magistrate\'s order to investigate (Sections 2(1)(g), 2(1)(o) and 174 BNSS).' },
      { q: 'Can police register an FIR for a non-cognizable offence?', a: 'No. Under Section 174(1) BNSS the officer enters the substance of the information in a book kept for the purpose and refers the informant to the Magistrate.' },
      { q: 'Is every cognizable offence non-bailable?', a: 'No. Whether an offence is cognizable and whether it is bailable are two separate columns in the First Schedule to the BNSS. Check both for the specific section.' },
    ],
    sources: [
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023: Sections 2(1)(g), 2(1)(h), 2(1)(o), 35, 173, 174, 175 and the First Schedule (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
    ],
    checkedAgainst: 'the Bharatiya Nagarik Suraksha Sanhita, 2023 (Sections 2, 35, 173 to 175 and the First Schedule)',
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'summons-vs-warrant',
    kind: 'guide',
    nav: null,
    crumb: 'Summons vs warrant',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Summons vs Warrant in Criminal Cases (BNSS) | DifAi',
    description:
      'A summons asks a person to appear; a warrant orders police to arrest and produce them. Summons-case, warrant-case, bailable warrant and recall (BNSS).',
    h1: 'Summons and warrant: the difference',
    answer:
      'A summons orders a person to appear in court; a warrant of arrest directs police to arrest the person and bring them before the court. Under the BNSS, 2023, summons are governed from Section 63 and warrants from Section 72 (old CrPC Sections 61 and 70). In a summons-case the Magistrate issues a summons; in a warrant-case, a warrant or, if fit, a summons (Section 227).',
    body: `
<h2>Summons and warrant compared (BNSS, 2023)</h2>
<table>
<tr><th>Point</th><th>Summons</th><th>Warrant of arrest</th></tr>
<tr><td>Form</td><td>In writing, in duplicate, signed by the presiding officer and sealed; may also be issued in electronic form bearing the court seal image or a digital signature (Section 63)</td><td>In writing, signed by the presiding officer and sealed (Section 72(1))</td></tr>
<tr><td>What it does</td><td>Requires the person to appear at a stated time and place</td><td>Directs the officer to arrest the person and produce them before the court</td></tr>
<tr><td>Who acts on it</td><td>Served by a police officer or a court officer or other public servant, by tendering one duplicate (Section 64)</td><td>Usually executed by a police officer (Section 74); in limited cases it may be directed to another person (Section 75)</td></tr>
<tr><td>How long it lasts</td><td>For the date of appearance given</td><td>Until the issuing court cancels it or it is executed (Section 72(2))</td></tr>
<tr><td>If ignored</td><td>The court may issue a warrant (Section 90)</td><td>Proclamation (Section 84) and attachment of property (Section 85)</td></tr>
</table>
<h2>Summons-case and warrant-case</h2>
<table>
<tr><th>Type</th><th>Definition (BNSS)</th><th>Process on cognizance (Section 227(1))</th></tr>
<tr><td>Warrant-case</td><td>An offence punishable with death, life imprisonment or imprisonment for more than two years (Section 2(1)(z); old CrPC Section 2(x))</td><td>A warrant, or a summons if the Magistrate thinks fit</td></tr>
<tr><td>Summons-case</td><td>Any case that is not a warrant-case (Section 2(1)(x); old CrPC Section 2(w))</td><td>A summons</td></tr>
</table>
<p>The labels describe the type of case and its trial procedure, not only the process issued. A warrant-case may still start with a summons.</p>
<h2>When a warrant replaces a summons</h2>
<p>Under Section 90 the court may issue a warrant instead of, or as well as, a summons if:</p>
<ul>
<li>it has reason to believe the person has absconded or will not obey a summons; or</li>
<li>the person fails to appear on the date fixed, the summons was duly served in time, and there is no reasonable excuse.</li>
</ul>
<h2>Bailable warrant</h2>
<p>Under Section 73 (old CrPC Section 71) the court may endorse on the warrant that, if the person executes a bond with sufficient sureties to attend court, the officer shall take the security and release them. This is a bailable warrant. A warrant without the endorsement is commonly called a non-bailable warrant: the person must be produced before the court.</p>
<h2>Recall of a warrant (practice)</h2>
<ol>
<li><strong>Act quickly:</strong> the warrant stays in force until the issuing court cancels it (Section 72(2)).</li>
<li><strong>Apply to the same court</strong> to recall or cancel the warrant, explaining the absence with documents such as a medical certificate.</li>
<li><strong>Appear as the court requires:</strong> for a non-bailable warrant courts usually expect the accused to appear in person.</li>
<li><strong>Expect terms:</strong> the court may cancel the warrant on costs or a fresh bond for appearance (Section 91).</li>
</ol>
<h2>Rules to remember</h2>
<ul>
<li><strong>Proof of service matters:</strong> a warrant for non-appearance needs a summons that was duly served.</li>
<li><strong>A proclamation</strong> gives at least 30 days to appear (Section 84).</li>
<li><strong>Watch the next date:</strong> missed dates are the usual reason a warrant issues.</li>
</ul>
<p>Keep track of hearing dates with <a href="/ecourts-case-status">eCourts case status</a>, and see the <a href="/bail-application-format">bail application format</a>.</p>`,
    faq: [
      { q: 'What is the difference between a summons and a warrant?', a: 'A summons requires a person to appear in court. A warrant of arrest directs police to arrest the person and bring them before the court. Summons are dealt with from Section 63 BNSS and warrants from Section 72.' },
      { q: 'What is a bailable warrant?', a: 'A warrant endorsed under Section 73 BNSS directing the officer to release the person once they execute a bond with sufficient sureties to appear in court.' },
      { q: 'Can a warrant be cancelled?', a: 'Yes. Under Section 72(2) BNSS a warrant stays in force until the issuing court cancels it or it is executed. Apply to that court to recall it, explaining the absence.' },
    ],
    sources: [
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023: Sections 2(1)(x), 2(1)(z), 63, 64, 72 to 75, 84, 85, 90, 91 and 227 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
    ],
    checkedAgainst: 'the Bharatiya Nagarik Suraksha Sanhita, 2023 (Sections 2, 63 to 93 and 227)',
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'decree-judgment-order-difference',
    kind: 'guide',
    nav: null,
    crumb: 'Decree vs judgment vs order',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Decree, Judgment and Order: Difference (CPC) | DifAi',
    description:
      'Decree, judgment and order under Sections 2(2), 2(9) and 2(14) CPC: what each means, preliminary and final decrees, and which ones you can appeal.',
    h1: 'Decree, judgment and order: the difference',
    answer:
      'Under the Code of Civil Procedure, 1908, a judgment is the judge\'s statement of the grounds of a decree or order (Section 2(9)). A decree formally expresses an adjudication that conclusively determines the parties\' rights in the suit (Section 2(2)). An order formally expresses any other decision of a civil court (Section 2(14)). Decrees are appealed under Section 96; listed orders under Section 104 and Order XLIII.',
    body: `
<h2>The three terms (Code of Civil Procedure, 1908)</h2>
<table>
<tr><th>Term</th><th>Section</th><th>What it is</th><th>Appeal</th></tr>
<tr><td>Judgment</td><td>2(9)</td><td>The statement given by the judge of the grounds of a decree or order</td><td>The appeal lies against the decree or order it supports</td></tr>
<tr><td>Decree</td><td>2(2)</td><td>The formal expression of an adjudication which, so far as that court is concerned, conclusively determines the rights of the parties on all or any of the matters in controversy in the suit</td><td>First appeal under Section 96; second appeal under Section 100 on a substantial question of law</td></tr>
<tr><td>Order</td><td>2(14)</td><td>The formal expression of any decision of a civil court which is not a decree</td><td>Only orders listed in Section 104 and Order XLIII Rule 1</td></tr>
</table>
<p>The decree is drawn up separately from the judgment and must agree with it (Order XX Rule 6).</p>
<h2>What counts as a decree</h2>
<ul>
<li><strong>Included:</strong> rejection of a plaint (for example under Order VII Rule 11) and the determination of any question under Section 144 (restitution).</li>
<li><strong>Excluded:</strong> an adjudication from which an appeal lies as an appeal from an order, and an order dismissing a suit for default.</li>
<li><strong>Preliminary decree:</strong> when further proceedings are needed before the suit is completely disposed of, as in partition, mortgage or accounts suits.</li>
<li><strong>Final decree:</strong> when the adjudication completely disposes of the suit. A decree may be partly preliminary and partly final.</li>
</ul>
<h2>Which route to challenge</h2>
<table>
<tr><th>Decision</th><th>Remedy</th></tr>
<tr><td>Decree in a suit</td><td>First appeal (Section 96), including an ex parte decree (Section 96(2)); no appeal from a consent decree (Section 96(3))</td></tr>
<tr><td>Preliminary decree</td><td>Appeal it in time: if you do not, its correctness cannot be disputed in an appeal from the final decree (Section 97)</td></tr>
<tr><td>Order listed in Order XLIII Rule 1</td><td>Appeal under Section 104, for example orders returning a plaint (Order VII Rule 10), rejecting an application to set aside an ex parte decree (Order IX Rule 13), on temporary injunctions (Order XXXIX Rules 1, 2, 2A, 4 and 10) and remanding a case (Order XLI Rule 23)</td></tr>
<tr><td>Order made in an appeal under Section 104</td><td>No further appeal (Section 104(2))</td></tr>
<tr><td>Other orders</td><td>No appeal, but an error in the order may be raised as a ground in the appeal from the decree (Section 105); revision to the High Court where no appeal lies (Section 115)</td></tr>
</table>
<h2>Rules to remember</h2>
<ul>
<li><strong>Dismissal for default is not a decree.</strong> Apply to restore the suit under Order IX Rule 9; an order rejecting that application is appealable under Order XLIII.</li>
<li><strong>Rejection of a plaint is a decree,</strong> so it is challenged by a first appeal, not a revision.</li>
<li><strong>Same limitation for both:</strong> appeals under the CPC from a decree or an order are due in 90 days to a High Court and 30 days to any other court, from the date of the decree or order (Article 116, Limitation Act, 1963).</li>
</ul>
<p>Work out the appeal deadline with the <a href="/limitation-period-for-appeal">limitation period for appeal guide</a>, and see the <a href="/civil-appeal-format">civil appeal format</a>.</p>`,
    faq: [
      { q: 'What is the difference between a judgment and a decree?', a: 'The judgment states the judge\'s reasons (Section 2(9) CPC). The decree is the formal expression of the result that conclusively determines the parties\' rights in the suit (Section 2(2)). The appeal is filed against the decree.' },
      { q: 'Is every order appealable under the CPC?', a: 'No. Only orders listed in Section 104 and Order XLIII Rule 1 are appealable. An error in other orders can be raised in the appeal from the decree (Section 105), or by revision where no appeal lies (Section 115).' },
      { q: 'What is a preliminary decree?', a: 'A decree that decides the parties\' rights but leaves further proceedings before the suit is fully disposed of, as in partition or mortgage suits. If it is not appealed, it cannot be challenged in an appeal from the final decree (Section 97).' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908: Sections 2(2), 2(9), 2(14), 96, 97, 100, 104, 105, 115, Order XX Rule 6 and Order XLIII Rule 1 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
      { label: 'Limitation Act, 1963: Article 116 of the Schedule (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
    ],
    checkedAgainst: 'the Code of Civil Procedure, 1908 and the Limitation Act, 1963 (Article 116)',
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'certified-copy-of-court-order',
    kind: 'guide',
    nav: null,
    crumb: 'Certified copy of court order',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Certified Copy of Court Order: How to Apply | DifAi',
    description:
      'Apply in the copying section of the court that passed the order. The time to get the copy is excluded from limitation for appeals under Section 12.',
    h1: 'How to get a certified copy of a court order',
    answer:
      'A certified copy of a court order is obtained by filing a copy application in the copying section of the court that passed it, with the prescribed fee; many courts also issue urgent copies for a higher fee. For an appeal, revision or review, the time needed to obtain the copy is excluded from limitation under Section 12(2) of the Limitation Act, 1963, so apply promptly.',
    body: `
<h2>How to apply</h2>
<ol>
<li><strong>Collect the details:</strong> the court, case type, number and year, and the date of the order or judgment.</li>
<li><strong>Fill the copy application</strong> in the court's form, listing each document you need: judgment, decree, order, deposition or exhibit.</li>
<li><strong>Pay the copying fee</strong> under the court's rules. Ask for an urgent copy if a deadline is close.</li>
<li><strong>Keep the receipt.</strong> The date of the application is the date that counts for limitation.</li>
<li><strong>Check when the copy is ready</strong> and collect it without delay.</li>
<li><strong>Check the copy:</strong> the certification, seal, signature and the dates endorsed on it.</li>
</ol>
<p>Copying fees, forms and who may apply differ between courts and are set by each High Court's rules. Many courts accept copy applications online; check the court's website.</p>
<h2>Who is entitled to a copy</h2>
<ul>
<li><strong>Civil:</strong> the parties may apply for certified copies of the judgment and decree, at their own expense (Order XX Rule 20, CPC).</li>
<li><strong>Criminal:</strong> an accused sentenced to imprisonment gets a copy of the judgment at no cost immediately after it is pronounced, and any person affected by a judgment or order may apply for a copy on paying the charges (Section 404, BNSS, 2023; old CrPC Section 363).</li>
</ul>
<h2>Why it matters for limitation (Section 12, Limitation Act, 1963)</h2>
<table>
<tr><th>Provision</th><th>What is excluded</th><th>Applies to</th></tr>
<tr><td>12(1)</td><td>The day from which the period is reckoned</td><td>Every suit, appeal and application</td></tr>
<tr><td>12(2)</td><td>The day the judgment was pronounced, and the time requisite to obtain a copy of the decree, sentence or order</td><td>Appeals, applications for leave to appeal, revisions and reviews</td></tr>
<tr><td>12(3)</td><td>The time requisite to obtain a copy of the judgment as well</td><td>Appeals, revisions and reviews of a decree or order, and leave to appeal</td></tr>
<tr><td>12(4)</td><td>The time requisite to obtain a copy of the award</td><td>Applications to set aside an award</td></tr>
</table>
<p>Under the Explanation to Section 12, time the court takes to prepare the decree or order before you apply for a copy is not excluded. Courts generally count the time requisite from the date of the copy application to the date the copy is ready, so a late application or late collection does not help. Check the latest Supreme Court position if the dates are disputed.</p>
<h2>eCourts copies are not certified copies</h2>
<p>Orders and judgments in many courts can be viewed and downloaded through eCourts case status. These downloads help you read the order quickly but are not certified copies. Where a rule requires a certified copy, apply for one. An appeal under the CPC must be filed with a copy of the judgment (Order XLI Rule 1).</p>
<h2>Rules to remember</h2>
<ul>
<li><strong>Apply for the copy within the limitation period;</strong> copy time cannot rescue an appeal that was already late.</li>
<li><strong>Record four dates:</strong> order, copy application, copy ready, copy delivered.</li>
<li><strong>If you are still late,</strong> file an application under Section 5 with the appeal.</li>
</ul>
<p>Count the deadline with the <a href="/limitation-calculator">DifAi limitation calculator</a>, and read the order first through <a href="/case-status-by-cnr-number">case status by CNR number</a>.</p>`,
    faq: [
      { q: 'How do I get a certified copy of a court order?', a: 'File a copy application in the copying section of the court that passed the order, with case details, the date of the order and the copying fee. Collect the copy when it is ready.' },
      { q: 'Is the time taken to get a certified copy excluded from limitation?', a: 'Yes, for appeals, revisions and reviews. Section 12(2) and 12(3) of the Limitation Act, 1963 exclude the day of judgment and the time requisite to obtain copies of the decree or order and the judgment.' },
      { q: 'Is an order downloaded from eCourts a certified copy?', a: 'No. It is useful to read the order, but where a certified copy is required for filing, apply to the court\'s copying section for one.' },
    ],
    sources: [
      { label: 'Limitation Act, 1963: Sections 5 and 12 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
      { label: 'Code of Civil Procedure, 1908: Order XX Rule 20 and Order XLI Rule 1 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023: Section 404 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
    ],
    checkedAgainst: 'the Limitation Act, 1963 (Section 12), the Code of Civil Procedure, 1908 and the Bharatiya Nagarik Suraksha Sanhita, 2023',
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'how-to-calculate-limitation-period',
    kind: 'guide',
    nav: null,
    crumb: 'Calculate limitation period',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'How to Calculate Limitation Period in India | DifAi',
    description:
      'Find the Article in the Limitation Act Schedule, fix when time starts, leave out the first day and copy time, then check Sections 4, 14, 18 and 5.',
    h1: 'How to calculate the limitation period',
    answer:
      'To calculate limitation, find the Article in the Schedule to the Limitation Act, 1963 that fits the suit, appeal or application, note when time starts and leave out the first day (Section 12(1)). For appeals and revisions also exclude copy time (Section 12(2)). If the court is closed on the last day, file on reopening (Section 4). Late appeals and applications may be condoned under Section 5; suits cannot.',
    body: `
<p>To skip the arithmetic, enter the dates in the <a href="/limitation-calculator">DifAi limitation calculator</a>. The method below is what it follows.</p>
<h2>Step by step (Limitation Act, 1963)</h2>
<ol>
<li><strong>Find the Article.</strong> The Schedule has three divisions: suits (Articles 1 to 113), appeals (114 to 117) and applications (118 to 137). If a special law prescribes its own period, that period applies (Section 29(2)).</li>
<li><strong>Find when time starts.</strong> The third column of the Article says when the period begins to run. If no Article fits, use Article 113 for suits or Article 137 for applications: three years from when the right to sue or apply accrues. Where fraud or mistake is involved, time runs from its discovery (Section 17).</li>
<li><strong>Leave out the first day</strong> from which the period is reckoned (Section 12(1)).</li>
<li><strong>For an appeal, revision or review,</strong> also leave out the day of the judgment and the time requisite to obtain certified copies of the decree or order and the judgment (Section 12(2) and (3)). For an application to set aside an award, leave out copy time for the award (Section 12(4)).</li>
<li><strong>Add back excluded time:</strong> time spent with due diligence and in good faith in a court that could not entertain the case for want of jurisdiction or a similar defect (Section 14); time during which a suit or execution application was stayed by an injunction or order, and any statutory notice period such as Section 80 CPC (Section 15).</li>
<li><strong>Check for a fresh start.</strong> A written, signed acknowledgment of liability (Section 18) or a part payment of the debt or interest (Section 19), made before the period expires, starts a new period from that date.</li>
<li><strong>Check disability.</strong> If the person was a minor, insane or an idiot when time began, a suit or execution application may be filed within the same period after the disability ends (Section 6), but not more than three years after it ends (Section 8).</li>
<li><strong>Last day a holiday:</strong> if the court is closed on the last day, filing on the day it reopens is in time (Section 4).</li>
<li><strong>Still late:</strong> an appeal or application may be admitted for sufficient cause (Section 5), except applications under Order XXI CPC. A late suit is dismissed (Section 3).</li>
</ol>
<h2>Common periods (Schedule, Limitation Act, 1963)</h2>
<table>
<tr><th>Article</th><th>Description</th><th>Period</th><th>Time runs from</th></tr>
<tr><td>113</td><td>Any suit with no period provided elsewhere in the Schedule</td><td>Three years</td><td>When the right to sue accrues</td></tr>
<tr><td>116</td><td>Appeal under the CPC to a High Court</td><td>Ninety days</td><td>The date of the decree or order</td></tr>
<tr><td>116</td><td>Appeal under the CPC to any other court</td><td>Thirty days</td><td>The date of the decree or order</td></tr>
<tr><td>123</td><td>To set aside an ex parte decree</td><td>Thirty days</td><td>The date of the decree or, where summons was not duly served, when the applicant learns of the decree</td></tr>
<tr><td>131</td><td>Revision under the CPC</td><td>Ninety days</td><td>The date of the decree or order sought to be revised</td></tr>
<tr><td>136</td><td>Execution of a decree or order of a civil court</td><td>Twelve years</td><td>When the decree or order becomes enforceable</td></tr>
<tr><td>137</td><td>Any other application with no period provided elsewhere</td><td>Three years</td><td>When the right to apply accrues</td></tr>
</table>
<h2>Rules to remember</h2>
<ul>
<li><strong>The court must dismiss a late case</strong> even if the other side does not raise limitation (Section 3).</li>
<li><strong>Once time starts, it keeps running.</strong> A later disability or inability to sue does not stop it (Section 9).</li>
<li><strong>An acknowledgment after expiry does not revive the claim.</strong> Section 18 needs it before the period ends.</li>
<li><strong>Section 5 does not help suits.</strong> Count suits carefully from day one.</li>
</ul>
<p>Work out and track the date with the <a href="/limitation-calculator">DifAi limitation calculator</a>. For late appeals, see <a href="/condonation-of-delay-section-5-limitation-act">condonation of delay under Section 5</a>.</p>`,
    faq: [
      { q: 'How is the limitation period calculated?', a: 'Find the Article in the Schedule to the Limitation Act, 1963, note when time starts, leave out the first day (Section 12(1)), exclude copy time for appeals and revisions (Section 12(2)), and apply Sections 4, 14, 15, 18 and 19 where they fit.' },
      { q: 'Is the day of the order counted in limitation?', a: 'No. Section 12(1) leaves out the day from which the period is reckoned. For appeals, revisions and reviews, Section 12(2) also leaves out the day the judgment was pronounced.' },
      { q: 'What happens if the last day of limitation is a court holiday?', a: 'Under Section 4 of the Limitation Act, if the prescribed period expires on a day the court is closed, the case may be filed on the day the court reopens.' },
    ],
    sources: [
      { label: 'Limitation Act, 1963: Sections 3 to 6, 8, 9, 12, 14, 15, 17 to 19, 29 and the Schedule (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
      { label: 'Code of Civil Procedure, 1908: Section 80 and Order XXI (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
    ],
    checkedAgainst: 'the Limitation Act, 1963 (Sections 3 to 29 and the Schedule)',
    cta: 'Track limitation deadlines with DifAi',
  },
  {
    slug: 'legal-notice-format',
    kind: 'format',
    crumb: 'Legal notice format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Legal Notice Format for Money Recovery and Demands | DifAi',
    description: `Legal notice format for money recovery and other demands, in the order advocates send it, with each blank marked. ${FREE}`,
    h1: 'Legal notice format',
    answer:
      "A legal notice is a written demand an advocate sends for a client before going to court. For most private claims no statute requires it, though Section 80 CPC and Section 138 NI Act do for their cases. Its essential parts are the date and mode of dispatch, the addressee, a subject line, the facts, the breach, an exact demand with a deadline, the consequence, and the advocate's signature.",
    body: `
<h2>The format</h2>
<pre class="format">Dated: [Date of notice]
By [Registered Post with Acknowledgment Due / Speed Post]
Dispatch proof: [Postal receipt or tracking number]

To,
[Name of the addressee],
[Full postal address of the addressee]

LEGAL NOTICE

Sub: Demand for [payment of Rs. ____/- due under ____ / the act your client requires]

1. Under instructions from and on behalf of my client, [Name of the client], [son / daughter / wife of ____], residing at [Address of the client], I issue this notice to you as follows:

2. My client is [who the client is]. You are [who the addressee is, and how the two are connected].

3. [The transaction: the agreement, loan, sale, supply or service, its date and its terms.]

4. [The obligation: what you agreed to pay or do, and by which date.]

5. [The breach: what you failed to pay or do, and from which date.]

6. [Earlier demands: the dates of calls, letters or messages asking you to pay, and your response, if any.]

7. [The loss to my client, and how it is worked out.]

8. I hereby DEMAND that you [pay / refund / deliver ____], being the principal sum of Rs. [Amount in figures]/- (Rupees [Amount in words] only), together with interest at [__]% a year from [Date] till the date of payment, within [Number] days of receipt of this notice.

9. Should you fail to comply, my client shall be constrained to initiate [a civil suit for recovery / the specific proceeding] against you, at your risk as to costs and interest.

10. The rights of my client are expressly reserved.

11. A copy of this notice is retained in my office for record.

[Name of the advocate]
Advocate, Enrolment No. [Enrolment number]
[Office address and phone number]
Place: [Place]</pre>
<h2>Parts of a legal notice</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Date and mode</td><td>The date, how the notice is sent, and the postal receipt or tracking number. Keep the acknowledgment card when it comes back.</td></tr>
<tr><td>Addressee</td><td>The full name and last known address of each person you will later sue. Use a second address line if there is one.</td></tr>
<tr><td>Subject</td><td>One line naming the demand, such as "Demand for repayment of the hand loan of Rs. 3,00,000".</td></tr>
<tr><td>Facts</td><td>The transaction, the obligation, the breach and earlier demands, in date order, one point per paragraph.</td></tr>
<tr><td>Demand</td><td>The exact sum in figures and words, or the exact act. Show interest and costs separately from the principal.</td></tr>
<tr><td>Deadline</td><td>A clear number of days from receipt. Where a statute fixes the period, use at least that period.</td></tr>
<tr><td>Consequence</td><td>The specific proceeding your client will start, not a vague threat.</td></tr>
<tr><td>Signature</td><td>The advocate's name, enrolment number, address and place. Keep an office copy.</td></tr>
</table>
<h2>Legal notice format for recovery of money</h2>
<p>For a money claim, state the principal, the interest rate and the date interest runs from, and say what the principal is for (loan, unpaid invoices, deposit). Name the suit your client will file. If the claim rests on a written contract, promissory note or bill of exchange, a summary suit under Order XXXVII of the Code of Civil Procedure may be open in courts where that Order applies. If it is a commercial dispute under the Commercial Courts Act, 2015, Section 12A of that Act requires pre-institution mediation before the suit unless urgent interim relief is sought. A legal notice does not replace that mediation.</p>
<p>A private legal notice does not stop or extend limitation. Count the limitation period from the date the claim arose. See <a href="/limitation-period-money-recovery-suit">limitation for money recovery suits</a>.</p>
<h2>Legal notice format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished notice as a Word file and as a PDF. A legal notice is not a High Court or Supreme Court filing, so DifAi can also translate it into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese.</p>
<h2>Notices with their own format</h2>
<p>Some notices follow a statute and need different contents and time limits: a notice to the Government under <a href="/section-80-cpc-notice">Section 80 CPC</a>, a <a href="/cheque-bounce-notice-section-138">cheque bounce notice under Section 138</a>, and a notice to quit under Section 106 of the Transfer of Property Act. For sending and proof of service, see <a href="/how-to-send-legal-notice-india">how to send a legal notice</a>.</p>
<h2>Draft it in DifAi</h2>
<p>Describe the facts in plain words. DifAi asks for anything missing, such as the addressee's address or the date the money fell due, and never invents a fact: what you have not told it stays as a marked blank. Download the notice in Word or PDF. See <a href="/legal-notice-drafting">legal notice drafting</a>.</p>`,
    faq: [
      { q: 'How many days should a legal notice give?', a: 'No statute fixes the period for an ordinary demand notice, so the advocate chooses a reasonable one, often 7 to 15 days from receipt. Where a statute fixes it, follow the statute: 15 days to pay under Section 138 NI Act, and two months before suing under Section 80 CPC.' },
      { q: 'Does a legal notice extend the limitation period?', a: 'No. An ordinary legal notice does not stop or extend limitation. Only the period of a notice the law requires before suing, such as a Section 80 CPC notice, is left out of the count under Section 15(2) of the Limitation Act, 1963.' },
      { q: 'Can a legal notice be sent in Tamil or Hindi?', a: 'Yes. No law requires a private legal notice to be in English. Use a language the addressee understands. DifAi can translate the finished notice into Tamil, Hindi and nine other Indian languages.' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908, Section 80 and Order XXXVII (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
      { label: 'General Clauses Act, 1897, Section 27 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2328' },
      { label: 'Limitation Act, 1963, Section 15(2) (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
    ],
    checkedAgainst: 'the Code of Civil Procedure, 1908, the General Clauses Act, 1897, the Limitation Act, 1963 and the Commercial Courts Act, 2015',
    cta: 'Draft a legal notice with DifAi',
  },
  {
    slug: 'reply-to-legal-notice-format',
    kind: 'format',
    crumb: 'Reply to legal notice format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Reply to Legal Notice Format, with Interim Reply | DifAi',
    description: `Reply to legal notice format: general denial, para-wise reply, true facts, counter-demand, plus an interim reply. ${FREE}`,
    h1: 'Reply to legal notice format',
    answer:
      "A reply to a legal notice is the advocate's letter answering a notice sent to the client. No statute requires one for most notices, but it puts the client's version on record before any case is filed. Its essential parts are a reference to the notice and its date, a general denial, a para-wise reply, the true facts, any counter-demand, and a reservation of rights.",
    body: `
<h2>The format</h2>
<pre class="format">REPLY TO LEGAL NOTICE

[Name of the advocate]
Advocate
[Office address]
Ph. [Phone number]

By [Registered Post with Acknowledgment Due / Speed Post]
Dated: [Date of reply]

To,
[Name of the advocate who sent the notice], Advocate,
[Address]
(or, if the notice came from the party directly: [Name and address of the sender])

SUB: Reply to your legal notice dated [Date of the notice] issued on behalf of [Name of the sender]

Dear Sir / Madam,

Your legal notice dated [Date of the notice], received on [Date of receipt], has been placed before me by my client [Name of the client], residing at [Address of the client], and I am instructed to reply on behalf of my client as under. This reply is without prejudice to all the rights and contentions of my client.

A. That the notice under reply contains false and baseless allegations, and every allegation in it is denied except what is specifically admitted below.

B. That the true facts are: [The client's version of the transaction, in date order.]

C. That it is specifically denied that my client [owes the sum claimed / agreed to ____ / committed the breach alleged].

D. That my client denies any liability whatsoever towards your client.

PARA-WISE REPLY

1. Para [1] of the notice: [Admitted / Denied / Not within my client's knowledge], [with the reason].

2. Para [2] of the notice: [Reply].

3. [Continue for each paragraph of the notice.]

COUNTER-DEMAND (if any)

E. That your client is called upon to [return ____ / pay Rs. ____/- / withdraw ____] within [Number] days of receipt of this reply.

In view of the above, your client is advised to withdraw the said notice and not to drag my client into needless litigation, failing which my client shall defend any proceeding and shall proceed against your client under the relevant provisions of law, at the costs, risks and consequences of your client.

Yours sincerely,

[Name of the advocate]
Advocate, Enrolment No. [Enrolment number]
Place: [Place]

Copy kept in my office for future reference and use.</pre>
<h2>Parts of a reply to a legal notice</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Reference</td><td>The date of the notice, the date your client received it, and who sent it. A reply that does not identify the notice is of little use later.</td></tr>
<tr><td>General denial</td><td>Deny everything not specifically admitted, so silence on a point is not read as acceptance.</td></tr>
<tr><td>True facts</td><td>Your client's version in date order, with the documents that support it.</td></tr>
<tr><td>Para-wise reply</td><td>Take each numbered paragraph of the notice and admit, deny, or say it is not within your client's knowledge.</td></tr>
<tr><td>Specific denials</td><td>Deny the key element of the claim in so many words: the debt, the agreement, or the breach.</td></tr>
<tr><td>Counter-demand</td><td>Anything your client wants back, such as cheques, documents, goods or a deposit, with a deadline.</td></tr>
<tr><td>Closing</td><td>Call on the sender to withdraw the notice, and reserve your client's rights.</td></tr>
</table>
<h2>Interim reply to legal notice format</h2>
<p>Send an interim reply when you need time to collect documents or instructions. It denies the notice in general terms and says a detailed reply will follow. Keep it short.</p>
<pre class="format">Dated: [Date]

To,
[Name of the advocate who sent the notice], Advocate,
[Address]

SUB: Interim reply to your legal notice dated [Date of the notice]

Dear Sir / Madam,

1. My client [Name of the client] has received your notice dated [Date of the notice] on [Date of receipt] and has instructed me to reply.

2. All the allegations in the notice are denied. My client is [collecting the relevant documents / out of station until ____], and a detailed reply will be sent on receipt of full instructions.

3. This interim reply is sent without prejudice to the rights and contentions of my client, and nothing in it is an admission of any allegation in the notice.

[Name of the advocate]
Advocate, Enrolment No. [Enrolment number]
Place: [Place]</pre>
<h2>Reply to a cheque bounce notice</h2>
<p>A reply to a Section 138 NI Act notice must deal with the cheque directly. Under Section 139 of the Negotiable Instruments Act, the court presumes that the holder received the cheque for the discharge of a debt or liability, unless the contrary is proved. So the reply should specifically deny that the cheque was issued for a legally enforceable debt, if that is your client's case, give the true facts (for example, a security cheque or a debt already paid), and ask for the cheque to be returned. DifAi has a separate built-in format for this reply. For the payee's side, see the <a href="/cheque-bounce-notice-section-138">Section 138 notice guide</a>.</p>
<h2>Reply to legal notice format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished reply as a Word file and as a PDF. A reply notice is not a High Court or Supreme Court filing, so DifAi can also translate it into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese.</p>
<h2>Draft it in DifAi</h2>
<p>Paste or describe the notice you received and your client's version. DifAi asks for anything missing, such as the date of receipt, and never invents a fact: what you have not told it stays as a marked blank. Download the reply in Word or PDF. See <a href="/legal-notice-drafting">legal notice drafting</a>.</p>`,
    faq: [
      { q: 'Is it compulsory to reply to a legal notice?', a: 'For most notices, no statute requires a reply. But the notice is often filed with the case later, so a reasoned reply puts your client\'s version on record from the start.' },
      { q: 'Is there a time limit to reply to a legal notice?', a: 'The law sets no general deadline for a reply. The deadline in the notice is the time the sender gives for compliance. Reply before it runs out where you can, or send an interim reply and follow it with a detailed one.' },
      { q: 'Who should sign the reply, the client or the advocate?', a: 'Usually the advocate, on instructions from the client, as the notice was sent by an advocate. A party can also reply in their own name.' },
    ],
    sources: [
      { label: 'Negotiable Instruments Act, 1881, Sections 138 and 139 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2189' },
      { label: 'General Clauses Act, 1897, Section 27 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2328' },
    ],
    checkedAgainst: 'the Negotiable Instruments Act, 1881 and the General Clauses Act, 1897',
    cta: 'Draft a reply to a legal notice with DifAi',
  },
  {
    slug: 'bail-application-format',
    kind: 'format',
    crumb: 'Bail application format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Bail Application Format under BNSS (Sec. 480, 483) | DifAi',
    description: `Bail application format for Magistrate and Sessions Courts under Sections 480 and 483 BNSS, with each blank marked. ${FREE}`,
    h1: 'Bail application format',
    answer:
      'A regular bail application asks the court to release an accused who is in custody. Before a Magistrate it is filed under Section 480 of the Bharatiya Nagarik Suraksha Sanhita, 2023 (old Section 437 CrPC); before the Sessions Court or High Court, under Section 483 (old Section 439). Its parts are the cause title, custody details, prosecution case, grounds, undertaking, prayer and supporting papers.',
    body: `
<h2>The format</h2>
<pre class="format">IN THE COURT OF THE [JUDICIAL MAGISTRATE NO. __ / PRINCIPAL SESSIONS JUDGE], [PLACE]

Crl.M.P. No. ______ of [Year]
(In Crime No. [Crime No. / FIR No.] on the file of the Inspector of Police, [Police station], [District])

[Name of the accused], [son / daughter / wife of ____], aged [__] years, residing at [Address of the accused].          ... Petitioner/Accused

-Vs-

State rep. by the Inspector of Police, [Police station], [District]. (Crime No. [Crime No.])          ... Respondent/Complainant

PETITION FILED UNDER SECTION [480 / 483] OF THE BHARATIYA NAGARIK SURAKSHA SANHITA, 2023 FOR BAIL

MOST RESPECTFULLY SHOWETH:

1. The petitioner, [Name of the accused], aged [__], [Occupation], residing at [Address], is the accused in Crime No. [Crime No.] on the file of the Inspector of Police, [Police station], [District], and is presently in custody at [Name of the prison].

2. Prosecution case in brief: [The allegations in the FIR, as the prosecution states them.]

3. The offence is registered under [Sections, e.g. Section ___ of the Bharatiya Nyaya Sanhita, 2023].

4. The petitioner was taken into custody on [Date of arrest] and has, as on [Date], been in custody for [Number] days.

5. Investigation status: the final report (charge sheet) [has / has not] been filed.

5A. The petitioner has not filed any other application for bail in this crime before this Hon'ble Court or any other court, and no such application is pending.
    [For a successive application: the earlier application ([Number and date of order]) was disposed of, and the change of circumstance since then is [____].]

6. GROUNDS: [Each ground as a separate sub-paragraph.]

7. The petitioner undertakes to cooperate with the investigation and trial, attend court as and when required, not tamper with evidence or influence witnesses, and not leave the jurisdiction without leave.

PRAYER:

It is therefore prayed that this Hon'ble Court may be pleased to enlarge the petitioner on bail in Crime No. [Crime No.] on the file of the respondent police, on such terms and conditions as this Hon'ble Court may deem fit, and pass such further or other orders as this Hon'ble Court may deem fit and proper in the circumstances of the case, and thus render justice.

PETITIONER

Place: [Place]
Date: [Date]                              Counsel for the Petitioner

Note: To be supported by affidavit of a relative of the accused and Vakalatnama duly attested by Jail Authorities.</pre>
<h2>Parts of a bail application</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The court, the petition number left blank for the registry, the crime number and police station, and the accused against the State.</td></tr>
<tr><td>Provision</td><td>Section 480 BNSS before a Magistrate; Section 483 BNSS before the Sessions Court or High Court.</td></tr>
<tr><td>Custody</td><td>The date of arrest, the prison, and the number of days in custody as on the date of filing.</td></tr>
<tr><td>Prosecution case</td><td>A short, neutral summary of the FIR allegations and the sections charged.</td></tr>
<tr><td>Investigation status</td><td>Whether the final report has been filed. Confirm it before filing.</td></tr>
<tr><td>Earlier applications</td><td>A statement that no other bail application is pending, or, for a successive one, the earlier order and what has changed since.</td></tr>
<tr><td>Grounds</td><td>Each ground separately: role in the offence, period in custody, parity with co-accused on bail (with the order number), health, family, no antecedents.</td></tr>
<tr><td>Special-statute bar</td><td>Where a special Act restricts bail, such as Section 37 of the NDPS Act, a paragraph meeting its conditions.</td></tr>
<tr><td>Undertaking and prayer</td><td>The petitioner's undertaking to cooperate, and the prayer for release on terms.</td></tr>
</table>
<h2>Bail application format in the district court and Sessions Court</h2>
<p>In a district, a bail application goes first to the Magistrate who has the case, under Section 480 BNSS, or to the Sessions Court under Section 483. The format is the same. Change the court name in the cause title and the section in the heading. Section 480 limits a Magistrate's power where the offence is punishable with death or imprisonment for life, so those applications usually go to the Sessions Court. Petition numbering differs by state: courts in Tamil Nadu number them as Crl.M.P. at the trial-court level and as Crl.O.P. in the Madras High Court.</p>
<h2>Bail application under BNSS: related provisions</h2>
<table>
<tr><th>Situation</th><th>BNSS section</th><th>Old CrPC section</th></tr>
<tr><td>Bail in a bailable offence</td><td>478</td><td>436</td></tr>
<tr><td>Regular bail before a Magistrate</td><td>480</td><td>437</td></tr>
<tr><td>Regular bail before the Sessions Court or High Court</td><td>483</td><td>439</td></tr>
<tr><td>Anticipatory bail</td><td>482</td><td>438</td></tr>
<tr><td>Default bail when the investigation is not completed in time</td><td>187(3)</td><td>167(2)</td></tr>
</table>
<p>For an FIR registered before 1 July 2024, check whether the CrPC still governs the proceeding under the saving clause in Section 531 BNSS. DifAi picks the code from the dates of the offence and the proceeding.</p>
<h2>Bail application format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished application as a Word file and as a PDF. A bail application before a Magistrate or Sessions Court can also be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. A bail application in a High Court stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Describe the case: the crime number, the sections, the date of arrest and your grounds. DifAi asks for anything missing, counts the days in custody from the arrest date, and never invents a fact: what you have not told it stays as a marked blank. Download it in Word or PDF, and track the case afterwards with <a href="/ecourts-case-status">eCourts case status</a>.</p>`,
    faq: [
      { q: 'Which section of BNSS is used for a bail application?', a: 'Section 480 BNSS for bail before a Magistrate (old Section 437 CrPC), and Section 483 BNSS before the Sessions Court or High Court (old Section 439 CrPC). For a bailable offence, bail is under Section 478 BNSS (old Section 436).' },
      { q: 'What documents are filed with a bail application?', a: 'Usually an affidavit of a relative of the accused, a vakalatnama attested by the jail authorities, a copy of the FIR, and copies of any earlier bail orders. Check the local rules of the court you file in.' },
      { q: 'What must a successive bail application state?', a: 'The earlier application and the order passed on it, and the change of circumstance since then, such as the filing of the charge sheet or a longer period in custody. Do not hide an earlier dismissal.' },
    ],
    sources: [
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023, Sections 187, 478, 480, 483 and 531 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
    ],
    checkedAgainst: 'the Bharatiya Nagarik Suraksha Sanhita, 2023',
    cta: 'Draft a bail application with DifAi',
  },
  {
    slug: 'anticipatory-bail-format',
    kind: 'format',
    crumb: 'Anticipatory bail format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Anticipatory Bail Format under Section 482 BNSS | DifAi',
    description: `Anticipatory bail format under Section 482 BNSS for the Sessions Court or High Court, with every blank marked. ${FREE}`,
    h1: 'Anticipatory bail format',
    answer:
      'An anticipatory bail petition asks the court to direct that a person be released on bail if arrested for a non-bailable offence. It is filed under Section 482 of the Bharatiya Nagarik Suraksha Sanhita, 2023 (old Section 438 CrPC), before the Sessions Court or the High Court. Its parts are the cause title, the apprehension of arrest and its basis, the offence, grounds, undertaking and prayer.',
    body: `
<h2>The format</h2>
<pre class="format">IN THE COURT OF THE [PRINCIPAL SESSIONS JUDGE], [PLACE]
(or: IN THE HIGH COURT OF JUDICATURE AT [MADRAS])

[Crl.M.P. / Crl.O.P.] No. ______ of [Year]
(In Crime No. [Crime No. / FIR No.] on the file of the Inspector of Police, [Police station], [District])

[Name of the petitioner], [son / daughter / wife of ____], aged [__] years, residing at [Address].          ... Petitioner/Accused

-Vs-

State rep. by the Inspector of Police, [Police station], [District]. (Crime No. [Crime No.])          ... Respondent/Complainant

PETITION FILED UNDER SECTION 482 OF THE BHARATIYA NAGARIK SURAKSHA SANHITA, 2023 FOR ANTICIPATORY BAIL

MOST RESPECTFULLY SHOWETH:

1. The petitioner, [Name], aged [__], [Occupation], residing at [Address], has not been arrested so far in Crime No. [Crime No.] on the file of the Inspector of Police, [Police station], [District].

2. Prosecution case: [The allegations in the FIR or complaint, as the prosecution states them.]

3. The petitioner reasonably apprehends arrest for the following reasons: [The facts that show a real risk of arrest, such as a summons, a police visit, or the arrest of a co-accused.]

4. The offence is registered under [Sections, e.g. Section ___ of the Bharatiya Nyaya Sanhita, 2023].

5. GROUNDS:
   (a) [The petitioner is falsely implicated / a civil dispute has been given a criminal colour.]
   (b) [No custodial interrogation is necessary.]
   (c) [The petitioner offers to cooperate with the investigation.]
   (d) [The petitioner has no antecedents.]
   (e) [The petitioner has roots in society.]

6. The petitioner undertakes to cooperate with the investigation, attend as and when required, not tamper with evidence or influence witnesses, and not leave the jurisdiction without leave.

7. The petitioner has not filed any other petition for anticipatory bail in this crime before this Hon'ble Court or any other court, and no such petition is pending.

PRAYER:

It is therefore prayed that this Hon'ble Court may be pleased to direct the release of the petitioner on bail in the event of his / her arrest by the respondent police in Crime No. [Crime No.] on the file of the Inspector of Police, [Police station], on such terms as this Hon'ble Court may deem fit, and pass such further or other orders as this Hon'ble Court may deem fit and proper in the circumstances of the case, and thus render justice.

PETITIONER

Place: [Place]
Date: [Date]                              Counsel for the Petitioner

Note: To be supported by affidavit.</pre>
<h2>Parts of an anticipatory bail petition</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The Sessions Court or High Court, the petition number left blank, the crime number and police station, and the petitioner against the State.</td></tr>
<tr><td>Not yet arrested</td><td>A clear statement that the petitioner has not been arrested. Once arrested, the remedy is regular bail, not anticipatory bail.</td></tr>
<tr><td>Apprehension of arrest</td><td>The facts behind the fear of arrest. A bare statement that the petitioner fears arrest is not enough.</td></tr>
<tr><td>Offence</td><td>The sections in the FIR or complaint. Anticipatory bail is for non-bailable offences.</td></tr>
<tr><td>Grounds</td><td>Why custody is not needed: false implication, the civil nature of the dispute, cooperation, no antecedents, roots in society.</td></tr>
<tr><td>Undertaking</td><td>Willingness to accept conditions, such as appearing for questioning and not leaving India without permission, which Section 482(2) allows the court to impose.</td></tr>
<tr><td>Earlier petitions</td><td>A statement that no other anticipatory bail petition is pending in the same crime.</td></tr>
<tr><td>Prayer</td><td>A direction that the petitioner be released on bail if arrested in the named crime.</td></tr>
</table>
<h2>Anticipatory bail in the Sessions Court or the High Court</h2>
<p>Section 482 BNSS gives the power to both the Court of Session and the High Court. The format is the same. Change the court in the cause title. Some offences are excluded: Section 482(4) BNSS bars anticipatory bail for offences under Section 65 and Section 70(2) of the Bharatiya Nyaya Sanhita, 2023, and the SC/ST (Prevention of Atrocities) Act, 1989 has its own bar in Section 18.</p>
<h2>Anticipatory bail format in the Madras High Court</h2>
<p>In the Madras High Court, bail and anticipatory bail petitions are filed as Crl.O.P., and the cause title reads "In the High Court of Judicature at Madras". Cases from the southern districts are filed at the Madurai Bench, and the cause title names that Bench. The petition stays in English.</p>
<h2>Section 482 BNSS is not the old Section 482 CrPC</h2>
<p>Under the CrPC, Section 482 was the High Court's inherent power, used for quash petitions. Under the BNSS, Section 482 is anticipatory bail, and the inherent power is now Section 528 BNSS. Check the heading of any old precedent before you reuse it.</p>
<h2>Anticipatory bail format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished petition as a Word file and as a PDF. A petition before the Sessions Court can also be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. A petition in a High Court stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Describe the case: the crime number, the sections, and why your client fears arrest. DifAi asks for anything missing, and never invents a fact: what you have not told it stays as a marked blank. Download it in Word or PDF, and follow the hearing dates with <a href="/ecourts-case-status">eCourts case tracking</a>.</p>`,
    faq: [
      { q: 'Under which section is anticipatory bail filed now?', a: 'Section 482 of the Bharatiya Nagarik Suraksha Sanhita, 2023, which replaced Section 438 of the CrPC. Either the Sessions Court or the High Court can hear it.' },
      { q: 'Can anticipatory bail be sought after arrest?', a: 'No. Anticipatory bail is a direction for release in the event of arrest. Once the person is arrested, the remedy is a regular bail application under Section 480 or Section 483 BNSS.' },
      { q: 'Is anticipatory bail available for every offence?', a: 'No. It is for non-bailable offences. Section 482(4) BNSS excludes offences under Section 65 and Section 70(2) of the Bharatiya Nyaya Sanhita, and Section 18 of the SC/ST (Prevention of Atrocities) Act bars it for offences under that Act.' },
    ],
    sources: [
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023, Sections 482 and 528 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
    ],
    checkedAgainst: 'the Bharatiya Nagarik Suraksha Sanhita, 2023 and the SC/ST (Prevention of Atrocities) Act, 1989',
    cta: 'Draft an anticipatory bail petition with DifAi',
  },
  {
    slug: 'cheque-bounce-notice-format',
    kind: 'format',
    crumb: 'Cheque bounce notice format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Cheque Bounce Notice Format under Section 138 | DifAi',
    description: `Cheque bounce notice format under Section 138 NI Act: cheque details, return memo, 15-day demand, blanks marked. ${FREE}`,
    h1: 'Cheque bounce notice format',
    answer:
      "A cheque bounce notice is the payee's written demand to the drawer under clause (b) of the proviso to Section 138 of the Negotiable Instruments Act, 1881. It must state the debt, the cheque details, the dates of presentation and dishonour, the bank's reason, and a demand for the cheque amount within 15 days of receipt, failing which prosecution will follow.",
    body: `
<h2>The format</h2>
<pre class="format">[Name of the advocate]
Advocate
[Office address]
Ph. [Phone number]

By [Registered Post with Acknowledgment Due / Speed Post]
Dispatch proof: [Postal receipt or tracking number]
Dated: [Date of notice]

To,
[Name of the drawer],
[Full postal address of the drawer]
And also at:
[Second address, if any]

SUB: LEGAL NOTICE UNDER CLAUSE (b) OF THE PROVISO TO SECTION 138 OF THE NEGOTIABLE INSTRUMENTS ACT, 1881

Dear Sir / Madam,

1. Under instructions from and on behalf of my client, [Name of the payee], I issue this notice to you as follows:

2. My client states that a legally enforceable debt / liability, namely [the loan, price of goods or other debt], subsists against you, evidenced by [the agreement, invoices or receipts].

3. In discharge of the said liability you issued the following cheque(s):
   (1) Cheque No. [Number] dated [Date] for Rs. [Amount]/- (Rupees [Amount in words] only), drawn on [Bank], [Branch].

4. The said cheque(s) were presented for encashment on [Date of presentation] through [Payee's bank and branch], within the period of their validity.

5. The said cheque(s) were returned dishonoured vide memo dated [Date of return memo] for the reason "[Reason in the memo, e.g. Funds Insufficient]".

6. The dishonour memo was received by my client on [Date of receipt of memo].

7. This notice is issued within 30 days of the receipt of the said memo, as required by clause (b) of the proviso to Section 138 of the Negotiable Instruments Act, 1881, and I hereby call upon you to pay the sum of Rs. [Cheque amount]/- (Rupees [Amount in words] only) within 15 days of receipt of this notice.

8. Should you fail to pay the said sum within 15 days, my client shall be constrained to prosecute you under Section 138 of the Negotiable Instruments Act, 1881, at your risk as to costs and consequences.

Yours sincerely,

[Name of the advocate]
Advocate, Enrolment No. [Enrolment number]
Place: [Place]

Copy kept in my office for future reference and use.</pre>
<h2>Parts of a cheque bounce notice</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Addressee</td><td>The drawer of the cheque, at every known address. If the drawer is a company, send it to the company and also to each director or officer you intend to name in the complaint, as Section 141 makes them liable only in the stated cases.</td></tr>
<tr><td>Subject</td><td>Name the provision: clause (b) of the proviso to Section 138.</td></tr>
<tr><td>Debt</td><td>What the cheque was given for, and the documents that show the debt.</td></tr>
<tr><td>Cheque details</td><td>Number, date, amount in figures and words, bank and branch, for each cheque.</td></tr>
<tr><td>Presentation and dishonour</td><td>The date of presentation, the date of the return memo, the reason printed on it, and the date your client received it.</td></tr>
<tr><td>Demand</td><td>The cheque amount, payable within 15 days of receipt. Keep any claim for interest or costs separate, so the demand for the cheque amount stays clear.</td></tr>
<tr><td>Consequence</td><td>Prosecution under Section 138 if the amount is not paid within 15 days.</td></tr>
</table>
<h2>Time limits</h2>
<p>The notice must go within 30 days of the return memo, the drawer gets 15 days from receipt to pay, and the complaint is filed within one month after that. The full timeline, with each proviso, is in the guide to the <a href="/cheque-bounce-notice-section-138">cheque bounce notice under Section 138</a>. The <a href="/limitation-calculator">limitation calculator</a> works out each date.</p>
<h2>Cheque bounce notice format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished notice as a Word file and as a PDF. A cheque bounce notice is not a High Court or Supreme Court filing, so DifAi can also translate it into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese.</p>
<h2>Draft it in DifAi</h2>
<p>Describe the cheque and the debt. DifAi asks for anything missing, such as the date your client received the return memo, writes the amount in words, keeps the payment period at the 15 days Section 138 gives, and never invents a fact: what you have not told it stays as a marked blank. Download the notice in Word or PDF. See <a href="/legal-notice-drafting">legal notice drafting</a>.</p>`,
    faq: [
      { q: 'Can a cheque bounce notice demand interest and costs?', a: 'Section 138 requires a demand for the cheque amount. If you also claim interest or costs, show them separately, so the demand for the cheque amount itself is clear.' },
      { q: 'Who should receive the notice if the drawer is a company?', a: 'The company, and also each director or officer you plan to name in the complaint. Section 141 makes such persons liable only if they were in charge of and responsible for the business when the offence was committed.' },
      { q: 'What if the notice comes back unclaimed?', a: 'Keep the returned envelope unopened and the postal receipt. A notice properly addressed and sent by registered post is generally presumed served, under Section 27 of the General Clauses Act, unless the drawer proves otherwise.' },
    ],
    sources: [
      { label: 'Negotiable Instruments Act, 1881, Sections 138, 141 and 142 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2189' },
      { label: 'General Clauses Act, 1897, Section 27 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2328' },
    ],
    checkedAgainst: 'the Negotiable Instruments Act, 1881 and the General Clauses Act, 1897',
    cta: 'Draft a cheque bounce notice with DifAi',
  },
  {
    slug: 'divorce-petition-format',
    kind: 'format',
    crumb: 'Divorce petition format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Divorce Petition Format: Mutual and Contested | DifAi',
    description: `Mutual consent (Section 13B, first and second motion) and contested (Section 13) divorce petition formats. ${FREE}`,
    h1: 'Divorce petition format (mutual consent and contested)',
    answer:
      'A Hindu divorce petition is filed in the Family Court under the Hindu Marriage Act, 1955: jointly under Section 13B for mutual consent, in a first and a second motion, or by one spouse under Section 13 on a ground such as cruelty or desertion. It contains the cause title, marriage details, separation, settlement or grounds, jurisdiction under Section 19, prayer, verification and affidavit.',
    body: `
<h2>The format</h2>
<h3>Mutual consent divorce: first motion (Section 13B(1))</h3>
<pre class="format">IN THE COURT OF THE [PRINCIPAL JUDGE, FAMILY COURT], [CITY]
F.C.O.P. No. ______ of [Year]

1. [Name of petitioner 1], [age], Hindu, residing at [address]
2. [Name of petitioner 2], [age], Hindu, residing at [address]
                                                ... Petitioners

JOINT PETITION FILED UNDER SECTION 13B OF THE HINDU MARRIAGE
ACT, 1955 FOR DISSOLUTION OF MARRIAGE BY A DECREE OF DIVORCE
BY MUTUAL CONSENT (FIRST MOTION)

MOST RESPECTFULLY SHOWETH:
1. Both the petitioners are Hindus and are governed by the
   Hindu Marriage Act, 1955. Their marriage was solemnised on
   [date of marriage] at [place of marriage].
2. The petitioners have been living separately since
   [date of separation], a period of one year or more.
3. The petitioners have not been able to live together.
4. The petitioners have mutually agreed that the marriage
   should be dissolved.
5. SETTLEMENT:
   - Maintenance / alimony: [terms, or "does not arise"]
   - Custody of children: [terms, or "does not arise"]
   - Property / streedhan: [terms, or "does not arise"]
6. The consent of each petitioner has not been obtained by
   force, fraud or undue influence.
7. This petition is not presented or prosecuted in collusion,
   and there has been no unnecessary or improper delay in
   instituting it.
8. No other proceeding between the parties in respect of the
   marriage is pending before any court. [Confirm before filing]
9. This Hon'ble Court has jurisdiction under Section 19 of the
   Act because [ground of jurisdiction].

PRAYER:
It is therefore prayed that this Hon'ble Court may be pleased to:
(a) record the statements of the parties on this first motion
    under Section 13B(1) of the Hindu Marriage Act, 1955;
(b) on the motion of both parties made not earlier than six
    months and not later than eighteen months after the
    presentation of this petition, or on waiver of that period,
    pass a decree of divorce by mutual consent under Section
    13B(2), dissolving the marriage solemnised on [date]; and
(c) pass such further or other orders as this Hon'ble Court
    may deem fit, and thus render justice.

Place: [Place]
Date:  [Date]                          Counsel for the Petitioners

PETITIONER NO. 1                       PETITIONER NO. 2

JOINT AFFIDAVIT OF THE PETITIONERS IN SUPPORT OF THE PETITION
We, 1. [Name, age, parentage and address] and 2. [Name, age,
parentage and address], do hereby jointly and solemnly affirm
and sincerely state as follows:
1. We are the petitioners herein and are well acquainted with
   the facts of the case.
2. The facts stated in the accompanying petition are true to
   our knowledge, information and belief, and we adopt them as
   part of this affidavit.

VERIFICATION: We verify that the contents of this affidavit are
true and correct to our knowledge, information and belief, and
that nothing material has been concealed.

Solemnly affirmed at [Place] on this the ____ day of
____________, 20____.
DEPONENT NO. 1                         DEPONENT NO. 2
BEFORE ME,
ADVOCATE / NOTARY PUBLIC</pre>
<h3>Mutual consent divorce: second motion (Section 13B(2))</h3>
<pre class="format">IN THE COURT OF THE [PRINCIPAL JUDGE, FAMILY COURT], [CITY]
F.C.O.P. No. [number of the first-motion petition] of [Year]

1. [Name of petitioner 1]
2. [Name of petitioner 2]                       ... Petitioners

JOINT PETITION UNDER SECTION 13B OF THE HINDU MARRIAGE ACT,
1955 FOR A DECREE OF DIVORCE BY MUTUAL CONSENT (SECOND MOTION)

MOST RESPECTFULLY SHOWETH:
1. This second motion is in continuation of the first motion
   presented on [date of presentation] and recorded by order
   dated [date of first-motion order].
2. The petitioners reaffirm their mutual consent to the
   dissolution of the marriage.
3. This petition is not presented or prosecuted in collusion.
4. No other proceeding between the parties in respect of the
   marriage is pending before any court. [Confirm before filing]
5. The settlement terms have been [complied with / complied
   with as follows: details].
6. This motion is moved within eighteen months of the
   presentation of the first-motion petition.
[7. Where moved before six months: an application to waive the
   six-month period is filed with this motion.]

PRAYER:
(a) pass a decree of divorce by mutual consent under Section
    13B(2) of the Hindu Marriage Act, 1955, dissolving the
    marriage between the petitioners; and
(b) pass such further or other orders as this Hon'ble Court
    may deem fit, and thus render justice.

Place / Date / Signatures / Joint affidavit, as in the first motion</pre>
<h3>Contested divorce petition (Section 13)</h3>
<pre class="format">IN THE COURT OF THE [PRINCIPAL JUDGE, FAMILY COURT], [CITY]
F.C.O.P. No. ______ of [Year]

[Name of the petitioner], [age], residing at [address]
                                                ... Petitioner
-Vs-
[Name of the respondent], [age], residing at [address]
                                                ... Respondent

PETITION FILED UNDER SECTION 13(1)([clause]) OF THE HINDU
MARRIAGE ACT, 1955 FOR DISSOLUTION OF MARRIAGE BY A DECREE OF
DIVORCE

MOST RESPECTFULLY SHOWETH:
1. Both the parties are Hindus. The marriage was solemnised on
   [date of marriage] at [place of marriage].
2. After the marriage the parties resided at [matrimonial home].
3. Children of the marriage: [names and ages, or "none"].
   Custody: [present position]. Maintenance: [present position].
4. The parties have lived separately since [date], [if they have].
5. [Facts of the case, in date order.]
6. GROUND under Section 13(1)([clause]) - [cruelty / desertion /
   adultery / other ground]:
   - On [date]: [specific incident]
   - On [date]: [specific incident]
7. There is no collusion, connivance or condonation between the
   parties.
8. There are no prior proceedings between the parties, save as
   stated herein. [Confirm before filing]
9. JURISDICTION: [ground under Section 19 of the Act].

PRAYER:
It is therefore prayed that this Hon'ble Court may be pleased to:
(a) pass a decree of divorce under Section 13(1)([clause]) of the
    Hindu Marriage Act, 1955, dissolving the marriage solemnised
    on [date], on the ground of [ground];
(b) award the costs of this petition; and
(c) pass such further or other orders as this Hon'ble Court
    may deem fit, and thus render justice.

PETITIONER
Place: [Place]
Date:  [Date]                          Counsel for the Petitioner

VERIFICATION:
Verified at [Place] on [Date] that the contents of paras 1 to
[__] are true to my knowledge, and the last para is the humble
prayer to this Hon'ble Court.
                                                   PETITIONER

AFFIDAVIT OF THE PETITIONER IN SUPPORT OF THE PETITION
[as above, by the petitioner alone]</pre>
<h2>Parts of a divorce petition</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The Family Court, the case number left blank for the registry, and the parties. Both spouses are petitioners in a mutual consent petition. In a contested petition one spouse is petitioner and the other is respondent.</td></tr>
<tr><td>Marriage details</td><td>Date and place of the marriage and that both parties are Hindus governed by the Act.</td></tr>
<tr><td>Separation</td><td>The date the parties began living apart. For Section 13B it must be one year or more before the first motion.</td></tr>
<tr><td>Settlement (mutual consent)</td><td>Maintenance or alimony, custody of children, and property or streedhan. Address each head, even if only to say it does not arise.</td></tr>
<tr><td>Grounds (contested)</td><td>The clause of Section 13(1) or 13(2) relied on, with dated incidents. General allegations are weak.</td></tr>
<tr><td>Bars under Section 23</td><td>No collusion, no connivance or condonation, consent not obtained by force, fraud or undue influence, and no improper delay.</td></tr>
<tr><td>Jurisdiction</td><td>The limb of Section 19 that gives this court jurisdiction.</td></tr>
<tr><td>Prayer</td><td>The decree sought under the right sub-section, costs where contested, and further orders.</td></tr>
<tr><td>Verification and affidavit</td><td>A verification by the petitioner (or both) and a supporting affidavit. A mutual consent petition carries a joint affidavit.</td></tr>
</table>
<h2>Divorce petition format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished petition as a Word file and as a PDF. A divorce petition is a Family Court document, so DifAi can also give it in any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. Use the language your Family Court accepts.</p>
<h2>Mutual consent, by wife or by husband</h2>
<ul>
<li><strong>Mutual consent:</strong> both spouses file one joint petition. After one year of living separately they present the first motion. The second motion is made not earlier than six months and not later than eighteen months after the first petition was presented. The court can waive the six-month wait in suitable cases.</li>
<li><strong>By the husband or the wife:</strong> either spouse can file a contested petition on the grounds in Section 13(1), such as adultery, cruelty, or desertion for at least two years. A wife has further grounds under Section 13(2).</li>
<li><strong>Where to file:</strong> under Section 19, where the marriage was solemnised, where the respondent resides, or where the parties last resided together. A wife who files may also file where she is residing on the date she presents the petition.</li>
<li><strong>Within a year of marriage:</strong> Section 14 bars a divorce petition in the first year unless the court gives leave for exceptional hardship or exceptional depravity.</li>
<li><strong>Which court:</strong> where a Family Court has been set up, it hears these petitions. Elsewhere they go to the District Court. The case number prefix (such as F.C.O.P. or H.M.O.P.) follows the court's own practice.</li>
<li><strong>Other marriages:</strong> this format is for marriages under the Hindu Marriage Act. A marriage registered under the Special Marriage Act, 1954 uses Section 28 for mutual consent and Section 27 for the other grounds.</li>
</ul>
<h2>Draft it in DifAi</h2>
<p>Describe the marriage, the separation and the settlement or the incidents, and DifAi drafts the petition and affidavit in this layout. It asks for anything missing, never invents facts, and leaves unknown details as marked blanks. Download it in Word or PDF. See <a href="/legal-drafting-software-india">legal drafting software</a> and track the case later with <a href="/ecourts-case-status">eCourts case status</a>.</p>`,
    faq: [
      { q: 'When can the second motion for mutual consent divorce be filed?', a: 'Not earlier than six months and not later than eighteen months after the first-motion petition was presented, under Section 13B(2) of the Hindu Marriage Act. The court can waive the six-month period in suitable cases.' },
      { q: 'Can a wife file a divorce petition where she now lives?', a: 'Yes. Under Section 19 of the Hindu Marriage Act, a wife who is the petitioner may file in the court within whose limits she is residing on the date she presents the petition.' },
      { q: 'Can a divorce petition be filed within one year of marriage?', a: 'Only with leave. Section 14 bars a petition in the first year of marriage unless the court allows it on the ground of exceptional hardship to the petitioner or exceptional depravity of the respondent.' },
    ],
    sources: [
      { label: 'Hindu Marriage Act, 1955, Sections 13, 13B, 14, 19 and 23 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1560' },
    ],
    checkedAgainst: 'the Hindu Marriage Act, 1955 and the Special Marriage Act, 1954',
    cta: 'Draft a divorce petition with DifAi',
  },
  {
    slug: 'rent-agreement-format',
    kind: 'format',
    crumb: 'Rent agreement format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Rent Agreement Format: 11-Month Lease, Word | DifAi',
    description: `Rent agreement format with term, rent, deposit and notice clauses, plus when a lease must be registered. ${FREE}`,
    h1: 'Rent agreement format',
    answer:
      'A rent agreement is a lease of a house, flat or shop between the landlord (lessor) and the tenant (lessee) under the Transfer of Property Act, 1882. It states the parties, premises, term, monthly rent, security deposit, escalation, use, maintenance, notice and handover. A lease for more than one year, or from year to year, must be registered under Section 17 of the Registration Act, 1908.',
    body: `
<h2>The format</h2>
<pre class="format">RENT AGREEMENT (LEASE DEED)

THIS DEED OF LEASE is made and executed at [Place] on [Date]
BETWEEN
[Name of the landlord], [S/o, D/o or W/o], residing at [address]
(hereinafter called the "LESSOR", which expression shall, unless
repugnant to the context, include his/her heirs, executors,
administrators, legal representatives and assigns) of the ONE PART;
AND
[Name of the tenant], [S/o, D/o or W/o], residing at [address]
(hereinafter called the "LESSEE", which expression shall, unless
repugnant to the context, include his/her heirs and assigns)
of the OTHER PART.

WHEREAS the Lessor is the absolute owner of the premises more
fully described in the Schedule hereunder (the "Demised Premises");
AND WHEREAS the Lessee has requested the Lessor to grant a lease
of the Demised Premises for [residential / commercial purpose],
and the Lessor has agreed on the terms set out below;

NOW THIS DEED OF LEASE WITNESSETH AS FOLLOWS:
1. TERM: The Lessor demises the Demised Premises to the Lessee
   for a term of [11 months / term] commencing on [start date]
   and ending on [end date].
2. RENT: The Lessee shall pay a monthly rent of Rs. [amount]/-
   (Rupees [in words] only) on or before the [day] day of every
   month.
3. ESCALATION: [Rent increase on renewal, if agreed.]
4. SECURITY DEPOSIT: The Lessee has paid Rs. [amount]/- as a
   security deposit carrying no interest, refundable on delivery of
   vacant possession after adjusting arrears and charges due.
5. ELECTRICITY AND WATER: The Lessee shall pay the charges for
   the period of the lease as per the meter reading.
6. USE: The Lessee shall use the Demised Premises only for
   [purpose], and for no unlawful purpose.
7. NO SUB-LETTING: The Lessee shall not sub-let, assign or part
   with possession without the Lessor's prior written consent.
8. MAINTENANCE: The Lessee shall keep the premises in good and
   tenantable condition, reasonable wear and tear excepted, and
   shall make no structural alteration without written consent.
9. LESSOR'S COVENANTS: The Lessor shall pay the property tax,
   and the Lessee, paying the rent and observing these terms,
   shall peaceably hold and enjoy the premises during the term.
10. TERMINATION: Either party may end this lease by giving the
    other [period] notice in writing.
11. DELIVERY OF POSSESSION: On expiry or earlier termination the
    Lessee shall hand over vacant and peaceful possession.
[12. STATE TENANCY LAW: clause required by the tenancy Act of
    the state where the premises are, if any.]

SCHEDULE (DEMISED PREMISES)
[Door number, floor, portion, area in sq. ft., street, locality,
city, with fittings and fixtures if any]

IN WITNESS WHEREOF the parties have signed this deed on the date
and at the place first above written, in the presence of:

LESSOR                                 LESSEE
([Name])                               ([Name])

WITNESSES (name, parentage and address):
1. [Witness 1]
2. [Witness 2]</pre>
<h2>Parts of a rent agreement</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Parties</td><td>Full names, parentage and addresses of the landlord and tenant. For a company tenant, name the company and the officer signing for it.</td></tr>
<tr><td>Recitals</td><td>That the landlord owns the premises and the purpose of the lease.</td></tr>
<tr><td>Term</td><td>Start date, end date and length. The length decides whether registration is compulsory.</td></tr>
<tr><td>Rent and deposit</td><td>Monthly rent in figures and words, due date, and the security deposit and how it is refunded.</td></tr>
<tr><td>Escalation</td><td>Any agreed increase on renewal or after a fixed period.</td></tr>
<tr><td>Use and restrictions</td><td>Permitted use, no sub-letting, no structural changes.</td></tr>
<tr><td>Charges and maintenance</td><td>Who pays electricity, water, maintenance and property tax.</td></tr>
<tr><td>Termination and handover</td><td>Notice period and return of vacant possession.</td></tr>
<tr><td>Schedule</td><td>A clear description of the premises, matching the address used for any registration or GST application.</td></tr>
<tr><td>Signatures and witnesses</td><td>Both parties and two attesting witnesses.</td></tr>
</table>
<h2>Rent agreement format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished agreement as a Word file and as a PDF. A rent agreement is not a High Court document, so DifAi can also give it in any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese.</p>
<h2>Why rent agreements are made for 11 months</h2>
<p>Section 17(1)(d) of the Registration Act, 1908 makes registration compulsory for leases from year to year, for any term exceeding one year, or reserving a yearly rent. Section 107 of the Transfer of Property Act says the same kind of lease can be made only by a registered instrument. A lease of 11 months on monthly rent falls outside these, so many landlords and tenants use 11-month agreements and renew them.</p>
<ul>
<li>Stamp duty is set by each state and is payable on a lease even when it is not registered.</li>
<li>Some states have their own tenancy laws that require tenancy agreements to be registered or reported to a rent authority, whatever the term. Check the law where the premises are.</li>
<li>Notarising an agreement does not take the place of registration where registration is required.</li>
</ul>
<h2>Rent agreement for GST registration</h2>
<p>When a business runs from rented premises, the GST registration application asks for the rent or lease agreement as proof of the principal place of business, along with a document showing the landlord's ownership, such as a property tax receipt, municipal khata copy or electricity bill. Make sure the agreement allows business use and that the address in the schedule matches the address in the application.</p>
<h2>Draft it in DifAi</h2>
<p>Give DifAi the parties, the premises, the term and the rent, and it drafts the agreement in this layout. It asks for anything missing, never invents facts, and leaves unknown details as marked blanks. Download it in Word or PDF. If a tenancy later goes wrong, see <a href="/legal-notice-drafting">legal notice drafting</a>.</p>`,
    faq: [
      { q: 'Why is a rent agreement made for 11 months?', a: 'A lease for one year or less on monthly rent is not compulsorily registrable under Section 17(1)(d) of the Registration Act, 1908, so parties often keep the term to 11 months and renew it. Some state tenancy laws still require registration or reporting, and stamp duty is payable either way.' },
      { q: 'Is a notarised rent agreement enough?', a: 'Notarisation does not replace registration. If the lease must be registered, only registration before the Sub-Registrar meets that requirement. A notarised agreement still needs the stamp duty the state charges.' },
      { q: 'Which rent agreement is accepted for GST registration?', a: 'For rented premises, the GST application asks for the rent or lease agreement with a document showing the landlord owns the premises, such as a property tax receipt or electricity bill. The address must match the application.' },
    ],
    sources: [
      { label: 'Registration Act, 1908, Section 17 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2190' },
      { label: 'Transfer of Property Act, 1882, Sections 105 to 107 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/12924' },
    ],
    checkedAgainst: 'the Registration Act, 1908 and the Transfer of Property Act, 1882',
    cta: 'Draft a rent agreement with DifAi',
  },
  {
    slug: 'sale-deed-format',
    kind: 'format',
    crumb: 'Sale deed format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Sale Deed Format for Land and Property | DifAi',
    description: `Sale deed format in English with title recitals, consideration, possession, covenants and property schedule. ${FREE}`,
    h1: 'Sale deed format',
    answer:
      'A sale deed is the registered document that transfers ownership of immovable property from the vendor to the purchaser for a price, under Section 54 of the Transfer of Property Act, 1882. It sets out the parties, the vendor\'s title, the sale consideration and how it was paid, the conveyance, delivery of possession, title covenants and indemnity, the property schedule with boundaries, and the witnesses.',
    body: `
<h2>The format</h2>
<pre class="format">SALE DEED

THIS DEED OF ABSOLUTE SALE is made and executed at [Place] on
[Date] BY
[Name of the vendor], [S/o, D/o or W/o], aged [age], residing at
[address] (hereinafter called the "VENDOR", which expression
shall, unless repugnant to the context, include his/her heirs,
executors, administrators, legal representatives and assigns)
of the ONE PART;
IN FAVOUR OF
[Name of the purchaser], [S/o, D/o or W/o], aged [age], residing
at [address] (hereinafter called the "PURCHASER", which
expression shall include his/her heirs and assigns) of the
OTHER PART.

WHEREAS the property described in the Schedule hereunder (the
"Schedule Property") absolutely belongs to the Vendor, whose
title is as follows: [how the vendor acquired it, with the
document number, year and Sub-Registrar office];
AND WHEREAS the Vendor has since been in absolute possession and
enjoyment of the Schedule Property and has full right to convey it;
AND WHEREAS the Vendor offered to sell, and the Purchaser agreed
to purchase, the Schedule Property for a total sale consideration
of Rs. [amount]/- (Rupees [in words] only);

NOW THIS DEED OF SALE WITNESSETH AS FOLLOWS:
1. CONSIDERATION: The Purchaser has paid the Vendor the total
   consideration of Rs. [amount]/- as follows: [advance, cheque,
   bank transfer, with numbers and dates]. The Vendor admits
   receipt of the entire consideration.
2. CONVEYANCE: In consideration of the said sum, the Vendor hereby
   sells, conveys, transfers and assigns unto the Purchaser the
   Schedule Property, with all easements and appurtenances, TO
   HAVE AND TO HOLD the same absolutely and forever.
3. POSSESSION: The Vendor has this day delivered vacant physical
   possession of the Schedule Property to the Purchaser.
4. TITLE: The Vendor covenants that he/she has good and marketable
   title, and that the property is not subject to any encumbrance,
   charge, mortgage, attachment, court proceeding or prior
   agreement.
5. INDEMNITY: If the Purchaser's title or possession is disturbed
   by any defect in the Vendor's title, the Vendor shall make good
   all loss and expense suffered by the Purchaser.
6. TITLE DOCUMENTS: The Vendor shall hand over all title documents
   in his/her possession or power.
7. MUTATION: The Purchaser may have the [patta / revenue records],
   property tax and service connections transferred to his/her
   name, and the Vendor shall sign all papers needed.
8. TAXES: Taxes up to the date of this deed have been paid by the
   Vendor, and shall hereafter be paid by the Purchaser.
9. FURTHER ASSURANCE: The Vendor shall execute any further deed
   reasonably required to perfect the Purchaser's title.

SCHEDULE OF PROPERTY
[Survey No. / Plot No. / Door No.], [extent], [village or
locality], [taluk], [district], within the Sub-Registration
District of [name]
Boundaries:
   North by : [boundary]
   South by : [boundary]
   East by  : [boundary]
   West by  : [boundary]

IN WITNESS WHEREOF the Vendor has signed this deed, and the
Purchaser has signed it in token of acceptance, on the date and
at the place first above written, in the presence of:

VENDOR                                 PURCHASER
([Name])                               ([Name])

WITNESSES (name, parentage and address):
1. [Witness 1]
2. [Witness 2]</pre>
<h2>Parts of a sale deed</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Parties</td><td>Names, parentage, age and addresses of the vendor and purchaser, with the usual "heirs and assigns" clause.</td></tr>
<tr><td>Title recitals</td><td>How the vendor came to own the property, with the earlier document's number, year and registration office.</td></tr>
<tr><td>Consideration</td><td>The total price in figures and words, and each payment with its mode, number and date.</td></tr>
<tr><td>Conveyance</td><td>The operative words that transfer ownership.</td></tr>
<tr><td>Possession</td><td>That vacant possession has been delivered, or when it will be.</td></tr>
<tr><td>Covenants and indemnity</td><td>Clear title, no encumbrances, indemnity for defects, handing over of title documents.</td></tr>
<tr><td>Mutation and taxes</td><td>Transfer of revenue records, tax and connections, and who pays taxes up to and after the sale.</td></tr>
<tr><td>Schedule</td><td>Survey or door number, extent, village, taluk, district and four boundaries.</td></tr>
<tr><td>Execution</td><td>Signatures of vendor and purchaser and two witnesses.</td></tr>
</table>
<h2>Sale deed format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished deed as a Word file and as a PDF. A sale deed is not a High Court document, so DifAi can also give it in any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. Check which language the registration office accepts.</p>
<h2>Registration, land and Tamil Nadu</h2>
<ul>
<li><strong>Registration is compulsory.</strong> Section 54 of the Transfer of Property Act says a sale of tangible immovable property worth one hundred rupees or more can be made only by a registered instrument. Section 17(1)(b) of the Registration Act, 1908 lists such documents as compulsorily registrable.</li>
<li><strong>Time to register.</strong> Under Section 23 of the Registration Act, the deed must be presented for registration within four months of execution.</li>
<li><strong>Agreement for sale is not a sale.</strong> Under Section 54, a contract for sale does not by itself create any interest in the property. Ownership passes by the registered sale deed.</li>
<li><strong>Sale deed for land.</strong> Describe agricultural land by survey and sub-division number, extent, village, taluk and district. Some states limit who may buy agricultural land, so check the state law.</li>
<li><strong>Tamil Nadu.</strong> Recite the patta, and plan to transfer it after registration. Stamp duty and registration fee follow the state's rates, worked on the consideration or the guideline value, whichever is higher.</li>
</ul>
<h2>Draft it in DifAi</h2>
<p>Give DifAi the parties, the vendor's title, the price and the property details, and it drafts the deed in this layout. It asks for anything missing, never invents facts, and leaves unknown details as marked blanks. Download it in Word or PDF. See <a href="/legal-drafting-software-india">legal drafting software</a>.</p>`,
    faq: [
      { q: 'Is an agreement for sale the same as a sale deed?', a: 'No. Under Section 54 of the Transfer of Property Act, a contract for sale does not by itself create any interest in the property. Ownership passes only when the registered sale deed is executed.' },
      { q: 'How long do I have to register a sale deed?', a: 'Under Section 23 of the Registration Act, 1908, a document must be presented for registration within four months from the date of its execution.' },
      { q: 'How is stamp duty on a sale deed worked out?', a: 'Each state sets its own stamp duty and registration fee. In Tamil Nadu it is worked on the consideration or the guideline value of the property, whichever is higher. Check the current rates with the registration department.' },
    ],
    sources: [
      { label: 'Transfer of Property Act, 1882, Section 54 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/12924' },
      { label: 'Registration Act, 1908, Sections 17 and 23 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2190' },
    ],
    checkedAgainst: 'the Transfer of Property Act, 1882 and the Registration Act, 1908',
    cta: 'Draft a sale deed with DifAi',
  },
  {
    slug: 'power-of-attorney-format',
    kind: 'format',
    crumb: 'Power of attorney format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Power of Attorney Format: General and Special | DifAi',
    description: `General and special power of attorney formats in English, including a power to sell or manage property. ${FREE}`,
    h1: 'Power of attorney format (general and special)',
    answer:
      'A power of attorney is a written instrument by which one person, the executant or principal, appoints another, the attorney, to act in their name. Under the Powers of Attorney Act, 1882, acts the attorney does within the authority given bind the principal. A general power covers a range of affairs; a special power covers one named act, such as selling a property.',
    body: `
<h2>The format</h2>
<pre class="format">[GENERAL POWER OF ATTORNEY / SPECIAL POWER OF ATTORNEY TO
 EXECUTE A SALE DEED]

KNOW ALL MEN BY THESE PRESENTS that I, [Name of the executant],
[S/o, D/o or W/o], aged [age], residing at [address] (hereinafter
called the "EXECUTANT"), execute this [GENERAL / SPECIAL] POWER
OF ATTORNEY at [Place] on [Date], and do hereby nominate,
constitute and appoint [Name of the attorney], [S/o, D/o or W/o],
aged [age], residing at [address] (hereinafter called the
"ATTORNEY"), as my true and lawful attorney, to do the following
acts, deeds and things in my name and on my behalf.

WHEREAS [the reason for appointing the attorney, such as living
abroad or ill health];

NOW THIS POWER OF ATTORNEY WITNESSETH AS UNDER:
   (1) [First power, e.g. to manage, let and collect rent for the
       property described in the Schedule]
   (2) [Second power, e.g. to pay taxes and charges and sign
       receipts]
   (3) [Third power, e.g. to appear before the Sub-Registrar and
       present documents for registration]
   [For a special power to sell: to receive Rs. [amount] from
    [purchaser] under the agreement dated [date] and give a
    receipt; and to execute and register the sale deed of the
    property described in the Schedule.]

AND GENERALLY to do all lawful acts necessary for carrying out the
powers hereby conferred; AND I hereby agree to ratify and confirm
all acts lawfully done by the said Attorney by virtue of these
presents.

[SCHEDULE OF PROPERTY, where the powers concern property:
 survey or door number, extent, village or locality, taluk,
 district and boundaries]

IN WITNESS WHEREOF I have signed this Power of Attorney on the
date and at the place first above written, in the presence of:

EXECUTANT
([Name])

WITNESSES (name, parentage and address):
1. [Witness 1]
2. [Witness 2]

[Accepted: ATTORNEY ([Name]), where acceptance is recorded]</pre>
<h2>Parts of a power of attorney</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Title</td><td>General or special, and for a special power, the act it covers.</td></tr>
<tr><td>Executant and attorney</td><td>Full names, parentage, age and addresses. For a company, the company acting through its authorised officer.</td></tr>
<tr><td>Recital</td><td>Why the attorney is being appointed. Optional, but useful.</td></tr>
<tr><td>Powers</td><td>Each power as a separate numbered item. Be specific: an act not covered is not authorised.</td></tr>
<tr><td>General clause and ratification</td><td>Authority for acts needed to carry out the listed powers, and the executant's promise to ratify them.</td></tr>
<tr><td>Schedule</td><td>The property, where the powers concern a property.</td></tr>
<tr><td>Execution</td><td>Signature of the executant and two witnesses.</td></tr>
</table>
<h2>Power of attorney format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished power of attorney as a Word file and as a PDF. It is not a High Court document, so DifAi can also give it in any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese.</p>
<h2>General vs special, and powers for property</h2>
<ul>
<li><strong>General power of attorney:</strong> authorises the attorney to handle a range of matters, such as managing property, banking or conducting cases.</li>
<li><strong>Special power of attorney:</strong> authorises one act or one transaction, such as selling a named property or appearing in one matter.</li>
<li><strong>Property:</strong> a power of attorney does not transfer ownership. A sale still needs a registered sale deed under Section 54 of the Transfer of Property Act, which the attorney may sign if the power allows it.</li>
<li><strong>Registration:</strong> for the attorney to present documents for registration, the power must be executed before and authenticated by the Registrar or Sub-Registrar, as Section 33 of the Registration Act, 1908 requires. Some states also require a power to sell immovable property to be registered.</li>
<li><strong>Executed abroad:</strong> under Section 33, a power signed outside India should be executed before and authenticated by a notary public, a court, or an Indian consul, and then stamped as required once it reaches India.</li>
<li><strong>Stamp duty</strong> is set by each state and differs for general and special powers.</li>
</ul>
<h2>Draft it in DifAi</h2>
<p>Tell DifAi who is appointing whom and for what, and it drafts the power of attorney in this layout. It asks for anything missing, never invents facts, and leaves unknown details as marked blanks. Download it in Word or PDF. See <a href="/legal-drafting-software-india">legal drafting software</a>.</p>`,
    faq: [
      { q: 'What is the difference between a general and a special power of attorney?', a: 'A general power of attorney lets the attorney act in a range of matters. A special power of attorney is limited to one named act or transaction, such as selling one property.' },
      { q: 'Does a power of attorney transfer ownership of property?', a: 'No. It only lets the attorney act for the owner. Ownership of immovable property passes by a registered sale deed under Section 54 of the Transfer of Property Act.' },
      { q: 'When does a power of attorney end?', a: 'When the principal revokes it, when the act it covers is complete, or on the death, unsoundness of mind or insolvency of the principal, under Section 201 of the Indian Contract Act, 1872.' },
    ],
    sources: [
      { label: 'Registration Act, 1908, Section 33 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2190' },
    ],
    checkedAgainst: 'the Powers of Attorney Act, 1882, the Registration Act, 1908 and the Indian Contract Act, 1872',
    cta: 'Draft a power of attorney with DifAi',
  },
  {
    slug: 'consumer-complaint-format',
    kind: 'format',
    crumb: 'Consumer complaint format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Consumer Complaint Format and Limitation Period | DifAi',
    description: `Consumer complaint format for the District Commission under the Consumer Protection Act 2019, with time limit. ${FREE}`,
    h1: 'Consumer complaint format',
    answer:
      'A consumer complaint is filed before the District Consumer Disputes Redressal Commission under Section 35 of the Consumer Protection Act, 2019, within two years of the cause of action (Section 69). It names the complainant and opposite party, shows the complainant is a consumer, describes the transaction and the defect or deficiency, states jurisdiction and limitation, and prays for refund, replacement or compensation.',
    body: `
<h2>The format</h2>
<pre class="format">BEFORE THE DISTRICT CONSUMER DISPUTES REDRESSAL COMMISSION,
[DISTRICT]
C.C. No. ______ of [Year]

[Name of the complainant], [age], residing at [address]
                                                ... Complainant
-Vs-
[Name of the opposite party], [address of business]
                                                ... Opposite Party

COMPLAINT FILED UNDER SECTION 35 OF THE CONSUMER PROTECTION
ACT, 2019

MOST RESPECTFULLY SHOWETH:
1. The complainant is a "consumer" within Section 2(7) of the
   Consumer Protection Act, 2019 (the Act), having bought the
   goods / availed the service for consideration for personal
   use and not for resale or any commercial purpose.
2. The opposite party is [trader / manufacturer / service
   provider], carrying on business at [address].
3. TRANSACTION: On [date] the complainant paid Rs. [amount]/-
   for [goods or service] (invoice / receipt No. [number]).
4. DEFECT / DEFICIENCY: [What went wrong, with dates.]
5. COMPLAINTS MADE: [Dates of complaints to the opposite party
   and its response, or that it did not respond.]
6. A fault in the quality of goods is a "defect" under Section
   2(10), and a shortcoming in a service is a "deficiency" under
   Section 2(11). By reason of it, the complainant has suffered
   loss, injury and mental agony.
7. CAUSE OF ACTION arose on [date] and continues.
8. JURISDICTION: The value of the goods or services paid as
   consideration is Rs. [amount]/-, within the pecuniary
   jurisdiction of this Commission under Section 34(1). This
   Commission has territorial jurisdiction under Section 34(2)
   because [the opposite party carries on business / the cause
   of action arose / the complainant resides] within its limits.
9. LIMITATION: The complaint is filed within two years from the
   date on which the cause of action arose, under Section 69(1).
   [If late: an application to condone the delay is filed.]
10. RELIEF: [Refund / replacement / repair], and compensation of
    Rs. [amount]/- for [basis of the figure], with costs.
11. The complaint is supported by an affidavit filed herewith.

PRAYER:
It is therefore prayed that this Hon'ble Commission may be
pleased to:
(a) direct the opposite party to [refund Rs. [amount] / replace
    the goods / remove the defect or deficiency];
(b) award compensation of Rs. [amount]/- for the loss, injury
    and mental agony suffered;
(c) award the costs of this complaint; and
(d) pass such further or other orders as this Hon'ble Commission
    may deem fit, and thus render justice.

COMPLAINANT
Place: [Place]
Date:  [Date]                          Counsel for the Complainant

AFFIDAVIT FILED IN SUPPORT OF THE COMPLAINT
I, [Name, age, parentage and address], do hereby solemnly affirm
and sincerely state as follows:
1. I am the complainant herein and am well acquainted with the
   facts of the case.
2. The facts stated in the accompanying complaint are true to my
   knowledge, information and belief, and I adopt them as part
   of this affidavit.

VERIFICATION: I verify that the contents of this affidavit are
true and correct to my knowledge, information and belief, and
that nothing material has been concealed.

Solemnly affirmed at [Place] on this the ____ day of
____________, 20____.
DEPONENT
BEFORE ME,
ADVOCATE / NOTARY PUBLIC</pre>
<h2>Parts of a consumer complaint</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The District Commission, the complaint number left blank, the complainant and the opposite party.</td></tr>
<tr><td>Consumer status</td><td>That the goods or service were bought for consideration and not for a commercial purpose.</td></tr>
<tr><td>Transaction</td><td>Date, amount paid and invoice or receipt number.</td></tr>
<tr><td>Defect or deficiency</td><td>What was wrong with the goods or service, with dates.</td></tr>
<tr><td>Complaints made</td><td>Emails, letters or calls to the opposite party and what it said.</td></tr>
<tr><td>Cause of action</td><td>The date the claim arose. Limitation runs from it.</td></tr>
<tr><td>Jurisdiction</td><td>Pecuniary jurisdiction on the value of consideration paid, and territorial jurisdiction under Section 34(2).</td></tr>
<tr><td>Limitation</td><td>That the complaint is within two years, or that a delay condonation application is attached.</td></tr>
<tr><td>Relief and prayer</td><td>Refund, replacement or repair, and compensation with its basis, plus costs.</td></tr>
<tr><td>Affidavit</td><td>An affidavit of the complainant supporting the complaint.</td></tr>
</table>
<h2>Consumer complaint format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished complaint as a Word file and as a PDF. A District Commission complaint is not a High Court document, so DifAi can also give it in any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. Use the language the Commission accepts.</p>
<h2>Limitation period and where to file</h2>
<ul>
<li><strong>Limitation:</strong> under Section 69(1), a complaint must be filed within two years from the date on which the cause of action arose. Under Section 69(2), a later complaint can be admitted if the complainant shows sufficient cause, and the Commission records its reasons for condoning the delay.</li>
<li><strong>Pecuniary jurisdiction:</strong> it depends on the value of the goods or services paid as consideration, not on the compensation claimed. The limits for the District, State and National Commissions are set by Central Government rules and have been revised before, so check the current pecuniary limits before filing.</li>
<li><strong>Territorial jurisdiction:</strong> under Section 34(2), file where the opposite party resides, carries on business or has a branch office, where the cause of action arose, or where the complainant resides or personally works for gain.</li>
<li><strong>Who is a consumer:</strong> a buyer for a commercial purpose is not a consumer under Section 2(7), but goods or services used only to earn a livelihood by self-employment are not a commercial purpose. Online purchases are covered.</li>
</ul>
<h2>Draft it in DifAi</h2>
<p>Describe what was bought, what went wrong and what the opposite party said, and DifAi drafts the complaint and affidavit in this layout. It asks for anything missing, never invents facts, and leaves unknown details as marked blanks. Download it in Word or PDF, and check the deadline with the <a href="/limitation-calculator">limitation calculator</a>. To send a notice first, see <a href="/legal-notice-drafting">legal notice drafting</a>.</p>`,
    faq: [
      { q: 'What is the limitation period for a consumer complaint?', a: 'Two years from the date on which the cause of action arose, under Section 69(1) of the Consumer Protection Act, 2019. A late complaint can be admitted under Section 69(2) if sufficient cause is shown and the Commission records its reasons.' },
      { q: 'Where should a consumer complaint be filed?', a: 'Before the District Commission where the opposite party resides or carries on business, where the cause of action arose, or where the complainant resides or personally works for gain, under Section 34(2). Check the current pecuniary limits for the value paid.' },
      { q: 'Can I file a consumer complaint for goods bought for my business?', a: 'Not if they were bought for a commercial purpose. Goods or services used only to earn a livelihood by self-employment are not a commercial purpose, so such a buyer is still a consumer under Section 2(7).' },
    ],
    sources: [
      { label: 'Consumer Protection Act, 2019, Sections 2, 34, 35 and 69 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/15256' },
    ],
    checkedAgainst: 'the Consumer Protection Act, 2019',
    cta: 'Draft a consumer complaint with DifAi',
  },
  {
    slug: 'plaint-format',
    kind: 'format',
    crumb: 'Plaint format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Plaint Format under CPC Order VII Rule 1 | DifAi',
    description: `Plaint format under Order VII Rule 1 CPC: cause title, cause of action, jurisdiction, limitation, prayer. ${FREE}`,
    h1: 'Plaint format for a civil suit',
    answer:
      'A plaint is the written statement of claim that starts a civil suit, presented under Section 26 and Order VII Rule 1 of the Code of Civil Procedure, 1908. It contains the cause title, the parties, the facts, the cause of action with date and place, jurisdiction, limitation, valuation and court fee, the prayer, a verification, a list of documents and a supporting affidavit.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses for a suit for recovery of money in a District Munsif, Subordinate Judge or District Court. Every fact is a [bracketed] blank.</p>
<pre class="format">IN THE COURT OF THE [PRINCIPAL DISTRICT MUNSIF / SUBORDINATE JUDGE / DISTRICT JUDGE], [PLACE]

O.S. No. ______ of [Year]

[Name of the plaintiff], [son / daughter / wife] of [Name],
aged about [__] years, [occupation],
residing at [full address with PIN].                 ... Plaintiff

-Vs-

[Name of the defendant], [son / daughter / wife] of [Name],
aged about [__] years, [occupation],
residing at [full address with PIN].                 ... Defendant

PLAINT FILED UNDER ORDER VII RULE 1 OF THE CODE OF CIVIL PROCEDURE, 1908

MOST RESPECTFULLY SHOWETH:

1. The plaintiff is [description and capacity of the plaintiff].

2. The defendant is [description and capacity of the defendant].

3. [How the transaction arose: its nature, date and the document
   that records it.]

4. [The terms agreed: amount, time for payment, rate of interest,
   other obligations.]

5. [What the plaintiff did under the agreement, with dates.]

6. [How and when the defendant defaulted.]

7. [Part payments and written acknowledgements of the debt, with
   dates and amounts, or "No part payment has been made."]

8. ACCOUNT STATEMENT: principal Rs. [__]/-, interest Rs. [__]/-
   at [__]% per annum [agreed under (document) dated (date) /
   claimed by the plaintiff], total claimed Rs. [__]/-.

9. [Legal notice dated (date), served on (date). Reply dated
   (date), or "The defendant has not replied."]

10. CAUSE OF ACTION: The cause of action arose at [place] on
    [date], when [event], and on [date of service of notice], and
    it continues as the sum claimed remains unpaid.

11. JURISDICTION: The suit is valued at Rs. [__]/-, which is within
    the pecuniary jurisdiction of this Court. This Court has
    territorial jurisdiction under Section 20 CPC because
    [the defendant resides / the cause of action arose] within
    its limits.

12. LIMITATION: The suit is within time under Article [__] of the
    Schedule to the Limitation Act, 1963. Time runs from [date].

[12A. Only if the defendant is the Government or a public officer:
      A notice under Section 80 CPC dated [date] was served on
      [date], and two months have passed.]

[12B. Only for a commercial suit: Pre-institution mediation under
      Section 12A of the Commercial Courts Act, 2015 was held:
      (non-starter / failure report dated [date]).]

13. COURT FEE: The suit is valued at Rs. [__]/- for court fee and
    jurisdiction, and court fee of Rs. [__]/- is paid under
    [State court fees Act].

PRAYER

It is, therefore, prayed that this Hon'ble Court may be pleased to:
(a) pass a decree for Rs. [__]/- against the defendant;
(b) award interest on Rs. [principal] at [__]% per annum from the
    date of the plaint till decree, and further interest from the
    decree till realisation, under Section 34 CPC;
(c) award the costs of the suit; and
(d) pass such further or other orders as this Hon'ble Court may
    deem fit, and thus render justice.

                                                    PLAINTIFF
Place: [Place]
Date:  [Date]                           Counsel for the Plaintiff

VERIFICATION

Verified at [place] on this [date] that the contents of paras 1 to
[__] are true to my knowledge, the remaining paras are true on
information received and believed to be true, and the last para is
the humble prayer to this Hon'ble Court.

                                                    PLAINTIFF

LIST OF DOCUMENTS
1. [Date]  [Description of the document]  [Original / Copy]
2. [Date]  [Description of the document]  [Original / Copy]

[The plaint is supported by an affidavit of the plaintiff.]</pre>
<h2>Parts of a plaint</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The court, the suit number left blank, and each party's name, parentage, age, occupation and address. A firm or company is shown with its place of business and the person who represents it.</td></tr>
<tr><td>Facts (paras 1 to 9)</td><td>Who the parties are, the transaction, its terms, what the plaintiff did, the default, part payments, the account and the legal notice. One point per paragraph, with dates.</td></tr>
<tr><td>Cause of action</td><td>The date and the place it arose. Order VII Rule 1(e) requires when it arose.</td></tr>
<tr><td>Jurisdiction</td><td>Both limbs: the suit value against the court's pecuniary limit, and the territorial basis under Section 20 CPC.</td></tr>
<tr><td>Limitation</td><td>The Article of the Limitation Act and the date time runs from. For money lent it is Article 19, three years from the loan.</td></tr>
<tr><td>Valuation and court fee</td><td>The value for jurisdiction and court fee, and the fee paid under the State's court fees law.</td></tr>
<tr><td>Prayer</td><td>Each relief separately: the decree amount, interest under Section 34 CPC, costs, and general relief.</td></tr>
<tr><td>Verification</td><td>Under Order VI Rule 15: which paras are true to knowledge and which on information, signed with place and date.</td></tr>
<tr><td>List of documents and affidavit</td><td>The documents relied on (Order VII Rule 14) and the affidavit in support of the pleading (Order VI Rule 15(4)).</td></tr>
</table>
<h2>Plaint for recovery of money</h2>
<p>A money suit must show the arithmetic: principal plus interest must equal the total claimed. An agreed rate of interest is pleaded with the document that fixes it. If the defendant is the Government or a public officer, plead the Section 80 CPC notice. A commercial dispute of Rs. 3,00,000 or more goes to the Commercial Court, needs pre-institution mediation under Section 12A of the Commercial Courts Act, 2015 unless urgent interim relief is sought, and carries a statement of truth. See the <a href="/limitation-period-money-recovery-suit">limitation period for a money recovery suit</a> and the <a href="/section-80-cpc-notice">Section 80 CPC notice</a> guide.</p>
<h2>Summary suit plaint under Order XXXVII</h2>
<p>A summary suit is a different skeleton. It lies in the courts Order XXXVII covers, on a bill of exchange, hundi or promissory note, or for a debt or liquidated sum payable under a written contract, an enactment or a guarantee. The plaint must say it is filed under Order XXXVII, that no relief outside the Order is claimed, and carry the words "(Under Order XXXVII of the Code of Civil Procedure, 1908)" below the suit number. The defendant cannot defend without leave of the court. DifAi drafts summary suits as a separate format.</p>
<h2>Plaint format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished plaint as a Word file and as a PDF. A plaint for a District Munsif, Subordinate Judge or District Court can be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. A suit filed on the original side of a High Court stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Describe the transaction in plain words. DifAi asks for what is missing, checks limitation and the account arithmetic, and never invents facts: a detail you have not given stays as a marked blank. Download the plaint in Word or PDF. See <a href="/plaint-drafting">plaint drafting</a>.</p>`,
    faq: [
      { q: 'Which provision governs the contents of a plaint?', a: 'Order VII Rule 1 of the Code of Civil Procedure, 1908. It lists the court, the parties, the facts of the cause of action and when it arose, jurisdiction, the relief, any set-off, and the valuation for jurisdiction and court fee.' },
      { q: 'Does a plaint need an affidavit?', a: 'Yes. Order VI Rule 15(4) CPC requires the person verifying a pleading to also file an affidavit in support of it.' },
      { q: 'What is the limitation for a suit to recover money lent?', a: 'Three years from the date the loan is made, under Article 19 of the Schedule to the Limitation Act, 1963. A written acknowledgement under Section 18 starts a fresh period.' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908, Section 26, Order VI Rule 15, Order VII Rule 1 and Order XXXVII (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
      { label: 'Limitation Act, 1963, Articles 14 and 19 and Section 18 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
      { label: 'Commercial Courts Act, 2015, Section 12A (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2156' },
    ],
    checkedAgainst: 'the Code of Civil Procedure, 1908, the Limitation Act, 1963 and the Commercial Courts Act, 2015',
    cta: 'Draft a plaint with DifAi',
  },
  {
    slug: 'written-statement-format',
    kind: 'format',
    crumb: 'Written statement format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Written Statement Format under CPC Order VIII | DifAi',
    description: `Written statement format under Order VIII CPC: preliminary objections, para-wise reply, pleas, verification. ${FREE}`,
    h1: 'Written statement format under Order VIII CPC',
    answer:
      "A written statement is the defendant's reply to a plaint, filed under Order VIII of the Code of Civil Procedure, 1908, within 30 days of service of summons. It contains the cause title, preliminary objections, a para-wise reply to every paragraph of the plaint, additional pleas, any set-off or counter-claim, the prayer to dismiss the suit, and a verification.",
    body: `
<h2>The format</h2>
<p>DifAi builds the written statement against the plaint: the reply on merits follows the plaint's own paragraph numbers, so no paragraph is left unanswered.</p>
<pre class="format">IN THE COURT OF THE [PRINCIPAL DISTRICT MUNSIF / SUBORDINATE JUDGE / DISTRICT JUDGE], [PLACE]

O.S. No. [__] of [Year]

[Name of the plaintiff]                              ... Plaintiff

-Vs-

[Name of the defendant]                              ... Defendant

WRITTEN STATEMENT FILED ON BEHALF OF THE [1st] DEFENDANT

MOST RESPECTFULLY SHOWETH:

PRELIMINARY OBJECTIONS:

1. The suit is not maintainable because [ground].
2. The suit is barred by limitation under Article [__] of the
   Schedule to the Limitation Act, 1963, because [reason].
3. This Court has no [territorial / pecuniary] jurisdiction
   because [reason].
4. The suit is undervalued and the court fee paid is not
   sufficient because [reason].
5. The suit is bad for non-joinder of [necessary party] /
   misjoinder of [party].
6. The plaint discloses no cause of action against this
   defendant because [reason].

ON MERITS:

Without prejudice to the preliminary objections, the defendant
replies to the plaint as follows:

1. The averments in para 1 of the plaint are [admitted / denied /
   not admitted for want of knowledge]. [Reply.]
2. The averments in para 2 of the plaint are [admitted / denied /
   not admitted for want of knowledge]. [Reply.]
[One reply for every paragraph of the plaint, in the plaint's
 numbering. Deny each fact specifically, not generally.]

ADDITIONAL PLEAS:

[n]. [The defendant's own version of the facts, with dates.]
[n]. [If filed after 30 days from service of summons: the cause
     of the delay, and a prayer to condone it and receive the
     written statement on file.]
[n]. [Set-off under Order VIII Rule 6 or counter-claim under
     Order VIII Rule 6A, if any, with its valuation and court fee.]

PRAYER

It is, therefore, prayed that this Hon'ble Court may be pleased to:
(a) dismiss the suit;
(b) award costs to the defendant; and
(c) pass such further or other orders as this Hon'ble Court may
    deem fit, and thus render justice.

                                                    DEFENDANT
Place: [Place]
Date:  [Date]                           Counsel for the Defendant

VERIFICATION

Verified at [place] on this [date] that the contents of the
preliminary objections, the reply on merits and the additional
pleas are true to my personal knowledge, save the averments on
law, which are true on legal advice received and believed to be
true, and the last para is the prayer to this Hon'ble Court.

                                                    DEFENDANT

LIST OF DOCUMENTS RELIED ON BY THE DEFENDANT
1. [Date]  [Description of the document]  [Original / Copy]

[The written statement is supported by an affidavit of the
 defendant.]</pre>
<h2>Parts of a written statement</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The same court, suit number and parties as the plaint. Say which defendant is filing.</td></tr>
<tr><td>Preliminary objections</td><td>Points of law: maintainability, limitation, jurisdiction, valuation and court fee, non-joinder or misjoinder, no cause of action, res judicata, or a bar under another statute.</td></tr>
<tr><td>Reply on merits</td><td>A reply to every plaint paragraph: admitted, denied, or not admitted for want of knowledge. Under Order VIII Rule 5, a fact not specifically denied is taken as admitted.</td></tr>
<tr><td>Additional pleas</td><td>The defendant's own case, and any new fact that would take the plaintiff by surprise, such as payment, release, fraud or limitation (Order VIII Rule 2).</td></tr>
<tr><td>Set-off or counter-claim</td><td>Optional. Set-off under Order VIII Rule 6, counter-claim under Order VIII Rule 6A, each valued and stamped.</td></tr>
<tr><td>Prayer</td><td>Dismissal of the suit with costs.</td></tr>
<tr><td>Verification and affidavit</td><td>Under Order VI Rule 15: which parts are true to knowledge and which on legal advice, with an affidavit in support.</td></tr>
<tr><td>Documents</td><td>A list of the documents the defendant relies on, filed with the written statement (Order VIII Rule 1A).</td></tr>
</table>
<h2>Time limit to file a written statement</h2>
<p>Order VIII Rule 1 CPC gives 30 days from service of summons. The court may allow up to 90 days for reasons recorded in writing. In a commercial suit the limit is 120 days, and the defendant loses the right to file after that. A late written statement should explain the delay. DifAi's <a href="/limitation-calculator">limitation calculator</a> tracks these deadlines.</p>
<h2>Written statement in a family court</h2>
<p>Under Section 10 of the Family Courts Act, 1984, the Code of Civil Procedure applies to suits and proceedings in a Family Court, except maintenance proceedings, which follow criminal procedure. So the respondent's reply to a matrimonial petition follows the same structure: preliminary objections, a para-wise reply to the petition, the respondent's own version, prayer and verification. The parties are styled petitioner and respondent, and the reply is often titled a counter statement.</p>
<h2>Written statement in a partition suit</h2>
<p>In a partition suit the reply usually turns on four points. Admit or deny the family tree and each party's share. Go through the schedule of properties item by item and say which are joint and which are self-acquired. Plead any earlier partition, oral or by deed, and any sale already made. A defendant who wants his own share divided may ask for it in the written statement, paying the court fee his State's law requires.</p>
<h2>Written statement format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished written statement as a Word file and as a PDF. For a District Munsif, Subordinate Judge, District Court or Family Court, it can be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. A written statement in a suit on the original side of a High Court stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Upload or describe the plaint and tell DifAi your client's version. It drafts a reply for every plaint paragraph, asks for what is missing and never invents facts: any detail you have not given stays as a marked blank. Download it in Word or PDF. See <a href="/plaint-drafting">civil pleadings in DifAi</a>.</p>`,
    faq: [
      { q: 'What is the time limit to file a written statement?', a: '30 days from service of summons under Order VIII Rule 1 CPC, extendable up to 90 days for reasons recorded in writing. In a commercial suit the outer limit is 120 days.' },
      { q: 'What happens if a plaint paragraph is not replied to?', a: 'Under Order VIII Rule 5 CPC, an allegation of fact that is not specifically denied, or stated to be not admitted, is taken as admitted, except against a person under disability.' },
      { q: 'Can a counter-claim be included in the written statement?', a: 'Yes. Order VIII Rule 6A CPC lets the defendant set up a counter-claim in the written statement. It is treated as a plaint and carries its own court fee.' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908, Order VI Rule 15 and Order VIII (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
      { label: 'Family Courts Act, 1984, Section 10 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1844' },
      { label: 'Commercial Courts Act, 2015 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2156' },
    ],
    checkedAgainst: 'the Code of Civil Procedure, 1908, the Family Courts Act, 1984 and the Commercial Courts Act, 2015',
    cta: 'Draft a written statement with DifAi',
  },
  {
    slug: 'writ-petition-format',
    kind: 'format',
    crumb: 'Writ petition format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Writ Petition Format under Article 226 | DifAi',
    description: `Writ petition format under Article 226: High Court cause title, facts, lettered grounds, prayer, affidavit. ${FREE}`,
    h1: 'Writ petition format under Article 226',
    answer:
      'A writ petition under Article 226 of the Constitution of India asks a High Court to issue a writ, order or direction against the State or a public authority. It contains the cause title, the parties, the facts, the impugned order, lettered grounds, an averment on alternative remedy, a declaration that no similar petition is filed, the prayer, and a supporting affidavit.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses, shown with the Madras High Court heading. For another High Court, use that Court's own heading and case type.</p>
<pre class="format">IN THE HIGH COURT OF JUDICATURE AT MADRAS
[(MADURAI BENCH), if filed at Madurai]
(SPECIAL ORIGINAL JURISDICTION)

W.P. No. ______ of [Year]

[Name of the petitioner], [parentage, age, occupation and
address]                                             ... Petitioner

-Vs-

1. [The State of ______, represented by its Secretary to
   Government, (Department), (Address)]
2. [The (authority that passed the order), (Address)]
3. [Private party, if any, named last]               ... Respondents

WRIT PETITION FILED UNDER ARTICLE 226 OF THE CONSTITUTION OF INDIA

MOST RESPECTFULLY SHOWETH:

1. The petitioner is [who the petitioner is and why the petitioner
   is affected], and has the locus standi to maintain this
   petition.

2. The respondents are [description of each]. The [1st and 2nd]
   respondents are authorities within the meaning of Article 12
   of the Constitution of India.

3. [Facts in date order, one event per paragraph.]

4. IMPUGNED ORDER: [Order No. ___ dated ___ passed by ___],
   a copy of which is annexed.

5. [Representation dated ___ made by the petitioner, and the
   reply, or that no reply was given.]

6. GROUNDS:
   A. [First ground.]
   B. [Second ground.]
   C. [Further grounds.]

7. ALTERNATIVE REMEDY: [There is no alternative remedy / the
   alternative remedy is not efficacious because ___.]

8. DELAY: [Only if the order is not recent: explanation of
   the time taken.]

9. The petitioner has not filed any other petition on the same
   cause of action before this Hon'ble Court or the Hon'ble
   Supreme Court.

10. INTERIM PRAYER: as set out in the accompanying application.

PRAYER

It is therefore prayed that this Hon'ble Court may be pleased to
issue a Writ of [Certiorari / Mandamus / Certiorarified Mandamus /
Prohibition / Quo Warranto], or any other appropriate writ, order
or direction, [calling for the records relating to Order No. ___
dated ___ on the file of the [__] respondent and quashing the same,
and consequently directing the respondents to ___], and pass such
further or other orders as this Hon'ble Court may deem fit, and
thus render justice.

                                                    PETITIONER
Place: [Place]
Date:  [Date]                         Counsel for the Petitioner

VERIFICATION

Verified at [place] on this [date] that the contents of paras 1 to
[__] are true to my knowledge and the last para is the humble prayer
to this Hon'ble Court. It is further declared that no other
petition on the same cause of action has been filed by the
petitioner before this Hon'ble Court or the Hon'ble Supreme Court
of India.

                                                    PETITIONER

MEMO OF PARTIES
[Full description of the petitioner and each respondent.]

AFFIDAVIT FILED IN SUPPORT OF THE WRIT PETITION

I, [Name of the petitioner], [parentage, age and address], do
hereby solemnly affirm and sincerely state as follows:

1. I am the petitioner herein and am well acquainted with the
   facts of the case. I am competent to swear to this affidavit.
2. The facts and grounds stated in paras 1 to [__] of the writ
   petition are true to my knowledge, information and belief,
   and I adopt them as part of this affidavit.
3. I have not filed any other petition on the same cause of
   action before this Hon'ble Court or the Hon'ble Supreme Court
   of India.
4. I pray that this Hon'ble Court may be pleased to grant the
   relief prayed for in the writ petition.

Solemnly affirmed at [place] on this [date]
and signed [his / her] name in my presence.          DEPONENT

BEFORE ME,
[ADVOCATE / NOTARY PUBLIC]</pre>
<h2>Parts of a writ petition</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The High Court, its jurisdiction side and bench, the case type and the parties. Authorities come first, private parties last.</td></tr>
<tr><td>Locus standi</td><td>Who the petitioner is and how the action affects the petitioner.</td></tr>
<tr><td>Respondents</td><td>At least one State authority or instrumentality under Article 12, or a body performing a public function.</td></tr>
<tr><td>Facts and impugned order</td><td>Events in date order. Identify the order by number and date, and annex it.</td></tr>
<tr><td>Grounds</td><td>Lettered A, B, C, each a separate legal reason the action is wrong.</td></tr>
<tr><td>Alternative remedy and delay</td><td>Why no appeal or other statutory remedy is available or adequate, and why any delay should be excused.</td></tr>
<tr><td>No similar petition</td><td>A declaration that no other petition on the same cause of action is filed in the High Court or the Supreme Court.</td></tr>
<tr><td>Prayer</td><td>The specific writ and the exact order sought. Interim relief goes in a separate application.</td></tr>
<tr><td>Verification and affidavit</td><td>The petitioner verifies the petition and swears an affidavit in support.</td></tr>
</table>
<h2>Which writ to ask for</h2>
<table>
<tr><th>Writ</th><th>Used when</th></tr>
<tr><td>Habeas corpus</td><td>A person is held in unlawful detention.</td></tr>
<tr><td>Mandamus</td><td>An authority fails to perform a public duty. Plead the legal right, the duty, and your demand and its refusal.</td></tr>
<tr><td>Certiorari</td><td>To quash an order passed by a body acting judicially or quasi-judicially, without jurisdiction or in breach of law.</td></tr>
<tr><td>Prohibition</td><td>To stop a lower court or tribunal from acting without jurisdiction.</td></tr>
<tr><td>Quo warranto</td><td>A person holds a public office without legal authority.</td></tr>
</table>
<h2>Writ petition format for the Madras High Court</h2>
<p>The heading is "IN THE HIGH COURT OF JUDICATURE AT MADRAS", with "(SPECIAL ORIGINAL JURISDICTION)" below it, and "(MADURAI BENCH)" added for a case filed at Madurai. A writ petition is numbered W.P. No. ___ of [year], and a habeas corpus petition H.C.P. No. ___ of [year]. Article 226(2) lets a High Court hear a petition where the cause of action arises wholly or partly within its territory, even if the authority sits outside it.</p>
<h2>Writ petition format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished writ petition as a Word file and as a PDF. A writ petition is a High Court document, so it stays in English. Translation into the 11 Indian languages DifAi supports is for district-court and other non-High-Court documents only.</p>
<h2>Draft it in DifAi</h2>
<p>Describe what the authority did and what your client wants. DifAi checks that the writ matches the relief, asks for what is missing, such as the order number and date or the alternative-remedy point, and never invents facts: any detail you have not given stays as a marked blank. Download it in Word or PDF, then track the case through <a href="/ecourts-case-status">eCourts case status</a>. See <a href="/legal-drafting-software-india">legal drafting software</a>.</p>`,
    faq: [
      { q: 'Under which article is a writ petition filed in a High Court?', a: 'Article 226 of the Constitution of India. It lets a High Court issue directions, orders or writs, including habeas corpus, mandamus, prohibition, quo warranto and certiorari, to enforce fundamental rights and for any other purpose.' },
      { q: 'Can a writ petition be filed against a private person?', a: 'Generally not alone. A writ lies against the State or an authority under Article 12, or a body performing a public function, so at least one such respondent must be named.' },
      { q: 'Can a writ petition be drafted in Tamil?', a: "No. A writ petition is a High Court document and DifAi drafts it in English. DifAi's translation into Indian languages is for district-court documents only." },
    ],
    sources: [
      { label: 'Constitution of India, Articles 12 and 226 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/15240' },
    ],
    checkedAgainst: 'the Constitution of India, Articles 12, 32 and 226',
    cta: 'Draft a writ petition with DifAi',
  },
  {
    slug: 'vakalatnama-format',
    kind: 'format',
    crumb: 'Vakalatnama format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Vakalatnama Format: Civil, Criminal, High Court | DifAi',
    description: `Vakalatnama format for civil, criminal and High Court cases: appointment, powers, certificate, acceptance. ${FREE}`,
    h1: 'Vakalatnama format for civil and criminal courts',
    answer:
      'A vakalatnama is the written authority by which a party appoints an advocate to appear and act in a case. In civil courts it is filed under Order III Rule 4 of the Code of Civil Procedure, 1908. It names the court, case and parties, the advocate appointed and the powers given, and carries the client signature, a certificate, and the advocate acceptance with enrolment number.',
    body: `
<h2>The format</h2>
<p>This is the civil form DifAi uses for a District Munsif, Subordinate Judge or District Court in Tamil Nadu. The criminal and Small Causes forms differ as shown below.</p>
<pre class="format">IN THE COURT OF THE [NAME OF THE COURT], [PLACE]

[O.S. / O.P. / I.A. / E.P.] No. ______ of [Year]

[Name of the client]                       ... Plaintiff / Petitioner

Versus

[Name of the opposite party]               ... Defendant / Respondent

VAKALAT

I/We, [Name of the client], the [Plaintiff / Petitioner / Defendant /
Respondent] above-named, appoint and retain [Name(s) of the
advocate(s)] to appear for me/us in the above [suit / petition] and
to conduct, prosecute or defend it and every proceeding in it,
including interlocutory applications, execution of any decree or
order passed in it, and appeals, until all decrees and orders are
fully satisfied or adjusted. I/We also authorise the advocate(s) to
obtain the return of documents, to draw any money payable to me/us
in the matter, and to depute another advocate to act for them.

Dated at [Place] this [__] day of [Month] [Year].

                                   [Signature of the client]

I certify that the contents of this vakalat were read out and
explained in my presence to the executant, who appeared perfectly
to understand them and signed in my presence.

                                                    Advocate

ACCEPTED. The address for service of the said advocate is:
[Office address of the advocate]

[Name of the advocate]
Enrolment No. [__/____]  Mobile [__________]  Email [__________]
Advocate for the [Plaintiff / Petitioner / Defendant / Respondent]

[Advocates' Welfare Fund stamp, where the State requires one]

--- Backing sheet ---
IN THE COURT OF THE [NAME OF THE COURT], [PLACE]
[Case type] No. ______ of [Year]
[Client]  Versus  [Opposite party]
VAKALAT
[Name of the advocate], Advocate for the [party]</pre>
<h2>Parts of a vakalatnama</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The court, the case number (blank for a fresh case) and the parties with their roles.</td></tr>
<tr><td>Appointment</td><td>Who appoints whom, in which case. Name every advocate being appointed.</td></tr>
<tr><td>Powers</td><td>What the advocate may do: appear, plead, file, accept service of notices, take back documents, draw money, act in execution and appeals, depute another advocate.</td></tr>
<tr><td>Fee clause</td><td>Only in forms that carry one, such as the Court of Small Causes form: the fee agreed and a declaration that there is no counter-agreement.</td></tr>
<tr><td>Client signature</td><td>Signature or thumb impression of every client, with place and date.</td></tr>
<tr><td>Certificate</td><td>The advocate certifies that the contents were read out or read over and explained to the client.</td></tr>
<tr><td>Acceptance</td><td>The advocate's acceptance, address for service, Bar Council enrolment number and contact details.</td></tr>
<tr><td>Backing sheet</td><td>The court, case number, parties and the advocate's name on the outer sheet.</td></tr>
</table>
<h2>Vakalatnama for a district court in Tamil Nadu</h2>
<ul>
<li><strong>Civil courts:</strong> the form above, titled VAKALAT, with "Dated at", a read-out certificate and the ACCEPTED address for service.</li>
<li><strong>Criminal courts:</strong> titled VAKALATNAMA. The client is the petitioner, accused or complainant. The advocate is appointed to appear and plead, and to accept service of notices until disposal of the case. The certificate says the contents were read over and explained in the State language, and a details block records the advocate's enrolment number and the client's name, ID number, mobile and address.</li>
<li><strong>Court of Small Causes, Chennai:</strong> titled VAKALAT, with a clause stating the fee and a declaration by both client and advocate that no counter-agreement on fees has been made.</li>
</ul>
<p>Affix the Advocates' Welfare Fund stamp where the State's welfare fund law requires one.</p>
<h2>Vakalatnama in criminal cases</h2>
<p>The Code of Civil Procedure does not govern criminal courts. An accused has the right to be defended by an advocate of choice under Section 340 of the Bharatiya Nagarik Suraksha Sanhita, 2023 (old Section 303 CrPC), and the vakalatnama follows the criminal court's form. Use it for bail applications, discharge, quash petitions and trials.</p>
<h2>Vakalatnama for the High Court</h2>
<p>A High Court vakalatnama has the same parts, with the High Court's heading and its case type, such as W.P., C.R.P. or Crl.O.P. Follow the High Court's own rules and form for any extra details it requires. Where an advocate is already on record, a fresh vakalat by a new advocate usually needs the earlier advocate's no-objection or the court's leave, because under Order III Rule 4(2) an appointment continues until it is ended with the court's leave.</p>
<h2>Vakalatnama format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished vakalatnama as a Word file and as a PDF. A vakalatnama for a district or other non-High-Court court can be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. A High Court vakalatnama stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Tell DifAi the court, the case and the client. It picks the civil, criminal or Small Causes form, asks for what is missing, such as the enrolment number, and never invents facts: any detail you have not given stays as a marked blank. Download it in Word or PDF, and track the case in your <a href="/case-management-software-for-advocates">case management</a> list.</p>`,
    faq: [
      { q: 'Which provision governs a vakalatnama in a civil case?', a: 'Order III Rule 4 of the Code of Civil Procedure, 1908. The appointment must be in writing, signed by the party, and filed in court.' },
      { q: 'How long does a vakalatnama remain valid?', a: 'Under Order III Rule 4(2) CPC it continues until it is ended with the leave of the court, until the client or advocate dies, or until all proceedings in the suit end for that client.' },
      { q: 'Can a vakalatnama be in Tamil?', a: 'For a district court in Tamil Nadu, DifAi can give the vakalatnama in Tamil. A High Court vakalatnama is drafted in English.' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908, Order III Rule 4 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023, Section 340 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
    ],
    checkedAgainst: 'the Code of Civil Procedure, 1908, Order III Rule 4, and the Bharatiya Nagarik Suraksha Sanhita, 2023, Section 340',
    cta: 'Draft a vakalatnama with DifAi',
  },
  {
    slug: 'affidavit-format',
    kind: 'format',
    crumb: 'Affidavit format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Affidavit Format for Court, with Verification | DifAi',
    description: `Affidavit format for an Indian court: deponent details, numbered facts, prayer, verification, attestation. ${FREE}`,
    h1: 'Affidavit format for court',
    answer:
      'An affidavit is a written statement of facts sworn or affirmed before an authorised person. In civil courts, Order XIX of the Code of Civil Procedure, 1908 lets facts be proved by affidavit, and Section 139 says who may administer the oath. It contains the cause title, the deponent details, numbered facts, the prayer, a verification and the attestation.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses for an affidavit filed in a pending suit or petition, such as one in support of an interlocutory application.</p>
<pre class="format">IN THE COURT OF THE [NAME OF THE COURT], [PLACE]

[I.A. No. ______ of [Year] in] O.S. No. [__] of [Year]

[Name of the plaintiff / petitioner]   ... Plaintiff / Petitioner

-Vs-

[Name of the defendant / respondent]   ... Defendant / Respondent

AFFIDAVIT OF [NAME OF THE DEPONENT], [SON / DAUGHTER / WIFE] OF
[NAME], AGED ABOUT [__] YEARS, RESIDING AT [ADDRESS]

I, [Name of the deponent], the deponent above-named, do hereby
solemnly affirm and sincerely state as follows:

1. I am the [plaintiff / petitioner / defendant] in the above
   [suit / petition] and am well acquainted with the facts of the
   case.
   [For a company or firm: I am the (designation) of (entity) and
   am authorised to swear this affidavit by (board resolution /
   power of attorney) dated (date).]
   [For a person who is not a party: My knowledge of these facts
   comes from (source).]

2. [First fact.]

3. [Next fact. One fact per paragraph, in date order.]

4. [A true copy of (document) dated (date) is annexed as
   Annexure (__).]

5. It is therefore prayed that this Hon'ble Court may be pleased
   to [relief sought], and pass such further or other orders as
   this Hon'ble Court may deem fit.

                                                    DEPONENT

VERIFICATION

I, [Name of the deponent], do hereby verify on this [date] at
[place] that the contents of the above affidavit are true and
correct to my knowledge and information, and that nothing material
has been concealed.

                                                    DEPONENT

Solemnly affirmed at [place]         )
on this [date] and signed            )
[his / her] name in my presence.     )          DEPONENT

BEFORE ME

[Advocate / Notary Public / Oath Commissioner]</pre>
<h2>Parts of an affidavit</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The court, the application and main case numbers, and the parties. A standalone affidavit for an authority has no cause title.</td></tr>
<tr><td>Deponent details</td><td>Name, parentage, age, occupation and address of the person swearing.</td></tr>
<tr><td>Competence</td><td>Para 1: who the deponent is and why they know the facts. A company deponent states the authority to swear; a non-party states the source of knowledge.</td></tr>
<tr><td>Facts</td><td>Numbered paragraphs, one fact each. Order XIX Rule 3 confines an affidavit to facts within the deponent's own knowledge, except in interlocutory applications, where belief may be stated with its grounds.</td></tr>
<tr><td>Annexures</td><td>Each document relied on, marked and referred to in the paragraph that relies on it.</td></tr>
<tr><td>Prayer</td><td>The order sought from the court. A pure proof-of-facts affidavit may have none.</td></tr>
<tr><td>Verification</td><td>That the contents are true to knowledge and information and nothing material is concealed, with place and date.</td></tr>
<tr><td>Attestation</td><td>Sworn or affirmed before an advocate, notary or oath commissioner, who signs under "BEFORE ME".</td></tr>
</table>
<h2>The verification clause</h2>
<p>The verification is the deponent's statement, at the foot, that the contents are true. Separate what is from personal knowledge and what is from information or records, and name the source. A plaint or written statement carries its own verification under Order VI Rule 15 CPC, and Rule 15(4) adds a supporting affidavit. A false statement in an affidavit can be prosecuted as false evidence.</p>
<h2>Affidavit for name change and other purposes</h2>
<p>Affidavits are also sworn for use outside a pending case: a name change, correction of a name or date of birth in a record, or before a Tahsildar, Sub-Registrar or bank. These have no cause title and are addressed to the authority. DifAi drafts these on request from the facts you give.</p>
<h2>Affidavit format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished affidavit as a Word file and as a PDF. An affidavit for a district court or a non-court authority can be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. An affidavit filed in a High Court or the Supreme Court stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Describe the facts and the case the affidavit is for. DifAi numbers the paragraphs, asks for what is missing, such as the deponent's age or the authority to swear, and never invents facts: any detail you have not given stays as a marked blank. Download it in Word or PDF. See <a href="/legal-drafting-software-india">legal drafting software</a> and <a href="/plaint-drafting">plaint drafting</a>.</p>`,
    faq: [
      { q: 'Who can attest an affidavit for court?', a: 'Under Section 139 CPC, an oath on an affidavit may be administered by a court or magistrate, a notary, or an officer or other person the High Court or another empowered court appoints, such as an oath commissioner.' },
      { q: 'Can an affidavit state facts on belief?', a: 'Only in interlocutory applications. Order XIX Rule 3 CPC allows statements of belief there if the grounds for the belief are stated. Otherwise an affidavit is confined to facts the deponent knows.' },
      { q: 'Does DifAi draft a name change affidavit?', a: 'Yes, on request. Give the old and new names, the reason and where it will be used, and DifAi drafts it with any missing detail left as a marked blank.' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908, Section 139, Order VI Rule 15 and Order XIX (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
      { label: 'Oaths Act, 1969 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1643' },
    ],
    checkedAgainst: 'the Code of Civil Procedure, 1908 and the Oaths Act, 1969',
    cta: 'Draft an affidavit with DifAi',
  },
  {
    slug: 'compare',
    kind: 'compare',
    crumb: 'Compare',
    updated: '2026-11-30',
    title: 'Legal Software for Advocates in India Compared | DifAi',
    description: `DifAi, Lawgger, Provakil and ChatGPT compared on drafting, eCourts tracking, research and price, with sources. ${FREE}`,
    h1: 'Legal software for Indian advocates: how the options compare',
    answer:
      'No single legal software is best for every Indian advocate. DifAi suits advocates who mainly draft and track District Court and High Court cases. Lawgger adds judgment research and Supreme Court tracking. Provakil serves in-house legal teams and larger firms. ChatGPT is a general writing assistant. The table compares them on facts from each public site.',
    body: `
<h2>The options at a glance</h2>
<table>
<tr><th>Product</th><th>Made for</th><th>Drafting</th><th>Case tracking</th><th>Judgment research</th><th>Starting price</th></tr>
<tr><td>DifAi</td><td>Advocates, chambers and law firms</td><td>84 Indian court formats, plus any other document on request</td><td>District Courts and High Courts, from eCourts by CNR</td><td>Not offered</td><td>${inr(V5.advocate.monthly)} + GST a month</td></tr>
<tr><td>Lawgger</td><td>Indian advocates</td><td>3,500+ Indian formats across 61 categories</td><td>Around 700 district courts, the Supreme Court, all 25 High Courts and tribunals</td><td>Supreme Court and all 25 High Courts</td><td>₹1,999 a month (GST treatment not stated)</td></tr>
<tr><td>Provakil</td><td>In-house legal teams, banks and NBFCs, advocates and law firms</td><td>Contract drafting and editing in Word or Google Docs</td><td>19,000+ courts, tribunals and forums</td><td>Not stated on its site</td><td>Not published; demo on request</td></tr>
<tr><td>ChatGPT</td><td>Anyone; a general AI assistant</td><td>Writes text from your prompt; no built-in court formats</td><td>Not a feature</td><td>General answers; OpenAI warns citations can be fabricated</td><td>Go plan ₹399 a month, GST included</td></tr>
</table>
<h2>When to choose which</h2>
<ul>
<li><strong>DifAi</strong> when most of your day is drafting notices, plaints, bail and writ petitions and following District Court and High Court cases.</li>
<li><strong>Lawgger</strong> when you want judgment research and Supreme Court and tribunal tracking in the same app.</li>
<li><strong>Provakil</strong> when you run a large legal team that needs contract lifecycle management, integrations or its own servers.</li>
<li><strong>ChatGPT</strong> when you need general writing help and will check the format, facts and citations yourself.</li>
</ul>
<h2>Detailed comparisons</h2>
<ul>
<li><a href="/difai-vs-lawgger">DifAi vs Lawgger</a></li>
<li><a href="/difai-vs-provakil">DifAi vs Provakil</a></li>
<li><a href="/chatgpt-for-legal-drafting">ChatGPT for legal drafting</a></li>
</ul>
<h2>How we compare</h2>
<p>Facts about other products come only from their own public pages, linked under Sources, with the date we checked them. We list what each one does, including where another product does more than DifAi. More products will be added once we have checked them the same way. See also <a href="/why-difai">why advocates choose DifAi</a>.</p>`,
    faq: [
      { q: 'Which legal software is cheapest for an Indian advocate?', a: `On 30 November 2026: DifAi from ${inr(V5.advocate.monthly)} + GST a month; Lawgger from ₹1,999 a month; Provakil does not publish prices. ChatGPT Go is ₹399 a month with GST, but it is a general assistant, not legal software.` },
      { q: 'Which one tracks Supreme Court cases?', a: 'Lawgger and Provakil say they track the Supreme Court. DifAi tracks District Court and High Court cases; Supreme Court hearing dates can be added to the DifAi diary by hand.' },
      { q: 'Which one has judgment research?', a: 'Lawgger lists judgment research. DifAi does not offer it today.' },
    ],
    sources: [
      { label: 'Lawgger pricing (lawgger.com)', url: 'https://lawgger.com/pricing/' },
      { label: 'Lawgger case status (lawgger.com)', url: 'https://lawgger.com/case-status/' },
      { label: 'Lawgger drafting (lawgger.com)', url: 'https://lawgger.com/drafting/' },
      { label: 'Provakil case updates (provakil.com)', url: 'https://www.provakil.com/legal-case-management/case-updates' },
      { label: 'Provakil home page (provakil.com)', url: 'https://www.provakil.com/' },
      { label: 'ChatGPT Go price in India (help.openai.com)', url: 'https://help.openai.com/en/articles/6825453-chatgpt-release-notes' },
      { label: 'Does ChatGPT tell the truth? (help.openai.com)', url: 'https://help.openai.com/en/articles/8313428-does-chatgpt-tell-the-truth' },
      { label: 'DifAi plans and pricing', url: 'https://difai.sirahdigital.in/pricing' },
    ],
    cta: 'Try drafting your next matter in DifAi',
  },
  {
    slug: 'difai-vs-lawgger',
    kind: 'compare',
    crumb: 'DifAi vs Lawgger',
    updated: '2026-11-30',
    title: 'Lawgger Alternative: DifAi vs Lawgger Compared',
    description: `DifAi and Lawgger side by side: drafting, eCourts tracking, research, languages and price, from each public site. ${FREE}`,
    h1: 'DifAi vs Lawgger: how the two compare',
    answer: `DifAi and Lawgger are both software for Indian advocates. DifAi focuses on drafting in 84 Indian court formats and eCourts tracking for District Courts and High Courts, from ${inr(V5.advocate.monthly)} + GST a month. Lawgger adds judgment research, Supreme Court and tribunal tracking and 3,500+ templates, from ₹1,999 a month. Choose by the work you do most.`,
    body: `
<h2>Side by side</h2>
<table>
<tr><th>What you need</th><th>DifAi</th><th>Lawgger</th></tr>
<tr><td>Drafting</td><td>AI drafts in 84 built-in Indian court formats, plus any other document on request. Facts you did not give stay as marked blanks.</td><td>Describe the document in a sentence; it builds an intake form and writes the draft section by section. 3,500+ Indian formats across 61 categories.</td></tr>
<tr><td>File formats</td><td>Word and PDF download</td><td>Export-ready drafts; PDF and DOCX conversion</td></tr>
<tr><td>Indian languages</td><td>District-court drafts translated into 11 Indian languages; High Court documents stay in English</td><td>Ten Indian languages, described for its AI and research features</td></tr>
<tr><td>Case tracking</td><td>District Court and High Court cases from eCourts by CNR, synced twice a day</td><td>Around 700 district courts, the Supreme Court, all 25 High Courts and tribunals</td></tr>
<tr><td>Hearing alerts</td><td>Reminders on your phone and a 7 AM brief of the day's hearings</td><td>Next date pushed to your phone; WhatsApp listing alerts and order digests (WhatsApp on the Counsel plan)</td></tr>
<tr><td>Judgment research</td><td>Not offered</td><td>2.07 crore judgments of the Supreme Court and all 25 High Courts</td></tr>
<tr><td>Client billing</td><td>Invoices with GST</td><td>GST invoices with UPI and bank details</td></tr>
<tr><td>Team</td><td>${plans[1].name} plan ${plans[1].seats} seats, ${plans[2].name} plan ${plans[2].seats} seats; Munshi seat for clerks ${inr(V5.munshi.monthly)} + GST a month</td><td>Clerk logins with roles; Chambers plan priced per seat</td></tr>
<tr><td>Data</td><td>Documents encrypted; data stored in India</td><td>Encrypted in transit and at rest (AES-256); storage location not stated on its site</td></tr>
<tr><td>Monthly price</td><td>${inr(V5.advocate.monthly)} + GST a month (${V5.advocate.name})</td><td>₹1,999 a month (Advocate); its site does not say whether GST is extra</td></tr>
<tr><td>Yearly price</td><td>${inr(V5.advocate.yearly)} + GST a year (${V5.advocate.name})</td><td>₹19,999 a year (Counsel)</td></tr>
<tr><td>Before you pay</td><td>Paid plans; no trial</td><td>14-day free trial, no card</td></tr>
</table>
<h2>When to choose Lawgger</h2>
<ul>
<li>You want judgment research in the same app as your cases.</li>
<li>You need Supreme Court and tribunal cases tracked automatically.</li>
<li>You want to try the software for 14 days before paying.</li>
<li>You prefer a very large template library to pick from.</li>
</ul>
<h2>When to choose DifAi</h2>
<ul>
<li>Most of your work is drafting notices, plaints, bail and writ petitions and following District Court and High Court cases.</li>
<li>You want a lower monthly price: ${inr(V5.advocate.monthly)} + GST.</li>
<li>You want district-court drafts translated into Tamil, Hindi, Telugu, Kannada and 7 more languages.</li>
<li>You want clerks on low-cost Munshi seats and your data stored in India.</li>
</ul>
<p>More on DifAi: <a href="/legal-drafting-software-india">legal drafting software</a> and <a href="/case-management-software-for-advocates">case management for advocates</a>.</p>`,
    faq: [
      { q: 'Is DifAi cheaper than Lawgger?', a: `DifAi's ${V5.advocate.name} plan is ${inr(V5.advocate.monthly)} + GST a month. Lawgger lists its Advocate plan at ₹1,999 a month and does not say whether GST is extra (checked 30 November 2026).` },
      { q: 'Does DifAi have judgment research like Lawgger?', a: 'No. DifAi does not offer judgment research today. Lawgger lists it.' },
      { q: 'Does DifAi track Supreme Court cases?', a: 'Not automatically. DifAi tracks District Court and High Court cases from eCourts; you can add Supreme Court hearing dates to the diary yourself.' },
    ],
    sources: [
      { label: 'Lawgger pricing (lawgger.com/pricing)', url: 'https://lawgger.com/pricing/' },
      { label: 'Lawgger drafting (lawgger.com/drafting)', url: 'https://lawgger.com/drafting/' },
      { label: 'Lawgger case status (lawgger.com/case-status)', url: 'https://lawgger.com/case-status/' },
      { label: 'Lawgger case management (lawgger.com)', url: 'https://lawgger.com/case-management-software-for-advocates/' },
      { label: 'Lawgger home page: judgment research', url: 'https://lawgger.com/' },
      { label: 'Lawgger AI: languages (lawgger.com/ai)', url: 'https://lawgger.com/ai/' },
      { label: 'Lawgger practice: billing (lawgger.com/practice)', url: 'https://lawgger.com/practice/' },
      { label: 'Lawgger trust: security (lawgger.com/trust)', url: 'https://lawgger.com/trust/' },
      { label: 'Lawgger on Google Play', url: 'https://play.google.com/store/apps/details?id=com.lawgger.app' },
      { label: 'DifAi plans and pricing', url: 'https://difai.sirahdigital.in/pricing' },
    ],
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'difai-vs-provakil',
    kind: 'compare',
    crumb: 'DifAi vs Provakil',
    updated: '2026-11-30',
    title: 'Provakil Alternative: DifAi vs Provakil Compared',
    description: `DifAi and Provakil side by side: drafting, court tracking, alerts, contracts and price, from each public site. ${FREE}`,
    h1: 'DifAi vs Provakil: how the two compare',
    answer: `DifAi and Provakil serve different buyers. DifAi is for advocates and chambers who draft pleadings in Indian court formats and track District Court and High Court cases, with published plans from ${inr(V5.advocate.monthly)} + GST a month. Provakil serves in-house legal teams, banks and law firms with litigation, contract and collections management across 19,000+ courts and forums, priced on request.`,
    body: `
<h2>Side by side</h2>
<table>
<tr><th>What you need</th><th>DifAi</th><th>Provakil</th></tr>
<tr><td>Made for</td><td>Advocates, chambers and law firms</td><td>In-house legal teams, banks and NBFCs, advocates and law firms</td></tr>
<tr><td>Drafting</td><td>AI drafts notices, plaints, bail and writ petitions and deeds in 84 Indian court formats, plus any other document on request</td><td>Contract drafting with language suggestions, edited in MS Word or Google Docs; drafting of pleadings is not described on its site</td></tr>
<tr><td>Court tracking</td><td>District Court and High Court cases from eCourts by CNR, synced twice a day</td><td>19,000+ courts and tribunals: Supreme Court, High Courts, District Courts, tribunals and consumer, tax and RERA forums</td></tr>
<tr><td>Alerts</td><td>Reminders on your phone and a 7 AM brief of the day's hearings</td><td>Web dashboard, mobile app, email and WhatsApp</td></tr>
<tr><td>Contracts</td><td>Contract review, clause by clause</td><td>Contract lifecycle management: drafting, approvals, e-signing and obligation tracking</td></tr>
<tr><td>Billing</td><td>Invoices with GST</td><td>Time tracking and branded invoices</td></tr>
<tr><td>Languages</td><td>District-court drafts translated into 11 Indian languages</td><td>Not stated for drafting</td></tr>
<tr><td>Security</td><td>Documents encrypted; data stored in India</td><td>ISO/IEC 27001:2013 certified; cloud or in-house servers</td></tr>
<tr><td>Price</td><td>Published: ${inr(V5.advocate.monthly)} + GST a month; sign up online</td><td>Not published on its site; book a demo</td></tr>
</table>
<h2>When to choose Provakil</h2>
<ul>
<li>You run an in-house legal team, a bank or a large firm with many matters.</li>
<li>You need Supreme Court, tribunal and consumer, tax or RERA forum cases tracked.</li>
<li>You need contract lifecycle management with approvals and e-signing.</li>
<li>You need an ISO 27001 certified vendor, integrations such as SAP or Salesforce, or software on your own servers.</li>
</ul>
<h2>When to choose DifAi</h2>
<ul>
<li>You are a solo advocate or a small chamber and draft pleadings and notices every day.</li>
<li>You want a published price and to start the same day, without a sales call.</li>
<li>You want district-court drafts translated into Tamil, Hindi and 9 more Indian languages.</li>
<li>Your cases are in District Courts and High Courts.</li>
</ul>
<p>More on DifAi: <a href="/ai-for-advocates-india">AI for advocates in India</a> and <a href="/pricing">plans and pricing</a>.</p>`,
    faq: [
      { q: 'Does Provakil publish its prices?', a: 'Not on its website when we checked on 30 November 2026. It offers a demo on request.' },
      { q: 'Does DifAi do contract lifecycle management?', a: 'No. DifAi reviews contracts clause by clause and drafts documents, but it has no contract approval or e-signing workflow.' },
      { q: 'Can a solo advocate use Provakil?', a: 'Provakil says its practice management is designed for individual advocates as well as law firms.' },
    ],
    sources: [
      { label: 'Provakil home page (provakil.com)', url: 'https://www.provakil.com/' },
      { label: 'Provakil case updates', url: 'https://www.provakil.com/legal-case-management/case-updates' },
      { label: 'Provakil contract editor', url: 'https://www.provakil.com/ai-contract-lifecycle-management/editor' },
      { label: 'Provakil digital case workspace', url: 'https://www.provakil.com/legal-case-management/digital-case-workspace' },
      { label: 'Provakil practice management', url: 'https://www.provakil.com/legal-practice-management' },
      { label: 'Provakil about us', url: 'https://www.provakil.com/about-us' },
      { label: 'Provakil request a demo', url: 'https://www.provakil.com/request-demo' },
      { label: 'DifAi plans and pricing', url: 'https://difai.sirahdigital.in/pricing' },
    ],
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'chatgpt-for-legal-drafting',
    kind: 'compare',
    crumb: 'ChatGPT for legal drafting',
    updated: '2026-11-30',
    title: 'ChatGPT for Legal Drafting in India vs DifAi',
    description: `What ChatGPT can and cannot do for an advocate's drafts, from OpenAI's own pages, and where DifAi fits in. ${FREE}`,
    h1: 'ChatGPT for legal drafting: what it does well and where DifAi fits',
    answer:
      'ChatGPT can write, summarise and rewrite legal text and reads Word and PDF files. OpenAI\'s own terms say its output may not always be accurate and should not replace professional advice. DifAi is built for Indian advocates: it drafts in 84 Indian court formats, leaves missing facts as marked blanks, and tracks your eCourts cases.',
    body: `
<h2>ChatGPT and DifAi side by side</h2>
<table>
<tr><th>What you need</th><th>DifAi</th><th>ChatGPT</th></tr>
<tr><td>Made for</td><td>Indian advocates and law firms</td><td>Anyone; a general AI assistant</td></tr>
<tr><td>Court formats</td><td>84 built-in Indian court formats, plus any other document on request</td><td>You describe the format in your prompt</td></tr>
<tr><td>Missing facts</td><td>Facts you did not give stay as marked blanks</td><td>OpenAI's help pages warn it can produce fabricated quotes, citations or references</td></tr>
<tr><td>Your own files</td><td>Open your Word or PDF document and edit it in DifAi</td><td>Reads DOCX and PDF uploads</td></tr>
<tr><td>Case tracking</td><td>District Court and High Court cases from eCourts by CNR, with hearing reminders</td><td>Not a feature</td></tr>
<tr><td>Your data</td><td>Stored in India on every plan</td><td>Free, Go, Plus and Pro: may be used to train models unless you turn it off; storage in India only on Enterprise and Edu</td></tr>
<tr><td>Price</td><td>${inr(V5.advocate.monthly)} + GST a month</td><td>Go ₹399 a month, GST included; Plus $20 a month</td></tr>
</table>
<h2>When to use ChatGPT</h2>
<ul>
<li>General questions and first ideas for an argument.</li>
<li>Rewording a paragraph or summarising a long document you are allowed to upload.</li>
<li>A quick letter where court format does not matter.</li>
</ul>
<h2>When to choose DifAi</h2>
<ul>
<li>You need a court-ready draft in Indian format, with the cause title, verification and prayer in place.</li>
<li>You want gaps marked as blanks so nothing unchecked goes out under your name.</li>
<li>You want your drafts and your eCourts cases in one app, with data stored in India.</li>
</ul>
<h2>If you use ChatGPT for drafts</h2>
<ol>
<li>Check every section number and citation against the bare Act on India Code.</li>
<li>Before pasting client details on a personal plan, turn off "Improve the model for everyone" in Settings, Data controls.</li>
<li>Remove names and phone numbers you do not need for the draft.</li>
</ol>
<p>See also <a href="/legal-notice-drafting">legal notice drafting</a> and <a href="/why-difai">why advocates choose DifAi</a>.</p>`,
    faq: [
      { q: 'Can ChatGPT draft a legal notice for India?', a: 'It can write one if you give it the facts and the format. Check the sections, dates and amounts yourself: OpenAI says its output may not always be accurate.' },
      { q: 'Is it safe to put client details into ChatGPT?', a: 'On Free, Go, Plus and Pro, OpenAI may use your content to train its models unless you opt out in Data controls. OpenAI says it does not train on Business and Enterprise data by default.' },
      { q: 'Can DifAi work on a draft I already have?', a: 'Yes. Open your own Word or PDF document in DifAi and edit it there.' },
    ],
    sources: [
      { label: 'OpenAI Terms of Use', url: 'https://openai.com/policies/terms-of-use/' },
      { label: 'Does ChatGPT tell the truth? (help.openai.com)', url: 'https://help.openai.com/en/articles/8313428-does-chatgpt-tell-the-truth' },
      { label: 'How your data is used to improve model performance (help.openai.com)', url: 'https://help.openai.com/en/articles/5722486-how-your-data-is-used-to-improve-model-performance' },
      { label: 'Data controls in ChatGPT (help.openai.com)', url: 'https://help.openai.com/en/articles/7730893-data-controls-in-chatgpt' },
      { label: 'Data residency for ChatGPT (help.openai.com)', url: 'https://help.openai.com/en/articles/9903489-data-residency-and-inference-residency-for-chatgpt' },
      { label: 'File uploads FAQ (help.openai.com)', url: 'https://help.openai.com/en/articles/8555545-file-uploads-faq' },
      { label: 'ChatGPT release notes: Go price in India', url: 'https://help.openai.com/en/articles/6825453-chatgpt-release-notes' },
      { label: 'ChatGPT pricing (learn.chatgpt.com)', url: 'https://learn.chatgpt.com/docs/pricing' },
    ],
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'will-format',
    kind: 'format',
    crumb: 'Will format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Will Format in India: Last Will and Testament | DifAi',
    description: `Will format in English with sound-mind declaration, bequests, residue, executor, schedule and attestation. ${FREE}`,
    h1: 'Will format (last will and testament)',
    answer:
      'A will is a legal declaration of how a person wants their property to pass after death. Under Section 63 of the Indian Succession Act, 1925, the testator signs it and at least two witnesses attest it. It contains the testator\'s details, a sound-mind declaration, revocation of earlier wills, the bequests, the residue clause, the executor, a property schedule and the attestation.',
    body: `
<h2>The format</h2>
<pre class="format">WILL

I, [Name of the testator], [S/o, D/o or W/o] [name of parent or
spouse], aged [age] years, residing at [address], make this my
LAST WILL AND TESTAMENT at [Place] on [Date].

1. I make this Will of my own free will, in a sound and disposing
   state of mind, and without any coercion or undue influence by
   anyone.
2. I hereby revoke all former wills, codicils and testamentary
   dispositions made by me.
3. [Family recital: my spouse, children and other near relatives,
   or the beneficiaries under this Will and how each is related
   to me.]
4. I bequeath my properties described in the Schedule hereunder
   as follows:
   (1) the property described as Item 1 of the Schedule, namely
       [short description], to [Name of beneficiary]
       ([relationship]), absolutely;
   (2) the property described as Item 2 of the Schedule, namely
       [short description], to [Name of beneficiary]
       ([relationship]), absolutely;
5. RESIDUE: All the rest and residue of my properties, movable
   and immovable, not otherwise disposed of by this Will,
   including any property I may hereafter acquire, I bequeath to
   [Name of residuary legatee] absolutely.
6. EXECUTOR: I appoint [Name of the executor], [address], as the
   executor of this Will, to give effect to its provisions.
7. This Will has been prepared under my instructions, and I have
   read and understood its contents.

SCHEDULE OF PROPERTIES
Item 1: [Survey No. / Door No., extent, village or locality,
        taluk, district and boundaries]
Item 2: [Bank accounts, deposits, shares, vehicles or jewellery,
        with account or folio numbers]

IN WITNESS WHEREOF I, [Name of the testator], have signed this
Will at [Place] on [Date] in the presence of the witnesses below,
who have signed it in my presence.

TESTATOR
([Name])

ATTESTATION: We, the undersigned, declare that the Testator
signed this Will in our presence, and that each of us, in the
presence of the Testator, has signed this Will as an attesting
witness.

WITNESSES (name, parentage and address):
1. [Witness 1]
2. [Witness 2]</pre>
<h2>Parts of a will</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Testator</td><td>Full name, parentage, age and address, with the place and date of the will.</td></tr>
<tr><td>Sound-mind declaration</td><td>That the will is made freely, in a sound and disposing state of mind, without coercion or undue influence.</td></tr>
<tr><td>Revocation</td><td>That all earlier wills and codicils are revoked.</td></tr>
<tr><td>Family recital</td><td>The family members or beneficiaries and how each is related. Explain here why a near relative is left out, if one is.</td></tr>
<tr><td>Bequests</td><td>Each property and who takes it, one item at a time, matched to the schedule.</td></tr>
<tr><td>Residue</td><td>Who takes everything not specifically given, including property acquired later.</td></tr>
<tr><td>Executor</td><td>The person who will carry out the will. Optional, but useful.</td></tr>
<tr><td>Schedule</td><td>Each property described clearly enough to identify it: survey or door number for land, account numbers for deposits.</td></tr>
<tr><td>Signature and attestation</td><td>The testator\'s signature and at least two attesting witnesses with their addresses.</td></tr>
</table>
<h2>Will format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished will as a Word file and as a PDF. A will is not a High Court document, so DifAi can also give it in any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. Make sure the testator understands the language the will is written in.</p>
<h2>Execution, registration and codicils</h2>
<ul>
<li><strong>Who can make a will:</strong> any person of sound mind who is not a minor (Section 59, Indian Succession Act, 1925).</li>
<li><strong>Signing:</strong> the testator signs or puts a mark on the will, or another person signs in the testator\'s presence and by the testator\'s direction (Section 63).</li>
<li><strong>Attestation:</strong> at least two witnesses, each of whom saw the testator sign or received the testator\'s personal acknowledgment of the signature, and each of whom signs in the testator\'s presence. The witnesses need not sign in each other\'s presence (Section 63).</li>
<li><strong>Do not use a beneficiary as a witness.</strong> A bequest to an attesting witness, or to the witness\'s spouse, is void, though the will itself still stands (Section 67).</li>
<li><strong>Registration is optional.</strong> Section 18 of the Registration Act, 1908 lists wills among documents that may be registered but need not be. No stamp duty is payable on a will.</li>
<li><strong>Codicil:</strong> a codicil explains, alters or adds to a will and is treated as part of it (Section 2(b)). Sign and attest it the same way as the will.</li>
<li><strong>Changing the will:</strong> a will can be revoked or altered by the testator at any time while competent to dispose of the property (Section 62). A later will should revoke the earlier one in clear words.</li>
<li><strong>Muslim wills</strong> are governed by Muslim personal law, not by the attestation rules above.</li>
</ul>
<h2>Draft it in DifAi</h2>
<p>Tell DifAi who is making the will, who gets which property, the executor and the witnesses, and it drafts the will in this layout. It asks for anything missing, never invents facts, and leaves unknown details as marked blanks. Download it in Word or PDF. See <a href="/legal-drafting-software-india">legal drafting software</a>.</p>`,
    faq: [
      { q: 'How many witnesses does a will need in India?', a: 'At least two. Under Section 63 of the Indian Succession Act, 1925, each witness must see the testator sign, or receive the testator\'s acknowledgment of the signature, and must sign in the testator\'s presence.' },
      { q: 'Is it compulsory to register a will?', a: 'No. Under Section 18 of the Registration Act, 1908, registration of a will is optional. An unregistered will is valid if it is properly signed and attested.' },
      { q: 'Can a beneficiary sign as a witness to a will?', a: 'They should not. Under Section 67 of the Indian Succession Act, a bequest to an attesting witness or to the witness\'s spouse is void, although the rest of the will remains valid.' },
    ],
    sources: [
      { label: 'Indian Succession Act, 1925, Sections 2, 59, 62, 63 and 67 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2385' },
      { label: 'Registration Act, 1908, Section 18 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2190' },
    ],
    checkedAgainst: 'the Indian Succession Act, 1925 and the Registration Act, 1908',
    cta: 'Draft a will with DifAi',
  },
  {
    slug: 'gift-deed-format',
    kind: 'format',
    crumb: 'Gift deed format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Gift Deed Format for Property in India | DifAi',
    description: `Gift deed format for immovable property with title recital, gift, acceptance, possession and schedule. ${FREE}`,
    h1: 'Gift deed format',
    answer:
      'A gift deed transfers property from a donor to a donee voluntarily and without consideration. Under Sections 122 and 123 of the Transfer of Property Act, 1882, a gift of immovable property needs a registered deed signed by the donor, attested by at least two witnesses and accepted in the donor\'s lifetime. It sets out the parties, relationship, title, gift, acceptance, possession and schedule.',
    body: `
<h2>The format</h2>
<pre class="format">GIFT DEED

THIS DEED OF GIFT is made and executed at [Place] on [Date] BY
[Name of the donor], [S/o, D/o or W/o], aged [age], residing at
[address] (hereinafter called the "DONOR", which expression
shall, unless repugnant to the context, include his/her heirs,
executors, administrators, legal representatives and assigns)
of the ONE PART;
IN FAVOUR OF
[Name of the donee], [S/o, D/o or W/o], aged [age], residing at
[address] (hereinafter called the "DONEE", which expression
shall include his/her heirs and assigns) of the OTHER PART.

WHEREAS the property described in the Schedule hereunder (the
"Schedule Property") absolutely belongs to the Donor, whose
title is as follows: [how the donor acquired it, with the
document number, year and Sub-Registrar office];
AND WHEREAS the Schedule Property is free from all encumbrances,
and the Donor is fully entitled to dispose of it;
AND WHEREAS the Donee is the Donor's [relationship], and the
Donor, out of natural love and affection for the Donee, desires
to gift the Schedule Property to the Donee without any
consideration;

NOW THIS DEED OF GIFT WITNESSETH AS FOLLOWS:
1. GIFT: Out of natural love and affection, and without any
   monetary consideration, the Donor hereby voluntarily and
   irrevocably gifts, transfers and conveys the Schedule Property
   unto the Donee, TO HAVE AND TO HOLD the same absolutely and
   forever.
2. ACCEPTANCE: The Donee hereby accepts the gift during the
   lifetime of the Donor, and in token of acceptance has signed
   this deed.
3. POSSESSION: The Donor has this day delivered possession of the
   Schedule Property to the Donee, who shall hold and enjoy it as
   absolute owner, with full rights of alienation.
4. NO RESERVATION: The Donor retains no right, title, interest or
   lien in the Schedule Property.
5. TITLE: The Donor covenants that he/she has good title to the
   Schedule Property and that it is free from encumbrances.
6. MUTATION: The Donee may have the [patta / revenue records],
   property tax and service connections transferred to his/her
   name, and the Donor shall sign all papers needed.
7. VALUE: The market value of the Schedule Property is
   Rs. [amount]/- (Rupees [in words] only).

SCHEDULE OF PROPERTY
[Survey No. / Plot No. / Door No.], [extent], [village or
locality], [taluk], [district], within the Sub-Registration
District of [name]
Boundaries:
   North by : [boundary]
   South by : [boundary]
   East by  : [boundary]
   West by  : [boundary]

IN WITNESS WHEREOF the Donor has signed this deed of gift, and the
Donee has signed it in token of acceptance of the gift, on the
date and at the place first above written, in the presence of:

DONOR                                  DONEE (gift accepted)
([Name])                               ([Name])

WITNESSES (name, parentage and address):
1. [Witness 1]
2. [Witness 2]</pre>
<h2>Parts of a gift deed</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Parties</td><td>Names, parentage, age and addresses of the donor and donee.</td></tr>
<tr><td>Title recital</td><td>How the donor came to own the property, with the earlier document\'s number, year and registration office.</td></tr>
<tr><td>Relationship and motive</td><td>How the donee is related to the donor, and that the gift is out of love and affection, without consideration.</td></tr>
<tr><td>Gift clause</td><td>The operative words that transfer the property.</td></tr>
<tr><td>Acceptance</td><td>That the donee accepts the gift in the donor\'s lifetime, shown by the donee signing the deed.</td></tr>
<tr><td>Possession and no reservation</td><td>That possession is handed over and the donor keeps no right in the property.</td></tr>
<tr><td>Title and mutation</td><td>Clear title, and the donee\'s right to transfer revenue records, tax and connections.</td></tr>
<tr><td>Market value</td><td>The value of the property, which the registration office uses for stamp duty.</td></tr>
<tr><td>Schedule and execution</td><td>Property description with four boundaries, signatures of donor and donee, and two witnesses.</td></tr>
</table>
<h2>Gift deed format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished deed as a Word file and as a PDF. A gift deed is not a High Court document, so DifAi can also give it in any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. Check which language the registration office accepts.</p>
<h2>Registration, acceptance and family gifts</h2>
<ul>
<li><strong>Registration is compulsory for immovable property.</strong> Section 123 of the Transfer of Property Act requires a registered instrument signed by or on behalf of the donor and attested by at least two witnesses. Section 17(1)(a) of the Registration Act, 1908 lists instruments of gift of immovable property as compulsorily registrable.</li>
<li><strong>Acceptance in the donor\'s lifetime.</strong> Under Section 122, the donee must accept while the donor is alive and still capable of giving. If the donee dies before accepting, the gift is void.</li>
<li><strong>Movable property</strong> can be gifted by a registered instrument or by delivery (Section 123).</li>
<li><strong>Future property:</strong> a gift of property not yet in existence is void to that extent (Section 124).</li>
<li><strong>Revocation:</strong> a gift cannot be revoked at the donor\'s mere wish. It can be suspended or revoked only on a condition agreed with the donee that does not depend on the donor\'s will alone, or where a contract could be rescinded (Section 126).</li>
<li><strong>Gift by a senior citizen:</strong> if the gift is made on condition that the donee will look after the donor, and the donee fails to do so, the Maintenance Tribunal can declare it void under Section 23 of the Maintenance and Welfare of Parents and Senior Citizens Act, 2007. State that condition in the deed if it is part of the bargain.</li>
<li><strong>Gift from father to son, daughter or spouse:</strong> the layout is the same; recite the relationship. Stamp duty is set by each State, and many States charge a lower rate for gifts within the family.</li>
<li><strong>Muslim law gifts (hiba)</strong> follow their own rules, which Section 129 saves.</li>
</ul>
<h2>Draft it in DifAi</h2>
<p>Give DifAi the donor, the donee, their relationship, the donor\'s title and the property details, and it drafts the gift deed in this layout. It asks for anything missing, never invents facts, and leaves unknown details as marked blanks. Download it in Word or PDF. See <a href="/legal-drafting-software-india">legal drafting software</a>.</p>`,
    faq: [
      { q: 'Is a gift deed valid without registration?', a: 'Not for immovable property. Section 123 of the Transfer of Property Act requires a registered deed attested by at least two witnesses. Movable property can also be gifted by delivery.' },
      { q: 'Can a gift deed be cancelled by the donor?', a: 'Not at the donor\'s wish alone. Under Section 126, a gift can be revoked only on a condition agreed with the donee that does not depend on the donor\'s will, or where a contract could be rescinded, such as for fraud.' },
      { q: 'When must the donee accept the gift?', a: 'During the donor\'s lifetime and while the donor is still capable of giving (Section 122). The donee signing the deed in token of acceptance records this.' },
    ],
    sources: [
      { label: 'Transfer of Property Act, 1882, Sections 122 to 126 and 129 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/12924' },
      { label: 'Registration Act, 1908, Section 17 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2190' },
    ],
    checkedAgainst: 'the Transfer of Property Act, 1882, the Registration Act, 1908 and the Maintenance and Welfare of Parents and Senior Citizens Act, 2007',
    cta: 'Draft a gift deed with DifAi',
  },
  {
    slug: 'partnership-deed-format',
    kind: 'format',
    crumb: 'Partnership deed format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Partnership Deed Format for a Firm | DifAi',
    description: `Partnership deed format with firm name, capital, profit sharing, working partners, banking, accounts and disputes. ${FREE}`,
    h1: 'Partnership deed format',
    answer:
      'A partnership deed is the written agreement that sets the terms of a firm under the Indian Partnership Act, 1932. It records the firm name, partners, business, place of business, commencement and duration, capital, profit-sharing ratio, working partners\' remuneration, banking, books of account, duties and dispute resolution. The firm may then be registered with the Registrar of Firms under Section 58.',
    body: `
<h2>The format</h2>
<pre class="format">DEED OF PARTNERSHIP

THIS DEED OF PARTNERSHIP is made and executed at [Place] on
[Date] BETWEEN:
   1. [Name of partner 1], [S/o, D/o or W/o], aged [age],
      residing at [address];
   2. [Name of partner 2], [S/o, D/o or W/o], aged [age],
      residing at [address];
(hereinafter collectively called the "PARTNERS", which expression
shall include their respective heirs, executors, administrators
and legal representatives).

WHEREAS the Partners have agreed to carry on business in
partnership on the terms and conditions hereinafter set out, and
to reduce those terms into writing;

NOW THIS DEED OF PARTNERSHIP WITNESSETH AS FOLLOWS:
1. NAME: The business shall be carried on in the name and style
   of [Firm name] (hereinafter called the "Firm").
2. BUSINESS: The business of the Firm shall be [nature of
   business], and such other business as the Partners may
   mutually agree upon from time to time.
3. PLACE OF BUSINESS: The principal place of business of the Firm
   shall be at [address], or at such other place as the Partners
   may mutually decide.
4. COMMENCEMENT AND DURATION: The partnership shall commence on
   [Date]. [The partnership shall be a partnership at will, and
   any partner may dissolve the Firm by giving notice in writing
   to all the other partners. / The partnership shall continue
   for [period or until a stated venture is complete].]
5. CAPITAL: The capital of the Firm shall be Rs. [total]/-,
   contributed by the Partners as follows:
   - [Partner 1]: Rs. [amount]/-
   - [Partner 2]: Rs. [amount]/-
6. PROFIT AND LOSS: The net profits and losses of the Firm, after
   deducting all expenses including the remuneration payable to
   the working partners, shall be shared as follows:
   - [Partner 1]: [share] %
   - [Partner 2]: [share] %
7. WORKING PARTNERS: [Names] shall be working partners, shall
   devote their time and attention to the business of the Firm,
   and shall each be paid, as remuneration authorised by this
   deed, Rs. [amount]/- per month.
8. BANKING: The bank account(s) of the Firm shall be opened in
   the name of the Firm and operated [jointly by / singly by]
   [names].
9. BOOKS OF ACCOUNT: Proper books of account shall be kept at the
   principal place of business, and every partner may inspect and
   copy them. The accounts shall be closed on 31st March of every
   year and the profit or loss ascertained.
10. DUTIES: Every partner shall be just and faithful to the
    others and carry on the business to the greatest common
    advantage, and no partner shall, without the written consent
    of the others, stand surety, borrow or lend money on behalf of
    the Firm, or carry on any business competing with the Firm.
11. DISPUTES: Any dispute between the Partners touching the Firm
    shall be referred to arbitration under the Arbitration and
    Conciliation Act, 1996.
12. In all matters not provided for in this deed, the Indian
    Partnership Act, 1932 shall apply.

IN WITNESS WHEREOF the Partners have signed this deed on the date
and at the place first above written, in the presence of:

[Partner 1] (PARTNER 1)
[Partner 2] (PARTNER 2)

WITNESSES (name, parentage and address):
1. [Witness 1]
2. [Witness 2]</pre>
<h2>Parts of a partnership deed</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Partners</td><td>Full name, parentage, age and address of each partner. There must be at least two.</td></tr>
<tr><td>Firm name and business</td><td>The name and style of the firm and the nature of its business.</td></tr>
<tr><td>Place of business</td><td>The principal place of business, and any branches.</td></tr>
<tr><td>Commencement and duration</td><td>The start date, and whether the firm is at will or for a fixed term or venture.</td></tr>
<tr><td>Capital</td><td>Each partner\'s contribution, and interest on capital if agreed.</td></tr>
<tr><td>Profit and loss</td><td>Each partner\'s share in percentages that add up to 100.</td></tr>
<tr><td>Working partners</td><td>Who works in the business and the monthly remuneration each is paid.</td></tr>
<tr><td>Banking</td><td>Who operates the firm\'s bank accounts, jointly or singly.</td></tr>
<tr><td>Accounts, duties and disputes</td><td>Books of account and accounting year, limits on partners\' powers, and arbitration.</td></tr>
<tr><td>Execution</td><td>Signatures of every partner and two witnesses.</td></tr>
</table>
<h2>Partnership deed format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished deed as a Word file and as a PDF. A partnership deed is not a High Court document, so DifAi can also give it in any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. Check which language the Registrar of Firms and the bank accept.</p>
<h2>Registration of the firm and what the deed should cover</h2>
<ul>
<li><strong>Registration with the Registrar of Firms.</strong> Under Section 58 of the Indian Partnership Act, 1932, the firm is registered by filing a statement in the prescribed form, with the fee, before the Registrar of the area where a place of business is situated. It gives the firm name, places of business, each partner\'s name, address and date of joining, and the duration of the firm. Every partner, or an agent, signs it.</li>
<li><strong>Effect of not registering (Section 69).</strong> A partner cannot sue the firm or the other partners to enforce a right under the contract of partnership or the Act, and the firm cannot sue a third party to enforce a contract, unless the firm is registered and the persons suing are shown in the register as partners. A suit for dissolution or for accounts of a dissolved firm is still allowed.</li>
<li><strong>Later changes.</strong> Notify the Registrar when the firm name or place of business changes, or when a partner joins or retires (Sections 60 to 63).</li>
<li><strong>Partnership at will.</strong> If the deed fixes no term, the firm is at will (Section 7), and any partner can dissolve it by written notice to all the others (Section 43).</li>
<li><strong>If the deed is silent (Section 13):</strong> partners share profits and losses equally, get no remuneration for working in the business, and get interest on capital only if agreed, payable only out of profits. So write out shares, remuneration and interest in the deed.</li>
<li><strong>Income tax:</strong> remuneration and interest paid to partners are allowed as a deduction only within limits and when the deed authorises them. Check the current income-tax rules before fixing the amounts.</li>
<li><strong>Stamp duty</strong> on a partnership deed is set by each State.</li>
</ul>
<h2>Draft it in DifAi</h2>
<p>Give DifAi the partners, the firm name, the business, the capital and the profit shares, and it drafts the deed in this layout. It asks for anything missing, never invents facts, and leaves unknown details as marked blanks. Download it in Word or PDF. See <a href="/legal-drafting-software-india">legal drafting software</a>.</p>`,
    faq: [
      { q: 'Is registration of a partnership firm compulsory?', a: 'The Act does not force registration, but Section 69 of the Indian Partnership Act, 1932 bars an unregistered firm, and its partners, from suing to enforce contract rights. Most firms therefore register under Section 58.' },
      { q: 'What happens if the deed does not state the profit-sharing ratio?', a: 'Under Section 13 of the Indian Partnership Act, partners then share profits and losses equally. State each partner\'s share in the deed to avoid this.' },
      { q: 'How is a partnership at will dissolved?', a: 'Any partner can dissolve it by giving notice in writing to all the other partners of the intention to dissolve the firm (Section 43).' },
    ],
    sources: [
      { label: 'Indian Partnership Act, 1932, Sections 4, 7, 13, 43, 58 to 63 and 69 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2394' },
    ],
    checkedAgainst: 'the Indian Partnership Act, 1932',
    cta: 'Draft a partnership deed with DifAi',
  },
  {
    slug: 'relinquishment-deed-format',
    kind: 'format',
    crumb: 'Relinquishment deed format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Relinquishment Deed Format (Release Deed) | DifAi',
    description: `Relinquishment (release) deed format for a co-owner or legal heir giving up a share in inherited property. ${FREE}`,
    h1: 'Relinquishment deed format (release deed)',
    answer:
      'A relinquishment deed, also called a release deed, is the document by which a co-owner gives up their share in jointly owned property in favour of the other co-owners. Because it extinguishes a right in immovable property, it must be registered under Section 17(1)(b) of the Registration Act, 1908. It recites how the co-ownership arose, the share released, the release, no-claim and mutation clauses, and the property schedule.',
    body: `
<h2>The format</h2>
<pre class="format">DEED OF RELEASE (RELINQUISHMENT)

THIS DEED OF RELEASE (RELINQUISHMENT) is made and executed at
[Place] on [Date] BY
   1. [Name of releasor 1], [S/o, D/o or W/o], aged [age],
      residing at [address];
   2. [Name of releasor 2], [S/o, D/o or W/o], aged [age],
      residing at [address];
(hereinafter called the "RELEASORS", which expression shall,
unless repugnant to the context, include their respective heirs,
executors, administrators, legal representatives and assigns)
of the ONE PART;
IN FAVOUR OF
[Name of the releasee], [S/o, D/o or W/o], aged [age], residing
at [address] (hereinafter called the "RELEASEE", which expression
shall include his/her heirs and assigns) of the OTHER PART.

WHEREAS the property described in the Schedule hereunder (the
"Schedule Property") belonged absolutely to the late [Name of
the deceased owner];
AND WHEREAS the said [Name] died on [date of death], and on
his/her death the Releasors and the Releasee, as his/her legal
heirs, became entitled to undivided shares in the Schedule
Property by inheritance;
AND WHEREAS the Releasors are entitled to [share, e.g. 2/3rd]
share in the Schedule Property, and desire to release and
relinquish the same in favour of the Releasee [out of natural
love and affection and without any consideration / for a
consideration of Rs. [amount]/- paid by the Releasee];

NOW THIS DEED OF RELEASE WITNESSETH AS FOLLOWS:
1. RELEASE: The Releasors, of their own free will [and without
   any consideration], hereby release and relinquish unto the
   Releasee all their right, title, interest, claim and demand to
   the extent of [share] share in the Schedule Property, TO HOLD
   the same unto the Releasee absolutely.
2. NO CLAIM: Henceforth the Releasors and their heirs and legal
   representatives shall have no right, title, interest or claim
   whatsoever in the share hereby released, and the Releasee
   shall hold and enjoy the same as absolute owner.
3. TITLE: The Releasors covenant that the share hereby released
   is free from encumbrances, and that they have not dealt with
   it in any manner.
4. MUTATION: The Releasee may have the [patta / revenue records]
   mutated to reflect the share released, and the Releasors shall
   sign all papers needed.

SCHEDULE OF PROPERTY
[Survey No. / Door No.], [extent], [village or locality],
[taluk], [district], with boundaries

IN WITNESS WHEREOF the Releasors have signed this deed of release,
and the Releasee has signed it in token of acceptance, on the date
and at the place first above written, in the presence of:

[Releasor 1] (RELEASOR)
[Releasor 2] (RELEASOR)

RELEASEE
([Name])

WITNESSES (name, parentage and address):
1. [Witness 1]
2. [Witness 2]</pre>
<h2>Parts of a relinquishment deed</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Releasors and releasee</td><td>Names, parentage, age and addresses of each person giving up a share, and of the co-owner who receives it.</td></tr>
<tr><td>Source of co-ownership</td><td>Who owned the property, when that person died, and that the parties inherited it, or how else they came to own it jointly.</td></tr>
<tr><td>Share released</td><td>The exact fraction each releasor gives up.</td></tr>
<tr><td>Consideration</td><td>Whether the release is out of love and affection without consideration, or for a stated sum.</td></tr>
<tr><td>Release and no-claim</td><td>The operative release, and that the releasors and their heirs keep no claim.</td></tr>
<tr><td>Title and mutation</td><td>That the share is unencumbered, and the releasee\'s right to mutate the records.</td></tr>
<tr><td>Schedule and execution</td><td>Property description, signatures of all releasors and the releasee, and two witnesses.</td></tr>
</table>
<h2>Relinquishment deed format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished deed as a Word file and as a PDF. A relinquishment deed is not a High Court document, so DifAi can also give it in any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. Check which language the registration office accepts.</p>
<h2>Registration, legal heirs and who can receive a release</h2>
<ul>
<li><strong>Registration is compulsory.</strong> A release extinguishes a right in immovable property, so Section 17(1)(b) of the Registration Act, 1908 makes it compulsorily registrable where the property is worth one hundred rupees or more.</li>
<li><strong>Time to register.</strong> Under Section 23 of the Registration Act, the deed must be presented for registration within four months of execution.</li>
<li><strong>Release goes to a co-owner.</strong> A relinquishment is made in favour of another person who already holds a share. Transferring a share to someone who is not a co-owner is a sale or a gift, and needs that kind of deed.</li>
<li><strong>Only an existing share can be released.</strong> A child cannot give up a share in a living parent\'s property, because the chance of inheriting cannot be transferred (Section 6(a), Transfer of Property Act, 1882).</li>
<li><strong>Release by a sister in favour of a brother, or by heirs in favour of the mother:</strong> the layout is the same. Recite the death, the legal heirs and each person\'s share, and keep the death certificate and proof of heirship ready for registration.</li>
<li><strong>Stamp duty</strong> is set by each State, and many States charge less for a release between family members.</li>
</ul>
<h2>Draft it in DifAi</h2>
<p>Give DifAi the releasors, the releasee, how the property was inherited, the share released and the property details, and it drafts the deed in this layout. It asks for anything missing, never invents facts, and leaves unknown details as marked blanks. Download it in Word or PDF. See <a href="/legal-drafting-software-india">legal drafting software</a>.</p>`,
    faq: [
      { q: 'Is registration of a relinquishment deed compulsory?', a: 'Yes, for immovable property worth one hundred rupees or more. A release extinguishes a right in the property, so Section 17(1)(b) of the Registration Act, 1908 makes it compulsorily registrable.' },
      { q: 'What is the difference between a relinquishment deed and a gift deed?', a: 'A relinquishment deed releases a co-owner\'s existing share to the other co-owners. A gift deed transfers property to any person, co-owner or not, without consideration, under Section 122 of the Transfer of Property Act.' },
      { q: 'Can a legal heir relinquish a share for money?', a: 'Yes. A release can be with or without consideration. State the amount and how it was paid in the deed.' },
    ],
    sources: [
      { label: 'Registration Act, 1908, Sections 17 and 23 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2190' },
      { label: 'Transfer of Property Act, 1882, Section 6 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/12924' },
    ],
    checkedAgainst: 'the Registration Act, 1908 and the Transfer of Property Act, 1882',
    cta: 'Draft a relinquishment deed with DifAi',
  },
  {
    slug: 'agreement-for-sale-format',
    kind: 'format',
    crumb: 'Agreement for sale format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Agreement for Sale Format for Property | DifAi',
    description: `Agreement for sale format for land or a house: price, advance, balance, time, title, possession and default. ${FREE}`,
    h1: 'Agreement for sale format (agreement to sell)',
    answer:
      'An agreement for sale is a contract by which an owner agrees to sell immovable property to a buyer on settled terms, with the sale completed later by a registered sale deed. Under Section 54 of the Transfer of Property Act, 1882, it does not by itself create any interest in the property. It records the price, advance, balance, time for completion, title, possession, default and the property schedule.',
    body: `
<h2>The format</h2>
<pre class="format">AGREEMENT FOR SALE

THIS AGREEMENT FOR SALE is made and executed at [Place] on [Date]
BETWEEN
[Name of the vendor], [S/o, D/o or W/o], aged [age], residing at
[address] (hereinafter called the "VENDOR", which expression
shall, unless repugnant to the context, include his/her heirs,
executors, administrators, legal representatives and assigns)
of the ONE PART;
AND
[Name of the purchaser], [S/o, D/o or W/o], aged [age], residing
at [address] (hereinafter called the "PURCHASER", which
expression shall include his/her heirs and assigns) of the
OTHER PART.

WHEREAS the Vendor is the absolute owner in possession of the
property described in the Schedule hereunder (the "Schedule
Property"), having acquired it by [document, number, year and
Sub-Registrar office];
AND WHEREAS the Vendor has agreed to sell, and the Purchaser has
agreed to purchase, the Schedule Property for a total sale
consideration of Rs. [amount]/- (Rupees [in words] only), on the
terms and conditions hereinafter set out;

NOW THIS AGREEMENT WITNESSETH AND IT IS HEREBY AGREED AS FOLLOWS:
1. PRICE: The Vendor agrees to sell, and the Purchaser agrees to
   purchase, the Schedule Property free from all encumbrances for
   a total sale consideration of Rs. [amount]/-.
2. ADVANCE: The Purchaser has this day paid to the Vendor
   Rs. [amount]/- as [advance / earnest money] and part of the
   sale consideration by [cheque No. / bank transfer, with date
   and bank], the receipt of which the Vendor acknowledges.
3. BALANCE: The balance of Rs. [amount]/- shall be paid within
   [period] from the date hereof, at the time of execution and
   registration of the sale deed.
4. TITLE DOCUMENTS: The Vendor shall deliver to the Purchaser,
   for scrutiny, the original title deeds and an up-to-date
   encumbrance certificate, and such other documents as may
   reasonably be required to verify the title.
5. TITLE AND NON-ALIENATION: The Vendor shall make out a good and
   marketable title, and shall not, while this agreement
   subsists, sell, mortgage, lease or otherwise encumber the
   Schedule Property or agree to do so with any other person.
6. SALE DEED AND POSSESSION: On receipt of the balance, the
   Vendor shall execute a sale deed in favour of the Purchaser,
   present it for registration, and deliver vacant possession.
7. DEFAULT: If the Vendor fails to make out a marketable title or
   to perform his/her part, the Purchaser may enforce specific
   performance of this agreement or, at his/her option, claim
   refund of the advance. If the Purchaser fails to pay the
   balance within [period], the Vendor may, after notice in
   writing, terminate this agreement [and forfeit Rs. [amount]/-
   of the earnest money].
8. EXPENSES: The stamp duty, registration charges and other
   expenses of the sale deed shall be borne by [the Purchaser].

SCHEDULE OF PROPERTY
[Survey No. / Plot No. / Door No.], [extent], [village or
locality], [taluk], [district], with boundaries

IN WITNESS WHEREOF the parties have signed this agreement on the
date and at the place first above written, in the presence of:

VENDOR                                 PURCHASER
([Name])                               ([Name])

WITNESSES (name, parentage and address):
1. [Witness 1]
2. [Witness 2]</pre>
<h2>Parts of an agreement for sale</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Parties</td><td>Names, parentage, age and addresses of the vendor and the purchaser.</td></tr>
<tr><td>Title recital</td><td>That the vendor owns and possesses the property, and the document under which it was acquired.</td></tr>
<tr><td>Price</td><td>The total sale consideration in figures and words.</td></tr>
<tr><td>Advance</td><td>The amount paid now, its mode, number and date, and whether it is earnest money or only part payment.</td></tr>
<tr><td>Balance and time</td><td>The balance and the period within which the sale deed must be executed.</td></tr>
<tr><td>Title documents and non-alienation</td><td>Title deeds and encumbrance certificate for scrutiny, and the vendor\'s promise not to deal with the property meanwhile.</td></tr>
<tr><td>Sale deed and possession</td><td>When the sale deed is executed and possession handed over.</td></tr>
<tr><td>Default</td><td>What each side may do if the other fails: specific performance, refund, termination after notice, forfeiture.</td></tr>
<tr><td>Expenses, schedule and execution</td><td>Who pays stamp duty and registration, the property description, signatures and two witnesses.</td></tr>
</table>
<h2>Agreement for sale format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished agreement as a Word file and as a PDF. An agreement for sale is not a High Court document, so DifAi can also give it in any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese.</p>
<h2>Agreement for sale vs sale deed, registration and breach</h2>
<ul>
<li><strong>It does not transfer ownership.</strong> Under Section 54 of the Transfer of Property Act, a contract for sale does not by itself create any interest in or charge on the property. Ownership passes only by the registered sale deed.</li>
<li><strong>Possession under the agreement (Section 53A).</strong> A buyer let into possession in part performance can resist the seller\'s attempt to take the property back only if the contract is in writing and, for documents executed after the 2001 amendment, registered. Section 17(1A) of the Registration Act, 1908 says an unregistered agreement has no effect for this purpose.</li>
<li><strong>Registration and stamp duty by State.</strong> Some States require agreements for sale to be registered, and some stamp an agreement that hands over possession like a sale deed. Check the State\'s rules before execution.</li>
<li><strong>Earnest money or advance.</strong> Say clearly which it is. Earnest money is security for performance and may be forfeited on the buyer\'s default if the agreement says so; a plain advance is part of the price.</li>
<li><strong>Time for completion.</strong> Fix a date or period for the sale deed. Courts generally do not treat time as essential in a sale of immovable property unless the agreement makes that intention clear, so say so in plain words if it is.</li>
<li><strong>If the seller backs out.</strong> The buyer can sue for specific performance under the Specific Relief Act, 1963, and must plead and prove readiness and willingness to perform. The suit must be filed within three years under Article 54 of the Limitation Act, 1963: see the <a href="/limitation-period-specific-performance">limitation period for specific performance</a>.</li>
<li><strong>Unregistered agreement as evidence.</strong> Under the proviso to Section 49 of the Registration Act, an unregistered agreement can still be received as evidence of the contract in a suit for specific performance.</li>
</ul>
<h2>Draft it in DifAi</h2>
<p>Give DifAi the parties, the property, the price, the advance and the time for completion, and it drafts the agreement in this layout. It asks for anything missing, never invents facts, and leaves unknown details as marked blanks. Download it in Word or PDF. If the deal breaks down, DifAi also drafts the suit: see <a href="/plaint-drafting">plaint drafting</a>.</p>`,
    faq: [
      { q: 'Does an agreement for sale make the buyer the owner?', a: 'No. Under Section 54 of the Transfer of Property Act, 1882, a contract for sale does not by itself create any interest in the property. The buyer becomes owner only when the registered sale deed is executed.' },
      { q: 'Should an agreement for sale be registered?', a: 'Register it if the buyer is given possession and wants the protection of Section 53A, because Section 17(1A) of the Registration Act requires such agreements to be registered. Some States also require registration of every agreement for sale.' },
      { q: 'What is the time limit to sue on an agreement for sale?', a: 'Three years under Article 54 of the Limitation Act, 1963: from the date fixed for performance or, if none is fixed, from when the buyer has notice that the seller refuses to perform.' },
    ],
    sources: [
      { label: 'Transfer of Property Act, 1882, Sections 53A and 54 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/12924' },
      { label: 'Registration Act, 1908, Sections 17(1A) and 49 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2190' },
      { label: 'Limitation Act, 1963, Article 54 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
    ],
    checkedAgainst: 'the Transfer of Property Act, 1882, the Registration Act, 1908, the Specific Relief Act, 1963 and the Limitation Act, 1963',
    cta: 'Draft an agreement for sale with DifAi',
  },
  {
    slug: 'caveat-petition-format',
    kind: 'format',
    crumb: 'Caveat petition format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Caveat Petition Format under Section 148A CPC | DifAi',
    description: `Caveat petition format under Section 148A CPC: the order to be challenged, service on the other side, affidavit. ${FREE}`,
    h1: 'Caveat petition format under Section 148A CPC',
    answer:
      'A caveat is filed under Section 148A of the Code of Civil Procedure, 1908 by a person who expects an application to be made against them in a suit or proceeding, so that no order is passed without notice to them. It names the expected applicant, the order or proceeding concerned, the right to be heard, service of the caveat by registered post, the prayer and an affidavit.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses. The example heading is the Madras High Court; for a district court, change the cause title to that court.</p>
<pre class="format">IN THE HIGH COURT OF JUDICATURE AT MADRAS
(or: IN THE COURT OF THE [PRINCIPAL DISTRICT JUDGE / SUBORDINATE JUDGE], [PLACE])

Caveat No. ______ of [Year]
(Against the [order / decree / judgment] in [Case No.] dated [Date of the order] passed by the [Court that passed it])

[Name of the expected applicant], [son / daughter / wife of ____],
residing at [Address].                          ... Petitioner (proposed)

-Vs-

[Name of the caveator], [son / daughter / wife of ____], aged about
[__] years, residing at [Address].              ... Respondent/Caveator

CAVEAT PETITION FILED UNDER SECTION 148-A OF THE CODE OF CIVIL PROCEDURE, 1908

MOST RESPECTFULLY SHOWETH:

1. That the [Court that passed the order] passed the [order / decree]
   in [Case No.] on [Date], the caveator and the petitioner being
   parties to that proceeding.

2. That the caveator apprehends that the petitioner may file
   [the expected proceeding, e.g. an appeal / a revision / a petition
   under Article 227 of the Constitution of India] against the said
   [order / decree] before this Hon'ble Court, and this caveat is
   filed for that reason.

3. That the caveator has a right to appear and contest the said
   proceeding if the petitioner files it.

4. That the caveator seeks notice of the filing of the said
   proceeding so as to appear at the hearing, and that no stay or
   other interim order be granted without hearing the caveator.

5. That a copy of this caveat has been sent by registered post with
   acknowledgment due to the petitioner on [Date of posting].

PRAYER:

It is therefore prayed that this Hon'ble Court may be pleased to
direct that no order be passed in any proceeding that may be filed
by the petitioner against the said [order / decree] without notice
to the caveator or the caveator's counsel, and pass such further or
other orders as this Hon'ble Court may deem fit and proper in the
circumstances of the case, and thus render justice.

                                                    CAVEATOR
Place: [Place]
Date:  [Date]                           Counsel for the Caveator

AFFIDAVIT OF THE CAVEATOR

I, [Name of the caveator], [son / daughter / wife of ____], aged
about [__] years, residing at [Address], do hereby solemnly affirm
and sincerely state as follows:

1. I am the caveator herein and I am well acquainted with the facts
   of the case.
2. The facts stated in the above caveat petition are true and correct
   to the best of my knowledge, information and belief.
3. A copy of the caveat has been sent by registered post with
   acknowledgment due to the petitioner, as required by Section
   148-A(2) of the Code of Civil Procedure, 1908.

Solemnly affirmed at [Place] on this ____ day of ________ [Year]
and signed [his / her] name in my presence.          DEPONENT

BEFORE ME,
[ADVOCATE / NOTARY PUBLIC]</pre>
<h2>Parts of a caveat petition</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The court where the application is expected, the caveat number left blank for the registry, and the order the caveat relates to, with its case number, date and court.</td></tr>
<tr><td>Parties</td><td>The person expected to file, shown as the proposed petitioner, and the caveator as respondent. Give names, parentage and addresses, because the caveat must reach the right person.</td></tr>
<tr><td>The order</td><td>The order, decree or judgment that will be challenged. A caveat that does not identify it is of no use, and DifAi will not draft one without it.</td></tr>
<tr><td>Expected proceeding</td><td>What the other side is likely to file: an appeal, a revision, an application for injunction, or a petition under Article 227.</td></tr>
<tr><td>Right to be heard</td><td>That the caveator has a right to appear and wants notice before any stay or interim order.</td></tr>
<tr><td>Service</td><td>That a copy was sent by registered post with acknowledgment due to the expected applicant, with the date of posting.</td></tr>
<tr><td>Prayer</td><td>That no order be passed without notice to the caveator or counsel.</td></tr>
<tr><td>Affidavit</td><td>The caveator's affidavit confirming the facts and the service.</td></tr>
</table>
<h2>Section 148A CPC: the rules a caveat must meet</h2>
<table>
<tr><th>Sub-section</th><th>Rule</th></tr>
<tr><td>148A(1)</td><td>Any person who claims a right to appear on the hearing of an application, made or expected to be made in a suit or proceeding already filed or about to be filed, may lodge a caveat.</td></tr>
<tr><td>148A(2)</td><td>The caveator must serve notice of the caveat, by registered post with acknowledgment due, on the person expected to make the application.</td></tr>
<tr><td>148A(3)</td><td>If the application is then filed, the court must serve notice of it on the caveator.</td></tr>
<tr><td>148A(4)</td><td>The applicant must give the caveator, at the caveator's cost, copies of the application and the papers and documents filed with it.</td></tr>
<tr><td>148A(5)</td><td>The caveat lapses 90 days after it is lodged, unless the application is made within that time.</td></tr>
</table>
<p>Because the caveat lapses after 90 days, note the date of lodging in your diary. If the other side has still not filed and the risk remains, a fresh caveat is usually lodged. Section 148A sits in the Code of Civil Procedure, so it applies to civil suits and proceedings.</p>
<h2>Caveat in a district court or the High Court</h2>
<p>The format is the same in both. Change the court in the cause title and describe the expected proceeding: for example, an application for an interim injunction in a suit about to be filed in a district court, or an appeal or revision against a decree in the High Court. In the Madras High Court the heading reads "In the High Court of Judicature at Madras", with the Madurai Bench named for cases from the southern districts. DifAi leaves the caveat number blank for the registry.</p>
<h2>Caveat petition format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished caveat as a Word file and as a PDF. A caveat for a district court or other court below the High Court can also be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. A caveat in a High Court stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Describe the order your client won and what you expect the other side to file. DifAi asks for anything missing, such as the order date or the date of posting, and never invents a fact: what you have not told it stays as a marked blank. Download it in Word or PDF, keep the 90 days in your <a href="/advocate-diary">advocate diary</a>, and watch for a filing with <a href="/ecourts-case-status">eCourts case status</a>.</p>`,
    faq: [
      { q: 'How long is a caveat valid?', a: 'Ninety days from the date it is lodged, under Section 148A(5) of the Code of Civil Procedure. If the expected application is filed within that time, the court must give the caveator notice of it.' },
      { q: 'Who can file a caveat?', a: 'Any person who claims a right to appear when an application is heard in a suit or proceeding, whether the application is already made or only expected. It is usually the party who won an order, or a party who expects an injunction application.' },
      { q: 'Is it necessary to serve the caveat on the other side?', a: 'Yes. Section 148A(2) requires the caveator to serve notice of the caveat by registered post with acknowledgment due on the person expected to make the application. The caveat should say that this was done.' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908, Section 148A (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
    ],
    checkedAgainst: 'the Code of Civil Procedure, 1908, Section 148A',
    cta: 'Draft a caveat with DifAi',
  },
  {
    slug: 'quash-petition-format',
    kind: 'format',
    crumb: 'Quash petition format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Quash Petition Format under Section 528 BNSS | DifAi',
    description: `Quash petition format under Section 528 BNSS (old 482 CrPC): Crl.O.P. title, grounds, affidavit and stay petition. ${FREE}`,
    h1: 'Quash petition format under Section 528 BNSS',
    answer:
      'A quash petition asks the High Court to use its inherent powers to quash an FIR, a charge sheet, a private complaint or a pending criminal case. It is filed under Section 528 of the Bharatiya Nagarik Suraksha Sanhita, 2023 (old Section 482 CrPC). Its parts are the cause title, the proceeding to be quashed, the offences, facts, lettered grounds, prayer, a supporting affidavit and usually a stay petition.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses, with the Madras High Court heading and numbering. For another High Court, use that Court's own heading and case type.</p>
<pre class="format">IN THE HIGH COURT OF JUDICATURE AT MADRAS
[(MADURAI BENCH), if filed at Madurai]
(CRIMINAL JURISDICTION)

CRL.O.P.[(MD)] No. ______ of [Year]

[Name of the petitioner / accused], [parentage, age and address]
                                                ... PETITIONER

Vs.

1. State rep. by the Inspector of Police, [Police station],
   [District]. (Crime No. [Crime No.])
2. [De facto complainant, name and address, where arrayed]
                                                ... RESPONDENTS

PETITION UNDER SECTION 528 BNSS

Criminal Original Petition filed under Section 528 of the Bharatiya
Nagarik Suraksha Sanhita, 2023 to call for the records relating to
[Crime No. / C.C. No. / S.T.C. No.] on the file of [the police
station / the court where it is pending] and quash the same as
against the petitioner.

MOST RESPECTFULLY SHOWETH:

1. The petitioner is arrayed as accused in [Crime No. / C.C. No.]
   on the file of [police station / court], registered for the
   alleged offences under [Sections and Act]. This petition seeks to
   quash [the FIR / the final report / the private complaint / the
   proceedings] and all further proceedings therein.

2. The address of the petitioner for the service of all notices and
   processes is that of the counsel, M/s. [Name], Advocates.

3. FACTS: [The facts in date order, and what the FIR or complaint
   alleges against the petitioner.]

4. [On merits:] Even if the allegations are taken at their face
   value and accepted in their entirety, they do not disclose the
   ingredients of the offences alleged, and the continuation of the
   proceedings is an abuse of the process of Court.
   [On compromise:] The petitioner and the de facto complainant have
   settled the dispute. The joint compromise memo / affidavit of the
   de facto complainant is filed with this petition, and the de facto
   complainant is arrayed as a respondent so that the consent may be
   recorded by this Hon'ble Court.

5. GROUNDS:
   A. [First ground.]
   B. [Second ground.]
   C. [Further grounds.]

6. The petitioner has no other effective or efficacious alternative
   remedy except to invoke the inherent jurisdiction of this Hon'ble
   Court under Section 528 BNSS.

7. The petitioner has not filed any other petition for the same
   relief before this Hon'ble Court or the Hon'ble Supreme Court of
   India.

PRAYER:

It is, therefore, most respectfully prayed that this Hon'ble Court
may be pleased to call for the records relating to [Crime No. /
C.C. No.] on the file of [police station / court] and quash the
same as against the petitioner, and pass such other and further
orders as this Hon'ble Court may deem fit and proper in the
circumstances of the case, and thus render justice.

Place: [Place]
Date:  [Date]                       Counsel for the Petitioner

AFFIDAVIT

I, [Name of the petitioner], [age, parentage and address], do
hereby solemnly affirm and sincerely state as follows:

1. I am the petitioner herein and as such I am well acquainted with
   the facts of the case.
2. The facts stated in the accompanying Criminal Original Petition
   and in the petition for stay are true and correct to the best of
   my knowledge, information and belief. A copy of [the FIR / the
   final report / the complaint] is annexed.
3. I pray that this Hon'ble Court may be pleased to quash [Crime No.
   / C.C. No.] on the file of [police station / court] as prayed
   for, and to stay all further proceedings therein pending disposal
   of the petition.

Solemnly affirmed at [Place] on this ____ day of ________ [Year]
and signed in my presence.                           DEPONENT

BEFORE ME,
ADVOCATE, [PLACE]

-----------------------------------------------------------------

IN THE HIGH COURT OF JUDICATURE AT MADRAS
(CRIMINAL JURISDICTION)

CRL.M.P.[(MD)] No. ______ of [Year]
in
CRL.O.P.[(MD)] No. ______ of [Year]

[Petitioner]                                    ... PETITIONER
Vs.
[Respondents]                                   ... RESPONDENTS

PETITION UNDER SECTION 528 BNSS

MOST RESPECTFULLY SHOWETH:

1. For the reasons stated in the accompanying Criminal Original
   Petition, which may be read as part of this petition, the
   petitioner prays that [Crime No. / C.C. No.] and all further
   proceedings therein be quashed.

2. The petitioner has a strong prima facie case. If all further
   proceedings are not stayed, the petitioner will be put to
   irreparable hardship and the main petition will be rendered
   infructuous. The balance of convenience is in favour of the
   petitioner.

PRAYER:

It is, therefore, prayed that this Hon'ble Court may be pleased to
stay all further proceedings in [Crime No. / C.C. No.] on the file
of [police station / court], pending disposal of the Criminal
Original Petition, and pass such further or other orders as this
Hon'ble Court may deem fit and proper in the circumstances of the
case, and thus render justice.

Place: [Place]
Date:  [Date]                       Counsel for the Petitioner</pre>
<h2>Parts of a quash petition</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The High Court, its criminal jurisdiction, the Crl.O.P. number left blank, the accused as petitioners, and the State through the Inspector of Police as the first respondent.</td></tr>
<tr><td>Proceeding to be quashed</td><td>Its number and where it stands: Crime No. and police station for an FIR, or C.C. or S.T.C. number and court for a case already in court. The High Court is asked to call for that record.</td></tr>
<tr><td>Offences</td><td>The sections and Act named in the FIR, final report or complaint.</td></tr>
<tr><td>Facts</td><td>Events in date order, and what is alleged against each petitioner.</td></tr>
<tr><td>Grounds</td><td>Lettered A, B, C. For example: the allegations do not make out the offence even if accepted; a civil dispute has been given a criminal colour; the proceeding is barred by law; the case is an abuse of process.</td></tr>
<tr><td>Compromise</td><td>Where the basis is a settlement, the de facto complainant is made a respondent and a joint compromise memo or affidavit is annexed.</td></tr>
<tr><td>Earlier remedies</td><td>If a revision against the same order was already dismissed, plead the special circumstances that justify a petition under Section 528. DifAi asks for them before drafting.</td></tr>
<tr><td>Prayer and affidavit</td><td>The prayer to call for the record and quash it, and the petitioner's affidavit with a copy of the FIR, final report or complaint annexed.</td></tr>
<tr><td>Stay petition</td><td>A separate Crl.M.P. in the Crl.O.P. to stay further proceedings until the main petition is decided.</td></tr>
</table>
<h2>Quash petition format for the Madras High Court</h2>
<p>A quash petition in the Madras High Court is a Criminal Original Petition, numbered Crl.O.P. No. ___ of [year], under the heading "In the High Court of Judicature at Madras" and "(Criminal Jurisdiction)". At the Madurai Bench, the heading names the Bench and the number reads Crl.O.P.(MD). The stay petition is a Crl.M.P. filed in the Crl.O.P. A quash petition is filed only in the High Court, because the inherent power belongs to the High Court alone.</p>
<h2>Quash petition under BNSS or CrPC</h2>
<table>
<tr><th>Provision</th><th>BNSS section</th><th>Old CrPC section</th></tr>
<tr><td>Inherent powers of the High Court (quash petition)</td><td>528</td><td>482</td></tr>
<tr><td>Anticipatory bail</td><td>482</td><td>438</td></tr>
<tr><td>Repeal and savings</td><td>531</td><td>none</td></tr>
</table>
<p>Do not cite Section 482 BNSS for a quash petition: under the BNSS, Section 482 is anticipatory bail. For an FIR registered or a case pending before 1 July 2024, check whether the petition should cite Section 528 BNSS or Section 482 CrPC under the saving clause in Section 531 BNSS. DifAi picks the code from the dates of the offence and the proceeding.</p>
<h2>Quash petition format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished quash petition, affidavit and stay petition as a Word file and as a PDF. A quash petition is a High Court document, so it stays in English. Translation into the 11 Indian languages DifAi supports is for district-court and other non-High-Court documents only.</p>
<h2>Draft it in DifAi</h2>
<p>Describe the case: the crime or case number, the sections, what is alleged and why it should be quashed. DifAi asks for what is missing, such as the police station or the compromise memo, and never invents a fact: any detail you have not given stays as a marked blank. Download it in Word or PDF, then follow the hearings with <a href="/ecourts-case-status">eCourts case status</a>. See also <a href="/legal-drafting-software-india">legal drafting software</a>.</p>`,
    faq: [
      { q: 'Under which section is a quash petition filed after BNSS?', a: 'Section 528 of the Bharatiya Nagarik Suraksha Sanhita, 2023, which replaced Section 482 of the CrPC. Section 482 of the BNSS is now anticipatory bail, so do not reuse the old number.' },
      { q: 'Can an FIR be quashed on a compromise?', a: 'The High Court may quash proceedings where the parties have settled a dispute that is mainly private in nature, such as a matrimonial or commercial dispute. The de facto complainant is made a respondent and files a compromise memo or affidavit. Serious offences against society are generally not quashed on a settlement.' },
      { q: 'Can a quash petition be drafted in Tamil?', a: "No. A quash petition is filed only in the High Court, and DifAi drafts it in English. DifAi's translation into Indian languages is for district-court documents only." },
    ],
    sources: [
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023, Sections 482, 528 and 531 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
    ],
    checkedAgainst: 'the Bharatiya Nagarik Suraksha Sanhita, 2023',
    cta: 'Draft a quash petition with DifAi',
  },
  {
    slug: 'maintenance-petition-format',
    kind: 'format',
    crumb: 'Maintenance petition format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Maintenance Petition Format under Section 144 BNSS | DifAi',
    description: `Maintenance petition format under Section 144 BNSS (old 125 CrPC): wife, child or parent, and interim maintenance. ${FREE}`,
    h1: 'Maintenance petition format under Section 144 BNSS',
    answer:
      'A maintenance petition asks the court to order a person with sufficient means to pay a monthly allowance to a wife, child or parent whom that person has neglected or refused to maintain. It is filed under Section 144 of the Bharatiya Nagarik Suraksha Sanhita, 2023 (old Section 125 CrPC) before a Magistrate or Family Court. It states the relationship, neglect, means, inability, amount, jurisdiction and prayer.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses for a wife's petition, with a minor child joined where needed.</p>
<pre class="format">IN THE [FAMILY COURT / COURT OF THE JUDICIAL MAGISTRATE NO. __], [PLACE]

M.C. No. ______ of [Year]

1. [Name of the petitioner], aged about [__] years
2. [Name of the child], minor, aged about [__] years, represented by
   the mother and natural guardian, the 1st petitioner
Both residing at [Address].                     ... Petitioners

-Vs-

[Name of the respondent], residing at [Address]. ... Respondent

PETITION FILED UNDER SECTION 144 OF THE BHARATIYA NAGARIK SURAKSHA SANHITA, 2023 FOR MAINTENANCE

MOST RESPECTFULLY SHOWETH:

1. The petitioner No. 1 [Name] is the [wife / divorced wife] of the
   respondent [Name]. The petitioner No. 2 [Name] is the minor child
   of the petitioner No. 1 and the respondent.

2. The marriage between the petitioner No. 1 and the respondent was
   solemnised on [Date of marriage] at [Place of marriage].

3. NEGLECT: [How and from when the respondent has neglected or
   refused to maintain the petitioners.]

4. The respondent has sufficient means: [occupation, income,
   property]. [The standard of living of the parties during
   cohabitation.]

5. The petitioners are unable to maintain themselves: [their income,
   if any, and their needs].

6. The maintenance sought is Rs. [Amount]/- per month for the
   petitioner No. 1 and Rs. [Amount]/- per month for the petitioner
   No. 2. Basis: [how the amount is worked out].

6A. [For a divorced wife:] The petitioner has not remarried.

7. JURISDICTION: This Hon'ble Court has jurisdiction under Section
   145 of the Bharatiya Nagarik Suraksha Sanhita, 2023: [the
   respondent is / the petitioner resides / the parties last resided
   together] within the jurisdiction of this Hon'ble Court.

8. The petitioner's affidavit of assets and liabilities, in the form
   prescribed by the Hon'ble Supreme Court, is filed herewith.

PRAYER:

It is therefore prayed that this Hon'ble Court may be pleased to:
(a) direct the respondent to pay maintenance to the petitioner No. 1
    at Rs. [Amount]/- per month from the date of this petition;
(b) direct the respondent to pay maintenance to the petitioner No. 2,
    the minor child, at Rs. [Amount]/- per month from the date of
    this petition;
(c) direct the respondent to pay interim maintenance to the
    petitioners during the pendency of this petition under the
    second proviso to sub-section (1) of Section 144 BNSS;
(d) award the costs of this petition; and
(e) pass such further or other orders as this Hon'ble Court may deem
    fit and proper in the circumstances of the case, and thus render
    justice.

                                                    PETITIONERS
Place: [Place]
Date:  [Date]                       Counsel for the Petitioners

VERIFICATION:

The above-named petitioner No. 1, for herself and on behalf of the
minor petitioner No. 2, states on solemn affirmation that the
contents of paras 1 to 8 of the petition are true to her knowledge,
information and belief, and that nothing material has been
concealed.

Verified at [Place] on this [Date].

                                                    PETITIONER No. 1

[Note: To be supported by an affidavit and the petitioner's
affidavit of assets and liabilities.]</pre>
<h2>Parts of a maintenance petition</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The Family Court or Magistrate's court, the case number left blank, the claimants (a minor child through the mother as guardian) and the respondent.</td></tr>
<tr><td>Relationship</td><td>Wife, divorced wife, child or parent, with the date and place of marriage or the parentage.</td></tr>
<tr><td>Neglect or refusal</td><td>The respondent's neglect or refusal to maintain. This is what the section turns on, so plead it in so many words, with dates.</td></tr>
<tr><td>Respondent's means</td><td>Occupation, salary or business income, property, and the standard of living during cohabitation.</td></tr>
<tr><td>Inability to maintain</td><td>The claimant's own income, if any, and why it is not enough.</td></tr>
<tr><td>Amount</td><td>A monthly figure for each claimant, with the basis on which it is worked out. A bare figure without a basis is weak.</td></tr>
<tr><td>Divorced wife</td><td>A statement that she has not remarried.</td></tr>
<tr><td>Jurisdiction</td><td>Why this court: where the respondent is, where he or his wife resides, or where he last resided with his wife.</td></tr>
<tr><td>Assets and liabilities affidavit</td><td>The petitioner's affidavit of assets and liabilities in the form prescribed by the Supreme Court. DifAi will not draft the petition without it.</td></tr>
<tr><td>Prayer</td><td>Monthly maintenance for each claimant, interim maintenance, and costs.</td></tr>
</table>
<h2>Who can claim maintenance under Section 144 BNSS</h2>
<table>
<tr><th>Claimant</th><th>Condition</th></tr>
<tr><td>Wife</td><td>Unable to maintain herself. "Wife" includes a divorced wife who has not remarried.</td></tr>
<tr><td>Child</td><td>Legitimate or illegitimate, married or not, unable to maintain itself (Section 144(1)(b) no longer says "minor").</td></tr>
<tr><td>Adult child</td><td>Legitimate or illegitimate, other than a married daughter, unable to maintain itself because of a physical or mental abnormality or injury.</td></tr>
<tr><td>Father or mother</td><td>Unable to maintain himself or herself.</td></tr>
</table>
<p>A wife is not entitled if she is living in adultery, refuses without sufficient reason to live with her husband, or lives separately by mutual consent (Section 144(4)). The section sets no upper limit on the monthly amount. The allowance runs from the date of the order or, if the court so orders, from the date of the application.</p>
<h2>Interim maintenance</h2>
<p>Under the second proviso to Section 144(1), the court may order interim maintenance and the expenses of the proceeding while the petition is pending. Under the third proviso, an application for interim maintenance should, as far as possible, be decided within 60 days of service of notice on the respondent. Ask for it in the prayer, or in a separate application where local practice requires one.</p>
<h2>Family Court or Magistrate, and Section 24 HMA</h2>
<p>Section 144 BNSS gives the power to a Magistrate of the first class. Where a Family Court has been set up, it hears these petitions instead, under Section 7(2)(a) of the Family Courts Act, 1984. Section 144 applies whatever the parties' religion. Separately, in a pending proceeding under the Hindu Marriage Act, 1955, either spouse may ask for maintenance during the case and the expenses of the proceeding under Section 24 of that Act. DifAi numbers the petition M.C. No. ___, as courts in Tamil Nadu do; use your court's own case type elsewhere.</p>
<table>
<tr><th>Provision</th><th>BNSS section</th><th>Old CrPC section</th></tr>
<tr><td>Order for maintenance of wives, children and parents</td><td>144</td><td>125</td></tr>
<tr><td>Procedure and jurisdiction</td><td>145</td><td>126</td></tr>
<tr><td>Alteration in allowance</td><td>146</td><td>127</td></tr>
<tr><td>Enforcement of the order</td><td>147</td><td>128</td></tr>
</table>
<h2>Maintenance petition format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished petition as a Word file and as a PDF. A maintenance petition before a Family Court or Magistrate can also be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese.</p>
<h2>Draft it in DifAi</h2>
<p>Describe the family: who is claiming, the marriage, when the neglect began, the respondent's income and the amount you want. DifAi asks for anything missing, such as the basis of the amount or the not-remarried statement for a divorced wife, and never invents a fact: what you have not told it stays as a marked blank. Download it in Word or PDF and track the case with <a href="/ecourts-case-status">eCourts case status</a>.</p>`,
    faq: [
      { q: 'Who can file a maintenance petition under Section 144 BNSS?', a: 'A wife (including a divorced wife who has not remarried) unable to maintain herself, a child unable to maintain itself, an adult child unable to maintain itself because of a physical or mental abnormality or injury, and a father or mother unable to maintain themselves.' },
      { q: 'Can interim maintenance be asked for?', a: 'Yes. The second proviso to Section 144(1) BNSS lets the court order interim maintenance and the expenses of the proceeding while the petition is pending. The application should, as far as possible, be decided within 60 days of notice to the respondent.' },
      { q: 'Can a husband claim maintenance under Section 144 BNSS?', a: 'No. Section 144 covers wives, children and parents. In a pending proceeding under the Hindu Marriage Act, either spouse, including the husband, may claim maintenance during the case and its expenses under Section 24 of that Act.' },
    ],
    sources: [
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023, Sections 144 to 147 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
      { label: 'Family Courts Act, 1984, Section 7 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1844' },
      { label: 'Hindu Marriage Act, 1955, Section 24 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1560' },
    ],
    checkedAgainst: 'the Bharatiya Nagarik Suraksha Sanhita, 2023, the Family Courts Act, 1984 and the Hindu Marriage Act, 1955',
    cta: 'Draft a maintenance petition with DifAi',
  },
  {
    slug: 'cheque-bounce-complaint-format',
    kind: 'format',
    crumb: 'Cheque bounce complaint format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Cheque Bounce Complaint Format under Section 138 | DifAi',
    description: `Cheque bounce complaint format under Sections 138 and 142 NI Act for the Magistrate, with the documents to file. ${FREE}`,
    h1: 'Cheque bounce complaint format under Section 138',
    answer:
      'A cheque bounce complaint is a private complaint to a Magistrate for the offence under Section 138 of the Negotiable Instruments Act, 1881, filed under Section 142 by the payee or holder in due course. It sets out the debt, the cheque, its dishonour, the demand notice and non-payment, the cause of action, jurisdiction and limitation, the prayer, and the lists of documents and witnesses.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses. The example court is a Metropolitan Magistrate in Chennai; change the court and case type for your district.</p>
<pre class="format">IN THE COURT OF THE [METROPOLITAN MAGISTRATE / JUDICIAL MAGISTRATE
OF THE FIRST CLASS], [COURT NO. __], [PLACE]

[S.T.C. / C.C.] No. ______ of [Year]

[Name of the complainant], [parentage / trade name], [Address]
                                                ...Complainant
-VERSUS-
[Name of the accused], [parentage / trade name], [Address]
                                                ...Accused

COMPLAINT FILED UNDER SECTION 210 READ WITH SECTION 223 OF THE
BHARATIYA NAGARIK SURAKSHA SANHITA, 2023, FOR THE OFFENCE COMMITTED
UNDER SECTION 138 READ WITH SECTION 142 OF THE NEGOTIABLE
INSTRUMENTS ACT, 1881

1. Description of the Complainant: [Name and address]. The address
   for service of all notices and process on the Complainant is that
   of the counsel, [Name of counsel and office address].

2. Description of the Accused: [Name and address].

The above-named Complainant humbly submits as follows:

3. The Complainant is the payee and holder of the cheque(s)
   described below, and [how the debt arose: loan / goods supplied /
   services rendered, with dates], so that a legally enforceable
   debt and liability arose payable by the Accused.

4. In discharge of that debt, the Accused issued the following
   cheque(s):
   (1) Cheque No. [______] dated [Date] for Rs. [Amount]/- ([amount
       in words]), drawn on [Bank and branch].

5. The cheque(s) were presented on [Date] and were returned
   dishonoured by memo dated [Date] with the endorsement "[Funds
   Insufficient / Exceeds Arrangement / Payment Stopped]". The memo
   was received on [Date].

6. The Complainant issued a statutory notice dated [Date] under
   Section 138 of the Negotiable Instruments Act, 1881, demanding
   payment of the cheque amount, by [registered post / speed post
   / courier].

7. The notice was served on the Accused on [Date] [or: returned
   "refused" / "unclaimed" on [Date], and is deemed served]. The
   Accused has not paid the cheque amount within 15 days of receipt
   [and sent a reply dated [Date] / and sent no reply].

8. [Where the Accused is a company or firm:] Accused Nos. [__] were,
   at the time the offence was committed, in charge of and
   responsible to the company for the conduct of its business, and
   are liable under Section 141 of the Negotiable Instruments Act,
   1881.

9. JURISDICTION: This Hon'ble Court has territorial jurisdiction
   under Section 142(2) of the Negotiable Instruments Act, 1881, as
   the cheque(s) were delivered for collection through the
   Complainant's account at [Bank and branch], which is within the
   jurisdiction of this Hon'ble Court.

10. CAUSE OF ACTION AND LIMITATION: The cause of action arose on
    [Date], when 15 days from receipt of the notice ended without
    payment, under clause (c) of the proviso to Section 138. This
    complaint is filed within one month of that date, as required
    by Section 142(1)(b). [If late: a petition to condone the delay
    is filed with this complaint.]

11. The Complainant seeks leave to file an additional list of
    witnesses and documents, if found necessary.

PRAYER

It is, therefore, humbly prayed that this Hon'ble Court may be
pleased to take cognizance of the offence, summon, try and punish
the Accused under Section 138 read with Section 142 of the
Negotiable Instruments Act, 1881, direct the Accused to pay
compensation of Rs. [Amount] [up to twice the cheque amount] under
Section 395 of the Bharatiya Nagarik Suraksha Sanhita, 2023, and
pass such further or other orders as this Hon'ble Court may deem
fit and proper, and thus render justice.

Place: [Place]                   Solemnly filed by the Complainant
Date:  [Date]                    through Counsel

LIST OF DOCUMENTS FILED BY THE COMPLAINANT
Sr. No. | Date   | Description of document               | Remarks
1       | [Date] | Cheque No. [______] for Rs. [Amount]  | Original
2       | [Date] | Return memo of the bank               | Original
3       | [Date] | Statutory notice                      | Office copy
4       | [Date] | Postal receipt for the notice         | Original
5       | [Date] | Acknowledgment card / tracking report | Original
6       | [Date] | Reply notice of the Accused, if any   | Original
7       | [Date] | [Documents of the debt]               | [ ]

LIST OF WITNESSES
1. [Name of the complainant / authorised representative]
2. The Manager, [collecting bank and branch]
3. The Manager, [drawee bank and branch]

VERIFICATION

I, [Name], the Complainant above-named, declare and verify that the
facts stated above are true and correct to the best of my
knowledge, information and belief.

Verified at [Place] on [Date].                      Complainant</pre>
<h2>Parts of a cheque bounce complaint</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The Magistrate's court, the case number left blank, the complainant and the accused. For a company complainant, name the authorised representative and plead the authorisation.</td></tr>
<tr><td>Debt</td><td>How the legally enforceable debt arose: the loan, goods or services, with dates and amounts.</td></tr>
<tr><td>Cheque details</td><td>Number, date, amount in figures and words, and the bank and branch, for each cheque.</td></tr>
<tr><td>Dishonour</td><td>Date of presentation, the return memo and its reason, and the date you received the memo.</td></tr>
<tr><td>Notice and non-payment</td><td>Date and mode of the notice, date of service (or the refused / unclaimed endorsement), and failure to pay within 15 days.</td></tr>
<tr><td>Company or firm accused</td><td>The Section 141 averment that each director or partner named was in charge of and responsible for the conduct of the business at the time. DifAi will not draft a complaint against a company accused without it.</td></tr>
<tr><td>Jurisdiction</td><td>The payee's bank branch where the cheque was delivered for collection, under Section 142(2)(a).</td></tr>
<tr><td>Cause of action and limitation</td><td>The date the 15 days ended and the last date to file, which is one month later.</td></tr>
<tr><td>Prayer</td><td>To take cognizance, summon, try and punish the accused, and to award compensation.</td></tr>
<tr><td>Lists and verification</td><td>The documents, the witnesses, and the complainant's verification.</td></tr>
</table>
<h2>Documents to file with a cheque bounce complaint</h2>
<ul>
<li>The original dishonoured cheque.</li>
<li>The bank's return memo.</li>
<li>The office copy of the demand notice.</li>
<li>The postal receipt, and the acknowledgment card or tracking report as proof of service.</li>
<li>The accused's reply, if any.</li>
<li>Documents showing the debt, such as invoices, an agreement or account statements.</li>
<li>For a company complainant, the board resolution or authorisation of the person filing.</li>
<li>The complainant's affidavit for the sworn statement, and a vakalatnama.</li>
</ul>
<h2>After filing: sworn statement and summons</h2>
<p>The Magistrate takes cognizance under Section 210 BNSS (old Section 190 CrPC) and examines the complainant on oath under Section 223 BNSS (old Section 200 CrPC). Section 145 of the NI Act lets the complainant give evidence on affidavit, so the sworn statement is usually filed as an affidavit. Section 223 BNSS also requires the Magistrate to give the accused an opportunity of being heard before taking cognizance on a complaint. Cases under Section 138 are tried summarily under Section 143, the court may order interim compensation of up to 20 percent of the cheque amount under Section 143A, and the offence is compoundable under Section 147. The punishment is imprisonment up to two years, or a fine up to twice the cheque amount, or both.</p>
<h2>Cheque bounce complaint format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished complaint, with its lists of documents and witnesses, as a Word file and as a PDF. A complaint before a Magistrate can also be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese.</p>
<h2>Draft it in DifAi</h2>
<p>Give the cheque details, the dates of presentation, return memo, notice and service, and how the debt arose. DifAi works out the cause of action and the last date to file, asks for anything missing, and never invents a fact: what you have not told it stays as a marked blank. Download it in Word or PDF. Check the dates with the <a href="/limitation-period-cheque-bounce-complaint">cheque bounce complaint limitation guide</a> and the <a href="/limitation-calculator">limitation calculator</a>, and see the <a href="/cheque-bounce-notice-section-138">Section 138 notice guide</a> for the notice that comes first.</p>`,
    faq: [
      { q: 'Under which section is a cheque bounce complaint filed?', a: 'Under Section 138 read with Section 142 of the Negotiable Instruments Act, 1881. The Magistrate takes cognizance under Section 210 BNSS and examines the complainant under Section 223 BNSS (old Sections 190 and 200 CrPC).' },
      { q: 'In which court is a cheque bounce complaint filed?', a: 'Before a Metropolitan Magistrate or a Judicial Magistrate of the first class (Section 142(1)(c)). Where the cheque was delivered for collection through an account, it is the court where the payee\'s bank branch is (Section 142(2)(a)).' },
      { q: 'What documents are filed with a cheque bounce complaint?', a: 'The original cheque, the return memo, the notice, the postal receipt and proof of service, any reply, documents of the debt, the authorisation for a company complainant, the complainant\'s affidavit and a vakalatnama.' },
    ],
    sources: [
      { label: 'Negotiable Instruments Act, 1881, Sections 138, 141, 142, 143, 143A, 145 and 147 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2189' },
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023, Sections 210, 223 and 395 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
    ],
    checkedAgainst: 'the Negotiable Instruments Act, 1881 and the Bharatiya Nagarik Suraksha Sanhita, 2023',
    cta: 'Draft a cheque bounce complaint with DifAi',
  },
  {
    slug: 'succession-certificate-format',
    kind: 'format',
    crumb: 'Succession certificate format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Succession Certificate Format under Section 372 | DifAi',
    description: `Succession certificate format under Section 372, Indian Succession Act: heirs, schedule of debts, verification. ${FREE}`,
    h1: 'Succession certificate petition format',
    answer:
      'A succession certificate petition asks the District Judge to certify a person\'s right to collect the debts and securities of someone who has died, such as bank deposits. It is filed under Section 372 of the Indian Succession Act, 1925. It states the date and place of death, residence, the heirs, the petitioner\'s right, that no legal bar applies, a schedule of debts and securities, the prayer and verification.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses, shown for a District Court in Tamil Nadu, where the petition is numbered as an O.P.</p>
<pre class="format">IN THE COURT OF THE [PRINCIPAL DISTRICT JUDGE], [PLACE]

O.P. No. ______ of [Year]

[Name of the petitioner], [parentage, age and address]
                                                ... Petitioner
-Vs-

1. [Name and address of each other legal heir / next of kin of the
   deceased]                                    ... Respondent(s)

PETITION FILED UNDER SECTION 372 OF THE INDIAN SUCCESSION ACT, 1925
FOR THE GRANT OF A SUCCESSION CERTIFICATE IN RESPECT OF THE DEBTS
AND SECURITIES OF [NAME OF THE DECEASED] (DECEASED)

MOST RESPECTFULLY SHOWETH:

1. That [Name of the deceased] died at [Place of death] on or about
   [Date of death].

2. That the deceased died intestate, and a diligent search has been
   made for a will but none has been found.

3. That the deceased was, at the time of death, ordinarily residing
   at [Address], within the jurisdiction of this Court, and was
   governed by [the personal law that applies].
   [If not residing within the jurisdiction: the property of the
   deceased within the jurisdiction of this Court.]

4. That the deceased left surviving [him / her] the following
   family members and near relatives: [name, relationship and
   address of each].

5. That the petitioner, being the [relationship] of the deceased,
   claims to be entitled to [the right in which the petitioner
   claims].

6. That there is no impediment under Section 370 of the Indian
   Succession Act, 1925 or under any other provision to the grant
   of the certificate.

7. That the debts and securities for which the certificate is
   applied for are set out in Schedule I below, and are of the total
   value of Rs. [Amount]/-.

8. That no application for probate, letters of administration or a
   succession certificate in respect of the estate has been made to
   any court.

9. That the court fee payable on the grant of the succession
   certificate [has been paid / will be paid].

10. That this application is made bona fide.

SCHEDULE I (DEBTS AND SECURITIES)
1. [Account / deposit / share details, institution and branch]
                                                Rs. [Amount]/-
2. [Further item]                               Rs. [Amount]/-
TOTAL:                                          Rs. [Amount]/-

PRAYER:

It is therefore prayed that this Hon'ble Court may be pleased to:
(a) grant a succession certificate to the petitioner in respect of
    the debts and securities set out in Schedule I, with power to
    collect, receive and realise them together with all interest
    accrued;
(b) exempt the petitioner from furnishing security [or: accept the
    security offered]; and
(c) pass such further or other orders as this Hon'ble Court may deem
    fit and proper in the circumstances of the case, and thus render
    justice.

                                                    PETITIONER
Place: [Place]
Date:  [Date]                       Counsel for the Petitioner

VERIFICATION:

I, the petitioner above-named, declare that what is stated in
paragraphs [__] is true to my knowledge, and that what is stated in
the remaining paragraphs is true to information received and
believed to be true. Verified at [Place] on [Date].

                                                    PETITIONER

AFFIDAVIT OF THE PETITIONER IN SUPPORT OF THE PETITION

I, [Name of the petitioner], do hereby solemnly affirm and sincerely
state as follows:

1. I am the petitioner in the above petition and am well acquainted
   with the facts of the case.
2. The facts stated in the accompanying petition are true to my
   knowledge, information and belief, and I adopt them as part of
   this affidavit.
3. I pray that this Hon'ble Court may be pleased to grant the
   succession certificate prayed for, and thus render justice.

Solemnly affirmed at [Place] on this ____ day of ________ [Year]
and signed in my presence.                           DEPONENT

BEFORE ME,
[ADVOCATE / NOTARY PUBLIC]</pre>
<h2>Parts of a succession certificate petition</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The District Court, the petition number left blank, the petitioner, and the other legal heirs as respondents.</td></tr>
<tr><td>Death</td><td>The date and place of death of the deceased (Section 372(1)(a)).</td></tr>
<tr><td>Residence</td><td>Where the deceased ordinarily resided at death. If that is outside the court's area, the property within it (Section 372(1)(b)).</td></tr>
<tr><td>Family and relatives</td><td>Every member of the family or near relative, with their address (Section 372(1)(c)). Leaving out an heir is a common reason for objections.</td></tr>
<tr><td>Petitioner's right</td><td>The relationship and the right in which the petitioner claims (Section 372(1)(d)).</td></tr>
<tr><td>No impediment</td><td>That Section 370 or any other provision does not bar the grant (Section 372(1)(e)).</td></tr>
<tr><td>Schedule of debts and securities</td><td>Each bank deposit, share, debenture or other debt, with its institution and value (Section 372(1)(f)).</td></tr>
<tr><td>Prayer</td><td>The certificate with power to collect the scheduled items, and an order on security.</td></tr>
<tr><td>Verification</td><td>Signed and verified in the way the Code of Civil Procedure requires for a plaint, as Section 372(1) directs.</td></tr>
</table>
<h2>Which court, court fee and procedure</h2>
<ul>
<li><strong>Court:</strong> the District Judge within whose jurisdiction the deceased ordinarily resided at death or, if there was no fixed residence, where any part of the property is found (Section 371). A State Government may invest a lower civil court with this power (Section 388).</li>
<li><strong>Court fee:</strong> charged on the value of the debts and securities at the rate fixed by the State's court-fees law. The rate varies from State to State, so check the current schedule for your State.</li>
<li><strong>Notice and hearing:</strong> the court fixes a date, issues notice, and decides the right to the certificate (Section 373).</li>
<li><strong>Security:</strong> the court may require the holder to give a bond with sureties (Section 375).</li>
<li><strong>Effect:</strong> payment of a debt to the holder of the certificate is a good discharge to the person who pays (Section 381).</li>
</ul>
<h2>Succession certificate, legal heir certificate and letters of administration</h2>
<table>
<tr><th>Document</th><th>Issued by</th><th>Used for</th></tr>
<tr><td>Succession certificate</td><td>Civil court, under Section 372 of the Indian Succession Act</td><td>Collecting debts and securities of the deceased, such as deposits and shares. It does not cover immovable property.</td></tr>
<tr><td>Legal heir certificate</td><td>Revenue authorities, under State procedure</td><td>Showing who the heirs are, for pensions, utility transfers and similar purposes.</td></tr>
<tr><td>Probate or letters of administration</td><td>Civil court, under the same Act</td><td>Administering the estate under a will (probate) or without one (letters of administration).</td></tr>
</table>
<h2>Succession certificate format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished petition as a Word file and as a PDF. A succession certificate petition before a District Court can also be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese.</p>
<h2>Draft it in DifAi</h2>
<p>Tell DifAi who died, when and where, the family members, and the deposits and shares to be collected. It asks for anything missing, such as an heir's address or an account number, and never invents a fact: what you have not told it stays as a marked blank. Download it in Word or PDF, and follow the case with <a href="/ecourts-case-status">eCourts case status</a>. See also <a href="/legal-drafting-software-india">legal drafting software</a>.</p>`,
    faq: [
      { q: 'Which court grants a succession certificate?', a: 'The District Judge within whose jurisdiction the deceased ordinarily resided at the time of death or, if there was no fixed residence, where any part of the property is found (Section 371, Indian Succession Act, 1925). A State may invest a lower civil court with this power under Section 388.' },
      { q: 'Does a succession certificate cover land or a house?', a: 'No. A succession certificate covers debts and securities, such as bank deposits, shares and other money due to the deceased. Immovable property is not collected under it.' },
      { q: 'What is the court fee for a succession certificate?', a: "It is charged on the value of the debts and securities, at the rate set by the State's court-fees law. The rate differs between States, so check the current schedule before filing." },
    ],
    sources: [
      { label: 'Indian Succession Act, 1925, Sections 370 to 375, 381 and 388 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2385' },
    ],
    checkedAgainst: 'the Indian Succession Act, 1925, Part X (Sections 370 to 390)',
    cta: 'Draft a succession certificate petition with DifAi',
  },
  {
    slug: 'lease-deed-format',
    kind: 'format',
    crumb: 'Lease deed format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Lease Deed Format: Commercial and Long-Term Lease | DifAi',
    description: `Lease deed format for shops, offices and long leases: term, escalation, lock-in, deposit and registration. ${FREE}`,
    h1: 'Lease deed format for commercial and long-term leases',
    answer:
      'A lease deed transfers the right to use immovable property for a fixed term in return for rent or a premium, under Sections 105 to 107 of the Transfer of Property Act, 1882. It sets out the parties, premises, term, rent, escalation, deposit, use, maintenance, lock-in, termination and handover. A lease from year to year or for more than one year can be made only by a registered instrument.',
    body: `
<h2>The format</h2>
<pre class="format">LEASE DEED

THIS DEED OF LEASE is made and executed at [Place] on [Date]
BETWEEN
[Name of the lessor], [S/o, D/o or W/o, or company acting through
its authorised signatory], [address] (hereinafter called the
"LESSOR", which expression shall, unless repugnant to the context,
include [his/her/its] heirs, executors, administrators, successors
and assigns) of the ONE PART;
AND
[Name of the lessee], [description], [address] (hereinafter called
the "LESSEE", which expression shall, unless repugnant to the
context, include [his/her/its] heirs, successors and permitted
assigns) of the OTHER PART.

WHEREAS the Lessor is the absolute owner of the premises more fully
described in the Schedule hereunder (the "Demised Premises");
AND WHEREAS the Lessee has requested the Lessor to grant a lease of
the Demised Premises [for use as a commercial shop / office /
warehouse, or for the purpose of (purpose)], and the Lessor has
agreed to do so on the terms hereinafter set out;

NOW THIS DEED OF LEASE WITNESSETH AS FOLLOWS:
1. TERM: The Lessor hereby demises the Demised Premises unto the
   Lessee for a term of [number] years commencing on [start date]
   and ending on [end date].
2. RENT: The Lessee shall pay the Lessor a monthly rent of
   Rs. [amount]/- (Rupees [in words] only) [plus GST, if payable],
   on or before the [day] day of every month.
3. ESCALATION: The monthly rent shall be enhanced by [percentage]
   every [period] from the commencement date.
4. SECURITY DEPOSIT: The Lessee has paid the Lessor Rs. [amount]/-
   as a security deposit carrying no interest, refundable on the expiry
   or earlier termination of the lease, on delivery of vacant
   possession, after adjusting any arrears of rent and charges due.
5. ELECTRICITY: The Lessee shall pay the electricity charges for
   the period of the lease, as per the meter reading, directly to
   the authority concerned.
6. USE: The Lessee shall use the Demised Premises only [for the
   stated purpose], and for no unlawful purpose.
7. NO SUB-LETTING: The Lessee shall not sub-let, assign or part
   with possession of the Demised Premises or any part of it
   without the prior written consent of the Lessor.
8. MAINTENANCE: The Lessee shall keep the Demised Premises in good
   and tenantable condition, reasonable wear and tear excepted, and
   shall make no structural alteration without the written consent
   of the Lessor.
9. LESSOR'S COVENANTS: The Lessor shall pay the property tax and
   other statutory levies; and the Lessee, paying the rent and
   observing these covenants, shall peaceably hold and enjoy the
   Demised Premises during the term without interruption by the
   Lessor or any person claiming through the Lessor.
10. TERMINATION: Either party may terminate this lease by giving
    the other [number] months' notice in writing [, but not before
    the end of a lock-in period of [number] months].
11. DELIVERY OF POSSESSION: On the expiry or earlier termination of
    the lease, the Lessee shall deliver vacant and peaceful
    possession of the Demised Premises to the Lessor.
[12. STATE TENANCY LAW: clause required by the tenancy law of the
    State where the premises are, if any.]
[Further clauses, if agreed: fit-out period without rent, renewal
 option, common area maintenance charges, insurance, signage,
 indemnity, dispute resolution.]

SCHEDULE (DEMISED PREMISES)
[Door No. or unit, floor, built-up area in sq. ft., survey number,
street, locality, city, with car parks, fittings and fixtures]

IN WITNESS WHEREOF the parties hereto have signed this deed of
lease on the date and at the place first above written, in the
presence of the following witnesses.

LESSOR                                 LESSEE
([Name])                               ([Name])

WITNESSES (name, parentage and address):
1. [Witness 1]
2. [Witness 2]

[NOTE: A lease for a term exceeding one year can be made only by a
registered instrument (s.107, Transfer of Property Act, 1882;
s.17(1)(d), Registration Act, 1908). Stamp duty is payable as
applicable in [State].]</pre>
<h2>Parts of a lease deed</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Parties</td><td>Names, parentage and addresses of lessor and lessee. For a company or firm, name it and the officer or partner signing, with the authority (board resolution or letter).</td></tr>
<tr><td>Recitals</td><td>The lessor's ownership and the purpose of the lease: shop, office, warehouse, factory or residence.</td></tr>
<tr><td>Term</td><td>Number of years, start date and end date. A term over one year makes registration compulsory.</td></tr>
<tr><td>Rent and escalation</td><td>Monthly rent in figures and words, due date, whether GST is extra, and the agreed increase (for example, a percentage every year or every three years).</td></tr>
<tr><td>Security deposit</td><td>Amount, that it carries no interest (if so agreed), and how and when it is refunded.</td></tr>
<tr><td>Use and restrictions</td><td>Permitted use, no sub-letting or assignment without consent, no structural changes without consent.</td></tr>
<tr><td>Charges and maintenance</td><td>Who pays electricity, water, maintenance, common area charges and property tax.</td></tr>
<tr><td>Lock-in and termination</td><td>Any lock-in period during which neither side may end the lease, and the notice period after it.</td></tr>
<tr><td>Commercial clauses</td><td>Fit-out period, renewal option, insurance, signage, indemnity and how disputes will be resolved, where agreed.</td></tr>
<tr><td>Schedule</td><td>A full description of the premises, including area, floor, car parks and fittings.</td></tr>
<tr><td>Execution</td><td>Signatures of both lessor and lessee, and two attesting witnesses.</td></tr>
</table>
<h2>Lease deed format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished deed as a Word file and as a PDF. A lease deed is not a High Court document, so DifAi can also give it in any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. Check which language the registration office accepts.</p>
<h2>Lease deed or rent agreement?</h2>
<p>Both are leases under Section 105 of the Transfer of Property Act. "Rent agreement" usually means a short residential tenancy of 11 months. "Lease deed" is the usual name for a longer lease, often of a shop, office, godown or factory, which has to be registered and carries terms a short tenancy does not need, such as lock-in, escalation and fit-out.</p>
<h2>Registration and stamp duty</h2>
<ul>
<li><strong>Registration.</strong> Section 107 of the Transfer of Property Act says a lease from year to year, for any term exceeding one year, or reserving a yearly rent, can be made only by a registered instrument. Section 17(1)(d) of the Registration Act, 1908 makes such leases compulsorily registrable.</li>
<li><strong>Both sign.</strong> Where a lease is made by a registered instrument, Section 107 requires it to be executed by both the lessor and the lessee.</li>
<li><strong>Time to register.</strong> Under Section 23 of the Registration Act, the deed must be presented for registration within four months of execution.</li>
<li><strong>If it is not registered.</strong> Under Section 49 of the Registration Act, a document that had to be registered but was not does not affect the property and cannot be received as evidence of the lease, though it may be used for a collateral purpose.</li>
<li><strong>Stamp duty</strong> is set by each State. The rate usually depends on the term and on the rent, premium and deposit, so check the State's stamp schedule before execution.</li>
<li><strong>Terms the deed leaves out.</strong> Where the deed is silent, Section 108 of the Transfer of Property Act supplies the rights and duties of lessor and lessee, and Section 111 sets out how a lease ends. Write the terms you want rather than rely on these defaults.</li>
<li><strong>Tamil Nadu.</strong> The Tamil Nadu Regulation of Rights and Responsibilities of Landlords and Tenants Act, 2017 requires the tenancy agreement to be intimated to the Rent Authority. DifAi adds that clause for premises in Tamil Nadu.</li>
</ul>
<h2>Draft it in DifAi</h2>
<p>Give DifAi the parties, the premises, the term, the rent and the commercial terms, and it drafts the lease deed in this layout. It asks for anything missing, never invents facts, and leaves unknown details as marked blanks. Download it in Word or PDF. To check a lease drafted by the other side, use <a href="/contract-review">contract review</a>; see also <a href="/legal-drafting-software-india">legal drafting software</a>.</p>`,
    faq: [
      { q: 'What is the difference between a lease deed and a rent agreement?', a: 'In law both are leases under the Transfer of Property Act. A rent agreement usually means a short residential tenancy of 11 months. A lease deed usually means a longer or commercial lease, which must be registered if it runs for more than one year.' },
      { q: 'Is registration compulsory for a three-year lease?', a: 'Yes. Under Section 107 of the Transfer of Property Act and Section 17(1)(d) of the Registration Act, 1908, a lease for any term exceeding one year can be made only by a registered instrument, signed by both lessor and lessee.' },
      { q: 'What happens if a long lease is not registered?', a: 'Under Section 49 of the Registration Act, an unregistered document that had to be registered does not affect the property and cannot be received as evidence of the lease. It may still be used for a collateral purpose.' },
    ],
    sources: [
      { label: 'Transfer of Property Act, 1882, Sections 105 to 108 and 111 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/12924' },
      { label: 'Registration Act, 1908, Sections 17, 23 and 49 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2190' },
    ],
    checkedAgainst: 'the Transfer of Property Act, 1882 and the Registration Act, 1908',
    cta: 'Draft a lease deed with DifAi',
  },
  {
    slug: 'eviction-notice-format',
    kind: 'format',
    crumb: 'Eviction notice format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Eviction Notice Format: Section 106 TPA Notice | DifAi',
    description: `Eviction notice to a tenant under Section 106 TPA: the notice period, the format, and how to serve the notice. ${FREE}`,
    h1: 'Eviction notice format (notice to quit under Section 106 TPA)',
    answer:
      'An eviction notice, or notice to quit, ends a lease of immovable property under Section 106 of the Transfer of Property Act, 1882. Unless the contract or local law says otherwise, a month-to-month tenancy ends on 15 days\' notice and a year-to-year agricultural or manufacturing lease on six months\' notice, counted from receipt. It names the landlord, tenant, premises and rent, ends the tenancy and demands vacant possession.',
    body: `
<h2>The format</h2>
<pre class="format">NOTICE OF EJECTMENT UNDER SECTION 106 OF THE
TRANSFER OF PROPERTY ACT, 1882

[Name of the advocate]
Advocate
[Chamber address]
Ph. [Phone number]

REGD. POST A/D / [Speed Post]
Dated: [Date of the notice]

To,
[Name of the tenant],
[Address of the tenant]

SUB: NOTICE UNDER SECTION 106 OF THE TRANSFER OF PROPERTY ACT,
     1882 FOR EJECTMENT

Dear Sir/Madam,
Under instructions from and on behalf of my client [Name of the
landlord], [S/o, D/o or W/o], residing at [address] (hereinafter
referred to as 'my client'), I serve you with the following notice:

1. That [description of the premises: door number, floor, portion,
   street, locality, city] is owned by my client, and you were
   inducted as a tenant therein at a monthly rent of
   Rs. [amount]/-.
2. That I hereby give you notice under Section 106 of the Transfer
   of Property Act, 1882 terminating your tenancy of the said
   premises, of which you are in possession as a monthly tenant
   under my client, and call upon you to quit and vacate the
   premises on the expiry of fifteen days from the date of receipt
   of this notice, or on [date to quit], whichever is later.
3. That on the expiry of the said period the tenancy shall stand
   terminated and the relationship of landlord and tenant between
   my client and you shall cease.
4. That you are called upon to deliver vacant possession of the
   said premises to my client on the said date.
5. That in case of your failure to quit, you will be treated as a
   trespasser and ejected through due process of law, and shall be
   liable to pay damages [at the rate of Rs. (amount) per month]
   until eviction.

Yours faithfully,

[Name of the advocate]
Advocate
Place: [Place]

Copy kept in my office for future reference and use.</pre>
<h2>Parts of an eviction notice</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Advocate's heading and mode of dispatch</td><td>Name, chamber address and phone, and how the notice is sent (registered post with acknowledgement due, speed post, or by hand).</td></tr>
<tr><td>Addressee</td><td>The tenant's full name and the address of the premises or residence. Send a separate copy to each tenant if there are several.</td></tr>
<tr><td>Client</td><td>The landlord's name, parentage and address.</td></tr>
<tr><td>Premises and tenancy</td><td>A clear description of the premises, the landlord's ownership, and the monthly rent.</td></tr>
<tr><td>Termination</td><td>That the tenancy is terminated under Section 106, and the date by which the tenant must quit, at least the notice period after receipt.</td></tr>
<tr><td>Demand for possession</td><td>A demand to hand over vacant possession on that date.</td></tr>
<tr><td>Consequences</td><td>That the landlord will take legal action and claim damages for use and occupation after the date to quit.</td></tr>
<tr><td>Signature</td><td>The advocate's signature, place, and a note that an office copy is kept.</td></tr>
</table>
<h2>Eviction notice format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished notice as a Word file and as a PDF. An eviction notice is not a High Court document, so DifAi can also give it in any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese.</p>
<h2>Notice period under Section 106</h2>
<table>
<tr><th>Kind of lease</th><th>Notice to end it</th></tr>
<tr><td>Lease for agricultural or manufacturing purposes (deemed year to year)</td><td>Six months</td></tr>
<tr><td>Lease for any other purpose, such as a house or shop (deemed month to month)</td><td>15 days</td></tr>
<tr><td>Lease where the contract or a local law fixes a period</td><td>The period in the contract or local law</td></tr>
</table>
<ul>
<li>Since the 2002 amendment to Section 106, the notice period runs from the date the tenant receives the notice. The notice no longer has to expire with the end of a month of the tenancy.</li>
<li>Under Section 106(3), a notice is not invalid only because the period it gives falls short, if the suit or proceeding is filed after the full period has run.</li>
<li>When the notice period expires, the lease ends under Section 111(h).</li>
</ul>
<h2>How to serve the notice</h2>
<p>Section 106(4) requires the notice to be in writing and signed by or on behalf of the person giving it. It must be sent by post, or tendered or delivered personally to the tenant or to a member of the tenant's family or a servant at the tenant's residence. If that is not practicable, it may be affixed to a conspicuous part of the property. Keep the postal receipt, tracking record and acknowledgement card as proof. Under Section 27 of the General Clauses Act, 1897, service by registered post to the correct address is presumed. See <a href="/how-to-send-legal-notice-india">how to send a legal notice</a>.</p>
<h2>Rent control laws</h2>
<p>Where the premises are covered by a State rent control or tenancy law, that law usually decides the grounds for eviction and the forum, such as a Rent Controller or Rent Court. A Section 106 notice alone may not be enough there. Where no such law applies, a tenant who does not leave after the notice expires is removed by a suit for eviction and damages in the civil court, not by force.</p>
<h2>Draft it in DifAi</h2>
<p>Tell DifAi who the landlord and tenant are, the premises, the rent and the date by which the tenant must leave, and it drafts the notice in this layout. It asks for anything missing, never invents facts, and leaves unknown details as marked blanks. Download it in Word or PDF. See <a href="/legal-notice-drafting">legal notice drafting</a>.</p>`,
    faq: [
      { q: 'How many days\' notice must a landlord give a tenant?', a: 'Under Section 106 of the Transfer of Property Act, 15 days for a month-to-month tenancy, such as a house or shop, and six months for a year-to-year agricultural or manufacturing lease, counted from receipt. A contract or local law can fix a different period.' },
      { q: 'Must the notice end with the end of a month of the tenancy?', a: 'No. Since the 2002 amendment, the period runs from the date the tenant receives the notice. A notice that gives too short a period is not invalid if the suit is filed after the full period has run.' },
      { q: 'Can the landlord evict the tenant once the notice expires?', a: 'Not by force. If the tenant stays on, the landlord must file a suit for eviction in the civil court or, where a State rent law applies, an eviction petition under that law.' },
    ],
    sources: [
      { label: 'Transfer of Property Act, 1882, Sections 106 and 111 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/12924' },
      { label: 'General Clauses Act, 1897, Section 27 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2328' },
    ],
    checkedAgainst: 'the Transfer of Property Act, 1882 and the General Clauses Act, 1897',
    cta: 'Draft an eviction notice with DifAi',
  },
  {
    slug: 'domestic-violence-complaint-format',
    kind: 'format',
    crumb: 'Domestic violence complaint format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Domestic Violence Complaint Format, Section 12 | DifAi',
    description: `Section 12 DV Act application format: domestic relationship, incidents, reliefs under Sections 18 to 22, affidavit. ${FREE}`,
    h1: 'Domestic violence complaint format (Section 12 DV Act)',
    answer:
      'A domestic violence complaint is an application to the Magistrate under Section 12 of the Protection of Women from Domestic Violence Act, 2005, filed by the aggrieved woman, a Protection Officer or someone on her behalf. It states the domestic relationship, the shared household, the incidents of violence with dates, and the reliefs sought under Sections 18 to 22, with interim relief under Section 23 and a supporting affidavit.',
    body: `
<h2>The format</h2>
<pre class="format">IN THE COURT OF THE [JUDICIAL MAGISTRATE OF THE FIRST CLASS /
METROPOLITAN MAGISTRATE], [PLACE]

D.V.C. No. ______ of [Year]

[Name of the aggrieved person], aged about [age] years,
residing at [address]              ... Petitioner/Aggrieved Person

-Vs-

1. [Name of the respondent], [relationship, e.g. husband]
2. [Name of the respondent], [relationship, e.g. husband's mother]
All residing at [address]                        ... Respondents

PETITION FILED UNDER SECTION 12 OF THE PROTECTION OF WOMEN FROM
DOMESTIC VIOLENCE ACT, 2005

MOST RESPECTFULLY SHOWETH:
1. The aggrieved person is [name].
2. The respondents are (1) [name] and (2) [name]. The domestic
   relationship is established: [marriage on (date) at (place), or
   relationship in the nature of marriage, or relationship by
   blood or adoption, and the period of living together].
3. SHARED HOUSEHOLD: [address of the shared household, and who
   owns or rents it]. The aggrieved person has the right to reside
   in the shared household under Section 17 of the Protection of
   Women from Domestic Violence Act, 2005, whether or not she has
   any right, title or beneficial interest in it.
4. DOMESTIC INCIDENTS:
   - [physical / sexual / verbal and emotional / economic abuse]
     on [date]: [what happened, where, and who was present].
   - [next incident, with date]
5. RELIEFS SOUGHT:
   (1) Protection order under Section 18: [facts supporting it].
   (2) Residence order under Section 19: [facts supporting it].
   (3) Monetary relief under Section 20: [expenses, losses,
       maintenance needed, and the respondent's means].
   (4) Custody order under Section 21: [name and age of the child].
   (5) Compensation under Section 22: [injuries and mental
       distress suffered].
6. Interim relief under Section 23 is sought pending disposal.
7. JURISDICTION: This Hon'ble Court has jurisdiction under Section
   27 of the Act: [the aggrieved person resides, the respondent
   resides, or the cause of action arose within its limits].

PRAYER:
It is therefore prayed that this Hon'ble Court may be pleased to:
(a) pass a protection order under Section 18 of the Act prohibiting
    the respondents from committing any act of domestic violence
    against the aggrieved person;
(b) pass a residence order under Section 19 of the Act restraining
    the respondents from dispossessing the aggrieved person from
    the shared household;
(c) direct the respondents to pay monetary relief under Section 20
    of the Act of Rs. [amount] [per month];
(d) grant temporary custody of the child to the aggrieved person
    under Section 21 of the Act;
(e) direct the respondents to pay compensation and damages under
    Section 22 of the Act;
(f) grant interim and ex parte relief under Section 23 of the Act
    pending disposal of this petition; and
(g) pass such further or other orders as this Hon'ble Court may
    deem fit and proper in the circumstances of the case, and thus
    render justice.

PETITIONER / AGGRIEVED PERSON
Place: [Place]
Date:  [Date]                             Counsel for the Petitioner

AFFIDAVIT FILED IN SUPPORT OF THE PETITION
I, [name of the aggrieved person], aged about [age] years, residing
at [address], do hereby solemnly affirm and sincerely state as
follows:
1. I am the petitioner / aggrieved person herein and as such I am
   well acquainted with the facts of the case.
2. The domestic incidents and the other facts stated in the
   accompanying petition are true to my knowledge, and I adopt
   them as part of this affidavit.
3. For the reasons stated therein, I pray that this Hon'ble Court
   may be pleased to grant the reliefs prayed for in the petition.

VERIFICATION: I, the deponent above named, verify that the contents
of this affidavit are true and correct to my knowledge, information
and belief, and that nothing material has been concealed.
Solemnly affirmed at [Place] on [Date].
                                                        DEPONENT
BEFORE ME,
ADVOCATE / NOTARY PUBLIC</pre>
<h2>Parts of a domestic violence complaint</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The Magistrate's court, the case number blank, the aggrieved person and each respondent with their relationship to her.</td></tr>
<tr><td>Domestic relationship</td><td>Marriage, a relationship in the nature of marriage, or relation by blood or adoption, and when they lived together in a shared household. Without this the application fails.</td></tr>
<tr><td>Shared household</td><td>Address and ownership. Needed if a residence order is sought.</td></tr>
<tr><td>Domestic incidents</td><td>Each incident with date, place and kind of abuse: physical, sexual, verbal and emotional, or economic.</td></tr>
<tr><td>Reliefs sought</td><td>Each order sought under Sections 18 to 22, with the facts that support it. Do not ask for a relief the facts do not support.</td></tr>
<tr><td>Interim relief</td><td>Interim or ex parte orders under Section 23 pending disposal.</td></tr>
<tr><td>Jurisdiction</td><td>Why this Magistrate can hear it under Section 27.</td></tr>
<tr><td>Prayer</td><td>One lettered clause for each order sought.</td></tr>
<tr><td>Affidavit</td><td>The aggrieved person's affidavit adopting the facts, with verification.</td></tr>
</table>
<h2>Domestic violence complaint format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished application as a Word file and as a PDF. It is filed before a Magistrate, not a High Court, so DifAi can also give it in any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese.</p>
<h2>Who files, where, and the Protection Officer</h2>
<ul>
<li><strong>Who can file.</strong> Under Section 12(1), the aggrieved person, a Protection Officer, or any other person on her behalf.</li>
<li><strong>Which court.</strong> Under Section 27, a Judicial Magistrate of the first class or Metropolitan Magistrate within whose limits the aggrieved person permanently or temporarily resides, carries on business or is employed, or the respondent resides, carries on business or is employed, or the cause of action arose.</li>
<li><strong>Domestic Incident Report (DIR).</strong> A Protection Officer records domestic violence in a Domestic Incident Report. Before passing an order, the Magistrate must take into account any DIR received from the Protection Officer or a service provider. Refer to the DIR in the application if one has been made.</li>
<li><strong>Prescribed form.</strong> The Protection of Women from Domestic Violence Rules, 2006 give a form for the Section 12 application (Form II). Many courts accept a petition in the layout above that covers the same points.</li>
<li><strong>Time.</strong> The first hearing is ordinarily fixed within three days of receipt (Section 12(4)), and the Magistrate is to try to dispose of the application within sixty days of the first hearing (Section 12(5)).</li>
<li><strong>Appeal.</strong> An appeal lies to the Court of Session within thirty days under Section 29.</li>
</ul>
<h2>DV Act application or criminal complaint?</h2>
<p>The DV Act gives civil-type reliefs: protection, residence, money, custody and compensation. Cruelty by a husband or his relatives is a separate offence under Section 85 of the Bharatiya Nyaya Sanhita, 2023 (old Section 498A IPC), set in motion by a police complaint. The two can run side by side. Under Section 26, the same reliefs can also be sought in a pending civil, family or criminal case. Breach of a protection order is itself an offence under Section 31.</p>
<h2>Draft it in DifAi</h2>
<p>Describe the relationship, the household and what happened, and DifAi drafts the application in this layout with the reliefs the facts support. It asks for anything missing, never invents facts, and leaves unknown details as marked blanks. Download it in Word or PDF. Track the case afterwards with <a href="/ecourts-case-status">eCourts case status</a>.</p>`,
    faq: [
      { q: 'Who can file a domestic violence case?', a: 'A woman who is or has been in a domestic relationship with the respondent and alleges domestic violence. Under Section 12, the application can be filed by her, by a Protection Officer, or by any other person on her behalf.' },
      { q: 'Where is a domestic violence application filed?', a: 'Before a Judicial Magistrate of the first class or Metropolitan Magistrate where the woman lives, even temporarily, or works, or where the respondent lives or works, or where the cause of action arose, under Section 27.' },
      { q: 'Is a DV case the same as a Section 498A complaint?', a: 'No. A DV Act application seeks protection, residence, money, custody and compensation orders from a Magistrate. Cruelty is a separate offence under Section 85 of the Bharatiya Nyaya Sanhita (old Section 498A IPC). Both can be pursued.' },
    ],
    sources: [
      { label: 'Protection of Women from Domestic Violence Act, 2005, Sections 12, 17 to 23, 26, 27, 29 and 31 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2021' },
    ],
    checkedAgainst: 'the Protection of Women from Domestic Violence Act, 2005 and the Bharatiya Nyaya Sanhita, 2023',
    cta: 'Draft a domestic violence application with DifAi',
  },
  {
    slug: 'mact-claim-petition-format',
    kind: 'format',
    crumb: 'MACT claim petition format',
    updated: '2026-12-01',
    published: '2026-11-30',
    title: 'MACT Claim Petition Format: Section 166 MV Act | DifAi',
    description: `MACT claim petition format under Section 166 MV Act for death and injury cases, with the documents to file. ${FREE}`,
    h1: 'MACT claim petition format (Section 166 Motor Vehicles Act)',
    answer:
      'A MACT claim petition is an application for compensation under Section 166 of the Motor Vehicles Act, 1988, filed before the Motor Accidents Claims Tribunal by the injured person or the legal representatives of a person killed. It names the driver, owner and insurer, and sets out the accident, negligence, FIR details, the victim\'s age and income, a head-wise computation, jurisdiction and prayer, with verification and affidavit.',
    body: `
<h2>The format</h2>
<pre class="format">BEFORE THE MOTOR ACCIDENTS CLAIMS TRIBUNAL, [PLACE]

M.C.O.P. No. ______ of [Year]

1. [Name of the claimant], aged [age], [relationship to the
   deceased, e.g. wife], residing at [address]
2. [Name of the claimant], aged [age], [relationship], residing at
   [address]                                     ... Petitioners

-Vs-

1. [Name of the driver], [address] (driver of the vehicle)
2. [Name of the owner], [address] (owner of the vehicle)
3. [Name of the insurance company], [branch address]
   (insurer of the vehicle)                      ... Respondents

CLAIM PETITION FILED UNDER SECTION 166 OF THE MOTOR VEHICLES
ACT, 1988

MOST RESPECTFULLY SHOWETH:
1. The claimants are [names], being the [dependants of the
   deceased / injured person].
2. [How the accident happened: date, time and place, the vehicles
   involved, their direction of travel, and what the victim was
   doing at the time.]
3. The accident on [date] was caused by the rash and negligent
   driving of the offending vehicle.
4. FIR and police proceedings: [Crime No.], [Police Station],
   [offences registered], [charge sheet filed or not].
5. Vehicle [registration number]; driver [name] (1st respondent);
   owner [name] (2nd respondent); insurer [name] (policy No.
   [number], valid from [date] to [date]) (3rd respondent). The
   3rd respondent, as insurer of the offending vehicle, is liable
   to indemnify the 2nd respondent and to satisfy the award.
6. Victim: aged [age], [occupation], annual income Rs. [amount]/-
   [proof of income: salary certificate / income tax return /
   other].
7. COMPUTATION:
   [Death: annual income, addition for future prospects,
    deduction towards personal expenses, multiplicand, multiplier
    for the age of the deceased, loss of dependency, and the
    conventional heads.]
   [Injury: medical and treatment expenses, attendant charges,
    loss of earnings, loss of earning capacity for permanent
    disability, pain and suffering.]
   TOTAL Rs. [amount]/-.
8. JURISDICTION: [The accident occurred at (place) / the claimants
   reside at (place) / the respondent resides at (place)], within
   the jurisdiction of this Tribunal under Section 166(2) of the
   Motor Vehicles Act, 1988.
9. TIME OF FILING: [statement on when the petition is filed, after
   checking the current position on time limits].

PRAYER:
It is therefore prayed that this Hon'ble Tribunal may be pleased to:
(a) award compensation of Rs. [amount]/- to the petitioners,
    jointly and severally against the respondents, the 3rd
    respondent being liable to indemnify the 2nd respondent under
    the policy;
(b) award interest on the said amount from the date of the petition
    till realisation, and the costs of this petition; and
(c) pass such further or other orders as this Hon'ble Tribunal may
    deem fit and proper in the circumstances of the case, and thus
    render justice.

PETITIONERS
Place: [Place]
Date:  [Date]                          Counsel for the Petitioners

VERIFICATION:
We, the petitioners above named, do hereby verify that the contents
of paras 1 to 9 above are true to our knowledge, information and
belief, and that nothing material has been concealed.
Verified at [Place] on [Date].
                                                     PETITIONERS

AFFIDAVIT OF THE 1st PETITIONER IN SUPPORT OF THE CLAIM PETITION
I, [name], the 1st petitioner herein, do hereby solemnly affirm and
sincerely state that the facts stated in the accompanying claim
petition are true to my knowledge, that I adopt them as part of
this affidavit, and that I swear it for myself and on behalf of the
other petitioners.
Solemnly affirmed at [Place] on [Date].
                                                        DEPONENT
BEFORE ME,
ADVOCATE / NOTARY PUBLIC</pre>
<h2>Parts of a MACT claim petition</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The Tribunal, the M.C.O.P. number blank, every claimant with age, relationship and address, and the driver, owner and insurer as respondents.</td></tr>
<tr><td>Claimants</td><td>Who is claiming: the injured person, or the legal representatives of the deceased. Legal representatives who do not join must be added as respondents.</td></tr>
<tr><td>Accident</td><td>Date, time, place, vehicles and how it happened, in plain sequence.</td></tr>
<tr><td>Negligence</td><td>That the accident was caused by rash and negligent driving of the offending vehicle, stated expressly.</td></tr>
<tr><td>FIR and police case</td><td>Crime number, police station, offences and the stage of the case.</td></tr>
<tr><td>Vehicle and insurance</td><td>Registration number, driver, owner, insurer, policy number and validity on the accident date.</td></tr>
<tr><td>Victim's particulars</td><td>Age, occupation, income and how the income is proved. Say so if there is no documentary proof.</td></tr>
<tr><td>Computation</td><td>Each head of compensation with figures, and a total that adds up.</td></tr>
<tr><td>Jurisdiction</td><td>The ground under Section 166(2) on which this Tribunal can hear the claim.</td></tr>
<tr><td>Prayer, verification and affidavit</td><td>The amount claimed with interest and costs, the claimants' verification, and the 1st petitioner's affidavit.</td></tr>
</table>
<h2>MACT claim petition format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished petition as a Word file and as a PDF. It is filed before the Claims Tribunal, not a High Court, so DifAi can also give it in any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. An appeal from the Tribunal's award goes to the High Court and stays in English.</p>
<h2>Who can claim, where, and when</h2>
<ul>
<li><strong>Who can claim.</strong> Under Section 166(1): the injured person, the owner of damaged property, all or any of the legal representatives of a person killed, or an agent authorised by them.</li>
<li><strong>Which Tribunal.</strong> Under Section 166(2), at the claimant's option: the Tribunal for the area where the accident occurred, or where the claimant resides or carries on business, or where the respondent resides.</li>
<li><strong>Police accident report.</strong> The Act also lets the Tribunal treat the accident report forwarded by the police as a claim application. Check whether one has already been registered before filing.</li>
<li><strong>Time limits.</strong> Section 166(3), inserted in 2019, requires the claim within six months of the accident. In November 2025 the Supreme Court stayed its operation by an interim order while a challenge to it is pending, and directed that no claim be dismissed as time-barred. Check the current position before filing, and state the accident date and filing date in the petition.</li>
</ul>
<h2>Documents to file with the claim petition</h2>
<ul>
<li>FIR, and the charge sheet if filed</li>
<li>Wound certificate, medical records, discharge summary and bills (injury)</li>
<li>Post-mortem report, death certificate and proof of legal heirship (death)</li>
<li>Disability certificate, where permanent disability is claimed</li>
<li>Proof of age and income: school certificate or Aadhaar, salary slips, income tax returns, business records</li>
<li>Vehicle papers: registration certificate, insurance policy and driving licence, and the motor vehicle inspector's report if any</li>
</ul>
<h2>Draft it in DifAi</h2>
<p>Describe the accident, the victim and the vehicle, and DifAi drafts the claim petition in this layout with the computation set out head by head. It asks for anything missing, never invents facts, and leaves unknown details as marked blanks. Download it in Word or PDF. Track the M.C.O.P. afterwards with <a href="/ecourts-case-status">eCourts case status</a>.</p>`,
    faq: [
      { q: 'Who can file a MACT claim petition?', a: 'Under Section 166(1) of the Motor Vehicles Act, the injured person, the owner of damaged property, all or any of the legal representatives of a person killed, or an agent they authorise. Legal representatives who do not join are made respondents.' },
      { q: 'Where is a MACT claim filed?', a: 'At the claimant\'s option, before the Claims Tribunal for the area where the accident occurred, where the claimant resides or carries on business, or where the respondent resides, under Section 166(2).' },
      { q: 'Why is the insurance company made a party?', a: 'The insurer of the offending vehicle is impleaded so that the award can be enforced against it under the policy. Give the policy number and show it was valid on the date of the accident.' },
    ],
    sources: [
      { label: 'Motor Vehicles Act, 1988, Sections 165 and 166 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1798' },
    ],
    checkedAgainst: 'the Motor Vehicles Act, 1988',
    cta: 'Draft a MACT claim petition with DifAi',
  },
  {
    slug: 'contempt-petition-format',
    kind: 'format',
    crumb: 'Contempt petition format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Contempt Petition Format: Civil Contempt, High Court | DifAi',
    description: `Civil contempt petition format for wilful disobedience of a court order, with the one-year limit and punishment. ${FREE}`,
    h1: 'Contempt petition format (civil contempt)',
    answer:
      'A contempt petition asks the court to punish a party for civil contempt, which Section 2(b) of the Contempt of Courts Act, 1971 defines as wilful disobedience of a judgment, decree, direction, order, writ or other process of a court, or wilful breach of an undertaking given to a court. It is usually filed in the High Court and recites the order, knowledge, disobedience, limitation and prayer.',
    body: `
<h2>The format</h2>
<pre class="format">IN THE HIGH COURT OF [JUDICATURE AT MADRAS / name of High Court]
[(BENCH), if any]

Cont.P. No. ______ of [Year]
in
[W.P. / C.S. / other case No.] of [Year]

[Name of the petitioner], residing at [address]   ... Petitioner

-Vs-

1. [Name of the officer], [designation], [office address]
2. [Name of the officer], [designation], [office address]
                                      ... Respondents/Contemnors

CONTEMPT PETITION FILED UNDER SECTIONS 10 TO 12 OF THE CONTEMPT OF
COURTS ACT, 1971

MOST RESPECTFULLY SHOWETH:
1. That in [case number] this Hon'ble Court, on [date of the
   order], passed [the order, e.g. a direction to consider and
   dispose of the petitioner's representation within eight weeks,
   or an order of status quo].
2. That the respondents/contemnors, in spite of the service and
   knowledge of the said order dated [date], [what they did or
   failed to do] on [date of the contempt].
3. That the respondents/contemnors have thereby knowingly and
   wilfully disobeyed the order of this Hon'ble Court and
   committed civil contempt within the meaning of Section 2(b) of
   the Contempt of Courts Act, 1971.
4. That the present petition is within one year of the date on
   which the contempt was committed (Section 20 of the Contempt of
   Courts Act, 1971).
5. That the cause of action arose when the contemnors, having been
   apprised of the order, failed to comply, and is a continuing one.

PRAYER:
It is therefore prayed that this Hon'ble Court may be pleased to
punish the respondents/contemnors under Sections 10 to 12 of the
Contempt of Courts Act, 1971 for wilful disobedience of the order
dated [date] in [case number], and direct the respondents to comply
with the said order forthwith, and pass such further or other
orders as this Hon'ble Court may deem fit and proper in the
circumstances of the case, and thus render justice.

PETITIONER
Place: [Place]
Date:  [Date]                             Counsel for the Petitioner

AFFIDAVIT FILED IN SUPPORT OF THE CONTEMPT PETITION
I, [name], [age, parentage and address of the deponent], do hereby
solemnly affirm and sincerely state as follows:
1. I am the petitioner herein and as such I am well acquainted with
   the facts of the case. I am competent to swear to this
   affidavit.
2. The facts stated in the accompanying petition are true to my
   knowledge, information and belief, and I adopt them as part of
   this affidavit.
3. For the reasons stated therein, I pray that this Hon'ble Court
   may be pleased to grant the relief prayed for in the petition.

VERIFICATION: I, the deponent above named, verify that the contents
of this affidavit are true and correct to my knowledge, information
and belief, and that nothing material has been concealed.
Solemnly affirmed at [Place] on [Date].
                                                        DEPONENT
BEFORE ME,
ADVOCATE / NOTARY PUBLIC</pre>
<h2>Parts of a contempt petition</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The High Court, the contempt petition number blank, and the case in which the order was passed.</td></tr>
<tr><td>Contemnors</td><td>Each contemnor named personally, with designation and address. Naming only an office or department is not enough.</td></tr>
<tr><td>The order</td><td>Case number, date and the exact direction that was disobeyed.</td></tr>
<tr><td>Knowledge</td><td>How the order was served on or communicated to each contemnor, with dates.</td></tr>
<tr><td>Disobedience</td><td>What the contemnor did, or failed to do, and when. Be specific.</td></tr>
<tr><td>Wilfulness</td><td>That the disobedience was knowing and wilful, which is what makes it civil contempt under Section 2(b).</td></tr>
<tr><td>Limitation</td><td>That the petition is filed within one year of the contempt (Section 20).</td></tr>
<tr><td>Prayer</td><td>Punishment of the contemnors and a direction to comply with the order.</td></tr>
<tr><td>Affidavit and annexures</td><td>The petitioner's affidavit, a copy of the order, proof of service or communication, and any representation and reminders.</td></tr>
</table>
<h2>Contempt petition format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished petition as a Word file and as a PDF. A contempt petition is filed in the High Court, so it stays in English; DifAi does not translate High Court or Supreme Court documents.</p>
<h2>Points to check before filing</h2>
<ul>
<li><strong>One-year limit.</strong> Under Section 20, no court may initiate contempt proceedings after one year from the date on which the contempt is alleged to have been committed. Count from the date of the disobedience, not the date of the order.</li>
<li><strong>Punishment.</strong> Under Section 12, simple imprisonment up to six months, or a fine up to two thousand rupees, or both. The contemnor may be discharged, or the punishment remitted, on an apology made to the court's satisfaction.</li>
<li><strong>Substantial interference.</strong> Under Section 13, no one is to be punished for contempt unless it substantially interferes, or tends substantially to interfere, with the due course of justice.</li>
<li><strong>Orders of subordinate courts.</strong> Under Section 10, the High Court has the same power to punish contempt of courts subordinate to it. For breach of a temporary injunction granted by a civil court, the usual remedy is an application under Order XXXIX Rule 2A CPC in that court. A decree is enforced by execution; see <a href="/limitation-period-execution-of-decree">limitation for execution of a decree</a>.</li>
<li><strong>Appeal.</strong> Section 19 gives an appeal as of right from an order of the High Court punishing for contempt: from a single Judge to a Bench of at least two Judges, and from a Bench to the Supreme Court.</li>
</ul>
<h2>Draft it in DifAi</h2>
<p>Give DifAi the order, the date it was served, and what the other side did or failed to do, and it drafts the contempt petition in this layout. It asks for anything missing, never invents facts, and leaves unknown details as marked blanks. Download it in Word or PDF. Track the main case and the contempt petition with <a href="/ecourts-case-status">eCourts case status</a>.</p>`,
    faq: [
      { q: 'What is the time limit for filing a contempt petition?', a: 'Section 20 of the Contempt of Courts Act, 1971 bars any court from initiating contempt proceedings after one year from the date on which the contempt is alleged to have been committed.' },
      { q: 'What is the punishment for civil contempt?', a: 'Under Section 12, simple imprisonment up to six months, or a fine up to two thousand rupees, or both. The court may discharge the contemnor or remit the punishment on an apology made to its satisfaction.' },
      { q: 'Can I file contempt for disobedience of a district court order?', a: 'The High Court can punish contempt of its subordinate courts under Section 10. For breach of a civil court\'s temporary injunction, the usual remedy is an application under Order XXXIX Rule 2A CPC in that court, and a decree is enforced by execution.' },
    ],
    sources: [
      { label: 'Contempt of Courts Act, 1971, Sections 2, 10, 12, 13, 19 and 20 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1514' },
      { label: 'Code of Civil Procedure, 1908, Order XXXIX Rule 2A (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
    ],
    checkedAgainst: 'the Contempt of Courts Act, 1971 and the Code of Civil Procedure, 1908',
    cta: 'Draft a contempt petition with DifAi',
  },
  {
    slug: 'transfer-petition-format',
    kind: 'format',
    crumb: 'Transfer petition format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Transfer Petition Format under Section 24 CPC | DifAi',
    description: `Transfer petition format under Section 24 CPC for the High Court or District Court, with grounds and affidavit. ${FREE}`,
    h1: 'Transfer petition format under Section 24 CPC',
    answer:
      'A civil transfer petition asks the High Court or the District Court to withdraw a suit, appeal or other proceeding from one subordinate court and send it to another, under Section 24 of the Code of Civil Procedure, 1908. Its parts are the cause title, the case and both courts, brief facts, grounds, a statement that no similar petition was filed, the prayer and an affidavit.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses for a transfer within one State. The example heading is a High Court, numbered as a Tr.C.M.P. as in the Madras High Court; for a transfer between courts in one district, address the Principal District Judge instead.</p>
<pre class="format">IN THE HIGH COURT OF JUDICATURE AT [PLACE]
(or: IN THE COURT OF THE PRINCIPAL DISTRICT JUDGE, [PLACE])
(CIVIL MISCELLANEOUS JURISDICTION)

Tr.C.M.P. No. ______ of [Year]

[Name of the petitioner], [son / daughter / wife of ____], aged about
[__] years, residing at [Address].        ... Petitioner/[Plaintiff / Defendant]

-Vs-

1. [Name of the respondent], [son / daughter / wife of ____],
   residing at [Address].
2. [Name of any other party to the case], residing at [Address].
                                          ... Respondents

PETITION FILED UNDER SECTION 24 OF THE CODE OF CIVIL PROCEDURE, 1908
(Transfer of [O.S. / A.S. / O.P.] No. [___] of [Year] from the file of
the [Court where the case is pending] to the file of the [Court to
which it should go])

MOST RESPECTFULLY SHOWETH:

1. That the petitioner seeks the transfer of [Case No.], pending on the
   file of the [Transferor court], to the file of the [Transferee court].
   The petitioner is the [plaintiff / defendant / appellant] in that case.

2. BRIEF FACTS: [What the case is about, when it was filed, the stage it
   has reached and the next hearing date.]

3. GROUNDS:

   A. [Ground with facts, e.g. the distance the petitioner must travel
      for each hearing and why that is a real hardship.]

   B. [Ground with facts, e.g. a connected case between the same parties
      is pending in the transferee court.]

   C. [Ground with facts, e.g. the reasons for the petitioner's
      apprehension that a fair hearing will not be had.]

   D. That the [Transferee court] is competent to try the case, and the
      transfer is in the interest of justice.

4. That the petitioner has not filed any other similar transfer petition
   before this Hon'ble Court in respect of this matter.

PRAYER:

It is therefore prayed that this Hon'ble Court may be pleased to
withdraw [Case No.] from the file of the [Transferor court] and transfer
the same to the file of the [Transferee court] for trial and disposal in
accordance with law, and pass such further or other orders as this
Hon'ble Court may deem fit and proper in the circumstances of the case,
and thus render justice.

                                                    PETITIONER
Place: [Place]
Date:  [Date]                           Counsel for the Petitioner

AFFIDAVIT FILED IN SUPPORT OF THE TRANSFER PETITION

I, [Name of the petitioner], [son / daughter / wife of ____], aged about
[__] years, residing at [Address], do hereby solemnly affirm and
sincerely state as follows:

1. I am the petitioner herein and as such I am well acquainted with the
   facts of the case. I am competent to swear to this affidavit.
2. The facts stated in the accompanying petition are true to my
   knowledge, information and belief, and I adopt them as part of this
   affidavit.
3. For the reasons stated therein, I pray that this Hon'ble Court may be
   pleased to grant the relief prayed for in the petition, and thus
   render justice.

VERIFICATION: I, the deponent above named, verify that the contents of
this affidavit are true and correct to my knowledge, information and
belief, and that nothing material has been concealed.

Solemnly affirmed at [Place] on this the ____ day of ________ [Year]
and signed [his / her] name in my presence.          DEPONENT

BEFORE ME,
[ADVOCATE / NOTARY PUBLIC]</pre>
<h2>Parts of a transfer petition</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The court that will hear the petition, the petition number left blank for the registry, and every party to the case to be transferred. Section 24 requires notice to the parties, so none may be left out.</td></tr>
<tr><td>Case and courts</td><td>The case number, the court where it is pending, and the court it should go to. DifAi will not draft a transfer petition without both courts.</td></tr>
<tr><td>Brief facts</td><td>What the case is about, its present stage and the next date of hearing.</td></tr>
<tr><td>Grounds</td><td>Each ground lettered and backed by facts: hardship in travel, a connected case in the other court, a real apprehension of an unfair hearing, convenience of witnesses. A bare prayer to transfer is refused.</td></tr>
<tr><td>No other petition</td><td>A statement that no similar transfer petition has been filed for the same case.</td></tr>
<tr><td>Prayer</td><td>To withdraw the case from one court and transfer it to the other for trial and disposal.</td></tr>
<tr><td>Affidavit</td><td>The petitioner's affidavit confirming the facts, with the verification.</td></tr>
</table>
<p>If the case may be decided before the transfer petition is heard, a stay of further proceedings in the transferor court is usually asked for in a separate petition.</p>
<h2>Which court hears a civil transfer petition</h2>
<table>
<tr><th>Section of the CPC</th><th>What it covers</th></tr>
<tr><td>22</td><td>Where a suit could have been filed in more than one court, a defendant may ask for it to be moved, after notice to the other parties, at the earliest opportunity and in any case before issues are settled.</td></tr>
<tr><td>23</td><td>The court to which a Section 22 application lies: the common appellate court; if the courts are under different appellate courts in one High Court, that High Court.</td></tr>
<tr><td>24</td><td>The general power of the High Court and the District Court to transfer, or withdraw and try, any suit, appeal or proceeding pending in a court subordinate to it, on a party's application after notice to the parties, or of its own motion.</td></tr>
<tr><td>24(5)</td><td>A suit or proceeding may be transferred even from a court that has no jurisdiction to try it.</td></tr>
</table>
<p>When both courts are in the same district and under the same District Judge, the petition usually goes to the Principal District Judge. When the courts are in different districts of the same State, only the High Court has power over both, so the petition goes there. A transfer from a court in one State to a court in another State lies only to the Supreme Court under Section 25 and is not covered by this format.</p>
<h2>Transfer of a criminal case</h2>
<p>Section 24 CPC applies only to civil cases. A criminal case is transferred by the Sessions Judge under Section 448 of the Bharatiya Nagarik Suraksha Sanhita, 2023 (old Section 408 CrPC), or by the High Court under Section 447 BNSS (old Section 407 CrPC). An application to the High Court to move a case between criminal courts in the same sessions division does not lie unless an application to the Sessions Judge has been made and rejected. DifAi's built-in format is for civil transfers; a criminal transfer petition is drafted on request.</p>
<h2>Transfer petition format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished petition as a Word file and as a PDF. A transfer petition before a District Court can also be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. A transfer petition in a High Court stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Describe the case, the two courts and why it should move. DifAi asks for anything missing, such as a party's address or the case number, and never invents a fact: what you have not told it stays as a marked blank. Download it in Word or PDF, and follow both courts with <a href="/ecourts-case-status">eCourts case status</a>.</p>`,
    faq: [
      { q: 'Which court hears a transfer petition under Section 24 CPC?', a: 'The High Court or the District Court, for a case pending in a court subordinate to it. Between courts under the same District Judge, file before the Principal District Judge; between courts in different districts of the same State, file in the High Court.' },
      { q: 'Is notice to the other side required in a transfer petition?', a: 'Yes. When a party applies under Section 24 CPC, the court transfers only after notice to the parties and after hearing those who wish to be heard. Name every party to the case in the cause title.' },
      { q: 'Can a criminal case be transferred under Section 24 CPC?', a: 'No. A criminal case is transferred under Section 448 BNSS by the Sessions Judge (old Section 408 CrPC) or under Section 447 BNSS by the High Court (old Section 407 CrPC).' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908, Sections 22 to 25 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023, Sections 447 and 448 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
    ],
    checkedAgainst: 'the Code of Civil Procedure, 1908, Sections 22 to 25, and the Bharatiya Nagarik Suraksha Sanhita, 2023, Sections 447 and 448',
    cta: 'Draft a transfer petition with DifAi',
  },
  {
    slug: 'adjournment-petition-format',
    kind: 'format',
    crumb: 'Adjournment petition format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Adjournment Petition Format under Order XVII CPC | DifAi',
    description: `Adjournment petition format under Order XVII Rule 1 CPC: the stage of the case, the cause shown and the affidavit. ${FREE}`,
    h1: 'Adjournment petition format under Order XVII CPC',
    answer:
      'An adjournment petition asks a civil court to postpone the hearing of a suit to a later date. It is filed under Order XVII Rule 1 of the Code of Civil Procedure, 1908, which allows time only for sufficient cause and no more than three adjournments to a party during the hearing. It states the stage of the case, the cause for adjournment, the prayer and a supporting affidavit.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses. The court and case number are examples from a district civil court; change them to your court.</p>
<pre class="format">PETITION FOR ADJOURNMENT UNDER ORDER XVII RULE 1 OF THE
CODE OF CIVIL PROCEDURE, 1908

IN THE COURT OF THE [PRINCIPAL DISTRICT MUNSIF / SUBORDINATE JUDGE], [PLACE]
I.A. No. ______ of [Year]
in [O.S. No. ___ of ____]

[Name of the petitioner]          ... Petitioner/[Plaintiff / Defendant]

Versus

[Name of the respondent]          ... Respondent/[Defendant / Plaintiff]

The petitioner above-named respectfully submits as follows:

1. The above suit is [a suit for ____]. It is posted today,
   [Date of hearing], for [Stage, e.g. cross-examination of PW1 /
   filing of written statement / arguments].

2. [The cause: why the petitioner cannot proceed today, with the
   facts and any document that supports it.]

PRAYER:

It is, therefore, prayed that this Hon'ble Court may be pleased to
adjourn the hearing of the above case [by ____ weeks / to some other
date], and pass such further or other orders as this Hon'ble Court may
deem fit and proper in the circumstances of the case, and thus render
justice.

Place: [Place]
Date:  [Date]                           Counsel for the Petitioner

AFFIDAVIT FILED IN SUPPORT OF THE PETITION

I, [Name of the petitioner], [son / daughter / wife of ____], aged about
[__] years, residing at [Address], do hereby solemnly affirm and
sincerely state as follows:

1. I am the petitioner herein and as such I am well acquainted with the
   facts of the case. I am competent to swear to this affidavit.
2. The facts stated in the accompanying petition are true to my
   knowledge, information and belief, and I adopt them as part of this
   affidavit.
3. For the reasons stated therein, I pray that this Hon'ble Court may be
   pleased to grant the relief prayed for in the petition, and thus
   render justice.

Solemnly affirmed at [Place] on this the ____ day of ________ [Year]
and signed [his / her] name in my presence.          DEPONENT

BEFORE ME,
[ADVOCATE / NOTARY PUBLIC]</pre>
<h2>Parts of an adjournment petition</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Heading</td><td>Petition for adjournment under Order XVII Rule 1 of the Code of Civil Procedure.</td></tr>
<tr><td>Cause title</td><td>The court, the petition number left blank for the registry, the suit number, and the parties with their roles in the suit.</td></tr>
<tr><td>Stage of the case</td><td>What the case is posted for today: evidence, cross-examination, written statement, arguments. DifAi will not draft the petition without it.</td></tr>
<tr><td>Cause shown</td><td>The specific reason, with facts: illness of the party or a witness with the medical certificate, a document not yet received, a death in the family. A bare request for time is refused.</td></tr>
<tr><td>Period</td><td>How long an adjournment is asked for, or "some other date".</td></tr>
<tr><td>Prayer</td><td>To adjourn the hearing.</td></tr>
<tr><td>Affidavit</td><td>The petitioner's affidavit confirming the facts.</td></tr>
</table>
<h2>Order XVII CPC: the rules on adjournment</h2>
<table>
<tr><th>Provision</th><th>Rule</th></tr>
<tr><td>Rule 1(1)</td><td>The court may grant time and adjourn the hearing if sufficient cause is shown. No adjournment shall be granted more than three times to a party during the hearing of the suit.</td></tr>
<tr><td>Rule 1(2)</td><td>The court fixes the next date and makes orders on the costs caused by the adjournment, or higher costs if it thinks fit.</td></tr>
<tr><td>Rule 1(2), proviso (a)</td><td>Once the hearing of evidence has begun, it continues from day to day until the witnesses in attendance are examined, unless the court records exceptional reasons.</td></tr>
<tr><td>Proviso (b)</td><td>No adjournment at a party's request unless the circumstances are beyond that party's control.</td></tr>
<tr><td>Proviso (c)</td><td>That the pleader is engaged in another court is not a ground for adjournment.</td></tr>
<tr><td>Proviso (d)</td><td>Where the pleader's illness or other inability is the ground, the court must be satisfied that the party could not have engaged another pleader in time.</td></tr>
<tr><td>Proviso (e)</td><td>Where a witness is present but the party or pleader is absent or not ready, the court may record the evidence and pass orders dispensing with examination-in-chief or cross-examination.</td></tr>
<tr><td>Rule 2</td><td>If the parties, or any of them, fail to appear on the adjourned date, the court may proceed to dispose of the suit in one of the modes under Order IX.</td></tr>
</table>
<p>Because of proviso (c), do not plead that counsel is busy in another court. Give the real cause and, where there is one, attach the document that proves it. Keep count of the adjournments your side has already taken. This format is for civil suits; an adjournment in a criminal trial is governed by the BNSS and DifAi drafts it on request.</p>
<h2>Adjournment petition format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished petition as a Word file and as a PDF. An adjournment petition in a district court or other court below the High Court can also be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. A petition in a High Court stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Tell DifAi the case number, what the case is posted for and why you need time. It asks for anything missing, such as the hearing date, and never invents a fact or a cause: what you have not told it stays as a marked blank. Download it in Word or PDF, and note the next date in your <a href="/advocate-diary">advocate diary</a>.</p>`,
    faq: [
      { q: 'How many adjournments can a party get under Order XVII CPC?', a: 'The proviso to Order XVII Rule 1(1) says no adjournment shall be granted more than three times to a party during the hearing of the suit. Each adjournment needs sufficient cause, and the court may order costs.' },
      { q: 'Is counsel being busy in another court a ground for adjournment?', a: 'No. Proviso (c) to Order XVII Rule 1(2) says that a pleader being engaged in another court is not a ground for adjournment. State the real cause instead.' },
      { q: 'What happens if a party does not appear on the adjourned date?', a: 'Under Order XVII Rule 2, the court may proceed to dispose of the suit in one of the modes in Order IX, for example by dismissing the suit for default or proceeding ex parte.' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908, Order XVII Rules 1 and 2 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
    ],
    checkedAgainst: 'the Code of Civil Procedure, 1908, Order XVII',
    cta: 'Draft an adjournment petition with DifAi',
  },
  {
    slug: 'temporary-injunction-application-format',
    kind: 'format',
    crumb: 'Temporary injunction format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Temporary Injunction Application Format (O.39) | DifAi',
    description: `Temporary injunction application under Order XXXIX Rules 1 and 2 CPC: the three tests, ex parte relief, affidavit. ${FREE}`,
    h1: 'Temporary injunction application format',
    answer:
      'A temporary injunction application asks the civil court to restrain the other side from a specific act until the suit is decided. It is filed under Order XXXIX Rules 1 and 2 read with Section 151 of the Code of Civil Procedure, 1908. It pleads a prima facie case, the balance of convenience and irreparable injury, with an undertaking as to damages, a precise prayer and an affidavit.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses. The example is an interlocutory application in a suit before a District Munsif; change the court to yours.</p>
<pre class="format">IN THE COURT OF THE [PRINCIPAL DISTRICT MUNSIF / SUBORDINATE JUDGE], [PLACE]

I.A. No. ______ of [Year]
in [O.S. No. ___ of ____]

[Name of the applicant]                   ... Petitioner/[Plaintiff]

-Vs-

[Name of the opposite party]              ... Respondent/[Defendant]

PETITION FILED UNDER ORDER XXXIX RULES 1 AND 2 READ WITH SECTION 151
OF THE CODE OF CIVIL PROCEDURE, 1908

MOST RESPECTFULLY SHOWETH:

1. This application arises in the above-noted [O.S. No.] concerning
   [the suit property / the subject of the suit]. The applicant is the
   [plaintiff] in the said suit.

2. Brief facts: [The facts of the suit and the act the respondent has
   done or threatens to do, with dates.]

3. PRIMA FACIE CASE: [Why the applicant has a fair case to be tried:
   title, possession, the contract or right relied on, with documents.]

4. BALANCE OF CONVENIENCE: [Why more harm will be caused to the
   applicant by refusing the injunction than to the respondent by
   granting it.]

5. IRREPARABLE INJURY: [Why the harm cannot be made good later by
   money: loss of possession, demolition, alienation to third parties.]

6. [How promptly the applicant came to court after learning of the
   threat.] The applicant has not been guilty of any delay or laches.

[6A. Only if ex parte relief is sought:]
   This application is made ex parte. The matter is urgent and notice
   to the opposite party would defeat the purpose of this application:
   [Why the object would be defeated by delay.] (proviso to Order XXXIX
   Rule 3 CPC).

7. The applicant undertakes to compensate the opposite party in damages
   should the injunction be found to have been wrongly obtained.

PRAYER:

It is therefore prayed that this Hon'ble Court may be pleased to
restrain the [defendant] from [the specific act, e.g. alienating,
encumbering or interfering with the applicant's possession of the suit
property], pending the final disposal of the above suit[, and to grant
the said injunction ex parte in the first instance], and pass such
further or other orders as this Hon'ble Court may deem fit and proper
in the circumstances of the case, and thus render justice.

                                                    PETITIONER
Place: [Place]
Date:  [Date]                           Counsel for the Petitioner

SCHEDULE OF PROPERTY
[District, sub-district, village, survey number, extent, boundaries
on all four sides, door number.]

AFFIDAVIT FILED IN SUPPORT OF THE PETITION

I, [Name of the applicant], [son / daughter / wife of ____], aged about
[__] years, residing at [Address], do hereby solemnly affirm and
sincerely state as follows:

1. I am the petitioner herein and as such I am well acquainted with the
   facts of the case. I am competent to swear to this affidavit.
2. The facts stated in the accompanying petition are true to my
   knowledge, information and belief, and I adopt them as part of this
   affidavit.
3. For the reasons stated therein, I pray that this Hon'ble Court may be
   pleased to grant the relief prayed for in the petition, and thus
   render justice.

VERIFICATION: I, the deponent above named, verify that the contents of
this affidavit are true and correct to my knowledge, information and
belief, and that nothing material has been concealed.

Solemnly affirmed at [Place] on this the ____ day of ________ [Year]
and signed [his / her] name in my presence.          DEPONENT

BEFORE ME,
[ADVOCATE / NOTARY PUBLIC]</pre>
<h2>Parts of a temporary injunction application</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The court, the I.A. number left blank for the registry, the suit number, and the parties with their roles in the suit.</td></tr>
<tr><td>Brief facts</td><td>The suit, and the act the respondent has done or threatens, with dates.</td></tr>
<tr><td>Prima facie case</td><td>A separately headed paragraph showing a fair question to be tried, with the documents relied on.</td></tr>
<tr><td>Balance of convenience</td><td>A separately headed paragraph comparing the harm to each side.</td></tr>
<tr><td>Irreparable injury</td><td>A separately headed paragraph on harm that money cannot make good. DifAi will not draft the application if any of the three is missing.</td></tr>
<tr><td>Conduct</td><td>That the applicant came to court promptly.</td></tr>
<tr><td>Ex parte paragraph</td><td>Only when relief is sought without notice: why the object of the injunction would be defeated by delay.</td></tr>
<tr><td>Undertaking</td><td>The undertaking to pay damages if the injunction turns out to have been wrongly obtained.</td></tr>
<tr><td>Prayer</td><td>The exact act to be restrained, pending disposal of the suit. "Restrain the defendant" alone is too vague, and DifAi will not draft it.</td></tr>
<tr><td>Schedule and affidavit</td><td>The property schedule matching the plaint, and the applicant's affidavit.</td></tr>
</table>
<h2>The three tests for a temporary injunction</h2>
<p>Courts look for three things before granting a temporary injunction, and the application should meet each in its own paragraph:</p>
<ul>
<li><strong>Prima facie case:</strong> the applicant has a fair question to be tried in the suit. It does not mean proof of the whole case.</li>
<li><strong>Balance of convenience:</strong> the inconvenience to the applicant if the injunction is refused is greater than the inconvenience to the respondent if it is granted.</li>
<li><strong>Irreparable injury:</strong> the applicant will suffer harm that cannot be adequately compensated in money if the injunction is not granted.</li>
</ul>
<p>A court of equity also weighs the applicant's own conduct, so delay in coming to court or hiding a material fact can defeat the application.</p>
<h2>Ad-interim injunction and notice under Order XXXIX Rule 3</h2>
<table>
<tr><th>Provision</th><th>Rule</th></tr>
<tr><td>Rule 1</td><td>A temporary injunction may be granted where the property in dispute is in danger of being wasted, damaged, alienated or wrongfully sold, where the defendant threatens to remove or dispose of property to defraud creditors, or where the defendant threatens to dispossess the plaintiff or otherwise cause injury in relation to the property.</td></tr>
<tr><td>Rule 2</td><td>An injunction may be granted to restrain the defendant from committing a breach of contract or other injury complained of in the suit.</td></tr>
<tr><td>Rule 2A</td><td>Disobedience of an injunction can lead to attachment of property and detention in civil prison for up to three months.</td></tr>
<tr><td>Rule 3</td><td>Before granting an injunction, the court directs notice to the opposite party, unless the object of the injunction would be defeated by delay. When it grants an injunction without notice, the court records its reasons, and the applicant must deliver or send by registered post, immediately after the order, copies of the application, the affidavit, the plaint and the documents relied on, and file an affidavit of compliance on the day the injunction is granted or the next day.</td></tr>
<tr><td>Rule 3A</td><td>Where an injunction is granted without notice, the court tries to decide the application within 30 days, and records reasons if it cannot.</td></tr>
<tr><td>Rule 4</td><td>An order for injunction may be discharged, varied or set aside on the application of a dissatisfied party.</td></tr>
</table>
<p>An ad-interim injunction is the order granted at the first hearing, often without notice, until the application itself is heard. If you seek it, include paragraph 6A, ask for it in the prayer, and be ready to comply with the Rule 3 proviso the same day.</p>
<h2>Temporary injunction application format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished application as a Word file and as a PDF. An application in a district court or other civil court below the High Court can also be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. An application in a High Court stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Describe the suit, the property and the act you want stopped. DifAi asks for anything missing, such as the schedule or why notice would defeat the purpose, and never invents a fact: what you have not told it stays as a marked blank. Download it in Word or PDF. If the suit is not yet filed, start with <a href="/plaint-drafting">plaint drafting</a>.</p>`,
    faq: [
      { q: 'Under which provision is a temporary injunction application filed?', a: 'Under Order XXXIX Rules 1 and 2 read with Section 151 of the Code of Civil Procedure, 1908, as an interlocutory application in the suit.' },
      { q: 'Can a temporary injunction be granted without notice to the other side?', a: 'Yes, under the proviso to Order XXXIX Rule 3, if the court finds that the object of the injunction would be defeated by delay. It must record reasons, and the applicant must serve copies of the papers immediately and file an affidavit of compliance on the same or the next day.' },
      { q: 'What happens if an injunction order is disobeyed?', a: 'Under Order XXXIX Rule 2A, the court may order attachment of the property of the person in breach and detention in civil prison for up to three months.' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908, Section 151 and Order XXXIX Rules 1 to 4 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
    ],
    checkedAgainst: 'the Code of Civil Procedure, 1908, Section 151 and Order XXXIX',
    cta: 'Draft an injunction application with DifAi',
  },
  {
    slug: 'condone-delay-petition-format',
    kind: 'format',
    crumb: 'Condone delay petition format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Condone Delay Petition Format under Section 5 | DifAi',
    description: `Condone delay petition format under Section 5 Limitation Act: the days of delay, the cause and the affidavit. ${FREE}`,
    h1: 'Condone delay petition format',
    answer:
      'A condone delay petition asks the court to admit an appeal or application filed after the limitation period. It is filed under Section 5 of the Limitation Act, 1963, and must show sufficient cause for the delay. It states the order challenged, the period of limitation, the last day, the number of days of delay, the cause, the prayer and an affidavit explaining the delay.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses. The example is a late appeal in a district court; for a High Court, change the heading and the case type.</p>
<pre class="format">IN THE COURT OF THE [PRINCIPAL DISTRICT JUDGE / SUBORDINATE JUDGE], [PLACE]

[I.A. / C.M.P.] No. ______ of [Year]
in [A.S. / C.M.A.] No. ______ of [Year]

[Name of the petitioner]                  ... Petitioner/Appellant

Vs.

1. [Name of the respondent]
2. [Name of any other respondent]         ... Respondents

PETITION UNDER SECTION 5 OF THE LIMITATION ACT, 1963 TO CONDONE THE
DELAY OF [__] DAYS

MOST RESPECTFULLY SHOWETH:

1. The petitioner is filing [the appeal] against [the judgment and
   decree / order] in [O.S. No. ___ of ____] on the file of the [Court]
   dated [Date of the order].

2. The period of limitation prescribed for the [appeal] is [__] days
   from the date of the [decree / order], excluding the time requisite
   for obtaining the copy (applied for on [Date] and made ready on
   [Date]). The last day for filing was [Date]. There is thus a delay
   of [__] days.

3. The delay was caused because [the cause, e.g. the petitioner was
   in hospital from ____ to ____].

4. [What happened during the whole period of delay, in date order,
   up to the day of filing.]

5. The delay is neither wilful nor wanton, and the petitioner has not
   gained any advantage by it. If the delay is not condoned, the
   petitioner will be put to irreparable loss and hardship, whereas no
   prejudice will be caused to the respondents.

PRAYER:

It is, therefore, prayed that this Hon'ble Court may be pleased to
condone the delay of [__] days in filing [the appeal], and pass such
other and further orders as this Hon'ble Court may deem fit and proper,
and thus render justice.

Place: [Place]
Date:  [Date]                           Counsel for the Petitioner

AFFIDAVIT FILED IN SUPPORT OF THE PETITION TO CONDONE DELAY

I, [Name of the petitioner], [son / daughter / wife of ____], aged about
[__] years, residing at [Address], do hereby solemnly affirm and
sincerely state as follows:

1. I am the petitioner herein and as such I am well acquainted with the
   facts of the case.
2. [The court] passed the [judgment and decree / order] in [Case No.]
   on [Date]. The last day for filing the [appeal] was [Date].
3. [The cause, in the first person, e.g. I was admitted to ____
   hospital on ____ and discharged on ____.]
4. [The rest of the period, day by day, up to the day of filing.]
5. I produce [the documents that prove the cause, e.g. the discharge
   summary and medical certificate].
6. The delay of [__] days is neither wilful nor wanton. I pray that
   the delay may be condoned.

Solemnly affirmed at [Place] on this the ____ day of ________ [Year]
and signed [his / her] name in my presence.          DEPONENT

BEFORE ME,
[ADVOCATE / NOTARY PUBLIC]</pre>
<h2>Parts of a condone delay petition</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The court, the petition number left blank, the main appeal or application it accompanies, and the parties.</td></tr>
<tr><td>Heading</td><td>Section 5 of the Limitation Act, 1963, with the exact number of days of delay.</td></tr>
<tr><td>Order challenged</td><td>The judgment, decree or order, its case number, court and date.</td></tr>
<tr><td>Delay computed</td><td>The period of limitation, any time excluded for obtaining the copy, the last day for filing, and the number of days of delay.</td></tr>
<tr><td>Cause</td><td>The reason for the delay. DifAi will not draft the petition without it.</td></tr>
<tr><td>Explanation of the period</td><td>What happened from the last day up to the day of filing, in date order.</td></tr>
<tr><td>No advantage, no prejudice</td><td>That the delay was not deliberate and the other side is not prejudiced.</td></tr>
<tr><td>Prayer and affidavit</td><td>To condone the delay of the stated days, and the petitioner's affidavit in the first person, naming the documents produced.</td></tr>
</table>
<h2>Computing the delay correctly</h2>
<ol>
<li>Find the period for the appeal or application in the Schedule to the Limitation Act, or in the special Act that governs it.</li>
<li>Exclude the day the order was pronounced and the time requisite for obtaining a copy, under Section 12. Copy time applied for after the period has run is not excluded.</li>
<li>If the court was closed on the last day, Section 4 lets you file on the day it reopens.</li>
<li>The delay is the number of days from the last day to the day of filing. State the same figure in the heading, the body, the prayer and the affidavit.</li>
</ol>
<p>Section 5 applies to appeals and applications only. It does not apply to suits, or to applications under Order XXI CPC in execution. For a first appeal filed late, Order XLI Rule 3A CPC requires the memorandum of appeal to be accompanied by an application supported by an affidavit setting out the facts relied on as sufficient cause. For the law on sufficient cause, see <a href="/condonation-of-delay-section-5-limitation-act">condonation of delay under Section 5</a>, and to find the last day, use the <a href="/limitation-calculator">limitation calculator</a>.</p>
<h2>Condone delay petition format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished petition and affidavit as a Word file and as a PDF. A petition in a district court or other court below the High Court can also be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. A petition in a High Court stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Give DifAi the order date, the copy dates, the filing date and what caused the delay. It computes the days of delay itself, asks for anything missing, and never invents a cause or a fact: what you have not told it stays as a marked blank. Download the petition and affidavit in Word or PDF.</p>`,
    faq: [
      { q: 'Under which section is a condone delay petition filed?', a: 'Under Section 5 of the Limitation Act, 1963. It lets the court admit an appeal or application after the prescribed period if the party shows sufficient cause for not filing in time.' },
      { q: 'Can delay in filing a suit be condoned under Section 5?', a: 'No. Section 5 applies to appeals and applications, not to suits, and not to applications under Order XXI CPC in execution.' },
      { q: 'Is an affidavit necessary with a condone delay petition?', a: 'Yes. For a late first appeal, Order XLI Rule 3A CPC requires an application supported by an affidavit. In practice every condone delay petition is filed with an affidavit explaining the cause and the whole period of delay.' },
    ],
    sources: [
      { label: 'Limitation Act, 1963: Sections 4, 5 and 12 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
      { label: 'Code of Civil Procedure, 1908: Order XLI Rule 3A (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
    ],
    checkedAgainst: 'the Limitation Act, 1963, Sections 4, 5 and 12, and the Code of Civil Procedure, 1908, Order XLI Rule 3A',
    cta: 'Draft a condone delay petition with DifAi',
  },
  {
    slug: 'default-bail-application-format',
    kind: 'format',
    crumb: 'Default bail application format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Default Bail Application Format, Sec. 187(3) BNSS | DifAi',
    description: `Default bail format under Section 187(3) BNSS (old 167(2) CrPC) when no charge sheet is filed in 60 or 90 days. ${FREE}`,
    h1: 'Default bail application format under Section 187(3) BNSS',
    answer:
      'A default bail application asks the Magistrate to release an accused because the police did not file the charge sheet within the time allowed. It is filed under Section 187(3) of the Bharatiya Nagarik Suraksha Sanhita, 2023 (old Section 167(2) CrPC): 90 days for offences punishable with death, life or ten years or more, and 60 days for others. It must be filed before the charge sheet.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses, with Tamil Nadu numbering (Crl.M.P.) as the example. Change the court and numbering to yours.</p>
<pre class="format">IN THE COURT OF THE JUDICIAL MAGISTRATE [NO. __], [PLACE]

Crl.M.P. No. ______ of [Year]
(In Crime No. [Crime No. / FIR No.] on the file of the Inspector of
Police, [Police station], [District])

[Name of the accused], [son / daughter / wife of ____], aged [__] years,
residing at [Address].                    ... Petitioner/Accused

-Vs-

State rep. by the Inspector of Police, [Police station], [District].
(Crime No. [Crime No.])                   ... Respondent/Complainant

PETITION FILED UNDER SECTION 187(3) OF THE BHARATIYA NAGARIK SURAKSHA
SANHITA, 2023 FOR DEFAULT BAIL

MOST RESPECTFULLY SHOWETH:

1. The petitioner, [Name of the accused], aged [__], [Occupation],
   residing at [Address], is the accused in Crime No. [Crime No.] on
   the file of the Inspector of Police, [Police station], [District].

2. The offence is registered under [Sections, e.g. Section ___ of the
   Bharatiya Nyaya Sanhita, 2023]. The applicable statutory period for
   filing the final report is [60 / 90] days (Section 187(3) BNSS).

3. The petitioner was first remanded to custody on [Date of first
   remand] and has, as on [Date], completed [__] days in custody.
   Counting the date of first remand as the first day, the statutory
   period of [60 / 90] days expired on [Date], and the right to be
   released on default bail accrued on [Date].

4. The final report (charge sheet) has not been filed within the
   statutory period of [60 / 90] days, and no final report has been
   filed even as on the date of this petition.

5. The indefeasible right to be released on default bail has accrued
   to the petitioner, who is ready and willing to furnish bail as this
   Hon'ble Court may direct.

PRAYER:

It is therefore prayed that this Hon'ble Court may be pleased to
enlarge the petitioner on default bail under Section 187(3) BNSS in
Crime No. [Crime No.] on the file of the respondent police, the
statutory period for filing the final report having expired without
its being filed, on such terms and conditions as this Hon'ble Court
may deem fit, and pass such further or other orders as this Hon'ble
Court may deem fit and proper in the circumstances of the case, and
thus render justice.

                                                    PETITIONER
Place: [Place]
Date:  [Date]                           Counsel for the Petitioner

AFFIDAVIT

I, [Name of the deponent], [son / daughter / wife of ____], aged [__]
years, residing at [Address], do hereby solemnly affirm and sincerely
state as follows:

1. I am the [relationship] of the petitioner, [Name of the accused],
   who is in judicial custody, and as such I am well acquainted with
   the facts of the case. I swear to this affidavit on behalf of the
   petitioner.
2. The petitioner is the accused in Crime No. [Crime No.] on the file
   of the Inspector of Police, [Police station], registered under
   [Sections]. The petitioner was first remanded to judicial custody
   on [Date] and has been in custody ever since.
3. The statutory period of [60 / 90] days for filing the final report
   expired on [Date]. No final report has been filed even as on the
   date of this affidavit, and the right to be released on default
   bail under Section 187(3) BNSS has accrued to the petitioner.
4. The petitioner is ready and willing to furnish bail and to abide by
   any condition this Hon'ble Court may impose.
5. The facts stated in the accompanying petition are true and correct
   to the best of my knowledge, information and belief.

Solemnly affirmed at [Place] on this ____ day of ________ [Year]
and signed in my presence.                           DEPONENT

BEFORE ME,
[ADVOCATE / NOTARY PUBLIC]

Note: Vakalatnama to be duly attested by the Jail Authorities.</pre>
<h2>Parts of a default bail application</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The Magistrate's court, the petition number left blank, the crime number and police station, and the accused against the State.</td></tr>
<tr><td>Offence and period</td><td>The sections charged and the period that applies to them: 60 or 90 days, or the period under a special Act.</td></tr>
<tr><td>Custody</td><td>The date of first remand, the days in custody as on the date of filing, the day the period expired and the day the right accrued.</td></tr>
<tr><td>No charge sheet</td><td>That no final report was filed within the period, and none has been filed as on the date of the petition. Check the court record on the day you file.</td></tr>
<tr><td>Readiness</td><td>That the accused is ready and willing to furnish bail. DifAi will not draft the petition without this averment.</td></tr>
<tr><td>Prayer</td><td>Release on default bail under Section 187(3) BNSS, on terms.</td></tr>
<tr><td>Affidavit</td><td>Usually by a relative, since the accused is in custody, with a vakalatnama attested by the jail authorities.</td></tr>
</table>
<h2>Default bail under Section 187(3) BNSS: the rules</h2>
<table>
<tr><th>Point</th><th>Rule</th></tr>
<tr><td>90 days</td><td>Where the investigation relates to an offence punishable with death, imprisonment for life, or imprisonment for ten years or more.</td></tr>
<tr><td>60 days</td><td>For any other offence.</td></tr>
<tr><td>Counting</td><td>The period is counted from the date the Magistrate first authorised detention, not from the date of arrest.</td></tr>
<tr><td>When to file</td><td>After the period expires and before the charge sheet is filed. Once a charge sheet is filed before the application, the right to default bail is lost.</td></tr>
<tr><td>Bail must be furnished</td><td>The accused is released if he is prepared to and does furnish bail.</td></tr>
<tr><td>Special statutes</td><td>Some special Acts allow a longer period, or let the court extend it on a report of the Public Prosecutor. Examples are the NDPS Act and the Unlawful Activities (Prevention) Act. Check the Act that governs the case before computing the period.</td></tr>
<tr><td>Old cases</td><td>For an FIR registered before 1 July 2024, check whether Section 167(2) CrPC still governs the case under the saving clause in Section 531 BNSS.</td></tr>
</table>
<p>File the application as soon as the period expires. If the charge sheet is filed later the same day, the time each was filed can decide the right, so keep proof of when you presented the application. Default bail is separate from regular bail on merits; for that, see the <a href="/bail-application-format">bail application format</a>.</p>
<h2>Default bail application format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished application as a Word file and as a PDF. A default bail application before a Magistrate can also be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. An application in a High Court stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Give DifAi the crime number, the sections and the date of first remand. It works out the 60 or 90 days, the day the right accrued and the days in custody, asks for anything missing, and never invents a fact: what you have not told it stays as a marked blank. Download it in Word or PDF, and track the case with <a href="/ecourts-case-status">eCourts case status</a>.</p>`,
    faq: [
      { q: 'When does the right to default bail arise?', a: 'When the police do not file the charge sheet within 90 days (offences punishable with death, life or ten years or more) or 60 days (other offences), counted from the first remand. The accused must then apply and be ready to furnish bail.' },
      { q: 'Can default bail be claimed after the charge sheet is filed?', a: 'No. The application must be made after the period expires and before the charge sheet is filed. If the charge sheet comes first, the right to default bail is lost and only regular bail remains.' },
      { q: 'Is the period the same under the NDPS Act and the UAPA?', a: 'No. Some special statutes, including the NDPS Act and the Unlawful Activities (Prevention) Act, allow a longer period or an extension on the Public Prosecutor\'s report. Check the governing Act before counting the days.' },
    ],
    sources: [
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023, Sections 187 and 531 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
    ],
    checkedAgainst: 'the Bharatiya Nagarik Suraksha Sanhita, 2023, Sections 187 and 531',
    cta: 'Draft a default bail application with DifAi',
  },
  {
    slug: 'counter-affidavit-format',
    kind: 'format',
    crumb: 'Counter affidavit format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Counter Affidavit Format: Para-wise Reply | DifAi',
    description: `Counter affidavit format for a writ petition or interim application: objections, para-wise reply and oath. ${FREE}`,
    h1: 'Counter affidavit format (para-wise reply)',
    answer:
      "A counter affidavit is the respondent's sworn reply to a writ petition, an interlocutory application or another petition supported by affidavit. Affidavits are governed by Order XIX of the Code of Civil Procedure and the court's own rules. Its parts are the cause title, the deponent and his authority, preliminary objections, a para-wise reply admitting or denying every paragraph, the prayer and the oath.",
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses, with the Madras High Court heading for a writ petition as the example. For a counter to an interim application, or in a district court, change the heading and the case number.</p>
<pre class="format">IN THE HIGH COURT OF JUDICATURE AT MADRAS
[(MADURAI BENCH), if filed at Madurai]
(SPECIAL ORIGINAL JURISDICTION)

W.P.[(MD)] No. ______ of [Year]
[or: W.M.P. / I.A. No. ______ of [Year] in W.P. / O.S. No. ______ of [Year]]

[Name of the petitioner], [description and address]
                                                ... PETITIONER
Vs.

1. [Name or designation of the first respondent], [address]
2. [Name or designation of the second respondent], [address]
                                                ... RESPONDENTS

COUNTER AFFIDAVIT FILED ON BEHALF OF THE [2nd] RESPONDENT

I, [Name of the deponent], [son / daughter / wife of ____, aged
about __ years, residing at ____] [or: working as [designation],
[office]], do hereby solemnly affirm and sincerely state as follows:

1. I am the [designation], the [2nd] respondent herein, and am
   authorised to swear to this affidavit on its behalf. I am
   acquainted with the facts of the case from the records and am
   competent to swear to this affidavit. [Or, for a private
   respondent: I am the [2nd] respondent herein and well acquainted
   with the facts of the case.] I have read the affidavit filed in
   support of [W.P. No. / I.A. No.] and understood its contents.

2. I deny all the averments in the affidavit except those that are
   specifically admitted herein, and the petitioner is put to strict
   proof of the same.

3. PRELIMINARY OBJECTIONS:
   (1) [The petition is not maintainable because ____.]
   (2) [The petitioner has an effective alternative remedy under ____.]
   (3) [Delay and laches / suppression of material facts / disputed
       questions of fact / non-joinder of a necessary party.]

PARA-WISE REPLY:

1. The averments in paragraph 1 are admitted.
2. The averments in paragraph 2 are denied. [The true facts are ____.]
3. The averments in paragraph 3 are not admitted, and the petitioner
   is put to strict proof of the same. [Reasons.]
[One reply for every paragraph of the petitioner's affidavit, in the
same order and with the same numbers.]

SUBMISSIONS ON THE INTERIM RELIEF:
[Only in a counter to an interim application:] The petitioner has not
made out a prima facie case. The balance of convenience is not in
favour of the petitioner, who will suffer no irreparable injury if the
petition is dismissed, whereas the respondent would suffer hardship if
the interim relief is granted.

PRAYER:

It is, therefore, prayed that this Hon'ble Court may be pleased to
dismiss the [writ petition / interim application] with costs, and
thus render justice.

Solemnly affirmed at [Place] on this ____ day of
________ [Year] and signed his / her name in my presence.
                                                     DEPONENT
BEFORE ME,
ADVOCATE / NOTARY PUBLIC

VERIFICATION
[Where the court's rules call for a separate verification:]
I, [Name of the deponent], the deponent above-named, verify that the
contents of paragraphs [__] are true to my knowledge, those of
paragraphs [__] are based on the records and believed to be true, and
paragraphs [__] are legal submissions. Verified at [Place] on [Date].
                                                     DEPONENT

DOCUMENTS RELIED ON BY THE RESPONDENT:
Sl. No.   Description of document
1.        [Document, with its date]
2.        [Document, with its date]</pre>
<h2>Parts of a counter affidavit</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The same court, case number and parties as the petition being answered. For a counter in an interim application, give the application number and the main case it is filed in.</td></tr>
<tr><td>Heading</td><td>Which respondent files it: "Counter affidavit filed on behalf of the 2nd respondent". A sole respondent is simply "the respondent".</td></tr>
<tr><td>Deponent</td><td>Name, parentage, age and address. For a government or company respondent, the officer's designation, that he is authorised to swear, and that he knows the facts from the records.</td></tr>
<tr><td>General denial</td><td>That every averment not specifically admitted is denied, and the petitioner is put to strict proof.</td></tr>
<tr><td>Preliminary objections</td><td>Points that defeat the petition before the merits: maintainability, an alternative remedy, delay, suppression of facts, disputed facts, or a missing party.</td></tr>
<tr><td>Para-wise reply</td><td>One reply for each paragraph of the petition, numbered the same way. Say whether it is admitted, denied or not admitted, then give the respondent's version.</td></tr>
<tr><td>Interim relief</td><td>In a counter to an interim application, answer prima facie case, balance of convenience and irreparable injury.</td></tr>
<tr><td>Prayer</td><td>Dismissal of the petition, usually with costs.</td></tr>
<tr><td>Oath and verification</td><td>The jurat before an advocate, notary or oath commissioner, and a verification where the court's rules ask for one, saying which paragraphs are from knowledge and which from records.</td></tr>
<tr><td>Documents</td><td>A list of the documents the respondent relies on, each with its date, filed with the counter.</td></tr>
</table>
<h2>Counter affidavit in a writ petition, an application or a suit</h2>
<table>
<tr><th>Proceeding</th><th>What the respondent files</th></tr>
<tr><td>Writ petition in the High Court</td><td>A counter affidavit to the petitioner's affidavit, often sworn by an officer for a government respondent.</td></tr>
<tr><td>Interim application in a suit or petition</td><td>A counter affidavit (often just called the counter) to the affidavit filed with the application, answering the interim relief as well as the facts.</td></tr>
<tr><td>Suit</td><td>Not a counter affidavit. The defendant answers the plaint with a written statement under Order VIII CPC.</td></tr>
</table>
<p>Under Order XIX Rule 3 CPC, an affidavit is confined to facts the deponent can prove from his own knowledge. In an interlocutory application, statements of belief may be included if the grounds for the belief are stated. An averment the counter does not deal with risks being treated as admitted, so answer every paragraph. The petitioner may then file a reply affidavit (rejoinder) to the counter.</p>
<h2>Counter affidavit format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished counter affidavit as a Word file and as a PDF. A counter in a High Court writ petition stays in English. A counter to an application in a district court can also be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese.</p>
<h2>Draft it in DifAi</h2>
<p>Give DifAi the petition being answered and the respondent's version. It checks that every paragraph of the petition has a reply, pleads any paragraph you have not answered as "not admitted" instead of leaving it unanswered, asks for what is missing, and never invents a fact: details you have not given stay as marked blanks. Download it in Word or PDF and follow the case with <a href="/ecourts-case-status">eCourts case status</a>. See also <a href="/legal-drafting-software-india">legal drafting software</a>.</p>`,
    faq: [
      { q: 'What is the difference between a counter affidavit and a written statement?', a: 'A written statement answers a plaint in a suit, under Order VIII CPC. A counter affidavit answers a petition supported by an affidavit, such as a writ petition or an interim application, and is itself sworn evidence.' },
      { q: 'Who signs the counter affidavit for a government respondent?', a: 'An officer of the respondent department who is authorised to swear it and knows the facts from the records. The counter states his designation and that authority.' },
      { q: 'What if a paragraph of the petition is not answered?', a: 'An averment the counter does not deal with risks being treated as admitted. Reply to every paragraph: admit it, deny it, or say it is not admitted and put the petitioner to strict proof.' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908, Order VIII Rule 5 and Order XIX Rule 3 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
    ],
    checkedAgainst: 'the Code of Civil Procedure, 1908, Order VIII Rule 5 and Order XIX Rule 3',
    cta: 'Draft a counter affidavit with DifAi',
  },
  {
    slug: 'civil-appeal-format',
    kind: 'format',
    crumb: 'Civil appeal format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Civil Appeal Format under Section 96 CPC | DifAi',
    description: `First appeal format under Section 96 and Order XLI CPC: grounds, valuation, decree copy and delay affidavit. ${FREE}`,
    h1: 'Civil appeal format: first appeal under Section 96 CPC',
    answer:
      'A civil first appeal challenges the decree passed by a trial court in an original suit. It is filed under Section 96 and Order XLI Rule 1 of the Code of Civil Procedure, 1908, as a memorandum of appeal with a copy of the judgment. Its parts are the cause title, the decree appealed against, brief facts, numbered grounds of objection, valuation and court fee, limitation, and the prayer.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses, with Tamil Nadu numbering (A.S., Appeal Suit) as the example. Change the court and case type to yours.</p>
<pre class="format">IN THE COURT OF THE [PRINCIPAL DISTRICT JUDGE], [PLACE]
[or: IN THE HIGH COURT OF JUDICATURE AT MADRAS, where the value
of the appeal takes it to the High Court]

A.S. No. ______ of [Year]

[Name of the appellant], [parentage, age and address]
                                                ... APPELLANT
(Plaintiff / Defendant in the suit)

Vs.

[Name of the respondent], [parentage, age and address]
                                                ... RESPONDENT
(Defendant / Plaintiff in the suit)

MEMORANDUM OF APPEAL UNDER SECTION 96 READ WITH ORDER XLI RULE 1
OF THE CODE OF CIVIL PROCEDURE, 1908

Appeal Suit filed against the judgment and decree dated [Date of
decree] passed in [O.S. No. ___ of ___] on the file of [Trial court].

The appellant above-named begs to present this Memorandum of Appeal
and sets forth the following among other grounds of objection:

1. The appellant was the [plaintiff / defendant] in [O.S. No.] on the
   file of [Trial court], which by its judgment and decree dated
   [Date] decided the suit against the appellant.

2. BRIEF FACTS: [The case in the suit, the issues framed, the
   witnesses and exhibits, and what the trial court held.]

3. The judgment and decree of the trial court are contrary to law,
   the weight of evidence and the probabilities of the case.

4. GROUNDS:
   A. [First ground, e.g. the trial court failed to decide issue
      No. __.]
   B. [Second ground.]
   C. [Further grounds, each distinct, without argument or
      narrative.]

5. The appeal is valued at [Rs. ____], the value of the subject-matter
   of the appeal as valued in the suit, and a court fee of [Rs. ____]
   is paid thereon under [Section ___ of the State Court Fees Act].

6. This appeal is presented within the period prescribed by Article
   116 of the Schedule to the Limitation Act, 1963, excluding the time
   requisite for obtaining the copy of the decree.
   [If late:] There is a delay of [__] days in presenting this appeal.
   An application under Section 5 of the Limitation Act, 1963,
   supported by affidavit, accompanies this appeal as required by
   Order XLI Rule 3A of the Code of Civil Procedure, 1908.

PRAYER:

The appellant therefore prays that this Hon'ble Court may be pleased
to allow this appeal, set aside the judgment and decree dated [Date]
passed in [O.S. No.] on the file of [Trial court] [and dismiss the
suit / and decree the suit as prayed for], with costs throughout, and
pass such other and further orders as this Hon'ble Court may deem fit
and proper in the circumstances of the case, and thus render justice.

Place: [Place]
Date:  [Date]                           Counsel for the Appellant

Enclosures:
1. Certified copy of the judgment and decree appealed against.
2. [Application under Section 5, Limitation Act, with affidavit, if
   the appeal is late.]
3. [Petition under Order XLI Rule 5 CPC to stay execution, if
   needed.]
4. Vakalatnama.</pre>
<h2>Parts of a civil appeal</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The appellate court, the A.S. number left blank, and the parties as appellant and respondent, each with their position in the suit.</td></tr>
<tr><td>Decree appealed against</td><td>The suit number, the trial court and the date of the judgment and decree.</td></tr>
<tr><td>Brief facts</td><td>A short account of the suit, the issues, the evidence and the findings. Keep argument for the grounds.</td></tr>
<tr><td>Grounds of objection</td><td>Under Order XLI Rule 1(2), set out concisely under distinct heads, without argument or narrative, and numbered. DifAi letters them A, B, C.</td></tr>
<tr><td>Valuation and court fee</td><td>The value of the subject-matter of the appeal and the court fee paid on it under your State's court fees law.</td></tr>
<tr><td>Limitation</td><td>That the appeal is within time under Article 116, or that a delay application under Order XLI Rule 3A is filed with it.</td></tr>
<tr><td>Prayer</td><td>To set aside the decree and dismiss or decree the suit, with costs throughout.</td></tr>
<tr><td>Enclosures</td><td>The certified copy of the judgment and decree, the delay application if late, any stay petition, and the vakalatnama.</td></tr>
</table>
<h2>Civil first appeal: the rules</h2>
<table>
<tr><th>Point</th><th>Rule</th></tr>
<tr><td>What can be appealed</td><td>Every decree passed by a court in its original jurisdiction, including an ex parte decree (Section 96(1) and (2) CPC).</td></tr>
<tr><td>Consent decree</td><td>No appeal lies from a decree passed with the consent of the parties (Section 96(3) CPC). DifAi will not draft one.</td></tr>
<tr><td>Where to file</td><td>The District Court or the High Court, depending on the value of the suit under your State's civil courts law. Check the pecuniary limit before you file.</td></tr>
<tr><td>Copy of the judgment</td><td>The memorandum must be accompanied by a copy of the judgment (Order XLI Rule 1(1)). File the certified copy of the decree too, as court practice requires.</td></tr>
<tr><td>Money decree</td><td>In an appeal against a decree for payment of money, the appellate court may require the amount in dispute to be deposited or security furnished (Order XLI Rule 1(3)).</td></tr>
<tr><td>Time limit</td><td>90 days to the High Court and 30 days to any other court, from the date of the decree (Article 116, Limitation Act). The day of the decree and the time to obtain copies are excluded (Section 12). See the <a href="/limitation-period-for-appeal">limitation period for an appeal</a>.</td></tr>
<tr><td>Late appeal</td><td>The memorandum must be accompanied by an application, supported by affidavit, to condone the delay (Order XLI Rule 3A).</td></tr>
<tr><td>Stay</td><td>An appeal does not by itself stay the decree. Apply separately for a stay of execution under Order XLI Rule 5.</td></tr>
</table>
<p>A second appeal to the High Court under Section 100 CPC lies only on a substantial question of law, and an appeal from an order goes under Section 104 and Order XLIII. Those need different formats.</p>
<h2>Civil appeal format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished memorandum of appeal as a Word file and as a PDF. An appeal to the District Court can also be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. An appeal to the High Court stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Give DifAi the suit number, the trial court, the date of the decree and what went wrong. It works out the last day under Article 116, adds the Order XLI Rule 3A paragraph if the appeal is late, asks for what is missing, such as the valuation, and never invents a fact: details you have not given stay as marked blanks. Download it in Word or PDF and track the appeal with <a href="/ecourts-case-status">eCourts case status</a>. See also <a href="/plaint-drafting">plaint and petition drafting</a>.</p>`,
    faq: [
      { q: 'What is the time limit for a civil first appeal?', a: 'Ninety days to the High Court and thirty days to any other court, from the date of the decree, under Article 116 of the Limitation Act, 1963. The time taken to obtain copies is excluded under Section 12.' },
      { q: 'Can an appeal be filed against a consent decree?', a: 'No. Section 96(3) CPC bars an appeal from a decree passed by the court with the consent of the parties.' },
      { q: 'Does filing an appeal stay the decree?', a: 'No. An appeal does not operate as a stay of proceedings under the decree. The appellant must apply for a stay of execution under Order XLI Rule 5 CPC, and the court may ask for security.' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908, Section 96 and Order XLI Rules 1, 3A and 5 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
      { label: 'Limitation Act, 1963, Sections 5 and 12 and Article 116 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
    ],
    checkedAgainst: 'the Code of Civil Procedure, 1908 and the Limitation Act, 1963',
    cta: 'Draft a civil appeal with DifAi',
  },
  {
    slug: 'criminal-appeal-format',
    kind: 'format',
    crumb: 'Criminal appeal format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Criminal Appeal Format under Section 415 BNSS | DifAi',
    description: `Criminal appeal format under Section 415 BNSS (old 374 CrPC), with a petition to suspend the sentence. ${FREE}`,
    h1: 'Criminal appeal format against conviction under Section 415 BNSS',
    answer:
      'A criminal appeal asks a higher court to set aside a conviction or reduce the sentence. It is filed under Section 415 of the Bharatiya Nagarik Suraksha Sanhita, 2023 (old Section 374 CrPC): to the High Court after a Sessions trial or a sentence above seven years, otherwise to the Sessions Court. Its parts are the cause title, judgment appealed, facts, grounds, limitation and prayer.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses, with the Madras High Court heading as the example. For an appeal from a Magistrate, use the Sessions Court heading and Section 415(3).</p>
<pre class="format">IN THE HIGH COURT OF JUDICATURE AT MADRAS
[(MADURAI BENCH), if filed at Madurai]
(CRIMINAL APPELLATE JURISDICTION)
[or: IN THE COURT OF THE PRINCIPAL SESSIONS JUDGE, [PLACE]]

CRL.A.[(MD)] No. ______ of [Year]

[Name of the appellant], aged [__] years, [occupation], residing at
[Address].                                ... APPELLANT/ACCUSED

Vs.

State rep. by the Inspector of Police, [Police station], [District].
(Crime No. [Crime No.])
[or, in a private complaint case: [Name of the complainant],
[address]]                                ... RESPONDENT/COMPLAINANT

MEMORANDUM OF CRIMINAL APPEAL UNDER SECTION 415(2) BNSS
[Section 415(3) BNSS for an appeal to the Sessions Court]

Criminal Appeal filed under Section 415(2) of the Bharatiya Nagarik
Suraksha Sanhita, 2023 against the judgment of conviction and
sentence dated [Date] passed in [S.C. No. / C.C. No. ___ of ___] by
[Trial court].

MOST RESPECTFULLY SHOWETH:

1. The appellant stands convicted by [Trial court] in [S.C. No. /
   C.C. No.] by judgment dated [Date] for the offences under
   [Sections and Act], and sentenced to [sentence and fine].

2. Aggrieved by the said judgment of conviction and sentence, the
   appellant prefers this appeal on the following among other
   grounds.

3. THE PROSECUTION CASE AND THE TRIAL: [The charge, the prosecution
   witnesses, exhibits and material objects, the defence, and the
   findings of the trial court.]

4. The judgment of the trial court is contrary to law, the weight of
   evidence and the probabilities of the case.

5. GROUNDS:
   A. [First ground, e.g. the prosecution failed to prove the charge
      beyond reasonable doubt.]
   B. [Second ground.]
   C. [Further grounds.]

6. This appeal is filed within the period prescribed by Article 115
   of the Schedule to the Limitation Act, 1963.
   [If late:] There is a delay of [__] days in filing this appeal, the
   condonation of which is sought by a separate petition under
   Section 5 of the Limitation Act, 1963.

7. [The appellant is in custody, undergoing the sentence imposed.]

PRAYER:

It is, therefore, most respectfully prayed that this Hon'ble Court
may be pleased to allow this appeal, set aside the judgment of
conviction and sentence dated [Date] passed in [S.C. No. / C.C. No.]
by [Trial court], acquit the appellant of all the charges, or, in the
alternative, reduce the sentence imposed on the appellant, and pass
such other and further orders as this Hon'ble Court may deem fit and
proper in the circumstances of the case, and thus render justice.

Place: [Place]
Date:  [Date]                           Counsel for the Appellant

[The petition of appeal is accompanied by a copy of the judgment
appealed against. An appellant in jail may present it through the
officer in charge of the jail.]

-----------------------------------------------------------------

IN THE HIGH COURT OF JUDICATURE AT MADRAS
[(MADURAI BENCH)]

CRL.M.P.[(MD)] No. ______ of [Year]
in
CRL.A.[(MD)] No. ______ of [Year]

[Name of the appellant]                      ... PETITIONER
Vs.
[Respondent]                                 ... RESPONDENT

PETITION UNDER SECTION 430 BNSS

MOST RESPECTFULLY SHOWETH:

1. The petitioner has preferred the accompanying appeal against the
   judgment dated [Date] in [S.C. No. / C.C. No.] of [Trial court],
   by which the petitioner was sentenced to [sentence]. The facts and
   grounds stated in the appeal may be read as part of this petition.

2. The sentence imposed is imprisonment for a fixed term. The
   petitioner has been in custody since [Date]. The appeal is not
   likely to be heard in the near future, and if the sentence is not
   suspended, the petitioner would have undergone the whole or a
   substantial part of it before the appeal is heard, rendering the
   appeal infructuous.

3. The appeal raises substantial and arguable grounds on the
   appreciation of the evidence, and the petitioner has a fair chance
   of success.

4. The petitioner undertakes to abide by any condition this Hon'ble
   Court may impose, to furnish sufficient sureties and to appear
   whenever required.

PRAYER:

It is, therefore, prayed that this Hon'ble Court may be pleased to
suspend the sentence imposed by the judgment dated [Date] in [S.C.
No. / C.C. No.] of [Trial court], pending disposal of the appeal, and
release the petitioner on bail, and pass such further or other orders
as this Hon'ble Court may deem fit and proper in the circumstances of
the case, and thus render justice.

Place: [Place]
Date:  [Date]                           Counsel for the Petitioner

AFFIDAVIT

I, [Name of the appellant], [age, parentage and address], do hereby
solemnly affirm and sincerely state as follows:

1. I am the petitioner herein and as such I am well acquainted with
   the facts of the case.
2. I have preferred the accompanying appeal against the judgment
   dated [Date] in [S.C. No. / C.C. No.] of [Trial court], by which I
   was sentenced to [sentence]. [I have been in custody since [Date].]
3. The facts stated in the accompanying petition are true and correct
   to the best of my knowledge, information and belief, and I pray
   that this Hon'ble Court may be pleased to suspend the sentence
   pending disposal of the appeal and release me on bail.

Solemnly affirmed at [Place] on this ____ day of ________ [Year]
and signed in my presence.                           DEPONENT

BEFORE ME,
ADVOCATE, [PLACE]</pre>
<h2>Parts of a criminal appeal</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The appellate court, the Crl.A. number left blank, the convicted person as appellant, and the State through the Inspector of Police as respondent. In a private complaint case, such as a cheque bounce case, the complainant is the respondent.</td></tr>
<tr><td>Judgment appealed against</td><td>The S.C. or C.C. number, the trial court, the date of the judgment, the sections of conviction and the sentence and fine.</td></tr>
<tr><td>Prosecution case</td><td>The charge, the witnesses and exhibits, the defence and the trial court's findings, in short.</td></tr>
<tr><td>Grounds</td><td>Lettered A, B, C: for example, contradictions in the evidence, a missing link in circumstantial evidence, a defect in the procedure, or a sentence that is excessive.</td></tr>
<tr><td>Limitation</td><td>That the appeal is within time under Article 115, or that a petition to condone the delay is filed with it.</td></tr>
<tr><td>Prayer</td><td>To set aside the conviction and acquit, or in the alternative to reduce the sentence.</td></tr>
<tr><td>Suspension petition</td><td>A separate petition under Section 430 BNSS, with the appellant's affidavit, to suspend the sentence and grant bail until the appeal is decided.</td></tr>
</table>
<h2>Criminal appeal under BNSS or CrPC</h2>
<table>
<tr><th>Provision</th><th>BNSS section</th><th>Old CrPC section</th></tr>
<tr><td>Appeal to the High Court from a Sessions trial, or a sentence above seven years</td><td>415(2)</td><td>374(2)</td></tr>
<tr><td>Appeal to the Sessions Court from a Magistrate's conviction</td><td>415(3)</td><td>374(3)</td></tr>
<tr><td>No appeal on a plea of guilty, except on the extent or legality of the sentence</td><td>416</td><td>375</td></tr>
<tr><td>Petition of appeal, with a copy of the judgment</td><td>423</td><td>382</td></tr>
<tr><td>Suspension of sentence pending appeal, and bail</td><td>430</td><td>389</td></tr>
</table>
<p>The time limit is 60 days for an appeal to the High Court and 30 days for an appeal to any other court, from the date of the sentence. An appeal from a sentence of death has 30 days (Article 115, Limitation Act). See the <a href="/limitation-period-criminal-appeal">limitation period for a criminal appeal</a>. For a trial that began before 1 July 2024, check whether the appeal should cite the BNSS or the CrPC under the saving clause in Section 531 BNSS. DifAi picks the code from the dates of the offence and the proceeding.</p>
<h2>Criminal appeal format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished appeal and suspension petition as a Word file and as a PDF. An appeal to the Sessions Court can also be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. An appeal to the High Court stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Give DifAi the case number, the trial court, the date of the judgment, the sections and the sentence. It checks the forum under Section 415, works out the last day under Article 115, asks for what is missing, and never invents a fact: details you have not given stay as marked blanks. Download it in Word or PDF and track the appeal with <a href="/ecourts-case-status">eCourts case status</a>. See also <a href="/legal-drafting-software-india">legal drafting software</a>.</p>`,
    faq: [
      { q: 'Where does an appeal against conviction lie?', a: 'To the High Court if the trial was held by a Sessions Judge or Additional Sessions Judge, or if any court passed a sentence of more than seven years (Section 415(2) BNSS). A conviction by a Magistrate otherwise goes to the Sessions Court (Section 415(3) BNSS).' },
      { q: 'What is the time limit for a criminal appeal?', a: 'Sixty days to the High Court and thirty days to any other court, from the date of the sentence, under Article 115 of the Limitation Act, 1963. An appeal from a death sentence has thirty days.' },
      { q: 'Can the sentence be suspended while the appeal is pending?', a: 'Yes. Under Section 430 BNSS (old Section 389 CrPC) the appellate court may, for reasons recorded in writing, suspend the sentence and release the appellant on bail. The trial court can also grant bail to a convict who means to appeal in some cases, such as a person on bail sentenced to three years or less.' },
    ],
    sources: [
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023, Sections 415, 416, 423, 430 and 531 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
      { label: 'Limitation Act, 1963, Sections 5 and 12 and Article 115 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
    ],
    checkedAgainst: 'the Bharatiya Nagarik Suraksha Sanhita, 2023 and the Limitation Act, 1963',
    cta: 'Draft a criminal appeal with DifAi',
  },
  {
    slug: 'revision-petition-format',
    kind: 'format',
    crumb: 'Revision petition format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Revision Petition Format: Civil and Criminal | DifAi',
    description: `Revision petition format: civil revision under Section 115 CPC, criminal revision under Section 438 BNSS (old 397). ${FREE}`,
    h1: 'Revision petition format: civil and criminal',
    answer:
      'A revision petition asks a superior court to call for the record of a lower court and correct an order passed without jurisdiction, illegally or improperly. A civil revision lies to the High Court under Section 115 CPC. A criminal revision lies to the Sessions Judge or the High Court under Section 438 BNSS (old Section 397 CrPC). It sets out the impugned order, facts, grounds and prayer.',
    body: `
<h2>The format: civil revision petition</h2>
<p>This is the order DifAi uses, with the Madras High Court heading as the example. For another High Court, use that Court's heading and case type.</p>
<pre class="format">IN THE HIGH COURT OF JUDICATURE AT MADRAS
[(MADURAI BENCH), if filed at Madurai]

C.R.P.[(PD) / (NPD)] No. ______ of [Year]

[Name of the petitioner], [description and address]
                                    ... PETITIONER/[Plaintiff / Defendant]
Vs.

[Name of the respondent], [description and address]
                                    ... RESPONDENT/[Defendant / Plaintiff]

CIVIL REVISION PETITION UNDER SECTION 115 OF THE CODE OF CIVIL
PROCEDURE, 1908
[or: UNDER ARTICLE 227 OF THE CONSTITUTION OF INDIA]

Civil Revision Petition filed under Section 115 of the Code of Civil
Procedure, 1908 against the order dated [Date] passed in [I.A. No. /
E.P. No. ___ of ___ in O.S. No. ___ of ___] on the file of [Court
below].

MOST RESPECTFULLY SHOWETH:

1. This revision is directed against the order dated [Date] passed in
   [I.A. No. / O.S. No.] on the file of [Court below].

2. The address of the petitioner for the service of all notices and
   processes is that of the counsel, M/s. [Name], Advocates.

3. FACTS: [The suit, the application, what each side said and what
   the court below ordered.]

4. No appeal lies against the impugned order. The court below has
   exercised a jurisdiction not vested in it by law, or failed to
   exercise a jurisdiction so vested, or acted in the exercise of its
   jurisdiction illegally or with material irregularity; and the
   impugned order, had it been made in favour of the petitioner,
   would have finally disposed of the proceedings.
   [Under Article 227: The impugned order is an order made in the
   course of the proceeding. The petitioner invokes the power of
   superintendence of this Hon'ble Court over the court below, which
   has acted beyond its jurisdiction or in flagrant disregard of the
   law, occasioning a failure of justice.]

5. GROUNDS:
   A. [First ground.]
   B. [Second ground.]
   C. [Further grounds.]

6. This revision is filed within ninety days of the impugned order,
   the period prescribed by Article 131 of the Schedule to the
   Limitation Act, 1963.
   [If late: There is a delay of [__] days in filing this revision,
   the condonation of which is sought by a separate petition under
   Section 5 of the Limitation Act, 1963.]

PRAYER:

It is, therefore, most respectfully prayed that this Hon'ble Court
may be pleased to set aside the order dated [Date] passed in [I.A.
No.] on the file of [Court below] [and allow / dismiss I.A. No. ___],
and pass such other and further orders as this Hon'ble Court may deem
fit and proper in the circumstances of the case, and thus render
justice.

INTERIM PRAYER:

[Pending disposal of this Civil Revision Petition, to stay all
further proceedings in [O.S. No.] on the file of [Court below].]

Place: [Place]
Date:  [Date]                           Counsel for the Petitioner

[File the certified copy of the impugned order with the revision.
The interim stay is moved by a separate C.M.P. under Section 151 CPC
with the petitioner's affidavit.]</pre>
<h2>The format: criminal revision petition</h2>
<pre class="format">IN THE HIGH COURT OF JUDICATURE AT MADRAS
[(MADURAI BENCH), if filed at Madurai]
(CRIMINAL REVISIONAL JURISDICTION)
[or: IN THE COURT OF THE PRINCIPAL SESSIONS JUDGE, [PLACE]]

CRL.R.C.[(MD)] No. ______ of [Year]
[CRL.R.P. No. ______ of [Year], before the Sessions Court]

[Name of the petitioner], [description and address]
                                    ... PETITIONER/[Accused / Complainant]
Vs.

[State rep. by the Inspector of Police, [Police station], [District]
/ Name of the other party]                  ... RESPONDENT

CRIMINAL REVISION PETITION UNDER SECTIONS 438 AND 442 BNSS
[Sections 438 and 440 BNSS before the Sessions Judge]

Criminal Revision filed under Sections 438 and 442 of the Bharatiya
Nagarik Suraksha Sanhita, 2023 to call for the records and set aside
the [judgment / order] dated [Date] passed by [Court below] in
[Crl.A. No. / C.C. No. / Crl.M.P. No.].

MOST RESPECTFULLY SHOWETH:

1. This revision is directed against the [judgment / order] dated
   [Date] passed by [Court below] in [case number], which is not an
   interlocutory order.
   [Where the petitioner stands convicted: The petitioner stands
   convicted for the offences under [Sections and Act].]

2. The address of the petitioner for the service of all notices and
   processes is that of the counsel, M/s. [Name], Advocates.

3. FACTS: [The case, the order of the trial court and, where there
   was an appeal, the order of the appellate court.]

4. The impugned order suffers from illegality, impropriety and
   incorrectness which call for the exercise of the revisional
   jurisdiction of this Hon'ble Court.

5. GROUNDS:
   A. [First ground.]
   B. [Second ground.]
   C. [Further grounds.]

6. No appeal lies against the impugned order, and the petitioner has
   not applied in revision against it before any other court.

7. This revision is filed within the period of ninety days prescribed
   by Article 131 of the Schedule to the Limitation Act, 1963.
   [If late: a separate petition under Section 5 of the Limitation
   Act, 1963 is filed to condone the delay of [__] days.]

PRAYER:

It is, therefore, most respectfully prayed that this Hon'ble Court
may be pleased to call for the records relating to the [judgment /
order] dated [Date] passed by [Court below] in [case number], set
aside the same [and acquit the petitioner of the offences under
____], and pass such other and further orders as this Hon'ble Court
may deem fit and proper in the circumstances of the case, and thus
render justice.

Place: [Place]
Date:  [Date]                           Counsel for the Petitioner

[File the certified copy of the impugned order with the revision.
Where the petitioner is serving a sentence, a petition under Section
430 read with Section 442 BNSS to suspend it is filed with the
revision, with the petitioner's affidavit.]</pre>
<h2>Parts of a revision petition</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The revisional court, the case number left blank, and the parties with their position in the court below.</td></tr>
<tr><td>Impugned order</td><td>What the order is, its date, the court that passed it and the case it was passed in.</td></tr>
<tr><td>Facts</td><td>How the order came to be passed, in date order.</td></tr>
<tr><td>Jurisdiction paragraph</td><td>Civil: that no appeal lies and the court below erred in jurisdiction or acted illegally or with material irregularity. Criminal: that the order is not interlocutory and is illegal, improper or incorrect.</td></tr>
<tr><td>Grounds</td><td>Lettered A, B, C, each a distinct legal error in the order.</td></tr>
<tr><td>Limitation</td><td>That the revision is within 90 days under Article 131, or that a delay petition is filed with it.</td></tr>
<tr><td>Prayer and interim prayer</td><td>To set aside the order, and a stay of the proceedings below (civil) or suspension of sentence (criminal) by a separate petition.</td></tr>
</table>
<h2>Civil and criminal revision: the rules</h2>
<table>
<tr><th>Point</th><th>Civil revision</th><th>Criminal revision</th></tr>
<tr><td>Provision</td><td>Section 115 CPC</td><td>Section 438 BNSS, with Section 440 (Sessions Judge) or Section 442 (High Court). Old Sections 397, 399 and 401 CrPC.</td></tr>
<tr><td>Which court</td><td>The High Court only</td><td>The Sessions Judge or the High Court. Once a person has applied to one, that person cannot apply again to the other (Section 438(3) BNSS).</td></tr>
<tr><td>Against what</td><td>A case decided by a subordinate court in which no appeal lies, on a jurisdictional error, illegality or material irregularity</td><td>Any finding, sentence or order of an inferior criminal court, on its correctness, legality or propriety</td></tr>
<tr><td>Interlocutory orders</td><td>Only if the order, had it gone the applicant's way, would have finally disposed of the suit or proceeding. Otherwise, consider Article 227.</td><td>No revision lies (Section 438(2) BNSS)</td></tr>
<tr><td>Where an appeal lies</td><td>No revision (Section 115(2) CPC)</td><td>No revision at the instance of a party who could have appealed and did not (Section 442(4) BNSS)</td></tr>
<tr><td>Time limit</td><td>90 days from the order (Article 131, Limitation Act)</td><td>90 days from the order or sentence (Article 131, Limitation Act)</td></tr>
<tr><td>Stay</td><td>The revision does not stay the suit unless the High Court stays it (Section 115(3) CPC)</td><td>Suspension of sentence by a petition under Section 430 read with Section 442 BNSS</td></tr>
<tr><td>Madras High Court case type</td><td>C.R.P.(PD) or C.R.P.(NPD)</td><td>Crl.R.C.; before the Sessions Court, Crl.R.P.</td></tr>
</table>
<p>Some States have amended Section 115 CPC, so check the local amendment. No civil revision lies against an interlocutory order of a Commercial Court (Section 8, Commercial Courts Act, 2015). In a criminal revision, the High Court cannot convert a finding of acquittal into one of conviction. For the counting rules, see the <a href="/limitation-period-revision-petition">limitation period for a revision petition</a>.</p>
<h2>Revision petition format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished revision petition as a Word file and as a PDF. A civil revision is filed only in the High Court, so it stays in English, as does a criminal revision in the High Court. A criminal revision before the Sessions Court can also be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese.</p>
<h2>Draft it in DifAi</h2>
<p>Tell DifAi which order you want revised, when and by which court it was passed, and what went wrong. It checks that a revision lies and not an appeal, works out the 90 days, asks for what is missing, and never invents a fact: details you have not given stay as marked blanks. Download it in Word or PDF and follow the case with <a href="/ecourts-case-status">eCourts case status</a>. Track the deadline with the <a href="/limitation-calculator">limitation calculator</a>.</p>`,
    faq: [
      { q: 'What is the difference between a revision and an appeal?', a: 'An appeal is a right given by statute and reopens facts and law. A revision is a supervisory power: the higher court calls for the record and corrects errors of jurisdiction, illegality or impropriety. Where an appeal lies, a revision generally does not.' },
      { q: 'Can a revision be filed against an interlocutory order?', a: 'In a criminal case, no: Section 438(2) BNSS bars it. In a civil case, only if the order, had it gone the applicant\'s way, would have finally disposed of the suit or proceeding. Other interlocutory orders are usually challenged under Article 227.' },
      { q: 'What is the time limit for a revision petition?', a: 'Ninety days from the date of the decree, order or sentence, for both civil and criminal revisions, under Article 131 of the Limitation Act, 1963. The court may condone delay under Section 5.' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908, Section 115 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023, Sections 438, 440, 442 and 430 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
      { label: 'Limitation Act, 1963, Section 5 and Article 131 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
    ],
    checkedAgainst: 'the Code of Civil Procedure, 1908, the Bharatiya Nagarik Suraksha Sanhita, 2023 and the Limitation Act, 1963',
    cta: 'Draft a revision petition with DifAi',
  },
  {
    slug: 'cheque-bounce-notice-reply-format',
    kind: 'format',
    crumb: 'Cheque bounce notice reply format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Cheque Bounce Notice Reply Format (Section 138) | DifAi',
    description: `Reply to a Section 138 cheque bounce notice: denial of debt, security cheque defence, demand to return the cheque. ${FREE}`,
    h1: 'Reply to cheque bounce notice format (Section 138 NI Act)',
    answer:
      "A reply to a cheque bounce notice is the drawer's advocate's letter answering the payee's demand notice under Section 138 of the Negotiable Instruments Act, 1881. No law requires a reply, but it records the defence early. It denies that the cheque was issued for a legally enforceable debt, gives the true facts, such as a security cheque, and asks for the cheque back.",
    body: `
<h2>The format</h2>
<pre class="format">REPLY TO LEGAL NOTICE UNDER SECTION 138 OF THE NEGOTIABLE
INSTRUMENTS ACT, 1881

[Name of the advocate]
Advocate
[Chamber address]
Ph. [Phone number]

By [Registered Post with Acknowledgment Due / Speed Post]
Dated: [Date of reply]

To,
[Name of the payee's advocate], Advocate,
[Address]

SUB: Reply to your legal notice dated [Date of notice] under Section
138 of the Negotiable Instruments Act, 1881, issued on behalf of
[Name of the payee].

Dear Sir / Madam,

Your legal notice dated [Date of notice] has been placed before me by
my client [Name of the drawer], residing at [Address], and I am
instructed to reply on behalf of my client as under:

A. That the notice under reply contains false and frivolous facts and
   deserves to be withdrawn, as no claim is made out against my
   client. All the averments in the notice are denied, except those
   specifically admitted in this reply.

B. That the true facts are: [How and when the cheque came into your
   client's hands, e.g. a signed cheque given on [Date] as security
   for ____; the transaction it related to; payments already made,
   with dates and modes; and why no amount is due.]

C. That it is specifically denied that Cheque No. [Cheque No.] dated
   [Date] for Rs. [Amount] drawn on [Bank and branch] was issued by my
   client in discharge of any legally enforceable debt or other
   liability towards your client.

D. That my client denies any liability whatsoever towards your
   client. [The averments in paragraph [__] of the notice are false
   and denied, because ____.]

E. That your client is called upon to return the said cheque [and
   the other signed cheques / documents held by him] to my client
   within [7] days of receipt of this reply.

In view of the aforesaid facts, your client is advised to withdraw the
said notice and to return the said cheque to my client within [7]
days of receipt of this reply, and not to drag my client into
frivolous litigation, failing which my client shall be constrained to
contest the same and to proceed against your client under the
relevant provisions of law, at the costs, risks and consequences of
your client.

Yours sincerely,

[Name of the advocate]
Advocate
Place: [Place]

Copy kept in my office for future reference and use.</pre>
<h2>Parts of a reply to a cheque bounce notice</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Letterhead and dispatch</td><td>The advocate's name, address and phone, the mode of dispatch, and the date of the reply.</td></tr>
<tr><td>Addressee and subject</td><td>The payee's advocate who sent the notice, and the date of the notice being answered.</td></tr>
<tr><td>Instructions</td><td>That the notice was placed before you by the drawer, named with address.</td></tr>
<tr><td>General denial</td><td>That the notice is false and every averment not admitted is denied.</td></tr>
<tr><td>True facts</td><td>Why the payee holds the cheque, what it was given for, what has been paid, and why nothing is due. This is the heart of the reply.</td></tr>
<tr><td>Specific denial</td><td>That the cheque, identified by number, date, amount and bank, was not issued for a legally enforceable debt or liability.</td></tr>
<tr><td>Return of the cheque</td><td>A demand that the cheque and any other signed cheques or documents be returned within a stated time.</td></tr>
<tr><td>Closing</td><td>A call to withdraw the notice, and that the drawer will contest any case.</td></tr>
</table>
<h2>Defences to set out in the reply</h2>
<table>
<tr><th>Defence</th><th>What to state</th></tr>
<tr><td>Security cheque</td><td>What the cheque secured, when it was given, and that no amount was actually due when it was presented. A cheque given as security can still found a complaint if the debt was due on presentation, so give the facts, not just the word "security".</td></tr>
<tr><td>No legally enforceable debt</td><td>That the amount was never lent or owed, was already repaid, or is not recoverable in law, with the facts that show it.</td></tr>
<tr><td>Amount already paid</td><td>Each payment, with its date and mode, and that the cheque amount was not due when presented.</td></tr>
<tr><td>Blank cheque filled in</td><td>When and why a signed blank cheque was handed over, and that the amount and date were filled in without authority. A signature on a blank cheque does not by itself rebut the presumption, so state the facts precisely.</td></tr>
<tr><td>Defects in the notice</td><td>For example, a notice sent more than 30 days after the bank's return memo, or a demand for a sum different from the cheque amount.</td></tr>
</table>
<p>Under Section 139 of the NI Act, the court presumes that the holder received the cheque for the discharge of a debt or liability, unless the contrary is proved. A reply alone does not rebut that presumption, but a prompt, specific reply puts the defence on record before any complaint is filed. If the amount is in fact due, paying the cheque amount within 15 days of receiving the notice means no offence under Section 138 is made out; sending a reply does not stop those 15 days running. See the <a href="/cheque-bounce-notice-section-138">Section 138 notice timeline</a>.</p>
<h2>After the reply</h2>
<p>If the drawer does not pay within the 15 days, the payee may file a complaint within one month after those 15 days end (Section 142(1)(b)). See the <a href="/limitation-period-cheque-bounce-complaint">limitation for a cheque bounce complaint</a>. The offence is compoundable (Section 147), so the parties can settle at any stage of the case.</p>
<h2>Cheque bounce notice reply format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished reply as a Word file and as a PDF. A reply notice is not a High Court document, so it can also be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese.</p>
<h2>Draft it in DifAi</h2>
<p>Give DifAi the notice you received and your client's version: why the cheque was given and why nothing is due. It writes the denials and the true facts, asks for what is missing, such as the cheque number or the payments made, and never invents a fact: details you have not given stay as marked blanks. Download it in Word or PDF. See also <a href="/legal-notice-drafting">legal notice drafting</a>.</p>`,
    faq: [
      { q: 'Is it compulsory to reply to a cheque bounce notice?', a: 'No. The NI Act does not require a reply. But a specific reply records the defence early, before any complaint is filed, and asks for the cheque back.' },
      { q: 'What is the time limit to reply to a Section 138 notice?', a: 'There is no fixed time to reply. What matters is the 15 days from receipt of the notice: if the cheque amount is paid within them, no offence under Section 138 is made out. A reply does not extend that period.' },
      { q: 'Is a security cheque a defence to a Section 138 notice?', a: 'It depends on the facts. If no debt was due when the cheque was presented, that is a defence. If the debt it secured had become due, a complaint can still lie. State exactly what the cheque secured and what was due.' },
    ],
    sources: [
      { label: 'Negotiable Instruments Act, 1881, Sections 138, 139, 142 and 147 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2189' },
    ],
    checkedAgainst: 'the Negotiable Instruments Act, 1881, Sections 138, 139, 142 and 147',
    cta: 'Draft a cheque bounce notice reply with DifAi',
  },
  {
    slug: 'specific-performance-suit-format',
    kind: 'format',
    crumb: 'Specific performance suit format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Specific Performance Suit Format (SRA s.10, 16) | DifAi',
    description: `Plaint for specific performance of an agreement for sale: readiness and willingness, Article 54, refund prayer. ${FREE}`,
    h1: 'Specific performance suit format (agreement for sale)',
    answer:
      'A suit for specific performance asks the civil court to compel the seller to execute the sale deed promised in an agreement for sale. It is a plaint under Order VII Rule 1 CPC for relief under Section 10 of the Specific Relief Act, 1963. It pleads the agreement, advance, refusal, legal notice, readiness and willingness under Section 16(c), cause of action, limitation, valuation and the prayer.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses for a buyer\'s suit against a seller who will not complete the sale. Every fact is a [bracketed] blank.</p>
<pre class="format">IN THE COURT OF THE [PRINCIPAL SUBORDINATE JUDGE / DISTRICT JUDGE], [PLACE]

O.S. No. ______ of [Year]

[Name of the plaintiff], [son / daughter / wife] of [Name],
aged about [__] years, residing at [full address].   ... Plaintiff

-Vs-

[Name of the defendant], [son / daughter / wife] of [Name],
aged about [__] years, residing at [full address].   ... Defendant

PLAINT FILED UNDER ORDER VII RULE 1 OF THE CODE OF CIVIL PROCEDURE,
1908 FOR SPECIFIC PERFORMANCE OF CONTRACT

MOST RESPECTFULLY SHOWETH:

1. The plaintiff is [description of the plaintiff].

2. The defendant is the absolute owner of the property bearing
   [survey number / door number, village, taluk] (hereinafter
   referred to as the suit property), more fully described in the
   Schedule below.

3. On [date of the agreement], the plaintiff and the defendant entered
   into [an agreement in writing / a registered agreement of sale,
   Document No. ___ of ____, Sub-Registrar Office, ______], by which
   the defendant agreed to sell the suit property to the plaintiff for
   Rs. [total consideration]/-.

4. The plaintiff paid Rs. [amount]/- to the defendant as earnest money
   on [date] by [mode]. The balance of Rs. [amount]/- was to be paid at
   the time of execution of the sale deed, [on or before (date fixed
   for performance) / within (period) from the agreement].

5. [How the defendant avoided or refused to perform: requests made by
   the plaintiff, the defendant\'s replies, any attempt to sell to
   others, with dates.]

6. The plaintiff issued a legal notice dated [date], served on [date],
   calling upon the defendant to receive the balance and execute the
   sale deed. [The defendant sent a reply dated (date) / The defendant
   has neither replied nor complied.]

7. READINESS AND WILLINGNESS: The plaintiff has always been and is
   still ready and willing to perform his/her part of the agreement by
   paying the balance of Rs. [amount]/- [and has the funds: (bank
   balance / loan sanction / other proof)]. [Steps taken to show it,
   with dates.] (Section 16(c) of the Specific Relief Act, 1963.)

8. CAUSE OF ACTION: The cause of action arose on [date of the
   agreement], on [date fixed for performance / date the plaintiff had
   notice of refusal] and on [date of the legal notice], at [place],
   and is still subsisting as the defendant has refused to perform.

9. LIMITATION: The suit is within time under Article 54 of the
   Schedule to the Limitation Act, 1963: three years from [the date
   fixed for performance, (date) / the date the plaintiff had notice
   that performance was refused, (date)].

10. JURISDICTION: This Court has territorial jurisdiction under
    Section 16 of the Code of Civil Procedure, 1908, as the suit
    property is situate within its limits, and pecuniary jurisdiction,
    the suit being valued at Rs. [amount]/-.

11. VALUATION AND COURT FEE: The suit is valued on the amount of the
    consideration, Rs. [amount]/-, under [section of the State court
    fees and suits valuation Act] [, together with the fee for the
    relief of injunction], and court fee of Rs. [amount]/- is paid.

PRAYER:

It is, therefore, most respectfully prayed that this Hon\'ble Court
may be pleased to:
(a) pass a decree of specific performance of the agreement dated
    [date], directing the defendant to receive the balance of
    Rs. [amount]/-, execute the sale deed in favour of the plaintiff
    and hand over possession of the suit property [, and in default,
    to have the sale deed executed through this Hon\'ble Court];
[(b) in the alternative, if specific performance is refused, direct
    the defendant to refund the earnest money of Rs. [amount]/- with
    interest at [__]% per annum from [date of payment] till
    realisation (Section 22(1)(b) of the Specific Relief Act, 1963);]
[(c) grant a permanent injunction restraining the defendant, his/her
    men and agents from alienating or encumbering the suit property
    to any third party;]
(d) award the costs of the suit; and
(e) pass such further or other orders as this Hon\'ble Court may deem
    fit and proper, and thus render justice.

                                                    PLAINTIFF
Place: [Place]
Date:  [Date]                           Counsel for the Plaintiff

VERIFICATION:
Verified at [place] on this [date] that the contents of paras 1 to
[__] of the plaint are true to my knowledge, the remaining paras are
true on information received and believed to be true, and the last
para is the humble prayer to this Hon\'ble Court.

                                                    PLAINTIFF

[The plaint is supported by an affidavit of the plaintiff.]

SCHEDULE OF THE SUIT PROPERTY
[Registration district, sub-district, village, survey number,
extent, door number and the four boundaries.]</pre>
<h2>Parts of a specific performance suit</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The court, the suit number left blank, and the buyer and seller with parentage, age and address.</td></tr>
<tr><td>The agreement</td><td>Its date, whether it is registered, its document number if any, and the total price. DifAi will not draft the suit without a written agreement identified by date.</td></tr>
<tr><td>Earnest money and balance</td><td>What was paid, when and how, and the balance. Earnest plus balance must equal the price; DifAi checks the sum.</td></tr>
<tr><td>Refusal and notice</td><td>How the seller avoided the sale, and the legal notice with its dates of issue and service and any reply.</td></tr>
<tr><td>Readiness and willingness</td><td>A separate paragraph that the plaintiff has always been and still is ready and willing, with the proof of funds. DifAi refuses to draft a suit silent on it.</td></tr>
<tr><td>Cause of action and limitation</td><td>The date and place, and Article 54 with the date time runs from.</td></tr>
<tr><td>Jurisdiction, valuation and court fee</td><td>Section 16 CPC (property within the court\'s limits), the value on the consideration, and the fee under the State\'s court fees law.</td></tr>
<tr><td>Prayer</td><td>Specific performance with execution of the sale deed and possession, and, if wanted, refund of earnest money in the alternative and an injunction against alienation.</td></tr>
<tr><td>Verification, affidavit and schedule</td><td>Order VI Rule 15 verification, the supporting affidavit, and the property schedule with boundaries.</td></tr>
</table>
<h2>Specific performance after the 2018 amendment</h2>
<ul>
<li><strong>Relief is no longer discretionary.</strong> Section 10 of the Specific Relief Act, as amended in 2018, says the court shall enforce specific performance, subject only to Section 11(2), Section 14 and Section 16. The old discretion under Section 20 was removed.</li>
<li><strong>Readiness and willingness (Section 16(c)).</strong> Relief is barred to a plaintiff who fails to prove that he has performed, or has always been ready and willing to perform, the essential terms he had to perform. Plead it in its own paragraph and prove it with evidence of funds. The plaintiff need not tender or deposit the money unless the court directs.</li>
<li><strong>Possession and refund must be claimed (Section 22).</strong> Possession, and refund of the earnest money if specific performance is refused, are granted only if specifically claimed. Ask for them in the plaint. The court may allow an amendment at any stage to add them.</li>
<li><strong>Compensation (Section 21).</strong> Compensation for breach, in addition to or instead of performance, must also be claimed in the plaint.</li>
<li><strong>Time limit for trial (Section 20C).</strong> Suits under the Act are to be disposed of within twelve months from service of summons on the defendant, extendable by up to six months with reasons.</li>
<li><strong>Unregistered agreement.</strong> Under the proviso to Section 49 of the Registration Act, 1908, an unregistered agreement can be received as evidence of the contract in a suit for specific performance.</li>
<li><strong>Limitation.</strong> Three years under Article 54 of the Limitation Act, 1963: see the <a href="/limitation-period-specific-performance">limitation period for specific performance</a>.</li>
</ul>
<h2>Specific performance suit format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished plaint as a Word file and as a PDF. A suit in a Subordinate Judge\'s or District Court can also be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. A suit on the original side of a High Court stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Describe the agreement, the payments and how the seller backed out. DifAi asks for what is missing, checks the price arithmetic and the Article 54 period, and never invents facts: anything you have not given stays as a marked blank. Download the plaint in Word or PDF. See <a href="/plaint-drafting">plaint drafting</a>.</p>`,
    faq: [
      { q: 'Is specific performance still a discretionary relief?', a: 'No. Since the 2018 amendment, Section 10 of the Specific Relief Act, 1963 says the court shall enforce specific performance, subject to Section 11(2), Section 14 and Section 16.' },
      { q: 'What does readiness and willingness mean in a specific performance suit?', a: 'Under Section 16(c), the plaintiff must prove that he has performed, or has always been ready and willing to perform, his essential terms, such as paying the balance. Plead it expressly and show the funds.' },
      { q: 'What is the limitation for a suit for specific performance?', a: 'Three years under Article 54 of the Limitation Act, 1963: from the date fixed for performance or, if none is fixed, from when the plaintiff has notice that performance is refused.' },
    ],
    sources: [
      { label: 'Specific Relief Act, 1963, Sections 10, 16, 20C, 21 and 22 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1583' },
      { label: 'Code of Civil Procedure, 1908, Section 16, Order VI Rule 15 and Order VII Rule 1 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
      { label: 'Limitation Act, 1963, Article 54 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
      { label: 'Registration Act, 1908, Section 49 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2190' },
    ],
    checkedAgainst: 'the Specific Relief Act, 1963 (as amended in 2018), the Code of Civil Procedure, 1908, the Limitation Act, 1963 and the Registration Act, 1908',
    cta: 'Draft a specific performance suit with DifAi',
  },
  {
    slug: 'permanent-injunction-suit-format',
    kind: 'format',
    crumb: 'Permanent injunction suit format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Permanent Injunction Suit Format (SRA s.38) | DifAi',
    description: `Suit for permanent injunction to protect possession: settled possession, the threat, valuation, specific prayer. ${FREE}`,
    h1: 'Permanent injunction suit format',
    answer:
      'A suit for permanent injunction asks the civil court for a decree forever restraining the defendant from a specific act, usually interfering with the plaintiff\'s possession of property. It is a plaint under Order VII Rule 1 CPC for relief under Sections 37(2) and 38 of the Specific Relief Act, 1963. It pleads possession and its basis, the threat, cause of action, valuation, jurisdiction and a precise prayer.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses for a bare injunction suit by a plaintiff in settled possession, before a District Munsif. Every fact is a [bracketed] blank.</p>
<pre class="format">IN THE COURT OF THE [PRINCIPAL DISTRICT MUNSIF], [PLACE]

O.S. No. ______ of [Year]

[Name of the plaintiff], [son / daughter / wife] of [Name],
aged about [__] years, [occupation],
residing at [full address].                          ... Plaintiff

-Vs-

1. [Name of the defendant 1], [relationship to the plaintiff, if
   any], residing at [address].
2. [Name of the defendant 2], residing at [address]. ... Defendants

PLAINT FILED UNDER ORDER VII RULE 1 OF THE CODE OF CIVIL PROCEDURE,
1908 FOR PERMANENT INJUNCTION

MOST RESPECTFULLY SHOWETH:

1. The plaintiff is in settled possession of the suit property,
   namely [description], more fully described in the Schedule below.
   Basis of possession: [title deed / patta / partition / lease, with
   date and number; tax receipts, electricity connection and other
   proof of possession].

2. [What the defendants did or threatened to do, with dates: e.g. on
   (date) the defendants attempted to trespass into the suit property
   and threatened to dispossess the plaintiff.]

[2A. The plaintiff lodged a complaint at [police station] on [date],
    but no action was taken.]

3. The plaintiff has no other efficacious remedy except to approach
   this Hon\'ble Court for the relief of injunction against the
   defendants.

4. CAUSE OF ACTION: The cause of action arose on [date] at [place],
   when the defendants threatened to disturb the plaintiff\'s
   possession, and is a continuing one.

5. VALUATION AND COURT FEE: The suit is for a bare injunction and is
   valued under [section of the State court fees and suits valuation
   Act] at Rs. [amount]/- for the purposes of court fee and
   jurisdiction, and court fee of Rs. [amount]/- is paid. The suit, so
   valued, is within the pecuniary jurisdiction of this Hon\'ble Court.

6. JURISDICTION: This Hon\'ble Court has territorial jurisdiction as
   [the suit property is situate within its limits].

PRAYER:

It is, therefore, most respectfully prayed that this Hon\'ble Court
may be pleased to:
(a) pass a decree for permanent injunction in favour of the
    plaintiff, restraining the defendants, their men, agents, servants
    and all persons claiming under them from [the specific act, e.g.
    trespassing into or interfering with the plaintiff\'s peaceful
    possession and enjoyment of the suit property];
(b) award the costs of the suit; and
(c) pass such further or other orders as this Hon\'ble Court may deem
    fit and proper, and thus render justice.

                                                    PLAINTIFF
Place: [Place]
Date:  [Date]                           Counsel for the Plaintiff

VERIFICATION:
Verified at [place] on this [date] that the contents of paras 1 to
[__] of the plaint are true to my knowledge, the remaining paras are
true on information received and believed to be true, and the last
para is the humble prayer to this Hon\'ble Court.

                                                    PLAINTIFF

SCHEDULE OF THE SUIT PROPERTY
[Registration district, sub-registration district, taluk, village,
survey number, extent, door number, and the four boundaries.]

[This plaint is supported by an affidavit of the plaintiff.]</pre>
<h2>Parts of a permanent injunction suit</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The court, the suit number left blank, the plaintiff with parentage, age, occupation and address, and each defendant, with any relationship to the plaintiff.</td></tr>
<tr><td>Possession</td><td>That the plaintiff is in settled possession and on what basis, with the documents that prove it. DifAi will not draft the suit without it.</td></tr>
<tr><td>The threat</td><td>What the defendants did or threatened, on which dates. A police complaint and its result, if any.</td></tr>
<tr><td>No other remedy</td><td>That an injunction is the only efficacious relief.</td></tr>
<tr><td>Cause of action</td><td>The date and the place, and that it continues.</td></tr>
<tr><td>Valuation and court fee</td><td>The value for a bare injunction and the fee under the State\'s court fees law, and that the suit is within the court\'s pecuniary limit.</td></tr>
<tr><td>Jurisdiction</td><td>Why the court has territorial jurisdiction, usually that the property lies within its limits.</td></tr>
<tr><td>Prayer</td><td>The exact act to be restrained. "Restrain the defendants" alone is too vague, and DifAi will not draft it.</td></tr>
<tr><td>Verification, schedule and affidavit</td><td>Order VI Rule 15 verification, the property schedule with boundaries, and the supporting affidavit.</td></tr>
</table>
<h2>The interim application filed with the suit</h2>
<p>A permanent injunction is granted only by the decree at the end of the trial. To protect possession meanwhile, the plaintiff files, along with the plaint, an interlocutory application for a temporary injunction under Order XXXIX Rules 1 and 2 read with Section 151 CPC, supported by an affidavit. It pleads a prima facie case, the balance of convenience and irreparable injury, and asks for the same restraint "pending disposal of the suit", often ad-interim at the first hearing. DifAi drafts that application as a separate document.</p>
<table>
<tr><th></th><th>Permanent injunction</th><th>Temporary injunction</th></tr>
<tr><td>Granted by</td><td>Decree, after hearing the suit on merits (Section 37(2) SRA)</td><td>Order on an interlocutory application (Section 37(1) SRA, Order XXXIX CPC)</td></tr>
<tr><td>Lasts</td><td>For good</td><td>Until disposal of the suit or further orders</td></tr>
<tr><td>Document</td><td>Plaint</td><td>I.A. with affidavit</td></tr>
</table>
<h2>When a permanent injunction is granted or refused</h2>
<ul>
<li><strong>Section 38.</strong> A perpetual injunction may be granted to prevent the breach of an obligation in the plaintiff\'s favour. Where the defendant invades or threatens the plaintiff\'s right to or enjoyment of property, it may be granted where there is no standard for measuring the damage, where money would not be adequate relief, or where it prevents a multiplicity of suits.</li>
<li><strong>Title in dispute (Section 34).</strong> If the defendant denies the plaintiff\'s title, a bare injunction may not be enough. Consider a suit for declaration of title with injunction, and plead title and its documents.</li>
<li><strong>Mandatory injunction (Section 39).</strong> To compel the defendant to undo something, such as removing a construction, ask for a mandatory injunction as well.</li>
<li><strong>Section 41.</strong> An injunction is refused where equally efficacious relief can be had by another usual mode of proceeding, where the plaintiff\'s own conduct disentitles him, or where he has no personal interest in the matter.</li>
</ul>
<h2>Permanent injunction suit format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished plaint as a Word file and as a PDF. An injunction suit in a District Munsif or other civil court below the High Court can also be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. A suit on the original side of a High Court stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Describe the property, how the plaintiff came to possess it and what the defendants are doing. DifAi asks for what is missing, such as the schedule or the exact act to restrain, and never invents a fact: what you have not told it stays as a marked blank. Download the plaint in Word or PDF. See <a href="/plaint-drafting">plaint drafting</a>, and track the suit once filed with <a href="/ecourts-case-status">eCourts case status</a>.</p>`,
    faq: [
      { q: 'Which law governs a suit for permanent injunction?', a: 'Sections 36 to 42 of the Specific Relief Act, 1963. Section 37(2) says a perpetual injunction is granted by a decree made at the hearing and on the merits, and Section 38 sets out when it may be granted.' },
      { q: 'What is the difference between a permanent and a temporary injunction?', a: 'A permanent injunction is part of the final decree and lasts for good. A temporary injunction is granted on an interlocutory application under Order XXXIX CPC and lasts until the suit is decided or the court orders otherwise.' },
      { q: 'Can I file only for injunction if the defendant disputes my title?', a: 'A bare injunction suit rests on possession. If title is seriously disputed, a suit for declaration of title with injunction under Section 34 of the Specific Relief Act is usually the safer course.' },
    ],
    sources: [
      { label: 'Specific Relief Act, 1963, Sections 34 and 36 to 42 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1583' },
      { label: 'Code of Civil Procedure, 1908, Section 151, Order VII Rule 1 and Order XXXIX (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
    ],
    checkedAgainst: 'the Specific Relief Act, 1963, Sections 34 and 36 to 42, and the Code of Civil Procedure, 1908',
    cta: 'Draft an injunction suit with DifAi',
  },
  {
    slug: 'execution-petition-format',
    kind: 'format',
    crumb: 'Execution petition format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Execution Petition Format under Order XXI Rule 11 | DifAi',
    description: `Execution petition under Order XXI Rule 11(2) CPC: the tabular particulars, mode of execution, attachment schedule. ${FREE}`,
    h1: 'Execution petition format (Order XXI Rule 11 CPC)',
    answer:
      'An execution petition is the decree-holder\'s written application asking the court to enforce a decree against the judgment-debtor. It is filed under Order XXI Rule 11(2) of the Code of Civil Procedure, 1908. It sets out, in tabular form, the suit, the parties, the decree date, any appeal, payments, earlier applications, the amount due with interest, costs, the person proceeded against and the mode of execution.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses for a money decree executed in a District Munsif\'s court. Items (a) to (j) follow Order XXI Rule 11(2). Every fact is a [bracketed] blank.</p>
<pre class="format">IN THE COURT OF THE [PRINCIPAL DISTRICT MUNSIF / SUBORDINATE JUDGE], [PLACE]

E.P. No. ______ of [Year]
in [O.S. No. ___ of ____]

[Name of the decree-holder]             ... Petitioner/Decree Holder

-Vs-

[Name of the judgment-debtor]           ... Respondent/Judgment Debtor

EXECUTION PETITION FILED UNDER ORDER XXI RULE 11(2) OF THE CODE OF
CIVIL PROCEDURE, 1908

The Decree Holder prays for execution of the decree dated [date], the
particulars whereof are stated hereunder:

(a) Number of the suit: [O.S. No. ___ of ____]
(b) Names of the parties: [Decree Holder] and [Judgment Debtor]
(c) Date of the decree: [date]
(d) Whether any appeal has been preferred from the decree:
    [No / Yes: A.S. No. ___, result or stay, if any]
(e) Whether any payment or other adjustment has been made between the
    parties after the decree: [Nil / details, with dates]
(f) Whether any previous applications have been made for execution
    of the decree, their dates and results: [Nil / details]
(g) The amount with interest due upon the decree, or other relief
    granted by it: principal Rs. [__]/-; interest at [__]% per annum
    from [date] to [date], Rs. [__]/-; total due with costs
    Rs. [__]/-, besides further interest till realisation
(h) The amount of the costs, if any, awarded: Rs. [__]/-
(i) The name of the person against whom enforcement of the decree is
    sought: [Judgment Debtor]
(j) The mode in which the assistance of the Court is required:
    [attachment and sale of the immovable property in the Schedule /
    attachment of salary / attachment and sale of movables / arrest
    and detention / delivery of possession / appointment of receiver]
[(k) For attachment of salary: the employer or disbursing officer,
    [name and address], [and the bank through which it is drawn].
    Attachment is sought only of the portion liable to attachment
    under Section 60(1) CPC.]
[(l) The property to be attached and sold is described in the
    Schedule below (Order XXI Rule 13 CPC).]

Police station within whose limits the judgment-debtor / the property
is situated: [police station]

PRAYER:

It is therefore prayed that this Hon\'ble Court may be pleased to
execute the decree dated [date] in [O.S. No.] in the mode stated in
item (j) above, and pass such further or other orders as this
Hon\'ble Court may deem fit and proper, and thus render justice.

                                                    DECREE HOLDER
Place: [Place]
Date:  [Date]                      Counsel for the Decree Holder

VERIFICATION:
Verified at [place] on this [date] that the contents of this
application are true to my knowledge and belief.

                                                    DECREE HOLDER

SCHEDULE OF PROPERTY
[District, sub-district, village, survey number, extent, door number]
Boundaries: North by [__], South by [__], East by [__], West by [__]

[Enclosure: certified copy of the decree (Order XXI Rule 11(3) CPC).]</pre>
<h2>Parts of an execution petition</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The executing court, the E.P. number left blank, the suit number, and the parties as decree-holder and judgment-debtor.</td></tr>
<tr><td>Items (a) to (c)</td><td>The suit number, the parties and the date of the decree. DifAi will not draft the petition without the decree identified.</td></tr>
<tr><td>Items (d) to (f)</td><td>Any appeal, any payment or adjustment after the decree, and earlier execution petitions with their results.</td></tr>
<tr><td>Items (g) and (h)</td><td>The principal, interest with rate and period, costs, and the total due. DifAi works out the interest when you give the rate and dates.</td></tr>
<tr><td>Item (i)</td><td>The person the decree is enforced against.</td></tr>
<tr><td>Item (j)</td><td>The mode of execution. It must be stated; DifAi refuses a petition without it.</td></tr>
<tr><td>Salary and property items</td><td>For salary attachment, the employer and disbursing officer. For property, a schedule that identifies it with boundaries.</td></tr>
<tr><td>Prayer and verification</td><td>Execution in the mode at item (j), signed and verified by the decree-holder or a person acquainted with the facts.</td></tr>
<tr><td>Enclosure</td><td>A certified copy of the decree, which the court may require under Order XXI Rule 11(3).</td></tr>
</table>
<h2>Modes of execution and the rules that go with them</h2>
<table>
<tr><th>Mode</th><th>Provision</th><th>What to add</th></tr>
<tr><td>Attachment and sale of immovable property</td><td>Order XXI Rules 13, 54 and 64</td><td>Description sufficient to identify the property: survey number, extent and boundaries.</td></tr>
<tr><td>Attachment of movables</td><td>Order XXI Rules 12 and 43</td><td>An inventory, if the movables are not in the judgment-debtor\'s possession.</td></tr>
<tr><td>Attachment of salary</td><td>Order XXI Rules 48 and 48A; Section 60(1) CPC</td><td>The employer. The first Rs. 1,000 and two-thirds of the rest of the monthly salary are exempt.</td></tr>
<tr><td>Arrest and detention</td><td>Section 51 and Order XXI Rule 37</td><td>Grounds; for a money decree the court first gives the judgment-debtor a chance to show cause.</td></tr>
<tr><td>Delivery of possession</td><td>Order XXI Rules 31 and 35</td><td>The property decreed, as described in the decree.</td></tr>
<tr><td>Decree for specific performance or injunction</td><td>Order XXI Rules 32 and 34</td><td>The act the judgment-debtor has failed to do; for a sale deed, a draft for the court to execute.</td></tr>
</table>
<h2>Which court, time limit and notice</h2>
<ul>
<li><strong>Court.</strong> A decree is executed by the court that passed it or the court to which it is sent for execution (Section 38 CPC); transfer is under Section 39.</li>
<li><strong>Limitation.</strong> Twelve years from when the decree becomes enforceable, under Article 136 of the Limitation Act, 1963. A decree granting a perpetual injunction has no time limit. See the <a href="/limitation-period-execution-of-decree">limitation period for execution of a decree</a>.</li>
<li><strong>Notice to the judgment-debtor.</strong> Under Order XXI Rule 22, a notice to show cause is issued if the petition is filed more than two years after the decree, or against a legal representative of a party.</li>
<li><strong>Transferee of the decree.</strong> A person to whom the decree is transferred applies under Order XXI Rule 16.</li>
<li><strong>Payment out of court.</strong> A payment or adjustment made outside court should be certified to the court under Order XXI Rule 2; show it at item (e).</li>
</ul>
<h2>Execution petition format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished petition as a Word file and as a PDF. An execution petition in a District Munsif, Subordinate Judge or District Court can also be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. A petition to execute a High Court decree on its original side stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Give DifAi the decree, the amount, what has been paid and how you want it enforced. It asks for what is missing, computes interest to the date of the petition, and never invents facts: an unknown detail stays as a marked blank. Download it in Word or PDF. Use the <a href="/limitation-calculator">limitation calculator</a> to check the twelve-year period.</p>`,
    faq: [
      { q: 'Under which provision is an execution petition filed?', a: 'Under Order XXI Rule 11(2) of the Code of Civil Procedure, 1908. The application is in writing, signed and verified, and gives the particulars in clauses (a) to (j) in tabular form.' },
      { q: 'Is a certified copy of the decree necessary?', a: 'Order XXI Rule 11(3) lets the court require the decree-holder to produce a certified copy of the decree, so it is usual to file one with the petition.' },
      { q: 'What is the time limit to execute a decree?', a: 'Twelve years from when the decree becomes enforceable, under Article 136 of the Limitation Act, 1963. A decree granting a perpetual injunction can be enforced at any time.' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908, Sections 38, 39, 51 and 60 and Order XXI (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
      { label: 'Limitation Act, 1963, Article 136 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
    ],
    checkedAgainst: 'the Code of Civil Procedure, 1908, Order XXI, and the Limitation Act, 1963, Article 136',
    cta: 'Draft an execution petition with DifAi',
  },
  {
    slug: 'amendment-petition-format',
    kind: 'format',
    crumb: 'Amendment petition format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Amendment Petition Format under Order VI Rule 17 | DifAi',
    description: `Petition to amend a plaint or written statement under Order VI Rule 17 CPC: the changes, reasons, due diligence. ${FREE}`,
    h1: 'Amendment petition format (Order VI Rule 17 CPC)',
    answer:
      'An amendment petition asks the civil court to permit a party to alter its plaint or written statement. It is an interlocutory application under Order VI Rule 17 read with Section 151 CPC. It identifies the suit and the pleading, sets out each proposed amendment word for word, explains why it is necessary, pleads due diligence if the trial has begun, and is supported by an affidavit.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses for an application to amend a plaint in a district court. For a written statement, swap the roles. Every fact is a [bracketed] blank.</p>
<pre class="format">IN THE COURT OF THE [PRINCIPAL DISTRICT MUNSIF / SUBORDINATE JUDGE], [PLACE]

I.A. No. ______ of [Year]
in
[O.S. No. ___ of ____]

[Name of the applicant]                 ... PETITIONER / [PLAINTIFF]

Vs.

[Name of the respondent]                ... RESPONDENT / [DEFENDANT]

PETITION UNDER ORDER VI RULE 17 READ WITH SECTION 151 OF THE CODE OF
CIVIL PROCEDURE, 1908

MOST RESPECTFULLY SHOWETH:

1. The petitioner is the [plaintiff] in [O.S. No.]. The petitioner
   seeks to amend the [plaint / written statement] filed on [date] as
   set out below.

2. The proposed amendments are:
   (1) In paragraph [__], after the words "[existing words]", insert
       "[new words]".
   (2) Insert the following as paragraph [5A] after paragraph [5]:
       "[text of the new paragraph]".
   (3) In the prayer, [add / substitute] clause [__]: "[text]".
   (4) [Delete the words "[__]" in paragraph [__].]

3. REASONS FOR THE AMENDMENT: [Why the amendment is needed, and how
   and when the petitioner came to know of the matter.]

4. The proposed amendments are necessary for determining the real
   questions in controversy between the parties. They do not change
   the nature of the [suit / defence], and no prejudice will be caused
   to the respondent, who will have an opportunity to answer them.

5. [If the trial has not commenced:] The trial has not commenced.
   [If the trial has commenced:] The trial has commenced. In spite of
   due diligence, the petitioner could not have raised the matter
   before the commencement of trial, because [explanation, with
   dates].

PRAYER:

It is, therefore, prayed that this Hon\'ble Court may be pleased to
permit the petitioner to amend the [plaint / written statement] by
carrying out the proposed amendments set out above, and pass such
other and further orders as this Hon\'ble Court may deem fit and
proper, and thus render justice.

Place: [Place]
Date:  [Date]                           Counsel for the Petitioner

AFFIDAVIT FILED IN SUPPORT OF THE PETITION

I, [Name], [son / daughter / wife of ____], aged about [__] years,
residing at [address], do hereby solemnly affirm and sincerely state
as follows:
1. I am the petitioner herein and as such I am well acquainted with
   the facts of the case. I am competent to swear to this affidavit.
2. The facts stated in the accompanying petition are true to my
   knowledge, information and belief, and I adopt them as part of
   this affidavit.
3. For the reasons stated therein, I pray that this Hon\'ble Court may
   be pleased to grant the relief prayed for in the petition, and thus
   render justice.

VERIFICATION: I, the deponent above named, verify that the contents of
this affidavit are true and correct to my knowledge, information and
belief, and that nothing material has been concealed.

Solemnly affirmed at [place] on this the ___ day of ______ [Year] and
signed [his / her] name in my presence.                 DEPONENT

BEFORE ME,
[ADVOCATE / NOTARY PUBLIC]</pre>
<h2>Parts of an amendment petition</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The court, the I.A. number left blank, the suit number, and the parties with their roles in the suit.</td></tr>
<tr><td>Pleading to be amended</td><td>Whether it is the plaint or the written statement, and the date it was filed.</td></tr>
<tr><td>Proposed amendments</td><td>Each change word for word: what is inserted, substituted or deleted, and where. A bare prayer to "amend the plaint" is refused by DifAi, because the court allows a specific text.</td></tr>
<tr><td>Reasons</td><td>Why the amendment is needed and when the party learnt of the matter.</td></tr>
<tr><td>Necessity and no prejudice</td><td>That it is needed to decide the real questions, does not change the nature of the case, and the other side can answer it.</td></tr>
<tr><td>Trial stage and due diligence</td><td>Whether the trial has begun. If it has, why the matter could not have been raised earlier despite due diligence. DifAi will not draft the petition without this averment once trial has begun.</td></tr>
<tr><td>Prayer</td><td>Leave to carry out the amendments as set out.</td></tr>
<tr><td>Affidavit</td><td>The applicant\'s affidavit in support, with verification.</td></tr>
</table>
<h2>Before and after the trial begins: the proviso</h2>
<p>Order VI Rule 17 lets the court, at any stage of the proceedings, allow either party to alter or amend its pleadings in such manner and on such terms as may be just, and all amendments necessary for determining the real questions in controversy shall be made. The proviso, added in 2002, bars an amendment after the trial has commenced unless the court concludes that, in spite of due diligence, the party could not have raised the matter before the trial began. Explain the diligence with facts and dates: when the document or fact came to light and why it could not have been found earlier.</p>
<h2>Points courts look at</h2>
<ul>
<li><strong>Changes in the case.</strong> An amendment that only adds facts or particulars to the same cause of action is more readily allowed than one that sets up a wholly new case.</li>
<li><strong>Limitation.</strong> An amendment that introduces a fresh claim already barred by limitation is likely to be opposed on that ground.</li>
<li><strong>Written statement.</strong> A defendant may add new defences, but an admission already made is not easily withdrawn.</li>
<li><strong>Costs.</strong> The court may allow an amendment on terms, including costs to the other side.</li>
<li><strong>Time to amend (Order VI Rule 18).</strong> Once leave is granted, the amendment must be carried out within the time the order fixes or, if none, within fourteen days of the order.</li>
<li><strong>Valuation.</strong> If the amendment raises the value of the suit, pay the extra court fee, and check that the suit stays within the court\'s pecuniary limit.</li>
<li><strong>Other provisions.</strong> Adding or striking out a party is under Order I Rule 10. Clerical or arithmetical mistakes in a judgment, decree or order are corrected under Section 152 CPC.</li>
</ul>
<h2>Amendment petition format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished petition and affidavit as a Word file and as a PDF. An amendment petition in a District Munsif, Subordinate Judge or District Court can also be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. A petition in a High Court stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Tell DifAi which pleading you want to change, what you want to add or remove, and the stage of the suit. It asks for anything missing, such as the due-diligence facts after trial has begun, and never invents a fact: what you have not given stays as a marked blank. Download it in Word or PDF. Keep the next hearing in your <a href="/advocate-diary">advocate diary</a>.</p>`,
    faq: [
      { q: 'Can a pleading be amended after the trial has started?', a: 'Only if the court concludes that, in spite of due diligence, the party could not have raised the matter before the trial commenced. This is the proviso to Order VI Rule 17 CPC.' },
      { q: 'How soon must the amended plaint be filed after the order?', a: 'Within the time fixed by the order or, if none is fixed, within fourteen days of the order, under Order VI Rule 18 CPC. After that, the party needs the court\'s extension.' },
      { q: 'Should the petition set out the exact amendment?', a: 'Yes. Set out each insertion, substitution or deletion word for word, with the paragraph it falls in, so the court can allow it as drafted.' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908, Sections 151 and 152, Order I Rule 10 and Order VI Rules 17 and 18 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
    ],
    checkedAgainst: 'the Code of Civil Procedure, 1908, Order VI Rules 17 and 18 and Sections 151 and 152',
    cta: 'Draft an amendment petition with DifAi',
  },
  {
    slug: 'mortgage-deed-format',
    kind: 'format',
    crumb: 'Mortgage deed format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Mortgage Deed Format: Simple Mortgage, Section 58 | DifAi',
    description: `Simple mortgage deed format under Section 58(b) TPA: loan, personal covenant, redemption, schedule, registration. ${FREE}`,
    h1: 'Mortgage deed format (simple mortgage)',
    answer:
      'A mortgage deed transfers an interest in specific immovable property to secure repayment of a loan. In a simple mortgage under Section 58(b) of the Transfer of Property Act, 1882, the mortgagor keeps possession, binds himself personally to repay, and agrees that on default the mortgagee may have the property sold. The deed records the loan, interest, repayment, redemption, the schedule and two attesting witnesses.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses for a simple mortgage between individuals. Every fact is a [bracketed] blank.</p>
<pre class="format">DEED OF SIMPLE MORTGAGE

THIS DEED OF SIMPLE MORTGAGE is made and executed at [Place] on [Date]
BY
[Name of the mortgagor], [S/o, D/o or W/o], aged [age], residing at
[address] (hereinafter called the "MORTGAGOR", which expression
shall, unless repugnant to the context, include his/her heirs,
executors, administrators, legal representatives and assigns) of the
ONE PART;
IN FAVOUR OF
[Name of the mortgagee], [S/o, D/o or W/o], aged [age], residing at
[address] (hereinafter called the "MORTGAGEE", which expression
shall include his/her heirs, executors, administrators and assigns)
of the OTHER PART.

WHEREAS the property more fully described in the Schedule hereunder
(the "Mortgaged Property") absolutely belongs to the Mortgagor, whose
title is as follows: [prior deed, document number, year and
Sub-Registrar office];
[AND WHEREAS (purpose of the loan);]
AND WHEREAS the Mortgagor requested the Mortgagee for a loan of
Rs. [amount]/- (Rupees [in words] only), and the Mortgagee agreed to
advance it on the security of the Mortgaged Property by way of simple
mortgage, on the terms set out below;

NOW THIS DEED OF MORTGAGE WITNESSETH AS FOLLOWS:
1. LOAN AND REPAYMENT: In consideration of Rs. [amount]/- advanced by
   the Mortgagee, the receipt of which the Mortgagor acknowledges, the
   Mortgagor covenants to repay the principal with simple interest at
   [__]% per annum as follows: [instalments / lump sum on (date)].
2. PERSONAL COVENANT: The Mortgagor binds himself/herself personally
   to pay the mortgage money and interest in accordance with clause 1.
3. MORTGAGE: As security, the Mortgagor mortgages the Mortgaged
   Property to the Mortgagee by way of simple mortgage, without
   delivering possession, and agrees that on default the Mortgagee
   shall have the right to cause the Mortgaged Property to be sold and
   the proceeds applied, so far as necessary, in payment of the
   mortgage money (Section 58(b), Transfer of Property Act, 1882).
4. REMEDY ON DEFAULT: On default, the Mortgagee\'s remedy is to sue for
   sale of the Mortgaged Property through the Court and to recover the
   amount due. Nothing in this deed authorises a sale without the
   intervention of the Court.
5. REDEMPTION: The Mortgagor may repay the entire mortgage money with
   interest at any time within the period in clause 1. On payment, the
   Mortgagee shall acknowledge full discharge in writing, execute a
   deed of release at the Mortgagor\'s cost, and return the title
   documents held (Section 60, Transfer of Property Act, 1882).
6. POSSESSION AND PRESERVATION: The Mortgagor shall remain in
   possession, pay all taxes and charges, commit no waste, and not
   sell, mortgage, lease or otherwise encumber the Mortgaged Property
   without the Mortgagee\'s written consent while any amount is due.
7. TITLE: The Mortgagor covenants that he/she has good and marketable
   title, and that the Mortgaged Property is free from all
   encumbrances, charges, attachments and court proceedings.

SCHEDULE (MORTGAGED PROPERTY)
[Survey No. / Plot No. / Door No.], [extent], [village or locality],
[taluk], [district]
Boundaries:
   North by : [__]
   South by : [__]
   East by  : [__]
   West by  : [__]

IN WITNESS WHEREOF the Mortgagor has signed this deed of mortgage on
the date and at the place first above written, in the presence of the
following attesting witnesses.

MORTGAGOR
([Name])

WITNESSES (name, parentage and address):
1. [Witness 1]
2. [Witness 2]</pre>
<h2>Parts of a mortgage deed</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Parties</td><td>The mortgagor (borrower and owner) and the mortgagee (lender), with parentage, age and address. DifAi will not draft the deed unless both are named.</td></tr>
<tr><td>Title recital</td><td>How the mortgagor owns the property: the prior deed, its number, year and registry office.</td></tr>
<tr><td>Loan recital</td><td>The amount advanced and, if useful, its purpose. The principal must be stated, or DifAi will not draft the deed.</td></tr>
<tr><td>Loan and repayment</td><td>The principal, the rate of interest and the repayment terms.</td></tr>
<tr><td>Personal covenant and mortgage</td><td>The mortgagor\'s personal promise to pay, and the mortgage without possession with the right to have the property sold. These two together make it a simple mortgage.</td></tr>
<tr><td>Remedy on default</td><td>Sale through the court.</td></tr>
<tr><td>Redemption</td><td>Repayment, release deed and return of title documents.</td></tr>
<tr><td>Possession, preservation and title</td><td>Who keeps possession, who pays taxes, no further encumbrance without consent, and the title promise.</td></tr>
<tr><td>Schedule and execution</td><td>The property with boundaries, the mortgagor\'s signature and two attesting witnesses.</td></tr>
</table>
<h2>Simple, English and other mortgages under Section 58</h2>
<table>
<tr><th>Kind</th><th>Section</th><th>Key feature</th></tr>
<tr><td>Simple mortgage</td><td>58(b)</td><td>No possession; personal covenant to pay; mortgagee may have the property sold through court.</td></tr>
<tr><td>Mortgage by conditional sale</td><td>58(c)</td><td>An ostensible sale that becomes absolute on default, or void on payment. The condition must be in the same document.</td></tr>
<tr><td>Usufructuary mortgage</td><td>58(d)</td><td>Possession goes to the mortgagee, who takes the rents or profits in place of interest or principal.</td></tr>
<tr><td>English mortgage</td><td>58(e)</td><td>Personal covenant to repay on a certain date, and an absolute transfer of the property subject to re-transfer on repayment.</td></tr>
<tr><td>Mortgage by deposit of title deeds</td><td>58(f)</td><td>Delivery of title documents with intent to create security, in the towns the State Government notifies. The usual form for bank loans.</td></tr>
<tr><td>Anomalous mortgage</td><td>58(g)</td><td>Any mortgage that is none of the above.</td></tr>
</table>
<p>DifAi\'s built-in format is the simple mortgage. DifAi also drafts other documents on request, so for an English or usufructuary mortgage, ask for that deed and give its terms.</p>
<h2>Registration, stamp duty and redemption</h2>
<ul>
<li><strong>Registration (Section 59 TPA).</strong> Where the principal money secured is one hundred rupees or more, a mortgage other than by deposit of title deeds can be made only by a registered instrument signed by the mortgagor and attested by at least two witnesses. Section 17(1)(b) of the Registration Act, 1908 also makes it compulsorily registrable.</li>
<li><strong>Stamp duty.</strong> Payable on the amount secured, at the rate of the State where the deed is executed. Check the State\'s schedule before execution.</li>
<li><strong>Right of redemption (Section 60 TPA).</strong> Once the principal is due, the mortgagor may pay or tender the mortgage money and require the return of the title documents and a written acknowledgement or re-transfer. A clause that defeats this right is liable to be struck down.</li>
<li><strong>Enforcing the mortgage.</strong> A simple mortgagee sues for sale under Section 67 TPA and Order XXXIV CPC, which provides for a preliminary and then a final decree. The time limit is twelve years from when the money becomes due, under Article 62 of the Limitation Act, 1963.</li>
<li><strong>Suit for redemption.</strong> The mortgagor\'s suit to redeem must be filed within thirty years from when the right to redeem accrues, under Article 61(a).</li>
</ul>
<h2>Mortgage deed format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished deed as a Word file and as a PDF. A mortgage deed is not a High Court document, so DifAi can also give it in any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. Check the language the Sub-Registrar accepts before registration.</p>
<h2>Draft it in DifAi</h2>
<p>Give DifAi the parties, the property, the loan amount, the interest and the repayment terms, and it drafts the deed in this layout. It asks for anything missing, never invents facts, and leaves unknown details as marked blanks. Download it in Word or PDF. If the loan is not repaid, DifAi drafts the <a href="/legal-notice-drafting">legal notice</a> and the suit as well.</p>`,
    faq: [
      { q: 'Is registration compulsory for a mortgage deed?', a: 'Yes, where the principal money secured is one hundred rupees or more. Section 59 of the Transfer of Property Act requires a registered instrument signed by the mortgagor and attested by at least two witnesses, except for a mortgage by deposit of title deeds.' },
      { q: 'What is the difference between a simple and an English mortgage?', a: 'In a simple mortgage, the mortgagor keeps the property and the mortgagee may have it sold through court on default. In an English mortgage, the property is transferred absolutely to the mortgagee, subject to re-transfer when the loan is repaid on the agreed date.' },
      { q: 'What is the limitation for a suit on a mortgage?', a: 'Twelve years from when the money becomes due, for a suit to enforce payment out of the mortgaged property (Article 62, Limitation Act, 1963). A mortgagor\'s suit for redemption has thirty years (Article 61(a)).' },
    ],
    sources: [
      { label: 'Transfer of Property Act, 1882, Sections 58, 59, 60 and 67 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/12924' },
      { label: 'Registration Act, 1908, Section 17 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2190' },
      { label: 'Code of Civil Procedure, 1908, Order XXXIV (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
      { label: 'Limitation Act, 1963, Articles 61 and 62 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
    ],
    checkedAgainst: 'the Transfer of Property Act, 1882, the Registration Act, 1908, the Code of Civil Procedure, 1908, Order XXXIV, and the Limitation Act, 1963',
    cta: 'Draft a mortgage deed with DifAi',
  },
  {
    slug: 'habeas-corpus-petition-format',
    kind: 'format',
    crumb: 'Habeas corpus petition format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Habeas Corpus Petition Format under Article 226 | DifAi',
    description: `Habeas corpus petition format for illegal or preventive detention: H.C.P. cause title, grounds and prayer. ${FREE}`,
    h1: 'Habeas corpus petition format (Article 226)',
    answer:
      'A habeas corpus petition asks the High Court, under Article 226 of the Constitution of India, to have a detained person produced and set at liberty when the detention is unlawful, including detention under a preventive detention order. It contains the cause title, the detenu and place of detention, the impugned order, facts, lettered grounds, a no-similar-petition declaration, the prayer and a supporting affidavit.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses for a detenu held under a preventive detention order, with the Madras High Court heading. For another High Court, use that Court's heading and case type.</p>
<pre class="format">IN THE HIGH COURT OF JUDICATURE AT MADRAS
[(MADURAI BENCH), if filed at Madurai]
(CRIMINAL JURISDICTION)

H.C.P. No. ______ of [Year]
[H.C.P.(MD) No. ______ of [Year] at the Madurai Bench]

[Name of the petitioner], [parentage, age], residing at
[address]                                            ... Petitioner

-Vs-

1. The State of Tamil Nadu, rep. by the Additional Chief
   Secretary to Government, Home, Prohibition and Excise
   Department, Secretariat, Chennai-600 009
2. [The detaining authority: the Commissioner of Police,
   (City) / the District Collector and District Magistrate,
   (District)]
3. The Superintendent, [Central Prison, (place)]
4. The Inspector of Police, [(name) Police Station]
   (sponsoring authority)                           ... Respondents

HABEAS CORPUS PETITION FILED UNDER ARTICLE 226 OF THE
CONSTITUTION OF INDIA

MOST RESPECTFULLY SHOWETH:

1. The petitioner is the [mother / father / wife / brother] of
   the detenu, [Name of the detenu], who is now confined at
   [Central Prison, (place)].

2. By the present petition the petitioner challenges the
   detention order in [D.O. No. ___] dated [date of order],
   passed by the [2nd] respondent under [the detention law,
   e.g. Tamil Nadu Act 14 of 1982], against the detenu.

3. FACTS: [The cases relied on in the grounds of detention,
   with Crime No., police station and offence; the date of
   arrest; the date the order and the grounds were served;
   the representation dated ___ to the Government and the
   Advisory Board, and what became of it.]

4. GROUNDS:
   A. [First ground, e.g. the copies of the documents relied
      on were illegible, or not in a language the detenu
      understands, so the right of representation under
      Article 22(5) was defeated.]
   B. [Second ground, e.g. the representation was not
      considered without delay.]
   C. [Further grounds.]

5. No similar petition has been filed by the petitioner before
   this Hon'ble Court or the Hon'ble Supreme Court.

6. The petitioner has no other efficacious remedy.

PRAYER

It is therefore prayed that this Hon'ble Court may be pleased
to issue a Writ of Habeas Corpus, calling for the records
relating to the detention order in [D.O. No. ___] dated
[date] passed under [the detention law], quash the same, and
direct the respondents to produce the detenu, [Name of the
detenu], now confined at [Central Prison, (place)], before
this Hon'ble Court and set the detenu at liberty, and pass
such further or other orders as this Hon'ble Court may deem
fit and proper in the circumstances of the case, and thus
render justice.

                                                   PETITIONER
Place: [Place]
Date:  [Date]                        Counsel for the Petitioner

AFFIDAVIT OF THE PETITIONER
[The petitioner affirms the facts and grounds in paras 1 to
[__] of the petition, the relationship to the detenu, and that
no similar petition is filed.]</pre>
<h2>Parts of a habeas corpus petition</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The High Court, the criminal jurisdiction line, the H.C.P. number left blank, and the parties.</td></tr>
<tr><td>Respondents</td><td>The State first, then the detaining authority, the Superintendent of the prison holding the detenu, and the sponsoring police officer.</td></tr>
<tr><td>Petitioner and detenu</td><td>Who files, the relationship to the detenu, and where the detenu is held now.</td></tr>
<tr><td>Impugned order</td><td>The detention order by number and date, the authority that passed it and the law it was passed under.</td></tr>
<tr><td>Facts</td><td>The cases relied on, the arrest, the service of the grounds, and the representation and its fate, in date order.</td></tr>
<tr><td>Grounds</td><td>Lettered A, B, C. Each a separate reason the detention is unlawful.</td></tr>
<tr><td>Declarations</td><td>No similar petition in the High Court or the Supreme Court, and no other efficacious remedy.</td></tr>
<tr><td>Prayer</td><td>Call for the records, quash the order, produce the detenu and set the detenu at liberty.</td></tr>
<tr><td>Affidavit</td><td>Sworn by the petitioner, who is usually a family member of the detenu.</td></tr>
</table>
<h2>Preventive detention and illegal custody</h2>
<ul>
<li><strong>Preventive detention:</strong> Article 22(5) requires the detaining authority to communicate the grounds of detention as soon as may be and to give the detenu the earliest opportunity to make a representation. Grounds in a habeas corpus petition usually test those two duties, the material the authority relied on, and how the representation was handled.</li>
<li><strong>Advisory Board:</strong> under Article 22(4), detention beyond three months needs an Advisory Board report that there is sufficient cause for it. Plead the dates of the reference and the report if they matter.</li>
<li><strong>Illegal custody without an order:</strong> where the police hold a person and do not produce the person before a Magistrate within 24 hours, plead Article 22(2) and Section 58 of the Bharatiya Nagarik Suraksha Sanhita, 2023 (old Section 57 CrPC). The prayer then asks the Court to direct the respondents to produce the person and set the person at liberty. There is no detention order to quash.</li>
<li><strong>Order not yet executed:</strong> where the detenu is not yet in custody, there is no one to produce. DifAi then frames the challenge as a writ petition for certiorari, numbered W.P.(Crl.), instead of an H.C.P.</li>
</ul>
<h2>Habeas corpus petition in the Madras High Court</h2>
<p>The heading is "IN THE HIGH COURT OF JUDICATURE AT MADRAS" with "(CRIMINAL JURISDICTION)", and "(MADURAI BENCH)" for a case filed at Madurai, where the number carries "(MD)". For a detention under the Goondas Act, DifAi names the law in full as Tamil Nadu Act 14 of 1982 and arrays the State through the Home, Prohibition and Excise Department.</p>
<h2>Habeas corpus petition format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished petition as a Word file and as a PDF. A habeas corpus petition is a High Court document, so it stays in English. Translation into the 11 Indian languages DifAi supports is for district-court and other non-High-Court documents only.</p>
<h2>Draft it in DifAi</h2>
<p>Give DifAi the detention order, the cases relied on, the dates of arrest and service, and what happened to the representation. It arrays the respondents, picks H.C.P. or W.P.(Crl.) from whether the detenu is in custody, asks for what is missing such as the order number, and never invents facts: unknown details stay as marked blanks. Download it in Word or PDF and follow the case with <a href="/ecourts-case-status">eCourts case status</a>.</p>`,
    faq: [
      { q: 'Who can file a habeas corpus petition?', a: 'The detenu, or a relative or friend on the detenu\'s behalf. In practice a parent, spouse or sibling usually files it, states the relationship in the petition, and swears the supporting affidavit.' },
      { q: 'Can a habeas corpus petition be filed against a private person?', a: 'Yes. Unlike most writs, habeas corpus can be sought where a private person holds someone unlawfully, as well as against the State, the police or a detaining authority.' },
      { q: 'Can a habeas corpus petition be drafted in Tamil?', a: 'No. It is a High Court petition and DifAi drafts it in English. Translation into Indian languages is for district-court documents only.' },
    ],
    sources: [
      { label: 'Constitution of India, Articles 21, 22 and 226 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/15240' },
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023, Section 58 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
    ],
    checkedAgainst: 'the Constitution of India, Articles 21, 22 and 226, and the Bharatiya Nagarik Suraksha Sanhita, 2023, Section 58',
    cta: 'Draft a habeas corpus petition with DifAi',
  },
  {
    slug: 'special-leave-petition-format',
    kind: 'format',
    crumb: 'Special leave petition format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Special Leave Petition Format under Article 136 | DifAi',
    description: `Special leave petition format under Article 136: list of dates, questions of law, Rule 3(2) declaration. ${FREE}`,
    h1: 'Special leave petition format (Article 136)',
    answer:
      'A special leave petition asks the Supreme Court, under Article 136 of the Constitution of India, for leave to appeal against a judgment or order of a High Court or tribunal. Under the Supreme Court Rules, 2013 it carries a synopsis and list of dates, the questions of law, declarations that no other SLP is filed and that annexures are true copies, brief facts, grounds, the prayer and an affidavit.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses for a civil SLP against a High Court judgment.</p>
<pre class="format">IN THE SUPREME COURT OF INDIA
CIVIL APPELLATE JURISDICTION
(ORDER XXI, RULE 3(1)(a), SUPREME COURT RULES, 2013)

SPECIAL LEAVE PETITION (CIVIL) NO. ______ OF [YEAR]

(Arising out of the final judgment and order dated [date]
passed by the High Court of [State] in [Case No. ___ of ___])

[Name of the petitioner]                         ... PETITIONER

VERSUS

1. [Name of respondent 1]
2. [Name of respondent 2]                       ... RESPONDENTS

SYNOPSIS AND LIST OF DATES

[Synopsis: the questions that arise and the facts in brief.]

[Date]      [First proceeding: e.g. O.S. No. ___ of ___ on the
            file of the ___ Court]
[Date]      [Judgment of the trial court]
[Date]      [Judgment of the first appellate court]
[Date]      The High Court passed the impugned final judgment
            and order in [Case No.].

PETITION UNDER ARTICLE 136 OF THE CONSTITUTION OF INDIA FOR
SPECIAL LEAVE TO APPEAL

To,
The Hon'ble the Chief Justice of India and His Companion
Justices of the Supreme Court of India.

The humble petition of the petitioner above-named
MOST RESPECTFULLY SHOWETH:

1.  The present petition seeks special leave to appeal against
    the final judgment and order dated [date] of the High Court
    of [State] in [Case No.].

1A. LIMITATION: the period of ninety days from the impugned
    judgment expires on [date]. [The petition is filed within
    that period. / The petition is filed after that date, and
    an application for condonation of delay is filed with it.]

2.  QUESTIONS OF LAW: the following questions of law arise for
    consideration:
    1) [Question of law]
    2) [Question of law]

3.  DECLARATION IN TERMS OF RULE 3(2): the petitioner states
    that no other petition for special leave to appeal has been
    filed against the impugned judgment.

4.  DECLARATION IN TERMS OF RULE 5: the annexures filed with
    this petition are true copies of the pleadings and
    documents that formed part of the records of the court
    below.

5.  BRIEF FACTS: [From the first proceeding to the impugned
    judgment, in date order.]

6.  GROUNDS: special leave is sought on the following grounds:
    A) [Ground]
    B) [Ground]
    C) [Further grounds]

7.  GROUNDS FOR INTERIM RELIEF: [Prima facie case, balance of
    convenience and loss if no interim order is made.]

PRAYER

It is, therefore, most respectfully prayed that this Hon'ble
Court may be pleased to:
(a) grant special leave to appeal against the final judgment
    and order dated [date] of the High Court of [State] in
    [Case No.]; and
(b) pass such further or other orders as this Hon'ble Court
    may deem fit and proper in the circumstances of the case.

PRAYER FOR INTERIM RELIEF
[e.g. grant an ex parte ad interim order directing the parties
to maintain status quo as regards possession of (property).]

                                       DRAWN AND FILED BY
Place: [Place]                      Advocate for the Petitioner
Date:  [Date]

AFFIDAVIT IN SUPPORT OF THE SPECIAL LEAVE PETITION
I, [Name of the petitioner], [parentage, age and address],
do hereby solemnly affirm and state as follows:
1. I am the petitioner herein and am well acquainted with the
   facts of the case.
2. The contents of the synopsis and list of dates, paras 1 to
   [__] of the special leave petition and the grounds are true
   to my knowledge and belief.
3. The annexures are true copies of their originals.
                                                     DEPONENT
VERIFICATION
Verified at [place] on [date] that the contents of this
affidavit are true and correct, and nothing material has been
concealed.                                           DEPONENT</pre>
<h2>Parts of a special leave petition</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The Supreme Court, the appellate jurisdiction, the governing rule, the SLP number left blank, and the line naming the judgment it arises from.</td></tr>
<tr><td>Synopsis and list of dates</td><td>A short statement of the questions and facts, then every material date from the first proceeding to the impugned judgment.</td></tr>
<tr><td>Limitation</td><td>The date the period expires and whether the petition is in time. If late, a separate condonation application.</td></tr>
<tr><td>Questions of law</td><td>Framed as questions. They decide whether leave is granted, so make them precise.</td></tr>
<tr><td>Rule 3(2) declaration</td><td>That no other SLP has been filed against the same judgment.</td></tr>
<tr><td>Rule 5 declaration</td><td>That the annexures are true copies of what was on the record of the court below.</td></tr>
<tr><td>Brief facts and grounds</td><td>The facts in date order, then lettered grounds showing the error in the impugned judgment.</td></tr>
<tr><td>Interim relief</td><td>The grounds and a separate prayer for any interim order, such as stay or status quo.</td></tr>
<tr><td>Prayer and affidavit</td><td>Leave to appeal against the named judgment, and the petitioner's supporting affidavit.</td></tr>
</table>
<h2>Limitation for a special leave petition</h2>
<ul>
<li><strong>Ninety days:</strong> under Order XXI Rule 1 of the Supreme Court Rules, 2013, a civil SLP is filed within ninety days from the date of the judgment or order sought to be appealed from.</li>
<li><strong>Sixty days:</strong> where the High Court has refused a certificate of fitness to appeal, the SLP is filed within sixty days from the date of the order of refusal.</li>
<li><strong>Limitation Act:</strong> these periods are subject to Sections 4, 5, 12 and 14 of the Limitation Act, 1963. Section 12 excludes the time taken to obtain a copy of the judgment. A late petition needs an application for condonation of delay.</li>
</ul>
<h2>Civil and criminal SLP</h2>
<p>A criminal SLP follows the same structure. DifAi uses the Criminal Appellate Jurisdiction heading, Order XXII of the Supreme Court Rules, 2013 and SLP (Crl.) numbering, with the declarations under Rule 2(2) and Rule 4 in place of Rule 3(2) and Rule 5. A criminal SLP shows plain questions of law in a single paragraph. An SLP is filed in the Registry through an Advocate-on-Record, with the paper book the Registry requires.</p>
<h2>Special leave petition format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished SLP as a Word file and as a PDF. It is a Supreme Court document, so it stays in English. Translation into the 11 Indian languages DifAi supports is for district-court and other non-High-Court documents only.</p>
<h2>Draft it in DifAi</h2>
<p>Give DifAi the impugned judgment, its date and case number, the history in the courts below and your grounds. It works out the ninety-day date, builds the list of dates from what you give it, asks for anything missing, and never invents facts: unknown details stay as marked blanks. Download it in Word or PDF. See <a href="/legal-drafting-software-india">legal drafting software</a>.</p>`,
    faq: [
      { q: 'What is the limitation period for a special leave petition?', a: 'Ninety days from the date of the judgment or order appealed from, or sixty days from the date of an order refusing a certificate of fitness to appeal, under Order XXI Rule 1 of the Supreme Court Rules, 2013. A late petition needs an application for condonation of delay.' },
      { q: 'Can an SLP be filed against an interim order?', a: 'Article 136 allows special leave against any judgment, decree, determination, sentence or order of any court or tribunal in India, except one constituted under a law relating to the Armed Forces. Leave is discretionary, so the questions of law must justify it.' },
      { q: 'Who can file an SLP in the Supreme Court?', a: 'It is filed through an Advocate-on-Record of the Supreme Court. Other advocates may draft and argue it, but the Advocate-on-Record files it in the Registry.' },
    ],
    sources: [
      { label: 'Constitution of India, Article 136 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/15240' },
      { label: 'Limitation Act, 1963, Sections 4, 5, 12 and 14 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
    ],
    checkedAgainst: 'the Constitution of India, Article 136, the Supreme Court Rules, 2013, Orders XXI and XXII, and the Limitation Act, 1963',
    cta: 'Draft a special leave petition with DifAi',
  },
  {
    slug: 'probate-petition-format',
    kind: 'format',
    crumb: 'Probate petition format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Probate Petition Format under Section 276 | DifAi',
    description: `Probate and letters of administration petition format: will, executor, heirs as respondents, affidavit of assets. ${FREE}`,
    h1: 'Probate petition format (and letters of administration)',
    answer:
      "A probate petition asks a court to certify a will and confirm the executor's authority to administer the estate. It is filed under Section 276 of the Indian Succession Act, 1925 before the District Judge or a High Court with testamentary jurisdiction. It states the death, the will and its due execution, the executor, the relatives, the assets, the prayer, and verification by the petitioner and an attesting witness.",
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses. For probate it uses the Madras High Court testamentary heading. For letters of administration, or where the District Judge has jurisdiction, use the district court heading shown in brackets.</p>
<pre class="format">IN THE HIGH COURT OF JUDICATURE AT MADRAS
(TESTAMENTARY AND INTESTATE JURISDICTION)
[or: IN THE COURT OF THE PRINCIPAL DISTRICT JUDGE, (DISTRICT)]

O.P. No. ______ of [Year]

In the goods of the late [Name of the deceased], deceased

[Name of the petitioner], [parentage], residing at
[address]                                            ... Petitioner

-Vs-

1. [Name] ([relation to the deceased]), residing at [address]
2. [Name] ([relation to the deceased]), residing at [address]
                                                    ... Respondents

PETITION FILED UNDER SECTION 276 OF THE INDIAN SUCCESSION ACT,
1925 FOR GRANT OF PROBATE

MOST RESPECTFULLY SHOWETH:

1.  This petition is filed for the grant of probate in respect
    of the estate of the late [Name of the deceased], who died
    on [date of death] and at the time of death was residing
    at [last residence].

2.  During [his / her] lifetime the deceased made [his / her]
    last will and testament dated [date of the will], in a
    sound state of mind. The original will is annexed.

3.  The will was duly executed by the deceased in the presence
    of the attesting witnesses, [names], whose names, addresses
    and signatures appear at the end of the will.

4.  By the will the deceased bequeathed: [each bequest and its
    beneficiary].

5.  The relatives of the deceased and their residences are set
    out in the cause title, and all of them are made
    respondents.

6.  The assets of the deceased likely to come to the
    petitioner's hands are set out in Schedule A, the
    affidavit of assets, annexed.

7.  So far as the petitioner has been able to ascertain, there
    is no property other than that in the affidavit of assets.

8.  The petitioner undertakes to pay the court fee on any other
    property that may come to the petitioner's hands.

9.  There is no legal impediment to the grant of probate in
    favour of the petitioner.

10. The petitioner is the executor named in the will.
    [For letters of administration: The petitioner claims
    letters of administration with the will annexed, being
    (standing, e.g. a beneficiary under the will).]

11. To the best of the petitioner's belief, no petition has
    been made to any other court in respect of the will.

12. The deceased had a fixed place of abode, and the immovable
    property is situated, within the jurisdiction of this
    Hon'ble Court: [basis of jurisdiction].

PRAYER

It is therefore prayed that this Hon'ble Court may be pleased
to:
(a) grant probate of the will dated [date] of the late [Name
    of the deceased] to the petitioner; and
(b) pass such further or other orders as this Hon'ble Court
    may deem fit and proper in the circumstances of the case.

                                                   PETITIONER
Place: [Place]
Date:  [Date]                        Counsel for the Petitioner

VERIFICATION
I, the petitioner above-named, declare that what is stated
herein is true to the best of my information and belief; the
last para is the prayer to this Hon'ble Court. Verified at
[place] on [date].                                 PETITIONER

VERIFICATION BY AN ATTESTING WITNESS
I, [Name of the witness], one of the witnesses to the last will
and testament of the testator mentioned in the above petition,
declare that I was present and saw the testator affix [his /
her] signature to the will annexed to the petition.
                                                      WITNESS

SCHEDULE A: AFFIDAVIT OF ASSETS
I, [Name of the petitioner], state that the deceased left the
following property, valued as on the date of death:
1. [Immovable property: survey no., extent, village]  Rs. [__]
2. [Bank deposits: bank, branch, account no.]          Rs. [__]
3. [Other movables]                                    Rs. [__]
   Total value                                         Rs. [__]
   Less debts and funeral expenses                     Rs. [__]
   Net value                                           Rs. [__]
                                                     DEPONENT
[Supporting affidavit of the petitioner to follow.]</pre>
<h2>Parts of a probate petition</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The court, the O.P. number left blank, "In the goods of" the deceased, the petitioner, and the relatives as respondents.</td></tr>
<tr><td>Death</td><td>The date of death and the last residence of the deceased. Annex the death certificate.</td></tr>
<tr><td>The will</td><td>Its date, that it is the last will, that it was made in a sound state of mind, and that the original is annexed.</td></tr>
<tr><td>Due execution</td><td>That the testator signed in the presence of the attesting witnesses, who are named.</td></tr>
<tr><td>Bequests</td><td>What the will gives, and to whom.</td></tr>
<tr><td>Relatives</td><td>Every next of kin, with relation and address. They are made respondents so that they can be cited.</td></tr>
<tr><td>Assets and court fee</td><td>The affidavit of assets with values, the statement that there is no other property, and the undertaking on further court fee.</td></tr>
<tr><td>Standing</td><td>Probate goes only to the executor named in the will. Anyone else asks for letters of administration.</td></tr>
<tr><td>No other petition and jurisdiction</td><td>That no petition on the will is made elsewhere, and why this court has jurisdiction.</td></tr>
<tr><td>Verifications</td><td>The petitioner's verification and the verification by an attesting witness to the will, where one is available.</td></tr>
</table>
<h2>Probate or letters of administration</h2>
<table>
<tr><th>Grant</th><th>Who applies</th><th>Provision</th></tr>
<tr><td>Probate</td><td>The executor named in the will</td><td>Sections 222 and 276</td></tr>
<tr><td>Letters of administration with the will annexed</td><td>A beneficiary or other person entitled, where no executor is named or the executor is dead or declines</td><td>Section 232</td></tr>
<tr><td>Letters of administration (no will)</td><td>A person entitled to the estate on intestacy</td><td>Section 278</td></tr>
</table>
<h2>Which court, citations and objections</h2>
<ul>
<li><strong>Court:</strong> under Section 270, the District Judge can grant probate or letters of administration where the deceased had a fixed place of abode, or any property, within the district at the time of death.</li>
<li><strong>When probate is needed:</strong> under Section 213 read with Section 57, probate is needed before an executor or legatee can establish a right in court under a Hindu, Buddhist, Sikh or Jain will made within the territories named in Section 57, such as the original civil jurisdiction of the Madras and Bombay High Courts, or relating to immovable property there. Elsewhere such a will can still be probated, but it is not compulsory.</li>
<li><strong>Citations:</strong> under Section 283 the court may issue citations to everyone claiming an interest in the estate, so list every relative correctly.</li>
<li><strong>Objections:</strong> under Section 295, once someone opposes the grant, the proceeding takes the form of a regular suit, with the petitioner as plaintiff and the objector as defendant.</li>
<li><strong>Court fee:</strong> the fee is charged on the value of the estate at the rate set by the State's court-fees law, which is why the affidavit of assets values every item.</li>
</ul>
<h2>Probate petition format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished petition as a Word file and as a PDF. A petition before the District Judge can also be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. A petition filed in a High Court on its testamentary side stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Tell DifAi who died and when, the date of the will, the executor, the witnesses, the relatives and the assets. It checks that a probate petitioner is the named executor, makes every relative a respondent, asks for anything missing, and never invents facts: unknown details stay as marked blanks. Download it in Word or PDF and follow the case with <a href="/ecourts-case-status">eCourts case status</a>.</p>`,
    faq: [
      { q: 'Who can apply for probate of a will?', a: 'Only an executor named in the will, under Section 222 of the Indian Succession Act, 1925. A beneficiary or other person, where there is no executor or the executor will not act, applies for letters of administration with the will annexed.' },
      { q: 'Is probate compulsory in India?', a: 'Only for the wills covered by Section 57 of the Indian Succession Act read with Section 213, such as Hindu wills made within the original civil jurisdiction of the Madras and Bombay High Courts or relating to immovable property there. Elsewhere it is optional.' },
      { q: 'What happens if a relative objects to the probate?', a: 'Under Section 295, a contested probate proceeding takes the form of a regular suit under the Code of Civil Procedure. The petitioner becomes the plaintiff and the objector becomes the defendant.' },
    ],
    sources: [
      { label: 'Indian Succession Act, 1925, Sections 57, 213, 222, 232, 270, 276, 278, 280, 281, 283 and 295 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2385' },
    ],
    checkedAgainst: 'the Indian Succession Act, 1925, Part IX (probate, letters of administration) and Sections 57 and 213',
    cta: 'Draft a probate petition with DifAi',
  },
  {
    slug: 'restitution-of-conjugal-rights-petition-format',
    kind: 'format',
    crumb: 'Restitution of conjugal rights format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Restitution of Conjugal Rights Petition Format | DifAi',
    description: `Restitution of conjugal rights petition format under Section 9, Hindu Marriage Act, for the Family Court. ${FREE}`,
    h1: 'Restitution of conjugal rights petition format (Section 9 HMA)',
    answer:
      'A petition for restitution of conjugal rights is filed under Section 9 of the Hindu Marriage Act, 1955 when a spouse has, without reasonable excuse, withdrawn from the society of the other. It goes to the Family Court and contains the cause title, marriage details, residences, the date and facts of withdrawal, no-collusion and no-delay averments, jurisdiction, the prayer, verification and an affidavit.',
    body: `
<h2>The format</h2>
<pre class="format">IN THE COURT OF THE PRINCIPAL JUDGE, FAMILY COURT, [CITY]

F.C.O.P. No. ______ of [Year]
[H.M.O.P. No. where the petition goes to a court other than a
Family Court]

[Name of the petitioner], [parentage], residing at
[address]                                            ... Petitioner

-Vs-

[Name of the respondent], [parentage], residing at
[address]                                           ... Respondent

PETITION FILED UNDER SECTION 9 OF THE HINDU MARRIAGE ACT, 1955
FOR RESTITUTION OF CONJUGAL RIGHTS

MOST RESPECTFULLY SHOWETH:

1. The marriage between the parties was solemnised according
   to Hindu rites and ceremonies on [date of marriage] at
   [place of marriage]. [The marriage is registered with the
   Registrar of Marriages.]

2. The petitioner resides at [address] and the respondent
   resides at [address].

3. The respondent has, without reasonable excuse, withdrawn
   from the society of the petitioner with effect from [date
   of withdrawal]: [how and when the respondent left, any
   reason given, and the petitioner's efforts to bring the
   respondent back, in date order].

4. The petition is not presented in collusion with the
   respondent.

5. There has not been any unnecessary or improper delay in
   filing the petition.

6. There is no other legal ground why relief should not be
   granted.

7. The parties last resided together at [place]. This Hon'ble
   Court has jurisdiction under Section 19 of the Hindu
   Marriage Act, 1955: [ground of jurisdiction].

PRAYER

It is therefore prayed that this Hon'ble Court may be pleased
to:
(a) grant a decree of restitution of conjugal rights under
    Section 9 of the Hindu Marriage Act, 1955 in favour of the
    petitioner; and
(b) pass such further or other orders as this Hon'ble Court
    may deem fit and proper in the circumstances of the case,
    and thus render justice.

                                                   PETITIONER
Place: [Place]
Date:  [Date]                        Counsel for the Petitioner

VERIFICATION
The above-named petitioner states on solemn affirmation that
the contents of paras 1 to [__] of the petition are true to the
petitioner's knowledge and the remaining paras are true to the
petitioner's information received and believed to be true.
Verified at [place] on this [date].
                                                   PETITIONER

[Affidavit of the petitioner to be appended.]</pre>
<h2>Parts of a restitution of conjugal rights petition</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The Family Court, the case number left blank, the petitioner spouse and the respondent spouse.</td></tr>
<tr><td>Marriage</td><td>Date and place of the marriage, that it followed Hindu rites, and registration if any.</td></tr>
<tr><td>Residences</td><td>Where each party lives now.</td></tr>
<tr><td>Withdrawal</td><td>The date the respondent withdrew from the petitioner's society, and the facts. This is the core of the petition.</td></tr>
<tr><td>Statutory averments</td><td>No collusion, no unnecessary or improper delay, and no other legal ground against relief.</td></tr>
<tr><td>Jurisdiction</td><td>Where the parties last lived together and the limb of Section 19 relied on.</td></tr>
<tr><td>Prayer</td><td>A decree under Section 9 and further orders.</td></tr>
<tr><td>Verification and affidavit</td><td>Which paras are on knowledge and which on information, then the petitioner's affidavit.</td></tr>
</table>
<h2>Reasonable excuse, enforcement and what follows</h2>
<ul>
<li><strong>Burden of proof:</strong> under the Explanation to Section 9, once withdrawal is shown, the spouse who withdrew must prove a reasonable excuse. Plead the withdrawal with dates, and deal with any excuse the respondent has given.</li>
<li><strong>Enforcement:</strong> a spouse cannot be physically compelled to return. Under Order XXI Rule 32 of the Code of Civil Procedure, a decree for restitution of conjugal rights wilfully disobeyed can be enforced by attachment of the property of the spouse who disobeys.</li>
<li><strong>Ground for divorce later:</strong> if there is no restitution for one year or more after the decree, either party can seek divorce under Section 13(1A)(ii) of the Act.</li>
<li><strong>Maintenance pending the case:</strong> an application for interim maintenance and litigation expenses under Section 24 can be made in this proceeding.</li>
<li><strong>Which court:</strong> a Family Court hears it under Section 7 of the Family Courts Act, 1984. Where there is none, it goes to the court the State has designated under the Hindu Marriage Act.</li>
<li><strong>Special Marriage Act:</strong> for a marriage under the Special Marriage Act, 1954, the corresponding provision is Section 22.</li>
</ul>
<h2>Restitution of conjugal rights petition format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished petition as a Word file and as a PDF. It is a Family Court document, so DifAi can also give it in any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese.</p>
<h2>Draft it in DifAi</h2>
<p>Tell DifAi about the marriage, the date the spouse left and what happened. It will not draft the petition without the withdrawal date and the no-collusion averment, asks for anything else missing, and never invents facts: unknown details stay as marked blanks. Download it in Word or PDF, and keep the hearing dates in the <a href="/advocate-diary">advocate diary</a>.</p>`,
    faq: [
      { q: 'Who has to prove reasonable excuse in a Section 9 petition?', a: 'The spouse who withdrew. The Explanation to Section 9 of the Hindu Marriage Act puts the burden of proving reasonable excuse on the person who has withdrawn from the society of the other.' },
      { q: 'What if the respondent does not obey the decree?', a: 'The decree can be enforced by attachment of property under Order XXI Rule 32 CPC, not by force. If there is no restitution for one year or more after the decree, either spouse can seek divorce under Section 13(1A)(ii).' },
      { q: 'Can a wife file a restitution of conjugal rights petition?', a: 'Yes. Section 9 lets either the husband or the wife file when the other has withdrawn from their society without reasonable excuse.' },
    ],
    sources: [
      { label: 'Hindu Marriage Act, 1955, Sections 9, 13(1A), 19, 23 and 24 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1560' },
      { label: 'Code of Civil Procedure, 1908, Order XXI Rule 32 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
      { label: 'Family Courts Act, 1984, Section 7 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1844' },
    ],
    checkedAgainst: 'the Hindu Marriage Act, 1955, the Code of Civil Procedure, 1908, Order XXI Rule 32, and the Family Courts Act, 1984',
    cta: 'Draft a restitution of conjugal rights petition with DifAi',
  },
  {
    slug: 'judicial-separation-petition-format',
    kind: 'format',
    crumb: 'Judicial separation petition format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Judicial Separation Petition Format, Section 10 | DifAi',
    description: `Judicial separation petition format under Section 10, Hindu Marriage Act, and how it differs from divorce. ${FREE}`,
    h1: 'Judicial separation petition format (Section 10 HMA)',
    answer:
      'A petition for judicial separation is filed in the Family Court under Section 10 of the Hindu Marriage Act, 1955, on any ground available for divorce under Section 13(1), and for a wife also under Section 13(2). The marriage continues but cohabitation stops being obligatory. It contains the cause title, marriage details, the ground with facts, statutory averments, jurisdiction, the prayer and verification.',
    body: `
<h2>The format</h2>
<pre class="format">IN THE COURT OF THE PRINCIPAL JUDGE, FAMILY COURT, [CITY]

F.C.O.P. No. ______ of [Year]

[Name of the petitioner], [parentage], residing at
[address]                                            ... Petitioner

-Vs-

[Name of the respondent], [parentage], residing at
[address]                                           ... Respondent

PETITION FILED UNDER SECTION 10 OF THE HINDU MARRIAGE ACT, 1955
FOR JUDICIAL SEPARATION

MOST RESPECTFULLY SHOWETH:

1. The marriage between the parties was solemnised according
   to Hindu rites and ceremonies on [date of marriage] at
   [place of marriage]. [The marriage is registered with the
   Registrar of Marriages.]

2. The petitioner resides at [address] and the respondent
   resides at [address].

3. GROUND under Section [13(1)(ia) cruelty / 13(1)(ib)
   desertion / 13(1)(i) adultery / other clause], read with
   Section 10: [dated incidents, one per line].

4. [Cruelty: The petitioner has not in any manner condoned the
   cruelty.]
   [Adultery: The petitioner has not in any manner been
   accessory to, connived at, or condoned the act(s)
   complained of.]

5. The petition is not presented in collusion with the
   respondent.

6. There has not been any unnecessary or improper delay in
   filing the petition.

7. There is no other legal ground why relief should not be
   granted.

8. The parties last resided together at [place]. This Hon'ble
   Court has jurisdiction under Section 19 of the Hindu
   Marriage Act, 1955: [ground of jurisdiction].

9. [If custody is sought: The petitioner seeks custody of
   (name and age of the child) under Section 26 of the Act, in
   the interest and welfare of the child.]

PRAYER

It is therefore prayed that this Hon'ble Court may be pleased
to:
(a) grant a decree of judicial separation under Section 10 of
    the Hindu Marriage Act, 1955 in favour of the petitioner;
(b) [pass an order under Section 26 granting the petitioner
    custody of (child), with provision for the child's
    maintenance and education; and]
(c) pass such further or other orders as this Hon'ble Court
    may deem fit and proper in the circumstances of the case,
    and thus render justice.

                                                   PETITIONER
Place: [Place]
Date:  [Date]                        Counsel for the Petitioner

VERIFICATION
The above-named petitioner states on solemn affirmation that
the contents of paras 1 to [__] of the petition are true to the
petitioner's knowledge and the remaining paras are true to the
petitioner's information received and believed to be true.
Verified at [place] on this [date].
                                                   PETITIONER

[Affidavit of the petitioner to be appended.]</pre>
<h2>Parts of a judicial separation petition</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The Family Court, the case number left blank, and the two spouses.</td></tr>
<tr><td>Marriage and residences</td><td>Date and place of the marriage, registration if any, and where each party lives now.</td></tr>
<tr><td>Ground</td><td>The exact clause of Section 13(1), or 13(2) for a wife, with dated incidents. A bare petition without a ground fails.</td></tr>
<tr><td>Condonation and connivance</td><td>For cruelty, that the petitioner has not condoned it. For adultery, no connivance, accessory role or condonation.</td></tr>
<tr><td>Statutory averments</td><td>No collusion, no unnecessary or improper delay, and no other legal ground against relief.</td></tr>
<tr><td>Jurisdiction</td><td>Where the parties last lived together and the limb of Section 19 relied on.</td></tr>
<tr><td>Custody (optional)</td><td>The child, and the order sought under Section 26.</td></tr>
<tr><td>Prayer and verification</td><td>The decree under Section 10, any custody order, further orders, then the verification and affidavit.</td></tr>
</table>
<h2>Judicial separation and divorce: the difference</h2>
<table>
<tr><th>Point</th><th>Judicial separation (Section 10)</th><th>Divorce (Section 13)</th></tr>
<tr><td>The marriage</td><td>Continues. Neither party can remarry.</td><td>Dissolved.</td></tr>
<tr><td>Living together</td><td>No longer obligatory for the petitioner, under Section 10(2).</td><td>The marriage ends.</td></tr>
<tr><td>First year of marriage</td><td>No bar. Section 14 applies only to divorce petitions.</td><td>Barred in the first year without leave under Section 14.</td></tr>
<tr><td>Undoing it</td><td>The court can rescind the decree on either party's petition if it is just and reasonable, under Section 10(2).</td><td>Final once it takes effect.</td></tr>
<tr><td>What follows</td><td>If cohabitation does not resume for one year or more after the decree, either party can seek divorce under Section 13(1A)(i).</td><td>Not applicable.</td></tr>
</table>
<p>The court can also pass a decree of judicial separation on a divorce petition, under Section 13A, except where the petition rests on conversion, renunciation of the world or presumed death. Some clients choose separation first because it keeps reconciliation open.</p>
<h2>Judicial separation petition format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished petition as a Word file and as a PDF. It is a Family Court document, so DifAi can also give it in any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. For a marriage under the Special Marriage Act, 1954, judicial separation is under Section 23 of that Act.</p>
<h2>Draft it in DifAi</h2>
<p>Tell DifAi about the marriage, the ground and the incidents with dates. It pleads the ground by its clause, adds the condonation averment for cruelty or adultery, adds a custody paragraph when you ask for one, and never invents facts: unknown details stay as marked blanks. Download it in Word or PDF, and track the case through <a href="/ecourts-case-status">eCourts case status</a>.</p>`,
    faq: [
      { q: 'Can a couple remarry after a decree of judicial separation?', a: 'No. The marriage continues after judicial separation. Only the duty to live together ends. Either party must first obtain a divorce before remarrying.' },
      { q: 'Can judicial separation lead to divorce?', a: 'Yes. If there is no resumption of cohabitation for one year or more after the decree, either party can petition for divorce under Section 13(1A)(i) of the Hindu Marriage Act.' },
      { q: 'Can a judicial separation petition be filed within one year of marriage?', a: 'Yes. The one-year bar in Section 14 of the Hindu Marriage Act applies only to petitions for divorce, not to petitions for judicial separation.' },
    ],
    sources: [
      { label: 'Hindu Marriage Act, 1955, Sections 10, 13, 13A, 14, 19, 23 and 26 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1560' },
      { label: 'Family Courts Act, 1984, Section 7 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1844' },
    ],
    checkedAgainst: 'the Hindu Marriage Act, 1955, the Special Marriage Act, 1954 and the Family Courts Act, 1984',
    cta: 'Draft a judicial separation petition with DifAi',
  },
  {
    slug: 'dissolution-of-partnership-deed-format',
    kind: 'format',
    crumb: 'Dissolution deed format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Dissolution of Partnership Deed Format | DifAi',
    description: `Dissolution of partnership deed format under Section 40: dissolution date, accounts, takeover, liabilities, notice. ${FREE}`,
    h1: 'Dissolution of partnership deed format',
    answer:
      'A deed of dissolution of partnership records the partners\' agreement to end their firm. Section 40 of the Indian Partnership Act, 1932 allows a firm to be dissolved with the consent of all the partners. The deed names the partners and the original partnership deed, fixes the date of dissolution, and records the settlement of accounts, any takeover, liabilities, custody of books, public notice and mutual release.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses. Clauses 3 to 5 go in only when they apply, for example when one partner takes over the business and pays the others out.</p>
<pre class="format">DEED OF DISSOLUTION OF PARTNERSHIP

THIS DEED OF DISSOLUTION OF PARTNERSHIP is made and executed at
[Place] on [Date of execution] BETWEEN:
   1. [Name of partner 1], [S/o, D/o or W/o], aged [age],
      residing at [address];
   2. [Name of partner 2], [S/o, D/o or W/o], aged [age],
      residing at [address];
(hereinafter collectively called the "PARTNERS", which expression
shall include their respective heirs, executors, administrators
and legal representatives).

WHEREAS the Partners have been carrying on business in partnership
under the name and style of [Firm name] at [Address of the firm]
(hereinafter called the "Firm"), constituted under [the partnership
deed dated (date) / registered as No. (__) with the Registrar of
Firms, (place)], sharing the profits and losses [equally / in the
ratio (__)];
AND WHEREAS the Partners have mutually agreed to dissolve the Firm
on the terms hereinafter set out;

NOW THIS DEED OF DISSOLUTION WITNESSETH AS FOLLOWS:
1. DISSOLUTION: The partnership constituted under [the partnership
   deed dated (date)] and carried on under the name [Firm name]
   stands dissolved with effect from [Date of dissolution].
2. ACCOUNTS: The accounts of the Firm have been taken and settled
   up to the date of dissolution, and have been checked and
   accepted by all the Partners.
3. [Only if one partner continues the business] TAKEOVER:
   [Continuing partner] shall take over the business hitherto
   carried on by the Firm, together with its stock-in-trade and
   goodwill, and shall be entitled to carry on the said business
   on [his / her] own account.
4. [Only if a settlement sum is paid] SETTLEMENT: [Paying partner]
   shall pay to [Receiving partner] the sum of Rs. [amount]/-
   [mode and date of payment], in full and final settlement of
   [his / her] share in the capital, assets, profits and goodwill
   of the Firm; and on such payment [Receiving partner] shall have
   no further claim against the Firm or its business.
5. [Only if one partner takes the debts] LIABILITIES: All the debts
   and liabilities of the Firm shall be borne and discharged by
   [Name], who shall indemnify and keep indemnified the other
   Partners against them.
6. RECORDS: The books of account and records of the Firm shall
   remain with [Name of the partner keeping the records], who
   shall make them available to the other Partners for inspection
   when reasonably required.
7. PUBLIC NOTICE: The Partners shall give public notice of the
   dissolution as required by the Indian Partnership Act, 1932,
   and, if the Firm is registered, intimate the Registrar of Firms
   of the dissolution.
8. RELEASE: Subject to the terms of this deed, each Partner
   releases and discharges the others from all claims and demands
   in respect of the Firm, and each Partner shall be liable for
   his or her individual taxes.
9. DISPUTES: Any dispute arising in relation to this deed shall be
   referred to a sole arbitrator under the Arbitration and
   Conciliation Act, 1996.

IN WITNESS WHEREOF the Partners have signed this deed on the date
and at the place first above written, in the presence of the
following witnesses.

[Partner 1] (PARTNER 1)
[Partner 2] (PARTNER 2)

WITNESSES (name, parentage and address):
1. [Witness 1]
2. [Witness 2]

[Stamp duty as payable under the Stamp Act of (State).]</pre>
<h2>Parts of a dissolution of partnership deed</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Partners</td><td>Every partner of the firm on the date of dissolution, with parentage, age and address. A deed signed by only some partners does not dissolve the firm by agreement.</td></tr>
<tr><td>Recitals</td><td>The firm name and address, the original partnership deed by date (and the registration number if the firm is registered), and the profit-sharing ratio.</td></tr>
<tr><td>Dissolution date</td><td>The exact date from which the firm stands dissolved. DifAi will not draft the deed without it.</td></tr>
<tr><td>Accounts</td><td>Whether the accounts have been taken and settled up to that date, and accepted by all partners.</td></tr>
<tr><td>Takeover and settlement</td><td>Who continues the business, who gets the stock and goodwill, and the sum paid to each outgoing partner, with mode and date of payment.</td></tr>
<tr><td>Liabilities</td><td>Who pays the firm\'s debts, and the indemnity to the other partners.</td></tr>
<tr><td>Records</td><td>Which partner keeps the books, and the others\' right to inspect them.</td></tr>
<tr><td>Public notice and Registrar</td><td>The promise to publish notice of the dissolution and to inform the Registrar of Firms.</td></tr>
<tr><td>Release, disputes and execution</td><td>Mutual release, individual taxes, arbitration, and the signatures of all partners and two witnesses.</td></tr>
</table>
<h2>Dissolution of partnership deed format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished deed as a Word file and as a PDF. A dissolution deed is not a High Court document, so DifAi can also give it in any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. Check which language the Registrar of Firms, the bank and the tax authorities will accept.</p>
<h2>What the Indian Partnership Act requires on dissolution</h2>
<ul>
<li><strong>Dissolution or retirement.</strong> Dissolving the partnership between all the partners dissolves the firm (Section 39). If one partner leaves and the others carry on the firm, that is retirement under Section 32, and a deed of retirement is the right document. Where only two partners remain and one takes the business on his own account, the firm ends and this deed applies.</li>
<li><strong>Ways a firm is dissolved.</strong> By agreement of all partners or under their contract (Section 40), compulsorily (Section 41), on expiry of the term, completion of the venture, or death or insolvency of a partner, subject to the contract (Section 42), by notice in a partnership at will (Section 43), or by the court in a suit (Section 44).</li>
<li><strong>Order of settling accounts (Section 48).</strong> Losses, including deficiency of capital, are paid first out of profits, then out of capital, and lastly by the partners individually in their profit-sharing ratio. The firm\'s assets then go, in this order, to debts owed to third parties, to partners\' advances (as distinct from capital), to partners\' capital, and the residue is divided in the profit-sharing ratio. A deed that departs from this order should say so expressly.</li>
<li><strong>Public notice (Sections 45 and 72).</strong> Until public notice of the dissolution is given, the partners stay liable to third parties for acts of any of them that would have been acts of the firm. For a registered firm, notice is given to the Registrar of Firms under Section 63 and published in the Official Gazette and in at least one vernacular newspaper circulating in the district of the firm\'s principal place of business.</li>
<li><strong>Goodwill and competition (Sections 54 and 55).</strong> Goodwill can be sold or taken over by one partner. Partners may agree, on dissolution, not to carry on a similar business within a stated period or area, and that promise is valid if the restriction is reasonable.</li>
<li><strong>Stamp duty and registration</strong> are set by each State. If immovable property of the firm passes to one partner, check whether the State Stamp Act charges the deed as a conveyance and whether it must be registered.</li>
<li><strong>Tax.</strong> Distribution of the firm\'s assets on dissolution can have income-tax consequences for the firm. Check the current rules before fixing the settlement.</li>
</ul>
<h2>Draft it in DifAi</h2>
<p>Tell DifAi the partners, the firm, the original deed, the date of dissolution and who takes over what. It asks for anything missing, never invents facts, and leaves unknown details, such as the mode of payment, as marked blanks. Download the deed in Word or PDF. See <a href="/legal-drafting-software-india">legal drafting software</a>.</p>`,
    faq: [
      { q: 'Can a partnership firm be dissolved by a simple deed?', a: 'Yes. Section 40 of the Indian Partnership Act, 1932 allows a firm to be dissolved with the consent of all the partners or under their contract. The deed records that consent, the date and the terms of settlement.' },
      { q: 'Are partners liable for firm debts after dissolution?', a: 'Firm debts are paid out of the assets first, in the order set by Section 48. Until public notice of the dissolution is given, partners also stay liable to third parties for acts that would have bound the firm (Section 45).' },
      { q: 'Must the Registrar of Firms be told of the dissolution?', a: 'If the firm is registered, notice of the dissolution and its date is sent to the Registrar under Section 63, and public notice is given under Section 72 by Gazette and newspaper publication. Check your State\'s rules for time limits and fees.' },
    ],
    sources: [
      { label: 'Indian Partnership Act, 1932, Sections 32, 39 to 45, 48, 54, 55, 63 and 72 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2394' },
    ],
    checkedAgainst: 'the Indian Partnership Act, 1932, Sections 32, 39 to 45, 48, 54, 55, 63 and 72',
    cta: 'Draft a dissolution deed with DifAi',
  },
  {
    slug: 'summary-suit-format',
    kind: 'format',
    crumb: 'Summary suit format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Summary Suit Format under Order XXXVII CPC | DifAi',
    description: `Summary suit plaint format under Order XXXVII CPC: required averments, inscription, summons for judgment and leave. ${FREE}`,
    h1: 'Summary suit format under Order XXXVII CPC',
    answer:
      'A summary suit is a money suit under Order XXXVII of the Code of Civil Procedure, 1908, on a bill of exchange, hundi or promissory note, or for a debt or liquidated demand under a written contract, an enactment or a guarantee. The plaint must say it is filed under Order XXXVII, claim no relief outside the Order, and carry the Order XXXVII inscription below the suit number.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses for a summary suit on a promissory note, cheque or written contract in a Subordinate Judge\'s or District Court. Every fact is a [bracketed] blank.</p>
<pre class="format">IN THE COURT OF THE [PRINCIPAL SUBORDINATE JUDGE / DISTRICT JUDGE /
CITY CIVIL COURT], [PLACE]

O.S. No. ______ of [Year]
(Under Order XXXVII of the Code of Civil Procedure, 1908)

[Name of the plaintiff], [son / daughter / wife] of [Name],
aged about [__] years, residing at [address].        ... Plaintiff

-Vs-

[Name of the defendant], [son / daughter / wife] of [Name],
aged about [__] years, residing at [address].        ... Defendant

PLAINT FILED UNDER ORDER XXXVII OF THE CODE OF CIVIL PROCEDURE,
1908 (SUMMARY SUIT)

MOST RESPECTFULLY SHOWETH:

1. This suit is filed under Order XXXVII of the Code of Civil
   Procedure, 1908, as required by Order XXXVII Rule 2(1)(a). The
   claim arises on [a promissory note / a bill of exchange or
   cheque / a written contract / an enactment / a guarantee]
   ([description and date of the instrument]).

2. No relief which does not fall within the ambit of Order XXXVII
   Rule 1 of the Code of Civil Procedure, 1908 has been claimed in
   this plaint.

3. The plaintiff is [description of the plaintiff].

4. The defendant is [description of the defendant].

5. [The transaction: how the debt arose, the amount, the date of
   the instrument, the terms of repayment and interest, the
   default, any part payment, and the demand or legal notice.]

6. ACCOUNT STATEMENT: principal Rs. [__]/-, interest Rs. [__]/-
   at [__]% per annum [agreed under (instrument) / claimed by the
   plaintiff], total claimed Rs. [__]/-.

7. CAUSE OF ACTION: The cause of action arose on [date] at
   [place], when [event].

8. JURISDICTION: The suit is valued at Rs. [__]/-, within the
   pecuniary jurisdiction of this Court. This Court has
   territorial jurisdiction under Section 20 CPC because [the
   defendant resides / the cause of action arose] within its
   limits.

9. LIMITATION: The suit is within time under Article [__] of the
   Schedule to the Limitation Act, 1963. Time runs from [date] and
   expires on [date].

10. COURT FEE: The suit is valued at Rs. [__]/- and court fee of
    Rs. [__]/- is paid under [State court fees Act].

11. The defendant is not entitled to defend the suit unless the
    defendant enters an appearance and obtains leave to defend
    from this Hon'ble Court under Order XXXVII Rule 3.

PRAYER

It is, therefore, most respectfully prayed that this Hon'ble Court
may be pleased to:
(a) decree the suit for Rs. [__]/- against the defendant;
(b) award interest on the principal of Rs. [__]/- at [__]% per
    annum from the date of the plaint till decree, and further
    interest from the decree till realisation, under Section 34
    CPC, and the costs of the suit; and
(c) pass such further or other orders as this Hon'ble Court may
    deem fit, and thus render justice.

                                                    PLAINTIFF
Place: [Place]
Date:  [Date]                           Counsel for the Plaintiff

VERIFICATION

Verified at [place] on this [date] that the contents of paras 1 to
[__] are true to my knowledge, the remaining paras are true on
information received and believed to be true, and the last para
is the humble prayer to this Hon'ble Court.

                                                    PLAINTIFF

LIST OF DOCUMENTS
1. [Date]  [The promissory note / cheque / contract]  [Original]
2. [Date]  [Return memo, notice, acknowledgement]     [Original / Copy]

[The plaint is supported by an affidavit of the plaintiff.]</pre>
<h2>Parts of a summary suit plaint</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Inscription</td><td>"(Under Order XXXVII of the Code of Civil Procedure, 1908)" immediately below the suit number. Rule 2(1)(c) requires it.</td></tr>
<tr><td>Para 1: averment</td><td>A specific statement that the suit is filed under Order XXXVII, and the class of claim it falls in, with the instrument identified by date.</td></tr>
<tr><td>Para 2: no other relief</td><td>That no relief outside the scope of Order XXXVII Rule 1 is claimed. Leave out injunction, possession or declaration prayers; they take the suit outside the Order.</td></tr>
<tr><td>Transaction and account</td><td>The facts of the debt, and principal plus interest equal to the total claimed. DifAi checks the arithmetic and that the interest does not exceed what the rate allows.</td></tr>
<tr><td>Cause of action, jurisdiction, limitation, court fee</td><td>As in an ordinary money suit: date and place, both limbs of jurisdiction, the Article of the Limitation Act, and the court fee paid.</td></tr>
<tr><td>Para 11: leave</td><td>That the defendant cannot defend without appearing and obtaining leave.</td></tr>
<tr><td>Prayer</td><td>A money decree with interest and costs only.</td></tr>
<tr><td>Verification, documents and affidavit</td><td>Verification under Order VI Rule 15, the original instrument in the list of documents, and the supporting affidavit.</td></tr>
</table>
<h2>Which claims qualify for a summary suit</h2>
<table>
<tr><th>Claim</th><th>Summary suit?</th></tr>
<tr><td>Bill of exchange, hundi, promissory note, dishonoured cheque</td><td>Yes (Rule 1(2)(a)). A cheque is a bill of exchange, so a civil summary suit can run alongside a Section 138 complaint.</td></tr>
<tr><td>Debt or liquidated sum under a written contract</td><td>Yes (Rule 1(2)(b)(i)), if the plaintiff seeks only to recover that money, with or without interest.</td></tr>
<tr><td>Fixed sum payable under an enactment</td><td>Yes (Rule 1(2)(b)(ii)), if it is a fixed sum or in the nature of a debt, other than a penalty.</td></tr>
<tr><td>Claim on a guarantee</td><td>Yes (Rule 1(2)(b)(iii)), where the claim against the principal debtor is for a debt or liquidated demand only.</td></tr>
<tr><td>Oral loan with no writing, unliquidated damages, possession, injunction</td><td>No. File an ordinary suit. DifAi refuses to draft a summary suit for a claim outside the Order.</td></tr>
</table>
<p>The Order applies in High Courts, City Civil Courts and Courts of Small Causes, and in other courts subject to the categories of suits the High Court notifies. Check your High Court\'s notification before filing in a district court.</p>
<h2>Summary suit procedure after filing</h2>
<ol>
<li>The summons goes in Form No. 4 of Appendix B, with a copy of the plaint and its annexures.</li>
<li>The defendant must enter appearance within ten days of service. If he does not, the allegations in the plaint are deemed admitted and the plaintiff is entitled to a decree.</li>
<li>If the defendant appears, the plaintiff serves a summons for judgment in Form No. 4A, returnable not less than ten days from service, with an affidavit verifying the cause of action and the amount, and stating that in the plaintiff\'s belief there is no defence.</li>
<li>Within ten days of service of the summons for judgment, the defendant may apply for leave to defend, by affidavit or otherwise, disclosing facts that entitle him to defend.</li>
<li>Leave may be granted unconditionally or on terms. It is not refused unless the facts disclosed show no substantial defence or the defence is frivolous or vexatious. If part of the claim is admitted, leave is not granted until that amount is deposited in court.</li>
<li>If the defendant does not apply for leave, leave is refused, or a condition of leave is not met, the plaintiff is entitled to judgment forthwith. The court may excuse delay in appearing or applying for leave for sufficient cause (Rule 3(7)), and may set aside a decree under special circumstances (Rule 4).</li>
</ol>
<p>Limitation is the same as for an ordinary suit on the claim: for a promissory note or bill payable on demand, three years from its date under Article 35; for money lent, three years under Article 19. See the <a href="/limitation-period-money-recovery-suit">limitation period for a money recovery suit</a>.</p>
<h2>Summary suit format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished plaint as a Word file and as a PDF. A summary suit in a Subordinate Judge\'s, District or City Civil Court can be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. A summary suit on the original side of a High Court stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Describe the debt and the instrument. DifAi checks that the claim falls within Order XXXVII, computes limitation and interest, asks for what is missing and never invents facts: anything you have not given stays as a marked blank. Download the plaint in Word or PDF. See <a href="/plaint-drafting">plaint drafting</a>.</p>`,
    faq: [
      { q: 'How long does the defendant have to seek leave to defend a summary suit?', a: 'Ten days from service of the summons for judgment, under Order XXXVII Rule 3(5) CPC. Before that, the defendant must enter appearance within ten days of service of the summons in the suit.' },
      { q: 'Can a summary suit be filed for an oral loan?', a: 'No. Order XXXVII covers bills of exchange, hundis and promissory notes, and debts or liquidated demands under a written contract, an enactment or a guarantee. A purely oral loan needs an ordinary suit.' },
      { q: 'What must a summary suit plaint state that an ordinary plaint does not?', a: 'That the suit is filed under Order XXXVII, that no relief outside Rule 1 is claimed, and the inscription "(Under Order XXXVII of the Code of Civil Procedure, 1908)" below the suit number (Rule 2(1)).' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908, Order XXXVII and Appendix B, Forms 4 and 4A (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
      { label: 'Limitation Act, 1963, Articles 19 and 35 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
    ],
    checkedAgainst: 'the Code of Civil Procedure, 1908, Order XXXVII, and the Limitation Act, 1963',
    cta: 'Draft a summary suit with DifAi',
  },
  {
    slug: 'indigent-petition-format',
    kind: 'format',
    crumb: 'Indigent petition format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Indigent Petition Format under Order XXXIII CPC | DifAi',
    description: `Indigent (pauper) petition format, Order XXXIII CPC: plaint particulars, property schedule, inquiry, court fee. ${FREE}`,
    h1: 'Indigent petition format under Order XXXIII CPC',
    answer:
      'An indigent petition, once called a pauper petition, asks a civil court for permission to sue without paying court fee because the plaintiff cannot afford it. It is filed under Order XXXIII of the Code of Civil Procedure, 1908. It carries every particular of a plaint, a schedule of the applicant\'s property with its value, and a verification, and is presented by the applicant in person.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses, with Tamil Nadu numbering (I.P.) as the example. The petition carries the plaint particulars, and the proposed plaint is annexed.</p>
<pre class="format">IN THE COURT OF THE [DISTRICT MUNSIF / SUBORDINATE JUDGE /
CIVIL JUDGE (SENIOR DIVISION)], [PLACE]

I.P. No. ______ of [Year]

[Name of the petitioner], [son / daughter / wife] of [Name],
aged about [__] years, residing at [address].
                                         ... Petitioner/Plaintiff
-Vs-

[Name of the respondent], [son / daughter / wife] of [Name],
aged about [__] years, residing at [address].
                                         ... Respondent/Defendant

PETITION FILED UNDER ORDER XXXIII RULES 1 AND 2 OF THE CODE OF
CIVIL PROCEDURE, 1908 FOR PERMISSION TO SUE AS AN INDIGENT PERSON

MOST RESPECTFULLY SHOWETH:

1. The petitioner seeks permission to institute, as an indigent
   person, the suit set out in the proposed plaint filed with this
   petition ([nature of the suit]), against the respondent. This
   petition contains the particulars required in a plaint (Order
   XXXIII Rule 2 CPC) and, on permission being granted, is to be
   numbered and registered as the plaint in the suit (Order XXXIII
   Rule 8 CPC).

2. The facts constituting the cause of action, the jurisdiction of
   this Hon'ble Court, the valuation of the suit and the relief
   claimed are as follows: [facts, date of cause of action,
   jurisdiction, valuation Rs. (__)/- and court fee payable
   Rs. (__)/-, relief].

3. The petitioner is an indigent person: [the petitioner has no
   movable or immovable property other than that listed in the
   schedule, and no source of income / particulars of income].
   The petitioner is therefore unable to pay the court fee
   prescribed for the suit.

3A. The petitioner has not, within two months next before the
    presentation of this petition, disposed of any property
    fraudulently or in order to be able to apply for permission to
    sue as an indigent person (Order XXXIII Rule 5 CPC).

4. The petitioner undertakes to pay the entire court fee if the
   suit is decreed in the petitioner's favour.

5. There are sufficient reasons for granting the petitioner
   permission to institute the suit as an indigent person.

PRAYER

It is, therefore, most respectfully prayed that this Hon'ble Court
may be pleased to:
(a) permit the petitioner to sue as an indigent person, and
    register and number this petition as the plaint in the suit
    (Order XXXIII Rule 8 CPC); and
(b) pass such further or other orders as this Hon'ble Court may
    deem fit, and thus render justice.

                                                    PETITIONER
Place: [Place]
Date:  [Date]                           Counsel for the Petitioner

SCHEDULE OF THE MOVABLE AND IMMOVABLE PROPERTY BELONGING TO THE
PETITIONER, WITH ITS ESTIMATED VALUE (ORDER XXXIII RULE 2 CPC)
1. [Item]                                   Rs. [value]/-
2. [Item, or "Nil"]                         Rs. [value]/-

VERIFICATION

Verified at [place] on this [date] that the contents of this
petition and the schedule are true to my knowledge and belief.

                                                    PETITIONER

ANNEXURE: THE PROPOSED PLAINT
IN THE COURT OF THE [COURT], [PLACE]
O.S. No. ______ of [Year] (to be numbered on permission being
granted in I.P. No. ______ of [Year])
[Plaintiff]                                          ... Plaintiff
-Vs-
[Defendant]                                          ... Defendant
PLAINT FILED UNDER ORDER VII RULE 1 READ WITH ORDER XXXIII OF THE
CODE OF CIVIL PROCEDURE, 1908
1. [Parties.]
2. [Facts constituting the cause of action, with the date.]
3. [Territorial and pecuniary jurisdiction.]
4. [Valuation for jurisdiction and court fee.] The plaintiff sues
   as an indigent person by permission under Order XXXIII CPC.
PRAYER: (a) [relief]; (b) costs; (c) further reliefs.
[Verification, signed by the plaintiff.]

[To be presented by the petitioner in person (Order XXXIII Rule 3
CPC) and supported by an affidavit.]</pre>
<h2>Parts of an indigent petition</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The court, the petition number left blank, and the parties described as petitioner/plaintiff and respondent/defendant.</td></tr>
<tr><td>Plaint particulars</td><td>Everything a plaint needs: facts, cause of action and its date, jurisdiction, valuation and the relief. If permission is granted, the petition itself becomes the plaint.</td></tr>
<tr><td>Indigency</td><td>The facts showing the petitioner cannot pay the court fee: property, income and dependants. DifAi will not draft the petition without this averment.</td></tr>
<tr><td>No disposal of property</td><td>That no property was disposed of fraudulently, or to qualify, in the two months before filing.</td></tr>
<tr><td>Undertaking</td><td>That the petitioner will pay the court fee if the suit is decreed. DifAi requires it.</td></tr>
<tr><td>Schedule of property</td><td>Every item of movable and immovable property the petitioner owns, with its estimated value, or "Nil". Leaving property out is the commonest ground of attack.</td></tr>
<tr><td>Verification and presentation</td><td>Signed and verified like a plaint, and presented by the petitioner in person.</td></tr>
</table>
<h2>How an indigent petition is decided</h2>
<ul>
<li><strong>Who is indigent (Rule 1, Explanation I).</strong> A person without sufficient means to pay the court fee for the suit, leaving out property exempt from attachment in execution and the subject matter of the suit. Where no fee is prescribed, a person not entitled to property worth Rs. 1,000. Property acquired after filing and before the decision also counts.</li>
<li><strong>Presentation (Rule 3).</strong> In person, unless the applicant is exempt from appearing, in which case an authorised agent who can answer all material questions may present it. One of several plaintiffs may present it.</li>
<li><strong>Inquiry into means (Rule 1A).</strong> Made first by the chief ministerial officer of the court, unless the court directs otherwise. The court may also examine the applicant on the claim and the property (Rule 4).</li>
<li><strong>Grounds of rejection (Rule 5).</strong> The petition is not framed or presented as required, the applicant is not indigent, property was disposed of fraudulently or to qualify within two months before filing, no cause of action is shown, the suit would be barred by law, or another person has obtained an interest in the subject matter or agreed to finance the litigation.</li>
<li><strong>Hearing (Rules 6 and 7).</strong> If the petition is not rejected outright, notice goes to the opposite party and the Government Pleader, and evidence on indigency is taken before the court decides.</li>
<li><strong>If granted (Rule 8).</strong> The petition is numbered and registered as the plaint, and the suit proceeds as an ordinary suit, except that the plaintiff pays no court fee or process fee.</li>
<li><strong>Who pays the fee later (Rules 10, 11 and 14).</strong> If the plaintiff wins, the court calculates the fee that would have been paid and it is recoverable by the State Government from the party ordered to pay it by the decree. If the plaintiff fails, or permission is withdrawn, the court orders the plaintiff to pay it.</li>
<li><strong>If refused (Rules 15 and 15A).</strong> A fresh indigent petition for the same suit is barred, but the suit can be filed in the ordinary way on paying the costs ordered. The court can give time to pay the court fee, and the suit is then treated as filed on the date of the indigent petition.</li>
<li><strong>Appeals</strong> by an indigent person are governed by Order XLIV CPC.</li>
</ul>
<h2>Indigent petition format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished petition and the proposed plaint as a Word file and as a PDF. An indigent petition in a District Munsif, Subordinate Judge or District Court can be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. A petition on the original side of a High Court stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Describe the claim and the petitioner\'s means. DifAi drafts the petition and the proposed plaint together, values the suit, asks for what is missing and never invents facts: an unlisted property or an unnamed respondent stays as a marked blank. Download it in Word or PDF. See <a href="/plaint-drafting">plaint drafting</a>.</p>`,
    faq: [
      { q: 'Is a pauper petition the same as an indigent petition?', a: 'Yes. The 1976 amendment to the Code of Civil Procedure replaced "pauper" with "indigent person". The petition is now filed under Order XXXIII CPC as an application for permission to sue as an indigent person.' },
      { q: 'Does an indigent plaintiff ever pay the court fee?', a: 'Yes, in some cases. If the plaintiff wins, the fee is recovered by the State from the party the decree orders to pay. If the plaintiff loses, or permission is withdrawn, the court orders the plaintiff to pay it (Order XXXIII Rules 10 and 11).' },
      { q: 'What happens if the indigent petition is rejected?', a: 'A second indigent petition for the same suit is barred, but the suit can be filed in the ordinary way on paying the costs ordered. The court may allow time to pay the court fee, and the suit is then treated as filed on the petition date (Rules 15 and 15A).' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908, Order XXXIII and Order XLIV (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
    ],
    checkedAgainst: 'the Code of Civil Procedure, 1908, Order XXXIII and Order XLIV',
    cta: 'Draft an indigent petition with DifAi',
  },
  {
    slug: 'surrender-petition-format',
    kind: 'format',
    crumb: 'Surrender petition format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Surrender Petition Format before a Magistrate | DifAi',
    description: `Surrender petition format for an accused before a Magistrate, with remand or bail under Sections 187 and 480 BNSS. ${FREE}`,
    h1: 'Surrender petition format for an accused',
    answer:
      'A surrender petition is filed by an accused who appears voluntarily before the Magistrate in a police case instead of waiting to be arrested. It names the crime number, police station and offence, states that the accused surrenders, lists identification marks, and asks the court to accept the surrender and either remand the accused under Section 187 BNSS or release him on bail under Section 480 BNSS.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses, with Tamil Nadu numbering (Crl.M.P.) as the example. A bail petition is usually filed with it, as a separate petition.</p>
<pre class="format">SURRENDER PETITION

IN THE COURT OF THE JUDICIAL MAGISTRATE [NO. __], [PLACE]

Crl.M.P. No. ______ of [Year]

[Name of the accused], [son / daughter / wife] of [Name],
aged [__] years, residing at [address].
                                        ... Petitioner/Accused
Versus

State rep. by the Inspector of Police, [Police station],
[District].                             ... Respondent/Complainant

(Crime No. [Crime No. / FIR No.] of [Year])

1. The accused above-named is a law-abiding citizen, permanently
   residing at [address].

2. The name of the accused has been implicated in the above crime
   number for an offence under [Sections, e.g. Section ___ of the
   Bharatiya Nyaya Sanhita, 2023].

3. The accused, being a law-abiding citizen, voluntarily surrenders
   before this Hon'ble Court.

It is, therefore, prayed that this Hon'ble Court may be pleased to
accept the surrender of the petitioner/accused, record the
appearance of the petitioner/accused in Crime No. [Crime No.], and
pass such orders as this Hon'ble Court may deem fit, either
remanding the petitioner/accused to judicial custody under Section
187 of the Bharatiya Nagarik Suraksha Sanhita, 2023 or enlarging the
petitioner/accused on bail under Section 480 of the said Sanhita,
and thus render justice.

Dated at [Place] on this [Date].

IDENTIFICATION MARKS OF THE ACCUSED:
1. [A mole / scar on (part of the body)]
2. [A second identification mark]

                                            Petitioner/Accused

[Filed with: vakalatnama; bail petition under Section 480 BNSS,
if bail is sought.]</pre>
<h2>Parts of a surrender petition</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Court</td><td>The Magistrate having jurisdiction over the police station where the crime is registered.</td></tr>
<tr><td>Cause title</td><td>The accused as petitioner, and the State represented by the Inspector of Police of the station, with the crime number.</td></tr>
<tr><td>Offence</td><td>The sections under which the accused is implicated, as in the FIR. DifAi will not draft the petition without them.</td></tr>
<tr><td>Surrender</td><td>That the accused appears and surrenders voluntarily.</td></tr>
<tr><td>Prayer</td><td>To accept the surrender, record the appearance, and either remand or grant bail.</td></tr>
<tr><td>Identification marks</td><td>At least one, usually two, visible marks to fix the identity of the person who surrenders. DifAi requires at least one.</td></tr>
<tr><td>Signature and enclosures</td><td>Signed by the accused, with the vakalatnama and, if bail is sought, a separate bail petition.</td></tr>
</table>
<h2>Surrender and bail under BNSS</h2>
<table>
<tr><th>Point</th><th>Rule</th></tr>
<tr><td>Effect of surrender</td><td>The accused submits to the court. The court records the appearance and, usually after calling for the police papers, decides whether to remand the accused or grant bail.</td></tr>
<tr><td>Remand</td><td>Judicial custody under Section 187 BNSS (old Section 167 CrPC). The police may also seek custody for investigation.</td></tr>
<tr><td>Bail before the Magistrate</td><td>Section 480 BNSS (old Section 437 CrPC). The Magistrate\'s power is limited for offences punishable with death or imprisonment for life, subject to the exceptions in that section.</td></tr>
<tr><td>Bail from the Sessions Court or High Court</td><td>Section 483 BNSS (old Section 439 CrPC), once the accused is in custody, including by surrender.</td></tr>
<tr><td>Surrender on directions</td><td>Where a Sessions Court or High Court has directed the accused to surrender and apply for bail, cite that order and its date in the petition and the bail petition.</td></tr>
<tr><td>Surrender in a pending case</td><td>Where a warrant has been issued after the charge sheet, the accused usually files a petition to recall the warrant along with the surrender.</td></tr>
<tr><td>Old cases</td><td>For an FIR registered before 1 July 2024, check whether the CrPC still governs under the saving clause in Section 531 BNSS. DifAi switches to Sections 167 and 437 CrPC when the crime was registered before that date.</td></tr>
</table>
<p>Once the surrender is recorded, follow the next hearing and the bail order through <a href="/ecourts-case-status">eCourts case status</a>.</p>
<h2>Surrender petition format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished petition as a Word file and as a PDF. A surrender petition before a Magistrate or Sessions Court can also be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. A petition in a High Court stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Give DifAi the crime number, the police station, the sections and the identification marks. It picks the BNSS or CrPC sections by the date of the crime, asks for anything missing and never invents facts: a detail you have not given stays as a marked blank. Download it in Word or PDF, and keep the hearing in your <a href="/advocate-diary">advocate diary</a>.</p>`,
    faq: [
      { q: 'Under which section does a Magistrate remand an accused who surrenders?', a: 'Under Section 187 of the Bharatiya Nagarik Suraksha Sanhita, 2023 (old Section 167 CrPC). The Magistrate may instead grant bail under Section 480 BNSS (old Section 437 CrPC).' },
      { q: 'Does the court have to grant bail when the accused surrenders?', a: 'No. Surrender only brings the accused before the court. The court decides the bail petition on its merits and may remand the accused to judicial custody.' },
      { q: 'Why does a surrender petition list identification marks?', a: 'They fix the identity of the person who surrenders, so the court and the police know the right person is taken into custody or released. Give at least one clear mark, usually two.' },
    ],
    sources: [
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023, Sections 187, 480, 483 and 531 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
    ],
    checkedAgainst: 'the Bharatiya Nagarik Suraksha Sanhita, 2023, Sections 187, 480, 483 and 531',
    cta: 'Draft a surrender petition with DifAi',
  },
  {
    slug: 'substituted-service-application-format',
    kind: 'format',
    crumb: 'Substituted service format',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Substituted Service Application Format, O.V R.20 | DifAi',
    description: `Substituted service application format under Order V Rule 20 CPC: affixture, newspaper publication, affidavit. ${FREE}`,
    h1: 'Substituted service application format under Order V Rule 20 CPC',
    answer:
      'An application for substituted service asks a civil court to serve summons another way when the defendant cannot be served in the ordinary way. It is made under Order V Rule 20 of the Code of Civil Procedure, 1908. Supported by an affidavit of the failed attempts, it seeks affixture on the court notice board and the defendant\'s last known residence, and publication in a local daily newspaper.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses for an interlocutory application in a pending suit. Change the court and numbering to yours.</p>
<pre class="format">PETITION UNDER ORDER V RULE 20 OF THE CODE OF CIVIL PROCEDURE, 1908

IN THE COURT OF THE [DISTRICT MUNSIF / SUBORDINATE JUDGE /
DISTRICT JUDGE], [PLACE]

I.A. No. ______ of [Year]
in
O.S. No. [__] of [Year]

[Name of the plaintiff]                ... Petitioner/Plaintiff
Versus
[Name of the defendant]                ... Respondent/Defendant

For the reasons stated in the accompanying affidavit, the
petitioner prays that this Hon'ble Court may be pleased to order
substituted service of the summons in O.S. No. [__] of [Year] on
the respondent/defendant (a) by affixture on the Court Notice
Board and on the last known residence of the respondent/defendant
at [address], and (b) by publication in one issue of [Name of the
daily newspaper circulating in the locality], and pass such
further or other orders as this Hon'ble Court may deem fit and
proper in the circumstances of the case, and thus render justice.

Place: [Place]          Dated: [Date]
                               Advocate for Petitioner/Plaintiff

AFFIDAVIT FILED IN SUPPORT OF THE PETITION

I, [Name of the deponent], [son / daughter / wife] of [Name], aged
about [__] years, residing at [address], the [plaintiff / power
agent of the plaintiff], do hereby solemnly affirm and state as
follows:

1. The plaintiff took out summons to the defendant's address at
   [address]. On [number] occasion(s) the defendant evaded receipt
   of the summons, and it has not been possible to serve the
   defendant in the ordinary course:
   (i)  [Date]: [court process / registered post / courier] -
        returned [endorsement, e.g. "door locked", "refused",
        "left without address"];
   (ii) [Date]: [mode] - returned [endorsement].

2. As the defendant is purposely evading service, it is not
   possible to serve the defendant in the ordinary way.

It is, therefore, prayed that this Hon'ble Court may be pleased to
order substituted service on the defendant (a) by affixture on the
Court Notice Board and on the last known residence of the
defendant, and (b) by publication in one issue of [Name of the
newspaper], and render justice.

Solemnly affirmed at [Place] on this the ____ day of
____________ [Year], and signed his/her name in my presence.
                                                     DEPONENT
BEFORE ME,
ADVOCATE / NOTARY PUBLIC</pre>
<h2>Parts of a substituted service application</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The I.A. number left blank, the main suit number, and the parties as petitioner/plaintiff and respondent/defendant.</td></tr>
<tr><td>Prayer in the petition</td><td>The modes sought: affixture on the court notice board and on the defendant\'s last known residence, and publication in a named daily newspaper.</td></tr>
<tr><td>Deponent</td><td>The plaintiff or the person who knows the facts of the attempts, with parentage, age and address.</td></tr>
<tr><td>Attempts at service</td><td>Each attempt with date, mode and the endorsement on the returned summons or cover. DifAi will not draft the application without at least one prior attempt.</td></tr>
<tr><td>Ground</td><td>That the defendant is keeping out of the way to avoid service, or cannot be served in the ordinary way for another stated reason.</td></tr>
<tr><td>Newspaper</td><td>The daily newspaper by name. DifAi requires it.</td></tr>
<tr><td>Attestation</td><td>Sworn before an advocate or notary, with place and date.</td></tr>
</table>
<h2>When the court orders substituted service</h2>
<table>
<tr><th>Point</th><th>Rule under Order V CPC</th></tr>
<tr><td>Ground (Rule 20(1))</td><td>The court is satisfied there is reason to believe the defendant is keeping out of the way to avoid service, or that for any other reason the summons cannot be served in the ordinary way.</td></tr>
<tr><td>Modes (Rule 20(1))</td><td>Affixing a copy in a conspicuous place in the court-house and on a conspicuous part of the house where the defendant last resided, carried on business or personally worked for gain, or any other manner the court thinks fit.</td></tr>
<tr><td>Newspaper (Rule 20(1A))</td><td>If the court orders publication, it must be in a daily newspaper circulating in the locality where the defendant last actually and voluntarily resided, carried on business or personally worked for gain.</td></tr>
<tr><td>Effect (Rule 20(2))</td><td>Substituted service is as effectual as personal service.</td></tr>
<tr><td>Time to appear (Rule 20(3))</td><td>The court fixes the time for appearance as the case requires.</td></tr>
<tr><td>Not the same as Rule 17</td><td>Under Rule 17 the serving officer affixes the summons when the defendant refuses it or cannot be found, and the court verifies that return under Rule 19. Substituted service under Rule 20 needs an order of the court on an application like this one.</td></tr>
</table>
<p>Attach the returned covers and the process server\'s reports. After publication, file the newspaper page and the affixture report, because the court checks that service was duly made before it proceeds ex parte. Track the next hearing with <a href="/case-status-by-cnr-number">case status by CNR number</a>.</p>
<h2>Substituted service application format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished application and affidavit as a Word file and as a PDF. An application in a District Munsif, Subordinate Judge or District Court can be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. An application in a High Court stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Tell DifAi the suit number, the parties, each failed attempt at service and the newspaper. It asks for anything missing and never invents facts: a date or endorsement you have not given stays as a marked blank. Download it in Word or PDF. See <a href="/plaint-drafting">plaint drafting</a>.</p>`,
    faq: [
      { q: 'When can a plaintiff ask for substituted service?', a: 'When ordinary service has been tried and the defendant is keeping out of the way to avoid service, or cannot be served in the ordinary way for another reason (Order V Rule 20(1) CPC). The affidavit must show the attempts made.' },
      { q: 'Which newspaper should be used for substituted service?', a: 'A daily newspaper circulating in the locality where the defendant last actually and voluntarily resided, carried on business or personally worked for gain (Order V Rule 20(1A) CPC). Name it in the application.' },
      { q: 'Is substituted service as good as personal service?', a: 'Yes. Order V Rule 20(2) CPC makes service substituted by order of the court as effectual as if it had been made on the defendant personally. The court then fixes a time for appearance.' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908, Order V Rules 17, 19 and 20 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
    ],
    checkedAgainst: 'the Code of Civil Procedure, 1908, Order V Rules 17, 19 and 20',
    cta: 'Draft a substituted service application with DifAi',
  },
  {
    slug: 'ex-parte-decree-order-9-rule-13',
    kind: 'guide',
    nav: null,
    crumb: 'Setting aside ex parte decree',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Set Aside Ex Parte Decree: Order IX Rule 13 CPC | DifAi',
    description:
      'Set aside an ex parte decree under Order IX Rule 13 CPC: summons not duly served or sufficient cause, appeal under Section 96(2), 30 days (Article 123).',
    h1: 'Setting aside an ex parte decree under Order IX Rule 13 CPC',
    answer:
      'Under Order IX Rule 13 of the Code of Civil Procedure, 1908, a defendant may ask the court that passed an ex parte decree to set it aside by showing that the summons was not duly served or that sufficient cause prevented appearance. Apply within 30 days under Article 123 of the Limitation Act, 1963. The alternative is an appeal under Section 96(2) CPC.',
    body: `
<h2>Remedies against an ex parte decree (CPC, 1908)</h2>
<table>
<tr><th>Remedy</th><th>Provision</th><th>Where and on what ground</th><th>Time</th></tr>
<tr><td>Application to set aside</td><td>Order IX Rule 13</td><td>The court that passed the decree. The defendant must show that the summons was not duly served, or that the defendant was prevented by sufficient cause from appearing when the suit was called on for hearing.</td><td>30 days (Article 123)</td></tr>
<tr><td>Appeal</td><td>Section 96(2)</td><td>The appellate court. An appeal lies from an original decree passed ex parte, and tests the decree on the record.</td><td>90 days to a High Court, 30 days to any other court (Article 116)</td></tr>
<tr><td>Appeal against refusal</td><td>Order XLIII Rule 1(d), Section 104</td><td>An order rejecting an application under Order IX Rule 13 is appealable.</td><td>90 days to a High Court, 30 days to any other court (Article 116)</td></tr>
<tr><td>Appearing before the decree</td><td>Order IX Rule 7</td><td>Where the hearing was adjourned ex parte, a defendant who appears at or before the adjourned hearing and assigns good cause for the earlier non-appearance may be heard in answer to the suit as if the defendant had appeared on the first day, on terms as to costs or otherwise.</td><td>At or before the adjourned hearing</td></tr>
</table>
<h2>What Order IX Rule 13 says</h2>
<ul>
<li><strong>Two grounds.</strong> The summons was not duly served, or sufficient cause prevented the defendant from appearing. Either one is enough.</li>
<li><strong>Terms.</strong> If satisfied, the court sets the decree aside on terms as to costs, payment into court or otherwise, and fixes a day for proceeding with the suit.</li>
<li><strong>First proviso.</strong> If the decree cannot be set aside against one defendant alone, it may be set aside against all or any of the other defendants too.</li>
<li><strong>Second proviso.</strong> A mere irregularity in service is not enough if the court is satisfied that the defendant had notice of the hearing date and enough time to appear and answer the claim.</li>
<li><strong>Explanation.</strong> Once an appeal against the ex parte decree is disposed of on any ground other than its withdrawal, no application under Rule 13 lies.</li>
<li><strong>Notice.</strong> The decree is not set aside without notice to the opposite party (Order IX Rule 14).</li>
</ul>
<h2>How it works in practice</h2>
<ol>
<li><strong>Get the decree and the service record.</strong> Apply for certified copies of the decree, the order sheet and the summons return. They show the date of the decree and how service was done.</li>
<li><strong>Choose the remedy.</strong> If the case is about non-service or a good reason for absence, file under Order IX Rule 13. If the decree is wrong on the record itself, appeal under Section 96(2). The two may run side by side, but see the Explanation above.</li>
<li><strong>Plead the cause with facts and dates.</strong> State why the defendant did not appear, support it with an affidavit and documents, and deal with the second proviso if service is disputed.</li>
<li><strong>Add a delay application if late.</strong> File an application under Section 5 of the Limitation Act with the petition if 30 days have passed.</li>
<li><strong>Offer terms.</strong> Be ready to pay costs or deposit an amount if the court sets the decree aside on terms.</li>
</ol>
<h2>Limitation</h2>
<ul>
<li><strong>Article 123, Limitation Act, 1963:</strong> 30 days to set aside a decree passed ex parte, from the date of the decree; where the summons or notice was not duly served, from the date the applicant had knowledge of the decree.</li>
<li><strong>Substituted service:</strong> under the Explanation to Article 123, substituted service under Order V Rule 20 is not treated as due service for this Article.</li>
<li><strong>Delay:</strong> Section 5 applies to this application, so delay can be condoned on sufficient cause.</li>
</ul>
<h2>Rules to remember</h2>
<ul>
<li><strong>File before the court that passed the decree,</strong> not before the appellate court.</li>
<li><strong>Do not let an appeal be decided first</strong> if you want a Rule 13 hearing: its disposal on any ground other than withdrawal bars the application.</li>
<li><strong>Irregular service alone will not do</strong> if the defendant knew of the hearing in time (second proviso).</li>
<li><strong>Rule 7 is for a pending suit,</strong> Rule 13 is for a decree already passed.</li>
</ul>
<p>If you are late, see <a href="/condonation-of-delay-section-5-limitation-act">condonation of delay under Section 5</a>; for the appeal route, see the <a href="/civil-appeal-format">civil appeal format</a>.</p>`,
    faq: [
      { q: 'What is the limitation period to set aside an ex parte decree?', a: 'Thirty days under Article 123 of the Limitation Act, 1963, from the date of the decree. Where the summons was not duly served, time runs from when the applicant knew of the decree. Delay can be condoned under Section 5.' },
      { q: 'Can I appeal an ex parte decree instead of applying under Order IX Rule 13?', a: 'Yes. Section 96(2) CPC allows an appeal from an original decree passed ex parte. But once that appeal is disposed of on any ground other than withdrawal, an application under Order IX Rule 13 no longer lies.' },
      { q: 'Is an irregularity in service of summons enough to set aside an ex parte decree?', a: 'Not by itself. Under the second proviso to Order IX Rule 13, the court will not set aside the decree for a mere irregularity if the defendant had notice of the hearing date and enough time to appear and answer the claim.' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908: Sections 96 and 104, Order V Rule 20, Order IX Rules 7, 13 and 14, Order XLIII Rule 1 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
      { label: 'Limitation Act, 1963: Section 5 and Articles 116 and 123 of the Schedule (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
    ],
    checkedAgainst: 'the Code of Civil Procedure, 1908 (Sections 96, 104, Order IX Rules 7, 13, 14 and Order XLIII Rule 1) and the Limitation Act, 1963 (Section 5, Articles 116 and 123)',
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'adverse-possession-limitation-period',
    kind: 'guide',
    nav: null,
    crumb: 'Adverse possession limitation',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Adverse Possession: Limitation Period in India | DifAi',
    description:
      'Adverse possession: 12 years under Article 65 from when possession turns adverse, 30 years against the Government (Article 112), and Section 27.',
    h1: 'Adverse possession and the limitation period',
    answer:
      'Under Article 65 of the Limitation Act, 1963, an owner must sue for possession based on title within twelve years from when the other person\'s possession becomes adverse to the owner. When that period ends, Section 27 extinguishes the owner\'s right to the property. For a suit by the Government, the period is thirty years (Article 112). The possession must be actual, open, continuous and hostile.',
    body: `
<h2>The provisions (Limitation Act, 1963)</h2>
<table>
<tr><th>Provision</th><th>What it covers</th><th>Period</th><th>Time runs from</th></tr>
<tr><td>Article 65</td><td>Suit for possession of immovable property, or any interest in it, based on title</td><td>Twelve years</td><td>When the possession of the defendant becomes adverse to the plaintiff</td></tr>
<tr><td>Article 112</td><td>Any suit by or on behalf of the Central Government or a State Government (except a suit in the Supreme Court's original jurisdiction)</td><td>Thirty years</td><td>When limitation would begin to run against a like suit by a private person</td></tr>
<tr><td>Section 27</td><td>When the period for a suit for possession of any property ends, the person's right to that property is extinguished</td><td>Not applicable</td><td>Not applicable</td></tr>
<tr><td>Section 3</td><td>A suit filed after the period is dismissed, even if limitation is not pleaded as a defence</td><td>Not applicable</td><td>Not applicable</td></tr>
</table>
<h2>The elements in plain terms</h2>
<ul>
<li><strong>Actual possession.</strong> The claimant physically holds and uses the property, not just a paper claim.</li>
<li><strong>Open.</strong> The possession is visible, so the owner could know of it. Secret possession does not count.</li>
<li><strong>Peaceful, not by force.</strong> Possession kept by force does not count.</li>
<li><strong>Continuous.</strong> Unbroken for the full twelve years (thirty against the Government).</li>
<li><strong>Hostile.</strong> Held as the claimant's own, against the true owner, and not by the owner's permission.</li>
<li><strong>Known start date.</strong> The claimant must show when the possession became adverse. Long possession alone is not enough.</li>
</ul>
<h2>Who cannot easily claim it</h2>
<ul>
<li><strong>Tenants, licensees, agents and mortgagees</strong> hold with the owner's consent. Time does not run until they clearly and openly deny the owner's title to the owner's knowledge.</li>
<li><strong>Co-owners</strong> hold for each other. One co-owner's possession becomes adverse only on a clear, open exclusion of the others.</li>
<li><strong>Explanation to Article 65:</strong> for a remainderman, a reversioner (other than a landlord) or a devisee, possession becomes adverse only when the estate falls into possession; for a Hindu or Muslim entitled on the death of a Hindu or Muslim female, only when she dies.</li>
</ul>
<h2>How it works in practice</h2>
<ol>
<li><strong>Owner's side:</strong> sue on title within twelve years of the date the defendant's possession became adverse. Plead title and deny that the possession was hostile.</li>
<li><strong>Possessor's side:</strong> plead adverse possession in the written statement with the start date, how possession began, and facts showing it was open, continuous and hostile for the full period.</li>
<li><strong>Prove it with evidence over time:</strong> tax receipts, utility bills, revenue entries and witnesses who saw the possession across the years.</li>
<li><strong>Whether a person who has completed twelve years can sue as plaintiff</strong> on the basis of adverse possession: check the latest Supreme Court position.</li>
</ol>
<h2>Rules to remember</h2>
<ul>
<li><strong>Twelve years from adverse, not from entry</strong> (Article 65).</li>
<li><strong>Thirty years against the Government</strong> (Article 112).</li>
<li><strong>Expiry ends the right, not only the remedy</strong> (Section 27).</li>
<li><strong>No condonation for suits:</strong> Section 5 does not apply to suits.</li>
<li><strong>Easements are different:</strong> a right of way or light by prescription needs twenty years of use under Section 25 (thirty years over Government property).</li>
</ul>
<p>For the other possession articles, see the <a href="/limitation-period-suit-for-possession">limitation period for a suit for possession</a>, and the <a href="/written-statement-format">written statement format</a>.</p>`,
    faq: [
      { q: 'What is the limitation period for adverse possession in India?', a: 'Twelve years under Article 65 of the Limitation Act, 1963, counted from when the possession becomes adverse to the owner. Against the Government, the period is thirty years under Article 112.' },
      { q: 'What happens to the owner\'s title after twelve years of adverse possession?', a: 'Under Section 27 of the Limitation Act, 1963, once the period for a suit for possession ends, the owner\'s right to the property is extinguished, not just the remedy.' },
      { q: 'Can a tenant claim adverse possession?', a: 'Not while the tenancy runs, because a tenant holds with the owner\'s consent. Time can start only after the tenant clearly and openly denies the owner\'s title to the owner\'s knowledge.' },
    ],
    sources: [
      { label: 'Limitation Act, 1963: Sections 3, 5, 25, 27 and Articles 65 and 112 of the Schedule (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
    ],
    checkedAgainst: 'the Limitation Act, 1963 (Sections 3, 5, 25, 27 and Articles 65 and 112 of the Schedule)',
    cta: 'Track limitation deadlines with DifAi',
  },
  {
    slug: 'compulsorily-registrable-documents-section-17',
    kind: 'guide',
    nav: null,
    crumb: 'Registration under Section 17',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Compulsorily Registrable Documents: Section 17 | DifAi',
    description:
      'Documents that must be registered under Section 17, Registration Act, 1908: key exceptions, the 4-month rule (Section 23) and effect of non-registration.',
    h1: 'Compulsorily registrable documents under Section 17 of the Registration Act',
    answer:
      'Section 17(1) of the Registration Act, 1908 makes registration compulsory for gifts of immovable property, other non-testamentary instruments creating or ending rights in immovable property worth Rs. 100 or more, receipts of consideration for them, leases above one year, and assignments of such decrees. Present the document within four months of execution (Section 23). If unregistered, it does not affect the property (Section 49).',
    body: `
<h2>Section 17(1): documents that must be registered</h2>
<table>
<tr><th>Clause</th><th>Document</th></tr>
<tr><td>17(1)(a)</td><td>Instruments of gift of immovable property</td></tr>
<tr><td>17(1)(b)</td><td>Other non-testamentary instruments which purport or operate to create, declare, assign, limit or extinguish, now or in future, any right, title or interest, vested or contingent, of the value of Rs. 100 or more, in immovable property</td></tr>
<tr><td>17(1)(c)</td><td>Non-testamentary instruments which acknowledge receipt or payment of consideration for creating, declaring, assigning, limiting or extinguishing any such right, title or interest</td></tr>
<tr><td>17(1)(d)</td><td>Leases of immovable property from year to year, or for any term exceeding one year, or reserving a yearly rent</td></tr>
<tr><td>17(1)(e)</td><td>Non-testamentary instruments transferring or assigning a decree, order or award that creates, declares, assigns, limits or extinguishes such a right of Rs. 100 or more in immovable property</td></tr>
<tr><td>17(1A)</td><td>Contracts to transfer immovable property for consideration, for the purpose of Section 53A of the Transfer of Property Act, 1882, executed on or after the 2001 amendment came into force. If not registered, they have no effect for Section 53A.</td></tr>
</table>
<p>The State Government may exempt leases of up to five years with annual rent of up to Rs. 50 in a district (proviso to Section 17(1)). Several States have also added documents to Section 17 by local amendment, so check your State's text.</p>
<h2>Key exceptions under Section 17(2)</h2>
<ul>
<li><strong>Clause (v):</strong> a document that does not itself create or transfer a right but only creates a right to obtain another document that will. This does not cover documents under Section 17(1A).</li>
<li><strong>Clause (vi):</strong> a decree or order of a court, except a compromise decree or order that comprises immovable property other than the subject matter of the suit or proceeding.</li>
<li><strong>Clause (vii):</strong> a grant of immovable property by the Government.</li>
<li><strong>Clause (xi):</strong> an endorsement on a mortgage deed acknowledging payment of mortgage money, or a receipt for it, when it does not purport to extinguish the mortgage.</li>
<li><strong>Clause (xii):</strong> a certificate of sale granted to the purchaser at a public auction by a civil or revenue officer.</li>
<li><strong>Explanation:</strong> an agreement for sale does not need registration only because it recites payment of earnest money or of the price.</li>
</ul>
<h2>How it works in practice</h2>
<ol>
<li><strong>Check the document against Section 17(1)</strong> and against the Transfer of Property Act: a sale of tangible immovable property worth Rs. 100 or more (Section 54), a lease from year to year or above one year (Section 107), a gift of immovable property (Section 123) and most mortgages for Rs. 100 or more (Section 59) must be by registered instrument.</li>
<li><strong>Pay stamp duty</strong> under the State stamp law before presentation.</li>
<li><strong>Present it in time</strong> before the Sub-Registrar within four months of execution (Section 23).</li>
<li><strong>If an agreement for sale is meant to protect possession</strong> under Section 53A of the Transfer of Property Act, register it (Section 17(1A)).</li>
</ol>
<h2>Time limits</h2>
<ul>
<li><strong>Section 23:</strong> no document other than a will is accepted for registration unless presented within four months from the date of execution. A copy of a decree or order may be presented within four months from the date it was made or, if appealable, from the date it became final.</li>
<li><strong>Section 24:</strong> where several persons execute at different times, the document may be presented within four months of each execution.</li>
<li><strong>Section 25:</strong> if the delay is due to urgent necessity or unavoidable accident and does not exceed a further four months, the Registrar may accept it on payment of a fine of up to ten times the registration fee.</li>
</ul>
<h2>Effect of non-registration: Section 49</h2>
<p>A document required to be registered by Section 17 or by the Transfer of Property Act does not affect the immovable property in it, and is not received as evidence of any transaction affecting that property, unless it is registered. Under the proviso, an unregistered document may still be received as evidence of a contract in a suit for specific performance, or as evidence of a collateral transaction that does not itself need a registered instrument.</p>
<h2>Rules to remember</h2>
<ul>
<li><strong>Wills need not be registered;</strong> registration is optional (Section 18).</li>
<li><strong>Four months from execution,</strong> plus at most four more months with a fine (Sections 23 and 25).</li>
<li><strong>An unregistered agreement for sale</strong> executed after the 2001 amendment gives no Section 53A protection.</li>
<li><strong>Collateral purpose is narrow:</strong> the unregistered document cannot be used to prove the transfer itself.</li>
</ul>
<p>See the <a href="/sale-deed-format">sale deed format</a> and the <a href="/agreement-for-sale-format">agreement for sale format</a>.</p>`,
    faq: [
      { q: 'Which documents must be registered under Section 17 of the Registration Act?', a: 'Gifts of immovable property, other non-testamentary instruments creating or ending rights in immovable property worth Rs. 100 or more, receipts of consideration for them, leases from year to year or above one year, assignments of such decrees or awards, and agreements for sale relied on under Section 53A TPA.' },
      { q: 'What is the time limit to register a document?', a: 'Four months from the date of execution under Section 23 of the Registration Act, 1908. The Registrar may accept it up to four months later on a fine of up to ten times the registration fee, if the delay was due to urgent necessity or unavoidable accident (Section 25).' },
      { q: 'Can an unregistered document be used as evidence?', a: 'Under the proviso to Section 49, it may be received as evidence of a contract in a suit for specific performance, or of a collateral transaction that does not itself need registration. It cannot affect the immovable property.' },
    ],
    sources: [
      { label: 'Registration Act, 1908: Sections 17, 18, 23, 24, 25 and 49 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2190' },
      { label: 'Transfer of Property Act, 1882: Sections 53A, 54, 59, 107 and 123 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/12924' },
    ],
    checkedAgainst: 'the Registration Act, 1908 (Sections 17, 18, 23, 24, 25 and 49) and the Transfer of Property Act, 1882 (Sections 53A, 54, 59, 107 and 123)',
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'caveat-under-section-148a-cpc',
    kind: 'guide',
    nav: null,
    crumb: 'Caveat under Section 148A',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Caveat under Section 148A CPC: Rules and Validity | DifAi',
    description:
      'Caveat under Section 148A CPC: who may lodge it, notice to the likely applicant by registered post, the court\'s notice, and the 90-day validity.',
    h1: 'Caveat under Section 148A of the CPC',
    answer:
      'Under Section 148A of the Code of Civil Procedure, 1908, any person claiming a right to appear on an application expected or made in a suit or proceeding may lodge a caveat. The caveator must serve notice of it by registered post, acknowledgment due, on the likely applicant. The court must give the caveator notice of the application. The caveat lapses after 90 days unless the application is made.',
    body: `
<h2>Section 148A at a glance</h2>
<table>
<tr><th>Sub-section</th><th>What it says</th></tr>
<tr><td>148A(1)</td><td>Where an application is expected to be made, or has been made, in a suit or proceeding instituted or about to be instituted in a court, any person claiming a right to appear before the court on the hearing of that application may lodge a caveat.</td></tr>
<tr><td>148A(2)</td><td>The caveator serves notice of the caveat by registered post, acknowledgment due, on the person who has made or is expected to make the application.</td></tr>
<tr><td>148A(3)</td><td>If an application is filed after the caveat is lodged, the court serves notice of the application on the caveator.</td></tr>
<tr><td>148A(4)</td><td>Once served with notice of the caveat, the applicant must at once give the caveator, at the caveator's expense, a copy of the application and of any papers or documents filed or to be filed in support.</td></tr>
<tr><td>148A(5)</td><td>The caveat does not remain in force after 90 days from the date it was lodged, unless the application is made within that period.</td></tr>
</table>
<h2>How it works in practice</h2>
<ol>
<li><strong>Identify the court and the expected application.</strong> Name the suit, appeal or proceeding and the order likely to be challenged, such as a decree you have won or an order in your favour.</li>
<li><strong>Lodge the caveat</strong> in the court where the application is expected, with the court fee fixed under the State court-fees law.</li>
<li><strong>Serve the likely applicant</strong> with notice of the caveat by registered post, acknowledgment due (Section 148A(2)). Keep the receipt and the acknowledgment card.</li>
<li><strong>Watch for the application.</strong> The court must give you notice of it (Section 148A(3)), and the applicant must give you copies of the papers at your expense (Section 148A(4)).</li>
<li><strong>Diary the 90th day.</strong> If no application is made by then, the caveat lapses. In practice, a fresh caveat is lodged if the risk continues.</li>
</ol>
<h2>Time limit</h2>
<ul>
<li><strong>Section 148A(5):</strong> 90 days from the date of lodging. The Limitation Act sets no separate period for lodging a caveat.</li>
</ul>
<h2>Rules to remember</h2>
<ul>
<li><strong>Who may lodge:</strong> any person claiming a right to appear on the hearing of the application, not only a party already on record.</li>
<li><strong>Service is the caveator's job</strong> under Section 148A(2), by registered post, acknowledgment due.</li>
<li><strong>Copies are the applicant's job</strong> under Section 148A(4), at the caveator's cost.</li>
<li><strong>Section 148A is in the CPC</strong> and applies to civil courts. For other forums, check that forum's own rules.</li>
</ul>
<p>See the <a href="/caveat-petition-format">caveat petition format</a>, and the <a href="/temporary-injunction-application-format">temporary injunction application format</a> for the kind of application a caveat usually guards against.</p>`,
    faq: [
      { q: 'How long is a caveat valid under Section 148A CPC?', a: 'Ninety days from the date it is lodged, under Section 148A(5). If the expected application is not made within that period, the caveat lapses.' },
      { q: 'Who must serve notice of the caveat?', a: 'The caveator. Under Section 148A(2), the caveator serves notice of the caveat by registered post, acknowledgment due, on the person who has made or is expected to make the application.' },
      { q: 'What must the applicant do after receiving notice of a caveat?', a: 'Under Section 148A(4), the applicant must at once give the caveator, at the caveator\'s expense, a copy of the application and of the papers filed or to be filed in support. The court also serves notice of the application on the caveator (Section 148A(3)).' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908: Section 148A (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
    ],
    checkedAgainst: 'the Code of Civil Procedure, 1908 (Section 148A)',
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'succession-certificate-vs-legal-heir-certificate',
    kind: 'guide',
    nav: null,
    crumb: 'Succession vs legal heir cert.',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Succession Certificate vs Legal Heir Certificate | DifAi',
    description:
      'A succession certificate is a District Judge\'s grant for debts and securities (Part X, Succession Act); a legal heir certificate is from revenue officers.',
    h1: 'Succession certificate and legal heir certificate: the difference',
    answer:
      'A succession certificate is granted by the District Judge under Part X of the Indian Succession Act, 1925 (Sections 370 to 390). It lets the holder collect a deceased person\'s debts and securities, such as deposits and shares. A legal heir certificate is issued by State revenue authorities under executive orders; no central Act governs it. It identifies the heirs but carries no statutory protection for debtors.',
    body: `
<h2>The difference at a glance</h2>
<table>
<tr><th>Point</th><th>Succession certificate</th><th>Legal heir certificate</th></tr>
<tr><td>Basis</td><td>Part X, Indian Succession Act, 1925 (Sections 370 to 390)</td><td>Executive orders of each State; no central statute</td></tr>
<tr><td>Issued by</td><td>The District Judge where the deceased ordinarily resided at death or, if there was no fixed residence, where any of the property is found (Section 371)</td><td>State revenue authorities, as each State's orders provide</td></tr>
<tr><td>Covers</td><td>Debts and securities of the deceased, as listed in the certificate (Section 370). Securities include shares, debentures and Government securities.</td><td>Identifies who the heirs are. It does not list or deal with property.</td></tr>
<tr><td>Procedure</td><td>Signed and verified petition (Section 372), notice and hearing, summary decision (Section 373); security may be required (Section 375)</td><td>Set by each State's orders. Check with the local revenue office.</td></tr>
<tr><td>Effect</td><td>Conclusive against persons owing the debts; a debtor who pays the holder in good faith is fully discharged (Section 381)</td><td>Depends on the department or institution that accepts it</td></tr>
<tr><td>Challenge</td><td>Revocation for cause (Section 383); appeal to the High Court against grant, refusal or revocation (Section 384)</td><td>As provided in the State's orders</td></tr>
</table>
<h2>When each is used</h2>
<ul>
<li><strong>Succession certificate:</strong> to recover a debt owed to the deceased, or to transfer securities, where the debtor or company insists on it. Under Section 214, a court will not decree payment of a debt to a person claiming on succession to the deceased unless that person produces a probate, letters of administration, a succession certificate specifying the debt, or another grant listed in that section.</li>
<li><strong>Legal heir certificate:</strong> commonly asked for by departments and offices to show who the heirs are, for example for service or pension matters. It is not a grant under the Indian Succession Act and is not proof of title.</li>
<li><strong>Immovable property:</strong> a succession certificate does not deal with land or buildings. It covers only debts and securities.</li>
</ul>
<h2>How a succession certificate is obtained</h2>
<ol>
<li><strong>Petition the District Judge</strong> with jurisdiction under Section 371, stating the time of death, the ordinary residence, the family or near relatives, the petitioner's right, that no bar under Section 370 applies, and the debts and securities claimed (Section 372).</li>
<li><strong>Pay court fee</strong> on the value of the debts and securities under the State court-fees law.</li>
<li><strong>Notice and hearing:</strong> the Judge fixes a hearing, issues notice as the Judge thinks fit, and decides the right summarily (Section 373).</li>
<li><strong>Give security</strong> if the Judge requires it (Section 375), and collect the certificate.</li>
</ol>
<h2>Time limits</h2>
<ul>
<li><strong>Part X fixes no period</strong> for applying for a succession certificate. Whether Article 137 of the Limitation Act, 1963 applies, and from when, is not settled in all High Courts; check the latest position in your High Court.</li>
<li><strong>The debt itself must still be recoverable:</strong> the limitation for suing on the debt is not extended by applying for the certificate.</li>
</ul>
<h2>Probate and letters of administration, briefly</h2>
<p>Probate (to an executor named in a will) and letters of administration (to an administrator) are granted under Part IX and cover the whole estate. A succession certificate cannot be granted for a debt or security where Section 212 or 213 requires probate or letters of administration (Section 370).</p>
<h2>Rules to remember</h2>
<ul>
<li><strong>Debts and securities only,</strong> not immovable property (Section 370).</li>
<li><strong>The District Judge grants it</strong> (Sections 371 and 372).</li>
<li><strong>A legal heir certificate is a State administrative document,</strong> with no central statute behind it.</li>
<li><strong>A debtor who pays the certificate holder in good faith is protected</strong> (Section 381).</li>
</ul>
<p>See the <a href="/succession-certificate-format">succession certificate format</a> and the <a href="/probate-petition-format">probate petition format</a>.</p>`,
    faq: [
      { q: 'Who grants a succession certificate?', a: 'The District Judge within whose jurisdiction the deceased ordinarily resided at the time of death, or, if there was no fixed residence, where any part of the property is found (Section 371, Indian Succession Act, 1925).' },
      { q: 'Is a legal heir certificate the same as a succession certificate?', a: 'No. A legal heir certificate is issued by State revenue authorities under executive orders and only identifies the heirs. A succession certificate is a court grant under Part X of the Indian Succession Act, 1925 for collecting debts and securities.' },
      { q: 'Does a succession certificate cover land or a house?', a: 'No. Under Section 370 of the Indian Succession Act, 1925 it is granted for debts and securities of the deceased, such as deposits, shares and debentures, not immovable property.' },
    ],
    sources: [
      { label: 'Indian Succession Act, 1925: Sections 212, 213, 214 and 370 to 390 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2385' },
      { label: 'Limitation Act, 1963: Article 137 of the Schedule (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
    ],
    checkedAgainst: 'the Indian Succession Act, 1925 (Sections 212, 213, 214, 370 to 390) and the Limitation Act, 1963 (Article 137)',
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'bailable-vs-non-bailable-offence',
    kind: 'guide',
    nav: null,
    crumb: 'Bailable vs non-bailable',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Bailable vs Non-Bailable Offence: BNSS 478, 480 | DifAi',
    description:
      'For a bailable offence, bail is a right under Section 478 BNSS; for a non-bailable one it is discretion under Section 480. How to check the First Schedule.',
    h1: 'Bailable and non-bailable offences: the difference',
    answer:
      'Under Section 2(1)(c) of the BNSS (old CrPC Section 2(a)), a bailable offence is one shown as bailable in the First Schedule or made bailable by any other law; every other offence is non-bailable. For a bailable offence, bail is a right under Section 478 (old 436). For a non-bailable offence, bail is at the court\'s discretion under Section 480 (old 437) or 483.',
    body: `
<h2>The difference at a glance (BNSS, 2023)</h2>
<table>
<tr><th>Point</th><th>Bailable offence</th><th>Non-bailable offence</th></tr>
<tr><td>Definition</td><td>Section 2(1)(c): shown as bailable in the First Schedule, or made bailable by any other law for the time being in force</td><td>Section 2(1)(c): any offence other than a bailable offence</td></tr>
<tr><td>Bail</td><td>A right. A person who is prepared to give bail "shall be released on bail" (Section 478(1))</td><td>Discretion. The person "may be released on bail" (Section 480(1)), subject to the bars in that section</td></tr>
<tr><td>Who releases</td><td>The officer in charge of the police station, or the court before which the person appears or is brought</td><td>The officer in charge or a court other than the High Court or Court of Session (Section 480); the Sessions Court or High Court (Section 483)</td></tr>
<tr><td>Surety</td><td>The officer or court may release on a bond without surety, and must do so for an indigent person (Section 478(1), first proviso)</td><td>As the court directs</td></tr>
<tr><td>Conditions</td><td>Only the terms of the bond or bail bond</td><td>Mandatory conditions under Section 480(3) for offences punishable with 7 years or more, or under Chapters VI, VII or XVII of the BNS; the court may add others</td></tr>
<tr><td>When bail can be refused</td><td>Only where the person earlier failed to keep the time and place of attendance in the bond, in the same case (Section 478(2))</td><td>A Magistrate cannot grant it where there are reasonable grounds to believe the offence is punishable with death or life imprisonment, or for certain repeat offenders, unless the accused is a child, a woman, or sick or infirm (Section 480(1))</td></tr>
<tr><td>Old CrPC sections</td><td>2(a) and 436</td><td>2(a), 437 and 439</td></tr>
</table>
<h2>How to check whether an offence is bailable</h2>
<ul>
<li><strong>First Schedule, Part I:</strong> each BNS offence has its own entry, with separate columns for punishment, cognizable or non-cognizable, bailable or non-bailable, and the court that tries it.</li>
<li><strong>First Schedule, Part II:</strong> for offences under other laws. Punishable with imprisonment for less than three years or with fine only: bailable. Three years or more, life imprisonment or death: non-bailable.</li>
<li><strong>The special law first:</strong> if the other Act itself says whether an offence is bailable, that governs (Section 2(1)(c)).</li>
</ul>
<table>
<tr><th>Example (BNS, 2023)</th><th>Cognizable?</th><th>Bailable?</th></tr>
<tr><td>Murder (Section 103)</td><td>Cognizable</td><td>Non-bailable</td></tr>
<tr><td>Rash driving or riding on a public way (Section 281)</td><td>Cognizable</td><td>Bailable</td></tr>
<tr><td>Voluntarily causing hurt (Section 115(2))</td><td>Non-cognizable</td><td>Bailable</td></tr>
</table>
<h2>Getting bail for a bailable offence in practice</h2>
<ol>
<li><strong>Check every section in the FIR or complaint.</strong> Section 478 applies only to a person who is not accused of a non-bailable offence. If even one section is non-bailable, the application goes under Section 480 or 483.</li>
<li><strong>Offer bail at the police station.</strong> If the person is arrested or detained without warrant, the officer in charge must release them once they are prepared to give bail (Section 478(1)).</li>
<li><strong>Apply in court if produced.</strong> The court must release the person on bail at any stage of the proceeding.</li>
<li><strong>Ask for release on a bond if the person cannot find a surety.</strong> If they cannot give a bail bond within a week of arrest, the officer or court may presume they are indigent (Explanation to Section 478(1)).</li>
<li><strong>For a non-bailable offence,</strong> draft a full application with the grounds from the <a href="/bail-application-format">bail application format</a>.</li>
</ol>
<h2>Time limits that apply</h2>
<ul>
<li><strong>No limitation period:</strong> bail may be sought at any time while in police custody or at any stage of the proceeding (Section 478(1)).</li>
<li><strong>One week:</strong> inability to give a bail bond within a week of arrest is a sufficient ground to presume indigence (Explanation to Section 478(1)).</li>
<li><strong>60 days:</strong> in a case triable by a Magistrate, if the case of a person accused of a non-bailable offence is not concluded within 60 days from the first date fixed for evidence, an accused in custody for the whole period shall be released on bail, unless the Magistrate records reasons otherwise (Section 480(6)).</li>
<li><strong>Half the maximum sentence:</strong> an undertrial detained for half the maximum term (one-third for a first-time offender) is released under Section 479 (old 436A), subject to its exceptions.</li>
</ul>
<h2>Rules to remember</h2>
<ul>
<li><strong>Bailable is not the same as non-cognizable.</strong> They are separate columns in the First Schedule. Rash driving is cognizable but bailable.</li>
<li><strong>Non-bailable does not mean no bail.</strong> It means bail is at the court\'s discretion, not a right.</li>
<li><strong>Anticipatory bail is only for non-bailable offences</strong> (Section 482(1)). For a bailable offence, bail is available on arrest as of right.</li>
<li><strong>Breaking bond terms has a cost.</strong> The court may refuse bail later in the same case, and may still recover the penalty under Section 491 (Section 478(2)).</li>
<li><strong>Special Acts can change the position.</strong> Check the special statute for its own bail rules before filing.</li>
</ul>
<p>For bail stages and courts, see <a href="/bail-vs-anticipatory-bail">bail vs anticipatory bail</a>; for the other First Schedule column, see <a href="/cognizable-vs-non-cognizable-offence">cognizable vs non-cognizable offence</a>.</p>`,
    faq: [
      { q: 'What is the difference between a bailable and a non-bailable offence?', a: 'For a bailable offence, the accused has a right to be released on bail under Section 478 BNSS. For a non-bailable offence, bail is at the discretion of the court under Section 480 or 483 BNSS. The First Schedule shows which applies.' },
      { q: 'Can bail be refused for a bailable offence?', a: 'As a rule, no. Under Section 478(2) BNSS the court may refuse bail only where the person earlier failed to keep the time and place of attendance in the bond in the same case.' },
      { q: 'Is a bailable offence always non-cognizable?', a: 'No. Bailability and cognizability are separate columns in the First Schedule to the BNSS. For example, rash driving under Section 281 BNS is cognizable but bailable.' },
    ],
    sources: [
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023: Sections 2(1)(c), 478 to 483, 491 and the First Schedule (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
      { label: 'Bharatiya Nyaya Sanhita, 2023: Sections 103, 115 and 281 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20062' },
    ],
    checkedAgainst: 'the Bharatiya Nagarik Suraksha Sanhita, 2023 (Sections 2, 478 to 483 and the First Schedule) and the Bharatiya Nyaya Sanhita, 2023',
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'section-482-crpc-section-528-bnss',
    kind: 'guide',
    nav: null,
    crumb: 'Section 528 BNSS (old 482)',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Section 528 BNSS (Old 482 CrPC): Inherent Powers | DifAi',
    description:
      "Section 528 BNSS keeps the High Court's inherent powers under old Section 482 CrPC: to give effect to orders, prevent abuse of process, secure justice.",
    h1: 'Section 528 BNSS: the old Section 482 CrPC',
    answer:
      'Section 528 of the Bharatiya Nagarik Suraksha Sanhita, 2023 replaces Section 482 CrPC. It saves the inherent powers of the High Court to make orders needed to give effect to any order under the Sanhita, to prevent abuse of the process of any court, or otherwise to secure the ends of justice. It is the usual basis of a petition to quash an FIR or criminal proceedings.',
    body: `
<h2>Section 528 BNSS and Section 482 CrPC compared</h2>
<table>
<tr><th>Point</th><th>Section 482 CrPC</th><th>Section 528 BNSS</th></tr>
<tr><td>Heading</td><td>Saving of inherent powers of High Court</td><td>Saving of inherent powers of High Court</td></tr>
<tr><td>Opening words</td><td>Nothing in this Code shall be deemed to limit or affect the inherent powers of the High Court</td><td>The same, with "this Sanhita" in place of "this Code"</td></tr>
<tr><td>Purpose 1</td><td>To make orders needed to give effect to any order under the Code</td><td>To make orders needed to give effect to any order under the Sanhita</td></tr>
<tr><td>Purpose 2</td><td>To prevent abuse of the process of any Court</td><td>Same</td></tr>
<tr><td>Purpose 3</td><td>Otherwise to secure the ends of justice</td><td>Same</td></tr>
<tr><td>Which court</td><td>High Court only</td><td>High Court only</td></tr>
<tr><td>In force</td><td>Until 30 June 2024</td><td>From 1 July 2024</td></tr>
</table>
<h2>The three purposes</h2>
<ul>
<li><strong>To give effect to an order under the Sanhita:</strong> where an order already passed needs a further direction before it can work.</li>
<li><strong>To prevent abuse of the process of any court:</strong> where a criminal process is being used for a purpose it was not meant for, such as pressing a purely civil dispute or harassing the accused.</li>
<li><strong>Otherwise to secure the ends of justice:</strong> the residual purpose, for a case the specific provisions do not cover.</li>
</ul>
<p>The section confers no new power. It says that nothing in the Sanhita limits or affects the High Court\'s inherent powers, which exist apart from the statute.</p>
<h2>When it is used</h2>
<ul>
<li>To quash an FIR, so that the investigation stops.</li>
<li>To quash a charge sheet (police report), a private complaint, or a summoning order.</li>
<li>To quash criminal proceedings pending before a Magistrate or Sessions Court.</li>
<li>To stay the investigation or the proceedings while the petition is pending, through a separate stay petition.</li>
<li>Where the parties have settled, courts have quashed proceedings in some cases even for offences that cannot be compounded. Check the latest Supreme Court position, especially for serious offences.</li>
</ul>
<p><strong>Article 226 alternative:</strong> the High Court\'s writ jurisdiction under Article 226 of the Constitution can also be invoked against an FIR, and some petitions invoke both.</p>
<h2>Filing a quash petition in practice</h2>
<ol>
<li><strong>Identify what is to be quashed:</strong> the FIR number, police station and sections, or the case number and court.</li>
<li><strong>Check the other remedies first:</strong> compounding under Section 359 BNSS (old 320) for a compoundable offence, or revision under Sections 438 and 442 (old 397 and 401) against an order. Explain in the petition why the inherent power is needed.</li>
<li><strong>Draft the petition:</strong> cause title under Section 528 BNSS, facts, lettered grounds, prayer and a supporting affidavit, with a stay petition if needed.</li>
<li><strong>Annex the record:</strong> the FIR, the charge sheet or complaint, and the order challenged.</li>
<li><strong>Make the right parties respondents:</strong> the State, through the police station or Public Prosecutor, and the complainant, as your High Court\'s rules require.</li>
</ol>
<h2>Time limits</h2>
<ul>
<li><strong>No period of limitation is prescribed</strong> for a petition under Section 528 BNSS. Explain any delay in the petition, because the High Court can weigh it.</li>
<li><strong>Criminal revision:</strong> 90 days from the order under Article 131 of the Schedule to the Limitation Act, 1963.</li>
</ul>
<h2>Rules to remember</h2>
<ul>
<li><strong>Section 482 BNSS is now anticipatory bail.</strong> Cite the inherent power as "Section 528 BNSS (old Section 482 CrPC)".</li>
<li><strong>Only the High Court has this power.</strong> A Sessions Court or Magistrate cannot act under Section 528.</li>
<li><strong>Disclose any earlier petition</strong> on the same FIR or proceeding, and its result.</li>
<li><strong>Old rulings still help.</strong> Section 528 repeats Section 482 almost word for word, so check the heading of any old precedent and cite both numbers.</li>
</ul>
<p>Draft from the <a href="/quash-petition-format">quash petition format</a>; if your client fears arrest, see the <a href="/anticipatory-bail-format">anticipatory bail format</a>.</p>`,
    faq: [
      { q: 'What is Section 482 CrPC in BNSS?', a: 'Section 528 BNSS. It saves the inherent powers of the High Court in almost the same words. Section 482 BNSS now deals with anticipatory bail.' },
      { q: 'Can a Sessions Court exercise power under Section 528 BNSS?', a: 'No. Section 528 saves the inherent powers of the High Court only. A Sessions Court can be approached in revision under Section 438 BNSS (old 397 CrPC).' },
      { q: 'Is there a time limit to file a quash petition?', a: 'No period of limitation is prescribed for a petition under Section 528 BNSS. Delay should still be explained, because the High Court can take it into account.' },
    ],
    sources: [
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023: Sections 359, 438, 442, 482 and 528 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
      { label: 'Limitation Act, 1963: Schedule, Article 131 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
      { label: 'Constitution of India: Article 226 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/15240' },
    ],
    checkedAgainst: 'the Bharatiya Nagarik Suraksha Sanhita, 2023 (Section 528), the Code of Criminal Procedure, 1973 (Section 482) and the Limitation Act, 1963',
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'maintenance-under-section-144-bnss',
    kind: 'guide',
    nav: null,
    crumb: 'Maintenance under 144 BNSS',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Maintenance under Section 144 BNSS (Old 125 CrPC) | DifAi',
    description:
      'Section 144 BNSS: who can claim maintenance, conditions, interim relief within 60 days, where to file under Section 145, recovering arrears in one year.',
    h1: 'Maintenance under Section 144 BNSS',
    answer:
      'Under Section 144 of the BNSS (old Section 125 CrPC), a Magistrate of the first class may order a person with sufficient means who neglects or refuses to maintain his wife, child or parent, unable to maintain themselves, to pay a monthly allowance. Interim maintenance can be ordered while the case is pending, and should be decided, as far as possible, within 60 days of notice.',
    body: `
<h2>Section 144 BNSS at a glance</h2>
<table>
<tr><th>Provision</th><th>What it says</th><th>Old CrPC</th></tr>
<tr><td>144(1)(a)</td><td>Wife, unable to maintain herself. "Wife" includes a woman divorced by or from her husband who has not remarried (Explanation).</td><td>125(1)(a)</td></tr>
<tr><td>144(1)(b)</td><td>Legitimate or illegitimate child, married or not, unable to maintain itself.</td><td>125(1)(b), which said "minor child"</td></tr>
<tr><td>144(1)(c)</td><td>Legitimate or illegitimate child, not a married daughter, who has attained majority and is unable to maintain itself because of a physical or mental abnormality or injury.</td><td>125(1)(c)</td></tr>
<tr><td>144(1)(d)</td><td>Father or mother, unable to maintain himself or herself.</td><td>125(1)(d)</td></tr>
<tr><td>144(1), first proviso</td><td>The father of a female child may be ordered to pay until she attains majority, if her husband, if married, lacks sufficient means.</td><td>125(1), first proviso</td></tr>
<tr><td>144(1), second and third provisos</td><td>Interim maintenance and the expenses of the proceeding while the case is pending; the application to be disposed of, as far as possible, within 60 days of service of notice.</td><td>125(1), second and third provisos</td></tr>
<tr><td>144(2)</td><td>Payable from the date of the order or, if the Magistrate so orders, from the date of the application.</td><td>125(2)</td></tr>
<tr><td>144(3)</td><td>On default without sufficient cause, a warrant to levy the amount as a fine, and imprisonment up to one month for each month unpaid, or until payment.</td><td>125(3)</td></tr>
<tr><td>144(4), (5)</td><td>No allowance to a wife living in adultery, refusing without sufficient reason to live with her husband, or living separately by mutual consent; on proof, the order is cancelled.</td><td>125(4), (5)</td></tr>
<tr><td>145</td><td>Where to file, and how evidence is taken.</td><td>126</td></tr>
</table>
<h2>What must be shown</h2>
<ul>
<li><strong>The relationship:</strong> wife, child, father or mother of the respondent.</li>
<li><strong>Sufficient means:</strong> the respondent can pay.</li>
<li><strong>Neglect or refusal:</strong> the respondent has neglected or refused to maintain the claimant.</li>
<li><strong>Inability:</strong> the claimant cannot maintain himself, herself or itself.</li>
</ul>
<h2>Where to file: Section 145 and the Family Court</h2>
<ul>
<li><strong>Venue (Section 145(1)):</strong> in any district where the respondent is, where he or his wife resides, or where he last resided with his wife (or with the mother of an illegitimate child).</li>
<li><strong>Forum:</strong> a Magistrate of the first class. Where a Family Court is set up, it hears these cases instead, under Section 7(2)(a) of the Family Courts Act, 1984.</li>
<li><strong>Evidence (Section 145(2)):</strong> taken in the respondent\'s presence or that of his pleader. If he wilfully avoids service or neglects to attend, the case may be heard ex parte.</li>
</ul>
<h2>How it works in practice</h2>
<ol>
<li><strong>File the petition</strong> with the relationship, neglect, the respondent\'s means, the claimant\'s needs and the amount, plus the affidavit of assets and liabilities in the format the Supreme Court has prescribed.</li>
<li><strong>Ask for interim maintenance</strong> and expenses, in the petition or a separate application.</li>
<li><strong>Serve notice.</strong> The 60-day period for the interim application runs from service of notice on the respondent.</li>
<li><strong>Lead evidence</strong> on means and needs. Ask for the allowance from the date of the application, not only the date of the order.</li>
<li><strong>Enforce on default</strong> under Section 144(3); the order can be enforced by any Magistrate where the respondent is (Section 147, old 128).</li>
</ol>
<h2>Time limits</h2>
<ul>
<li><strong>Filing:</strong> Section 144 sets no period for filing the petition.</li>
<li><strong>Interim maintenance:</strong> decided, as far as possible, within 60 days of service of notice (third proviso to Section 144(1)).</li>
<li><strong>Arrears:</strong> no warrant can issue for any amount unless an application to levy it is made within one year from the date it became due (first proviso to Section 144(3)).</li>
</ul>
<h2>Rules to remember</h2>
<ul>
<li><strong>Apply for arrears every year.</strong> Amounts more than a year old cannot be recovered by warrant under Section 144(3).</li>
<li><strong>An offer to maintain is not always enough.</strong> If the husband marries another woman or keeps a mistress, that is a just ground for the wife to refuse to live with him (Explanation to Section 144(3)).</li>
<li><strong>Clause (b) no longer says "minor".</strong> Check how your High Court reads it before claiming for an adult child outside clause (c).</li>
<li><strong>The amount can change.</strong> Apply for alteration under Section 146 (old 127) on a change in circumstances.</li>
<li><strong>Alternatives:</strong> a Hindu claimant may also sue under the Hindu Adoptions and Maintenance Act, 1956, and in a pending case under the Hindu Marriage Act, 1955 either spouse may seek maintenance under Section 24 of that Act.</li>
</ul>
<p>Draft from the <a href="/maintenance-petition-format">maintenance petition format</a>; if divorce is also in issue, see the <a href="/divorce-petition-format">divorce petition format</a>.</p>`,
    faq: [
      { q: 'Who can claim maintenance under Section 144 BNSS?', a: 'A wife (including a divorced wife who has not remarried), a child unable to maintain itself, an adult child unable to do so because of a physical or mental abnormality or injury (not a married daughter), and a father or mother, each unable to maintain themselves.' },
      { q: 'Is there a time limit to recover unpaid maintenance?', a: 'Yes. Under the first proviso to Section 144(3) BNSS, no warrant can be issued for an amount unless an application to levy it is made within one year from the date it became due.' },
      { q: 'Where can a Section 144 BNSS petition be filed?', a: 'Under Section 145(1), in any district where the respondent is, where he or his wife resides, or where he last resided with his wife or the mother of the illegitimate child. A Family Court hears it where one exists.' },
    ],
    sources: [
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023: Sections 144 to 147 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
      { label: 'Family Courts Act, 1984: Section 7 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1844' },
      { label: 'Hindu Marriage Act, 1955: Section 24 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1560' },
    ],
    checkedAgainst: 'the Bharatiya Nagarik Suraksha Sanhita, 2023 (Sections 144 to 147), the Code of Criminal Procedure, 1973 (Sections 125 to 128) and the Family Courts Act, 1984',
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'mutual-consent-divorce-section-13b',
    kind: 'guide',
    nav: null,
    crumb: 'Mutual consent divorce (13B)',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Mutual Consent Divorce under Section 13B HMA | DifAi',
    description:
      'Section 13B HMA: one year living apart, a joint first motion, the second motion 6 to 18 months later, and the Family Court. Steps, time limits and appeal.',
    h1: 'Mutual consent divorce under Section 13B',
    answer:
      'Under Section 13B of the Hindu Marriage Act, 1955, both spouses jointly petition for divorce on the grounds that they have lived separately for one year or more, cannot live together, and have agreed that the marriage should be dissolved. The second motion is made not earlier than six months and not later than eighteen months after the petition is presented. A Family Court hears it where one exists.',
    body: `
<h2>Section 13B at a glance</h2>
<table>
<tr><th>Stage</th><th>Provision</th><th>What the law requires</th></tr>
<tr><td>Who files</td><td>13B(1)</td><td>Both parties to the marriage, together, in one petition</td></tr>
<tr><td>Grounds</td><td>13B(1)</td><td>They have been living separately for a period of one year or more, they have not been able to live together, and they have mutually agreed that the marriage should be dissolved</td></tr>
<tr><td>Court</td><td>13B(1), Section 19 HMA; Sections 7 and 8 Family Courts Act</td><td>The district court with jurisdiction under Section 19; where a Family Court is established for the area, only the Family Court</td></tr>
<tr><td>First motion</td><td>13B(1)</td><td>Presentation of the joint petition</td></tr>
<tr><td>Second motion</td><td>13B(2)</td><td>A motion by both parties, not earlier than six months and not later than eighteen months after the petition was presented, if it has not been withdrawn in the meantime</td></tr>
<tr><td>Decree</td><td>13B(2)</td><td>After hearing the parties and making such inquiry as it thinks fit, if satisfied that the marriage was solemnised and the averments are true, the court passes a decree dissolving the marriage from the date of the decree</td></tr>
<tr><td>Appeal</td><td>Section 19(2) Family Courts Act</td><td>No appeal lies from a decree or order of a Family Court passed with the consent of the parties</td></tr>
</table>
<h2>How it works in practice</h2>
<ol>
<li><strong>Settle the terms first.</strong> Permanent alimony, custody and access, stridhan and other property, and the withdrawal of any pending cases. Record them in writing.</li>
<li><strong>File the joint petition</strong> before the court with jurisdiction under Section 19 HMA, for example where the marriage was solemnised or where the parties last resided together. Attach the affidavits of both parties and proof of the marriage.</li>
<li><strong>Attend the first motion.</strong> The Family Court is bound to make efforts for a settlement (Section 9, Family Courts Act), so expect counselling or conciliation.</li>
<li><strong>Wait at least six months</strong> from the date the petition was presented.</li>
<li><strong>Move the second motion jointly</strong> within the six-to-eighteen-month window. Both parties must still consent.</li>
<li><strong>Obtain the decree</strong> and a certified copy. The marriage is dissolved from the date of the decree.</li>
</ol>
<h2>Time limits</h2>
<ul>
<li><strong>One year apart:</strong> the parties must have lived separately for one year or more before the petition is presented (Section 13B(1)).</li>
<li><strong>Six to eighteen months:</strong> the second motion is made not earlier than six months and not later than eighteen months after the petition was presented (Section 13B(2)).</li>
<li><strong>Waiver of the six months:</strong> courts have allowed the six-month period to be waived in some cases. Check the latest Supreme Court position before asking for it.</li>
<li><strong>Appeal:</strong> an appeal from a Family Court lies within 30 days (Section 19(3), Family Courts Act), but none lies from a decree passed with the consent of the parties (Section 19(2)).</li>
</ul>
<h2>Rules to remember</h2>
<ul>
<li><strong>Consent must last to the end.</strong> The second motion is a motion of both parties, and the petition must not have been withdrawn in the meantime.</li>
<li><strong>Miss the eighteen months and the joint motion window closes.</strong> Diary the six-month and eighteen-month dates on the day the petition is filed.</li>
<li><strong>Put every term in the petition or the settlement.</strong> The decree is the end of the matter, and no appeal lies from a consent decree.</li>
<li><strong>Section 13B is for marriages under the Hindu Marriage Act.</strong> Marriages under the Special Marriage Act, 1954 have a similar route in Section 28 of that Act.</li>
</ul>
<p>Draft both motions from the <a href="/divorce-petition-format">divorce petition format</a>; for a maintenance claim, see the <a href="/maintenance-petition-format">maintenance petition format</a>.</p>`,
    faq: [
      { q: 'How long must spouses live apart before filing for mutual consent divorce?', a: 'One year or more before the joint petition is presented, under Section 13B(1) of the Hindu Marriage Act, 1955. They must also show they cannot live together and have agreed to dissolve the marriage.' },
      { q: 'When can the second motion be filed?', a: 'Not earlier than six months and not later than eighteen months after the date the joint petition was presented, under Section 13B(2), provided the petition has not been withdrawn.' },
      { q: 'Can the six-month waiting period be waived?', a: 'Courts have allowed it to be waived in some cases. The position depends on the facts and on Supreme Court rulings, so check the latest Supreme Court position before applying.' },
    ],
    sources: [
      { label: 'Hindu Marriage Act, 1955: Sections 13B and 19 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1560' },
      { label: 'Family Courts Act, 1984: Sections 7, 8, 9 and 19 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1844' },
    ],
    checkedAgainst: 'the Hindu Marriage Act, 1955 (Sections 13B and 19) and the Family Courts Act, 1984 (Sections 7 to 9 and 19)',
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'consumer-commission-pecuniary-jurisdiction',
    kind: 'guide',
    nav: null,
    crumb: 'Consumer pecuniary limits',
    updated: '2026-11-30',
    published: '2026-11-30',
    title: 'Consumer Commission Pecuniary Jurisdiction | DifAi',
    description:
      'District Commission up to Rs 50 lakh, State above Rs 50 lakh to Rs 2 crore, National above Rs 2 crore, on consideration paid. Venue, limitation, appeals.',
    h1: 'Pecuniary jurisdiction of consumer commissions',
    answer:
      'Under Sections 34, 47 and 58 of the Consumer Protection Act, 2019, read with the Consumer Protection (Jurisdiction of the District Commission, the State Commission and the National Commission) Rules, 2021, the District Commission hears complaints where the consideration paid is up to Rs 50 lakh, the State Commission above Rs 50 lakh up to Rs 2 crore, and the National Commission above Rs 2 crore.',
    body: `
<h2>Which commission hears the complaint</h2>
<table>
<tr><th>Commission</th><th>Value of goods or services paid as consideration (2021 Rules)</th><th>Section</th><th>Limit in the Act as enacted</th><th>First appeal</th></tr>
<tr><td>District Commission</td><td>Up to Rs 50 lakh</td><td>34(1)</td><td>Up to Rs 1 crore</td><td>State Commission, within 45 days (Section 41)</td></tr>
<tr><td>State Commission</td><td>Above Rs 50 lakh, up to Rs 2 crore</td><td>47(1)(a)(i)</td><td>Above Rs 1 crore, up to Rs 10 crore</td><td>National Commission, within 30 days (Section 51(1))</td></tr>
<tr><td>National Commission</td><td>Above Rs 2 crore</td><td>58(1)(a)(i)</td><td>Above Rs 10 crore</td><td>Supreme Court, within 30 days (Section 67)</td></tr>
</table>
<p>The Act lets the Central Government prescribe other values, and the 2021 Rules, notified in December 2021, did so. The test is the value paid as consideration, not the compensation claimed.</p>
<h2>Territorial jurisdiction: Section 34(2)</h2>
<p>A complaint before the District Commission can be filed where:</p>
<ul>
<li>the opposite party, or each of them, ordinarily resides, carries on business, has a branch office or personally works for gain (Section 34(2)(a));</li>
<li>the cause of action arises, wholly or in part (Section 34(2)(c)); or</li>
<li>the complainant resides or personally works for gain (Section 34(2)(d)).</li>
</ul>
<h2>Choosing the forum in practice</h2>
<ol>
<li><strong>Find the consideration paid.</strong> Take the price actually paid for the goods or services, from the invoice, receipts or bank record.</li>
<li><strong>Match it to the table.</strong> Up to Rs 50 lakh goes to the District Commission, above Rs 50 lakh up to Rs 2 crore to the State Commission, above Rs 2 crore to the National Commission.</li>
<li><strong>Choose the place.</strong> Under Section 34(2)(d), the complainant can file where they reside or personally work for gain.</li>
<li><strong>Check limitation.</strong> Count two years from the date the cause of action arose, and attach a delay condonation application if it is late.</li>
<li><strong>Plead both kinds of jurisdiction</strong> in the complaint: the amount paid, and the basis for the place.</li>
</ol>
<h2>Limitation and appeal periods</h2>
<table>
<tr><th>Step</th><th>Section</th><th>Period</th><th>Condition</th></tr>
<tr><td>Complaint</td><td>69(1), (2)</td><td>2 years from the date the cause of action arose</td><td>Later complaint admitted only on sufficient cause, with reasons recorded</td></tr>
<tr><td>Appeal, District to State Commission</td><td>41</td><td>45 days from the date of the order</td><td>Delay condonable on sufficient cause; an appellant ordered to pay must deposit 50% of that amount; no appeal from an order on a mediation settlement under Section 81(1)</td></tr>
<tr><td>Appeal, State to National Commission (original complaints)</td><td>51(1)</td><td>30 days from the date of the order</td><td>Delay condonable on sufficient cause; 50% deposit of the amount ordered</td></tr>
<tr><td>Appeal, National Commission to Supreme Court (original complaints)</td><td>67</td><td>30 days from the date of the order</td><td>Delay condonable on sufficient cause; 50% deposit of the amount ordered</td></tr>
</table>
<h2>Rules to remember</h2>
<ul>
<li><strong>Consideration paid, not compensation claimed,</strong> decides the commission. A large claim for a small purchase stays with the District Commission.</li>
<li><strong>The limits can change again.</strong> They are set by rules, not by the Act itself. Check for any later notification before filing.</li>
<li><strong>The complainant\'s own residence is a valid venue</strong> under Section 34(2)(d) of the 2019 Act.</li>
<li><strong>A further appeal is narrow.</strong> A State Commission order passed in appeal can go to the National Commission only if the case involves a substantial question of law (Section 51(2)).</li>
<li><strong>Budget for the pre-deposit.</strong> An appeal by a party ordered to pay is not entertained without depositing 50% of the amount.</li>
<li><strong>A buyer for a commercial purpose is not a consumer</strong> under Section 2(7), unless the goods or services are used only to earn a livelihood by self-employment.</li>
</ul>
<p>Draft the complaint from the <a href="/consumer-complaint-format">consumer complaint format</a> and check the two-year deadline with the <a href="/limitation-calculator">limitation calculator</a>.</p>`,
    faq: [
      { q: 'What is the pecuniary jurisdiction of the District Consumer Commission?', a: 'Complaints where the value of goods or services paid as consideration does not exceed Rs 50 lakh, under Section 34(1) of the Consumer Protection Act, 2019 read with the 2021 jurisdiction rules.' },
      { q: 'Is consumer commission jurisdiction based on the compensation claimed?', a: 'No. Under the Consumer Protection Act, 2019, pecuniary jurisdiction depends on the value of the goods or services paid as consideration, not on the compensation claimed.' },
      { q: 'What is the time limit to appeal a District Commission order?', a: 'Forty-five days from the date of the order, to the State Commission under Section 41. A party ordered to pay must first deposit 50% of the amount. Delay can be condoned on sufficient cause.' },
    ],
    sources: [
      { label: 'Consumer Protection Act, 2019: Sections 2(7), 34, 41, 47, 51, 58, 67 and 69, and the Consumer Protection (Jurisdiction of the District Commission, the State Commission and the National Commission) Rules, 2021 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/15256' },
    ],
    checkedAgainst: 'the Consumer Protection Act, 2019 (Sections 34, 41, 47, 51, 58, 67 and 69) and the Consumer Protection (Jurisdiction of the District Commission, the State Commission and the National Commission) Rules, 2021',
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'order-7-rule-11-rejection-of-plaint',
    kind: 'guide',
    nav: null,
    crumb: 'Rejection of plaint',
    updated: '2026-12-01',
    published: '2026-12-01',
    title: 'Order VII Rule 11 CPC: Rejection of Plaint | DifAi',
    description:
      'Rejection of plaint under Order VII Rule 11 CPC: the six grounds, only the plaint is read, a fresh plaint is not barred, and an appeal as a deemed decree.',
    h1: 'Rejection of plaint under Order VII Rule 11 CPC',
    answer:
      'Under Order VII Rule 11 of the Code of Civil Procedure, 1908, the court must reject a plaint that discloses no cause of action, is undervalued or insufficiently stamped and not corrected in time, appears barred by law from its own statements, is not filed in duplicate, or fails Rule 9. Rejection is a deemed decree under Section 2(2), so an appeal lies, and Rule 13 allows a fresh plaint.',
    body: `
<h2>The grounds in Order VII Rule 11 (CPC, 1908)</h2>
<table>
<tr><th>Clause</th><th>The plaint is rejected where</th></tr>
<tr><td>11(a)</td><td>It does not disclose a cause of action.</td></tr>
<tr><td>11(b)</td><td>The relief claimed is undervalued, and the plaintiff, required by the court to correct the valuation within a time fixed by the court, fails to do so.</td></tr>
<tr><td>11(c)</td><td>The relief is properly valued but the plaint is written on paper insufficiently stamped, and the plaintiff, required by the court to supply the stamp-paper within a time fixed by the court, fails to do so.</td></tr>
<tr><td>11(d)</td><td>The suit appears from the statement in the plaint to be barred by any law.</td></tr>
<tr><td>11(e)</td><td>It is not filed in duplicate.</td></tr>
<tr><td>11(f)</td><td>The plaintiff fails to comply with Rule 9 (copies of the plaint and the fee for service of summons on the defendants).</td></tr>
</table>
<p><strong>Proviso:</strong> the time fixed for correcting the valuation or supplying stamp-paper is not extended unless the court, for reasons recorded, is satisfied that a cause of an exceptional nature prevented the plaintiff and that refusing more time would cause grave injustice.</p>
<h2>How the court decides</h2>
<ul>
<li><strong>Only the plaint and its documents.</strong> The court reads the averments in the plaint and the documents filed with it, taken as true. The written statement and the defendant's version are not looked at.</li>
<li><strong>At any stage.</strong> The court may reject the plaint on its own or on the defendant's application, at any stage of the suit. The defendant need not file a written statement first.</li>
<li><strong>Clever drafting does not save it.</strong> Where an illusory cause of action is created by drafting, the court looks at the substance of the plaint read as a whole.</li>
<li><strong>Rule 12:</strong> where a plaint is rejected, the court records an order to that effect with its reasons.</li>
<li><strong>Rule 13:</strong> rejection on any of these grounds does not, of its own force, bar the plaintiff from presenting a fresh plaint on the same cause of action.</li>
</ul>
<h2>Rejection and return of plaint</h2>
<table>
<tr><th>Point</th><th>Rejection (Order VII Rule 11)</th><th>Return (Order VII Rule 10)</th></tr>
<tr><td>Why</td><td>One of the grounds in clauses (a) to (f)</td><td>The suit should have been instituted in another court, for want of jurisdiction</td></tr>
<tr><td>Result</td><td>The suit ends in that court. A fresh plaint may be filed (Rule 13).</td><td>The plaint is endorsed and handed back to be presented in the proper court.</td></tr>
<tr><td>Nature of the order</td><td>A deemed decree under Section 2(2)</td><td>An order</td></tr>
<tr><td>Remedy</td><td>First appeal under Section 96</td><td>Appeal under Order XLIII Rule 1(a)</td></tr>
</table>
<h2>How it works in practice</h2>
<ol>
<li><strong>For the defendant:</strong> file an application under Order VII Rule 11 naming the clause relied on, and point only to the plaint and its documents. Do not argue your own defence.</li>
<li><strong>For clause (d):</strong> show the bar, such as limitation or a statutory bar, from the plaint itself, including the dates the plaintiff has pleaded.</li>
<li><strong>For clauses (b) and (c):</strong> the court must first give the plaintiff time to correct the valuation or supply the stamp. Rejection follows only on failure.</li>
<li><strong>For the plaintiff:</strong> answer from the plaint. If the defect is curable, consider seeking leave to amend before the application is heard.</li>
<li><strong>After rejection:</strong> appeal under Section 96, or file a fresh plaint that cures the defect if the cause of action and limitation allow.</li>
</ol>
<h2>Limitation and time limits</h2>
<ul>
<li><strong>The application:</strong> no fixed period. It may be filed at any stage of the suit.</li>
<li><strong>Appeal against rejection:</strong> Article 116, Limitation Act, 1963: 90 days to a High Court, 30 days to any other court, from the date of the decree.</li>
<li><strong>Fresh plaint:</strong> the new suit must itself be within limitation. Time spent on the rejected plaint is not excluded automatically.</li>
<li><strong>Returned plaint:</strong> Section 14 of the Limitation Act excludes time spent prosecuting a proceeding in good faith in a court that could not entertain it for defect of jurisdiction or other cause of a like nature.</li>
</ul>
<h2>Rules to remember</h2>
<ul>
<li><strong>Read the plaint, not the defence.</strong></li>
<li><strong>Clause (d) needs the bar on the face of the plaint.</strong> A bar that depends on disputed facts is tried as an issue.</li>
<li><strong>Rejection is appealable as a decree</strong> (Sections 2(2) and 96); an order refusing to reject is not a decree.</li>
<li><strong>Wrong court means return, not rejection</strong> (Rule 10).</li>
<li><strong>Whether a plaint can be rejected only in part:</strong> check the latest Supreme Court position.</li>
</ul>
<p>See the <a href="/plaint-format">plaint format</a> and the <a href="/civil-appeal-format">civil appeal format</a>.</p>`,
    faq: [
      { q: 'What are the grounds for rejection of plaint under Order VII Rule 11?', a: 'No cause of action; undervaluation not corrected in the time fixed; insufficient stamp not supplied in the time fixed; a suit that appears barred by law from the plaint itself; a plaint not filed in duplicate; and failure to comply with Order VII Rule 9.' },
      { q: 'Can the court look at the written statement on an Order VII Rule 11 application?', a: 'No. The court reads only the averments in the plaint and the documents filed with it, taken as true. The defendant\'s pleas in the written statement are not considered at this stage.' },
      { q: 'Is an order rejecting a plaint appealable?', a: 'Yes. Under Section 2(2) CPC, rejection of a plaint is a deemed decree, so a first appeal lies under Section 96. Under Order VII Rule 13, the plaintiff may also present a fresh plaint on the same cause of action.' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908: Sections 2(2) and 96, Order VII Rules 9 to 13, Order XLIII Rule 1 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
      { label: 'Limitation Act, 1963: Section 14 and Article 116 of the Schedule (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
    ],
    checkedAgainst: 'the Code of Civil Procedure, 1908 (Sections 2(2), 96, Order VII Rules 9, 10, 11, 12, 13 and Order XLIII Rule 1) and the Limitation Act, 1963 (Section 14, Article 116)',
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'res-judicata-section-11-cpc',
    kind: 'guide',
    nav: null,
    crumb: 'Res judicata (Section 11)',
    updated: '2026-12-01',
    published: '2026-12-01',
    title: 'Res Judicata: Section 11 CPC Explained | DifAi',
    description:
      'Res judicata under Section 11 CPC: the conditions, Explanations I to VIII, constructive res judicata, how it differs from Section 10, and how to plead it.',
    h1: 'Res judicata under Section 11 of the CPC',
    answer:
      'Under Section 11 of the Code of Civil Procedure, 1908, no court shall try a suit or issue that was directly and substantially in issue in a former suit between the same parties, or those claiming under them, litigating under the same title, in a court competent to try the later suit, and heard and finally decided. Explanation IV adds matters that might and ought to have been raised.',
    body: `
<h2>The conditions in Section 11 (CPC, 1908)</h2>
<table>
<tr><th>Condition</th><th>What it means</th></tr>
<tr><td>Same matter in issue</td><td>The matter directly and substantially in issue in the later suit was directly and substantially in issue in the former suit.</td></tr>
<tr><td>Same parties</td><td>The former suit was between the same parties, or between parties under whom they or any of them claim.</td></tr>
<tr><td>Same title</td><td>The parties litigated under the same title, that is, in the same capacity.</td></tr>
<tr><td>Competent court</td><td>The former court was competent to try the later suit, or the suit in which the issue is now raised.</td></tr>
<tr><td>Heard and finally decided</td><td>The matter was heard and finally decided by that court.</td></tr>
</table>
<h2>The Explanations in plain terms</h2>
<ul>
<li><strong>Explanation I:</strong> a "former suit" is one decided before the suit in question, whether or not it was instituted before it.</li>
<li><strong>Explanation II:</strong> competence of the court is judged without regard to any right of appeal from its decision.</li>
<li><strong>Explanation III:</strong> the matter must have been alleged by one party and denied or admitted, expressly or impliedly, by the other.</li>
<li><strong>Explanation IV (constructive res judicata):</strong> any matter which might and ought to have been made a ground of defence or attack in the former suit is deemed to have been directly and substantially in issue in it.</li>
<li><strong>Explanation V:</strong> any relief claimed in the plaint and not expressly granted by the decree is deemed to have been refused.</li>
<li><strong>Explanation VI:</strong> where persons litigate in good faith about a public right, or a private right claimed in common for themselves and others, all persons interested in that right are deemed to claim under those who litigated.</li>
<li><strong>Explanation VII:</strong> the section applies to proceedings for execution of a decree, with "suit", "issue" and "former suit" read as the execution proceeding, the question in it and a former execution proceeding of that decree.</li>
<li><strong>Explanation VIII:</strong> an issue heard and finally decided by a court of limited jurisdiction competent to decide that issue operates as res judicata in a later suit, even though that court could not have tried the later suit.</li>
</ul>
<h2>Res judicata and res sub judice</h2>
<table>
<tr><th>Point</th><th>Section 11 (res judicata)</th><th>Section 10 (res sub judice)</th></tr>
<tr><td>Earlier case</td><td>Already heard and finally decided</td><td>Previously instituted and still pending</td></tr>
<tr><td>Effect</td><td>The court shall not try the later suit or issue</td><td>The court shall not proceed with the trial of the later suit; it is stayed, not dismissed</td></tr>
<tr><td>Forum of earlier case</td><td>A court competent to try the later suit (subject to Explanations II and VIII)</td><td>The same or any other court in India with jurisdiction to grant the relief claimed, or a court outside India established or continued by the Central Government, or the Supreme Court</td></tr>
<tr><td>Foreign court</td><td>Not covered by Section 11; see Section 13 on foreign judgments</td><td>A suit pending in a foreign court does not stop Indian courts from trying a suit on the same cause of action (Explanation)</td></tr>
</table>
<h2>How to plead and raise it</h2>
<ol>
<li><strong>Plead it in the written statement</strong> with the particulars of the former suit: court, case number, parties, the issue, and the result. Order VIII Rule 2 requires a defendant to raise any ground that shows the suit is not maintainable.</li>
<li><strong>Produce the earlier record.</strong> File certified copies of the earlier plaint, written statement, issues, judgment and decree. The plea is proved from that record.</li>
<li><strong>Ask for a preliminary issue</strong> under Order XIV Rule 2(2) if the plea can be decided as a bar to the suit on the record alone. If it turns on disputed facts, it is tried with the other issues.</li>
<li><strong>For the plaintiff:</strong> show which condition fails, such as a different matter in issue, a different capacity, a court not competent, or no final decision on the merits.</li>
<li><strong>In execution:</strong> raise it against a point already decided in an earlier execution proceeding of the same decree (Explanation VII).</li>
</ol>
<h2>Time limits</h2>
<ul>
<li><strong>Section 11 fixes no period.</strong> The plea goes in the written statement, which is due within 30 days of service of summons, extendable to 90 days for recorded reasons (Order VIII Rule 1); 120 days in a commercial suit.</li>
<li><strong>Section 10 stay:</strong> no fixed period, but apply before the trial of the later suit proceeds.</li>
</ul>
<h2>Rules to remember</h2>
<ul>
<li><strong>All five conditions must be met.</strong> Missing one, Section 11 does not apply.</li>
<li><strong>"Might and ought"</strong> is the test for constructive res judicata (Explanation IV).</li>
<li><strong>Relief claimed but not granted is refused</strong> (Explanation V).</li>
<li><strong>Section 10 stays trial; it does not bar filing.</strong></li>
<li><strong>Other bars are separate:</strong> an omitted claim or relief is barred by Order II Rule 2, and a suit dismissed for the plaintiff's default under Order IX Rule 8 is barred by Order IX Rule 9.</li>
</ul>
<p>See the <a href="/written-statement-format">written statement format</a> and the <a href="/time-limit-for-written-statement">time limit for a written statement</a>.</p>`,
    faq: [
      { q: 'What are the essential conditions of res judicata under Section 11 CPC?', a: 'The same matter was directly and substantially in issue in a former suit, between the same parties or those claiming under them, litigating under the same title, before a court competent to try the later suit, and it was heard and finally decided.' },
      { q: 'What is constructive res judicata?', a: 'Under Explanation IV to Section 11 CPC, any matter which might and ought to have been made a ground of defence or attack in the former suit is deemed to have been directly and substantially in issue in it, so it cannot be raised later.' },
      { q: 'What is the difference between Section 10 and Section 11 CPC?', a: 'Section 10 applies while the earlier suit is pending: the court stays the trial of the later suit. Section 11 applies after the earlier matter is finally decided: the court shall not try the same matter again.' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908: Sections 10, 11 and 13, Order II Rule 2, Order VIII Rules 1 and 2, Order IX Rules 8 and 9, Order XIV Rule 2 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
    ],
    checkedAgainst: 'the Code of Civil Procedure, 1908 (Sections 10, 11 with Explanations I to VIII, 13, Order II Rule 2, Order VIII Rules 1 and 2, Order IX Rules 8 and 9, Order XIV Rule 2)',
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'amendment-of-pleadings-order-6-rule-17',
    kind: 'guide',
    nav: null,
    crumb: 'Amendment of pleadings',
    updated: '2026-12-01',
    published: '2026-12-01',
    title: 'Amendment of Pleadings: Order VI Rule 17 CPC | DifAi',
    description:
      'Amendment of pleadings under Order VI Rule 17 CPC: the real-questions test, due diligence after trial begins, and 14 days to amend (Rule 18).',
    h1: 'Amendment of pleadings under Order VI Rule 17 CPC',
    answer:
      'Under Order VI Rule 17 of the Code of Civil Procedure, 1908, the court may at any stage allow a party to amend pleadings on just terms, and shall allow amendments needed to decide the real questions in controversy. After trial has commenced, it is allowed only if, despite due diligence, the party could not have raised it earlier. Amend within the time fixed, or 14 days (Rule 18).',
    body: `
<h2>The provisions (CPC, 1908)</h2>
<table>
<tr><th>Provision</th><th>What it says</th></tr>
<tr><td>Order VI Rule 17</td><td>The court may at any stage of the proceedings allow either party to alter or amend its pleadings in such manner and on such terms as may be just. All amendments necessary for determining the real questions in controversy between the parties shall be made.</td></tr>
<tr><td>Proviso to Rule 17</td><td>No application for amendment is allowed after the trial has commenced, unless the court concludes that, in spite of due diligence, the party could not have raised the matter before the trial commenced.</td></tr>
<tr><td>Order VI Rule 18</td><td>A party who gets leave to amend but does not amend within the time limited by the order, or within 14 days of the order if no time is fixed, is not permitted to amend later unless the court extends the time.</td></tr>
</table>
<h2>How courts apply the Rule</h2>
<ul>
<li><strong>Real questions in controversy.</strong> An amendment needed to decide the real dispute and avoid more litigation is ordinarily allowed.</li>
<li><strong>Prejudice and costs.</strong> It is refused where it causes the other side injustice that costs cannot make good. Where costs can, the court may allow it on terms.</li>
<li><strong>Good faith.</strong> A mala fide amendment, or one meant only to delay, is refused.</li>
<li><strong>Nature of the suit.</strong> An amendment that changes the suit into a wholly different one, or brings in a new cause of action, is viewed strictly.</li>
<li><strong>Accrued rights.</strong> Where the new claim would be barred by limitation on the date of the application, the court weighs that against the amendment.</li>
<li><strong>Admissions.</strong> A party is generally not allowed to withdraw a clear admission by amendment where that would prejudice the other side.</li>
<li><strong>Merits are not tried.</strong> At this stage the court does not decide whether the amended case is true.</li>
</ul>
<h2>How it works in practice</h2>
<ol>
<li><strong>Move early.</strong> Before trial commences, only the general test applies. After it, you must also show due diligence.</li>
<li><strong>Set out the exact amendment.</strong> Quote the paragraphs to be added, altered or deleted, with paragraph numbers, or annex the proposed amended pleading.</li>
<li><strong>Explain why it is needed</strong> and why it was not raised earlier. If trial has commenced, give facts showing the matter could not have been raised before despite due diligence.</li>
<li><strong>Deal with valuation and court fee</strong> if the amendment adds or changes a relief.</li>
<li><strong>File the amended pleading in time</strong> once leave is granted (Rule 18). The other side is usually allowed to file an additional or amended written statement in reply.</li>
<li><strong>Commercial suits:</strong> amendments must be verified by a statement of truth unless the court orders otherwise (Order VI Rule 15A, as applied by the Commercial Courts Act, 2015).</li>
</ol>
<h2>Limitation and time limits</h2>
<ul>
<li><strong>The application:</strong> no fixed period; "at any stage", subject to the proviso after trial commences.</li>
<li><strong>Carrying out the amendment:</strong> within the time in the order, or 14 days from the order if none is fixed (Order VI Rule 18).</li>
<li><strong>Adding a party is different:</strong> it is done under Order I Rule 10, and under Section 21 of the Limitation Act, 1963 the suit is deemed instituted against a newly added defendant when that defendant is made a party, unless the court directs an earlier date for a good-faith mistake.</li>
</ul>
<h2>Rules to remember</h2>
<ul>
<li><strong>Before trial: liberal. After trial commences: due diligence.</strong></li>
<li><strong>The test is the real questions in controversy,</strong> not whether the new case will succeed.</li>
<li><strong>Rule 18 is strict:</strong> 14 days if the order fixes no time.</li>
<li><strong>When trial "commences" for the proviso:</strong> check the latest Supreme Court position.</li>
<li><strong>Challenging the order:</strong> an order on amendment is not listed in Order XLIII Rule 1; it is usually challenged in revision under Section 115 (subject to State amendments) or under Article 227 of the Constitution.</li>
</ul>
<p>See the <a href="/amendment-petition-format">amendment petition format</a> and the <a href="/written-statement-format">written statement format</a>.</p>`,
    faq: [
      { q: 'Can pleadings be amended after the trial has commenced?', a: 'Only if the court concludes that, in spite of due diligence, the party could not have raised the matter before the trial commenced. This is the proviso to Order VI Rule 17 CPC.' },
      { q: 'What is the test for allowing amendment of pleadings?', a: 'Whether the amendment is necessary for determining the real questions in controversy between the parties. Courts also consider prejudice to the other side that costs cannot cure, good faith, and whether the new claim is barred by limitation.' },
      { q: 'What is the time limit to carry out an amendment after it is allowed?', a: 'The time fixed in the order, or 14 days from the order if no time is fixed. After that the party cannot amend unless the court extends the time (Order VI Rule 18 CPC).' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908: Section 115, Order I Rule 10, Order VI Rules 15A, 17 and 18, Order XLIII Rule 1 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
      { label: 'Limitation Act, 1963: Section 21 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
      { label: 'Constitution of India: Article 227 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/15240' },
      { label: 'Commercial Courts Act, 2015: Section 16 and the Schedule (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2156' },
    ],
    checkedAgainst: 'the Code of Civil Procedure, 1908 (Section 115, Order I Rule 10, Order VI Rules 15A, 17, 18 and Order XLIII Rule 1), the Limitation Act, 1963 (Section 21), the Constitution (Article 227) and the Commercial Courts Act, 2015 (Section 16)',
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'temporary-injunction-order-39-rules-1-2',
    kind: 'guide',
    nav: null,
    crumb: 'Temporary injunction',
    updated: '2026-12-01',
    published: '2026-12-01',
    title: 'Temporary Injunction: Order XXXIX Rules 1 and 2 | DifAi',
    description:
      'Temporary injunction under Order XXXIX Rules 1 and 2 CPC: the three tests, ex parte orders under Rule 3, the 30-day rule, disobedience and appeal.',
    h1: 'Temporary injunction under Order XXXIX Rules 1 and 2 CPC',
    answer:
      'Under Order XXXIX Rules 1 and 2 of the Code of Civil Procedure, 1908, the court may grant a temporary injunction where disputed property is in danger of waste or alienation, the defendant threatens dispossession or injury, or to restrain a breach of contract or other injury. The applicant must show a prima facie case, balance of convenience and irreparable injury. An appeal lies under Order XLIII Rule 1(r).',
    body: `
<h2>The provisions (CPC, 1908)</h2>
<table>
<tr><th>Provision</th><th>What it covers</th></tr>
<tr><td>Order XXXIX Rule 1</td><td>Where it is proved by affidavit or otherwise that (a) property in dispute is in danger of being wasted, damaged or alienated by a party, or wrongfully sold in execution of a decree; (b) the defendant threatens or intends to remove or dispose of property to defraud creditors; or (c) the defendant threatens to dispossess the plaintiff or otherwise cause injury to the plaintiff in relation to property in dispute. The court may restrain the act until disposal of the suit or further orders.</td></tr>
<tr><td>Order XXXIX Rule 2</td><td>In a suit to restrain a breach of contract or other injury of any kind, whether or not compensation is claimed, the plaintiff may apply at any time after the suit begins, before or after judgment, for a temporary injunction against the breach or injury, or a like one arising from the same contract or relating to the same property or right. The court may impose terms on duration, keeping an account, giving security or otherwise.</td></tr>
<tr><td>Rule 2A</td><td>Disobedience of an injunction or order under Rule 1 or 2, or breach of its terms: the court may attach the property of the person guilty and order detention in the civil prison for up to three months. An attachment lasts at most one year; if the breach continues, the property may be sold and compensation paid to the injured party.</td></tr>
<tr><td>Rule 3</td><td>Notice to the opposite party before granting an injunction, except where the object would be defeated by delay.</td></tr>
<tr><td>Rule 3A</td><td>Where an injunction is granted without notice, the court shall try to finally dispose of the application within 30 days of the grant, and record reasons if it cannot.</td></tr>
<tr><td>Rule 4</td><td>An injunction may be discharged, varied or set aside on the application of a party dissatisfied with it.</td></tr>
<tr><td>Order XLIII Rule 1(r)</td><td>An appeal lies from an order under Rule 1, 2, 2A, 4 or 10 of Order XXXIX.</td></tr>
</table>
<h2>The three tests</h2>
<ul>
<li><strong>Prima facie case.</strong> A serious question to be tried, with a fair chance of success. It is not proof of the case.</li>
<li><strong>Balance of convenience.</strong> Greater harm would be caused to the applicant by refusing the injunction than to the other side by granting it.</li>
<li><strong>Irreparable injury.</strong> Harm that cannot be adequately made good by damages if the injunction is refused.</li>
<li><strong>Conduct counts.</strong> The relief is discretionary. Delay, suppression of material facts or unclean hands can defeat it even where the three tests are met.</li>
<li><strong>Mandatory interim orders</strong> that compel an act are granted only in clear cases, on a stronger showing than for a prohibitory order.</li>
</ul>
<h2>Ex parte injunction: Rule 3</h2>
<ul>
<li><strong>Reasons on record.</strong> To grant an injunction without notice, the court must record why the object would be defeated by delay.</li>
<li><strong>Serve at once.</strong> Immediately after the order, the applicant must deliver to the opposite party, or send by registered post, a copy of the application with the supporting affidavit, the plaint and the documents relied on.</li>
<li><strong>Affidavit of service.</strong> On the day the injunction is granted or the next day, the applicant must file an affidavit stating that the copies were delivered or sent.</li>
<li><strong>30 days.</strong> The court then aims to decide the application finally within 30 days of the grant (Rule 3A).</li>
</ul>
<h2>How it works in practice</h2>
<ol>
<li><strong>File the suit and the application together.</strong> Name the Rule relied on, and support it with an affidavit and the key documents.</li>
<li><strong>Plead each test with facts:</strong> title or right, the threat and its date, why damages will not do, and why the balance favours you.</li>
<li><strong>If you seek an ex parte order,</strong> state the urgency plainly, then comply with Rule 3 the same day and file the affidavit of service in time.</li>
<li><strong>For the opposite party:</strong> file a counter and, if an ex parte order was obtained on a false or misleading statement, apply under Rule 4 to vacate it.</li>
<li><strong>If the order is disobeyed,</strong> apply under Rule 2A in the court that granted it.</li>
</ol>
<h2>Time limits</h2>
<ul>
<li><strong>Affidavit of service (Rule 3):</strong> on the day of the ex parte order or the next day.</li>
<li><strong>Disposal after an ex parte order (Rule 3A):</strong> 30 days from the grant.</li>
<li><strong>Appeal under Order XLIII Rule 1(r):</strong> Article 116, Limitation Act, 1963: 90 days to a High Court, 30 days to any other court, from the date of the order.</li>
<li><strong>Rule 2A:</strong> detention up to three months; attachment up to one year.</li>
</ul>
<h2>Rules to remember</h2>
<ul>
<li><strong>All three tests,</strong> plus clean conduct.</li>
<li><strong>Rule 3 copies and affidavit are the applicant's duty</strong>, not the court's.</li>
<li><strong>Temporary injunctions are governed by the CPC</strong> (Section 37(1), Specific Relief Act, 1963); see also Section 94(c) CPC.</li>
<li><strong>Breach is dealt with under Rule 2A,</strong> by the court that granted the order or the court to which the suit is transferred.</li>
<li><strong>Section 95 CPC</strong> allows compensation where an injunction was obtained on insufficient grounds.</li>
</ul>
<p>See the <a href="/temporary-injunction-application-format">temporary injunction application format</a> and the <a href="/caveat-under-section-148a-cpc">caveat under Section 148A</a>, which the other side may use to get notice first.</p>`,
    faq: [
      { q: 'What are the three tests for a temporary injunction?', a: 'A prima facie case, the balance of convenience in the applicant\'s favour, and irreparable injury that damages cannot make good. The relief is discretionary, so delay or suppression of facts can defeat it.' },
      { q: 'What must the applicant do after getting an ex parte injunction?', a: 'Under the proviso to Order XXXIX Rule 3 CPC, deliver or send by registered post to the opposite party copies of the application, the affidavit, the plaint and the documents relied on, and file an affidavit of compliance on the day of the order or the next day.' },
      { q: 'Is an order granting or refusing a temporary injunction appealable?', a: 'Yes. Order XLIII Rule 1(r) CPC allows an appeal from an order under Order XXXIX Rules 1, 2, 2A, 4 or 10. The period is 90 days to a High Court and 30 days to any other court (Article 116, Limitation Act).' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908: Sections 94 and 95, Order XXXIX Rules 1, 2, 2A, 3, 3A and 4, Order XLIII Rule 1(r) (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
      { label: 'Specific Relief Act, 1963: Section 37 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1583' },
      { label: 'Limitation Act, 1963: Article 116 of the Schedule (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
    ],
    checkedAgainst: 'the Code of Civil Procedure, 1908 (Sections 94, 95, Order XXXIX Rules 1, 2, 2A, 3, 3A, 4 and Order XLIII Rule 1(r)), the Specific Relief Act, 1963 (Section 37) and the Limitation Act, 1963 (Article 116)',
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'pre-institution-mediation-section-12a',
    kind: 'guide',
    nav: null,
    crumb: 'Pre-institution mediation',
    updated: '2026-12-01',
    published: '2026-12-01',
    title: 'Pre-Institution Mediation: Section 12A CCA | DifAi',
    description:
      'Section 12A, Commercial Courts Act: mandatory pre-institution mediation unless urgent interim relief is sought, 3 + 2 months, and limitation excluded.',
    h1: 'Pre-institution mediation under Section 12A of the Commercial Courts Act',
    answer:
      'Under Section 12A of the Commercial Courts Act, 2015, a commercial suit that does not contemplate urgent interim relief cannot be instituted until the plaintiff exhausts pre-institution mediation under the 2018 Rules. The mediation must finish within three months, extendable by two months with the parties\' consent. The time spent in it is not counted for limitation (second proviso to Section 12A(3)).',
    body: `
<h2>Section 12A at a glance (Commercial Courts Act, 2015)</h2>
<table>
<tr><th>Sub-section</th><th>What it says</th></tr>
<tr><td>12A(1)</td><td>A suit which does not contemplate any urgent interim relief under the Act shall not be instituted unless the plaintiff exhausts pre-institution mediation in the manner and procedure prescribed by rules made by the Central Government.</td></tr>
<tr><td>12A(2)</td><td>The Central Government may, by notification, authorise the Authorities constituted under the Legal Services Authorities Act, 1987 for pre-institution mediation.</td></tr>
<tr><td>12A(3)</td><td>The authorised Authority shall complete the mediation within three months from the plaintiff's application. First proviso: the period may be extended by a further two months with the consent of the parties. Second proviso: the period during which the parties remained occupied with the mediation is not computed for limitation under the Limitation Act, 1963.</td></tr>
<tr><td>12A(4)</td><td>A settlement is reduced to writing and signed by the parties and the mediator.</td></tr>
<tr><td>12A(5)</td><td>The settlement has the same status and effect as an arbitral award on agreed terms under Section 30(4) of the Arbitration and Conciliation Act, 1996.</td></tr>
</table>
<h2>When it applies</h2>
<ul>
<li><strong>Commercial suits.</strong> It applies to a suit on a commercial dispute of the specified value, which is at least Rs. 3,00,000 (Section 2(1)(i)), filed before a Commercial Court or Commercial Division.</li>
<li><strong>Mandatory.</strong> Section 12A(1) says the suit "shall not be instituted" until mediation is exhausted.</li>
<li><strong>Exception: urgent interim relief.</strong> A suit that contemplates urgent interim relief may be filed without it. Plead the urgency with facts and move the interim application with the suit; a bare prayer for interim relief may not be enough.</li>
<li><strong>Suits without it.</strong> On what happens to a suit filed without pre-institution mediation, and from which date, check the latest Supreme Court position.</li>
</ul>
<h2>How it works in practice</h2>
<ol>
<li><strong>Apply to the Legal Services Authority authorised under Section 12A(2),</strong> usually the District Legal Services Authority, in the form and with the fee set by the Commercial Courts (Pre-Institution Mediation and Settlement) Rules, 2018.</li>
<li><strong>Notice to the other side.</strong> The Authority issues notice to the opposite party to appear and take part.</li>
<li><strong>If the other side does not take part,</strong> the Authority records that the mediation could not proceed and issues a report to that effect.</li>
<li><strong>Mediation sessions</strong> are held before a mediator within the three-month window (plus two months by consent).</li>
<li><strong>Outcome:</strong> a signed settlement (Section 12A(4) and (5)), or a failure report. File that report with the plaint.</li>
</ol>
<h2>Limitation and time limits</h2>
<ul>
<li><strong>Mediation period:</strong> three months from the application, extendable by two months with the parties' consent (Section 12A(3) and its first proviso).</li>
<li><strong>Limitation:</strong> the time the parties remained occupied with the mediation is excluded when computing limitation for the suit (second proviso to Section 12A(3)).</li>
<li><strong>The suit itself</strong> remains governed by the Limitation Act, 1963 article that applies to it, such as Article 113 or a specific article for the claim.</li>
</ul>
<h2>Rules to remember</h2>
<ul>
<li><strong>No urgent interim relief, no suit without mediation</strong> (Section 12A(1)).</li>
<li><strong>Three months plus two by consent.</strong></li>
<li><strong>Keep the dates:</strong> the application date and the report date fix the period to exclude.</li>
<li><strong>A settlement is enforceable</strong> like an arbitral award on agreed terms (Section 12A(5)).</li>
<li><strong>The Mediation Act, 2023</strong> also deals with pre-litigation mediation; check which of its provisions are in force and how they affect Section 12A.</li>
</ul>
<p>See the <a href="/plaint-format">plaint format</a> and the <a href="/limitation-period-money-recovery-suit">limitation period for a money recovery suit</a>.</p>`,
    faq: [
      { q: 'Is pre-institution mediation under Section 12A mandatory?', a: 'Yes. Under Section 12A(1) of the Commercial Courts Act, 2015, a commercial suit that does not contemplate urgent interim relief shall not be instituted until the plaintiff exhausts pre-institution mediation. On the fate of suits filed without it, check the latest Supreme Court position.' },
      { q: 'How long does pre-institution mediation take?', a: 'The Authority must complete it within three months from the plaintiff\'s application. The period can be extended by a further two months with the consent of the parties (Section 12A(3) and its first proviso).' },
      { q: 'Is the mediation period excluded from limitation?', a: 'Yes. Under the second proviso to Section 12A(3), the period during which the parties remained occupied with pre-institution mediation is not computed for limitation under the Limitation Act, 1963.' },
    ],
    sources: [
      { label: 'Commercial Courts Act, 2015: Sections 2(1)(i) and 12A, and the Commercial Courts (Pre-Institution Mediation and Settlement) Rules, 2018 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2156' },
      { label: 'Limitation Act, 1963: Article 113 of the Schedule (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
    ],
    checkedAgainst: 'the Commercial Courts Act, 2015 (Sections 2(1)(i) and 12A) with the Commercial Courts (Pre-Institution Mediation and Settlement) Rules, 2018, and the Limitation Act, 1963 (Article 113)',
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'notice-of-appearance-section-35-bnss',
    kind: 'guide',
    nav: null,
    crumb: 'Notice under 35(3) BNSS',
    updated: '2026-12-01',
    published: '2026-12-01',
    title: 'Notice of Appearance: Section 35 BNSS (Old 41A) | DifAi',
    description:
      'Section 35(3) BNSS (old 41A CrPC): where arrest is not required, police must issue a notice to appear. If you comply, no arrest without recorded reasons.',
    h1: 'Notice of appearance under Section 35(3) BNSS',
    answer:
      'Under Section 35(3) of the BNSS (old Section 41A CrPC), where arrest is not required under Section 35(1), the police officer shall issue a notice directing the person to appear before him or at a specified place. The person must comply. While he complies, he shall not be arrested unless the officer records reasons. If he fails to comply or will not identify himself, he may be arrested.',
    body: `
<h2>Section 35(3) to (7) BNSS at a glance</h2>
<table>
<tr><th>Sub-section</th><th>What it says</th><th>Old CrPC</th></tr>
<tr><td>35(3)</td><td>In all cases where arrest is not required under Section 35(1), the police officer shall issue a notice directing the person against whom a reasonable complaint has been made, credible information has been received, or a reasonable suspicion exists that he has committed a cognizable offence, to appear before him or at such other place as the notice specifies.</td><td>41A(1)</td></tr>
<tr><td>35(4)</td><td>Once the notice is issued, it is the duty of that person to comply with its terms.</td><td>41A(2)</td></tr>
<tr><td>35(5)</td><td>Where the person complies and continues to comply, he shall not be arrested for the offence named in the notice unless, for reasons to be recorded, the police officer is of the opinion that he ought to be arrested.</td><td>41A(3)</td></tr>
<tr><td>35(6)</td><td>If the person at any time fails to comply, or is unwilling to identify himself, the officer may arrest him for the offence named in the notice, subject to any orders a competent court has passed in this behalf.</td><td>41A(4)</td></tr>
<tr><td>35(7)</td><td>No arrest without the prior permission of an officer not below the rank of Deputy Superintendent of Police, where the offence is punishable with less than three years and the person is infirm or above sixty years of age.</td><td>No equivalent (new)</td></tr>
</table>
<h2>When the notice applies</h2>
<ul>
<li><strong>A cognizable offence, but no need to arrest.</strong> The notice is the route whenever arrest is not required under Section 35(1).</li>
<li><strong>Offences punishable with up to seven years.</strong> Under Section 35(1)(b), the officer may arrest without warrant only if he has reason to believe the person committed the offence and is satisfied that arrest is necessary for a listed purpose: to prevent a further offence, for proper investigation, to stop evidence being tampered with, to stop threats or inducements to witnesses, or to secure attendance in court. He must record his reasons in writing for arresting, and also for not arresting.</li>
<li><strong>Non-cognizable offences.</strong> No arrest without a warrant or an order of a Magistrate, subject to Section 39 (Section 35(2)).</li>
</ul>
<h2>Acting on a notice in practice</h2>
<ol>
<li><strong>Read the notice closely:</strong> the crime or FIR number, the offence, and the date, time and place to appear. Keep a copy and note when it was served.</li>
<li><strong>Appear on the date fixed.</strong> If the client truly cannot attend, write to the officer before the date with reasons and a proposed date, and keep proof of sending.</li>
<li><strong>Carry proof of identity.</strong> Unwillingness to identify oneself is itself a ground for arrest under Section 35(6).</li>
<li><strong>Keep complying.</strong> The protection in Section 35(5) lasts only while the person "complies and continues to comply", so attend each later date the officer fixes.</li>
<li><strong>If arrest is still feared,</strong> apply for anticipatory bail under Section 482 BNSS (old 438 CrPC). If the case itself is an abuse of process, consider a petition under Section 528 BNSS (old 482 CrPC).</li>
<li><strong>If the person is arrested despite complying,</strong> raise it at the first production before the Magistrate and ask whether reasons were recorded under Section 35(5), or whether DSP permission was taken under Section 35(7).</li>
</ol>
<h2>Time limits</h2>
<ul>
<li><strong>The notice:</strong> Section 35 sets no fixed period for issuing or answering it. The person must appear on the date and at the place stated in the notice.</li>
<li><strong>Service and mode:</strong> check the latest Supreme Court directions on when the notice should issue after the case is registered and how it may be served.</li>
<li><strong>Anticipatory bail:</strong> no limitation period. Apply as soon as arrest is reasonably feared.</li>
<li><strong>Old cases:</strong> for an FIR registered before 1 July 2024, check whether the CrPC still governs under the saving clause in Section 531 BNSS.</li>
</ul>
<h2>Rules to remember</h2>
<ul>
<li><strong>Compliance is a shield, not immunity.</strong> The officer can still arrest, but only after recording reasons.</li>
<li><strong>Court orders come first.</strong> Arrest for non-compliance under Section 35(6) is subject to any order of a competent court, such as anticipatory bail or a no-coercive-steps order.</li>
<li><strong>Section 35(7) protects older and infirm persons.</strong> For an offence punishable with less than three years, ask for the DSP\'s written permission.</li>
<li><strong>This is a police notice, not a court summons.</strong> Ignoring it can lead to arrest under Section 35(6).</li>
<li><strong>Cite both numbers:</strong> "Section 35(3) BNSS (old Section 41A CrPC)". Section 41 BNSS deals with a different subject.</li>
</ul>
<p>If arrest is feared, draft from the <a href="/anticipatory-bail-format">anticipatory bail format</a>; to check whether the offence is cognizable, see <a href="/cognizable-vs-non-cognizable-offence">cognizable vs non-cognizable offence</a>.</p>`,
    faq: [
      { q: 'What is Section 41A CrPC in BNSS?', a: 'Section 35(3) to (6) of the BNSS. The police must issue a notice to appear where arrest is not required under Section 35(1). A person who complies cannot be arrested for that offence unless the officer records reasons.' },
      { q: 'What happens if a person does not comply with a Section 35(3) notice?', a: 'Under Section 35(6) BNSS, the police officer may arrest him for the offence named in the notice, subject to any orders a competent court has passed. The same applies if he is unwilling to identify himself.' },
      { q: 'Can a senior citizen be arrested for a minor offence under BNSS?', a: 'Under Section 35(7) BNSS, no arrest can be made without the prior permission of an officer not below the rank of DSP, where the offence is punishable with less than three years and the person is infirm or above sixty.' },
    ],
    sources: [
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023: Sections 35, 39, 482, 528 and 531 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
    ],
    checkedAgainst: 'the Bharatiya Nagarik Suraksha Sanhita, 2023 (Section 35) and the Code of Criminal Procedure, 1973 (Sections 41 and 41A)',
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'default-bail-section-187-bnss',
    kind: 'guide',
    nav: null,
    crumb: 'Default bail (187(3) BNSS)',
    updated: '2026-12-01',
    published: '2026-12-01',
    title: 'Default Bail under Section 187(3) BNSS (Old 167(2)) | DifAi',
    description:
      'Default bail under Section 187(3) BNSS: release if no charge sheet within 90 days (death, life, 10 years or more) or 60 days (others), on furnishing bail.',
    h1: 'Default bail under Section 187(3) BNSS',
    answer:
      'Under Section 187(3) of the BNSS (old Section 167(2) CrPC), a Magistrate cannot authorise detention during investigation beyond 90 days for an offence punishable with death, life imprisonment or imprisonment of ten years or more, or 60 days for any other offence. When that period ends without a charge sheet, the accused shall be released on bail if he is prepared to and does furnish bail.',
    body: `
<h2>Section 187 BNSS at a glance</h2>
<table>
<tr><th>Point</th><th>Section 187 BNSS</th><th>Old CrPC</th></tr>
<tr><td>Remand of up to 15 days</td><td>The Magistrate may authorise detention "for a term not exceeding fifteen days in the whole, or in parts, at any time during the initial forty days or sixty days out of detention period of sixty days or ninety days", as the case may be (Section 187(2))</td><td>167(2): up to fifteen days in the whole</td></tr>
<tr><td>Longer limit: 90 days</td><td>Where the investigation relates to an offence punishable with death, imprisonment for life or imprisonment for a term of ten years or more (Section 187(3)(i))</td><td>167(2)(a)(i): "not less than ten years"</td></tr>
<tr><td>Shorter limit: 60 days</td><td>Where the investigation relates to any other offence (Section 187(3)(ii))</td><td>167(2)(a)(ii)</td></tr>
<tr><td>On expiry of the period</td><td>The accused "shall be released on bail if he is prepared to and does furnish bail"</td><td>Same words</td></tr>
<tr><td>Nature of the release</td><td>Treated as release on bail under the bail chapter of the Sanhita, for the purposes of that chapter</td><td>Same</td></tr>
</table>
<h2>How the days are counted</h2>
<ul>
<li><strong>What the section counts:</strong> the total period of detention the Magistrate authorises during investigation. It is not a period for the police to finish investigating; it is a cap on custody.</li>
<li><strong>The category:</strong> fixed by the punishment for the offence under investigation. Check every section in the FIR, because one offence in the 90-day class moves the whole case into it. Whether an offence whose maximum is exactly ten years falls in the 90-day class turns on the words "ten years or more"; check the latest Supreme Court position.</li>
<li><strong>The first day:</strong> Section 187 does not say in so many words whether the day of the first remand order counts. Check the latest Supreme Court position before fixing the last day.</li>
<li><strong>Police custody in parts:</strong> Section 187(2) allows the fifteen days to be taken in parts within the first forty days (60-day cases) or sixty days (90-day cases). How courts apply this window is still being worked out; check the latest Supreme Court position.</li>
<li><strong>Special Acts:</strong> some special statutes allow longer periods for investigation or extensions on a report of the Public Prosecutor. Check the special Act before counting.</li>
</ul>
<h2>Claiming default bail in practice</h2>
<ol>
<li><strong>Note the date of the first remand</strong> and the sections, and work out the last day of the 60-day or 90-day period.</li>
<li><strong>Check the court record</strong> on the day after the period ends to confirm no charge sheet (police report under Section 193 BNSS, old 173 CrPC) has been filed.</li>
<li><strong>File the application at once,</strong> in writing, stating the date of first remand, the days completed, that no charge sheet has been filed, and that the accused is prepared to furnish bail.</li>
<li><strong>Have sureties ready</strong> so that bail can be furnished the same day. The right is to release on bail, so custody continues until bail is actually furnished.</li>
<li><strong>Ask for the order that day.</strong> The Magistrate fixes the bail amount and any conditions.</li>
</ol>
<h2>When the right is lost</h2>
<ul>
<li><strong>Charge sheet filed first:</strong> if the charge sheet is filed before the accused applies and offers to furnish bail, the right to default bail is lost. He must then seek regular bail on the merits under Section 480 or 483 BNSS.</li>
<li><strong>Application filed first:</strong> once the accused has applied and is ready to furnish bail, a charge sheet filed later should not defeat the claim. Check the latest Supreme Court position on what counts as availing the right, and on charge sheets filed while investigation is still incomplete.</li>
</ul>
<h2>Time limits</h2>
<ul>
<li><strong>90 days</strong> for offences punishable with death, life imprisonment or ten years or more; <strong>60 days</strong> for all others (Section 187(3)).</li>
<li><strong>No limitation period</strong> for the application, but it must be made after the period ends and before the charge sheet is filed.</li>
</ul>
<h2>Rules to remember</h2>
<ul>
<li><strong>It is a statutory right.</strong> "Shall be released" leaves no room to refuse on the gravity of the offence once the conditions are met.</li>
<li><strong>Apply on the first possible day.</strong> Every day of delay gives the police time to file the charge sheet.</li>
<li><strong>Offer bail clearly.</strong> The words "prepared to and does furnish bail" are a condition, not a formality.</li>
<li><strong>For a case begun before 1 July 2024,</strong> check whether Section 167 CrPC still governs under the saving clause in Section 531 BNSS.</li>
<li><strong>Cite both numbers:</strong> "Section 187(3) BNSS (old Section 167(2) CrPC)".</li>
</ul>
<p>Draft the application from the <a href="/default-bail-application-format">default bail application format</a>; for other bail routes, see <a href="/bail-vs-anticipatory-bail">bail vs anticipatory bail</a>.</p>`,
    faq: [
      { q: 'What is the period for default bail under BNSS?', a: 'Under Section 187(3) BNSS, 90 days where the investigation relates to an offence punishable with death, life imprisonment or ten years or more, and 60 days for any other offence. On expiry without a charge sheet, the accused is released if he furnishes bail.' },
      { q: 'Can default bail be claimed after the charge sheet is filed?', a: 'No. If the charge sheet is filed before the accused applies and offers to furnish bail, the right is lost and he must seek regular bail on the merits. Check the latest Supreme Court position on applications pending when the charge sheet is filed.' },
      { q: 'What is Section 167(2) CrPC in BNSS?', a: 'Section 187(3) of the BNSS. It keeps the 90-day and 60-day limits on detention during investigation and the right to bail on their expiry. Section 187(2) now allows the first fifteen days of custody to be taken in parts within the first 40 or 60 days.' },
    ],
    sources: [
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023: Sections 187, 193, 480, 483 and 531 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
    ],
    checkedAgainst: 'the Bharatiya Nagarik Suraksha Sanhita, 2023 (Section 187) and the Code of Criminal Procedure, 1973 (Section 167)',
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'interim-compensation-section-143a-ni-act',
    kind: 'guide',
    nav: null,
    crumb: 'Interim compensation (143A)',
    updated: '2026-12-01',
    published: '2026-12-01',
    title: 'Interim Compensation, Section 143A NI Act | DifAi',
    description:
      'Section 143A NI Act: in a cheque bounce case the court may order up to 20% of the cheque amount as interim compensation, payable within 60 days.',
    h1: 'Interim compensation under Section 143A of the NI Act',
    answer:
      'Under Section 143A of the Negotiable Instruments Act, 1881, the court trying a Section 138 cheque bounce case may order the drawer to pay interim compensation of up to 20% of the cheque amount: in a summary trial or summons case once he pleads not guilty, and in any other case on framing of charge. It is payable within 60 days, extendable by 30, and refundable with interest on acquittal.',
    body: `
<h2>Section 143A at a glance</h2>
<table>
<tr><th>Sub-section</th><th>What it says</th></tr>
<tr><td>143A(1)</td><td>Despite anything in the Code of Criminal Procedure, the court trying an offence under Section 138 may order the drawer of the cheque to pay interim compensation to the complainant: (a) in a summary trial or a summons case, where he pleads not guilty to the accusation in the complaint; and (b) in any other case, on framing of charge.</td></tr>
<tr><td>143A(2)</td><td>Not more than twenty per cent of the amount of the cheque.</td></tr>
<tr><td>143A(3)</td><td>Payable within sixty days from the date of the order, or within a further period of not more than thirty days that the court allows on sufficient cause shown by the drawer.</td></tr>
<tr><td>143A(4)</td><td>If the drawer is acquitted, the court shall direct the complainant to repay it with interest at the bank rate published by the Reserve Bank of India at the beginning of the relevant financial year, within sixty days, extendable by up to thirty days on sufficient cause shown by the complainant.</td></tr>
<tr><td>143A(5)</td><td>Recoverable as if it were a fine under Section 421 CrPC (now Section 461 BNSS).</td></tr>
<tr><td>143A(6)</td><td>Any fine under Section 138, or compensation under Section 357 CrPC (now Section 395 BNSS), is reduced by the interim compensation paid or recovered.</td></tr>
</table>
<h2>Related: deposit in appeal under Section 148</h2>
<ul>
<li><strong>Who:</strong> the drawer appealing against a conviction under Section 138.</li>
<li><strong>How much:</strong> the appellate court may order a deposit of at least twenty per cent of the fine or compensation awarded by the trial court. This is in addition to any interim compensation already paid under Section 143A.</li>
<li><strong>When:</strong> within sixty days of the order, or a further period of not more than thirty days on sufficient cause shown by the appellant.</li>
<li><strong>Release and refund:</strong> the appellate court may release the deposit to the complainant while the appeal is pending. If the appellant is acquitted, the complainant must repay it with interest at the RBI bank rate.</li>
</ul>
<h2>How it works in practice</h2>
<ol>
<li><strong>Wait for the right stage.</strong> Section 138 cases are usually tried summarily under Section 143, so the stage is the accused\'s plea of not guilty. In any other case, it is the framing of charge.</li>
<li><strong>File an application under Section 143A</strong> stating the cheque amount, the dishonour, the notice and the plea date, and the amount sought (not more than 20% of the cheque amount).</li>
<li><strong>Answer the drawer\'s objections.</strong> The section says "may", so the court decides whether to order it and how much. Check the latest Supreme Court position on the factors the court weighs.</li>
<li><strong>Follow up on payment.</strong> If the drawer does not pay within the time allowed, apply for recovery as a fine.</li>
<li><strong>At the end of the case,</strong> the amount paid is adjusted against the fine or compensation on conviction, and refunded with interest on acquittal.</li>
</ol>
<h2>Time limits</h2>
<ul>
<li><strong>Payment of interim compensation:</strong> 60 days from the order, plus up to 30 days more on sufficient cause (Section 143A(3)).</li>
<li><strong>Refund on acquittal:</strong> 60 days from the order, plus up to 30 days more (Section 143A(4)).</li>
<li><strong>Deposit in appeal:</strong> 60 days from the order, plus up to 30 days more (Section 148(2)).</li>
<li><strong>Appeal against conviction:</strong> 30 days to the Sessions Court and 60 days to the High Court, from the date of the sentence (Article 115(b) of the Limitation Act, 1963).</li>
<li><strong>The complaint itself:</strong> within one month of the cause of action (Section 142(1)(b)).</li>
</ul>
<h2>Rules to remember</h2>
<ul>
<li><strong>It is not automatic.</strong> The court "may" order it, and the order should give reasons.</li>
<li><strong>The cap is 20% of the cheque amount,</strong> not of the total debt or the amount claimed.</li>
<li><strong>Not before the plea or charge.</strong> An application made earlier is premature.</li>
<li><strong>The section names the drawer of the cheque.</strong> Check the latest Supreme Court position before seeking it from a director or partner sued only under Section 141.</li>
<li><strong>Keep proof of every payment.</strong> It reduces any later fine or compensation under Section 143A(6), and the Section 148 deposit comes on top of it.</li>
</ul>
<p>Draft the case from the <a href="/cheque-bounce-complaint-format">cheque bounce complaint format</a>, and check your filing date with the <a href="/limitation-period-cheque-bounce-complaint">limitation period for a cheque bounce complaint</a>.</p>`,
    faq: [
      { q: 'How much interim compensation can be ordered under Section 143A?', a: 'Not more than twenty per cent of the amount of the cheque, under Section 143A(2) of the Negotiable Instruments Act, 1881. The court decides the actual amount.' },
      { q: 'When can interim compensation be ordered in a cheque bounce case?', a: 'In a summary trial or summons case, after the accused pleads not guilty; in any other case, on framing of charge (Section 143A(1)). It is payable within 60 days, extendable by up to 30 days.' },
      { q: 'What happens to interim compensation if the accused is acquitted?', a: 'The court directs the complainant to repay it with interest at the RBI bank rate, within 60 days of the order, extendable by up to 30 days on sufficient cause (Section 143A(4)).' },
    ],
    sources: [
      { label: 'Negotiable Instruments Act, 1881: Sections 138, 141, 142, 143, 143A and 148 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2189' },
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023: Sections 395 and 461 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
      { label: 'Limitation Act, 1963: Schedule, Article 115 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
    ],
    checkedAgainst: 'the Negotiable Instruments Act, 1881 (Sections 143A and 148), the Bharatiya Nagarik Suraksha Sanhita, 2023 and the Limitation Act, 1963',
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'discharge-vs-acquittal',
    kind: 'guide',
    nav: null,
    crumb: 'Discharge vs acquittal',
    updated: '2026-12-01',
    published: '2026-12-01',
    title: 'Discharge vs Acquittal under BNSS: The Difference | DifAi',
    description:
      'Discharge ends a case before charge (Sections 250, 262 BNSS); acquittal comes after trial (Sections 258, 271, 278). Effect, appeal and revision routes.',
    h1: 'Discharge and acquittal: the difference',
    answer:
      'A discharge ends a criminal case before a charge is framed, because the court finds no sufficient ground to proceed (Section 250 BNSS, old 227 CrPC, in sessions cases) or the charge groundless (Section 262, old 239, in warrant cases on a police report). An acquittal is a finding of not guilty after trial. A discharge is not an acquittal, so the bar on a second trial does not apply.',
    body: `
<h2>The difference at a glance (BNSS, 2023)</h2>
<table>
<tr><th>Point</th><th>Discharge</th><th>Acquittal</th></tr>
<tr><td>Stage</td><td>Before a charge is framed, on the record and the documents</td><td>After trial, on the evidence</td></tr>
<tr><td>Sessions case</td><td>Section 250 (old 227): the Judge considers there is not sufficient ground for proceeding against the accused</td><td>Section 255 (old 232): no evidence after the prosecution evidence; Section 258 (old 235): judgment of acquittal</td></tr>
<tr><td>Warrant case on a police report</td><td>Section 262 (old 239): the Magistrate considers the charge groundless</td><td>Section 271 (old 248): the accused is found not guilty after charge</td></tr>
<tr><td>Warrant case on a complaint</td><td>Section 268 (old 245): no case made out after the evidence under Section 267, or the charge groundless at any earlier stage</td><td>Section 271 (old 248)</td></tr>
<tr><td>Summons case</td><td>No charge is framed. In a case not begun on a complaint, a release under Section 281 (old 258) before the main witnesses are examined has the effect of a discharge</td><td>Section 278 (old 255); also Sections 279 and 280 (old 256 and 257), on the complainant\'s absence or withdrawal</td></tr>
<tr><td>Time to apply</td><td>60 days from commitment under Section 232 (Section 250(1)); 60 days from supply of copies under Section 230 (Section 262(1))</td><td>Not applicable</td></tr>
<tr><td>Second trial</td><td>Not barred. A discharge is not an acquittal (Explanation to Section 337, old 300)</td><td>Barred for the same offence, and on the same facts for any other offence for which a different charge could have been made (Section 337(1)), subject to the section\'s exceptions</td></tr>
<tr><td>Challenge</td><td>Revision under Sections 438 and 442 (old 397 and 401)</td><td>Appeal under Section 419 (old 378), or a victim\'s appeal under the proviso to Section 413 (old 372)</td></tr>
</table>
<h2>Seeking a discharge in practice</h2>
<ol>
<li><strong>Mark the 60-day window.</strong> In a sessions case it runs from the date of commitment; in a warrant case on a police report, from the date copies were supplied to the accused.</li>
<li><strong>Work from the prosecution\'s own record.</strong> The Judge considers the record and documents and hears both sides (Section 250(2)); the Magistrate considers the police report and the documents sent with it under Section 193 (Section 262(2)).</li>
<li><strong>Show why no charge can be framed:</strong> the ingredients of the offence are missing, or the material, taken at face value, does not point to the accused.</li>
<li><strong>Ask for a reasoned order.</strong> Both sections require the court to record its reasons for discharging.</li>
<li><strong>If discharge is refused,</strong> a charge is framed and the trial proceeds. In a sessions case, argue again at the close of the prosecution evidence for an acquittal under Section 255.</li>
</ol>
<h2>Challenging the order</h2>
<ul>
<li><strong>Against a discharge:</strong> the State or the complainant may file a revision to the Sessions Court or the High Court. A discharge ends the case, so it is not an interlocutory order.</li>
<li><strong>Against an acquittal by the State:</strong> an appeal under Section 419. An appeal to the High Court needs its leave (Section 419(3)).</li>
<li><strong>Against an acquittal by a complainant:</strong> in a case begun on a complaint, special leave from the High Court first (Section 419(4)).</li>
<li><strong>By a victim:</strong> an appeal against an acquittal under the proviso to Section 413, to the court that ordinarily hears appeals from that court\'s convictions.</li>
<li><strong>Revision cannot convert an acquittal into a conviction</strong> (Section 442(3), old 401(3)).</li>
</ul>
<h2>Time limits</h2>
<ul>
<li><strong>Discharge application:</strong> 60 days (Sections 250(1) and 262(1)). Check how your High Court treats an application filed after the window.</li>
<li><strong>Revision against a discharge:</strong> 90 days from the order (Article 131 of the Limitation Act, 1963).</li>
<li><strong>State appeal against an acquittal:</strong> 90 days from the order (Article 114(a)).</li>
<li><strong>Complainant\'s appeal:</strong> apply for special leave within six months if a public servant, and sixty days in any other case (Section 419(5)); then appeal within 30 days of the grant (Article 114(b)).</li>
<li><strong>Victim\'s appeal:</strong> no article of its own in the Schedule. Check the latest Supreme Court position.</li>
</ul>
<h2>Rules to remember</h2>
<ul>
<li><strong>Discharge is not acquittal.</strong> The bar on a second trial in Section 337 does not protect a discharged accused.</li>
<li><strong>The 60-day window is new in the BNSS.</strong> The CrPC set no period for seeking discharge.</li>
<li><strong>Use the right section for the right case:</strong> 250 for sessions, 262 for warrant cases on a police report, 268 for warrant cases on a complaint.</li>
<li><strong>An acquittal ends the case on the merits.</strong> It can be undone only in appeal, not by a fresh prosecution for the same offence.</li>
<li><strong>Cite both numbers,</strong> for example "Section 262 BNSS (old Section 239 CrPC)".</li>
</ul>
<p>To challenge a discharge, draft from the <a href="/revision-petition-format">revision petition format</a>; for appeal periods, see the <a href="/limitation-period-criminal-appeal">limitation period for a criminal appeal</a>.</p>`,
    faq: [
      { q: 'What is the difference between discharge and acquittal?', a: 'A discharge comes before a charge is framed, when the court finds no sufficient ground to proceed or the charge groundless. An acquittal is a finding of not guilty after trial. Only an acquittal bars a second trial for the same offence (Section 337 BNSS).' },
      { q: 'What is the time limit to file a discharge application under BNSS?', a: 'Sixty days from the date of commitment in a sessions case (Section 250(1) BNSS), and sixty days from the supply of copies of documents in a warrant case on a police report (Section 262(1) BNSS).' },
      { q: 'Can an order of discharge be challenged?', a: 'Yes, by revision to the Sessions Court or the High Court under Sections 438 and 442 BNSS (old 397 and 401 CrPC), within 90 days under Article 131 of the Limitation Act, 1963.' },
    ],
    sources: [
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023: Sections 193, 230, 232, 250, 255, 258, 262, 267, 268, 271, 278 to 281, 337, 413, 419, 438 and 442 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
      { label: 'Limitation Act, 1963: Schedule, Articles 114 and 131 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
    ],
    checkedAgainst: 'the Bharatiya Nagarik Suraksha Sanhita, 2023, the Code of Criminal Procedure, 1973 and the Limitation Act, 1963',
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'domestic-violence-act-reliefs',
    kind: 'guide',
    nav: null,
    crumb: 'DV Act reliefs',
    updated: '2026-12-01',
    published: '2026-12-01',
    title: 'Domestic Violence Act Reliefs: Sections 18 to 23 | DifAi',
    description:
      'DV Act reliefs: protection (s.18), residence (s.19), monetary relief (s.20), custody (s.21), compensation (s.22), interim and ex parte orders (s.23).',
    h1: 'Reliefs under the Domestic Violence Act, 2005',
    answer:
      'Under the Protection of Women from Domestic Violence Act, 2005, an aggrieved woman, a Protection Officer or anyone on her behalf can apply to the Magistrate under Section 12 for protection (Section 18), residence (Section 19), monetary relief (Section 20), custody (Section 21) and compensation (Section 22) orders. Section 23 allows interim and ex parte orders. The Magistrate should try to decide within 60 days of the first hearing.',
    body: `
<h2>The reliefs at a glance</h2>
<table>
<tr><th>Section</th><th>Relief</th><th>What the Magistrate can order</th></tr>
<tr><td>18</td><td>Protection order</td><td>On being prima facie satisfied that domestic violence has taken place or is likely to, prohibit the respondent from committing or aiding any act of domestic violence; entering her place of work, school or other place she frequents; communicating with her in any form; alienating assets or operating bank lockers or accounts, including her stridhan, without the Magistrate\'s leave; and causing violence to her dependants, relatives or helpers.</td></tr>
<tr><td>19</td><td>Residence order</td><td>Restrain the respondent from dispossessing her from the shared household, whether or not he has a legal or equitable interest in it; direct him to remove himself; restrain him or his relatives from entering her portion; restrain sale or encumbrance; or direct him to secure alternate accommodation of the same level or pay its rent. The Magistrate may also direct return of her stridhan or other property.</td></tr>
<tr><td>20</td><td>Monetary relief</td><td>Expenses and losses caused by the violence to her and any child: loss of earnings, medical expenses, loss from destruction, damage or removal of property, and maintenance for her and her children, including in addition to maintenance under Section 125 CrPC (now Section 144 BNSS). It must be adequate, fair, reasonable and consistent with her standard of living; it may be lump sum or monthly.</td></tr>
<tr><td>21</td><td>Custody order</td><td>Temporary custody of any child to her, at any stage of the hearing, with arrangements for the respondent to visit. Visits may be refused if they would harm the child.</td></tr>
<tr><td>22</td><td>Compensation order</td><td>Compensation and damages for injuries, including mental torture and emotional distress, caused by the acts of domestic violence. This is in addition to the other reliefs.</td></tr>
<tr><td>23</td><td>Interim and ex parte orders</td><td>Any interim order the Magistrate thinks just and proper. If the application prima facie discloses that the respondent is committing or has committed domestic violence, or is likely to, an ex parte order under Sections 18 to 22 on her affidavit.</td></tr>
</table>
<h2>The Protection Officer and the DIR</h2>
<ul>
<li><strong>Protection Officer:</strong> appointed by the State Government under Section 8, and as far as possible a woman. Under Section 9, the officer assists the Magistrate and helps the aggrieved woman get legal aid, medical help and shelter.</li>
<li><strong>Domestic incident report (DIR):</strong> the report the Protection Officer makes to the Magistrate on receiving a complaint of domestic violence (Section 2(e) and Section 9). It is made in Form I of the Protection of Women from Domestic Violence Rules, 2006.</li>
<li><strong>The Magistrate must consider any DIR</strong> received from the Protection Officer or a service provider before passing an order (proviso to Section 12(1)).</li>
</ul>
<h2>How the application works in practice</h2>
<ol>
<li><strong>Choose the court (Section 27):</strong> a Judicial Magistrate of the first class or Metropolitan Magistrate where she lives, even temporarily, or works; where the respondent lives or works; or where the cause of action arose.</li>
<li><strong>File the application under Section 12</strong> in Form II of the 2006 Rules, or close to it, with the domestic relationship, the shared household, the incidents with dates and the reliefs sought.</li>
<li><strong>Ask for interim or ex parte relief</strong> under Section 23 with a supporting affidavit, in Form III of the Rules for an ex parte order.</li>
<li><strong>First hearing:</strong> the Magistrate fixes it, ordinarily within three days of receiving the application (Section 12(4)). The notice goes to the respondent through the Protection Officer (Section 13).</li>
<li><strong>Disclose other cases.</strong> If she has obtained relief in any other proceeding, such as maintenance, she must tell the Magistrate (Section 26(3)).</li>
<li><strong>Enforce the order.</strong> Breach of a protection order or interim protection order is an offence under Section 31, punishable with up to one year, a fine of up to twenty thousand rupees, or both.</li>
</ol>
<h2>Time limits</h2>
<ul>
<li><strong>First hearing:</strong> ordinarily within three days of the court receiving the application (Section 12(4)).</li>
<li><strong>Disposal:</strong> the Magistrate shall endeavour to dispose of the application within sixty days of the first hearing (Section 12(5)).</li>
<li><strong>Appeal:</strong> to the Court of Session within thirty days from the date the order is served on the aggrieved person or the respondent, whichever is later (Section 29).</li>
<li><strong>Filing:</strong> the Act sets no period for a Section 12 application. Explain any delay in the facts.</li>
</ul>
<h2>Rules to remember</h2>
<ul>
<li><strong>Ask for every relief needed in one application.</strong> Section 12 allows "one or more reliefs".</li>
<li><strong>No removal order against a woman.</strong> A direction to remove oneself from the shared household cannot be passed against a woman (proviso to Section 19(1)).</li>
<li><strong>Monetary relief can sit with Section 144 BNSS maintenance,</strong> but disclose the other order so the amounts can be set off sensibly.</li>
<li><strong>The same reliefs can be sought in a civil, family or criminal court</strong> in a pending case between the parties (Section 26).</li>
<li><strong>Orders can be changed.</strong> On a change in circumstances, the Magistrate may alter, modify or revoke an order (Section 25(2)).</li>
</ul>
<p>Draft the application from the <a href="/domestic-violence-complaint-format">domestic violence complaint format</a>; for maintenance under the criminal code, see the <a href="/maintenance-petition-format">maintenance petition format</a>.</p>`,
    faq: [
      { q: 'What reliefs can be claimed under the Domestic Violence Act?', a: 'A protection order (Section 18), residence order (Section 19), monetary relief including maintenance (Section 20), temporary custody of children (Section 21) and compensation (Section 22), with interim and ex parte orders under Section 23.' },
      { q: 'Within how many days should a DV case be decided?', a: 'Under Section 12(5) of the Protection of Women from Domestic Violence Act, 2005, the Magistrate shall endeavour to dispose of the application within sixty days of its first hearing. The first hearing is ordinarily within three days of filing.' },
      { q: 'What is the limitation for appeal against a DV Act order?', a: 'Thirty days under Section 29, from the date the Magistrate\'s order is served on the aggrieved person or the respondent, whichever is later. The appeal lies to the Court of Session.' },
    ],
    sources: [
      { label: 'Protection of Women from Domestic Violence Act, 2005: Sections 2, 8, 9, 12, 13, 18 to 23, 25 to 27, 29 and 31 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2021' },
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023: Section 144 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
    ],
    checkedAgainst: 'the Protection of Women from Domestic Violence Act, 2005 and the Protection of Women from Domestic Violence Rules, 2006',
    cta: 'Draft your next matter in DifAi',
  },
  {
    slug: 'madras-high-court-case-status',
    kind: 'guide',
    nav: null,
    crumb: 'Madras High Court status',
    updated: '2026-12-01',
    published: '2026-12-01',
    title: 'Madras High Court Case Status by CNR | DifAi',
    description:
      'Check Madras High Court case status by CNR on eCourts for the Principal Bench at Chennai or the Madurai Bench, and track hearing dates in DifAi.',
    h1: 'Madras High Court case status by CNR number',
    answer:
      'To check a Madras High Court case, open hcservices.ecourts.gov.in, choose Madras High Court and its bench, the Principal Bench at Chennai or the Madurai Bench, and search by the 16-character CNR number, case number or party name. Principal Bench CNR numbers begin with HCMA01. DifAi can track the case by CNR and update the next hearing date twice a day.',
    body: `
<h2>Madras High Court on eCourts</h2>
<table>
<tr><th>Point</th><th>Detail</th></tr>
<tr><td>Name on eCourts</td><td>Madras High Court</td></tr>
<tr><td>Territory</td><td>Tamil Nadu and the Union Territory of Puducherry</td></tr>
<tr><td>Benches listed on eCourts</td><td><ul><li>Principal Bench of Madras High Court, at Chennai</li><li>Madurai Bench of Madras High Court, at Madurai</li></ul></td></tr>
<tr><td>CNR number</td><td>16 characters. CNR numbers of the Principal Bench begin with <strong>HCMA01</strong>, followed by 10 digits that end with the year of filing.</td></tr>
<tr><td>Where to search</td><td><a href="https://hcservices.ecourts.gov.in/" rel="noopener">hcservices.ecourts.gov.in</a> or the eCourts Services app</td></tr>
</table>
<h2>How to check the case status</h2>
<ol>
<li><strong>Open the High Court services site</strong> at hcservices.ecourts.gov.in, or the eCourts Services app.</li>
<li><strong>Choose the court and bench:</strong> Madras High Court, then the bench. Pick the bench where the case was filed. A case at the Madurai Bench will not be found under the Principal Bench.</li>
<li><strong>Search by CNR number</strong> if you have it: all 16 characters, without hyphens or spaces.</li>
<li><strong>No CNR?</strong> Use Case Status and search by case type, number and year, by party name, by advocate name or by filing number. The result shows the CNR; note it for next time.</li>
<li><strong>Type the captcha</strong> and open the case to see its status.</li>
</ol>
<h2>What the status shows</h2>
<p>The next hearing date, the stage of the case, the bench and judge, the parties and advocates, the hearing history, and orders where the court has uploaded them.</p>
<h2>Tracking Madras High Court cases in DifAi</h2>
<ul>
<li><strong>Add the CNR once.</strong> DifAi links the matter to the case on eCourts.</li>
<li><strong>Twice a day,</strong> at 9 AM and 7 PM IST, DifAi checks eCourts and updates the next hearing date and stage.</li>
<li><strong>One summary</strong> of what changed across all your cases after each check, and a reminder before each hearing.</li>
<li><strong>If eCourts is down,</strong> DifAi retries every 30 minutes instead of giving up.</li>
</ul>
<h2>Rules to remember</h2>
<ul>
<li><strong>The CNR never changes</strong> for the life of the case, even when the case number does.</li>
<li><strong>Use the right bench.</strong> A search under the wrong bench returns no record.</li>
<li><strong>A case number is not a CNR.</strong> "WP 1234/2024" is searched under Case Status; only the 16-character code works in the CNR search.</li>
</ul>
<p>For District Court cases and SMS status, see <a href="/case-status-by-cnr-number">how to check case status by CNR number</a>; for automatic tracking, see <a href="/ecourts-case-status">eCourts case tracking in DifAi</a>.</p>`,
    faq: [
      { q: 'How do I check Madras High Court case status by CNR?', a: 'Open hcservices.ecourts.gov.in, choose Madras High Court and the bench, select the CNR Number search, enter the 16-character CNR without spaces, type the captcha and search.' },
      { q: 'What do Madras High Court CNR numbers look like?', a: 'They are 16 characters. CNR numbers of the Principal Bench begin with HCMA01, followed by digits ending with the year of filing.' },
      { q: 'Can DifAi track Madras High Court cases?', a: 'Yes. Add the case\'s CNR number to the matter and DifAi checks eCourts twice a day, updates the next hearing date and stage, and reminds you before each hearing.' },
    ],
    sources: [
      { label: 'eCourts High Court services (hcservices.ecourts.gov.in)', url: 'https://hcservices.ecourts.gov.in/' },
      { label: 'eCourts portal (ecourts.gov.in)', url: 'https://ecourts.gov.in/ecourts2.0/' },
    ],
    checkedAgainst: 'the eCourts High Court services on 1 December 2026',
    cta: 'Track your High Court cases with DifAi',
  },
  {
    slug: 'karnataka-high-court-case-status',
    kind: 'guide',
    nav: null,
    crumb: 'Karnataka High Court status',
    updated: '2026-12-01',
    published: '2026-12-01',
    title: 'Karnataka High Court Case Status by CNR | DifAi',
    description:
      'Check Karnataka High Court case status by CNR on eCourts for the Bengaluru, Dharwad or Kalaburagi bench, and track hearing dates in DifAi.',
    h1: 'High Court of Karnataka case status by CNR number',
    answer:
      'To check a Karnataka High Court case, open hcservices.ecourts.gov.in, choose High Court of Karnataka and its bench, Bengaluru, Dharwad or Kalaburagi, and search by the 16-character CNR number, case number or party name. CNR numbers of the Principal Bench at Bengaluru begin with KAHC01. DifAi can track the case by CNR and update the next hearing date twice a day.',
    body: `
<h2>High Court of Karnataka on eCourts</h2>
<table>
<tr><th>Point</th><th>Detail</th></tr>
<tr><td>Name on eCourts</td><td>High Court of Karnataka</td></tr>
<tr><td>Territory</td><td>the State of Karnataka</td></tr>
<tr><td>Benches listed on eCourts</td><td><ul><li>Principal Bench at Bengaluru</li><li>Bench at Dharwad</li><li>Bench at Kalaburagi</li></ul></td></tr>
<tr><td>CNR number</td><td>16 characters. CNR numbers of the Principal Bench at Bengaluru begin with <strong>KAHC01</strong>, followed by 10 digits that end with the year of filing.</td></tr>
<tr><td>Where to search</td><td><a href="https://hcservices.ecourts.gov.in/" rel="noopener">hcservices.ecourts.gov.in</a> or the eCourts Services app</td></tr>
</table>
<h2>How to check the case status</h2>
<ol>
<li><strong>Open the High Court services site</strong> at hcservices.ecourts.gov.in, or the eCourts Services app.</li>
<li><strong>Choose the court and bench:</strong> High Court of Karnataka, then the bench. Pick the bench where the case was filed: Bengaluru, Dharwad or Kalaburagi. Each bench keeps its own case numbers.</li>
<li><strong>Search by CNR number</strong> if you have it: all 16 characters, without hyphens or spaces.</li>
<li><strong>No CNR?</strong> Use Case Status and search by case type, number and year, by party name, by advocate name or by filing number. The result shows the CNR; note it for next time.</li>
<li><strong>Type the captcha</strong> and open the case to see its status.</li>
</ol>
<h2>What the status shows</h2>
<p>The next hearing date, the stage of the case, the bench and judge, the parties and advocates, the hearing history, and orders where the court has uploaded them.</p>
<h2>Tracking High Court of Karnataka cases in DifAi</h2>
<ul>
<li><strong>Add the CNR once.</strong> DifAi links the matter to the case on eCourts.</li>
<li><strong>Twice a day,</strong> at 9 AM and 7 PM IST, DifAi checks eCourts and updates the next hearing date and stage.</li>
<li><strong>One summary</strong> of what changed across all your cases after each check, and a reminder before each hearing.</li>
<li><strong>If eCourts is down,</strong> DifAi retries every 30 minutes instead of giving up.</li>
</ul>
<h2>Rules to remember</h2>
<ul>
<li><strong>The CNR never changes</strong> for the life of the case, even when the case number does.</li>
<li><strong>Use the right bench.</strong> A search under the wrong bench returns no record.</li>
<li><strong>A case number is not a CNR.</strong> "WP 1234/2024" is searched under Case Status; only the 16-character code works in the CNR search.</li>
</ul>
<p>For District Court cases and SMS status, see <a href="/case-status-by-cnr-number">how to check case status by CNR number</a>; for automatic tracking, see <a href="/ecourts-case-status">eCourts case tracking in DifAi</a>.</p>`,
    faq: [
      { q: 'How do I check High Court of Karnataka case status by CNR?', a: 'Open hcservices.ecourts.gov.in, choose High Court of Karnataka and the bench, select the CNR Number search, enter the 16-character CNR without spaces, type the captcha and search.' },
      { q: 'What do High Court of Karnataka CNR numbers look like?', a: 'They are 16 characters. CNR numbers of the Principal Bench at Bengaluru begin with KAHC01, followed by digits ending with the year of filing.' },
      { q: 'Can DifAi track High Court of Karnataka cases?', a: 'Yes. Add the case\'s CNR number to the matter and DifAi checks eCourts twice a day, updates the next hearing date and stage, and reminds you before each hearing.' },
    ],
    sources: [
      { label: 'eCourts High Court services (hcservices.ecourts.gov.in)', url: 'https://hcservices.ecourts.gov.in/' },
      { label: 'eCourts portal (ecourts.gov.in)', url: 'https://ecourts.gov.in/ecourts2.0/' },
    ],
    checkedAgainst: 'the eCourts High Court services on 1 December 2026',
    cta: 'Track your High Court cases with DifAi',
  },
  {
    slug: 'kerala-high-court-case-status',
    kind: 'guide',
    nav: null,
    crumb: 'Kerala High Court status',
    updated: '2026-12-01',
    published: '2026-12-01',
    title: 'Kerala High Court Case Status by CNR | DifAi',
    description:
      'Check Kerala High Court case status by CNR on eCourts: the 16-character CNR, case number or party search, and tracking hearing dates in DifAi.',
    h1: 'High Court of Kerala case status by CNR number',
    answer:
      'To check a Kerala High Court case, open hcservices.ecourts.gov.in, choose High Court of Kerala and its single bench at Ernakulam, and search by the 16-character CNR number, case number or party name. Kerala High Court CNR numbers begin with KLHC01. DifAi can track the case by CNR and update the next hearing date twice a day, with one summary of changes.',
    body: `
<h2>High Court of Kerala on eCourts</h2>
<table>
<tr><th>Point</th><th>Detail</th></tr>
<tr><td>Name on eCourts</td><td>High Court of Kerala</td></tr>
<tr><td>Territory</td><td>the State of Kerala and the Union Territory of Lakshadweep</td></tr>
<tr><td>Benches listed on eCourts</td><td><ul><li>High Court of Kerala, at Ernakulam, Kochi (one seat, no other bench)</li></ul></td></tr>
<tr><td>CNR number</td><td>16 characters. CNR numbers of the High Court begin with <strong>KLHC01</strong>, followed by 10 digits that end with the year of filing.</td></tr>
<tr><td>Where to search</td><td><a href="https://hcservices.ecourts.gov.in/" rel="noopener">hcservices.ecourts.gov.in</a> or the eCourts Services app</td></tr>
</table>
<h2>How to check the case status</h2>
<ol>
<li><strong>Open the High Court services site</strong> at hcservices.ecourts.gov.in, or the eCourts Services app.</li>
<li><strong>Choose the court and bench:</strong> High Court of Kerala, then the bench. The High Court of Kerala sits only at Ernakulam, so there is one bench to choose.</li>
<li><strong>Search by CNR number</strong> if you have it: all 16 characters, without hyphens or spaces.</li>
<li><strong>No CNR?</strong> Use Case Status and search by case type, number and year, by party name, by advocate name or by filing number. The result shows the CNR; note it for next time.</li>
<li><strong>Type the captcha</strong> and open the case to see its status.</li>
</ol>
<h2>What the status shows</h2>
<p>The next hearing date, the stage of the case, the bench and judge, the parties and advocates, the hearing history, and orders where the court has uploaded them.</p>
<h2>Tracking High Court of Kerala cases in DifAi</h2>
<ul>
<li><strong>Add the CNR once.</strong> DifAi links the matter to the case on eCourts.</li>
<li><strong>Twice a day,</strong> at 9 AM and 7 PM IST, DifAi checks eCourts and updates the next hearing date and stage.</li>
<li><strong>One summary</strong> of what changed across all your cases after each check, and a reminder before each hearing.</li>
<li><strong>If eCourts is down,</strong> DifAi retries every 30 minutes instead of giving up.</li>
</ul>
<h2>Rules to remember</h2>
<ul>
<li><strong>The CNR never changes</strong> for the life of the case, even when the case number does.</li>
<li><strong>Use the right bench.</strong> A search under the wrong bench returns no record.</li>
<li><strong>A case number is not a CNR.</strong> "WP 1234/2024" is searched under Case Status; only the 16-character code works in the CNR search.</li>
</ul>
<p>For District Court cases and SMS status, see <a href="/case-status-by-cnr-number">how to check case status by CNR number</a>; for automatic tracking, see <a href="/ecourts-case-status">eCourts case tracking in DifAi</a>.</p>`,
    faq: [
      { q: 'How do I check High Court of Kerala case status by CNR?', a: 'Open hcservices.ecourts.gov.in, choose High Court of Kerala and the bench, select the CNR Number search, enter the 16-character CNR without spaces, type the captcha and search.' },
      { q: 'What do High Court of Kerala CNR numbers look like?', a: 'They are 16 characters. CNR numbers of the High Court begin with KLHC01, followed by digits ending with the year of filing.' },
      { q: 'Can DifAi track High Court of Kerala cases?', a: 'Yes. Add the case\'s CNR number to the matter and DifAi checks eCourts twice a day, updates the next hearing date and stage, and reminds you before each hearing.' },
    ],
    sources: [
      { label: 'eCourts High Court services (hcservices.ecourts.gov.in)', url: 'https://hcservices.ecourts.gov.in/' },
      { label: 'eCourts portal (ecourts.gov.in)', url: 'https://ecourts.gov.in/ecourts2.0/' },
    ],
    checkedAgainst: 'the eCourts High Court services on 1 December 2026',
    cta: 'Track your High Court cases with DifAi',
  },
  {
    slug: 'andhra-pradesh-high-court-case-status',
    kind: 'guide',
    nav: null,
    crumb: 'AP High Court status',
    updated: '2026-12-01',
    published: '2026-12-01',
    title: 'Andhra Pradesh High Court Case Status by CNR | DifAi',
    description:
      'Check Andhra Pradesh High Court case status by CNR on eCourts: the CNR, case number or party search, and tracking hearing dates in DifAi.',
    h1: 'High Court of Andhra Pradesh case status by CNR number',
    answer:
      'To check an Andhra Pradesh High Court case, open hcservices.ecourts.gov.in, choose High Court of Andhra Pradesh and its Principal Bench at Amaravati, and search by the 16-character CNR number, case number or party name. Its CNR numbers begin with APHC01. DifAi can track the case by CNR and update the next hearing date twice a day.',
    body: `
<h2>High Court of Andhra Pradesh on eCourts</h2>
<table>
<tr><th>Point</th><th>Detail</th></tr>
<tr><td>Name on eCourts</td><td>High Court of Andhra Pradesh</td></tr>
<tr><td>Territory</td><td>the State of Andhra Pradesh</td></tr>
<tr><td>Benches listed on eCourts</td><td><ul><li>Principal Bench, at Amaravati</li></ul></td></tr>
<tr><td>CNR number</td><td>16 characters. CNR numbers of the High Court begin with <strong>APHC01</strong>, followed by 10 digits that end with the year of filing.</td></tr>
<tr><td>Where to search</td><td><a href="https://hcservices.ecourts.gov.in/" rel="noopener">hcservices.ecourts.gov.in</a> or the eCourts Services app</td></tr>
</table>
<h2>How to check the case status</h2>
<ol>
<li><strong>Open the High Court services site</strong> at hcservices.ecourts.gov.in, or the eCourts Services app.</li>
<li><strong>Choose the court and bench:</strong> High Court of Andhra Pradesh, then the bench. eCourts lists one bench for this High Court, the Principal Bench at Amaravati.</li>
<li><strong>Search by CNR number</strong> if you have it: all 16 characters, without hyphens or spaces.</li>
<li><strong>No CNR?</strong> Use Case Status and search by case type, number and year, by party name, by advocate name or by filing number. The result shows the CNR; note it for next time.</li>
<li><strong>Type the captcha</strong> and open the case to see its status.</li>
</ol>
<h2>What the status shows</h2>
<p>The next hearing date, the stage of the case, the bench and judge, the parties and advocates, the hearing history, and orders where the court has uploaded them.</p>
<h2>Tracking High Court of Andhra Pradesh cases in DifAi</h2>
<ul>
<li><strong>Add the CNR once.</strong> DifAi links the matter to the case on eCourts.</li>
<li><strong>Twice a day,</strong> at 9 AM and 7 PM IST, DifAi checks eCourts and updates the next hearing date and stage.</li>
<li><strong>One summary</strong> of what changed across all your cases after each check, and a reminder before each hearing.</li>
<li><strong>If eCourts is down,</strong> DifAi retries every 30 minutes instead of giving up.</li>
</ul>
<h2>Rules to remember</h2>
<ul>
<li><strong>The CNR never changes</strong> for the life of the case, even when the case number does.</li>
<li><strong>Use the right bench.</strong> A search under the wrong bench returns no record.</li>
<li><strong>A case number is not a CNR.</strong> "WP 1234/2024" is searched under Case Status; only the 16-character code works in the CNR search.</li>
</ul>
<p>For District Court cases and SMS status, see <a href="/case-status-by-cnr-number">how to check case status by CNR number</a>; for automatic tracking, see <a href="/ecourts-case-status">eCourts case tracking in DifAi</a>.</p>`,
    faq: [
      { q: 'How do I check High Court of Andhra Pradesh case status by CNR?', a: 'Open hcservices.ecourts.gov.in, choose High Court of Andhra Pradesh and the bench, select the CNR Number search, enter the 16-character CNR without spaces, type the captcha and search.' },
      { q: 'What do High Court of Andhra Pradesh CNR numbers look like?', a: 'They are 16 characters. CNR numbers of the High Court begin with APHC01, followed by digits ending with the year of filing.' },
      { q: 'Can DifAi track High Court of Andhra Pradesh cases?', a: 'Yes. Add the case\'s CNR number to the matter and DifAi checks eCourts twice a day, updates the next hearing date and stage, and reminds you before each hearing.' },
    ],
    sources: [
      { label: 'eCourts High Court services (hcservices.ecourts.gov.in)', url: 'https://hcservices.ecourts.gov.in/' },
      { label: 'eCourts portal (ecourts.gov.in)', url: 'https://ecourts.gov.in/ecourts2.0/' },
    ],
    checkedAgainst: 'the eCourts High Court services on 1 December 2026',
    cta: 'Track your High Court cases with DifAi',
  },
  {
    slug: 'mutual-consent-divorce-petition-format',
    kind: 'format',
    crumb: 'Mutual consent divorce format',
    updated: '2026-12-01',
    published: '2026-12-01',
    draft: true,
    title: 'Mutual Consent Divorce Petition Format, 13B | DifAi',
    description: `Joint petition format for mutual consent divorce under Section 13B(1) HMA: separation, settlement, joint affidavit. ${FREE}`,
    h1: 'Mutual consent divorce petition format under Section 13B(1)',
    answer:
      'A mutual consent divorce petition is the joint petition, or first motion, that both spouses present under Section 13B(1) of the Hindu Marriage Act, 1955. It states that they have lived separately for one year or more, cannot live together and have agreed to end the marriage. It sets out the settlement on alimony, custody and property, the Section 19 jurisdiction, the prayer and a joint affidavit.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses for the first motion, with Family Court numbering (F.C.O.P.) as the example. Where no Family Court has been set up, the petition goes to the District Court, where it is often numbered H.M.O.P.</p>
<pre class="format">IN THE COURT OF THE [PRINCIPAL JUDGE, FAMILY COURT], [CITY]

F.C.O.P. No. ______ of [Year]

1. [Name of petitioner 1], Hindu, aged about [__] years,
   residing at [address].
2. [Name of petitioner 2], Hindu, aged about [__] years,
   residing at [address].
                                                ... Petitioners

JOINT PETITION FILED UNDER SECTION 13B OF THE HINDU MARRIAGE ACT,
1955 FOR DISSOLUTION OF MARRIAGE BY A DECREE OF DIVORCE BY MUTUAL
CONSENT - FIRST MOTION

MOST RESPECTFULLY SHOWETH:

1. Both the petitioners are Hindus and are governed by the Hindu
   Marriage Act, 1955. The marriage between [petitioner 1] and
   [petitioner 2] was solemnised on [date of marriage] at [place
   of marriage].

2. The parties have been living separately since [date of
   separation], a period of one year or more.

3. The parties have not been able to live together.

4. The parties have mutually agreed that the marriage should be
   dissolved.

5. SETTLEMENT:
   - Maintenance / alimony: [terms, or "does not arise"].
   - Custody: [terms for each child, or "does not arise"].
   - Property / streedhan: [terms, or "does not arise"].

6. The consent of each petitioner has not been obtained by force,
   fraud or undue influence.

7. This petition is not presented or prosecuted in collusion
   between the parties, and there has been no unnecessary or
   improper delay in instituting it.

8. No other proceeding between the parties in respect of the
   marriage is pending before any court. [Confirm before filing]

9. This Hon'ble Court has jurisdiction to entertain this petition
   under Section 19 of the Hindu Marriage Act, 1955 [ground, e.g.
   the marriage having been solemnised at (place), within its
   local limits].

PRAYER

It is therefore prayed that this Hon'ble Court may be pleased to:
(a) record the statements of the parties on this first motion
    under Section 13B(1) of the Hindu Marriage Act, 1955;
(b) on the motion of both the parties made not earlier than six
    months and not later than eighteen months after the
    presentation of this petition, or on waiver of that period,
    pass a decree of divorce by mutual consent under Section
    13B(2) of the said Act dissolving the marriage between the
    petitioners solemnised on [date of marriage]; and
(c) pass such further or other orders as this Hon'ble Court may
    deem fit and proper in the circumstances of the case, and
    thus render justice.

Place: [Place]
Date:  [Date]                            Counsel for the Petitioners

Verified and affirmed jointly by [petitioner 1] and [petitioner 2]
as deponents, at [Place].

PETITIONER NO. 1                                PETITIONER NO. 2

JOINT AFFIDAVIT OF THE PETITIONERS FILED IN SUPPORT OF THE PETITION

We, 1. [Name], [age, parentage and address], and 2. [Name], [age,
parentage and address], do hereby jointly and solemnly affirm and
sincerely state as follows:

1. We are the petitioners herein and as such we are well
   acquainted with the facts of the case. We are competent to
   swear to this affidavit.
2. The facts stated in the accompanying petition are true to our
   knowledge, information and belief, and we adopt them as part
   of this affidavit.
3. For the reasons stated therein, we pray that this Hon'ble
   Court may be pleased to grant the relief prayed for in the
   petition, and thus render justice.

VERIFICATION: We, the deponents above named, verify that the
contents of this affidavit are true and correct to our knowledge,
information and belief, and that nothing material has been
concealed.

Solemnly affirmed at [Place] on this the ____ day of
____________, 20____, and signed their names in my presence.

DEPONENT NO. 1                                  DEPONENT NO. 2
BEFORE ME,
ADVOCATE / NOTARY PUBLIC</pre>
<h2>Parts of a mutual consent divorce petition</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The Family Court, the case number left blank for the registry, and both spouses as petitioners 1 and 2. There is no respondent.</td></tr>
<tr><td>Marriage</td><td>That both are Hindus governed by the Act, and the date and place of the marriage.</td></tr>
<tr><td>Separation</td><td>The date the parties began living separately. It must be one year or more before the petition is presented. DifAi checks this and will not draft the petition if the year is not complete.</td></tr>
<tr><td>Grounds</td><td>The three averments of Section 13B(1): living separately for a year or more, unable to live together, and mutual agreement to dissolve the marriage.</td></tr>
<tr><td>Settlement</td><td>Maintenance or alimony, custody of children, and property or streedhan. Address each head, even if only to record that it does not arise. DifAi will not draft the petition if a head is left out.</td></tr>
<tr><td>Section 23 averments</td><td>Consent not obtained by force, fraud or undue influence, no collusion, and no unnecessary or improper delay.</td></tr>
<tr><td>Other proceedings</td><td>That no other proceeding about the marriage is pending, or the details of any that is. Confirm this before filing.</td></tr>
<tr><td>Jurisdiction</td><td>The limb of Section 19 relied on, such as where the marriage was solemnised or where the parties last resided together.</td></tr>
<tr><td>Prayer</td><td>To record the first motion now, and to pass the decree on the second motion under Section 13B(2).</td></tr>
<tr><td>Joint affidavit</td><td>Sworn by both petitioners together, adopting the facts in the petition. DifAi requires it.</td></tr>
</table>
<h2>Rules for the first motion</h2>
<table>
<tr><th>Point</th><th>Rule</th></tr>
<tr><td>Who presents it</td><td>Both parties to the marriage, together, in one petition (Section 13B(1), Hindu Marriage Act).</td></tr>
<tr><td>Which court</td><td>The court with jurisdiction under Section 19 of the Hindu Marriage Act. Where a Family Court is set up for the area, only the Family Court hears it (Sections 7 and 8, Family Courts Act, 1984).</td></tr>
<tr><td>Bars to relief</td><td>Under Section 23(1), the court must be satisfied that consent was not obtained by force, fraud or undue influence, that there is no collusion, and that there was no unnecessary or improper delay.</td></tr>
<tr><td>Reconciliation</td><td>The court must first try to bring about a reconciliation where the nature of the case allows (Section 23(2), Hindu Marriage Act), and a Family Court must make efforts for a settlement (Section 9, Family Courts Act). Expect counselling or mediation.</td></tr>
<tr><td>What happens next</td><td>The court records the statements of the parties. The decree comes only on the second motion of both parties, made not earlier than six months and not later than eighteen months after the petition was presented (Section 13B(2)).</td></tr>
<tr><td>Other marriages</td><td>This format is for marriages under the Hindu Marriage Act. A marriage under the Special Marriage Act, 1954 uses Section 28 of that Act.</td></tr>
</table>
<p>Diary the six-month and eighteen-month dates on the day the petition is presented, for example in your <a href="/advocate-diary">advocate diary</a>.</p>
<h2>Mutual consent divorce petition format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished petition and joint affidavit as a Word file and as a PDF. A mutual consent divorce petition is a Family Court or District Court document, so DifAi can also give it in any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. Use the language your court accepts.</p>
<h2>Draft it in DifAi</h2>
<p>Give DifAi the marriage and separation dates and the settlement terms, and it drafts the petition and joint affidavit in this layout. It asks for anything missing and never invents facts: an address or age you have not given stays as a marked blank. Download it in Word or PDF, read the full procedure in the <a href="/mutual-consent-divorce-section-13b">Section 13B guide</a>, and see contested petitions in the <a href="/divorce-petition-format">divorce petition format</a>.</p>`,
    faq: [
      { q: 'How long must spouses live apart before a mutual consent divorce petition?', a: 'One year or more before the joint petition is presented, under Section 13B(1) of the Hindu Marriage Act, 1955. The petition must also state that they cannot live together and have agreed that the marriage should be dissolved.' },
      { q: 'Does presenting the joint petition dissolve the marriage?', a: 'No. The first motion starts the process. The decree is passed only on the second motion of both parties under Section 13B(2), made between six and eighteen months after the petition was presented, if it has not been withdrawn.' },
      { q: 'Where is a mutual consent divorce petition filed?', a: 'In the Family Court where one has been set up for the area, otherwise in the District Court. The court must have jurisdiction under Section 19 of the Hindu Marriage Act, for example where the marriage was solemnised or where the parties last resided together.' },
    ],
    sources: [
      { label: 'Hindu Marriage Act, 1955, Sections 13B, 19 and 23 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1560' },
      { label: 'Family Courts Act, 1984, Sections 7, 8 and 9 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1844' },
    ],
    checkedAgainst: 'the Hindu Marriage Act, 1955 (Sections 13B, 19 and 23) and the Family Courts Act, 1984 (Sections 7, 8 and 9)',
    cta: 'Draft a mutual consent divorce petition with DifAi',
  },
  {
    slug: 'second-motion-mutual-divorce-format',
    kind: 'format',
    crumb: 'Second motion format',
    updated: '2026-12-01',
    published: '2026-12-01',
    draft: true,
    title: 'Second Motion Format for Mutual Divorce, 13B(2) | DifAi',
    description: `Second motion format for mutual consent divorce under Section 13B(2) HMA, moved 6 to 18 months after the petition. ${FREE}`,
    h1: 'Second motion format for mutual consent divorce under Section 13B(2)',
    answer:
      'The second motion is the joint motion both spouses make under Section 13B(2) of the Hindu Marriage Act, 1955, not earlier than six months and not later than eighteen months after the first-motion petition was presented. It is filed in the same case. It reaffirms their consent, records that the settlement is carried out and that there is no collusion, and prays for a decree dissolving the marriage.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses for the second motion, with Family Court numbering (F.C.O.P.) as the example. It carries the number of the first-motion petition, because it is moved in the same proceeding.</p>
<pre class="format">IN THE COURT OF THE [PRINCIPAL JUDGE, FAMILY COURT], [CITY]

F.C.O.P. No. [number of the first-motion petition] of [Year]

1. [Name of petitioner 1]
2. [Name of petitioner 2]                       ... Petitioners

JOINT PETITION FILED UNDER SECTION 13B OF THE HINDU MARRIAGE ACT,
1955 FOR DISSOLUTION OF MARRIAGE BY A DECREE OF DIVORCE BY MUTUAL
CONSENT - SECOND MOTION

MOST RESPECTFULLY SHOWETH:

1. This second motion is in continuation of the first-motion
   order dated [date of the first-motion order] in F.C.O.P.
   No. [__] of [Year], between [petitioner 1] and [petitioner 2].
   Their marriage was solemnised on [date of marriage] at [place
   of marriage], and they have lived separately since [date of
   separation].

2. The parties reaffirm their mutual consent to the dissolution
   of the marriage.

3. This petition is not presented or prosecuted in collusion
   between the parties.

4. No other proceeding between the parties in respect of the
   marriage is pending before any court. [Confirm before filing]

5. Compliance with the settlement terms: [the settlement has been
   implemented / the settlement is being implemented as
   recorded].

6. This second motion is moved within eighteen months of the
   presentation of the first-motion petition on [date of
   presentation], as required by Section 13B(2) of the Hindu
   Marriage Act, 1955.

[7. Only where moved before six months: an application to waive
    the six-month period is filed with this motion, the
    settlement having already been implemented.]

PRAYER

It is therefore prayed that this Hon'ble Court may be pleased to:
(a) pass a decree of divorce by mutual consent under Section
    13B(2) of the Hindu Marriage Act, 1955, dissolving the
    marriage between the parties; and
(b) pass such further or other orders as this Hon'ble Court may
    deem fit and proper in the circumstances of the case, and
    thus render justice.

Place: [Place]
Date:  [Date]                            Counsel for the Petitioners

PETITIONER NO. 1                                PETITIONER NO. 2

JOINT AFFIDAVIT OF THE PETITIONERS FILED IN SUPPORT OF THE PETITION

We, 1. [Name], [age, parentage and address], and 2. [Name], [age,
parentage and address], do hereby jointly and solemnly affirm and
sincerely state as follows:

1. We are the petitioners herein and as such we are well
   acquainted with the facts of the case. We are competent to
   swear to this affidavit.
2. The facts stated in the accompanying petition are true to our
   knowledge, information and belief, and we adopt them as part
   of this affidavit.
3. This second motion is moved within eighteen months of the
   presentation of the first-motion petition on [date of
   presentation], as required by Section 13B(2) of the Hindu
   Marriage Act, 1955.
4. For the reasons stated therein, we pray that this Hon'ble
   Court may be pleased to grant the relief prayed for in the
   petition, and thus render justice.

VERIFICATION: We, the deponents above named, verify that the
contents of this affidavit are true and correct to our knowledge,
information and belief, and that nothing material has been
concealed.

Solemnly affirmed at [Place] on this the ____ day of
____________, 20____, and signed their names in my presence.

DEPONENT NO. 1                                  DEPONENT NO. 2
BEFORE ME,
ADVOCATE / NOTARY PUBLIC</pre>
<h2>Parts of a second motion</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The same court and the same case number as the first motion, with both spouses as petitioners.</td></tr>
<tr><td>Continuation</td><td>The date of the first-motion order and the case number, with the date of marriage and of separation.</td></tr>
<tr><td>Consent</td><td>That both parties still consent to the dissolution of the marriage.</td></tr>
<tr><td>No collusion</td><td>That the petition is not presented or prosecuted in collusion (Section 23(1)(c)).</td></tr>
<tr><td>Other proceedings</td><td>That no other proceeding about the marriage is pending, or the details of any that is. Confirm before filing.</td></tr>
<tr><td>Settlement</td><td>Whether the agreed terms on alimony, custody and property have been carried out, or are being carried out as recorded.</td></tr>
<tr><td>Time</td><td>The date the first-motion petition was presented, and that this motion falls within eighteen months of it. DifAi will not draft a second motion after the eighteen months.</td></tr>
<tr><td>Waiver line</td><td>Only where the motion is moved before six months: that a waiver application is filed. DifAi adds it only when the settlement is already carried out.</td></tr>
<tr><td>Prayer and joint affidavit</td><td>The decree under Section 13B(2), and a joint affidavit by both parties that repeats the time averment.</td></tr>
</table>
<h2>When the second motion can be moved</h2>
<table>
<tr><th>Point</th><th>Rule</th></tr>
<tr><td>Earliest date</td><td>Six months after the date the first-motion petition was presented (Section 13B(2)). Count from presentation, not from a later hearing date.</td></tr>
<tr><td>Latest date</td><td>Eighteen months after the same date (Section 13B(2)).</td></tr>
<tr><td>Both must move</td><td>The section needs a motion of both parties. If one spouse does not join, the court cannot pass a decree under Section 13B(2).</td></tr>
<tr><td>Withdrawal</td><td>No decree follows if the petition has been withdrawn in the meantime (Section 13B(2)).</td></tr>
<tr><td>Waiving the six months</td><td>The Supreme Court has held that the six-month period can be waived in suitable cases, on an application giving reasons, such as a long separation, failed mediation and a complete settlement. Check the latest Supreme Court position before applying.</td></tr>
<tr><td>Decree</td><td>After hearing the parties and making such inquiry as it thinks fit, if the court is satisfied that the marriage was solemnised and the averments are true, it passes a decree dissolving the marriage from the date of the decree.</td></tr>
<tr><td>Appearance</td><td>No party is entitled, as of right, to be represented by a legal practitioner in a Family Court (Section 13, Family Courts Act). Both spouses should expect to attend in person.</td></tr>
<tr><td>Appeal</td><td>No appeal lies from a decree or order of a Family Court passed with the consent of the parties (Section 19(2), Family Courts Act).</td></tr>
</table>
<p>Keep the six-month and eighteen-month dates in your <a href="/advocate-diary">advocate diary</a>, and follow the hearing through <a href="/ecourts-case-status">eCourts case status</a>.</p>
<h2>Second motion format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished second motion and joint affidavit as a Word file and as a PDF. It is a Family Court or District Court document, so DifAi can also give it in any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. Use the language your court accepts.</p>
<h2>Draft it in DifAi</h2>
<p>Give DifAi the case number, the date the first motion was presented, the date of the first-motion order and how far the settlement has been carried out. It checks the six-to-eighteen-month window, asks for anything missing and never invents facts: a date you have not given stays as a marked blank. Download it in Word or PDF, and see the full procedure in the <a href="/mutual-consent-divorce-section-13b">Section 13B guide</a> and both motions in the <a href="/divorce-petition-format">divorce petition format</a>.</p>`,
    faq: [
      { q: 'When can the second motion for mutual consent divorce be filed?', a: 'Not earlier than six months and not later than eighteen months after the date the first-motion petition was presented, under Section 13B(2) of the Hindu Marriage Act, 1955, if the petition has not been withdrawn in the meantime.' },
      { q: 'What if one spouse does not join the second motion?', a: 'Section 13B(2) needs a motion of both parties, so the court cannot pass a decree of divorce by mutual consent. Consent must continue until the decree.' },
      { q: 'Can the six-month waiting period be waived?', a: 'The Supreme Court has held that it can be waived in suitable cases, on an application giving reasons. Courts look at the length of separation, failed mediation and whether the parties have fully settled. Check the latest Supreme Court position before applying.' },
    ],
    sources: [
      { label: 'Hindu Marriage Act, 1955, Sections 13B and 23 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1560' },
      { label: 'Family Courts Act, 1984, Sections 13 and 19 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1844' },
    ],
    checkedAgainst: 'the Hindu Marriage Act, 1955 (Sections 13B and 23) and the Family Courts Act, 1984 (Sections 13 and 19)',
    cta: 'Draft a second motion with DifAi',
  },
  {
    slug: 'certified-copy-application-format',
    kind: 'format',
    crumb: 'Copy application format',
    updated: '2026-12-01',
    published: '2026-12-01',
    draft: true,
    title: 'Certified Copy Application Format for Court | DifAi',
    description: `Copy application format for certified copies of a judgment, decree, order or deposition, with the documents table. ${FREE}`,
    h1: 'Certified copy application format',
    answer:
      'A certified copy application asks a court\'s copying section for certified copies of documents on its record, such as a judgment, decree, order, deposition or exhibit. It is made in the form set by the court\'s civil rules of practice, and parties are entitled to copies of the judgment and decree under Order XX Rule 20 CPC. It gives the case number, parties, applicant and a table of documents.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses for a civil copy application in a District Munsif, Subordinate Judge or City Civil Court. The rule number and form name differ from state to state, so DifAi leaves them as a blank.</p>
<pre class="format">IN THE COURT OF THE [SUBORDINATE JUDGE / DISTRICT MUNSIF / CITY
CIVIL COURT] AT [PLACE]

O.S. No. [__] of 20[__]

[Name of the plaintiff]                                Plaintiff
Versus
[Name of the defendant]                                Defendant

To
The Copying Officer / [The Deputy Registrar]

APPLICATION FOR CERTIFIED COPIES
UNDER [rule under the Civil Rules of Practice]

It is requested that [ordinary / urgent] certified copies of the
documents hereunder mentioned, namely [the judgment dated (date);
the decree dated (date)], may be furnished to the [plaintiff /
defendant] abovenamed for the purpose of [filing an appeal].

Serial | Date of filing | Date of   | Description  | Order, if any,
No.    | of document    | document  | of document  | under which the
       |                |           |              | application is made
-------+----------------+-----------+--------------+--------------------
1      | [date]         | [date]    | [Judgment]   | [order, if any]
2      | [date]         | [date]    | [Decree]     | [order, if any]

Dated this [__] day of [Month] 20[__].

                                Counsel for [Plaintiff / Defendant]</pre>
<h2>Parts of a certified copy application</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Court and case number</td><td>The court that holds the record and the suit number with its year, exactly as on the case papers.</td></tr>
<tr><td>Parties</td><td>Plaintiff and defendant as in the suit. If you act for the defendant, the application is made for the defendant and signed by the defendant's counsel.</td></tr>
<tr><td>Addressee</td><td>The copying officer, or the officer the court's rules name, such as the Deputy Registrar.</td></tr>
<tr><td>Rule</td><td>The rule of your state's civil rules of practice under which copies are issued. Check the local rules.</td></tr>
<tr><td>Ordinary or urgent</td><td>Mark the application urgent if a deadline is close and the court issues urgent copies.</td></tr>
<tr><td>Documents</td><td>Each document in its own row: date of filing, date of the document, a description and any order under which the copy is sought.</td></tr>
<tr><td>Purpose</td><td>Optional, such as filing an appeal or a connected case.</td></tr>
<tr><td>Date and signature</td><td>The date of the application and the counsel's signature. Keep the receipt: the application date matters for limitation.</td></tr>
</table>
<h2>Copy rules that matter</h2>
<table>
<tr><th>Point</th><th>Rule</th></tr>
<tr><td>Right to copies</td><td>Certified copies of the judgment and decree are furnished to the parties on application to the court, at their expense (Order XX Rule 20 CPC).</td></tr>
<tr><td>Copies for an appeal</td><td>The memorandum of appeal must be accompanied by a copy of the judgment (Order XLI Rule 1 CPC). If the decree is not yet drawn up, an appeal may be filed without it (Order XX Rule 6A CPC).</td></tr>
<tr><td>Limitation</td><td>For an appeal, revision or review, the day of the judgment and the time requisite to obtain copies of the decree or order and the judgment are excluded (Section 12(2) and (3), Limitation Act, 1963).</td></tr>
<tr><td>Time not excluded</td><td>Time the court takes to prepare the decree or order before you apply for a copy is not excluded (Explanation to Section 12). Apply early.</td></tr>
<tr><td>Fees and forms</td><td>Copying fees, urgent copies and who else may apply are set by each High Court's rules for its courts.</td></tr>
<tr><td>High Court</td><td>Copies of High Court orders are applied for in the High Court's own copying section, under its rules.</td></tr>
<tr><td>eCourts downloads</td><td>An order downloaded from eCourts helps you read it quickly but is not a certified copy.</td></tr>
</table>
<p>Read how to apply and how copy time is counted in the guide to the <a href="/certified-copy-of-court-order">certified copy of a court order</a>, and count the appeal deadline with the <a href="/limitation-calculator">limitation calculator</a>.</p>
<h2>Certified copy application format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished application as a Word file and as a PDF. An application in a District Munsif, Subordinate Judge, City Civil or District Court can be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. An application in a High Court stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Give DifAi the case number, the parties, which side you act for and the documents you need, and it fills the copy form with each document in the table. It never invents facts: a filing date or rule number you have not given stays as a blank line on the form. Download it in Word or PDF, and find the order first through <a href="/case-status-by-cnr-number">case status by CNR number</a>.</p>`,
    faq: [
      { q: 'Who can apply for a certified copy of a judgment and decree?', a: 'The parties to the case, on application to the court and at their expense, under Order XX Rule 20 CPC. Whether anyone else may apply, and on what terms, depends on the court\'s own rules.' },
      { q: 'Is the time taken to get a certified copy excluded from limitation?', a: 'Yes, for appeals, revisions and reviews. Section 12(2) and (3) of the Limitation Act, 1963 exclude the time requisite to obtain copies of the decree or order and the judgment, but not time before the copy application was made.' },
      { q: 'What documents can a copy application ask for?', a: 'Any document on the court record that the rules allow, such as the judgment, decree, orders, depositions and exhibits. List each one in its own row with its date.' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908, Order XX Rules 6A and 20, Order XLI Rule 1 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
      { label: 'Limitation Act, 1963, Section 12 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
    ],
    checkedAgainst: 'the Code of Civil Procedure, 1908 (Order XX Rules 6A and 20, Order XLI Rule 1) and the Limitation Act, 1963 (Section 12)',
    cta: 'Draft a copy application with DifAi',
  },
  {
    slug: 'affidavit-of-service-format',
    kind: 'format',
    crumb: 'Affidavit of service format',
    updated: '2026-12-01',
    published: '2026-12-01',
    draft: true,
    title: 'Affidavit of Service Format for Court Notice | DifAi',
    description: `Affidavit of service format to prove notice in an I.A. or suit: personal service or a returned registered cover. ${FREE}`,
    h1: 'Affidavit of service format',
    answer:
      'An affidavit of service is a sworn statement proving that a court notice or summons was served on the opposite party, or that the registered cover came back unserved. It is usually sworn by the advocate\'s clerk or by counsel. It gives the I.A. and suit numbers, the notice and its returnable date, how and when it was served or returned, and the postal endorsement, with the proof enclosed.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses for an affidavit of service in an interlocutory application, with the back sheet that goes on the file. Use the alternative in paragraph 3 that fits the facts.</p>
<pre class="format">IN THE COURT OF [COURT] AT [PLACE]

I.A. No. [__] of 20[__]
in
O.S. No. [__] of 20[__]

[Name of the petitioner]                           ... Petitioner
Versus
[Name of the respondent]                          ... Respondent

AFFIDAVIT OF SERVICE

I, [Name of the deponent], son / daughter of [Name], [religion],
aged about [__] years, residing at No. [address], do hereby
solemnly and sincerely affirm and state as follows:

1. I am the [registered clerk of the counsel on record / counsel
   on record] for the petitioner and as such I am well aware of
   the facts of the case.

2. In the above application, notice to the respondent was
   ordered, returnable by [returnable date]. As per the orders of
   this Hon'ble Court, notice was taken out to the respondent.
   [The copy of the notice with the acknowledgment / the returned
   cover] is enclosed as proof of service.

3. [Personal service] On [date] at [time], I personally served the
   notice on the respondent [name] at [address], who received it
   and signed the acknowledgment.
   OR
   [Registered post] The registered cover sent to the respondent
   has been returned to the sender with the endorsement that the
   addressee [has left / has refused to receive / has not
   claimed]. This may kindly be recorded, and I pray that this
   Hon'ble Court may pass further orders.

Solemnly affirmed at [Place] on this the [__] day of [Month]
20[__] and signed his/her name in my presence.

                                                        DEPONENT
BEFORE ME,
ADVOCATE

[BACK SHEET]
IN THE COURT OF [COURT] AT [PLACE]
I.A. No. [__] of 20[__] in O.S. No. [__] of 20[__]
[Name of the petitioner]                            PETITIONER
Versus
[Name of the respondent]                            RESPONDENT
AFFIDAVIT OF SERVICE
Mr. / Ms. [Name of counsel]
Counsel for the Petitioner</pre>
<h2>Parts of an affidavit of service</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The court, the I.A. number and the main suit number, and the parties as petitioner and respondent. In a suit itself, use plaintiff and defendant.</td></tr>
<tr><td>Deponent</td><td>The person who sent or served the notice, usually the registered clerk of the counsel on record or counsel, with parentage, age and address.</td></tr>
<tr><td>The notice</td><td>That the court ordered notice, the returnable date, and that notice was taken out as ordered.</td></tr>
<tr><td>How it was served</td><td>Either personal service, with the date, time, place and the signed acknowledgment, or a registered cover returned with the postal endorsement. Never both.</td></tr>
<tr><td>Endorsement</td><td>The exact postal endorsement: left, refused or not claimed. Copy it from the cover.</td></tr>
<tr><td>Enclosures</td><td>The copy of the notice with the acknowledgment, or the returned cover.</td></tr>
<tr><td>Attestation and back sheet</td><td>Sworn before an advocate or other authorised person, with a back sheet naming the counsel who files it.</td></tr>
</table>
<h2>When an affidavit of service is filed</h2>
<table>
<tr><th>Situation</th><th>Rule</th></tr>
<tr><td>Notice in an I.A.</td><td>In many courts, notice on an interlocutory application is taken out by the party's counsel and proved by an affidavit of service, under the court's civil rules of practice. Check the local rules.</td></tr>
<tr><td>After an ex parte injunction</td><td>The applicant must deliver or send by registered post copies of the application, affidavit, plaint and documents to the opposite party, and file an affidavit that they were delivered or sent, on the day the injunction is granted or the next day (proviso to Order XXXIX Rule 3 CPC).</td></tr>
<tr><td>Summons returned refused</td><td>The court declares a summons duly served where the postal endorsement says the defendant or his agent refused to take delivery. It does the same where the summons was properly addressed, prepaid and sent by registered post acknowledgment due and the acknowledgment is not received within thirty days (Order V Rule 9(5) CPC).</td></tr>
<tr><td>Cover returned left or unclaimed</td><td>Whether service is complete is for the court. If it is not satisfied, it may order fresh service or substituted service under Order V Rule 20 CPC.</td></tr>
<tr><td>Own knowledge</td><td>An affidavit must be confined to facts the deponent can prove from his own knowledge, except on interlocutory applications, where statements of belief may be admitted if the grounds are stated (Order XIX Rule 3 CPC). The person who actually served or posted the notice should swear it.</td></tr>
<tr><td>Who attests</td><td>A court or Magistrate, a notary, or an officer or other person appointed by the High Court, such as an oath commissioner (Section 139 CPC).</td></tr>
</table>
<p>If the cover keeps coming back, see the <a href="/substituted-service-application-format">substituted service application format</a>. For the Rule 3 duty after an ex parte order, see the guide to the <a href="/temporary-injunction-order-39-rules-1-2">temporary injunction under Order XXXIX</a>.</p>
<h2>Affidavit of service format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished affidavit and back sheet as a Word file and as a PDF. An affidavit of service in a District Munsif, Subordinate Judge or District Court can be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. An affidavit in a High Court stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Give DifAi the case numbers, the deponent, the returnable date and what happened to the notice, and it fills the affidavit with the right alternative for personal service or a returned cover. It never invents facts: a name, date or endorsement you have not given stays as a blank line on the form. Download it in Word or PDF, and see the general <a href="/affidavit-format">affidavit format</a>.</p>`,
    faq: [
      { q: 'Who should swear an affidavit of service?', a: 'The person who actually served or posted the notice, usually the registered clerk of the counsel on record or counsel. Order XIX Rule 3 CPC confines an affidavit to facts within the deponent\'s own knowledge, except on interlocutory applications where grounds of belief are stated.' },
      { q: 'Is a cover returned "refused" treated as service?', a: 'For a summons, yes. Order V Rule 9(5) CPC requires the court to declare the summons duly served where the postal endorsement says the defendant or his agent refused to take delivery. For "left" or "unclaimed", the court decides whether service is complete.' },
      { q: 'When must the affidavit be filed after an ex parte injunction?', a: 'On the day the injunction is granted or the next day. The proviso to Order XXXIX Rule 3 CPC requires the applicant to deliver or send the papers to the opposite party and file an affidavit saying so.' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908, Section 139, Order V Rules 9 and 20, Order XIX Rule 3, Order XXXIX Rule 3 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
    ],
    checkedAgainst: 'the Code of Civil Procedure, 1908 (Section 139, Order V Rules 9 and 20, Order XIX Rule 3, Order XXXIX Rule 3)',
    cta: 'Draft an affidavit of service with DifAi',
  },
  {
    slug: 'order-39-rule-2a-application-format',
    kind: 'format',
    crumb: 'Order 39 Rule 2A format',
    updated: '2026-12-01',
    published: '2026-12-01',
    draft: true,
    title: 'Order 39 Rule 2A Application Format, Disobedience | DifAi',
    description: `Order 39 Rule 2A CPC petition format for breach of an injunction: order, knowledge, acts of breach, attachment. ${FREE}`,
    h1: 'Order XXXIX Rule 2A application format for disobedience of an injunction',
    answer:
      'An Order XXXIX Rule 2A application asks the civil court that granted a temporary injunction to act on its disobedience. It is filed under Order XXXIX Rule 2A read with Section 151 of the Code of Civil Procedure, 1908. It recites the injunction order, the respondent\'s knowledge of it and the specific acts of breach, and prays for attachment of property and civil detention of up to three months.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses for an interlocutory application in the pending suit. Choose the prayer in (b) that fits: removal of a construction put up in breach, or restoration of the earlier position.</p>
<pre class="format">IN THE COURT OF THE [PRINCIPAL DISTRICT MUNSIF / SUBORDINATE
JUDGE], [PLACE]

I.A. No. ______ of [Year]
in O.S. No. [__] of [Year]

[Name of the plaintiff]                   ... Petitioner/Plaintiff
-Vs-
[Name of the defendant]                   ... Respondent/Defendant

PETITION FILED UNDER ORDER XXXIX RULE 2-A READ WITH SECTION 151 OF
THE CODE OF CIVIL PROCEDURE, 1908

MOST RESPECTFULLY SHOWETH:

1. That the above-noted suit is pending before this Hon'ble Court
   and the contents of the plaint may be read as part of this
   application.

2. That on [date of the injunction order] this Hon'ble Court was
   pleased to grant an injunction in favour of the
   plaintiff/applicant and against the defendant/respondent.

3. That the defendant/respondent, in spite of the service and
   knowledge of the said injunction order dated [date], [specific
   acts of disobedience: what was done, where and by whom] on
   [date of the breach].

4. That the defendant/respondent has thus knowingly and wilfully
   disobeyed and violated the injunction order of this Hon'ble
   Court and has rendered himself liable to be detained in civil
   imprisonment and to attachment of his property. The property
   of the respondent liable to attachment is: [description, survey
   or door number and location].

PRAYER

It is, therefore, most respectfully prayed that this Hon'ble Court
may be pleased to:
(a) order the attachment of the property of the
    respondent/defendant and his detention in the civil prison
    for a term not exceeding three months under Order XXXIX Rule
    2-A CPC for the disobedience of the injunction order dated
    [date];
(b) [direct the respondent/defendant to remove (the construction
    put up in breach of the said order) at his own cost within a
    time fixed by this Hon'ble Court and to restore the status quo
    ante, and in default, permit the petitioner/plaintiff to
    remove it through the process of this Hon'ble Court at the
    cost of the respondent/defendant]
    OR
    [direct restoration of the status quo ante as it stood on the
    date of the injunction order]; and
(c) pass such further or other orders as this Hon'ble Court may
    deem fit and proper in the circumstances of the case, and
    thus render justice.

                                                       PETITIONER
Place: [Place]
Date:  [Date]                             Counsel for the Petitioner

AFFIDAVIT FILED IN SUPPORT OF THE PETITION

I, [Name of the petitioner], [age, parentage and address], do
hereby solemnly affirm and sincerely state as follows:

1. I am the petitioner herein and as such I am well acquainted
   with the facts of the case. I am competent to swear to this
   affidavit.
2. The facts stated in the accompanying petition are true to my
   knowledge, information and belief, and I adopt them as part of
   this affidavit.
3. For the reasons stated therein, I pray that this Hon'ble Court
   may be pleased to grant the relief prayed for in the petition,
   and thus render justice.

VERIFICATION: I, the deponent above named, verify that the
contents of this affidavit are true and correct to my knowledge,
information and belief, and that nothing material has been
concealed.

Solemnly affirmed at [Place] on this the ____ day of
____________, 20____, and signed his/her name in my presence.

                                                        DEPONENT
BEFORE ME,
ADVOCATE / NOTARY PUBLIC</pre>
<h2>Parts of an Order 39 Rule 2A application</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The I.A. number left blank, the main suit number, and the parties as petitioner/plaintiff and respondent/defendant.</td></tr>
<tr><td>Pending suit</td><td>That the suit is pending, adopting the plaint.</td></tr>
<tr><td>The injunction</td><td>The date of the order and what it restrained. DifAi will not draft the petition without the date.</td></tr>
<tr><td>Knowledge</td><td>That the respondent was served with or knew of the order before the breach, and how. DifAi requires this averment.</td></tr>
<tr><td>Acts of disobedience</td><td>What was done, where, by whom and on what date. A bare allegation of disobedience is not enough, and DifAi will not draft without specific acts.</td></tr>
<tr><td>Property to attach</td><td>The respondent's property liable to attachment, with survey or door number and location.</td></tr>
<tr><td>Prayer</td><td>Attachment and detention under Rule 2A, removal of any construction or restoration of the earlier position, and further orders.</td></tr>
<tr><td>Affidavit</td><td>The petitioner's affidavit adopting the facts. Attach photographs, the order copy and proof of service.</td></tr>
</table>
<h2>What Rule 2A allows</h2>
<table>
<tr><th>Point</th><th>Rule under the CPC</th></tr>
<tr><td>Orders covered</td><td>Disobedience of an injunction granted or other order made under Order XXXIX Rule 1 or 2, or breach of any term on which it was granted (Rule 2A(1)).</td></tr>
<tr><td>Which court</td><td>The court that granted the injunction or made the order, or any court to which the suit or proceeding is transferred (Rule 2A(1)).</td></tr>
<tr><td>Consequences</td><td>Attachment of the property of the person guilty, and detention in the civil prison for up to three months unless the court directs release earlier (Rule 2A(1)). See also Section 94(c).</td></tr>
<tr><td>Attachment period</td><td>No attachment lasts more than one year. If the breach continues after that, the property may be sold, compensation paid to the injured party, and any balance paid to the party entitled (Rule 2A(2)).</td></tr>
<tr><td>Proof</td><td>Because detention can follow, courts look for clear proof of the order, the respondent's knowledge of it and a wilful breach.</td></tr>
<tr><td>Restoring the position</td><td>The prayer to undo what was done in breach invokes Section 151, which saves the court's inherent power to make orders necessary for the ends of justice.</td></tr>
<tr><td>Appeal</td><td>An appeal lies from an order under Rule 2A (Order XLIII Rule 1(r)): 90 days to a High Court and 30 days to any other court (Article 116, Limitation Act, 1963).</td></tr>
<tr><td>Breach of a final decree</td><td>Rule 2A covers temporary orders. Disobedience of a decree for injunction is enforced in execution under Order XXI Rule 32, by detention, attachment or both.</td></tr>
</table>
<p>For the injunction itself, see the guide to the <a href="/temporary-injunction-order-39-rules-1-2">temporary injunction under Order XXXIX Rules 1 and 2</a> and the <a href="/temporary-injunction-application-format">temporary injunction application format</a>. To enforce a final decree, see the <a href="/execution-petition-format">execution petition format</a>.</p>
<h2>Order 39 Rule 2A application format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished petition and affidavit as a Word file and as a PDF. A petition in a District Munsif, Subordinate Judge or District Court can be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. A petition in a High Court stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Give DifAi the suit number, the date of the injunction order, how the respondent came to know of it and what was done in breach. It asks for anything missing and never invents facts: a property to attach that you have not described stays as a marked blank. Download it in Word or PDF, and keep the hearing in your <a href="/advocate-diary">advocate diary</a>.</p>`,
    faq: [
      { q: 'What can the court order under Order XXXIX Rule 2A?', a: 'Attachment of the property of the person guilty of the disobedience or breach, and detention in the civil prison for up to three months. An attachment lasts at most one year; if the breach continues, the property may be sold and compensation paid to the injured party.' },
      { q: 'Does Rule 2A apply to breach of a decree of permanent injunction?', a: 'No. Rule 2A covers injunctions and orders under Order XXXIX Rules 1 and 2. A decree for injunction that is wilfully disobeyed is enforced in execution under Order XXI Rule 32 CPC.' },
      { q: 'Is an order under Order XXXIX Rule 2A appealable?', a: 'Yes. Order XLIII Rule 1(r) CPC allows an appeal from an order under Rule 2A. The limitation is 90 days to a High Court and 30 days to any other court, under Article 116 of the Limitation Act, 1963.' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908, Sections 94 and 151, Order XXXIX Rule 2A, Order XXI Rule 32, Order XLIII Rule 1(r) (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
      { label: 'Limitation Act, 1963, Article 116 of the Schedule (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/1565' },
    ],
    checkedAgainst: 'the Code of Civil Procedure, 1908 (Sections 94 and 151, Order XXXIX Rule 2A, Order XXI Rule 32, Order XLIII Rule 1(r)) and the Limitation Act, 1963 (Article 116)',
    cta: 'Draft an Order 39 Rule 2A application with DifAi',
  },
  {
    slug: 'petition-to-dispense-with-personal-appearance-format',
    kind: 'format',
    crumb: 'Dispense with appearance petition format',
    updated: '2026-12-01',
    published: '2026-12-01',
    draft: true,
    title: 'Petition to Dispense with Personal Appearance Format | DifAi',
    description: `Petition to dispense with an accused's personal appearance under Section 355 BNSS, with supporting affidavit. ${FREE}`,
    h1: 'Petition to dispense with personal appearance format',
    answer:
      'A petition to dispense with personal appearance asks a criminal court to excuse the accused from attending on a hearing date and let the advocate appear instead. It is filed under Section 355 of the Bharatiya Nagarik Suraksha Sanhita, 2023 (old Section 317 CrPC). It gives the reason for the absence, states that the absence is neither wanton nor wilful, and is supported by the accused\'s affidavit.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses. The petition is short: the reason for the absence, the averment that it is not wanton or wilful, and the prayer, followed by the accused's affidavit.</p>
<pre class="format">PETITION UNDER SECTION 355 OF THE BHARATIYA NAGARIK SURAKSHA
SANHITA, 2023

IN THE COURT OF THE [JUDICIAL MAGISTRATE NO. __ / DESIGNATION OF
THE COURT] AT [PLACE]

[Case No., e.g. C.C. No. ____ of (Year)]

[Name of the complainant / State rep. by the Inspector of Police,
(Police station)]                           ... Complainant

Versus

[Name of the accused]                       ... Accused

The accused is unable to appear before this Hon'ble Court on
[Date of hearing], as [reason for the absence, e.g. the accused is
undergoing treatment for (illness) at (hospital)].

The absence of the accused is neither wanton nor wilful. It is
prayed that this Hon'ble Court may be pleased to condone the
absence of the accused, dispense with the personal attendance of
the accused, and permit counsel for the accused to represent the
accused in this case on [Date of hearing].

[If offered: The accused is represented by counsel and undertakes
not to dispute identity.]

Place: [Place]          Dated: [Date]

                                        Counsel for the Accused

AFFIDAVIT

I, [Name of the accused], [age, parentage and address of the
deponent], do hereby solemnly affirm and sincerely state as follows:

1. I am the accused in [Case No.] on the file of this Hon'ble Court
   and as such I am well acquainted with the facts of the case.

2. I am unable to appear before this Hon'ble Court on [Date of
   hearing], as [reason for the absence, in the first person]. My
   absence is neither wanton nor wilful.

3. [If offered: I am represented by counsel, and I will not dispute
   my identity.]

4. The facts stated in the accompanying petition are true and
   correct to the best of my knowledge, information and belief, and
   I pray that this Hon'ble Court may be pleased to dispense with my
   personal appearance on [Date of hearing] and permit my counsel to
   represent me.

Solemnly affirmed at [Place] on this ____ day of ________ [Year]
and signed in my presence.

BEFORE ME                                               DEPONENT

ADVOCATE, [PLACE]</pre>
<h2>Parts of a petition to dispense with personal appearance</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Heading</td><td>The provision the petition is filed under: Section 355 BNSS for a case under the new law, or the CrPC section for an older case.</td></tr>
<tr><td>Cause title</td><td>The court, the case number, the complainant or the State, and the accused.</td></tr>
<tr><td>Reason for absence</td><td>The specific ground for the day: illness, a medical procedure, travel for work, a death in the family. DifAi will not draft the petition without it.</td></tr>
<tr><td>Not wanton or wilful</td><td>The averment that the absence is neither wanton nor wilful. This is the foundation of the relief, and DifAi will not draft the petition without it.</td></tr>
<tr><td>Prayer</td><td>To condone the absence, dispense with personal attendance for the hearing date, and permit counsel to represent the accused.</td></tr>
<tr><td>Identity undertaking</td><td>Optional. An undertaking that the accused will not dispute identity, which courts often look for when the accused is absent.</td></tr>
<tr><td>Affidavit</td><td>Sworn by the accused, repeating the reason in the first person. Attach proof of the reason, such as a medical certificate, where you have it.</td></tr>
</table>
<h2>Section 355 or Section 228 BNSS</h2>
<table>
<tr><th>Point</th><th>Rule</th></tr>
<tr><td>Section 355 BNSS</td><td>At any stage of an inquiry or trial, the Judge or Magistrate may, for reasons recorded, dispense with the personal attendance of an accused who is represented by an advocate, if attendance is not necessary in the interests of justice. The court may later direct the accused to attend.</td></tr>
<tr><td>Section 228 BNSS (old Section 205 CrPC)</td><td>When a Magistrate issues a summons, the Magistrate may dispense with the personal attendance of the accused and permit appearance by an advocate. The Magistrate may direct personal attendance at any later stage.</td></tr>
<tr><td>Exemption for one date or the whole case</td><td>A petition under Section 355 usually covers a hearing date. A longer exemption at the summons stage is sought under Section 228. Either way, the court can still insist on attendance.</td></tr>
<tr><td>Old cases</td><td>A case instituted before 1 July 2024 may continue under the CrPC under the saving clause in Section 531 BNSS. DifAi reads the year in the case number: up to 2023 it cites the CrPC, from 2025 the BNSS, and for a 2024 case it shows both for you to confirm.</td></tr>
</table>
<p>If the accused has missed a date and the court has already issued a warrant, this petition is too late; the accused needs a petition to recall the warrant. For moving a hearing date rather than excusing the accused, see the <a href="/adjournment-petition-format">adjournment petition format</a>, and for how summons and warrant cases differ, see <a href="/summons-vs-warrant">summons vs warrant</a>.</p>
<h2>Petition to dispense with personal appearance format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished petition and affidavit as a Word file and as a PDF. A petition before a Magistrate or Sessions Court can also be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. A petition in a High Court stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Give DifAi the case number, the parties, the hearing date and the reason for the absence. It picks the BNSS or CrPC section from the case year, asks for anything missing and never invents facts: a detail you have not given stays as a marked blank. Download it in Word or PDF, and keep the next date in your <a href="/advocate-diary">advocate diary</a>.</p>`,
    faq: [
      { q: 'Under which section is personal appearance of the accused dispensed with?', a: 'Under Section 355 of the Bharatiya Nagarik Suraksha Sanhita, 2023 at any stage of an inquiry or trial, and under Section 228 BNSS when the Magistrate issues a summons. For older cases the CrPC may still apply.' },
      { q: 'What must the petition say about the absence?', a: 'It must give the specific reason for the absence on that date and state that the absence is neither wanton nor wilful. Attach proof of the reason, such as a medical certificate, where you have it.' },
      { q: 'Can the court still order the accused to attend?', a: 'Yes. Dispensing with attendance is discretionary, and the court may direct the accused to attend at any later stage of the case.' },
    ],
    sources: [
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023, Sections 228, 355 and 531 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
    ],
    checkedAgainst: 'the Bharatiya Nagarik Suraksha Sanhita, 2023, Sections 228, 355 and 531',
    cta: 'Draft a petition to dispense with appearance with DifAi',
  },
  {
    slug: 'petition-to-recall-warrant-format',
    kind: 'format',
    crumb: 'Recall warrant petition format',
    updated: '2026-12-01',
    published: '2026-12-01',
    draft: true,
    title: 'Petition to Recall Warrant Format (NBW) | DifAi',
    description: `Petition to recall a non-bailable warrant under Section 72(2) BNSS, with the accused's affidavit and undertaking. ${FREE}`,
    h1: 'Petition to recall warrant format',
    answer:
      'A petition to recall warrant asks the court that issued a non-bailable warrant to cancel it after the accused missed a hearing. Under Section 72(2) of the Bharatiya Nagarik Suraksha Sanhita, 2023 (old Section 70(2) CrPC), a warrant stays in force until the issuing court cancels it or it is executed. The petition explains the absence, states it was not wilful, and undertakes regular appearance.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses. The petition is filed in the court that issued the warrant, with the accused's affidavit.</p>
<pre class="format">PETITION UNDER SECTION 72(2) OF THE BHARATIYA NAGARIK SURAKSHA
SANHITA, 2023 TO RECALL WARRANT

IN THE COURT OF THE [JUDICIAL MAGISTRATE NO. __ / DESIGNATION OF
THE COURT] AT [PLACE]

[Case No., e.g. C.C. No. ____ of (Year)]

[Name of the accused]                       ... Petitioner/Accused

Versus

State rep. by the Inspector of Police, [Police station] Police
Station                                     ... Respondent/Complainant

1. The petitioner/accused was unable to appear before this Hon'ble
   Court on [Date the warrant was issued], when this Hon'ble Court
   issued a warrant against the petitioner/accused, as [reason for
   the absence].

2. The absence of the petitioner/accused was neither wilful nor
   wanton; it was due to the reason stated above.

3. The petitioner/accused undertakes to appear before this Hon'ble
   Court on every date of hearing without fail, and to abide by any
   condition this Hon'ble Court may impose.

4. The petitioner/accused files herewith [documents, e.g. medical
   certificate dated ____] in support of the above.

It is, therefore, prayed that this Hon'ble Court may be pleased to
recall the warrant pending against the petitioner/accused and
render justice.

Place: [Place]          Dated: [Date]

                                        Counsel for the Accused

AFFIDAVIT

I, [Name of the accused], [age, parentage and address of the
deponent], do hereby solemnly affirm and sincerely state as follows:

1. I am the accused in [Case No.] on the file of this Hon'ble Court
   and as such I am well acquainted with the facts of the case.

2. I could not appear before this Hon'ble Court on [Date], as
   [reason for the absence, in the first person]. My absence was
   neither wilful nor wanton. I file herewith [documents] in support
   of the same.

3. I undertake to appear before this Hon'ble Court on every date of
   hearing without fail.

4. The facts stated in the accompanying petition are true and
   correct to the best of my knowledge, information and belief, and
   I pray that this Hon'ble Court may be pleased to recall the
   warrant issued against me.

Solemnly affirmed at [Place] on this ____ day of ________ [Year]
and signed in my presence.

BEFORE ME                                               DEPONENT

ADVOCATE, [PLACE]</pre>
<h2>Parts of a petition to recall warrant</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Heading</td><td>Section 72(2) BNSS for a case under the new law, or the CrPC section for an older case.</td></tr>
<tr><td>Cause title</td><td>The court that issued the warrant, the case number, the accused as petitioner, and the State or the complainant as respondent.</td></tr>
<tr><td>Warrant pending</td><td>The date the warrant was issued. A warrant must actually be pending; DifAi will not draft a recall petition without one.</td></tr>
<tr><td>Reason for absence</td><td>Why the accused missed the date. DifAi will not draft the petition without it.</td></tr>
<tr><td>Not wilful</td><td>That the absence was neither wilful nor wanton.</td></tr>
<tr><td>Undertaking</td><td>That the accused will appear on every date and abide by any condition. DifAi will not draft the petition without it.</td></tr>
<tr><td>Documents</td><td>Proof of the reason, such as a medical certificate or travel record.</td></tr>
<tr><td>Prayer and affidavit</td><td>To recall the warrant, with the accused's affidavit in support.</td></tr>
</table>
<h2>Recall of a non-bailable warrant: practical points</h2>
<table>
<tr><th>Point</th><th>Rule</th></tr>
<tr><td>Which court</td><td>Only the court that issued the warrant can cancel it. File the petition in that court.</td></tr>
<tr><td>Appearance</td><td>Many courts expect the accused to be present when the recall petition is moved. Check the practice of your court before filing.</td></tr>
<tr><td>Warrant already executed</td><td>If the accused has been arrested on the warrant, there is nothing left to recall; the remedy is bail. See the <a href="/bail-application-format">bail application format</a>.</td></tr>
<tr><td>Sureties</td><td>Where the accused was on bail, non-appearance can lead the court to forfeit the bond under Section 491 BNSS (old Section 446 CrPC) and issue notice to the sureties. Deal with that notice as well.</td></tr>
<tr><td>Old cases</td><td>A case instituted before 1 July 2024 may continue under the CrPC under the saving clause in Section 531 BNSS. DifAi reads the year in the case number: up to 2023 it cites the CrPC, from 2025 the BNSS, and for a 2024 case it shows both for you to confirm.</td></tr>
</table>
<p>Where the accused wants to give himself up rather than seek recall, see the <a href="/surrender-petition-format">surrender petition format</a>. For the difference between a summons and a warrant, see <a href="/summons-vs-warrant">summons vs warrant</a>.</p>
<h2>Petition to recall warrant format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished petition and affidavit as a Word file and as a PDF. A petition before a Magistrate or Sessions Court can also be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. A petition in a High Court stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Give DifAi the case number, the date the warrant was issued, the reason for the absence and any supporting document. It picks the BNSS or CrPC section from the case year, asks for anything missing and never invents facts: a detail you have not given stays as a marked blank. Download it in Word or PDF, and follow the next date through <a href="/ecourts-case-status">eCourts case status</a>.</p>`,
    faq: [
      { q: 'Under which section is a non-bailable warrant recalled?', a: 'Section 72(2) of the Bharatiya Nagarik Suraksha Sanhita, 2023 says a warrant remains in force until the court that issued it cancels it or it is executed. The recall petition asks that court to cancel it.' },
      { q: 'What should a recall petition contain?', a: 'The date the warrant was issued, the reason the accused missed the hearing, a statement that the absence was not wilful, an undertaking to appear on every date, any supporting document, and the accused\'s affidavit.' },
      { q: 'Can a warrant be recalled after the accused is arrested?', a: 'No. Once the warrant has been executed there is nothing to recall. The accused is produced before the court and has to apply for bail.' },
    ],
    sources: [
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023, Sections 72, 491 and 531 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
    ],
    checkedAgainst: 'the Bharatiya Nagarik Suraksha Sanhita, 2023, Sections 72, 491 and 531',
    cta: 'Draft a petition to recall warrant with DifAi',
  },
  {
    slug: 'bail-bond-format',
    kind: 'format',
    crumb: 'Bail bond format',
    updated: '2026-12-01',
    published: '2026-12-01',
    draft: true,
    title: 'Bail Bond Format with Sureties under BNSS | DifAi',
    description: `Bail bond format for an accused granted bail, with surety undertakings, under Sections 478 to 485 BNSS. ${FREE}`,
    h1: 'Bail bond format with sureties',
    answer:
      'A bail bond is the undertaking an accused signs after a court grants bail. The accused binds himself to attend court whenever required, failing which he forfeits a stated sum to the Government, and one or more sureties bind themselves to produce him. It is executed under Sections 478 to 485 of the Bharatiya Nagarik Suraksha Sanhita, 2023 (old Sections 436 to 441 CrPC).',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses. The bond is executed before the court that granted bail, unless the order names another court.</p>
<pre class="format">BAIL BOND
(Under Sections 478 to 485 of the Bharatiya Nagarik Suraksha
Sanhita, 2023)

IN THE COURT OF THE [JUDICIAL MAGISTRATE NO. __ / DESIGNATION OF
THE COURT] AT [PLACE]

[Case No. / Crl.M.P. No. ____ of (Year)]

State rep. by the Inspector of Police, [Police station]
                                            ... Complainant
Versus

[Name of the accused]                       ... Accused

Whereas I, [Name of the accused], [son / daughter / wife of ____],
aged [__] years, residing at [Address], have been charged with the
offence punishable under [Sections, e.g. Section ___ of the
Bharatiya Nyaya Sanhita, 2023], and whereas I have been admitted to
bail by [Court that granted bail] by its order dated [Date of the
bail order];

I do hereby bind myself to attend before this Court on [Date] and
thereafter whenever required by the Court, pending disposal of the
matter; and in case of default I bind myself to forfeit to the
Government the sum of Rs. [Amount].

Dated at [Place] on this [Date].

                                        Signature of the Accused

SURETIES:

   1. [Name of the first surety], [Address] - in the sum of
      Rs. [Amount], who binds himself/herself to produce the
      accused before the Court whenever required, in default
      whereof to forfeit the said sum to the Government.

   2. [Name of the second surety], [Address] - in the sum of
      Rs. [Amount], who binds himself/herself to produce the
      accused before the Court whenever required, in default
      whereof to forfeit the said sum to the Government.</pre>
<h2>Parts of a bail bond</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Heading and court</td><td>The provisions, and the court before which the bond is executed.</td></tr>
<tr><td>Cause title</td><td>The case or petition number, the State or the complainant, and the accused.</td></tr>
<tr><td>Recital</td><td>The accused's name and particulars, the offence charged, the court that granted bail and the date of the bail order. DifAi will not draft a bond unless bail has been granted and the order date is given.</td></tr>
<tr><td>Undertaking to attend</td><td>To attend on the first date and thereafter whenever required.</td></tr>
<tr><td>Forfeiture sum</td><td>The amount fixed in the bail order. DifAi will not draft a bond without it.</td></tr>
<tr><td>Sureties</td><td>Each surety's name, address and sum, and the undertaking to produce the accused. At least one surety is required in DifAi; most orders fix two.</td></tr>
<tr><td>Signatures</td><td>Signed by the accused and by each surety before the court officer.</td></tr>
</table>
<h2>Bail bond under BNSS: the rules</h2>
<table>
<tr><th>Point</th><th>Rule</th></tr>
<tr><td>Amount</td><td>Section 484 BNSS: the amount is fixed with due regard to the circumstances of the case and must not be excessive. The High Court or Sessions Court may direct that it be reduced.</td></tr>
<tr><td>Bond and sureties</td><td>Section 485 BNSS: the accused executes a bond for the sum the court thinks sufficient and, when released on bail, one or more sufficient sureties also execute the bond.</td></tr>
<tr><td>Sureties' declaration</td><td>Section 486 BNSS: every surety declares before the court the number of persons, including the accused, for whom he stands surety. This goes in the surety affidavit.</td></tr>
<tr><td>Release</td><td>Section 487 BNSS: once the bond is executed the accused is released. If he is in jail, the court sends a release order to the officer in charge of the jail.</td></tr>
<tr><td>Forfeiture</td><td>Section 491 BNSS: if the bond is forfeited, the court records the grounds, calls on the person bound to pay the penalty or show cause, and may recover it.</td></tr>
<tr><td>Old cases</td><td>A case instituted before 1 July 2024 may continue under the CrPC under the saving clause in Section 531 BNSS. DifAi reads the year in the case number: up to 2023 it cites the CrPC, from 2025 the BNSS, and for a 2024 case it shows both for you to confirm.</td></tr>
</table>
<p>The bond follows the bail order. For the application that comes first, see the <a href="/bail-application-format">bail application format</a>, and for bail before arrest, the <a href="/anticipatory-bail-format">anticipatory bail format</a>.</p>
<h2>Bail bond format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished bond as a Word file and as a PDF. A bond executed before a Magistrate or Sessions Court can also be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. A document filed in a High Court stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Give DifAi the bail order: the court, the date, the sum and the sureties. It fills the recital and the surety clauses, asks for anything missing and never invents facts: a detail you have not given stays as a marked blank. Download it in Word or PDF, and track the case with <a href="/ecourts-case-status">eCourts case status</a>.</p>`,
    faq: [
      { q: 'When is a bail bond executed?', a: 'Only after the court has granted bail. The accused and the sureties sign the bond for the sum fixed in the bail order, and the accused is then released.' },
      { q: 'What happens if the accused does not appear?', a: 'The court may forfeit the bond under Section 491 of the Bharatiya Nagarik Suraksha Sanhita, 2023, call on the accused and the sureties to pay the sum or show cause, and recover it.' },
      { q: 'Can the bail amount be reduced?', a: 'Yes. Under Section 484 BNSS the amount must not be excessive, and the High Court or Sessions Court may direct that the bail required by a police officer or Magistrate be reduced.' },
    ],
    sources: [
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023, Sections 478 to 487, 491 and 531 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
    ],
    checkedAgainst: 'the Bharatiya Nagarik Suraksha Sanhita, 2023, Sections 478 to 487, 491 and 531',
    cta: 'Draft a bail bond with DifAi',
  },
  {
    slug: 'surety-affidavit-format',
    kind: 'format',
    crumb: 'Surety affidavit format',
    updated: '2026-12-01',
    published: '2026-12-01',
    draft: true,
    title: 'Surety Affidavit Format for Bail | DifAi',
    description: `Surety affidavit format for bail: identity, property, income and other suretyships, as Section 486 BNSS requires. ${FREE}`,
    h1: 'Surety affidavit format for bail',
    answer:
      'A surety affidavit is sworn by a person who offers to stand surety for an accused who has been granted bail. It names the accused, the offence and the bail sum, gives the surety\'s occupation, income, property and title documents, lists identity proofs, declares other suretyships as Section 486 of the Bharatiya Nagarik Suraksha Sanhita, 2023 requires (old Section 441A CrPC), and asks the court to accept the surety.',
    body: `
<h2>The format</h2>
<p>DifAi produces two versions. This is the short surety affidavit, in the order DifAi uses. The long Affidavit of Surety form is described below it.</p>
<pre class="format">SURETY AFFIDAVIT

IN THE COURT OF THE [JUDICIAL MAGISTRATE NO. __ / DESIGNATION OF
THE COURT] AT [PLACE]

[Case No. / Crl.M.P. No. ____ of (Year)]

State rep. by the Inspector of Police, [Police station]
                                            ... Complainant
(Crime No. [Crime No.])

Versus

[Name of the accused]                       ... Accused

I, [Name of the surety], [son / daughter / wife of ____], aged [__]
years, residing at [Address], [Occupation], do hereby solemnly
affirm and state as follows:

1. I beg to offer myself as a surety for the accused, [Name of the
   accused], who is charged under [Sections] and who has been
   ordered to be released on bail in the sum of Rs. [Bail sum].

2. Particulars concerning myself:
   Occupation/business: [Occupation]
   Monthly income: [Monthly income]
   Property owned: [value of the property], being [description of
   the property: door / survey number, extent, village and taluk],
   standing in my name under [title document: sale deed / patta
   number and date].
   Relationship to the accused: [Relationship, if any]
   Prior suretyships: [Particulars, if any]

3. In support of the above I produce the following proof of
   identity and means:
   (a) [Identity document, e.g. Passport, Voter ID or PAN card]
   (b) [Proof of property, e.g. sale deed or patta]

3A. The above proof of identity is produced as required by sub-rule
   (4) of Rule 14 of the Criminal Rules of Practice, and two copies
   of my latest passport size photograph are produced as required
   by sub-rule (6) of that Rule.

4. I am not a surety for any other person in any other case pending
   before this or any other court, and I undertake that the above
   property will not be alienated or encumbered while this
   suretyship subsists.

5. I undertake to secure the presence of the accused before this
   Hon'ble Court on every date of hearing, and I am aware that the
   sum of Rs. [Bail sum] is liable to be forfeited if the accused
   fails to appear.

6. I pray that I may be accepted as a surety for the above-mentioned
   accused in the sum of Rs. [Bail sum].

Solemnly affirmed at [Place] on this ____ day of ________ [Year]
and signed before me.

BEFORE ME                                     Signature of Surety

ADVOCATE, [PLACE]</pre>
<h2>Parts of a surety affidavit</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Cause title</td><td>The court, the case or petition number, the crime number, the State and the accused.</td></tr>
<tr><td>Deponent</td><td>The surety's name, parentage, age, address and occupation.</td></tr>
<tr><td>Offer</td><td>The accused, the sections charged and the bail sum fixed by the court. DifAi will not draft the affidavit unless bail has been granted and the sum is given.</td></tr>
<tr><td>Means</td><td>Occupation, income and the property relied on, with its description and title document.</td></tr>
<tr><td>Identity proof</td><td>At least one identity document, and the photographs your court requires. DifAi will not draft the affidavit without an identity document.</td></tr>
<tr><td>Other suretyships</td><td>Whether the surety stands surety for anyone else, with particulars. This is the declaration Section 486 BNSS requires.</td></tr>
<tr><td>Undertaking and prayer</td><td>Not to alienate the property, to secure the accused's presence, and to be accepted as surety for the bail sum.</td></tr>
</table>
<h2>The long Affidavit of Surety form</h2>
<p>Some courts ask for a longer questionnaire. DifAi also produces this Affidavit of Surety. It fills the cause title, the crime number, the accused, the sections, the bail sum in figures and words and the bail order date from the case, and leaves the rest as fill-in lines for the surety to complete.</p>
<table>
<tr><th>Section</th><th>What it asks</th></tr>
<tr><td>(A) Residence</td><td>Full name, qualifications, address, how long at that address, rent, and whether the rent bill or property tax receipt is in the surety's name.</td></tr>
<tr><td>(B) Business</td><td>Occupation, business address, nature of the business and the surety's share, and the rent or tax receipts for it.</td></tr>
<tr><td>(C) Employment</td><td>Employer, place of service, length of service and provident fund at the surety's credit.</td></tr>
<tr><td>(D) House property</td><td>Location, value, the surety's share and any encumbrance.</td></tr>
<tr><td>(E) Tax and bank</td><td>Income tax paid in the last three years, bank accounts and balances.</td></tr>
<tr><td>(F) Link to the accused and history</td><td>How long the surety has known the accused, any relationship, suretyships in the last six months, rejected suretyships, civil cases, and any case in which the surety was an accused.</td></tr>
<tr><td>(G) Other particulars</td><td>Anything else on the surety's status, income or assets.</td></tr>
<tr><td>Proof and photographs</td><td>The documents produced, one listed identity document (passport, voter identity card, PAN card, a bank card with photograph plus proof of residence, or a government identity card), and two passport-size photographs.</td></tr>
</table>
<p>The identity-proof and photograph clauses follow the Criminal Rules of Practice cited in the forms DifAi uses. Rules differ by State, so check your court's rules. The bond itself is a separate document; see the <a href="/bail-application-format">bail application format</a> for the step before it, and the <a href="/affidavit-format">affidavit format</a> for the general rules on affidavits.</p>
<h2>Surety affidavit format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished affidavit as a Word file and as a PDF. A surety affidavit before a Magistrate or Sessions Court can also be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. A document filed in a High Court stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Give DifAi the bail order, the surety's particulars and the documents the surety will produce. It asks for anything missing and never invents facts: a detail you have not given stays as a marked blank for the surety to fill. Download it in Word or PDF, and keep the date for producing the sureties in your <a href="/advocate-diary">advocate diary</a>.</p>`,
    faq: [
      { q: 'What documents does a surety need for bail?', a: 'Usually an identity document with photograph, proof of residence, proof of property or income such as a title deed, patta or salary certificate, and passport-size photographs. Check the list your court\'s rules require.' },
      { q: 'Must a surety disclose other cases in which he is a surety?', a: 'Yes. Section 486 of the Bharatiya Nagarik Suraksha Sanhita, 2023 requires every surety to declare before the court the number of persons, including the accused, for whom he stands surety, with the particulars.' },
      { q: 'Can a surety be a relative of the accused?', a: 'Yes. The affidavit states the relationship, if any. The court looks at whether the surety is solvent and able to secure the accused\'s appearance.' },
    ],
    sources: [
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023, Sections 485 and 486 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
    ],
    checkedAgainst: 'the Bharatiya Nagarik Suraksha Sanhita, 2023, Sections 485 and 486',
    cta: 'Draft a surety affidavit with DifAi',
  },
  {
    slug: 'memo-of-appearance-format',
    kind: 'format',
    crumb: 'Memo of appearance format',
    updated: '2026-12-01',
    published: '2026-12-01',
    draft: true,
    title: 'Memo of Appearance Format for Advocates | DifAi',
    description: `Memo of appearance format for an advocate entering appearance for a party, in district courts and High Courts. ${FREE}`,
    h1: 'Memo of appearance format for advocates',
    answer:
      'A memo of appearance is a short filing by which an advocate tells the court that he or she appears for a party in a case. It gives the court, the case number and cause title, the party represented, and the advocate\'s name and enrolment number. In civil suits, Order III Rule 4 of the Code of Civil Procedure, 1908 requires one from an advocate engaged only to plead.',
    body: `
<h2>The format</h2>
<p>This is the order DifAi uses. The cause title always shows the party who brought the case first, even when you appear for the respondent.</p>
<pre class="format">MEMO OF APPEARANCE

IN THE COURT OF [NAME OF THE COURT] AT [PLACE]

[Case No., e.g. O.S. No. ____ of (Year)]

[Name of the petitioner / plaintiff]        ... [Petitioner / Plaintiff]

Versus

[Name of the respondent / defendant]        ... [Respondent / Defendant]

[In a High Court, where required:
To,
The Deputy Registrar, [Appellate Side / Original Side],
High Court of [State], [Place].]

Please enter my appearance on behalf of the [Petitioner /
Respondent / Plaintiff / Defendant / Accused] ([Name of the party])
in the above case, as I have been duly instructed in that behalf.

Place: [Place]          Dated: [Date]

                                        [Name of the advocate]
                                        Counsel for [the party]
Enrolment No.: [Enrolment number]</pre>
<h2>Parts of a memo of appearance</h2>
<table>
<tr><th>Part</th><th>What to write</th></tr>
<tr><td>Court and case number</td><td>The court and the number of the case, appeal or petition in which you appear.</td></tr>
<tr><td>Cause title</td><td>Both parties with their roles, the party who brought the case first.</td></tr>
<tr><td>Addressee</td><td>Optional. In a High Court, the officer of the registry the memo is addressed to, such as the Deputy Registrar.</td></tr>
<tr><td>Party represented</td><td>The role and name of your client. DifAi will not draft the memo without the role.</td></tr>
<tr><td>Statement</td><td>A request to enter your appearance, as you have been instructed.</td></tr>
<tr><td>Signature block</td><td>Your name, "Counsel for" the party, and your enrolment number. DifAi will not draft the memo without the advocate's name.</td></tr>
</table>
<h2>Memo of appearance and vakalatnama</h2>
<table>
<tr><th>Point</th><th>Rule</th></tr>
<tr><td>Vakalatnama</td><td>The vakalatnama is the client's written authority appointing you. It is signed by the client and accepted by you. See the <a href="/vakalatnama-format">vakalatnama format</a>.</td></tr>
<tr><td>Memo of appearance</td><td>The memo is your own notice to the court and registry that you appear. It is signed by you alone.</td></tr>
<tr><td>Advocate engaged only to plead</td><td>Under Order III Rule 4 CPC, an advocate engaged only to plead must file a memorandum of appearance, signed by the advocate, stating the names of the parties, the party for whom the advocate appears, and the person who authorised the appearance. This does not apply where the advocate is engaged by another advocate already appointed to act for that party.</td></tr>
<tr><td>Caveats and notices</td><td>A memo is commonly filed when you appear for a caveator or for a respondent on notice, so that the registry lists your name and serves papers on you.</td></tr>
<tr><td>Court practice</td><td>High Courts and district courts have their own rules on when a memo is needed and whom it is addressed to. Follow your court's practice.</td></tr>
</table>
<p>If you appear for a caveator, see the <a href="/caveat-petition-format">caveat petition format</a>. Once your name is on record, track the listings through <a href="/ecourts-case-status">eCourts case status</a>.</p>
<h2>Memo of appearance format in Word, PDF, Tamil or Hindi</h2>
<p>DifAi gives the finished memo as a Word file and as a PDF. A memo filed in a district court or other court below the High Court can also be translated into any of 11 Indian languages: Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and Assamese. A memo filed in a High Court stays in English.</p>
<h2>Draft it in DifAi</h2>
<p>Give DifAi the case number, the parties, the party you appear for and your enrolment number. It sets the cause title in the right order, asks for anything missing and never invents facts: a detail you have not given stays as a marked blank. Download it in Word or PDF, and add the case to your <a href="/advocate-diary">advocate diary</a>.</p>`,
    faq: [
      { q: 'What is the difference between a vakalatnama and a memo of appearance?', a: 'A vakalatnama is the client\'s authority appointing the advocate, signed by the client. A memo of appearance is the advocate\'s own notice that he or she appears for a party, signed by the advocate.' },
      { q: 'When is a memo of appearance mandatory in a civil suit?', a: 'Under Order III Rule 4 of the Code of Civil Procedure, 1908, an advocate engaged only to plead must file one before pleading, unless engaged by another advocate already appointed to act for that party.' },
      { q: 'What details go in a memo of appearance?', a: 'The court, the case number, the cause title, the party you appear for, your name, the words Counsel for the party, your enrolment number, and the place and date.' },
    ],
    sources: [
      { label: 'Code of Civil Procedure, 1908, Order III Rule 4 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/2191' },
    ],
    checkedAgainst: 'the Code of Civil Procedure, 1908, Order III Rule 4',
    cta: 'Draft a memo of appearance with DifAi',
  },
  {
    slug: 'pricing',
    kind: 'hub',
    draft: !v4,
    nav: 'Pricing',
    crumb: 'Pricing',
    updated: '2026-11-16',
    title: `Pricing: Legal Drafting Plans from ${inr(V5.advocate.monthly)}/Month | DifAi`,
    description: `Advocate ${inr(V5.advocate.monthly)}, Chambers ${inr(V5.chambers.monthly)} (3 advocates) and Firm ${inr(V5.law_firm.monthly)} (8 advocates) a month plus GST, each with AI credits and eCourts.`,
    h1: 'DifAi pricing',
    answer: `DifAi has three plans by team size: Advocate at ${inr(V5.advocate.monthly)} a month for one advocate with ${V5.advocate.credits} AI credits, Chambers at ${inr(V5.chambers.monthly)} for up to ${V5.chambers.seats} advocates with ${V5.chambers.credits} credits, and Firm at ${inr(V5.law_firm.monthly)} for up to ${V5.law_firm.seats} advocates with ${V5.law_firm.credits} credits. Prices are plus 18% GST. Firms of nine or more get an Enterprise quote.`,
    body: `
<h2>Plans</h2>
<table>
<tr><th>Plan</th><th>Monthly</th><th>Yearly</th><th>AI credits</th></tr>
${plans.map((p) => `<tr><td><strong>${p.name}</strong><br />${p.seats === 1 ? '1 advocate' : `up to ${p.seats} advocates`}</td><td>${inr(p.monthly)} + GST</td><td>${inr(p.yearly)} + GST (save ${inr(p.monthly * 12 - p.yearly)})</td><td>${p.credits} a month${p.seats > 1 ? ', shared' : ''}</td></tr>`).join('\n')}
<tr><td><strong>Enterprise</strong><br />9 advocates and above</td><td colspan="3">Custom quote. Write to <a href="mailto:support@sirahdigital.in">support@sirahdigital.in</a>.</td></tr>
</table>
<p>Prices are exclusive of GST: 18% GST is added at checkout, and every payment comes with a GST tax invoice. One AI credit is one drafted page of 400 words.</p>
<h2>Every plan includes</h2>
<ul>
<li>Cases, the advocate diary and eCourts sync by CNR number</li>
<li>eFiling help, the limitation calculator and land records</li>
<li>84 court-ready Indian formats for drafting, and any other document on request</li>
<li>The web app and the Android app</li>
</ul>
<h2>Munshi seat</h2>
<p>Add a clerk or staff member for ${inr(V5.munshi.monthly)} a month (${inr(V5.munshi.yearly)} a year) plus GST on any paid plan, up to four. A Munshi seat covers the diary, cause list, eCourts and documents, without AI drafting.</p>
<h2>Already on the free launch?</h2>
<p>Advocates who signed up during the free launch keep it until 1 June 2027, as promised.</p>`,
    faq: [
      { q: 'Do the prices include GST?', a: 'No. Prices are exclusive of GST; 18% GST is added at checkout, and each payment comes with a GST tax invoice.' },
      { q: 'Can I change my plan later?', a: 'Yes. Pick a new plan from Plan & Billing in the app. A different plan starts on the day you pay; paying again for the same plan adds a period after the current one.' },
      { q: 'How do I pay?', a: 'Payments go through Razorpay by UPI, card or netbanking, for one month or one year at a time. Nothing renews automatically, and a year costs eleven months.' },
      { q: 'What is a Munshi seat?', a: `A seat for a clerk or staff member at ${inr(V5.munshi.monthly)} a month plus GST. They get the diary, cause list, eCourts and documents, but not AI drafting.` },
    ],
    cta: 'Choose your plan',
  },
];
}

export const PAGES = buildPages();
