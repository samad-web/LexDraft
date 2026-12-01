"""Build <act>.json for an Act WITHOUT a classification schedule (BNSS, BSA), reusing the BNS
extractor's Gazette reader (extract_bns.act_sections: text line by line, margin headings).

Old-law numbers follow the same confirmed-only rule as the BNS (build-docs/features/
statute-section-pages.md): checked sources as they are (our published old-to-new table,
apps/api sanhita-map.json); a number from the BPR&D correspondence table only when that row's
subject matches the Act's own heading for the section.

Run:
  python -I extract_act.py --act bnss.pdf --last 531 --short BNSS --name "Bharatiya Nagarik Suraksha Sanhita, 2023" \
     --old CrPC --gazette https://egazette.gov.in/WriteReadData/2023/250884.pdf --indiacode .../20099 \
     --table crpc_table.tsv --sanhita ../../../api/src/data/sanhita-map.json --cmp bnss_cmp.txt --out bnss.json
"""
import argparse
import difflib
import json
import re
import sys

from extract_bns import act_sections, sha

OLD = re.compile(r"(?<![\d(])\d{1,3}[A-Z]{0,2}")             # "167(2)" -> "167", never the "2"
NEW = re.compile(r"(?<![\d(])\d{1,3}(?:\(\d+\))?")            # new refs keep their sub-section
OLDFULL = re.compile(r"(?<![\d(])\d{1,3}[A-Z]{0,2}(?:\(\d+\))?")  # "156(3)": keep the old sub-section too
key = lambda s: (int(re.match(r"\d+", s).group()), s)


def cmp_rows(path, layout="subject-old"):
    """BPR&D correspondence table text: (new section, subject, old numbers). Layout
    "subject-old" (BNSS: new, subject, old) or "old-subject" (BSA: new, old, subject)."""
    if layout == "old-subject":
        row2 = re.compile(r"^(\d{1,3})(?:\s*\([\w ]+\))*\s+"
                          # subject after 2+ spaces, or after 1 when it starts with a capital
                          r"(\d{1,3}[A-Z]{0,2}(?:\s*(?:,|and|to|-)\s*\d{1,3}[A-Z]{0,2})*)(?:\s{2,}|\s(?=[A-Z\"]))(\S.*?)(?:\s{2,}|$)")
        out = []
        for line in open(path, encoding="cp1252", errors="replace"):
            m = row2.match(line.replace("", "").strip())
            if m:
                out.append((int(m.group(1)), m.group(3).strip().rstrip(".").lower(), set(OLD.findall(m.group(2)))))
        return out
    row = re.compile(r"^(\d{1,3})(?:\s*\([\w ]+\))*\s+(\S.*?)\s+"
                     r"((?:\d{1,3}[A-Z]{0,2}(?:\s*\(\d+\))?(?:\s*,\s*|\s+and\s+|\s*-\s*)?)+)"
                     r"(?:\s{2,}|\s+(?=[A-Z\"“])|$)")
    out = []
    for line in open(path, encoding="cp1252", errors="replace"):
        m = row.match(line.replace("\f", "").strip())
        if m:
            out.append((int(m.group(1)), m.group(2).strip().rstrip(".").lower(), set(OLD.findall(m.group(3)))))
    return out


def old_map(heads, table=None, sanhita=None, cmp=None, old="CrPC", new="BNSS", layout="subject-old"):
    out = {}

    def add(base, num, sub=""):
        cur = out.setdefault(base, {})
        if sub and sub != str(base):
            # "34" -> "3(5)": the old section is only part of the new one. An old section split
            # over several new sub-sections (CrPC 154 -> 173(1), (2), (4)) gets no single label.
            prev = cur.get(num)
            cur[num] = sub if prev in (None, "", sub) else "*"
        else:
            cur.setdefault(num, "")
    for line in open(table, encoding="utf8") if table else []:
        old_s, _, new_s = line.rstrip("\n").partition("\t")
        olds, refs = OLDFULL.findall(old_s), NEW.findall(new_s)
        if not olds or not refs:
            continue  # "No express provision" rows
        paired = len(olds) == len(refs)
        for i, ref in enumerate(refs):
            base = int(re.match(r"\d+", ref).group())
            for o in ([olds[i]] if paired else olds):
                add(base, o, ref if (paired or len(refs) == 1) else "")
    for r in json.load(open(sanhita, encoding="utf8")) if sanhita else []:
        if r.get("fromAct") == old and r.get("toAct") == new:
            to, frm = NEW.findall(r["toSection"]), OLDFULL.findall(r["fromSection"])
            if to and frm:
                for o in frm:
                    add(int(re.match(r"\d+", to[0]).group()), o, to[0] if len(to) == 1 else "")
    for n, subj, olds in cmp_rows(cmp, layout) if cmp else []:
        h = heads.get(n, "").lower()
        # subject wrapped onto other lines (BSA "commencement."): most of its words in the heading
        sw = [w for w in re.findall(r"[a-z]{4,}", subj)]
        overlap = sw and sum(w in h for w in sw) / len(sw) >= 0.6
        if h and (difflib.SequenceMatcher(None, subj[:40], h[:40]).ratio() > 0.6 or overlap):
            for o in olds:
                add(n, o)
    for m in out.values():
        # "156" (whole) and "156(3) -> 175(3)" both known: the whole-section entry says it all
        for k in [k for k in m if "(" in k and k.split("(")[0] in m]:
            del m[k]
    return {b: [{"ipc": i, **({"bns": m[i]} if m[i] not in ("", "*") else {})} for i in sorted(m, key=key)] for b, m in out.items()}


def main():
    ap = argparse.ArgumentParser()
    for k in ("act", "short", "name", "old", "gazette", "indiacode", "out"):
        ap.add_argument(f"--{k}", required=True)
    ap.add_argument("--last", type=int, required=True)
    ap.add_argument("--table")
    ap.add_argument("--sanhita")
    ap.add_argument("--cmp")
    ap.add_argument("--cmp-layout", default="subject-old")
    a = ap.parse_args()
    secs = act_sections(a.act, a.last)
    errs = []
    if [s["n"] for s in secs] != list(range(1, a.last + 1)):
        errs.append(f"sections not contiguous 1..{a.last}; missing {sorted(set(range(1, a.last + 1)) - {s['n'] for s in secs})[:20]}")
    for s in secs:
        if not s["heading"]:
            errs.append(f"s.{s['n']}: no heading")
        if len(s["text"]) < 20:
            errs.append(f"s.{s['n']}: text too short")
    heads = {s["n"]: s["heading"] for s in secs}
    olds = old_map(heads, a.table, a.sanhita, a.cmp, a.old, a.short, a.cmp_layout)
    for s in secs:
        s["old"] = olds.get(s["n"], [])
        s["schedule"] = []
        if any(o["ipc"] == str(s["n"]) and not o.get("bns") for o in s["old"]) and len(s["old"]) > 3:
            errs.append(f"s.{s['n']}: suspicious own-number mapping {s['old']}")
    for e in errs[:60]:
        print("INVALID", e)
    data = {"act": a.name, "short": a.short, "old": a.old,
            "source": {"act": a.gazette, "act_sha256": sha(a.act), "indiacode": a.indiacode},
            "sections": secs}
    json.dump(data, open(a.out, "w", encoding="utf8"), ensure_ascii=False, indent=1)
    print(f"sections {len(secs)}, with old {sum(1 for s in secs if s['old'])}, invalid {len(errs)}")
    sys.exit(1 if errs else 0)


if __name__ == "__main__":
    main()
