#!/usr/bin/env python3
"""Розбір КНУ РКНЕМ (норми експлуатації машин) з pdftotext -layout у JSON.

Колонки (10): розряд, праця машиністів, бензин, дизпаливо, електроенергія, стиснене повітря,
мастильні, гідравлічна рідина, праця на ремонті/ТО, праця на перебазуванні.
Окрема таблиця з 13 колонками (+ мазут, суміш гасу з дизпаливом, дрова).
Використання: parse_rknem.py rknem.txt rknem.json
"""
import json
import re
import sys

COLS10 = ["grade", "lab", "petrol", "diesel", "el", "air", "oil", "hydr", "rep", "move"]
COLS13 = ["grade", "lab", "petrol", "diesel", "el", "air", "oil", "hydr", "mazut", "kerdiesel", "wood", "rep", "move"]
VAL = re.compile(r"^(\(?\d+(?:,\d+)?\)?\*?|–|-|—|\*)$")
CODE = re.compile(r"^\s{0,6}(\d{3,4}-\d{3,5}(?:-\d+)?)\s+(.*)$")


def num(v):
    v = v.replace("*", "").strip()
    if v in ("", "–", "-", "—"):
        return None
    return float(v.strip("()").replace(",", "."))


def main(src, dst):
    lines = open(src, encoding="utf-8").read().split("\n")
    ncols = 10
    part = "I"
    heading = ""
    rows = []
    cur = None
    issues = []

    def finish():
        nonlocal cur
        if not cur:
            return
        toks = " ".join(cur["parts"]).split()
        # значення — останні ncols токенів, що відповідають VAL; «*» буває окремим токеном
        toks = [t for t in toks if t != "*"]
        tail = toks[-ncols:]
        if len(tail) == ncols and all(VAL.match(t) for t in tail):
            name = " ".join(toks[:-ncols])
            cols = COLS13 if ncols == 13 else COLS10
            rec = {"c": cur["code"], "n": None, "part": part}
            raw_name = re.sub(r"\s+", " ", name).strip()
            if heading and (len(raw_name) <= 12 or re.match(r"^[\d,.\s–-]+$", raw_name)):
                rec["n"] = (heading.rstrip(":") + " " + raw_name).strip()
            else:
                rec["n"] = raw_name
            for k, v in zip(cols, tail):
                rec[k] = num(v)
                if v.startswith("("):
                    rec.setdefault("ref", []).append(k)  # довідково (у складі ЗВВ)
            rows.append(rec)
        else:
            issues.append({"code": cur["code"], "text": " ".join(toks)[:160]})
        cur = None

    for ln in lines:
        s = ln.strip()
        if not s:
            continue
        if re.match(r"^Частина\s+ІІ", s):
            finish(); part = "II"; continue
        if re.fullmatch(r"1\s+2\s+3(\s+\d+)+", s):
            finish()
            ncols = int(s.split()[-1]) - 2
            continue
        if re.fullmatch(r"\d{1,3}", s):
            continue
        m = CODE.match(ln)
        if m:
            finish()
            cur = {"code": m.group(1), "parts": [m.group(2)]}
            continue
        if re.match(r"^Розділ\s+\d+", s):
            finish(); heading = ""; continue
        if cur is not None:
            toks = [x for x in " ".join(cur["parts"]).split() if x != "*"]
            complete = len(toks) >= ncols and all(VAL.match(x) for x in toks[-ncols:])
            if complete:
                # значення вже є — далі заголовок наступної групи
                finish()
                heading = re.sub(r"\s+", " ", s)
                continue
            cur["parts"].append(s)
            continue
        if len(ln) - len(ln.lstrip()) > 6:
            s2 = re.sub(r"\s+", " ", s)
            if heading and not heading.endswith(":"):
                heading = heading + " " + s2   # продовження заголовка
            elif re.match(r"^[А-ЯІЇЄҐA-Z]", s):
                heading = s2
            continue
    finish()
    json.dump({"src": "КНУ РКНЕМ (наказ Мінрегіону від 15.06.2021 № 156)", "machines": rows, "issues": issues},
              open(dst, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print("машин:", len(rows), "проблем:", len(issues))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
