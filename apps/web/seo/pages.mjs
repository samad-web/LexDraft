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
    draft: true,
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
    draft: true,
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
    draft: true,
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
    draft: true,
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
    draft: true,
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
    draft: true,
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
    draft: true,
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
    draft: true,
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
    draft: true,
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
    draft: true,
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
