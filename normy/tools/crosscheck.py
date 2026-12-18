#!/usr/bin/env python3
"""Незалежна перевірка: значення з PDF за геометрією (pdfplumber) проти розібраних.

Для випадкової вибірки норм знаходить сторінку з шифром у шапці, визначає межі
колонки норми і рядки ресурсів, порівнює значення з out/<b>.json.
Використання: crosscheck.py <seed> <на_збірник> <b_xx> [<r_yy> ...]
"""
import json
import random
import re
import sys

import pdfplumber

VAL = re.compile(r"^\(?\d+(?:[,.]\d+)?\)?$|^П$|^[–—-]$")
RES = re.compile(r"^(\d{1,4}-\d{2,6}(?:-[\dУ]+)?|[123]|27)$")


def norm_val(v):
    if v is None:
        return None
    v = v.strip()
    if v in ("–", "—", "-"):
        return None
    if v == "П":
        return "П"
    return round(float(v.strip("()").replace(",", ".")), 6)


def check(base, k, rnd, stats, bad):
    d = json.load(open("out/%s.json" % base))
    norms = {n["code"]: n for n in d["norms"]}
    prefix = str(int(base.split("_")[1]))
    code_re = re.compile(r"^%s-\d+-\d+$" % prefix)
    pdf = pdfplumber.open("src/%s.pdf" % base)
    sample = rnd.sample(list(norms), min(k, len(norms)))
    # індекс сторінок з шифрами в шапках
    for code in sample:
        n = norms[code]
        parsed = {}
        for r in n["res"]:
            if r["c"] != "За проєктом":
                parsed.setdefault(r["c"], "П" if r.get("proj") else round(r["q"], 6))
        if n["labor"] is not None:
            parsed.setdefault("1", round(n["labor"], 6))
        found = False
        for page in pdf.pages:
            words = page.extract_words(keep_blank_chars=False)
            hits = [w for w in words if w["text"] == code and w["x0"] > page.width * 0.35]
            if not hits:
                continue
            h = hits[0]
            x0, x1 = h["x0"] - 6, h["x1"] + 6
            try:
                tbs = [tb for tb in page.find_tables() if tb.bbox[0] - 2 <= h["x0"] <= tb.bbox[2] + 2 and tb.bbox[1] - 2 <= h["top"] <= tb.bbox[3] + 2]
            except Exception:
                tbs = []
            if tbs:
                bb = tbs[0].bbox
                words = [w for w in words if bb[1] - 1 <= w["top"] <= bb[3] + 1]
            lines = {}
            for w in words:
                if w["top"] <= h["top"] + 2:
                    continue
                key = round(w["top"] / 3)
                lines.setdefault(key, []).append(w)
            left = min(w["x0"] for w in words)
            for key in sorted(lines):
                ws = sorted(lines[key], key=lambda w: w["x0"])
                if any(w["text"].startswith(("Кінець", "Група", "Таблиця", "Продовження")) or code_re.match(w["text"]) for w in ws):
                    break
                first = ws[0]
                if first["x0"] > left + 60 or not RES.match(first["text"]):
                    continue
                if all(re.fullmatch(r"\d+", w["text"]) for w in ws):
                    continue  # рядок номерів колонок
                rc = first["text"]
                vals = [w for w in ws if x0 <= (w["x0"] + w["x1"]) / 2 <= x1 and VAL.match(w["text"])]
                if len(vals) != 1:
                    continue
                pv = norm_val(vals[0]["text"])
                if rc == "2":
                    continue
                if rc == "27":  # РЕКНму: праця монтажників
                    rc = "1"
                if rc in ("142-10-2", "142-010-2"):
                    rc = "142-0010-2"
                if rc in parsed:
                    stats["cmp"] += 1
                    if parsed[rc] != pv:
                        stats["bad"] += 1
                        bad.append((base, code, rc, parsed[rc], pv))
                elif pv is not None:
                    stats["missing"] += 1
                    bad.append((base, code, rc, "—немає—", pv))
            found = True
            break
        if not found:
            stats["nopage"] += 1


if __name__ == "__main__":
    rnd = random.Random(int(sys.argv[1]))
    k = int(sys.argv[2])
    stats = {"cmp": 0, "bad": 0, "missing": 0, "nopage": 0}
    bad = []
    for b in sys.argv[3:]:
        check(b, k, rnd, stats, bad)
    print(stats)
    for x in bad[:40]:
        print(x)
