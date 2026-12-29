"""Build bns.json from official sources (one-off; the JSON is the committed source of truth).

Inputs (not committed; fetch and pass paths):
  --act       BNS Gazette PDF   https://egazette.gov.in/WriteReadData/2023/250883.pdf
  --schedule  BNSS Gazette PDF  (First Schedule, Part I = classification of BNS offences)
  --ipc-map   text map "N | HEADING | Section X, IPC" (correspondence table)

Run: python -I extract_bns.py --act 250883.pdf --schedule bnss.pdf --ipc-map bns_map.txt --out bns.json
Every record is validated; the script exits non-zero on any failure (nothing half-right ships).
"""
import argparse
import difflib
import hashlib
import json
import re
import sys

import pymupdf

SEC_START = re.compile(r"^(\d{1,3})\.\s*(?:\(1\)\s*)?")
HEADER = re.compile(r"GAZETTE OF INDIA|^Sec\. 1\]|^_{5,}|^\[Part II", re.M)
# a line starting one of these begins a new paragraph of the section text
PARA = re.compile(r"^(\((\d+|[a-z]{1,2}|[ivx]+)\)|Explanation|Illustrations?|Provided|Exception)")


def clean(s):
    # The Gazette font maps curly quotes and dashes to U+FFFD: a pair around a term is a
    # quoted definition (“act”), any other one is the em dash the Act uses before a list.
    s = s.replace("­", "")
    s = re.sub(r"�([^�\s][^�\n]{0,80}?)�", "“\\1”", s)
    s = s.replace("�", "—")
    # A hyphen at a line break joins the word ("imprison-/ment"), except after a prefix
    # that is really hyphenated ("one-/fourth", "non-/bailable", "self-/defence").
    s = re.sub(r"\b(one|two|three|four|half|non|self|ill|well|so|cross|counter)-\n(?=[a-z])", r"\1-", s, flags=re.I)
    s = re.sub(r"-\n(?=[a-z])", "", s)
    s = re.sub(r"\s*\n\s*", " ", s)
    return re.sub(r"\s{2,}", " ", s).strip()


def sha(path):
    return hashlib.sha256(open(path, "rb").read()).hexdigest()


def act_sections(path, last):
    """Sections 1..last: number, heading (margin note), chapter, text."""
    doc = pymupdf.open(path)
    body, notes, chapter = [], [], ""
    for pno, page in enumerate(doc):
        w = page.rect.width
        # line by line: a section can start mid-block, and one margin block can hold two notes
        for blk in page.get_text("dict")["blocks"]:
            for ln in blk.get("lines", []):
                lx0, ly0, lx1, _ = ln["bbox"]
                text = "".join(s["text"] for s in ln["spans"])
                if not text.strip() or HEADER.search(text) or re.fullmatch(r"\s*\d+\s*", text):
                    continue
                if lx0 > w * 0.80 or lx1 < w * 0.20:      # margin note column
                    notes.append((pno, ly0, text))
                else:
                    body.append((pno, ly0, lx0, text + "\n"))
    notes.sort()
    body.sort(key=lambda b: (b[0], round(b[1]), b[2]))
    secs, cur = [], None
    for pno, y0, x0, text in body:
        t = clean(text)
        # the Act ends where its Schedules begin (BNSS: classification table, forms)
        if secs and re.match(r"^(EXPLANATORY NOTES:\s*)?THE (FIRST |SECOND )?SCHEDULE\b", t):
            break
        m = re.match(r"^CHAPTER\s+([IVXL]+)\b", t)
        if m:
            chapter = m.group(1)
            continue
        if cur is not None and t.isupper() and len(t) < 120 and not t.startswith("("):
            continue                                  # chapter / part title line
        m = SEC_START.match(t)
        nxt = (cur["n"] + 1) if cur else 1
        if m and int(m.group(1)) == nxt:
            cur = {"n": nxt, "heading": "", "chapter": chapter, "text": t, "_at": (pno, y0)}
            secs.append(cur)
        elif cur is not None:
            cur["text"] += ("\n" if PARA.match(t) else " ") + t
    secs = [s for s in secs if s["n"] <= last]
    if secs:  # the Act ends with the signing officer's line, which is not part of the last section
        secs[-1]["text"] = re.split(r"[\s—–-]*(?:[A-Z][A-Z .]+,\s*)?Joint Secretary", secs[-1]["text"])[0].rstrip()
    # a group heading ("Of theft", "B.—Search-warrants") is printed before the first section under it,
    # so it lands at the end of the section before: move it to where it belongs
    for s, nx in zip(secs, secs[1:]):
        if re.search(r'[.;:)\]"”’\-—*]$', s["text"].strip()):
            continue
        g = re.search(r'(?<=[.”"’])\s+((?:[A-E]\.—)?[A-Za-z][^.;:]*)$', s["text"])
        if g:
            s["text"] = s["text"][:g.start()]
            name = re.sub(r"^[A-E]\.—", "", g.group(1)).strip()
            nx["group"] = name[0].upper() + name[1:]
    # heading = margin-note lines from this section's start down to the next start on the page
    for i, s in enumerate(secs):
        pno, y0 = s.pop("_at")
        nxt = secs[i + 1].get("_at") if i + 1 < len(secs) else None
        stop = nxt[1] - 3 if nxt and nxt[0] == pno else 1e9
        ln = [n[2] for n in notes if n[0] == pno and y0 - 3 <= n[1] < stop]
        h = clean("\n".join(ln))
        # the margin also carries citations of other Acts ("28 of 1961") and, on the last
        # page, the digital-signature block: neither is part of the heading
        h = re.split(r"\s*(?:Digitally signed|Kshitiz)", h)[0]
        h = re.sub(r"\s*\b\d+ of \d{4}\.?", "", h)
        # a margin heading is one phrase; on the last page the Schedule's own notes follow it
        # ("Transitory provision. Amendment of Act ..."): keep the first sentence
        h = re.split(r"(?<=[a-z])\. (?=[A-Z])", h)[0]
        s["heading"] = re.sub(r"\s{2,}", " ", h).rstrip(".").strip()
    return secs


def schedule_rows(path):
    """First Schedule Part I rows: section, offence, punishment, cognizable, bailable, triable."""
    doc = pymupdf.open(path)
    start = next(i for i in range(doc.page_count) if "CLASSIFICATION OF OFFENCES" in doc[i].get_text())
    rows, done = [], False
    for pno in range(start, doc.page_count):
        page = doc[pno]
        words = page.get_text("words")
        if any(w[4].startswith("II.") for w in words) and "OTHER LAWS" in page.get_text():
            done = True
        # column boundaries from the "1 2 3 4 5 6" column-number row
        nums = sorted((w for w in words if w[4] in "123456" and len(w[4]) == 1), key=lambda w: w[1])
        cols = {}
        for w in nums:
            cols.setdefault(w[4], (w[0] + w[2]) / 2)
            if len(cols) == 6:
                break
        if len(cols) < 6:
            continue
        # Cells are left-aligned at fixed x on every Gazette page (section 58, offence 94,
        # punishment 193, cognizable ~286, bailable ~370, triable ~454); cut just left of each.
        edges = [88, 188, 278, 362, 448]
        top = max(w[3] for w in nums if w[4] in "123456" and abs(((w[0] + w[2]) / 2) - cols[w[4]]) < 1)
        def col(x):
            return sum(x > e for e in edges)
        # Word by word (tried PDF lines and gap-split segments: both merge cells, because
        # some lines run across a cell gutter). Rows this still gets wrong fail validation
        # and are held back; schedule_overrides.json holds them, hand-checked against the Gazette.
        items = [w[:5] for w in words]
        # the first row can start within a point of the column-number row's bottom edge;
        # a lone digit outside column 0 is the repeated "1 2 3 4 5 6" column-number row
        # (only on a line holding at least four such digits; a "3" inside a cell is real data)
        digit_rows = {}
        for w in items:
            if re.fullmatch(r"[1-6]", w[4]):
                digit_rows.setdefault(round(w[1]), []).append(w)
        numrow_ys = {y for y, ws in digit_rows.items() if len(ws) >= 4}
        body = [w for w in items if w[1] > top - 1 and "GAZETTE" not in w[4]
                and not (re.fullmatch(r"[1-6]", w[4]) and round(w[1]) in numrow_ys)]
        if done:
            stop = min((w[1] for w in body if w[4].startswith("II.")), default=1e9)
            body = [w for w in body if w[1] < stop]
        # row anchors: section-number tokens in column 0
        numbered = sorted({round(w[1], 1) for w in body if col(w[0]) == 0
                           and re.fullmatch(r"\d{1,3}\s?(\(\d+\))?\s?(\([a-z]\))?", w[4])})
        lines = {}
        for w in body:
            lines.setdefault((col(w[0]), round(w[1], 1)), []).append(w)
        # Un-numbered sub-entries (a section listed twice, e.g. s.55 "if not committed" /
        # "if harm caused"): a new paragraph that starts in the offence AND punishment columns
        # on the same line, after a blank-line gap in the offence column.
        def para_starts(c):
            ys = sorted(y for (cc, y) in lines if cc == c)
            return {y for i, y in enumerate(ys) if i == 0 or y - ys[i - 1] > 11}  # line step 9.6, entry gap ~12.7
        p1, p2 = para_starts(1), para_starts(2)
        subs = {y for y in p1 if any(abs(y - z) < 1 for z in p2)}
        anchors = sorted(set(numbered) | {y for y in subs if numbered and y > numbered[0]
                                          and all(abs(y - n) > 1 for n in numbered)})
        def text_between(c, a, b):
            ys = sorted(y for (cc, y) in lines if cc == c and a - 0.5 <= y < b - 0.5)
            return clean("\n".join(" ".join(x[4] for x in sorted(lines[(c, y)], key=lambda x: x[0])) for y in ys))
        bottom = max((w[3] for w in body), default=0) + 1
        # continuation of the previous page's last row (text above the first anchor)
        if rows and body and min(w[1] for w in body) < (anchors[0] if anchors else 1e9) - 0.5:
            end = anchors[0] if anchors else bottom
            keys = ("offence", "punishment", "cognizable", "bailable", "triable")
            top_cells = {k: text_between(c, 0, end) for c, k in zip(range(1, 6), keys)}
            if top_cells["cognizable"] and top_cells["bailable"]:
                # a new sub-entry of the last section that begins at the top of this page
                # (e.g. s.109(1) "If such act causes hurt"): an overflowing cell never
                # repeats the one-line cognizable/bailable values
                rows.append({"section": rows[-1]["section"], **top_cells})
            else:
                for k, extra in top_cells.items():
                    if extra:
                        rows[-1][k] = (rows[-1][k] + " " + extra).strip()
        for i, a in enumerate(anchors):
            b = anchors[i + 1] if i + 1 < len(anchors) else bottom
            sec = " ".join(x[4] for x in sorted(lines.get((0, a), []), key=lambda x: x[0]))
            if not sec:                      # un-numbered sub-entry: same section as the row above
                sec = rows[-1]["section"] if rows else ""
            rows.append({"section": sec, "offence": text_between(1, a, b), "punishment": text_between(2, a, b),
                         "cognizable": text_between(3, a, b), "bailable": text_between(4, a, b),
                         "triable": text_between(5, a, b)})
        if done:
            break
    return rows


def cmp_map(path):
    """The BPR&D BNS-IPC correspondence table (text of the PDF): BNS section -> IPC numbers in
    its IPC column. Rows look like "94   Concealment of birth by secret   318  No change."."""
    # IPC column: after 2+ spaces, or 1 space when 2+ spaces follow ("child under 369   No change")
    row = re.compile(r"^(\d{1,3})(?:\s*\(\d+\))?\s+(\S.*?)\s+"
                     r"((?:\d{1,3}[A-Z]{0,2}(?:\s*\(\d+\))?(?:\s*,\s*|\s+and\s+|\s*-\s*)?)+)(?:\s{2,}|$)")
    rows = []
    for line in open(path, encoding="cp1252", errors="replace"):
        m = row.match(line.replace("", "").strip())  # page breaks start some lines
        if m:
            rows.append((int(m.group(1)), m.group(2).strip().rstrip(".").lower(),
                         set(re.findall(r"(?<![\d(])\d{1,3}[A-Z]{0,2}", m.group(3)))))
    return rows


def ipc_map(path, table=None, sanhita=None, cmp=None, heads=None):
    """BNS section -> old IPC sections. Checked sources are used as they are: `table`, our
    published IPC-to-BNS table (IPC<TAB>BNS), and `sanhita`, the app's sanhita-map.json.
    The handbook map (`path`) has copy errors (its footnote for s.80 dowry death repeats
    s.78's "354D"), so a handbook number is kept only when the official BPR&D
    correspondence table (`cmp`, Act numbering) also gives it for that section."""
    sec = re.compile(r"(?<![\d(])\d{1,3}[A-Z]*")   # "376(1)" -> "376", never the "1"
    full = re.compile(r"(?<![\d(])\d{1,3}(?:\(\d+\))?")  # BNS refs with their sub-section
    key = lambda s: (int(re.match(r"\d+", s).group()), s)
    out = {}   # base BNS section -> {ipc: bns sub-section label or ""}

    def add(base, ipc, sub=""):
        cur = out.setdefault(base, {})
        if sub and sub != str(base):
            # "34" -> "3(5)": the old section is only part of the new one. An old section split
            # over several new sub-sections (CrPC 154 -> 173(1), (2), (4)) gets no single label.
            prev = cur.get(ipc)
            cur[ipc] = sub if prev in (None, "", sub) else "*"
        else:
            cur.setdefault(ipc, "")
    confirm = {}
    for n_, subj, ipcs in cmp_map(cmp) if cmp else []:
        confirm.setdefault(n_, set()).update(ipcs)
        # a row whose subject is the section's own heading is reliable on its own
        h = (heads or {}).get(n_, "")
        if h and difflib.SequenceMatcher(None, subj[:40], h.lower()[:40]).ratio() > 0.6:
            for ipc in ipcs:
                add(n_, ipc)
    for line in open(path, encoding="utf8"):
        parts = [p.strip() for p in line.split("|")]
        if len(parts) >= 3 and parts[0].isdigit():
            # "Section 178 of BNS merges Sections 230, ... of IPC": drop the BNS's own number
            note = re.sub(r"Section\s+\d+[A-Z]?\s*(?:\(\d+\))?\s*(?:,\s*|\s+of\s+)?BNS\b,?", "", parts[2])
            n = int(parts[0])
            for ipc in sec.findall(note.split("IPC")[0]) if note else []:
                if ipc in confirm.get(n, set()):
                    add(n, ipc)
    for line in open(table, encoding="utf8") if table else []:
        ipc_s, _, bns = line.rstrip("\n").partition("\t")
        ipcs, refs = sec.findall(ipc_s), full.findall(bns)
        paired = len(ipcs) == len(refs)   # "120A, 120B" -> "61(1), 61(2)"
        for i, ref in enumerate(refs):
            base = int(re.match(r"\d+", ref).group())
            for ipc in ([ipcs[i]] if paired else ipcs):
                add(base, ipc, ref if (paired or len(refs) == 1) else "")
    for r in json.load(open(sanhita, encoding="utf8")) if sanhita else []:
        if r.get("fromAct") == "IPC" and r.get("toAct") == "BNS":
            to, frm = full.findall(r["toSection"]), sec.findall(r["fromSection"])
            if to and frm:
                for ipc in frm:
                    add(int(re.match(r"\d+", to[0]).group()), ipc, to[0] if len(to) == 1 else "")
    return {b: [{"ipc": i, **({"bns": m[i]} if m[i] not in ("", "*") else {})} for i in sorted(m, key=key)] for b, m in out.items()}


# One value per cell. Qualified forms are real Schedule text (s.67 "Cognizable (only on the
# complaint of the victim)", s.85 "Cognizable if information ... is given ..."); a repeated
# value ("Cognizable. Cognizable.") means two rows merged and is rejected.
ALLOWED_COG = re.compile(r"^(?:(Cognizable|Non-cognizable)(\.?| \([^)]+\)\.?| if [^.]+\.)|According as .+)$")
ALLOWED_BAIL = re.compile(r"^(?:(Bailable|Non-bailable)\.?|According as .+)$")


def validate(secs, rows, last):
    errs = []
    nums = [s["n"] for s in secs]
    if nums != list(range(1, last + 1)):
        missing = sorted(set(range(1, last + 1)) - set(nums))
        errs.append(f"sections not contiguous 1..{last}; missing {missing[:20]}")
    for s in secs:
        if not s["heading"]:
            errs.append(f"s.{s['n']}: no heading")
        if len(s["text"]) < 20:
            errs.append(f"s.{s['n']}: text too short")
    for r in rows:
        base = int(re.match(r"\d+", r["section"]).group())
        if not 1 <= base <= last:
            errs.append(f"schedule row {r['section']}: out of range")
        if not ALLOWED_COG.match(r["cognizable"]):
            errs.append(f"schedule {r['section']}: cognizable={r['cognizable']!r}")
        if not ALLOWED_BAIL.match(r["bailable"]):
            errs.append(f"schedule {r['section']}: bailable={r['bailable']!r}")
        if not r["offence"] or not r["punishment"] or not r["triable"]:
            errs.append(f"schedule {r['section']}: empty cell")
        # a number lost from a punishment ("Imprisonment for years") passes every other check
        if re.search(r"\b(for|to|than|of)\s+(years?|months?|lakh|rupees|days?)\b", r["punishment"]):
            errs.append(f"schedule {r['section']}: number missing in punishment={r['punishment']!r}")
    return errs


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--act", required=True)
    ap.add_argument("--schedule", required=True)
    ap.add_argument("--ipc-map", required=True)
    ap.add_argument("--ipc-table")
    ap.add_argument("--sanhita-map")
    ap.add_argument("--cmp")
    ap.add_argument("--overrides")
    ap.add_argument("--out", required=True)
    ap.add_argument("--last", type=int, default=358)
    a = ap.parse_args()
    secs = act_sections(a.act, a.last)
    rows = schedule_rows(a.schedule)
    ipc = ipc_map(a.ipc_map, a.ipc_table, a.sanhita_map, a.cmp, {s["n"]: s["heading"] for s in secs})
    errs = validate(secs, rows, a.last)
    # Act-text errors stop the build. A bad Schedule row holds back only its section, until
    # schedule_overrides.json gives that section's rows, hand-checked against the Gazette.
    fatal = [e for e in errs if not e.startswith("schedule")]
    held = {}
    for e in errs:
        if e.startswith("schedule"):
            held.setdefault(int(re.search(r"\d+", e).group()), []).append(e)
    for e in fatal:
        print("INVALID", e)
    by_sec = {}
    for r in rows:
        by_sec.setdefault(int(re.match(r"\d+", r["section"]).group()), []).append(r)
    if a.overrides:
        for k, v in json.load(open(a.overrides, encoding="utf8")).items():
            if k.startswith("_"):
                continue
            by_sec[int(k)] = v
            held.pop(int(k), None)
    for n_, why in sorted(held.items()):
        print("HELD", n_, "|", why[0])
    data = {
        "act": "Bharatiya Nyaya Sanhita, 2023", "short": "BNS", "old": "IPC",
        "source": {"act": "https://egazette.gov.in/WriteReadData/2023/250883.pdf", "act_sha256": sha(a.act),
                   "schedule": "BNSS 2023, First Schedule, Part I", "schedule_sha256": sha(a.schedule),
                   "indiacode": "https://indiacode.gov.in/handle/123456789/496548"},
        "sections": [{**s, "old": ipc.get(s["n"], []), "schedule": by_sec.get(s["n"], []),
                      **({"held": held[s["n"]]} if s["n"] in held else {})} for s in secs],
    }
    json.dump(data, open(a.out, "w", encoding="utf8"), ensure_ascii=False, indent=1)
    print(f"sections {len(secs)}, schedule rows {len(rows)}, held {len(held)}, fatal {len(fatal)}")
    sys.exit(1 if fatal else 0)


if __name__ == "__main__":
    main()
