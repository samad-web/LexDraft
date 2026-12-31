// The "Download as PDF" file of a guide (build-docs/features/blog-manager.md): DifAi letterhead, the parts
// the reader ticked, their answers and their own notes. Made in the reader's browser, so notes never reach
// us. Built into one file by build-guide-pdf.mjs and loaded only when the button is pressed.
import { jsPDF } from 'jspdf';

const PAGE = { w: 210, h: 297, l: 20, r: 20, t: 30, b: 24 };
const WIDTH = PAGE.w - PAGE.l - PAGE.r;
const SERIF = 'times', SANS = 'helvetica';
const PT = 0.3528; // one point in mm

/** The PDF's built-in fonts have the Latin letters only: ₹ and arrows get a plain form. */
export const plain = (s) => String(s)
  .replace(/₹\s*/g, 'Rs. ').replace(/[→›]/g, '>').replace(/[\u00a0\u2009\u202f]/g, ' ').replace(/\u200b/g, '')
  .replace(/\s+/g, ' ');
/** Tamil, Hindi and other scripts cannot be written with those fonts; they are drawn as pictures of text. */
const LATIN = /^[\u0009-\u007e\u00a0-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20ac₹→›\u2009\u202f\u200b]*$/;
export const isLatin = (s) => LATIN.test(s);

const clean = (el) => el.textContent.replace(/\s+/g, ' ').trim();

/** Text of an element as runs of normal and bold words. */
function runsOf(el, bold = false, out = []) {
  for (const n of el.childNodes) {
    if (n.nodeType === 3) { if (n.textContent) out.push({ s: n.textContent.replace(/\s+/g, ' '), b: bold }); }
    else if (n.nodeType === 1 && !/^(UL|OL|BUTTON|SVG|SCRIPT)$/i.test(n.nodeName)) runsOf(n, bold || /^(STRONG|B|TH)$/i.test(n.nodeName), out);
  }
  return out;
}

/** Reads the guide from its page: headings, text, lists, tables and questions, without our own boxes and forms. */
export function readGuide(doc) {
  const art = doc.querySelector('article');
  const blocks = [];
  const list = (el, depth) => {
    [...el.children].forEach((li, i) => {
      blocks.push({ t: 'li', runs: runsOf(li), n: el.nodeName === 'OL' ? i + 1 : 0, depth });
      for (const sub of li.children) if (/^(UL|OL)$/.test(sub.nodeName)) list(sub, depth + 1);
    });
  };
  const walk = (el) => {
    for (const c of el.children) {
      if (c.matches('.crumbs,h1,.why,.ia,.gt,.gt-top,script,style,[data-nosnippet]')) continue;
      if (/^H[23]$/.test(c.nodeName)) { if (!c.nextElementSibling?.matches('.ia,.gt')) blocks.push({ t: c.nodeName.toLowerCase(), s: clean(c) }); }
      else if (c.matches('.answer')) blocks.push({ t: 'answer', runs: runsOf(c) });
      else if (c.matches('p.note')) { const n = c.cloneNode(true); n.querySelectorAll('[data-nosnippet]').forEach((x) => x.remove()); blocks.push({ t: 'note', s: clean(n) }); }
      else if (c.nodeName === 'P') blocks.push({ t: 'p', runs: runsOf(c) });
      else if (/^(UL|OL)$/.test(c.nodeName)) {
        if (c.previousElementSibling?.nodeName === 'H2' && clean(c.previousElementSibling) === 'Sources') {
          for (const a of c.querySelectorAll('a')) blocks.push({ t: 'source', s: clean(a), url: a.href });
        } else list(c, 0);
      } else if (c.nodeName === 'DETAILS') { blocks.push({ t: 'h3', s: clean(c.querySelector('summary')) }); for (const p of c.querySelectorAll('p')) blocks.push({ t: 'p', runs: runsOf(p) }); }
      else if (c.nodeName === 'TABLE') blocks.push({ t: 'table', rows: [...c.rows].map((r) => [...r.cells].map((x) => ({ s: clean(x), b: x.nodeName === 'TH' }))) });
      else if (c.nodeName === 'PRE' || c.nodeName === 'BLOCKQUOTE') blocks.push({ t: 'p', runs: runsOf(c) });
      else walk(c);
    }
  };
  walk(art);
  return { title: clean(doc.querySelector('h1')), blocks };
}

/**
 * @param {{ title: string, blocks: object[], url: string, date: string, logo?: { data: string, ratio: number } | null,
 *   parts: { guide: boolean, answers: boolean, notes: boolean }, name?: string, notes?: string,
 *   answers?: { check: object[], path: object|null, need: object|null }, drawText?: Function }} g
 */
export function makeGuidePdf(g) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  doc.setProperties({ title: plain(g.title), author: 'DifAi', creator: 'DifAi (difai.in)', subject: 'Legal guide' });
  let y = PAGE.t;
  const page = () => { doc.addPage(); y = PAGE.t; };
  const room = (h) => { if (y + h > PAGE.h - PAGE.b) page(); };
  const font = (size, bold = false, family = SANS, italic = false) => { doc.setFont(family, bold ? (italic ? 'bolditalic' : 'bold') : italic ? 'italic' : 'normal'); doc.setFontSize(size); };

  /** Text the built-in fonts cannot write (Tamil, Hindi): one picture per line. */
  const picture = (s, size, x, w) => {
    for (const line of g.drawText?.(s, size, w) ?? []) { room(line.h); doc.addImage(line.data, 'PNG', x, y, line.w, line.h); y += line.h; }
  };
  /** Words of normal and bold runs, wrapped to the width. */
  const write = (runs, { size = 10.5, x = PAGE.l, w = WIDTH, gap = 2.6, lead = 1.42, family = SANS, first = null } = {}) => {
    const all = runs.map((r) => r.s).join('');
    if (!isLatin(all)) { picture(all.trim(), size, x, w); y += gap; return; }
    const words = [];
    for (const r of runs) for (const part of plain(r.s).split(/(?<= )/)) if (part) words.push({ s: part, b: r.b });
    const lh = size * PT * lead;
    let line = [], len = 0, begin = true;
    const flush = () => {
      room(lh);
      if (begin && first) { font(size, false, family); doc.text(first, x - 5, y + size * PT); }
      begin = false;
      let cx = x;
      // Neighbouring words of one weight are written together, so the space between them is the font's own.
      const joined = line.reduce((o, it) => { const p = o.at(-1); if (p && !!p.b === !!it.b) p.s += it.s; else o.push({ ...it }); return o; }, []);
      for (const it of joined) { font(size, it.b, family); doc.text(it.s, cx, y + size * PT); cx += doc.getTextWidth(it.s); }
      y += lh; line = []; len = 0;
    };
    for (let it of words) {
      font(size, it.b, family);
      if (!line.length) it = { ...it, s: it.s.replace(/^ +/, '') };
      let width = doc.getTextWidth(it.s.trimEnd());
      if (line.length && len + width > w - 1 && / $|^ /.test(line.at(-1).s)) { flush(); it = { ...it, s: it.s.replace(/^ +/, '') }; width = doc.getTextWidth(it.s.trimEnd()); }
      // One word wider than the line (a long link): cut it.
      while (width > w && it.s.length > 1) {
        let n = it.s.length;
        while (n > 1 && doc.getTextWidth(it.s.slice(0, n)) > w - len) n--;
        line.push({ ...it, s: it.s.slice(0, n) }); flush(); it = { ...it, s: it.s.slice(n) }; width = doc.getTextWidth(it.s.trimEnd());
      }
      if (it.s) { line.push(it); len += doc.getTextWidth(it.s); }
    }
    if (line.length) flush();
    y += gap;
  };
  const say = (s, o = {}) => write([{ s, b: !!o.b }], o);
  const h2 = (s) => { room(24); y += 4; say(s, { size: 14, b: true, family: SERIF, gap: 2 }); };
  const h3 = (s) => { room(16); y += 1; say(s, { size: 11, b: true, gap: 1 }); };
  /** The start of a part the reader ticked: its name on a black band. */
  let partsShown = 0;
  const part = (s) => {
    partsShown++;
    room(34); y += 5;
    doc.setFillColor(10, 10, 10); doc.rect(PAGE.l, y, WIDTH, 9, 'F');
    doc.setTextColor(255, 255, 255); font(11.5, true); doc.text(plain(s), PAGE.l + 4, y + 6); doc.setTextColor(10, 10, 10);
    y += 14;
  };
  const table = (rows) => {
    const cols = Math.max(...rows.map((r) => r.length));
    const size = 9, pad = 2, lh = size * PT * 1.35;
    const need = Array.from({ length: cols }, (_, i) => Math.min(70, Math.max(14, ...rows.map((r) => (r[i]?.s.length ?? 0) ** 0.75))));
    const sum = need.reduce((a, b) => a + b, 0);
    const widths = need.map((n) => (n / sum) * WIDTH);
    y += 1;
    for (const r of rows) {
      const cells = widths.map((w, i) => { font(size, r[i]?.b); return doc.splitTextToSize(plain(r[i]?.s ?? ''), w - pad * 2); });
      const h = Math.max(...cells.map((c) => c.length)) * lh + pad * 2;
      room(h);
      let x = PAGE.l;
      cells.forEach((c, i) => {
        if (r[i]?.b) { doc.setFillColor(238, 238, 238); doc.rect(x, y, widths[i], h, 'F'); }
        doc.setDrawColor(190, 190, 190); doc.setLineWidth(0.2); doc.rect(x, y, widths[i], h);
        font(size, r[i]?.b);
        c.forEach((s, k) => doc.text(s, x + pad, y + pad + size * PT + k * lh - 0.3));
        x += widths[i];
      });
      y += h;
    }
    y += 5;
  };

  // Title
  say(g.title, { size: 21, b: true, family: SERIF, gap: 2, lead: 1.2 });
  const by = (g.name ?? '').trim();
  if (by) say(`Downloaded by ${by}`, { size: 10.5, b: true, gap: 0.6 });
  say(`Downloaded on ${g.date}`, { size: 9.5, gap: 5 });

  const notes = (g.notes ?? '').replace(/\r/g, '').trim();
  if (g.parts.notes && notes) {
    part('My notes');
    for (const p of notes.split(/\n/)) { if (p.trim()) say(p.trim(), { size: 11, gap: 2 }); else y += 2; }
  }
  const a = g.answers;
  if (g.parts.answers && a && (a.check.length || a.path || a.need)) {
    part('My answers');
    a.check.forEach((c, i) => {
      h3(`${i + 1}. ${c.q}`);
      write([{ s: 'My answer: ', b: true }, { s: `${c.picked}${c.ok ? ' (right)' : ''}` }], { gap: 0.8 });
      if (!c.ok) write([{ s: 'Right answer: ', b: true }, { s: c.right }], { gap: 0.8 });
      say(c.why, { gap: 3 });
    });
    if (a.path) {
      h3(a.path.title);
      for (const [q, yes] of a.path.steps) write([{ s: `${q} ` }, { s: yes, b: true }], { gap: 0.8 });
      write([{ s: 'Result: ', b: true }, { s: a.path.end }], { gap: 4 });
    }
    if (a.need) { h3(a.need.q); write([{ s: `${a.need.t}. `, b: true }, { s: a.need.a }], { gap: 4 }); }
  }
  if (g.parts.guide) {
    if (partsShown) part('The guide');
    for (const b of g.blocks) {
      if (b.t === 'h2') h2(b.s);
      else if (b.t === 'h3') h3(b.s);
      else if (b.t === 'answer') {
        const top = y, at = doc.getNumberOfPages();
        write(b.runs, { size: 12, x: PAGE.l + 5, w: WIDTH - 5, gap: 0 });
        if (doc.getNumberOfPages() === at) { doc.setFillColor(10, 10, 10); doc.rect(PAGE.l, top, 0.9, y - top, 'F'); }
        y += 5;
      } else if (b.t === 'p') write(b.runs);
      else if (b.t === 'li') write(b.runs, { x: PAGE.l + 6 + b.depth * 5, w: WIDTH - 6 - b.depth * 5, gap: 1.6, first: b.n ? `${b.n}.` : '\u2022' });
      else if (b.t === 'table') table(b.rows);
      else if (b.t === 'source') { say(b.s, { size: 9.5, gap: 0 }); const top = y; const at = doc.getNumberOfPages(); say(b.url, { size: 8, gap: 2.4 }); if (doc.getNumberOfPages() === at) doc.link(PAGE.l, top, WIDTH, y - top - 2.4, { url: b.url }); }
      else if (b.t === 'note') { y += 2; say(b.s, { size: 9 }); }
    }
  }

  // Letterhead and footer on every page
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setTextColor(10, 10, 10);
    if (g.logo) doc.addImage(g.logo.data, 'PNG', PAGE.l, 11, 8 * g.logo.ratio, 8);
    else { font(17, true); doc.text('DifAi', PAGE.l, 18); }
    font(9.5); doc.textWithLink('difai.in', PAGE.w - PAGE.r - doc.getTextWidth('difai.in'), 16.5, { url: 'https://difai.in/' });
    doc.setDrawColor(10, 10, 10); doc.setLineWidth(0.4); doc.line(PAGE.l, 22.5, PAGE.w - PAGE.r, 22.5);
    doc.line(PAGE.l, PAGE.h - 18, PAGE.w - PAGE.r, PAGE.h - 18);
    font(8.5, true); doc.text('Made with DifAi. Drafting and case tracking for Indian advocates.', PAGE.l, PAGE.h - 13.5);
    font(8.5); const no = `Page ${i} of ${pages}`; doc.text(no, PAGE.w - PAGE.r - doc.getTextWidth(no), PAGE.h - 13.5);
    font(7.5); doc.textWithLink(plain(g.url), PAGE.l, PAGE.h - 9.5, { url: g.url });
    const law = 'General information, not legal advice.'; doc.text(law, PAGE.w - PAGE.r - doc.getTextWidth(law), PAGE.h - 9.5);
  }
  return { doc, pages };
}

/** In the browser: any script, drawn by the browser's own fonts, one PNG per line. */
function drawText(s, size, w) {
  const k = 4, px = size * 1.3333 * k, max = (w / 25.4) * 96 * k;
  const c = document.createElement('canvas'), x = c.getContext('2d');
  const face = `${px}px "Noto Sans", "Nirmala UI", system-ui, sans-serif`;
  x.font = face;
  const lines = [];
  let line = '';
  for (const word of s.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && x.measureText(next).width > max) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines.map((t) => {
    c.width = Math.min(max, Math.ceil(x.measureText(t).width) + 2 * k); c.height = Math.ceil(px * 1.55);
    x.font = face; x.fillStyle = '#0a0a0a'; x.textBaseline = 'middle'; x.fillText(t, 0, c.height / 2);
    return { data: c.toDataURL('image/png'), w: (c.width / k / 96) * 25.4, h: (c.height / k / 96) * 25.4 };
  });
}

/** The DifAi wordmark from the page header, in black, as a PNG. */
async function logoOf() {
  try {
    const svg = document.querySelector('.brand svg').cloneNode(true);
    const [, , w, h] = svg.getAttribute('viewBox').split(/\s+/).map(Number);
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); svg.setAttribute('fill', '#0a0a0a'); svg.setAttribute('width', w * 3); svg.setAttribute('height', h * 3);
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
    await img.decode();
    const c = document.createElement('canvas'); c.width = w * 3; c.height = h * 3;
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return { data: c.toDataURL('image/png'), ratio: w / h };
  } catch { return null; }
}

/** Called by the button: makes the file and starts the download. */
export async function download({ slug, parts, name, notes, answers }) {
  const guide = readGuide(document);
  const { doc, pages } = makeGuidePdf({
    ...guide, parts, name, notes, answers, drawText, logo: await logoOf(), url: `https://difai.in/${slug}`,
    date: new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date()),
  });
  doc.save(`difai-${slug}.pdf`);
  return pages;
}
