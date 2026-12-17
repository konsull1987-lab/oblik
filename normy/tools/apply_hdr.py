#!/usr/bin/env python3
"""Уточнює назви норм РЕКНр за шапками з PDF (hdr/<b>.json).

Назва з PDF точна, але інколи губить верхні рівні шапки (коли в таблиці немає ліній).
Назва з тексту має всі рівні, але інколи захоплює слова сусідньої колонки.
Правило: беремо текстову, якщо вона містить усі слова з PDF і її «зайві» слова
не належать сусіднім колонкам; інакше — з PDF.
"""
import json, glob, os, re, sys
from collections import defaultdict
sys.path.insert(0, os.path.dirname(__file__))
from parse2 import clean_name


def fmt(parts):
    out = ""
    for p in parts:
        p = clean_name(p)
        if not out:
            out = p
        elif re.search(r"\d%?$", out) and re.match(r"[A-Za-zА-Яа-яІіЇїЄєҐґ]", p):
            out += ", " + p
        else:
            out += " " + p
    return out


def words(s):
    return set(w.lower().strip(",.;:") for w in s.split() if w.strip(",.;:"))


for f in sorted(glob.glob('out/r_*.json')):
    b = os.path.basename(f)[:-5]
    h = 'hdr/%s.json' % b
    if not os.path.exists(h):
        continue
    hd = json.load(open(h)); d = json.load(open(f))
    tbl_of = {n['code']: n.get('tbl') for n in d['norms']}
    bygroup = defaultdict(set)
    for c, parts in hd.items():
        bygroup[tbl_of.get(c)] |= words(" ".join(parts))
    used = {"pdf": 0, "text": 0}
    for n in d['norms']:
        if n['code'] not in hd:
            continue
        pdfname = fmt(hd[n['code']])
        gn = n['gname']
        textname = n['name'][len(gn) + 2:] if gn and n['name'].startswith(gn + ": ") else n['name']
        pw, tw = words(pdfname), words(textname)
        own = pw
        others = bygroup[tbl_of.get(n['code'])] - own
        extra = tw - pw
        if pw <= tw and len(tw) > len(pw) and not (extra & others):
            used["text"] += 1
            continue
        n['name'] = (gn + ": " + pdfname) if gn else pdfname
        used["pdf"] += 1
    json.dump(d, open(f, 'w'), ensure_ascii=False, indent=0)
    print(b, used)
