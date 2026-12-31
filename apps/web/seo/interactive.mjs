// Interactive parts of a guide (build-docs/features/interactive-guides.md): a short practice check,
// a yes / no path and one question about the reader's own work.
//
// Everything is in the HTML the server sends: without JavaScript the reader sees every option and can
// open each answer. The script only turns that into tap-and-see and tells the page what was chosen
// (a 'difai:guide' event). It sends and stores nothing itself: guide-tools.mjs counts and makes the PDF.
//
// Every legal statement here must already be in the guide it belongs to, with its source there.

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Short id of a question or option, from its own words: moving an option keeps its counts, rewording starts new ones. */
export const idOf = (s) => {
  let h = 0x811c9dc5;
  for (const c of String(s)) h = Math.imul(h ^ c.codePointAt(0), 0x01000193) >>> 0;
  return h.toString(36);
};

/** slug -> { check, path, need }. `before`: the h2 (its text) the block is placed in front of. */
export const INTERACTIVE = {
  'police-statements-sections-180-181-bnss': {
    check: {
      before: 'What do Sections 180 and 181 BNSS say?',
      title: 'Three questions from a trial: what would you do?',
      intro: 'The shopkeeper tells the court he saw the face of the accused. His police statement says the man\'s face was covered. You appear for the accused.',
      questions: [
        {
          q: 'You want to use that line. What comes first?',
          options: [
            { t: 'Keep it for the final hearing and argue it then', why: 'Too late. A line that was never put to the witness cannot be used against him at the final hearing.' },
            { t: 'Read the exact line to him and get it recorded', ok: true, why: 'Correct. Section 148 BSA says his attention must be called to that part before the writing can be proved.' },
            { t: 'Ask the investigating officer to confirm it', why: 'That step may come later. The line must be put to the witness first.' },
          ],
        },
        {
          q: 'He denies saying it. Is the contradiction proved now?',
          options: [
            { t: 'Not yet. The investigating officer must confirm it', ok: true, why: 'Correct. When the officer says the witness made that statement, the contradiction is proved. This step is easy to miss.' },
            { t: 'Yes, the police statement speaks for itself', why: 'No. The statement has to be duly proved, and the witness has just denied it.' },
            { t: 'No, and it can never be proved after a denial', why: 'It can. The officer who recorded the statement can prove it.' },
          ],
        },
        {
          q: 'Another witness turns hostile. His police statement names the accused. Can the court convict on that statement?',
          options: [
            { t: 'Yes, if the investigating officer proves it', why: 'No. Proof of the statement only shows that he said something different earlier. It does not make the earlier version evidence.' },
            { t: 'Yes, if he signed it', why: 'No. Section 181(1) says the statement shall not be signed at all.' },
            { t: 'No. It can only shake his credit', ok: true, why: 'Correct. In Naresh v. State of Haryana (November 2026) the Supreme Court said a proved contradiction "cannot show that what he told the police is true".' },
          ],
        },
      ],
      done: ['Read the steps below before your next cross-examination.', 'One slip. The steps below show where it goes wrong.', 'You know this well. Use the path below to check a live matter.'],
    },
    path: {
      before: 'Which statements fall outside the Section 181 bar?',
      title: 'Is your contradiction proved? Follow the path',
      intro: 'Think of one witness in a matter you have now.',
      start: 'witness',
      steps: {
        witness: { q: 'Was the exact passage read to the witness and recorded?', yes: 'admit', no: 'notput' },
        admit: { q: 'Did he admit saying it?', yes: 'proved', no: 'officer' },
        officer: { q: 'Was the same passage put to the investigating officer, and did he confirm it?', yes: 'provedio', no: 'notio' },
      },
      ends: {
        notput: { ok: false, h: 'Not proved', t: 'The court cannot rely on it. If it matters to the case, consider asking the court to recall the witness.' },
        proved: { ok: true, h: 'Proved', t: 'Nothing more is needed. Note the page of the deposition for the final hearing.' },
        provedio: { ok: true, h: 'Proved', t: 'You can argue it at the final hearing. It goes to the credit of the witness, not to what happened.' },
        notio: { ok: false, h: 'Not proved yet', t: 'If the passage was not put to the officer, put it when he is examined. If his evidence is over, consider asking the court to recall him. If it was put and he did not confirm it, the contradiction is still not proved.' },
      },
    },
    need: {
      before: 'What mistakes do advocates make with police statements?',
      q: 'Which part of this takes most of your time?',
      intro: 'Pick one and see what to do about it.',
      options: [
        { t: 'Finding the differences between the statement and the deposition', a: 'Make two columns: the police statement on one side, the deposition on the other, with one fact in each row. Mark new facts as well as changed ones, because an omission can also be a contradiction.', href: '/examination-of-witnesses-bsa', link: 'How to plan the cross-examination' },
        { t: 'Getting copies of all the statements', a: 'Check the list of witnesses in the police report against the copies you received. Under Section 230 BNSS the accused is to get the statements of the prosecution witnesses, except a part the police asked to exclude. The Magistrate can still direct that this part be given.', href: '/section-230-bnss', link: 'Read Section 230 BNSS' },
        { t: 'Remembering what was put to which witness', a: 'Keep one sheet for each matter: witness, passage, admitted or denied, put to the officer or not. Before the officer is examined, every "denied" row needs a tick in the last column.', href: '/advocate-diary', link: 'Keep it with the case in an advocate diary' },
      ],
    },
  },
  'confession-before-magistrate-section-183-bnss': {
    check: {
      before: 'What does Section 183 BNSS cover?',
      title: 'Your client is about to confess: what happens next?',
      intro: 'Ravi is arrested for a house theft. On the fourth day of police custody he is brought before a Magistrate to confess. You are his advocate.',
      questions: [
        {
          q: 'What must the Magistrate explain to him first?',
          options: [
            { t: 'That a confession will get him a lighter sentence', why: 'No. A promise like that can make the confession irrelevant under Section 22 BSA.' },
            { t: 'Nothing, if the police have already explained it', why: 'No. Section 183(2) puts this duty on the Magistrate.' },
            { t: 'That he need not confess, and that it may be used against him', ok: true, why: 'Correct. Section 183(2) requires both parts of the warning before anything is recorded.' },
          ],
        },
        {
          q: 'Ravi now says he does not want to confess. What follows?',
          options: [
            { t: 'The Magistrate cannot send him to police custody', ok: true, why: 'Correct. Section 183(3) protects a person who backs out before the confession is recorded.' },
            { t: 'He goes back to the police for more questioning', why: 'No. Section 183(3) says the Magistrate shall not authorise his detention in police custody.' },
            { t: 'What he told the police is recorded instead', why: 'No. A confession made to a police officer cannot be proved against him (Section 23(1) BSA).' },
          ],
        },
        {
          q: 'Suppose he had confessed and then took it back at the trial. No other evidence supports it. Is it enough to convict him?',
          options: [
            { t: 'Yes, a confession before a Magistrate is always enough', why: 'No. The court must first find it true and voluntary, and a confession that was taken back ordinarily needs support.' },
            { t: 'Ordinarily not. The court looks for supporting evidence', ok: true, why: 'Correct. It is a rule of prudence. In Bernard Lyngdoh Phawa (January 2026) nothing else supported the retracted confessions, and the accused were acquitted.' },
            { t: 'No, a confession that is taken back can never be used', why: 'That goes too far. In Pyare Lal Bhargava (1962) the Supreme Court said it can support a conviction if it was true and voluntary.' },
          ],
        },
      ],
      done: ['The eight steps below show what the Magistrate must do.', 'One slip. Compare it with the eight steps below.', 'All correct. Now test a real record with the path further down.'],
    },
    path: {
      before: 'What changed from Section 164 CrPC?',
      title: 'Is this confession open to challenge? Follow the path',
      intro: 'Keep the Magistrate\'s record in front of you.',
      start: 'warned',
      steps: {
        warned: { q: 'Does the record show the full warning: he need not confess, and it may be used against him?', yes: 'asked', no: 'nowarn' },
        asked: { q: 'Does it show real questions about his custody, his treatment and why he wants to confess?', yes: 'retracted', no: 'noask' },
        retracted: { q: 'Has he taken the confession back?', yes: 'support', no: 'stands' },
        support: { q: 'Does other evidence support it?', yes: 'supported', no: 'alone' },
      },
      ends: {
        nowarn: { ok: false, h: 'Open to challenge', t: 'Section 183(2) requires the warning. The court can take evidence on the lapse under Section 509 BNSS, so be ready to show how it harmed the defence.' },
        noask: { ok: false, h: 'A strong ground to challenge', t: 'In Shivappa the Supreme Court said failing to test whether a confession is voluntary makes it unworthy of credence.' },
        stands: { ok: true, h: 'Harder to challenge', t: 'The court can act on it if it finds it true and voluntary. Still check whether he was asked if he wanted a lawyer, and check the memorandum, the signatures and the dates.' },
        supported: { ok: true, h: 'The court may rely on it', t: 'It must still find the confession true and voluntary. Test how strong the supporting evidence really is.' },
        alone: { ok: false, h: 'Open to challenge', t: 'Courts ordinarily look for support before they convict on a confession that was taken back. Bernard Lyngdoh Phawa is the case to cite.' },
      },
    },
    need: {
      before: 'Which judgments should you read on Section 183 BNSS confessions and statements?',
      q: 'What is hardest for you with a recorded confession?',
      intro: 'Pick one and see where to start.',
      options: [
        { t: 'Finding gaps in the Magistrate\'s record', a: 'Go through it in order: warning, questions, time to reflect, signature, memorandum. Then compare the dates and signatures with what the Magistrate says in evidence.', href: '/section-183-bnss', link: 'Keep the text of Section 183 open beside it' },
        { t: 'Getting a copy of it', a: 'In a case on a police report, the accused is entitled to a copy of any confession or statement recorded under Section 183. The right is in Section 230(iv) BNSS.', href: '/section-230-bnss', link: 'Read Section 230 BNSS' },
        { t: 'Preparing to cross-examine the Magistrate', a: 'Write one short question for each step the record does not show, and ask him to confirm that the record is silent on it. Be careful with open questions: Section 509 BNSS lets the court take evidence on a lapse, so his answer may fill the gap. Check your High Court\'s rules on recording confessions first.', href: '/examination-of-witnesses-bsa', link: 'Rules on cross-examination' },
      ],
    },
  },
  'impleading-parties-order-1-rule-10-cpc': {
    check: {
      before: 'What does Order I Rule 10 CPC allow the court to do?',
      title: 'Is someone missing from this suit?',
      intro: 'Ravi agreed to buy a flat from Suresh. Suresh then sold it to Kavitha. Ravi did not know, and sued only Suresh for specific performance. You appear for Ravi.',
      questions: [
        {
          q: 'Does Kavitha have to be in the suit?',
          options: [
            { t: 'Yes, she is a necessary party', ok: true, why: 'Correct. Someone who bought from the seller after your agreement is a necessary party in a suit for specific performance (Kasturi v. Iyyamperumal, 2005).' },
            { t: 'No, Ravi\'s contract was only with Suresh', why: 'The contract was with Suresh, but Kavitha now holds the title. She is a necessary party.' },
            { t: 'Only if she asks to join', why: 'No. Ravi can apply to add her, and the court can also act on its own.' },
          ],
        },
        {
          q: 'She is added a year later. From when does the suit count against her?',
          options: [
            { t: 'From the day Ravi first filed it', why: 'Not normally. The court can fix an earlier date only if she was left out by a mistake made in good faith.' },
            { t: 'From the day of her sale deed', why: 'No. Section 21 of the Limitation Act looks at when she was made a party.' },
            { t: 'From the day she is added, unless the court fixes an earlier one', ok: true, why: 'Correct, under Section 21(1) of the Limitation Act. Work out limitation against the new party before you apply.' },
          ],
        },
        {
          q: 'What if Kavitha had bought the flat while the suit was pending?',
          options: [
            { t: 'She would not be bound unless she was joined', why: 'No. A buyer during the suit is ordinarily bound by the result even if he or she is never brought on record.' },
            { t: 'She would ordinarily be bound, and the court could let her join', ok: true, why: 'Correct. In H. Anjanappa v. A. Prabhakar (2025) the Supreme Court said joining is not a right, but the buyer is bound by the result even if not on record.' },
            { t: 'She would have a right to be added', why: 'No. It is for the court to decide.' },
          ],
        },
      ],
      done: ['Start with necessary and proper parties below.', 'One slip. The limitation part below is worth a second look.', 'All correct. Try the path below on a person in your own suit.'],
    },
    path: {
      before: 'Who can apply under Order I Rule 10, and when?',
      title: 'Should this person be added? Follow the path',
      intro: 'Think of one person who is not yet in your suit, and of the reliefs the plaint asks for.',
      start: 'decree',
      steps: {
        decree: { q: 'Can the court pass an effective decree without this person?', yes: 'help', no: 'necessary' },
        help: { q: 'Would this person\'s presence help the court settle the whole dispute?', yes: 'nature', no: 'neither' },
        nature: { q: 'Would adding this person change the nature of the suit or bring in a new cause of action?', yes: 'refuse', no: 'proper' },
      },
      ends: {
        necessary: { ok: true, h: 'A necessary party', t: 'Apply early. A suit without a necessary party is liable to be dismissed. Check limitation against this person before you file.' },
        neither: { ok: false, h: 'Neither necessary nor proper', t: 'The court has no power to add this person against the plaintiff\'s wishes.' },
        refuse: { ok: false, h: 'The court may refuse', t: 'It can refuse even a proper party for this reason. Think about whether a separate suit fits better.' },
        proper: { ok: true, h: 'A proper party', t: 'The court may add this person, but it is a matter of discretion. Explain any delay in the affidavit.' },
      },
    },
    need: {
      before: 'What do courts look at when deciding an impleadment application?',
      q: 'Which part of adding a party slows you down?',
      intro: 'Pick one and see what helps.',
      options: [
        { t: 'Finding out who else has an interest in the property', a: 'Take a fresh encumbrance certificate before you file the suit and again before evidence. If a sale shows up, get the registered deed and note its date: before the suit or during it changes the route.', href: '/abatement-and-substitution-order-22', link: 'If a party has died, use Order XXII instead' },
        { t: 'Working out limitation against the new party', a: 'Count to the day the person will be made a party, not to the day the suit was filed. If time has run out, set out why leaving him or her out was a mistake made in good faith. This rule does not apply to a person who got the interest while the suit was pending (Section 21(2) of the Limitation Act).', href: '/limitation-calculator', link: 'Use the limitation calculator' },
        { t: 'Drafting the application and the amended plaint', a: 'Put the amended cause title and the changed paragraphs in one annexure. Say in the affidavit when you learnt the facts.', href: '/amendment-petition-format', link: 'See the amendment petition format' },
      ],
    },
  },
  'part-performance-section-53a-tpa': {
    check: {
      before: 'What does Section 53A of the Transfer of Property Act say?',
      title: 'Can this buyer keep the plot?',
      intro: 'In 2015 Ravi signed an agreement to buy a plot for ₹20 lakh, paid ₹15 lakh and was put in possession. The seller died before the sale deed. In 2025 the seller\'s son sues Ravi for possession. You appear for Ravi.',
      questions: [
        {
          q: 'Which of these do you check first?',
          options: [
            { t: 'Whether the property tax is in Ravi\'s name', why: 'That helps to prove possession. But if the agreement was not registered, the defence fails whatever the tax record says.' },
            { t: 'Whether the agreement was registered', ok: true, why: 'Correct. An agreement signed on or after 24 September 2001 has no effect for Section 53A unless it is registered.' },
            { t: 'Whether missing stamp duty can still be paid', why: 'Paying stamp duty later does not cure a missing registration.' },
          ],
        },
        {
          q: 'It was registered. Ravi never sued for specific performance, and the time for that has passed. Is the defence gone?',
          options: [
            { t: 'Yes, limitation ends it', why: 'No. The Limitation Act bars a remedy, not a defence.' },
            { t: 'It survives only if the court excuses the delay', why: 'No excuse is needed. The time limit was for Ravi\'s own suit, not for his defence.' },
            { t: 'No, he can still plead it if the conditions are met', ok: true, why: 'Correct. The Supreme Court held this in Shrimant Shamrao Suryavanshi (2002). It would be different if he had sued and finally lost.' },
          ],
        },
        {
          q: 'The defence succeeds. What does Ravi have now?',
          options: [
            { t: 'Possession that the son cannot take back, but not ownership', ok: true, why: 'Correct. Section 53A stops the seller\'s side. Ownership still needs a registered sale deed.' },
            { t: 'Ownership of the plot', why: 'No. Section 53A protects possession. It does not transfer title.' },
            { t: 'The right to sell the plot with good title', why: 'No. He cannot give a buyer a title he does not hold himself.' },
          ],
        },
      ],
      done: ['Start with the table of conditions below.', 'One slip. The 2001 change and the limits below cover it.', 'All correct. Test your own agreement with the path below.'],
    },
    path: {
      before: 'Can a tenant who agrees to buy the property claim part performance?',
      title: 'Is the Section 53A defence open to your client? Follow the path',
      intro: 'Take one buyer in possession and keep the agreement in front of you.',
      start: 'written',
      steps: {
        written: { q: 'Is there a written agreement with clear terms, signed by the seller or for the seller?', yes: 'registered', no: 'oral' },
        registered: { q: 'Is it registered, or was it signed before 24 September 2001?', yes: 'possession', no: 'unreg' },
        possession: { q: 'Is the buyer in possession because of this agreement, and has he or she done something under it, such as building or paying dues as agreed?', yes: 'ready', no: 'noposs' },
        ready: { q: 'Has the buyer done his or her part, or is he or she willing to?', yes: 'lost', no: 'notready' },
        lost: { q: 'Did the buyer sue for specific performance and finally lose?', yes: 'final', no: 'open' },
      },
      ends: {
        oral: { ok: false, h: 'Not open', t: 'Section 53A needs a written contract signed by the seller or on the seller\'s behalf, with terms that are reasonably certain.' },
        unreg: { ok: false, h: 'Not open', t: 'Think about a suit for specific performance instead, if there is still time to file it. The unregistered agreement may still be received there as evidence of the contract.' },
        noposs: { ok: false, h: 'Not met', t: 'Possession must flow from the agreement, and the buyer must have done something under it. A tenant who simply stays on does not meet this test.' },
        notready: { ok: false, h: 'Not open', t: 'The buyer must have performed his or her part or be willing to perform it.' },
        final: { ok: false, h: 'No longer open', t: 'Once that suit is dismissed and the dismissal is final, the buyer cannot hold on under the agreement (Mohan Lal, 1995).' },
        open: { ok: true, h: 'The defence looks open', t: 'Plead each condition with dates and documents. It does not work against a later buyer who paid and had no notice of the agreement or of the part performance.' },
      },
    },
    need: {
      before: 'What are the limits of the Section 53A defence?',
      q: 'What takes the most effort in these matters?',
      intro: 'Pick one and see how to make it lighter.',
      options: [
        { t: 'Collecting the papers from the client', a: 'Send the client one list on the first day: agreement, payment proof, possession proof, building bills, and proof that the balance is ready. Tick each paper as it comes in.', href: '/compulsorily-registrable-documents-section-17', link: 'Check which papers needed registration' },
        { t: 'Checking the time left to sue for the sale deed', a: 'Do this at the first meeting. The defence protects possession only. For title, the buyer needs a suit for specific performance filed in time.', href: '/limitation-period-specific-performance', link: 'Work out the limitation period' },
        { t: 'Drafting the pleading', a: 'Give each condition its own paragraph with its date and document number. A bare plea of "part performance" is not enough.', href: '/specific-performance-suit-format', link: 'See the specific performance suit format' },
      ],
    },
  },
  'interim-measures-section-9-arbitration-act': {
    check: {
      before: 'What does Section 9 of the Arbitration Act allow a court to order?',
      title: 'The goods are leaving the warehouse: what do you do?',
      intro: 'A distributor has stopped paying your client and is moving stock out of its warehouse. The contract has an arbitration clause. No notice has been sent yet.',
      questions: [
        {
          q: 'Can you go to court today?',
          options: [
            { t: 'No, the arbitration notice must go first', why: 'No. Section 9(1) allows an application before arbitral proceedings begin.' },
            { t: 'Yes, if you tell the court you intend to arbitrate', ok: true, why: 'Correct. Say clearly what steps you will take. The court must be satisfied of this, and it may put you on terms (Sundaram Finance, 1999).' },
            { t: 'Only after the tribunal is in place', why: 'It is the other way round. Once the tribunal is in place, the court will ordinarily send you there.' },
          ],
        },
        {
          q: 'The court passes an order on 10 March. What must happen within ninety days?',
          options: [
            { t: 'The distributor must receive your notice invoking arbitration', ok: true, why: 'Correct, unless you agreed otherwise in the contract or the court gives more time (Regenta Hotels, January 2026). Some High Court rules set a shorter limit, so check yours.' },
            { t: 'You must file a Section 11 petition for an arbitrator', why: 'No. In Regenta Hotels (January 2026) the Supreme Court said that is not the test.' },
            { t: 'The award must be passed', why: 'No. The proceedings have to begin in that time, not end.' },
          ],
        },
        {
          q: 'The tribunal is now in place and you need another order. Where do you go first?',
          options: [
            { t: 'Back to the same court', why: 'Only if you can show that the remedy before the tribunal will not work. Section 9(3) says the court shall not entertain it otherwise.' },
            { t: 'Nowhere, until the award', why: 'No. The tribunal can grant interim measures during the proceedings.' },
            { t: 'To the tribunal, under Section 17', ok: true, why: 'Correct. Its order is enforceable as if it were an order of the court.' },
          ],
        },
      ],
      done: ['The three stages below will clear this up.', 'One slip. The ninety-day rule and Section 9(3) are explained below.', 'All correct. Use the path below to plan your next step.'],
    },
    path: {
      before: 'Which court should the application go to?',
      title: 'Where do you apply, and what do you show? Follow the path',
      intro: 'Think of one contract with an arbitration clause.',
      start: 'award',
      steps: {
        award: { q: 'Has the award been made?', yes: 'won', no: 'tribunal' },
        won: { q: 'Did your client win the part of the award you now want to protect?', yes: 'winner', no: 'loser' },
        tribunal: { q: 'Is the tribunal in place?', yes: 's17', no: 'notice' },
        s17: { q: 'Can the tribunal give you the order in time?', yes: 'gotribunal', no: 'gocourt' },
        notice: { q: 'Has the other side received the notice invoking arbitration?', yes: 'during', no: 'before' },
      },
      ends: {
        winner: { ok: true, h: 'Apply to the court', t: 'You can do this until the award is enforced under Section 36. Show why the assets may be gone before then.' },
        loser: { ok: false, h: 'You can apply, but the test is stricter', t: 'In Home Care Retail Marts (April 2026) the Supreme Court kept this for rare and compelling cases.' },
        gotribunal: { ok: true, h: 'Go to the tribunal', t: 'Ask for the order under Section 17.' },
        gocourt: { ok: false, h: 'You can go to the court', t: 'Set out the exact facts that show why the remedy under Section 17 will not work.' },
        during: { ok: true, h: 'Apply to the court now', t: 'Ask for an early hearing. Section 9(3) makes it harder if the tribunal is constituted before the court takes up your application.' },
        before: { ok: true, h: 'Apply to the court now', t: 'Say that you intend to arbitrate. After an order, make sure the other side receives your notice within ninety days, or sooner if your High Court\'s rules say so.' },
      },
    },
    need: {
      before: 'What mistakes do courts see in Section 9 applications?',
      q: 'What worries you most in an urgent Section 9 matter?',
      intro: 'Pick one and see what to do first.',
      options: [
        { t: 'Getting the application ready in time', a: 'Collect four things first: the contract with the clause, proof of what is owed, proof of what the other side is doing with the goods or money, and the date you came to know. The rest of the draft follows from these.', href: '/temporary-injunction-application-format', link: 'Start from the interim relief format' },
        { t: 'Missing the ninety days after the order', a: 'On the day of the order, write down three dates: when the notice goes out, when you will check that it was received, and the last day. The last day is the ninetieth day from the order, or earlier if your High Court\'s rules say so. Some rules count from the day you filed the application.', href: '/advocate-diary', link: 'Keep the dates in an advocate diary' },
        { t: 'Choosing the right court', a: 'Read the clause for the seat first. Then check whether the dispute is a commercial one of the value that goes to the Commercial Court. A wrong choice costs you time you do not have.', href: '#which-court-should-the-application-go-to', link: 'See the part on which court, above' },
      ],
    },
  },
};

function checkHtml(c) {
  return `<h2>${esc(c.title)}</h2><section class="ia" data-ia="check" data-done="${esc(JSON.stringify(c.done))}">
<p>${esc(c.intro)}</p>
${c.questions
  .map((q, i) => `<div class="ia-q" data-id="${idOf(q.q)}" data-q="${esc(q.q)}"><p class="ia-ask" id="ia-q${i}"><span class="ia-n">${i + 1} of ${c.questions.length}</span> ${esc(q.q)}</p>
<ul class="ia-opts" aria-labelledby="ia-q${i}">${q.options.map((o) => `<li data-id="${idOf(o.t)}" data-t="${esc(o.t)}"${o.ok ? ' data-ok' : ''}><details><summary>${esc(o.t)}</summary><p>${esc(o.why)}</p></details></li>`).join('')}</ul></div>`)
  .join('\n')}
<p class="ia-end" role="status" hidden></p></section>`;
}

function pathHtml(p) {
  const target = (k) => (p.steps[k] ? `go to question ${Object.keys(p.steps).indexOf(k) + 1}` : `${p.ends[k].h}. ${p.ends[k].t}`);
  return `<h2>${esc(p.title)}</h2><section class="ia" data-ia="path" data-title="${esc(p.title)}">
<p>${esc(p.intro)}</p>
<ol class="ia-path">${Object.entries(p.steps)
    .map(([k, s]) => `<li data-k="${k}"${k === p.start ? ' data-start' : ''}><p class="ia-ask">${esc(s.q)}</p>
<ul>${['yes', 'no'].map((a) => `<li data-a="${a}" data-to="${s[a]}"${p.ends[s[a]] ? ` data-end="${p.ends[s[a]].ok ? 'ok' : 'stop'}"` : ''}><strong>${a === 'yes' ? 'Yes' : 'No'}:</strong> <span>${esc(target(s[a]))}</span></li>`).join('')}</ul></li>`)
    .join('')}</ol>
<p class="ia-end" role="status" hidden></p></section>`;
}

function needHtml(n) {
  return `<h2>${esc(n.q)}</h2><section class="ia" data-ia="need" data-title="${esc(n.q)}">
<p>${esc(n.intro)}</p>
<ul class="ia-opts">${n.options
    .map((o) => `<li data-id="${idOf(o.t)}"><details><summary>${esc(o.t)}</summary><p>${esc(o.a)} <a href="${esc(o.href)}">${esc(o.link)}</a></p></details></li>`)
    .join('')}</ul></section>`;
}

/** The guide's body with its interactive blocks in place. A guide without any comes back unchanged. */
export function withInteractive(slug, body) {
  const d = INTERACTIVE[slug];
  if (!d) return body;
  let out = body;
  for (const [block, html] of [[d.check, checkHtml], [d.path, pathHtml], [d.need, needHtml]]) {
    if (!block) continue;
    const at = `<h2>${block.before}</h2>`;
    if (out.split(at).length !== 2) throw new Error(`interactive: ${slug} has no single heading "${block.before}"`);
    out = out.replace(at, () => `${html(block)}\n${at}`);
  }
  return out;
}

/** Turns the plain blocks into tap-and-see. Runs inline (INTERACTIVE_SNIPPET serialises it), so it must
 * stay self-contained: no imports, no outer variables. */
export function runInteractive(w) {
  var d = w.document;
  var all = function (el, s) { return [].slice.call(el.querySelectorAll(s)); };
  var make = function (tag, cls, text) { var e = d.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  var tell = function (detail) { try { d.dispatchEvent(new w.CustomEvent('difai:guide', { detail: detail })); } catch (e) {} };
  all(d, '[data-ia]').forEach(function (box) {
    var kind = box.getAttribute('data-ia');
    var end = box.querySelector('.ia-end');
    // Only one answer open at a time.
    if (kind === 'need') {
      var items = all(box, 'details');
      items.forEach(function (x) {
        x.addEventListener('toggle', function () {
          if (!x.open) return;
          items.forEach(function (y) { if (y !== x) y.open = false; });
          tell({ kind: 'need', choice: x.parentNode.getAttribute('data-id'), text: { q: box.getAttribute('data-title'), t: x.querySelector('summary').textContent, a: x.querySelector('p').firstChild.textContent.trim() } });
        });
      });
    }
    if (kind === 'check') {
      var qs = all(box, '.ia-q'), right = 0;
      var done = JSON.parse(box.getAttribute('data-done'));
      qs.forEach(function (q, i) {
        q.hidden = i > 0;
        var good = q.querySelector('li[data-ok]').getAttribute('data-t');
        var lis = all(q, 'li'), said = make('p', 'ia-why'), next = make('button', 'btn ia-next', i + 1 < qs.length ? 'Next question' : 'See how you did');
        said.setAttribute('role', 'status');
        next.type = 'button';
        next.hidden = true;
        lis.forEach(function (li) {
          var why = li.querySelector('p').textContent, ok = li.hasAttribute('data-ok'), b = make('button', 'ia-b', li.getAttribute('data-t'));
          b.type = 'button';
          li.textContent = '';
          li.appendChild(b);
          b.addEventListener('click', function () {
            if (!next.hidden) return;
            if (ok) right++;
            lis.forEach(function (o) {
              var ob = o.querySelector('button');
              ob.setAttribute('aria-disabled', 'true');
              if (o.hasAttribute('data-ok')) { ob.className += ' ia-ok'; ob.appendChild(make('span', 'ia-tag', 'Right answer')); }
              else if (o === li) { ob.className += ' ia-no'; ob.appendChild(make('span', 'ia-tag', 'Your answer')); }
            });
            said.textContent = why;
            next.hidden = false;
            tell({ kind: 'check', q: q.getAttribute('data-id'), choice: li.getAttribute('data-id'), ok: ok, text: { q: q.getAttribute('data-q'), picked: li.getAttribute('data-t'), ok: ok, right: good, why: why } });
          });
        });
        next.addEventListener('click', function () {
          q.hidden = true;
          if (qs[i + 1]) {
            qs[i + 1].hidden = false;
            qs[i + 1].querySelector('button').focus();
          } else {
            end.textContent = right + ' of ' + qs.length + ' right. ' + done[right === qs.length ? 2 : right === qs.length - 1 ? 1 : 0];
            end.hidden = false;
            end.tabIndex = -1;
            end.focus();
            tell({ kind: 'check_done', choice: String(right) });
          }
        });
        q.appendChild(said);
        q.appendChild(next);
      });
    }
    if (kind === 'path') {
      var steps = all(box, '.ia-path > li'), again = make('button', 'ia-again', 'Start again');
      again.type = 'button';
      var reset = function () {
        steps.forEach(function (s) {
          s.hidden = !s.hasAttribute('data-start');
          all(s, 'button').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
        });
        end.hidden = true;
        again.hidden = true;
      };
      steps.forEach(function (s, i) {
        all(s, 'ul > li').forEach(function (li) {
          var yes = li.getAttribute('data-a') === 'yes', to = li.getAttribute('data-to'), stop = li.getAttribute('data-end'), text = li.querySelector('span').textContent;
          var b = make('button', 'ia-b', yes ? 'Yes' : 'No');
          b.type = 'button';
          li.textContent = '';
          li.appendChild(b);
          b.addEventListener('click', function () {
            steps.forEach(function (o, n) { if (n > i) { o.hidden = true; all(o, 'button').forEach(function (x) { x.setAttribute('aria-pressed', 'false'); }); } });
            all(s, 'button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
            again.hidden = false;
            end.hidden = !stop;
            if (stop) {
              end.textContent = text;
              end.className = 'ia-end ia-' + stop;
              tell({ kind: 'path', choice: to, text: { title: box.getAttribute('data-title'), end: text, steps: steps.filter(function (o) { return !o.hidden; }).map(function (o) { return [o.querySelector('.ia-ask').textContent, o.querySelector('[aria-pressed=true]').textContent]; }) } });
            }
            else steps.forEach(function (o) { if (o.getAttribute('data-k') === to) o.hidden = false; });
          });
        });
      });
      again.addEventListener('click', function () { reset(); steps[0].querySelector('button').focus(); });
      box.appendChild(again);
      reset();
    }
    box.className += ' ia-on';
  });
}

export const INTERACTIVE_SNIPPET = `(${runInteractive.toString()})(window);`;

export const INTERACTIVE_CSS = `
.ia{border:2px solid var(--ink);border-radius:12px;padding:20px 24px;margin:16px 0 32px}
.ia>p:first-child{margin-top:0}
.ia [hidden]{display:none}
.ia-ask{font-weight:600;font-size:18px;margin:16px 0 10px}
.ia-n{display:block;font-size:14px;font-weight:400;color:var(--muted)}
.ia-opts{list-style:none;padding:0;margin:0}
.ia-path>li>ul{padding-left:20px}
.ia-on .ia-path{list-style:none;padding:0;margin:0}
.ia-on .ia-path>li{border-left:3px solid var(--ink);padding:2px 0 14px 16px}
.ia-on .ia-path>li>ul{list-style:none;padding:0;margin:0;display:flex;gap:10px}
.ia-on .ia-path>li>ul>li{flex:1;max-width:160px}
.ia-b{display:block;width:100%;min-height:48px;margin:0 0 10px;padding:12px 16px;border:1px solid var(--ink);border-radius:8px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.ia-b:hover{background:var(--line)}
.ia-b:focus-visible,.ia-next:focus-visible,.ia-again:focus-visible{outline:3px solid var(--ink);outline-offset:2px}
.ia-b[aria-pressed=true],.ia-b.ia-ok{background:var(--ink);color:var(--paper)}
.ia-b[aria-disabled=true]{cursor:default}
.ia-b.ia-no{border-style:dashed}
.ia-tag{display:block;font-size:13px;font-weight:600}
.ia-why:empty{display:none}
.ia-next{border:0;font:inherit;font-weight:600;min-height:44px;cursor:pointer}
.ia-again{border:0;background:none;color:inherit;font:inherit;text-decoration:underline;min-height:44px;padding:0;cursor:pointer}
.ia-end{font-size:18px;font-weight:600;margin:8px 0}
@media (max-width:640px){.ia{padding:16px}}`;
