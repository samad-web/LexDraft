// Statute section pages (build-docs/features/statute-section-pages.md), generated from
// bns.json, which extract_bns.py builds from the Gazette. Only sections listed in
// released.json become pages: "preview" ones as drafts (owner skims), "published" ones live.
import { readFileSync } from 'node:fs';

const here = (f) => new URL(f, import.meta.url);
const load = (f) => JSON.parse(readFileSync(here(f), 'utf8'));
const BNS = load('./bns.json');
const RELEASED = load('./released.json');

const UPDATED = '2026-12-01';
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const words = (s) => s.trim().split(/\s+/).length;
const lc1 = (s) => s.charAt(0).toLowerCase() + s.slice(1);
const noDot = (s) => s.replace(/\.\s*$/, '');
const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
const slugOf = (n) => `section-${n}-bns`;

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

/** Old IPC numbers, with the BNS sub-section where only part of the section matches. */
const ipcNums = (s) => s.old.map((o) => o.ipc);
const ipcLong = (s) => list(s.old.map((o) => `Section ${o.ipc}${o.bns ? ` (now Section ${o.bns})` : ''}`));
// Summary text: a section that merged many IPC sections (s.179 merged 11) is condensed;
// the facts table on the page still lists every one.
const ipcShort = (s) =>
  s.old.length > 4 ? `Sections ${s.old.slice(0, 3).map((o) => o.ipc).join(', ')} and ${s.old.length - 3} more` : ipcLong(s);
const COUNT = ['', 'one', 'both', 'all three', 'all four', 'all five', 'all six', 'all seven', 'all eight'];

// Words a title or description must not end on after trimming.
const DANGLING = /\s+(a|an|the|of|or|and|to|by|in|for|on|with|from|as|at)$/i;
function trimWords(s, fits) {
  let h = s;
  while (h && !fits(h)) h = h.split(' ').slice(0, -1).join(' ').replace(/[,;:]$/, '').replace(DANGLING, '');
  while (DANGLING.test(h)) h = h.replace(DANGLING, '');
  return h;
}

/** Title within 60 characters: the heading, or the Schedule's shorter name, trimmed at a word. */
function titleFor(s) {
  const fits = (h) => `Section ${s.n} BNS: ${h} | DifAi`.length <= 60;
  const names = [noDot(s.heading), noDot(s.heading).replace(/^Punishment for /i, ''),
    ...s.schedule.slice(0, 1).map((r) => noDot(r.offence).replace(/^Punishment for /i, ''))];
  const whole = names.find((h) => h && fits(h));
  const h = whole ?? trimWords(names[1], fits);
  return h ? `Section ${s.n} BNS: ${h.charAt(0).toUpperCase()}${h.slice(1)} | DifAi` : `Section ${s.n} BNS, Bharatiya Nyaya Sanhita | DifAi`;
}

/** Description 120-155 characters. */
function descriptionFor(s) {
  const old = s.old.length ? ` (old IPC ${ipcNums(s).slice(0, 3).join(', ')}${s.old.length > 3 ? ' and more' : ''})` : '';
  const what = s.schedule.length
    ? 'Punishment, cognizable or not, bailable or not, the trial court and the full text.'
    : 'The full text from the Gazette and the chapter it sits in.';
  const fits = (h) => `Section ${s.n} BNS${old}: ${h}. ${what}`.length <= 155;
  const h = trimWords(noDot(s.heading), fits) || noDot(s.heading).split(' ')[0];
  let d = `Section ${s.n} BNS${old}: ${h}. ${what}`;
  // pad short ones with plain facts, never past 155
  for (const extra of [' Bharatiya Nyaya Sanhita, 2023.', ' It replaced the IPC from 1 July 2024.']) {
    if (d.length < 120 && (d + extra).length <= 155) d += extra;
  }
  return d;
}

/** The 40-70 word quotable answer. */
function answerFor(s) {
  const old = s.old.length ? ` Old IPC: ${ipcShort(s)}.` : '';
  if (s.schedule.length) {
    const r = s.schedule[0];
    const many = s.schedule.length > 1 ? ` The table below gives ${COUNT[s.schedule.length] ?? `all ${s.schedule.length}`} entries.` : '';
    const core = `Section ${s.n} of the Bharatiya Nyaya Sanhita, 2023 (BNS) deals with ${lc1(noDot(s.heading))}.${old} Under the First Schedule to the BNSS, ${offencePhrase(r.offence)} is ${cog(r.cognizable)}, ${bail(r.bailable)} and triable by ${court(r.triable)}`;
    const withPun = `${core}, with ${lc1(noDot(r.punishment))}.${many}`;
    let a = words(withPun) <= 70 ? withPun : `${core}.${many}`;
    if (words(a) > 70) a = `Section ${s.n} of the Bharatiya Nyaya Sanhita, 2023 (BNS) deals with ${lc1(noDot(s.heading))}.${old} The First Schedule to the BNSS says whether it is cognizable and bailable and which court tries it; the table below gives each entry.`;
    if (words(a) < 40) a += ' The full text of the section and the First Schedule entries are below.';
    return a;
  }
  const lead = `Section ${s.n} of the Bharatiya Nyaya Sanhita, 2023 (BNS), in Chapter ${s.chapter}, is headed "${noDot(s.heading)}".${old} It reads:`;
  const text = s.text.replace(/^\d+\.\s*/, '').replace(/\n/g, ' ').split(/\s+/);
  const room = Math.max(8, 62 - words(lead));
  const quote = text.length > room ? `${text.slice(0, room).join(' ')}…` : text.join(' ');
  const a = `${lead} “${quote}”`;
  // a one-line section (s.114 "Hurt") is short: add where to read on
  return words(a) >= 40 ? a : `${a} The full text is below, with links to the sections before and after it.`;
}

function bodyFor(s, prev, next) {
  const facts = [
    ['Act', 'Bharatiya Nyaya Sanhita, 2023 (Act 45 of 2023)'],
    ['Chapter', s.chapter],
    ['Old IPC section', s.old.length ? ipcLong(s) : 'No single corresponding IPC section listed'],
  ];
  if (s.schedule.length === 1) {
    const r = s.schedule[0];
    facts.push(['Cognizable', r.cognizable], ['Bailable', r.bailable], ['Triable by', r.triable]);
  }
  const factRows = facts.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('');
  const sched = s.schedule.length
    ? `<h2>Punishment and classification</h2>
<p>From the First Schedule to the Bharatiya Nagarik Suraksha Sanhita, 2023, which classifies every BNS offence. The Schedule's own note says its entries indicate the substance of the section, not its exact words.</p>
<table>
<tr><th>Section</th><th>Offence</th><th>Punishment</th><th>Cognizable</th><th>Bailable</th><th>Triable by</th></tr>
${s.schedule
  .map((r) => `<tr><td>${esc(r.section.replace(/\s+/g, ''))}</td><td>${esc(r.offence)}</td><td>${esc(r.punishment)}</td><td>${esc(r.cognizable)}</td><td>${esc(r.bailable)}</td><td>${esc(r.triable)}</td></tr>`)
  .join('\n')}
</table>`
    : '';
  const nav = [
    prev ? `<a href="/${slugOf(prev.n)}">← Section ${prev.n}: ${esc(noDot(prev.heading))}</a>` : '',
    next ? `<a href="/${slugOf(next.n)}">Section ${next.n}: ${esc(noDot(next.heading))} →</a>` : '',
  ].filter(Boolean);
  const guides = s.schedule.length
    ? '<p>What the classification means in practice: <a href="/bailable-vs-non-bailable-offence">bailable vs non-bailable offences</a>, <a href="/cognizable-vs-non-cognizable-offence">cognizable vs non-cognizable offences</a> and <a href="/bail-application-format">the bail application format</a>.</p>'
    : '';
  return `
<h2>Section ${s.n} BNS at a glance</h2>
<table>${factRows}</table>
<h2>Text of Section ${s.n}</h2>
<blockquote>${s.text.split('\n').map((p) => `<p>${esc(p)}</p>`).join('')}</blockquote>
${sched}
${guides}
<h2>Nearby sections</h2>
<p>${nav.join(' · ')}</p>
<p>Every section: <a href="/bns-sections">BNS sections list</a>. Old IPC numbers: <a href="/ipc-to-bns-section-table">IPC to BNS section table</a>.</p>`;
}

function faqFor(s) {
  const faq = [{ q: `What is Section ${s.n} of the BNS?`, a: answerFor(s).split(/(?<=\.)\s/).slice(0, 2).join(' ') }];
  if (s.schedule.length) {
    faq.push({
      q: `Is Section ${s.n} BNS bailable or non-bailable?`,
      a: s.schedule
        .map((r) => `${noDot(r.offence)}: ${bail(r.bailable)}, ${cog(r.cognizable)}, triable by ${court(r.triable)}.`)
        .join(' ')
        .slice(0, 600),
    });
    faq.push({
      q: `What is the punishment under Section ${s.n} BNS?`,
      a: s.schedule.map((r) => `${noDot(r.offence)}: ${lc1(noDot(r.punishment))}.`).join(' ').slice(0, 600),
    });
  }
  if (s.old.length) {
    faq.push({
      q: `What was Section ${s.n} BNS in the IPC?`,
      a: `In the Indian Penal Code, 1860: ${ipcLong(s)}. The BNS replaced the IPC from 1 July 2024.`,
    });
  }
  return faq;
}

/** Section pages for released sections, plus the BNS index page. */
export function sectionPages() {
  const preview = new Set(RELEASED.bns.preview);
  const live = new Set(RELEASED.bns.published);
  const all = BNS.sections;
  const pages = [];
  for (const [i, s] of all.entries()) {
    if (s.held || !(preview.has(s.n) || live.has(s.n))) continue;
    pages.push({
      slug: slugOf(s.n),
      kind: 'section',
      nav: null,
      order: s.n,
      crumb: `Section ${s.n} BNS`,
      updated: UPDATED,
      published: UPDATED,
      ...(live.has(s.n) ? {} : { draft: true }),
      title: titleFor(s),
      description: descriptionFor(s),
      h1: `Section ${s.n} BNS: ${noDot(s.heading)}`,
      answer: answerFor(s),
      body: bodyFor(s, all[i - 1], all[i + 1]),
      faq: faqFor(s),
      sources: [
        { label: 'Bharatiya Nyaya Sanhita, 2023 (India Code)', url: BNS.source.indiacode },
        { label: 'Bharatiya Nagarik Suraksha Sanhita, 2023, First Schedule (India Code)', url: 'https://www.indiacode.nic.in/handle/123456789/20099' },
      ],
      checkedAgainst: 'the Gazette text of the BNS, 2023 and the First Schedule to the BNSS, 2023',
      cta: 'Draft your next criminal matter in DifAi',
    });
  }
  const anyLive = pages.some((p) => !p.draft);
  pages.unshift({
    slug: 'bns-sections',
    kind: 'library',
    lists: 'section',
    listTitle: 'BNS sections',
    nav: null,
    crumb: 'BNS sections',
    updated: UPDATED,
    ...(anyLive ? {} : { draft: true }),
    title: 'BNS Sections List with Old IPC Numbers | DifAi',
    description:
      'Every Bharatiya Nyaya Sanhita, 2023 section with its old IPC number, punishment, and whether it is cognizable and bailable, from the Gazette.',
    h1: 'Bharatiya Nyaya Sanhita (BNS) sections',
    answer:
      'The Bharatiya Nyaya Sanhita, 2023 (BNS) replaced the Indian Penal Code from 1 July 2024. It has 358 sections in 20 chapters. Each page below gives a section’s full text from the Gazette, the IPC section it replaces, and for offences the punishment, whether it is cognizable and bailable, and the court that tries it, from the First Schedule to the BNSS.',
    body: '<p>Open a section for its text and classification. For the old-to-new numbers in one table, see the <a href="/ipc-to-bns-section-table">IPC to BNS section table</a>.</p>',
  });
  return pages;
}
