// Improved statute section pages (section pages review 2026-12-15, step 3). A note replaces the
// generated answer and description and adds question-headed practice notes above the Act's text.
// A note goes live only when an advocate has reviewed it: set reviewedBy and reviewedOn. Until then
// it shows only in the review preview (node seo/preview-notes.mjs <dir>). `review` lines are for the
// reviewing advocate and are never published.
//
// Facts come from the Gazette text in <act>.json. Old-law wording was compared on 2026-12-16
// against Indian Kanoon (India Code did not serve section text that day); see each `review`.

const IK = (doc) => `https://indiankanoon.org/doc/${doc}/`;
const s = (n, act = 'bns') => `<a href="/section-${n}-${act}">Section ${n} ${act.toUpperCase()}</a>`;
const ILLUSTRATION = '<p class="note">Illustration only: made-up facts, not a real case.</p>';

/** @type {Record<string, any>} */
export const NOTES = {
  'section-101-bns': {
    reviewedBy: null,
    reviewedOn: null,
    description:
      'Section 101 BNS defines murder: the four limbs, the five Exceptions, who must prove them, and changes from Section 300 IPC. Punishment is in Section 103.',
    answer:
      'Section 101 of the Bharatiya Nyaya Sanhita, 2023 (BNS) says when culpable homicide is murder: the act is done to cause death, or to cause an injury the offender knows is likely to kill that person or that is enough in the ordinary course of nature to kill, or the offender knows it is so dangerous it will in all probability kill. Five Exceptions bring it down to culpable homicide.',
    questions: [
      {
        q: 'Is murder under the BNS bailable?',
        html: `<p>No. Section 101 only defines murder. The punishment is in ${s(103)}: death or imprisonment for life, and fine. Under the First Schedule to the BNSS, murder is cognizable, non-bailable and triable by the Court of Session.</p>
<p>A Magistrate can't release a person on bail if there are reasonable grounds to believe they committed an offence punishable with death or life imprisonment (${s(480, 'bnss')}(1)(i)), unless the person is a child, a woman, or sick or infirm. So a bail application in a murder case generally goes to the Court of Session or the High Court under ${s(483, 'bnss')}.</p>`,
      },
      {
        q: 'How is murder different from culpable homicide?',
        html: `<p>Every murder is culpable homicide, but not the other way round. ${s(100)} defines culpable homicide: causing death with the intention to kill, or to cause an injury likely to kill, or knowing the act is likely to kill. Section 101 picks out the graver cases in clauses (a) to (d).</p>
<p>A killing that meets Section 100 but not Section 101, or that falls within one of its five Exceptions, is culpable homicide not amounting to murder. That's punished under ${s(105)}: life imprisonment, or 5 to 10 years, and fine, where there was an intention; up to 10 years and fine where there was only knowledge. Section 105 has no death sentence.</p>`,
      },
      {
        q: 'What does the prosecution have to prove?',
        html: `<p>That the accused's act caused the death, and that it falls within one of clauses (a) to (d). Intention and knowledge are rarely admitted, so they're argued from the evidence: the weapon, the part of the body hit, the number and nature of the injuries, and what was said or done before and after.</p>
<p>For clause (c), the medical evidence carries the case. Check whether the post-mortem report and the doctor's evidence actually say the injury was sufficient in the ordinary course of nature to cause death, and whether that was the injury the accused intended to cause.</p>`,
      },
      {
        q: 'When does a killing fall short of murder?',
        html: `<p>When one of the five Exceptions applies:</p>
<ul>
<li><strong>Grave and sudden provocation,</strong> which deprives the offender of self-control. Not if the offender sought the provocation, or it came from something done in obedience to the law, by a public servant lawfully using their powers, or in lawful private defence. Whether it was grave and sudden enough is a question of fact.</li>
<li><strong>Exceeding the right of private defence</strong> in good faith, without premeditation and without intending more harm than necessary.</li>
<li><strong>A public servant</strong> (or a person helping one) who exceeds their legal powers, acting in good faith and without ill-will.</li>
<li><strong>A sudden fight</strong> in the heat of passion on a sudden quarrel, without premeditation, undue advantage or cruel or unusual conduct. It doesn't matter who started it.</li>
<li><strong>Consent</strong> of a person above eighteen who suffers death or takes the risk of it.</li>
</ul>`,
      },
      {
        q: 'Who has to prove an Exception?',
        html: `<p>The accused. Under <a href="/section-108-bsa">Section 108 BSA</a>, the burden of proving circumstances that bring the case within a special exception in the BNS is on the accused, and the court presumes those circumstances are absent. So an Exception has to be built from the evidence, usually through cross-examination and the defence's own witnesses.</p>`,
      },
      {
        q: 'What does this look like in practice?',
        html: `${ILLUSTRATION}
<p>A and B quarrel over a boundary wall. A goes home, comes back with an iron rod and hits B twice on the head. B dies in hospital. The doctor says the head injuries were sufficient in the ordinary course of nature to cause death.</p>
<p>The prosecution relies on clause (c). A's leaving and returning with the rod points away from a sudden fight, so Exception 4 is hard to argue. If the blows had been struck in the middle of the quarrel itself, without premeditation, Exception 4 would need a closer look.</p>`,
      },
      {
        q: 'What changed from Section 300 IPC?',
        html: `<p>Very little in substance. The four limbs of Section 300 IPC are now clauses (a) to (d), and the three provisos to Exception 1 are now one proviso with clauses (a) to (c). The five Exceptions read the same.</p>
<p>The punishment, old Section 302 IPC, is now ${s(103)}(1). ${s(103)}(2) is new: murder by a group of five or more acting together on the ground of race, caste or community, sex, place of birth, language, personal belief or a similar ground.</p>`,
      },
    ],
    faq: [
      { q: 'Is murder under Section 101 BNS bailable?', a: 'No. Murder, punished under Section 103 BNS, is cognizable, non-bailable and triable by the Court of Session under the First Schedule to the BNSS.' },
      { q: 'How many Exceptions does Section 101 BNS have?', a: 'Five: grave and sudden provocation, exceeding private defence, a public servant exceeding their powers, a sudden fight, and consent of a person above eighteen.' },
      { q: 'Which court tries murder: a Magistrate or the Court of Session?', a: 'The Court of Session, under the First Schedule to the BNSS.' },
      { q: 'What changes if the accused acted on grave and sudden provocation?', a: 'If Exception 1 applies, the offence is culpable homicide not amounting to murder, punished under Section 105 BNS. It does not apply if the provocation was sought by the offender, or came from something done lawfully under the law, by a public servant, or in private defence.' },
      { q: 'Is Section 101 BNS the same as Section 302 IPC?', a: 'No. Section 101 BNS replaces Section 300 IPC, the definition of murder. Section 302 IPC, the punishment, is now Section 103(1) BNS.' },
    ],
    sources: [
      { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023, Sections 480 and 483 and First Schedule (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
      { label: 'Bharatiya Sakshya Adhiniyam, 2023, Section 108 (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20063' },
      { label: 'Indian Penal Code, 1860, Section 300 (Indian Kanoon)', url: IK(626019) },
      { label: 'Indian Penal Code, 1860, Section 302 (Indian Kanoon)', url: IK(1560742) },
    ],
    review: [
      'IPC 300 and 302 compared on Indian Kanoon (its IPC page is dated 7 Feb 2022). India Code did not serve section text on 2026-12-16. Please confirm against the Gazette or India Code.',
      'Practice notes on proving intention and the medical evidence are general guidance written without case law. Add a verified citation only if you want one.',
      'Bail route sentence ("generally goes to the Court of Session or the High Court") is a practice statement. Please confirm.',
    ],
  },

  'section-303-bns': {
    reviewedBy: null,
    reviewedOn: null,
    description:
      'Section 303 BNS on theft: what must be proved, punishment, community service for a first theft under ₹5,000, bail, compounding and changes from 379 IPC.',
    answer:
      'Section 303 of the Bharatiya Nyaya Sanhita, 2023 (BNS) defines theft as dishonestly moving movable property out of someone’s possession without their consent. It’s punishable with up to three years, fine, or both. A repeat conviction means one to five years’ rigorous imprisonment and fine. A first-time theft of property worth under ₹5,000 gets community service once the property or its value is returned.',
    questions: [
      {
        q: 'Is theft under Section 303 BNS bailable?',
        html: `<p>The First Schedule to the BNSS lists theft under Section 303(2) as cognizable, non-bailable and triable by any Magistrate. It has a separate row for property worth less than ₹5,000, punishable with community service on return of the property or its value, and lists that row as non-cognizable and bailable.</p>
<p>The Schedule's own note says its entries give the substance of the section, not its exact words, so read the row with the proviso to Section 303(2).</p>`,
      },
      {
        q: 'What must be proved for theft?',
        html: `<p>Five things, all from Section 303(1):</p>
<ul>
<li>a dishonest intention, at the time the property is moved;</li>
<li>movable property (land isn't, but something cut from the land becomes movable once it's severed);</li>
<li>taken out of someone's possession;</li>
<li>without their consent, which may be express or implied;</li>
<li>and actually moved in order to take it.</li>
</ul>
<p>Possession and dishonesty are where most cases turn. The Act's own illustrations show the line. Property already entrusted to the accused points to criminal breach of trust under ${s(316)}. Property found that isn't in anyone's possession points to dishonest misappropriation under ${s(314)}. Taking something in good faith believing it's your own isn't theft at all.</p>`,
      },
      {
        q: 'When does community service apply?',
        html: `<p>The proviso to Section 303(2) needs three things together: the stolen property is worth less than ₹5,000, the person is convicted for the first time, and the property is restored or its value returned. Then the person "shall be punished with community service".</p>
<p>Community service is work the court orders a convict to do for the community, without pay (Explanation to ${s(23, 'bnss')}). If you're relying on the proviso, put the restoration on record: the seizure memo, a receipt from the owner, or the court's own record of the property being returned.</p>`,
      },
      {
        q: 'Can theft be compounded?',
        html: `<p>Yes. Theft under Section 303(2) is in the first table of ${s(359, 'bnss')}: the owner of the stolen property can compound it without the court's permission. See the guide to <a href="/compounding-of-offences-section-359-bnss">compounding of offences under Section 359 BNSS</a>.</p>`,
      },
      {
        q: 'What does this look like in practice?',
        html: `${ILLUSTRATION}
<p>R, with no earlier conviction, takes a mobile phone worth ₹4,500 from a shop counter. The phone is recovered from R the same day and handed back to the shopkeeper.</p>
<p>All three conditions of the proviso are met if R is convicted: value under ₹5,000, first conviction, property restored. The sentence is community service. Had R been convicted of theft before, the proviso wouldn't apply, and the repeat-conviction limb of Section 303(2) would: at least one year's rigorous imprisonment.</p>`,
      },
      {
        q: 'What changed from Sections 378 and 379 IPC?',
        html: `<p>The definition in Section 378 IPC is carried into Section 303(1) almost word for word. Section 379 IPC's punishment (up to three years, fine, or both) is kept in Section 303(2), with two additions:</p>
<ul>
<li>a second or later conviction now carries a minimum of one year's rigorous imprisonment, up to five years, and fine;</li>
<li>a first-time theft of property under ₹5,000 gets community service once the property or its value is returned.</li>
</ul>
<p>Snatching is now a separate offence under ${s(304)}.</p>`,
      },
    ],
    faq: [
      { q: 'Is theft under Section 303 BNS bailable?', a: 'The First Schedule to the BNSS lists it as cognizable and non-bailable. Its separate row for property worth under ₹5,000 is non-cognizable and bailable.' },
      { q: 'How many years of imprisonment can theft carry?', a: 'Up to three years, or fine, or both. A second or later conviction carries rigorous imprisonment of one to five years and fine.' },
      { q: 'Which applies to a first theft under ₹5,000: jail or community service?', a: 'Community service, if the person is convicted for the first time and the property or its value is returned.' },
      { q: 'What changes if the person took the property believing it was theirs?', a: 'There is no dishonest intention, so it is not theft. The Act’s own illustration (p) to Section 303 says so.' },
      { q: 'Is Section 303 BNS the same as Section 379 IPC?', a: 'Partly. Section 303(1) replaces Section 378 IPC (the definition) and Section 303(2) replaces Section 379 IPC (the punishment), with a new minimum for repeat convictions and community service for small first thefts.' },
    ],
    sources: [
      { label: 'Indian Penal Code, 1860, Section 378 (Indian Kanoon)', url: IK(1280620) },
      { label: 'Indian Penal Code, 1860, Section 379 (Indian Kanoon)', url: IK(1101188) },
    ],
    review: [
      'The Schedule row for 303(2) as held in bns.json gives only the 1 to 5 year punishment, not the basic 3-year limb. Please check the Gazette First Schedule and say if the "Is theft bailable" answer needs more.',
      'Compounding: from the first table of BNSS 359(1) as extracted (Theft, 303(2), the owner of the property stolen).',
      'IPC 378 and 379 compared on Indian Kanoon; India Code unreachable on 2026-12-16.',
      'The example treats police recovery and handing back as "restoration of the stolen property" under the proviso. Please confirm that reading, or change the example to the accused returning it.',
    ],
  },

  'section-318-bns': {
    reviewedBy: null,
    reviewedOn: null,
    description:
      'Section 318 BNS on cheating: the elements, 318(2), (3) and (4) compared, bail and compounding, and why 318(4), the old 420 IPC, is the serious one.',
    answer:
      'Section 318 of the Bharatiya Nyaya Sanhita, 2023 (BNS) defines cheating and punishes it in three tiers: up to three years for simple cheating, up to five years where the offender was bound to protect the victim’s interest, and up to seven years and fine where the victim is induced to deliver property. Section 318(4) replaces Section 420 IPC.',
    questions: [
      {
        q: 'Is cheating under Section 318 BNS bailable?',
        html: `<p>It depends on the sub-section. Under the First Schedule to the BNSS:</p>
<ul>
<li><strong>318(2), cheating:</strong> up to 3 years, or fine, or both. Non-cognizable, bailable, any Magistrate.</li>
<li><strong>318(3), cheating a person whose interest the offender had to protect:</strong> up to 5 years, or fine, or both. Non-cognizable, bailable, any Magistrate.</li>
<li><strong>318(4), cheating and dishonestly inducing delivery of property:</strong> up to 7 years and fine. Cognizable, non-bailable, Magistrate of the first class.</li>
</ul>`,
      },
      {
        q: 'What must be proved for cheating?',
        html: `<p>Deception, and an inducement that follows from it. Section 318(1) covers two kinds:</p>
<ul>
<li>fraudulently or dishonestly inducing the deceived person to deliver property, or to consent to someone keeping it; or</li>
<li>intentionally inducing them to do or not do something they otherwise wouldn't, which causes or is likely to cause harm to their body, mind, reputation or property.</li>
</ul>
<p>Hiding facts dishonestly counts as deception (Explanation to Section 318(1)).</p>`,
      },
      {
        q: 'Is a broken promise cheating?',
        html: `<p>Not by itself. The Act's illustration (g) draws the line: if a person intended to deliver when they took the money, and later broke the contract, they haven't cheated and are liable only in a civil action. The deception has to exist when the property is obtained.</p>
<p>So a complaint should set out what was said or hidden at the start, and why it was false then. A complaint that only shows a later failure to pay or perform invites the answer that the dispute is civil.</p>`,
      },
      {
        q: 'When does Section 318(4) apply instead of 318(2)?',
        html: `<p>When the cheating dishonestly induces the person deceived to deliver property to anyone, or to make, alter or destroy a valuable security, or anything signed or sealed that can become one. That's what makes the offence cognizable and non-bailable. Where nothing was delivered and no valuable security was made, altered or destroyed, Section 318(4) doesn't fit, and the charge can only be under Section 318(2) or (3).</p>`,
      },
      {
        q: 'Can cheating be compounded?',
        html: `<p>Yes, by the person cheated. Under ${s(359, 'bnss')}, cheating under Section 318(2) can be compounded without the court's permission. Cheating under Section 318(3) or 318(4) needs the permission of the court where the case is pending. See <a href="/compounding-of-offences-section-359-bnss">compounding of offences under Section 359 BNSS</a>.</p>`,
      },
      {
        q: 'What does this look like in practice?',
        html: `${ILLUSTRATION}
<p>M tells K that he holds an allotment letter for a flat and takes ₹5,00,000 from K as an advance for selling it. There's no allotment letter. M never had one.</p>
<p>The deception existed when the money was taken, and K was induced to deliver property, so the case falls under Section 318(4). If M had held a genuine allotment and later failed to complete the sale, illustration (g) would point to a civil claim, not cheating.</p>`,
      },
      {
        q: 'What changed from Sections 415 to 420 IPC?',
        html: `<p>The IPC spread cheating over separate sections. The BNS puts it in one:</p>
<ul>
<li>Section 415 IPC (definition) is now Section 318(1), in the same words.</li>
<li>Section 417 IPC (punishment) is now Section 318(2), and the maximum went up from one year to three years.</li>
<li>Section 418 IPC is now Section 318(3), and the maximum went up from three years to five years.</li>
<li>Section 420 IPC is now Section 318(4), with the same seven years and fine.</li>
</ul>`,
      },
    ],
    faq: [
      { q: 'Is Section 318(4) BNS bailable?', a: 'No. Under the First Schedule to the BNSS it is cognizable, non-bailable and triable by a Magistrate of the first class.' },
      { q: 'How many years of imprisonment can cheating under Section 318(2) BNS carry?', a: 'Up to three years, or fine, or both. Under Section 417 IPC the maximum was one year.' },
      { q: 'Which section replaces Section 420 IPC: 318(2) or 318(4) BNS?', a: 'Section 318(4) BNS, with the same punishment of up to seven years and fine.' },
      { q: 'What changes if the person meant to keep the promise when taking the money?', a: 'Then it is not cheating. The Act’s illustration (g) says a later breach of contract gives only a civil claim.' },
      { q: 'Can cheating under Section 318(2) BNS be compounded without the court’s permission?', a: 'Yes, by the person cheated, under the first table of Section 359 BNSS.' },
    ],
    sources: [
      { label: 'Indian Penal Code, 1860, Section 415 (Indian Kanoon)', url: IK(1306824) },
      { label: 'Indian Penal Code, 1860, Section 417 (Indian Kanoon)', url: IK(105503) },
      { label: 'Indian Penal Code, 1860, Section 418 (Indian Kanoon)', url: IK(1359568) },
      { label: 'Indian Penal Code, 1860, Section 420 (Indian Kanoon)', url: IK(1436241) },
    ],
    review: [
      'IPC 417 (1 year) and 418 (3 years) maximums read on Indian Kanoon on 2026-12-16; please confirm against India Code or the Gazette.',
      'The "broken promise" note rests only on illustration (g) to Section 318. No case law used.',
      'Compounding: 318(2) in the first table of BNSS 359; 318(3) and 318(4) in the second table (court permission).',
    ],
  },

  'section-356-bns': {
    reviewedBy: null,
    reviewedOn: null,
    description:
      'Section 356 BNS on criminal defamation: what must be proved, the ten Exceptions, who can file a complaint, bail, compounding and community service.',
    answer:
      'Section 356 of the Bharatiya Nyaya Sanhita, 2023 (BNS) makes it defamation to make or publish an imputation about a person, meaning to harm their reputation or knowing it will. Ten Exceptions cover truth for the public good, fair opinion and good-faith complaints. It’s punishable with up to two years’ simple imprisonment, fine, both, or community service.',
    questions: [
      {
        q: 'Is defamation under Section 356 BNS bailable?',
        html: `<p>Yes. Under the First Schedule to the BNSS, defamation under Section 356(2) is non-cognizable and bailable, and triable by a Magistrate of the first class. The punishment is simple imprisonment up to two years, or fine, or both, or community service.</p>
<p>The exception is defamation of the President, the Vice-President, a Governor, an Administrator of a Union territory or a Minister about their public functions, on a complaint by the Public Prosecutor. That's triable by the Court of Session.</p>`,
      },
      {
        q: 'Who can file a defamation case?',
        html: `<p>Only "some person aggrieved by the offence", by a complaint to the court (${s(222, 'bnss')}(1)). Because the court takes cognizance only on that complaint, the case starts before the Magistrate, not with an FIR. If the aggrieved person is a child, of unsound mind, has an intellectual disability, can't complain because of sickness or infirmity, or is a woman who by local custom ought not to be made to appear in public, someone else may complain for them with the court's leave.</p>
<p>For the high office-holders and public servants named in Section 222(2), the Court of Session may take cognizance on a written complaint by the Public Prosecutor. See the guide to a <a href="/private-complaint-section-223-bnss">private complaint under Section 223 BNSS</a>.</p>`,
      },
      {
        q: 'What must be proved?',
        html: `<ul>
<li>An imputation about a person, by spoken or written words, signs or visible representations.</li>
<li>That the accused made or published it, in any manner.</li>
<li>An intention to harm the person's reputation, or knowledge or reason to believe it would.</li>
</ul>
<p>Harm to reputation has a narrow meaning (Explanation 4): the imputation must lower the person's moral or intellectual character, their character for caste or calling, or their credit, in the eyes of others. An imputation about a company or a group can be defamation, and so can one about a dead person if it would have harmed them while living and is meant to hurt the family.</p>`,
      },
      {
        q: 'What are the defences?',
        html: `<p>Section 356(1) has ten Exceptions. In short:</p>
<ol>
<li>A true imputation, if publishing it is for the public good. Truth alone isn't enough.</li>
<li>Good-faith opinion on a public servant's public conduct.</li>
<li>Good-faith opinion on anyone's conduct on a public question.</li>
<li>A substantially true report of court proceedings.</li>
<li>Good-faith opinion on a decided case, or on the conduct of parties, witnesses and agents in it.</li>
<li>Good-faith opinion on a performance submitted to the public, such as a book or a speech.</li>
<li>Good-faith censure by a person with lawful authority over the other.</li>
<li>A good-faith accusation to a person with lawful authority over the accused.</li>
<li>An imputation made in good faith to protect someone's interests or for the public good.</li>
<li>A caution given in good faith for the good of the listener or the public.</li>
</ol>
<p>Each opinion Exception covers character only so far as it appears in the conduct or work, and no further.</p>`,
      },
      {
        q: 'Can defamation be compounded?',
        html: `<p>Yes, by the person defamed. Under ${s(359, 'bnss')}, defamation under Section 356(2), (3) and (4) can be compounded without the court's permission, except defamation of the high office-holders above, which needs the court's permission.</p>`,
      },
      {
        q: 'What does this look like in practice?',
        html: `${ILLUSTRATION}
<p>A trader posts on a public social media page that a rival "mixes chalk in his flour and has cheated half the town". The rival files a complaint before the Magistrate under Section 222(1) BNSS, attaching screenshots and witnesses who read the post.</p>
<p>The trader would need to prove the statement is true and that publishing it was for the public good (Exception 1), or that it was made in good faith to protect the public (Exception 9). A claim that "I was only warning people" is tested against Exceptions 9 and 10.</p>`,
      },
      {
        q: 'What changed from Sections 499 and 500 IPC?',
        html: `<p>The definition in Section 499 IPC is carried into Section 356(1), with the words "in any manner" added after "makes or publishes". The punishment in Section 500 IPC (up to two years' simple imprisonment, or fine, or both) is kept in Section 356(2), and community service is added as an option.</p>`,
      },
    ],
    faq: [
      { q: 'Is defamation under Section 356 BNS bailable?', a: 'Yes. Under the First Schedule to the BNSS it is non-cognizable and bailable.' },
      { q: 'How many years of imprisonment can defamation carry?', a: 'Up to two years’ simple imprisonment, or fine, or both, or community service, under Section 356(2) BNS.' },
      { q: 'Which route starts a defamation case: an FIR or a complaint to the court?', a: 'A complaint to the court by the person aggrieved, under Section 222(1) BNSS. For certain high office-holders, the Public Prosecutor may complain to the Court of Session.' },
      { q: 'What changes if the statement is true?', a: 'Truth is a defence only if publishing it is for the public good (Exception 1). Whether it is for the public good is a question of fact.' },
      { q: 'Can defamation be compounded by the person defamed?', a: 'Yes. Under Section 359 BNSS it can be compounded without the court’s permission, except defamation of high office-holders, which needs the court’s permission.' },
    ],
    sources: [
      { label: 'Indian Penal Code, 1860, Section 499 (Indian Kanoon)', url: IK(1041742) },
      { label: 'Indian Penal Code, 1860, Section 500 (Indian Kanoon)', url: IK(1408202) },
    ],
    review: [
      'The Explanations and Exceptions of 356(1) were NOT compared word for word with IPC 499, so the page does not claim they are unchanged. Please check them if you want the "What changed" answer to say more.',
      'Sections 356(3) and (4) were not compared with IPC 501 and 502, so the "What changed" answer does not mention them.',
      'The example uses a social media post; the "in any manner" wording is noted but no claim is made that it was added for online posts.',
    ],
  },

  'section-35-bnss': {
    reviewedBy: null,
    reviewedOn: null,
    description:
      'Section 35 BNSS on police arrest without warrant: the grounds, the seven-year line, reasons in writing, the notice instead of arrest, and DSP permission.',
    answer:
      'Section 35 of the Bharatiya Nagarik Suraksha Sanhita, 2023 (BNSS) lists when the police may arrest without a warrant. For offences punishable with up to seven years, arrest must be necessary for a listed reason, with reasons in writing; otherwise the police issue a notice to appear. Non-cognizable offences need a warrant. Arresting someone infirm or over sixty needs DSP permission in some cases.',
    questions: [
      {
        q: 'Can the police arrest without a warrant for any offence?',
        html: `<p>No. Section 35(1) lists the grounds. The main ones are a cognizable offence committed in the officer's presence, and a complaint, credible information or reasonable suspicion of a cognizable offence. The rest cover proclaimed offenders, suspected stolen property, obstructing the police or escaping custody, suspected deserters, extradition cases, released convicts breaking their rules, and a requisition from another officer.</p>
<p>For a non-cognizable offence, there's no arrest except under a warrant or a Magistrate's order (Section 35(2)), subject to ${s(39, 'bnss')} (refusing to give name and residence).</p>`,
      },
      {
        q: 'Why does seven years matter?',
        html: `<p>It decides how much the officer has to justify.</p>
<ul>
<li><strong>Up to seven years (Section 35(1)(b)):</strong> the officer must have reason to believe the person committed the offence, and be satisfied that arrest is necessary to prevent a further offence, for proper investigation, to stop evidence being destroyed or tampered with, to stop threats or inducements to witnesses, or to secure attendance in court. Reasons go in writing. If the officer decides not to arrest, that reason goes in writing too.</li>
<li><strong>More than seven years, or death (Section 35(1)(c)):</strong> credible information and reason to believe are enough.</li>
</ul>`,
      },
      {
        q: 'When must the police issue a notice instead?',
        html: `<p>Whenever arrest isn't required under Section 35(1), the officer "shall" issue a notice to appear (Section 35(3)). A person who complies, and keeps complying, isn't arrested for that offence unless the officer records reasons. A person who doesn't comply, or won't identify themselves, can be arrested. The full procedure is in the guide to the <a href="/notice-of-appearance-section-35-bnss">notice of appearance under Section 35 BNSS</a>.</p>`,
      },
      {
        q: 'Who can’t be arrested without a senior officer’s permission?',
        html: `<p>A person who is infirm or above sixty, for an offence punishable with less than three years. Arrest then needs the prior permission of an officer not below the rank of Deputy Superintendent of Police (Section 35(7)).</p>`,
      },
      {
        q: 'What must the police tell a person they arrest?',
        html: `<ul>
<li>Full particulars of the offence or other grounds for the arrest, at once (${s(47, 'bnss')}(1)).</li>
<li>For a bailable offence, that they're entitled to bail and may arrange sureties (Section 47(2)).</li>
<li>They can't be held beyond 24 hours without a Magistrate's order under Section 187, leaving out travel time to the court (${s(58, 'bnss')}).</li>
</ul>`,
      },
      {
        q: 'What should a lawyer check at the first production?',
        html: `<p>For an offence punishable with up to seven years, ask to see the reasons recorded under Section 35(1)(b) and whether they match a listed purpose. Ask whether a notice under Section 35(3) was issued, and if the person complied, what reasons were recorded for arresting anyway. Where the person is over sixty or infirm and the offence carries less than three years, ask for the DSP's permission under Section 35(7).</p>`,
      },
      {
        q: 'What does this look like in practice?',
        html: `${ILLUSTRATION}
<p>A 67-year-old retired clerk is named in an FIR for an offence punishable with up to two years. The police arrive to arrest him.</p>
<p>The offence carries less than three years and he's above sixty, so Section 35(7) needs a DSP's prior permission. The offence is also under seven years, so the officer needs a Section 35(1)(b) reason recorded in writing, or should issue a notice under Section 35(3) instead.</p>`,
      },
      {
        q: 'What changed from Sections 41 and 41A CrPC?',
        html: `<ul>
<li>Sections 41 and 41A CrPC are now one section. Section 41A (the notice of appearance) is now Section 35(3) to (6), in the same words for compliance and non-compliance.</li>
<li>Old clause 41(1)(ba), for offences above seven years, is now Section 35(1)(c), so the later clauses each move down one letter.</li>
<li>Section 35(7), DSP permission to arrest a person who is infirm or above sixty for an offence under three years, is new.</li>
</ul>`,
      },
    ],
    faq: [
      { q: 'Can the police arrest without a warrant for a non-cognizable offence?', a: 'No. Section 35(2) BNSS allows arrest only under a warrant or a Magistrate’s order, subject to Section 39.' },
      { q: 'How many years of punishment marks the line between Section 35(1)(b) and (c)?', a: 'Seven. Up to seven years, arrest must be necessary for a listed reason recorded in writing; above seven years, credible information and reason to believe are enough.' },
      { q: 'Which comes first for an offence punishable with up to seven years: arrest or a notice?', a: 'A notice to appear under Section 35(3), unless the officer is satisfied arrest is necessary under Section 35(1)(b) and records the reasons.' },
      { q: 'What changes if the person is above sixty and the offence carries less than three years?', a: 'Arrest needs the prior permission of an officer not below the rank of Deputy Superintendent of Police (Section 35(7)).' },
      { q: 'Must the police record reasons when they decide not to arrest?', a: 'Yes. The proviso to Section 35(1)(b) requires reasons in writing for not making the arrest.' },
    ],
    sources: [
      { label: 'Code of Criminal Procedure, 1973, Sections 41 and 41A (Indian Kanoon)', url: IK(1899251) },
    ],
    review: [
      'The "first production" checklist is practice guidance. Please add or change points from your own practice.',
      'CrPC 41 and 41A compared on Indian Kanoon; the wording of BNSS 35(1)(d) to (j) and 35(2) was compared only in summary.',
      'Overlaps the live guide /notice-of-appearance-section-35-bnss; this page links to it for the notice procedure.',
    ],
  },

  'section-173-bnss': {
    reviewedBy: null,
    reviewedOn: null,
    description:
      'Section 173 BNSS on FIRs: any police station, e-FIR signed in 3 days, free copy, preliminary enquiry for 3 to 7 year offences, and what to do on refusal.',
    answer:
      'Section 173 of the Bharatiya Nagarik Suraksha Sanhita, 2023 (BNSS) covers the FIR. Information about a cognizable offence can be given at any police station, orally or electronically, and an e-FIR must be signed within three days. The informant or victim gets a free copy. For offences punishable with three to seven years, the police may first hold a 14-day preliminary enquiry.',
    questions: [
      {
        q: 'Can an FIR be filed at any police station?',
        html: `<p>Yes. Section 173(1) says information about a cognizable offence may be given "irrespective of the area where the offence is committed". This is what people call a zero FIR, though the phrase isn't in the Sanhita. See the guide to <a href="/zero-fir-under-bnss">zero FIR under the BNSS</a>.</p>`,
      },
      {
        q: 'Can an FIR be filed online?',
        html: `<p>Information can be given by electronic communication. It's taken on record only once the informant signs it within three days (Section 173(1)(ii)). Oral information is written down, read over to the informant and signed.</p>`,
      },
      {
        q: 'Who gets a copy of the FIR?',
        html: `<p>The informant or the victim, at once and free of cost (Section 173(2)). Ask for it at the station, and note the FIR number and date.</p>`,
      },
      {
        q: 'Can the police hold an enquiry before registering a case?',
        html: `<p>Only for offences punishable with three years or more but less than seven years. With the prior permission of an officer not below the rank of Deputy Superintendent of Police, and considering the nature and gravity of the offence, the officer in charge may hold a preliminary enquiry within 14 days to see if there's a prima facie case, or go straight to investigation (Section 173(3)).</p>`,
      },
      {
        q: 'What are the rules for women and disabled victims?',
        html: `<ul>
<li>Where a woman reports one of the offences listed in the first proviso to Section 173(1) (Sections 64 to 71, 74 to 79 and 124 BNS), a woman police officer or any woman officer records it.</li>
<li>Where the victim of one of those offences is mentally or physically disabled, the information is recorded at their home or a place of their choice, with an interpreter or special educator where needed, and videographed.</li>
<li>The police must get the victim's statement recorded by a Magistrate under Section 183(6)(a) as soon as possible.</li>
</ul>`,
      },
      {
        q: 'What if the police refuse to register the FIR?',
        html: `<p>Send the substance of the information in writing, by post, to the Superintendent of Police (Section 173(4)). If the SP doesn't act, apply to the Magistrate. ${s(175, 'bnss')}(3) lets a Magistrate order investigation on an application supported by an affidavit. Keep copies of everything and the postal proof.</p>
<p>A non-cognizable offence goes a different way: the officer enters it in a book and refers the informant to the Magistrate (${s(174, 'bnss')}).</p>`,
      },
      {
        q: 'What does this look like in practice?',
        html: `${ILLUSTRATION}
<p>S's laptop is stolen from her bag on a train near Pune. She lives in Chennai and goes to her local police station there when she gets home. The station can't refuse just because the offence happened elsewhere.</p>
<p>Theft under Section 303(2) BNS is cognizable and punishable with up to three years, so it falls in the band of three years or more but less than seven. The officer may, with a DSP's permission, hold a preliminary enquiry first, but it must finish within 14 days.</p>`,
      },
      {
        q: 'What changed from Section 154 CrPC?',
        html: `<ul>
<li>"Irrespective of the area where the offence is committed" and information "by electronic communication" are new in Section 173(1), as is the three-day signing rule for e-FIRs.</li>
<li>The free copy now goes to "the informant or the victim". Section 154(2) CrPC said only the informant.</li>
<li>The preliminary enquiry in Section 173(3) is new.</li>
<li>The complaint to the SP (old Section 154(3)) is now Section 173(4), which adds that the aggrieved person may then apply to the Magistrate.</li>
</ul>`,
      },
    ],
    faq: [
      { q: 'Must the FIR be filed at the police station where the offence happened?', a: 'No. Section 173(1) BNSS allows it irrespective of the area where the offence was committed.' },
      { q: 'How many days does an informant have to sign an e-FIR?', a: 'Three days. Electronic information is taken on record only once it is signed (Section 173(1)(ii)).' },
      { q: 'Which comes first for an offence punishable with three to seven years: enquiry or investigation?', a: 'Either. With a DSP’s prior permission, the officer may hold a preliminary enquiry within 14 days, or go straight to investigation if there is a prima facie case.' },
      { q: 'What changes if the police refuse to register the FIR?', a: 'Send the information in writing by post to the Superintendent of Police under Section 173(4). If that fails, apply to the Magistrate under Section 175(3).' },
      { q: 'Is the copy of the FIR free?', a: 'Yes. Section 173(2) says it is given at once, free of cost, to the informant or the victim.' },
    ],
    sources: [
      { label: 'Code of Criminal Procedure, 1973, Section 154 (Indian Kanoon)', url: IK(1980578) },
    ],
    review: [
      'Overlaps the live guide /zero-fir-under-bnss (its title also says "Section 173 BNSS"). This page links to it; consider whether the guide title should change so the two do not compete.',
      'The women-informant proviso was not compared with CrPC 154 (only the structure), so "What changed" does not mention it.',
      'The example assumes Chennai police take the information; it does not say how the FIR is transferred, because Section 173 does not.',
      'The example uses first-offence theft (up to 3 years) because an offence punishable up to 7 years, such as 318(4), is not "less than seven years". Please confirm that reading of Section 173(3).',
    ],
  },

  'section-478-bnss': {
    reviewedBy: null,
    reviewedOn: null,
    description:
      'Section 478 BNSS: bail is a right in a bailable offence. Release on a bond for indigent persons, the one-week rule, and when a court may refuse.',
    answer:
      'Section 478 of the Bharatiya Nagarik Suraksha Sanhita, 2023 (BNSS) makes bail a right for a person accused of a bailable offence: if they’re ready to give bail, at the police station or in court, they must be released. A person too poor to give surety must be released on their own bond, and failing to give bail within a week raises that presumption.',
    questions: [
      {
        q: 'Is bail a right in a bailable offence?',
        html: `<p>Yes. A person not accused of a non-bailable offence, who is arrested without warrant or appears before a court, "shall be released on bail" if they're prepared to give bail, at any time in police custody or at any stage in court (Section 478(1)). Whether an offence is bailable is shown in the First Schedule to the BNSS, or by the other law that creates it.</p>
<p>The arresting officer must tell the person they're entitled to bail and may arrange sureties (${s(47, 'bnss')}(2)).</p>`,
      },
      {
        q: 'What if the person can’t find a surety?',
        html: `<p>The officer or court may, and must if the person is indigent and can't furnish surety, release them on a bond instead of a bail bond. Under the BNSS, a "bail bond" is an undertaking for release with surety and a "bond" is a personal bond or undertaking without surety (Section 2(1)).</p>
<p>If a person can't give a bail bond within a week of arrest, the officer or court may presume they're indigent (Explanation to the first proviso). For a client still in custody after a week, ask for release on a personal bond under this proviso.</p>`,
      },
      {
        q: 'When can a court refuse bail in a bailable offence?',
        html: `<p>Where the person has already broken the conditions of a bond or bail bond about the time and place of attendance. When they next appear or are brought in custody in the same case, the court may refuse to release them, and may also call on anyone bound by the bond to pay the penalty under ${s(491, 'bnss')} (Section 478(2)).</p>`,
      },
      {
        q: 'What should be ready before applying?',
        html: `<p>Proof of the client's identity and address, and the surety's identity, address and proof of means, or an affidavit of indigence if surety isn't possible. See the <a href="/bail-bond-format">bail bond format</a>.</p>`,
      },
      {
        q: 'What does this look like in practice?',
        html: `${ILLUSTRATION}
<p>P, a daily-wage worker, is arrested for a bailable offence. The court grants bail with one surety, but after eight days P is still in jail because nobody can stand surety.</p>
<p>More than a week has passed without a bail bond, so the court may presume P is indigent. Under the first proviso it must then release P on a personal bond without surety.</p>`,
      },
      {
        q: 'What changed from Section 436 CrPC?',
        html: `<p>No change in substance. Section 478 uses the BNSS's two defined terms: "bail bond" (with surety) where Section 436 CrPC said "bail", and "bond" where it said "bond without sureties". The indigent-person rule and the one-week presumption are carried over.</p>`,
      },
    ],
    faq: [
      { q: 'Is bail a right for a bailable offence under the BNSS?', a: 'Yes. Under Section 478(1) BNSS the person shall be released on bail if they are prepared to give it.' },
      { q: 'How many days without a bail bond lets the court presume a person is indigent?', a: 'A week from the date of arrest (Explanation to the first proviso to Section 478(1)).' },
      { q: 'Which does an indigent person give: a bail bond with surety or a bond without?', a: 'A bond without surety. The officer or court must release an indigent person who cannot furnish surety on their own bond.' },
      { q: 'What changes if the person missed a court date earlier?', a: 'Under Section 478(2), the court may refuse bail when they next appear in the same case, and may recover the bond penalty under Section 491.' },
      { q: 'Must the police tell a person arrested for a bailable offence that they can get bail?', a: 'Yes. Section 47(2) BNSS requires it, and that they may arrange sureties.' },
    ],
    sources: [
      { label: 'Code of Criminal Procedure, 1973, Section 436 (Indian Kanoon)', url: IK(770661) },
    ],
    review: [
      '"No change in substance" rests on the BNSS Section 2 definitions of "bail bond" and "bond". Please confirm you agree.',
      'The checklist under "What should be ready" is practice guidance. Adjust to local practice.',
    ],
  },

  'section-480-bnss': {
    reviewedBy: null,
    reviewedOn: null,
    description:
      'Section 480 BNSS on bail in non-bailable offences: when a Magistrate grants it, the two bars, women and children, compulsory conditions, the 60-day rule.',
    answer:
      'Section 480 of the Bharatiya Nagarik Suraksha Sanhita, 2023 (BNSS) lets the police or a Magistrate release a person accused of a non-bailable offence on bail. It bars bail where an offence punishable with death or life imprisonment appears made out, or for certain repeat offenders, unless the person is a child, a woman, or sick or infirm. Serious offences carry compulsory bail conditions.',
    questions: [
      {
        q: 'Can a Magistrate grant bail in a non-bailable offence?',
        html: `<p>Yes, it's discretionary: the person "may be released on bail" (Section 480(1)). This section covers the police officer in charge and courts other than the High Court and the Court of Session. Those two courts grant bail under ${s(483, 'bnss')}. Release under Section 480(1) or (2) needs reasons, or special reasons, in writing (Section 480(4)).</p>`,
      },
      {
        q: 'When is bail barred?',
        html: `<ul>
<li><strong>Death or life imprisonment:</strong> where there are reasonable grounds to believe the person committed an offence punishable with death or life imprisonment (Section 480(1)(i)).</li>
<li><strong>Repeat offenders:</strong> where the offence is cognizable and the person was earlier convicted of an offence punishable with death, life imprisonment or seven years or more, or twice convicted of a cognizable offence punishable with three to seven years (Section 480(1)(ii)).</li>
</ul>
<p>Even then, the court may release a child, a woman, or a sick or infirm person. A person under clause (ii) may also be released for any other special reason the court finds just and proper.</p>`,
      },
      {
        q: 'Can bail be refused because the police want custody?',
        html: `<p>Not on that ground alone. The third proviso says that being needed for identification by witnesses, or for police custody beyond the first fifteen days, isn't enough to refuse bail to a person otherwise entitled to it, if they undertake to follow the court's directions. Offer the undertaking in the application.</p>`,
      },
      {
        q: 'Must the Public Prosecutor be heard?',
        html: `<p>Yes, for offences punishable with death, life imprisonment or seven years or more. The court can't grant bail under Section 480(1) without giving the Public Prosecutor an opportunity of hearing.</p>`,
      },
      {
        q: 'What conditions must the court impose?',
        html: `<p>For an offence punishable with seven years or more, or an offence under Chapter VI (which includes murder, hurt and kidnapping), Chapter VII (which includes waging war against the Government of India) or Chapter XVII (which includes theft, cheating and criminal breach of trust) of the BNS, including abetment, conspiracy or attempt, the court must impose three conditions (Section 480(3)):</p>
<ul>
<li>attend as the bond requires;</li>
<li>don't commit a similar offence;</li>
<li>don't threaten, induce or promise anything to witnesses, or tamper with evidence.</li>
</ul>
<p>It may add others in the interests of justice. Breach is a ground for <a href="/cancellation-of-bail-bnss">cancellation of bail</a>.</p>`,
      },
      {
        q: 'What if the trial drags on?',
        html: `<p>In a case triable by a Magistrate, if the trial isn't over within sixty days from the first date fixed for evidence, and the accused has been in custody throughout, they must be released on bail unless the Magistrate records reasons otherwise (Section 480(6)). Also check ${s(479, 'bnss')}: for offences not punishable with death or life imprisonment, an undertrial who has been detained for half the maximum sentence is to be released on bail, and a first-time offender on bond after one-third, subject to that section's provisos.</p>`,
      },
      {
        q: 'What does this look like in practice?',
        html: `${ILLUSTRATION}
<p>N, a woman with no earlier conviction, is arrested for cheating under Section 318(4) BNS, which carries up to seven years and is non-bailable. The police ask the Magistrate to keep her in custody so witnesses can identify her.</p>
<p>The offence isn't punishable with death or life, so clause (i) doesn't bar bail. Identification alone isn't a ground to refuse if N gives an undertaking. Because the offence carries seven years, the Public Prosecutor must be heard, and as it's a Chapter XVII offence the three Section 480(3) conditions are compulsory.</p>`,
      },
      {
        q: 'What changed from Section 437 CrPC?',
        html: `<ul>
<li>The first proviso now says "a child". Section 437 CrPC said a person "under the age of sixteen years".</li>
<li>The third proviso adds police custody "beyond the first fifteen days" to identification as a ground that isn't enough on its own to refuse bail.</li>
<li>Section 480(3) now names Chapters VI, VII and XVII of the BNS. Section 437(3) named Chapters VI, XVI and XVII of the IPC.</li>
<li>The sixty-day rule in Section 480(6) is unchanged.</li>
</ul>`,
      },
    ],
    faq: [
      { q: 'Can a Magistrate grant bail for a non-bailable offence under the BNSS?', a: 'Yes, under Section 480(1), except where the bars in clauses (i) and (ii) apply. Even then a child, a woman, or a sick or infirm person may be released.' },
      { q: 'How many days into a Magistrate trial does the 60-day bail rule start counting?', a: 'From the first date fixed for taking evidence. If the trial is not over within 60 days and the accused was in custody throughout, they must be released unless the Magistrate records reasons (Section 480(6)).' },
      { q: 'Which offences carry compulsory bail conditions: only those over seven years, or others too?', a: 'Others too: offences under Chapters VI, VII and XVII of the BNS, and abetment, conspiracy or attempt to commit them, as well as any offence punishable with seven years or more.' },
      { q: 'What changes if the police want the accused for identification?', a: 'That alone, or police custody beyond the first fifteen days, is not enough to refuse bail if the accused undertakes to follow the court’s directions.' },
      { q: 'Must the Public Prosecutor be heard before bail for an offence punishable with seven years or more?', a: 'Yes. The fourth proviso to Section 480(1) requires an opportunity of hearing for the Public Prosecutor.' },
    ],
    sources: [
      { label: 'Code of Criminal Procedure, 1973, Section 437 (Indian Kanoon)', url: IK(848468) },
    ],
    review: [
      'BNSS Section 2 has no definition of "child"; the page does not give an age. Please check if you want to point readers to the Juvenile Justice Act definition.',
      'The chapter examples come from which sections sit in each chapter in bns.json (VI: 100 to 146; VII: from 147; XVII: 303 to 334). Chapter titles are not in our data, so none are given.',
      'Section 479 summary: please confirm the one-half and one-third description is how you would put it.',
    ],
  },

  'section-482-bnss': {
    reviewedBy: null,
    reviewedOn: null,
    description:
      'Section 482 BNSS on anticipatory bail: who may apply, conditions, what happens on arrest, where it is barred, and how it differs from old 438 CrPC.',
    answer:
      'Section 482 of the Bharatiya Nagarik Suraksha Sanhita, 2023 (BNSS) is anticipatory bail: a person who fears arrest for a non-bailable offence may ask the High Court or the Court of Session to direct that, if arrested, they be released on bail. It replaces Section 438 CrPC. It doesn’t apply to the offences in Section 65 and 70(2) BNS.',
    questions: [
      {
        q: 'Is Section 482 BNSS the old Section 482 CrPC?',
        html: `<p>No, and it's a common mix-up. Section 482 BNSS is anticipatory bail, the old Section 438 CrPC. The High Court's inherent powers, old Section 482 CrPC, are now ${s(528, 'bnss')}. See <a href="/section-482-crpc-section-528-bnss">Section 482 CrPC and Section 528 BNSS</a>.</p>`,
      },
      {
        q: 'Who can apply, and where?',
        html: `<p>Any person with reason to believe they may be arrested on an accusation of a non-bailable offence. The application goes to the High Court or the Court of Session, which may grant the direction "if it thinks fit" (Section 482(1)). A Magistrate can't grant it.</p>`,
      },
      {
        q: 'What conditions can the court impose?',
        html: `<p>Any it thinks fit on the facts, including (Section 482(2)):</p>
<ul>
<li>being available for interrogation by a police officer when required;</li>
<li>not threatening, inducing or promising anything to anyone who knows the facts;</li>
<li>not leaving India without the court's permission;</li>
<li>any condition that could be imposed under Section 480(3).</li>
</ul>`,
      },
      {
        q: 'What happens if the person is arrested later?',
        html: `<p>If arrested without warrant on that accusation, they must be released on bail once they're ready to give it, at the time of arrest or while in police custody. If a Magistrate taking cognizance decides a warrant should issue first, it must be a bailable warrant in line with the direction (Section 482(3)). Carry a certified copy of the order.</p>`,
      },
      {
        q: 'When is anticipatory bail not available?',
        html: `<p>For an accusation under ${s(65)} (rape of a woman under sixteen) or ${s(70)}(2) (gang rape of a woman under eighteen). Section 482(4) says nothing in the section applies to those cases.</p>`,
      },
      {
        q: 'What should the application cover?',
        html: `<p>The section no longer lists the factors the court must weigh, so the application has to make the case itself: why arrest is feared (a notice, an FIR, a complaint), what the accusation is, why custody isn't needed, and the client's roots and willingness to join the investigation. See the <a href="/anticipatory-bail-format">anticipatory bail format</a> and <a href="/bail-vs-anticipatory-bail">bail vs anticipatory bail</a>.</p>`,
      },
      {
        q: 'What does this look like in practice?',
        html: `${ILLUSTRATION}
<p>J, a contractor, learns that a client has filed a complaint alleging he took ₹10,00,000 by deception, and the police have called him in. Cheating under Section 318(4) BNS is non-bailable.</p>
<p>J applies to the Court of Session under Section 482. If the court grants the direction with a condition that J joins the investigation when asked, and J is later arrested, the police must release him on bail when he offers it.</p>`,
      },
      {
        q: 'What changed from Section 438 CrPC?',
        html: `<ul>
<li>Section 438(1) CrPC listed four factors the court had to consider, and let it reject the application or pass an interim order. Section 482(1) drops both and says only that the court may grant the direction "if it thinks fit".</li>
<li>Section 438(1A) (seven days' notice to the Public Prosecutor and the Superintendent of Police) and Section 438(1B) (the applicant's presence at the final hearing) are not in Section 482.</li>
<li>The barred offences in Section 482(4) are now Section 65 and Section 70(2) BNS. Section 438(4) named Sections 376(3), 376AB, 376DA and 376DB IPC.</li>
</ul>`,
      },
    ],
    faq: [
      { q: 'Can a Magistrate grant anticipatory bail under the BNSS?', a: 'No. Only the High Court or the Court of Session can, under Section 482(1) BNSS.' },
      { q: 'How many conditions does Section 482(2) BNSS name?', a: 'Four, and the court may add others: availability for interrogation, no influencing witnesses, no leaving India without permission, and any Section 480(3) condition.' },
      { q: 'Which BNSS section holds the High Court’s inherent powers: 482 or 528?', a: 'Section 528 BNSS. Section 482 BNSS is anticipatory bail.' },
      { q: 'What changes if the person is arrested after the direction?', a: 'They must be released on bail if they are ready to give it, and a Magistrate may issue only a bailable warrant in line with the direction (Section 482(3)).' },
      { q: 'Is anticipatory bail available for an offence under Section 65 BNS?', a: 'No. Section 482(4) BNSS excludes Section 65 and Section 70(2) BNS.' },
    ],
    sources: [
      { label: 'Code of Criminal Procedure, 1973, Section 438 (Indian Kanoon)', url: IK(1783708) },
    ],
    review: [
      'Old 438 compared on Indian Kanoon, which also shows state amendments (Maharashtra, Orissa, West Bengal, U.P.). The page compares only the central text.',
      'The Kanoon page shows a proviso to 438(2) on penalty and civil jail; it was not confirmed whether that is central or a state amendment, so the page does not mention it.',
      'No case law on how courts now weigh anticipatory bail without the statutory factors. Add a verified citation if you want one.',
    ],
  },
};
