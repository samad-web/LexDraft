// Statute section pages (build-docs/features/statute-section-pages.md), generated from
// <act>.json files that extract_bns.py / extract_act.py build from the Gazette. Only sections
// listed in released.json become pages: "preview" ones as drafts, "published" ones live.
import { readFileSync } from 'node:fs';
import { NOTES } from './notes.mjs';

const here = (f) => new URL(f, import.meta.url);
const load = (f) => JSON.parse(readFileSync(here(f), 'utf8'));
const RELEASED = load('./released.json');
const NOINDEX = load('./noindex.json');
// Topic groups: main section -> the sections it links to under "Related sections" (and that link back).
const TOPICS = load('./topics.json');

// One entry per Act. `schedule`: offences classified in the BNSS First Schedule (BNS only).
const ACTS = [
  {
    key: 'bns', file: './bns.json', short: 'BNS', name: 'Bharatiya Nyaya Sanhita, 2023', actNo: 'Act 45 of 2023',
    old: 'IPC', oldName: 'Indian Penal Code, 1860', chapters: 20,
    table: { slug: 'ipc-to-bns-section-table', label: 'IPC to BNS section table' },
    cta: 'Draft your next criminal matter in DifAi',
    index: {
      title: 'BNS Sections List with Old IPC Numbers | DifAi',
      description:
        'Every Bharatiya Nyaya Sanhita, 2023 section with its old IPC number, punishment, and whether it is cognizable and bailable, from the Gazette.',
      answer:
        'The Bharatiya Nyaya Sanhita, 2023 (BNS) replaced the Indian Penal Code from 1 July 2024. It has 358 sections in 20 chapters. Each page below gives a section’s full text from the Gazette, the IPC section it replaces, and for offences the punishment, whether it is cognizable and bailable, and the court that tries it, from the First Schedule to the BNSS.',
    },
  },
  {
    key: 'bnss', file: './bnss.json', short: 'BNSS', name: 'Bharatiya Nagarik Suraksha Sanhita, 2023', actNo: 'Act 46 of 2023',
    old: 'CrPC', oldName: 'Code of Criminal Procedure, 1973', chapters: 39,
    table: { slug: 'crpc-to-bnss-section-table', label: 'CrPC to BNSS section table' },
    cta: 'Draft your next criminal matter in DifAi',
    index: {
      title: 'BNSS Sections List with Old CrPC Numbers | DifAi',
      description:
        'Every Bharatiya Nagarik Suraksha Sanhita, 2023 section with its full text from the Gazette and the old CrPC section it replaces, in section order.',
      answer:
        'The Bharatiya Nagarik Suraksha Sanhita, 2023 (BNSS) replaced the Code of Criminal Procedure, 1973 from 1 July 2024. It has 531 sections in 39 chapters. Each page below gives a section’s full text from the Gazette, the CrPC section it replaces where that is confirmed, and links to the sections before and after it.',
    },
  },
  {
    key: 'bsa', file: './bsa.json', short: 'BSA', name: 'Bharatiya Sakshya Adhiniyam, 2023', actNo: 'Act 47 of 2023',
    old: 'Evidence Act', oldName: 'Indian Evidence Act, 1872', chapters: 12,
    table: { slug: 'evidence-act-to-bsa-section-table', label: 'Evidence Act to BSA section table' },
    cta: 'Draft your next matter in DifAi',
    index: {
      title: 'BSA Sections List with Old Evidence Act Numbers | DifAi',
      description:
        'Every Bharatiya Sakshya Adhiniyam, 2023 section with its full text from the Gazette and the old Evidence Act section it replaces, in section order.',
      answer:
        'The Bharatiya Sakshya Adhiniyam, 2023 (BSA) replaced the Indian Evidence Act, 1872 from 1 July 2024. It has 170 sections in 12 chapters. Each page below gives a section’s full text from the Gazette, the Evidence Act section it replaces where that is confirmed, and links to the sections before and after it.',
    },
  },
  {
    key: 'mediation-act', file: './mediation.json', short: 'Mediation Act', name: 'Mediation Act, 2023', actNo: 'Act 32 of 2023',
    old: null, oldName: null, chapters: 11, table: null,
    note: 'The Mediation Act, 2023 is being brought into force in stages by notification, starting 9 October 2023. Check that a section has been notified before relying on it.',
    cta: 'Draft your next matter in DifAi',
    index: {
      title: 'Mediation Act, 2023: All Sections with Full Text | DifAi',
      h1: 'Mediation Act, 2023 sections',
      description:
        'Every section of the Mediation Act, 2023 with its full text from the Gazette: pre-litigation mediation, mediated settlements and their enforcement.',
      answer:
        'The Mediation Act, 2023 (Act 32 of 2023) sets out how mediation works in India: pre-litigation mediation, the appointment and conduct of mediators, the time limit for completing mediation, and how a mediated settlement agreement is registered and enforced. It has 57 sections in 11 chapters. Each page below gives a section’s full text from the Gazette.',
    },
  },
];

const UPDATED = '2026-12-01'; // law last checked
// Page last changed (Act text cleaned of the next group's heading, related sections, guide links): sitemap lastmod.
const MODIFIED = '2026-12-29';
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const words = (s) => s.trim().split(/\s+/).length;
const lc1 = (s) => s.charAt(0).toLowerCase() + s.slice(1);
const noDot = (s) => s.replace(/\.\s*$/, '');
const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
const slugOf = (A, n) => `section-${n}-${A.key}`;
// "Bharatiya Nyaya Sanhita, 2023 (BNS)"; no echo for a plain name ("Mediation Act, 2023")
const named = (A) => (A.name.startsWith(A.short) ? A.name : `${A.name} (${A.short})`);

/** "Cognizable." -> "cognizable"; long or conditional Schedule text -> a short phrase. */
function cog(v) {
  if (/^According as/i.test(v)) return 'cognizable or not as the main offence is';
  if (/^Cognizable (if|\()/i.test(v)) return 'cognizable only on the conditions in the Schedule';
  return noDot(v).toLowerCase();
}
function bail(v) {
  if (/^According as/i.test(v)) return 'bailable or not as the main offence is';
  return noDot(v).toLowerCase();
}
/** Schedule court text -> phrase after "triable by". */
function court(v) {
  const c = noDot(v);
  if (/^(Court by which|The Court|According)/i.test(c)) return 'the court that tries the main offence';
  if (/^Any /i.test(c)) return `any ${c.slice(4)}`;
  if (/^(Court of Session|Magistrate of the first class)/i.test(c)) return `a ${c}`;
  return c;
}
/** Schedule offence text for use mid-sentence: "Punishment for subjecting ..." -> "subjecting ...". */
const offencePhrase = (o) => lc1(noDot(o).replace(/^Punishment for /i, ''));

/** Old-law numbers, with the new sub-section where only part of the section matches. */
const oldNums = (s) => s.old.map((o) => o.ipc);
// Acts with no predecessor (Mediation Act, 2023) have `old: null`: no old-law rows or text.
const oldLong = (s) => list(s.old.map((o) => `Section ${o.ipc}${o.bns ? ` (now Section ${o.bns})` : ''}`));
// Summary text: a section that merged many old sections (BNS 179 merged 11) is condensed;
// the facts table on the page still lists every one.
const oldShort = (s) =>
  s.old.length > 4 ? `Sections ${s.old.slice(0, 3).map((o) => o.ipc).join(', ')} and ${s.old.length - 3} more` : oldLong(s);
const COUNT = ['', 'one', 'both', 'all three', 'all four', 'all five', 'all six', 'all seven', 'all eight'];

// Words a title or description must not end on after trimming.
const DANGLING = /\s+(a|an|the|of|or|and|to|by|in|for|on|with|from|as|at|when|where|which|who|not|being|is|are|may|be|that|than|etc)$/i;
function trimWords(s, fits) {
  let h = s;
  while (h && !fits(h)) h = h.split(' ').slice(0, -1).join(' ').replace(/[,;:]$/, '').replace(DANGLING, '');
  while (DANGLING.test(h)) h = h.replace(DANGLING, '');
  return h.replace(/[,;:]$/, '');
}
/** Shortest clean cut of a long heading: drop a bracketed aside, then stop at a comma, then at a word. */
function cutHeading(s, fits) {
  const h = s.replace(/\s*\([^)]*\)/g, '').replace(/,?\s*etc$/i, '');
  if (fits(h)) return h;
  const parts = h.split(/,\s+/);
  for (let k = parts.length - 1; k >= 1; k--) {
    const c = parts.slice(0, k).join(', ');
    if (fits(c) && c.length >= 20 && !DANGLING.test(c)) return c;
  }
  return trimWords(h, fits);
}
// Headings start a sentence in prose ("deals with hurt"), unless they open with a proper name ("High Court", "Central Government").
const lcHead = (s) =>
  /^(India|Indian|Parliament|President|Governor)\b|^(High|Supreme|Central|State|Union|Chief|Executive|Judicial|Metropolitan|Sessions|Assistant|Additional|Special|Public|District|Mediation|Court|Magistrate|Commissioner|Superintendent) [A-Z]/.test(s) ? s : lc1(s);
const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// A heading that is a clause ("Sentence may be wholly or partly rigorous or simple") cannot follow "deals with"; it is quoted instead.
const isClause = (h) =>
  /^(When|Where|Every|Nothing|Act|Acts|Things?|Persons?|Offences?|Whoever|No)\b/.test(h) ||
  /\b(may|shall|is|are|be|been|extends?|when|where|not|how|what|who|whom|which|guilty|liable|deemed|does|do|can|cannot)\b/i.test(h);
/** "on theft" or "headed “Sentence may be …”", to follow a section's name. */
const onHead = (h) => (isClause(h) ? `headed \u201c${h}\u201d` : `on ${lcHead(h)}`);

/** Title: the heading in full with the brand when it fits in 60 characters; a long heading may use up
 * to 70 without the brand (Google shows the site name above every result); otherwise cut at a clean point. */
function titleFor(A, s) {
  const base = `Section ${s.n} ${A.short}`;
  const names = [noDot(s.heading), noDot(s.heading).replace(/^Punishment for /i, ''),
    ...s.schedule.slice(0, 1).map((r) => noDot(r.offence).replace(/^Punishment for /i, ''))].filter(Boolean);
  const branded = names.find((h) => `${base}: ${h} | DifAi`.length <= 60);
  if (branded) return `${base}: ${cap1(branded)} | DifAi`;
  const plain = names.find((h) => `${base}: ${h}`.length <= 70);
  if (plain) return `${base}: ${cap1(plain)}`;
  const h = cutHeading(names[1], (x) => `${base}: ${x}\u2026`.length <= 70);
  if (!h) return `${base}, ${A.name.replace(/, \d{4}$/, '')} | DifAi`;
  // cut at a word: say so with an ellipsis rather than end on a half phrase
  const clean = names[1].replace(/\s*\([^)]*\)/g, '').replace(/,?\s*etc$/i, '').split(/,\s+/).some((_, k, a) => a.slice(0, k + 1).join(', ') === h);
  const out = `${base}: ${cap1(h)}${clean ? '' : '\u2026'}`;
  return `${out} | DifAi`.length <= 60 ? `${out} | DifAi` : out;
}

/** Description 120-155 characters, written as a sentence. */
function descriptionFor(A, s) {
  const old = A.old && s.old.length ? ` (old ${A.old} ${oldNums(s).slice(0, 3).join(', ')}${s.old.length > 3 ? ' and more' : ''})` : '';
  const sec = `Section ${s.n} ${A.short}${old}`;
  // Longest wording first; a shorter one before cutting the heading.
  const head = noDot(s.heading).replace(/\s*\([^)]*\)/g, '');
  // a name follows "on" (", on theft"); a clause is quoted (", “Sentence may be …”")
  const ref = (h) => (isClause(head) ? `, \u201c${h}\u201d` : ` on ${lcHead(h)}`);
  const says = s.schedule.length
    ? [...(isClause(head) ? [] : [(h) => `What ${sec} says${ref(h)}: the punishment, whether it is bailable or cognizable, and which court tries it.`]),
       (h) => `${sec}${ref(h)}: the punishment, whether it is bailable or cognizable, and which court tries it.`,
       (h) => `${sec}${ref(h)}: the punishment, bail, whether it is cognizable, and the trial court.`,
       (h) => `${sec}${ref(h)}: punishment, bail and trial court.`]
    : [(h) => `The full text of ${sec}${ref(h)}, with the chapter it sits in and the sections around it.`,
       (h) => `The full text of ${sec}${ref(h)}, from the Gazette of India.`,
       (h) => `${sec}${ref(h)}: the full text from the Gazette.`];
  const say = says.find((f) => f(head).length <= 155);
  const last = says.at(-1);
  let d = say ? say(head) : last(cutHeading(head, (x) => last(x).length <= 155) || head.split(' ')[0]);
  // pad short ones with plain facts, never past 155
  for (const extra of [' From the Gazette of India.', ` ${A.name}.`]) {
    if (d.length < 120 && (d + extra).length <= 155) d += extra;
  }
  return d;
}

/** "Section 378 ... of the IPC" for running text. */
const oldIn = (A, s) => `${oldShort(s)} of the ${A.old}`;

/** The 40-70 word quotable answer. */
function answerFor(A, s) {
  const opening = isClause(noDot(s.heading))
    ? `Section ${s.n} of the ${named(A)} is headed \u201c${noDot(s.heading)}\u201d.`
    : `Section ${s.n} of the ${named(A)} deals with ${lcHead(noDot(s.heading))}.`;
  const old = A.old && s.old.length ? ` It replaced ${oldIn(A, s)} on 1 July 2024.` : '';
  if (s.schedule.length) {
    const r = s.schedule[0];
    const one = s.schedule.length === 1;
    const many = one ? '' : ` The Schedule has ${s.schedule.length} entries for this section, all in the table below.`;
    const who = one ? 'it' : offencePhrase(r.offence);
    const core = `${opening}${old} Under the First Schedule to the BNSS, ${who} is ${cog(r.cognizable)}, ${bail(r.bailable)} and triable by ${court(r.triable)}`;
    const withPun = one
      ? `${core}. The punishment listed is ${lc1(noDot(r.punishment))}.`
      : `${core}, with ${lc1(noDot(r.punishment))}.${many}`;
    let a = words(withPun) <= 70 ? withPun : `${core}.${many}`;
    if (words(a) > 70) a = `${opening}${old} The First Schedule to the BNSS says whether it is cognizable and bailable and which court tries it; the table below gives each entry.`;
    if (words(a) > 70) a = `${opening} The First Schedule to the BNSS says whether it is cognizable and bailable and which court tries it; the table below gives each entry.`;
    if (words(a) < 40) a += ' The exact words of the section are below, followed by the Schedule entry.';
    return a;
  }
  const lead = `${opening} It is in Chapter ${s.chapter}.${old}`;
  let text = s.text.replace(/^\d+\.\s*/, '').replace(/\n/g, ' ').split(/\s+/);
  // The short quote stops before the Gazette's first long dash ("Explanation.\u2014"), so the answer a search
  // engine may quote has none; the full text further down stays exactly as printed.
  const dash = text.findIndex((w) => /[\u2013\u2014]/.test(w));
  if (dash >= 0) {
    const before = text[dash].split(/[\u2013\u2014]/)[0].replace(/[,;:]+$/, '');
    text = [...text.slice(0, dash), ...(before ? [before] : []), '\u2014'];
  }
  const room = Math.min(Math.max(8, 62 - words(lead)), dash >= 0 ? text.length - 1 : Infinity);
  const whole = text.length <= room;
  // a quote of a word or two ("Where…") says nothing, so it is left out
  const a = !whole && room < 4
    ? `${lead} Its full text is set out below, as printed in the Gazette.`
    : `${lead} The section ${whole ? 'reads' : 'begins'}: “${whole ? text.join(' ') : `${text.slice(0, room).join(' ')}…`}”`;
  // a one-line section (BNS 114 "Hurt") is short: add where to read on
  let out = words(a) >= 40 ? a : `${a} The sections before and after it are linked at the end of the page.`;
  if (words(out) < 40) out += ' Read the whole section below before relying on it.';
  return out;
}

/** "Related sections": a main page lists its topic's sections; each of those links back to it.
 * `page(n)` gives a section that is built alongside this one, or nothing. */
function relatedFor(A, s, page) {
  const link = (x) => `<a href="/${slugOf(A, x.n)}">Section ${x.n} ${A.short}: ${esc(noDot(x.heading))}</a>`;
  const topics = TOPICS[A.key] ?? {};
  const items = (topics[s.n]?.related ?? []).map(page).filter(Boolean);
  if (items.length) {
    return `<h2>Which other ${A.short} sections deal with the same subject?</h2>
<p>Read these with Section ${s.n}:</p>
<ul>${items.map((x) => `<li>${link(x)}</li>`).join('')}</ul>`;
  }
  const mainN = Object.keys(topics).find((m) => topics[m].related.includes(s.n));
  const main = mainN && page(Number(mainN));
  return main
    ? `<h2>Which other ${A.short} sections deal with the same subject?</h2>
<p>The main section on this subject is ${link(main)}. It lists the other sections that go with it.</p>`
    : '';
}

function bodyFor(A, s, prev, next, related, note) {
  const facts = [
    ['Act', `${A.name} (${A.actNo})`],
    ['Chapter', s.chapter],
    ...(A.old ? [[`Old ${A.old} section`, s.old.length ? oldLong(s) : `Not shown: see the ${A.table.label}`]] : []),
  ];
  if (s.schedule.length === 1) {
    const r = s.schedule[0];
    facts.push(['Cognizable', r.cognizable], ['Bailable', r.bailable], ['Triable by', r.triable]);
  }
  const factRows = facts.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('');
  // Every heading is the reader's question (section pages review 2026-12-15).
  const h = {
    glance: `What are the key facts about Section ${s.n} ${A.short}?`,
    text: `What does Section ${s.n} ${A.short} say?`,
    sched: note ? 'What does the First Schedule say about punishment and bail?' : `Is Section ${s.n} ${A.short} cognizable and bailable, and what is the punishment?`,
  };
  const sched = s.schedule.length
    ? `<h2>${h.sched}</h2>
<p>This comes from the First Schedule to the Bharatiya Nagarik Suraksha Sanhita, 2023, which classifies every BNS offence. The Schedule gives the substance of each section, not its exact words, so check the section text above for the precise terms.</p>
<table>
<tr><th>Section</th><th>Offence</th><th>Punishment</th><th>Cognizable</th><th>Bailable</th><th>Triable by</th></tr>
${s.schedule
  .map((r) => `<tr><td>${esc(r.section.replace(/\s+/g, ''))}</td><td>${esc(r.offence)}</td><td>${esc(r.punishment)}</td><td>${esc(r.cognizable)}</td><td>${esc(r.bailable)}</td><td>${esc(r.triable)}</td></tr>`)
  .join('\n')}
</table>`
    : '';
  const nav = [
    prev ? `<a href="/${slugOf(A, prev.n)}">← Section ${prev.n}: ${esc(noDot(prev.heading))}</a>` : '',
    next ? `<a href="/${slugOf(A, next.n)}">Section ${next.n}: ${esc(noDot(next.heading))} →</a>` : '',
  ].filter(Boolean);
  const guides = s.schedule.length
    ? '<p>What the classification means in practice: <a href="/bailable-vs-non-bailable-offence">bailable vs non-bailable offences</a>, <a href="/cognizable-vs-non-cognizable-offence">cognizable vs non-cognizable offences</a> and <a href="/bail-application-format">the bail application format</a>.</p>'
    : '';
  return `${A.note ? `
<p class="note">${esc(A.note)}</p>` : ''}
<h2>${h.glance}</h2>
<table>${factRows}</table>
${note ? note.questions.map((x) => `<h2>${esc(x.q)}</h2>\n${x.html}`).join('\n') : ''}
<h2>${h.text}</h2>
<blockquote>${s.text.split('\n').map((p) => `<p>${esc(p)}</p>`).join('')}</blockquote>
${sched}
${guides}
${related}
<h2>Which sections come before and after Section ${s.n}?</h2>
<p>${nav.join(' · ')}</p>
<p>See every section in the <a href="/${A.key}-sections">${A.short} sections list</a>.${A.table ? ` To find a section by its old ${A.old} number, use the <a href="/${A.table.slug}">${A.table.label}</a>.` : ''}</p>`;
}

/** Whole sentences up to `max` characters, so an answer never stops mid-word. */
function upTo(parts, max) {
  let out = '';
  for (const p of parts) {
    if (out && (out + ' ' + p).length > max) return `${out} The table above lists the rest.`;
    out = out ? `${out} ${p}` : p;
  }
  return out;
}

// FAQ answers say the facts in their own words: none repeats the answer at the top of the page.
function faqFor(A, s) {
  const faq = [{
    q: `What is Section ${s.n} of the ${A.short}?`,
    a: `It is the section of the ${A.name} ${onHead(noDot(s.heading))}, in Chapter ${s.chapter} of the Act. Its full text, from the Gazette, is on this page.`,
  }];
  if (s.schedule.length) {
    const one = s.schedule.length === 1;
    const r = s.schedule[0];
    faq.push({
      q: `Is Section ${s.n} ${A.short} bailable or non-bailable?`,
      a: one
        ? `The First Schedule to the BNSS lists it as ${bail(r.bailable)} and ${cog(r.cognizable)}, triable by ${court(r.triable)}.`
        : upTo([`The First Schedule to the BNSS has ${s.schedule.length} entries for this section.`,
            ...s.schedule.map((x) => `${noDot(x.offence)}: ${bail(x.bailable)}, ${cog(x.cognizable)}, triable by ${court(x.triable)}.`)], 600),
    });
    faq.push({
      q: `What is the punishment under Section ${s.n} ${A.short}?`,
      a: one
        ? `${cap1(lc1(noDot(r.punishment)))}, as summarised in the First Schedule to the BNSS. The section's own words, quoted on this page, set the exact limits.`
        : upTo([...s.schedule.map((x) => `${noDot(x.offence)}: ${lc1(noDot(x.punishment))}.`),
            'The section’s own words, quoted on this page, set the exact limits.'], 600),
    });
  }
  if (A.old && s.old.length) {
    faq.push({
      q: `What was Section ${s.n} ${A.short} in the ${A.old}?`,
      a: `Before 1 July 2024 it was ${oldLong(s)} of the ${A.oldName}. The ${A.short} replaced the ${A.old} on that date.`,
    });
  }
  return faq;
}

/** Section pages for released sections of every Act, plus each Act's index page.
 * `unreviewed: true` (review preview only) also applies notes no advocate has signed off. */
export function sectionPages({ unreviewed = false } = {}) {
  const out = [];
  for (const A of ACTS) {
    const rel = RELEASED[A.key] ?? { preview: [], published: [] };
    const preview = new Set(rel.preview);
    const live = new Set(rel.published);
    const noindex = new Set(NOINDEX[A.key] ?? []);
    if (!preview.size && !live.size) continue;
    const all = load(A.file).sections;
    const byN = new Map(all.map((s) => [s.n, s]));
    // Link only to pages built with the same status, so a live page never points at an unbuilt draft.
    const built = (from) => (n) => {
      const x = byN.get(n);
      return x && !x.held && (live.has(from.n) ? live.has(n) : preview.has(n) || live.has(n)) ? x : null;
    };
    // The Gazette's group headings ("Of theft"): `group` is on the first section under each one.
    const groups = new Map();
    for (const [i, s] of all.entries()) {
      const before = i && all[i - 1].chapter === s.chapter ? groups.get(all[i - 1].n) : null;
      groups.set(s.n, s.group ?? before);
    }
    const pages = [];
    for (const [i, s] of all.entries()) {
      if (s.held || !(preview.has(s.n) || live.has(s.n))) continue;
      const found = NOTES[slugOf(A, s.n)];
      const note = found && (found.reviewedOn || unreviewed) ? found : null;
      pages.push({
        slug: slugOf(A, s.n),
        kind: 'section',
        act: A.short,
        nav: null,
        order: s.n,
        chapter: s.chapter,
        group: groups.get(s.n),
        crumb: `Section ${s.n} ${A.short}`,
        updated: UPDATED,
        modified: MODIFIED,
        published: UPDATED,
        ...(live.has(s.n) ? {} : { draft: true }),
        ...(noindex.has(s.n) ? { noindex: true } : {}),
        title: titleFor(A, s),
        description: descriptionFor(A, s),
        h1: `Section ${s.n} ${A.short}: ${noDot(s.heading)}`,
        answer: answerFor(A, s),
        body: bodyFor(A, s, all[i - 1], all[i + 1], relatedFor(A, s, built(s))),
        faq: faqFor(A, s),
        sources: [
          { label: `${A.name} (India Code)`, url: load(A.file).source.indiacode },
          ...(s.schedule.length
            ? [{ label: 'Bharatiya Nagarik Suraksha Sanhita, 2023, First Schedule (India Code)', url: 'https://indiacode.gov.in/handle/123456789/496550' }]
            : []),
        ],
        // For the Legislation node in the page's JSON-LD (render.mjs). The Mediation Act is notified in stages, so no in-force claim.
        legislation: { n: s.n, act: A.name, actNo: A.actNo, short: A.short, url: load(A.file).source.indiacode, inForce: !A.note },
        checkedAgainst: s.schedule.length
          ? `the Gazette text of the ${A.short}, 2023 and the First Schedule to the BNSS, 2023`
          : `the Gazette text of the ${A.short}, 2023`,
        cta: A.cta,
      });
      if (note) {
        const p = pages.at(-1);
        Object.assign(p, {
          description: note.description,
          answer: note.answer,
          body: bodyFor(A, s, all[i - 1], all[i + 1], relatedFor(A, s, built(s)), note),
          faq: note.faq,
          sources: [...p.sources, ...note.sources],
          ...(note.reviewedOn ? { updated: note.reviewedOn, modified: note.reviewedOn > MODIFIED ? note.reviewedOn : MODIFIED, reviewedBy: note.reviewedBy } : {}),
        });
      }
    }
    const anyLive = pages.some((p) => !p.draft);
    out.push(
      {
        slug: `${A.key}-sections`,
        kind: 'library',
        lists: 'section',
        listAct: A.short,
        listTitle: `${A.short} sections`,
        nav: null,
        crumb: `${A.short} sections`,
        updated: UPDATED,
        ...(anyLive ? {} : { draft: true }),
        title: A.index.title,
        description: A.index.description,
        h1: A.index.h1 ?? `${A.name.replace(/, \d{4}$/, '')} (${A.short}) sections`,
        answer: A.index.answer,
        body: `<p>Open a section for its text${A.key === 'bns' ? ' and classification' : ''}.${A.table ? ` For the old-to-new numbers in one table, see the <a href="/${A.table.slug}">${A.table.label}</a>.` : ''}</p>`,
      },
      ...pages,
    );
  }
  return out;
}
