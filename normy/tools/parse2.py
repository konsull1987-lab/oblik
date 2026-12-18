#!/usr/bin/env python3
"""Розбір збірників КНУ РЕКН (текст з `pdftotext -layout`) у JSON.

Підтримує два формати:
  A — РЕКНб: перелік норм у групі + «Таблиця N – Група G Норми з a по b»;
  B — РЕКНр (і РЕКНб зб. 27): назви норм у шапці таблиці над шифрами,
      продовження — «Кінець групи …».

Використання: parse2.py <txt> <prefix> <out.json> [--kind b|r]
"""
import json
import re
import sys
from collections import Counter, defaultdict

VAL_RE = re.compile(r"^(\d+(?:[,.]\d+)?|\(\d+(?:[,.]\d+)?\)|\(\d+,\d+|П|–|-|—)$")
UNIT_SET = {
    "люд.год", "маш.год", "т", "кг", "м3", "м2", "м", "шт", "л", "ц", "г", "%",
    "дм2", "дм3", "км", "п.м", "пог.м", "пар", "компл", "кВт.год", "тис.шт",
    "10 шт", "100 шт", "1000 шт", "10 м", "100 м", "1000 м", "10 м2", "100 м2",
    "1000 м2", "10 м3", "100 м3", "100 кг", "10 кг", "1000 кг", "га", "кмп",
    "кВт", "кВА", "мл", "100 пар", "10 пар", "1000 пар", "т.у.п", "100 м3", "1000 м3",
}


def norm_space(s):
    return re.sub(r"\s+", " ", s).strip()


def nu(t):
    """Нормалізує запис одиниці виміру; повертає None, якщо це не одиниця."""
    t = t.strip()
    t = t.replace("м³", "м3").replace("м²", "м2")
    t = re.sub(r"^мЗ\.?$", "м3", t)
    t = re.sub(r"\.+$", "", t)
    t = t.rstrip(",").replace("–", "-").replace("p", "р")
    t = re.sub(r"(люд|маш)([\.\-_]*)го$", r"\1.год", t)
    if re.fullmatch(r"люд[\.\-_]*\s*[\.\-_]?(год)?", t):
        return "люд.год"
    if re.fullmatch(r"маш[\.\-_]*\s*[\.\-_]?(год|од)?", t):
        return "маш.год"
    t = t.replace("комплект", "компл").replace("комлект", "компл")
    m = re.fullmatch(r"(10|100|1000)\s*(шт|м2|м3|м|кг|пар)", t)
    if m:
        t = m.group(1) + " " + m.group(2)
    if t in ("кВт·год", "кВт-год"):
        t = "кВт.год"
    return t if t in UNIT_SET else None


def clean_name(s):
    s = norm_space(s)
    # перенос слова: «конвек- торів» → «конвекторів», але «цементно- вапняний» → «цементно-вапняний»
    s = re.sub(r"([А-Яа-яІіЇїЄєҐґ'’]+)- ([а-яіїєґ'’]+)",
               lambda m: m.group(1) + ("-" if (len(m.group(1)) >= 5 and m.group(1).endswith("о") and
                                              re.fullmatch(r".{3,}(ий|ій|а|е|і|ого|ому|им|их|ої|ою|ий,|а,)", m.group(2)))
                                       else "") + m.group(2), s)
    s = re.sub(r"\s+[З23]$", "", s)  # залишок верхнього індексу м²/м³
    return s


def tokens(line):
    out = []
    for m in re.finditer(r"\S+", line):
        out.append([m.start(), m.end(), m.group(0)])
    # «1, 85» → «1,85»
    i = 0
    while i < len(out) - 1:
        a, b = out[i], out[i + 1]
        if re.fullmatch(r"\d+,", a[2]) and re.fullmatch(r"\d+\)?", b[2]) and b[0] - a[1] <= 1:
            out[i] = [a[0], b[1], a[2] + b[2]]
            del out[i + 1]
            continue
        i += 1
    return out


class RowParser:
    def __init__(self, issues):
        self.issues = issues

    def scan(self, toks, code, n, centers=None):
        cand = []
        k = 0
        while k < len(toks):
            if not VAL_RE.match(toks[k][2]):
                k += 1
                continue
            s = k
            while k < len(toks) and VAL_RE.match(toks[k][2]):
                k += 1
            e = k
            unit, uidx = None, []
            if s >= 1:
                u1 = nu(toks[s - 1][2])
                u2 = nu(toks[s - 2][2] + " " + toks[s - 1][2]) if s >= 2 else None
                u2b = nu(toks[s - 2][2] + toks[s - 1][2]) if s >= 2 else None
                if u2 and toks[s - 2][2] in ("10", "100", "1000"):
                    unit, uidx = u2, [s - 2, s - 1]
                elif u2b and re.fullmatch(r"(10|100|1000)", toks[s - 2][2]):
                    unit, uidx = u2b, [s - 2, s - 1]
                elif u1:
                    unit, uidx = u1, [s - 1]
            run_len = e - s
            sup_pos = bool(centers) and len(centers) == n and run_len <= n and \
                (toks[s][0] + toks[s][1]) / 2 < centers[0] - 3 and toks[s][0] - toks[s - 1][1] <= 8 if s >= 1 else False
            if unit in ("м", "10 м", "100 м", "1000 м") and toks[s][2] in ("2", "3") and (run_len >= n + 1 or sup_pos):
                unit = unit + toks[s][2]
                uidx = uidx + [s]
                s += 1
                run_len -= 1
            if unit is None and code == "2":
                unit = ""
            if unit is None and code in ("1", "3") and run_len == n and s >= 1 and not VAL_RE.match(toks[s - 1][2]):
                unit = "люд.год"  # одиницю пропущено в самому збірнику
            if unit is not None and run_len > 0:
                score = 0 if run_len == n else (1 if run_len > n else 2)
                cand.append((score, -run_len, s, e, unit, uidx))
        return cand

    def parse(self, code, parts, centers, sup, n):
        """parts — список (рядок, позиція_початку_назви). Повертає (name, unit, vals) або None."""
        tok_parts = []
        for line, skip_to in parts:
            tok_parts.append([t + [len(tok_parts)] for t in tokens(line) if t[0] >= skip_to])
        best = None
        for pi, toks in enumerate(tok_parts):
            for c in self.scan(toks, code, n, centers):
                c2 = (c[0], c[1], pi) + c[2:]
                # за рівності: раніший рядок блоку, а в межах рядка — пізніший запуск значень
                if best is None or (c2[0], c2[1], pi, -c2[3]) < (best[0], best[1], best[2], -best[3]):
                    best = c2
        flat = [t for tp in tok_parts for t in tp]
        if (best is None or best[0] > 0) and len(tok_parts) > 1:
            for c in self.scan(flat, code, n, centers):
                c2 = (c[0], c[1], -1) + c[2:]
                if best is None or c2[:2] < best[:2]:
                    best = c2
        forced = False
        if best is None:
            # одиниця всередині назви (перенос рядка)
            k = len(flat)
            while k > 0 and VAL_RE.match(flat[k - 1][2]):
                k -= 1
            run_len = len(flat) - k
            if run_len > n:
                k = len(flat) - n
                run_len = n
            if 0 < run_len and (run_len == n or (run_len < n and centers and len(centers) == n)):
                for j in range(k - 1, -1, -1):
                    u = nu(flat[j][2])
                    if u and u not in ("%",):
                        best = (9, 0, -1, k, len(flat), u, [j])
                        forced = True
                        self.issues.append({"type": "unit_inside", "code": code,
                                            "line": " ".join(x[2] for x in flat)[:160]})
                        break
        if best is None:
            # одиниця окремим рядком (під значеннями): «… вантажопід- 0,01 0,01 / йомність 0,5 т маш.год»
            lone = None
            for tp in tok_parts:
                if tp and nu(tp[-1][2]) in ("маш.год", "люд.год"):
                    lone = tp[-1]
            if lone is not None:
                k = 0
                while k < len(flat):
                    if VAL_RE.match(flat[k][2]):
                        s0 = k
                        while k < len(flat) and VAL_RE.match(flat[k][2]):
                            k += 1
                        if k - s0 == n:
                            ui = flat.index(lone)
                            best = (9, 0, -1, s0, k, nu(lone[2]), [ui])
                            self.issues.append({"type": "unit_below", "code": code})
                            break
                    else:
                        k += 1
        if best is None:
            return None
        score, _, pi, s, e, unit, uidx = best
        toks = flat if pi == -1 else tok_parts[pi]
        run = toks[s:e]
        vals = [None] * n
        if len(run) == n:
            vals = [t[2] for t in run]
        elif len(run) > n:
            if centers and len(centers) == n:
                pick = []
                for c in centers:
                    tbest = min(run, key=lambda x: abs((x[0] + x[1]) / 2 - c))
                    pick.append(tbest)
                if len({id(x) for x in pick}) == n and all(abs((x[0] + x[1]) / 2 - c) < 9 for x, c in zip(pick, centers)):
                    run = pick
                else:
                    pick = None
            else:
                pick = None
            if pick is None:
                after = toks[e] if e < len(toks) else None
                run = run[:n] if after is not None and not VAL_RE.match(after[2]) else run[-n:]
                self.issues.append({"type": "extra_values", "code": code, "line": " ".join(x[2] for x in toks)[:160]})
            vals = [t[2] for t in run]
        else:
            if not centers or len(centers) != n:
                self.issues.append({"type": "few_values_nopos", "code": code, "line": " ".join(x[2] for x in toks)[:160]})
                return None
            used = set()
            for t in run:
                c = (t[0] + t[1]) / 2
                j = min(range(n), key=lambda q: abs(centers[q] - c))
                if j in used:
                    self.issues.append({"type": "pos_collision", "code": code, "line": " ".join(x[2] for x in toks)[:160]})
                    return None
                used.add(j)
                vals[j] = t[2]
        drop = {id(x) for x in run} | {id(toks[j]) for j in uidx}
        name_words = []
        for qi, tp in enumerate(tok_parts):
            words = [t[2] for t in tp if id(t) not in drop and not re.fullmatch(r"год\.*,?", t[2])]
            txt = " ".join(words)
            letters = re.sub(r"[^A-Za-zА-Яа-яІіЇїЄєҐґ]", "", txt)
            if qi > 0 and len(letters) > 4 and letters.upper() == letters:
                continue
            name_words.append(txt)
        name = clean_name(" ".join(name_words))
        if unit in ("м", "10 м", "100 м") and sup in ("2", "3"):
            unit = unit + sup
        return name, unit, vals


SECTION_MACH = ("Машинитамеханізми", "Машиниімеханізми", "Машини", "механізми", "Машинитамеханізми:")


def section_of(s):
    c = re.sub(r"\s+", "", s)
    if c.startswith("Машинита") or c.startswith("Машиниі") or c == "механізми" or c == "Машини":
        return "mach"
    if c.startswith("Матеріали"):
        return "mat"
    if c.startswith("Устаткування"):
        return "eq"
    return None


def phrases(line, min_gap=2):
    out = []
    for m in re.finditer(r"\S+(?: \S+)*", line):
        out.append((m.start(), m.end(), m.group(0)))
    return out


MODE_M = False


def parse(txt, prefix, kind):
    lines = txt.split("\n")
    P = re.escape(prefix)
    code_re = re.compile(r"^\s*(%s-\d+-\d+)\s+(.*)$" % P)
    table_re = re.compile(r"Табли(?:ця|ца)\s+\d+\s*[–-]\s*Група\s+(\d+)\s+[Нн]орм[аи]\s+(?:з\s+)?(\d+)(?:\s+(?:по|-|–)\s+(\d+))?")
    group_re = re.compile(r"^\s*Група\s+(\d+)\.?(?:\s+(.*))?$")
    res_code_re = re.compile(r"^(\s*)(\d{1,4}-\d{1,5}(?:-[\dУ]+)?|\d{3,4}-(?=\s)|[1-9]\d?(?=\s)|[Зз]а\s+про[єе]ктом|[Зз]а)\s+(.*)$")
    hcode_re = re.compile(r"%s-\d+-\d+" % P)
    _colnum = re.compile(r"^\s{0,10}1\s+2\s+3(\s+\d+)*\s*$")

    class _C:
        @staticmethod
        def match(l):
            if kind == "A":
                return re.match(r"^\s*1\s+2\s+3(\s+\d+)*\s*$", l)
            if not _colnum.match(l):
                return None
            nums = [int(x) for x in l.split()]
            rest = nums[3:]
            bad = sum(1 for a, b in zip(rest, rest[1:]) if b != a + 1)
            ok = bad <= 1 and (not rest or rest[0] > 3)
            return ok or None
    colnum_re = _C()

    norms = {}
    groups = {}
    issues = []
    rp = RowParser(issues)

    st = {
        "mode": None, "group": None, "heading": "", "run": [], "last": None,
        "skip": None, "codes": [], "centers": [], "rows": [], "sup": "",
        "sec": "", "code_col": 6, "hdr_block": [],
    }

    def add_res(codes, code, name, unit, vals, sec):
        for nc, v in zip(codes, vals):
            if v is None or v in ("–", "-", "—"):
                continue
            nr = norms.setdefault(nc, {"code": nc, "_raw": "", "res": []})
            item = {"c": code, "n": name, "u": unit, "sec": sec}
            if v == "П":
                item["q"] = None
                item["proj"] = True
            else:
                item["q"] = float(v.strip("()").replace(",", "."))
                if v.startswith("("):
                    item["excl"] = True
            nr["res"].append(item)

    def flush_rows():
        for blk in st["rows"]:
            n = len(st["codes"])
            if not n:
                continue
            r = rp.parse(blk["code"], blk["parts"], st["centers"], blk["sup"], n)
            if r is None:
                issues.append({"type": "no_values", "codes": st["codes"][:2], "code": blk["code"],
                               "text": norm_space(" ".join(p[0] for p in blk["parts"]))[:200]})
                continue
            name, unit, vals = r
            add_res(st["codes"], blk["code"], name, unit, vals, blk["sec"])
        st["rows"] = []

    def flush_run():
        run = st["run"]
        if not run:
            return
        text = norm_space(" ".join(run))
        st["run"] = []
        last = st["last"]
        if last and not text.endswith(":") and len(norms[last]["_raw"]) >= 45:
            norms[last]["_raw"] += " " + text
            return
        st["heading"] = text

    def start_table(codes, centers):
        flush_rows()
        st["mode"] = "table"
        st["codes"] = codes
        st["centers"] = centers
        st["sec"] = ""
        st["sup"] = ""
        st["code_col"] = 6

    part_re = re.compile(r"(%s-\d+-)(?=\s|$)" % P)

    def codes_with_centers(k0, k1):
        codes, centers = [], []
        for k in range(k0, k1):
            for m in hcode_re.finditer(lines[k]):
                codes.append(m.group(0))
                centers.append((m.start() + m.end()) / 2)
            # шифр розірвано на два рядки: «27-22-» / «1»
            parts = list(part_re.finditer(lines[k]))
            if parts and k + 1 < len(lines):
                for kk in range(k + 1, min(k + 3, k1 + 1, len(lines))):
                    nums = [(m.start(), m.end(), m.group(0)) for m in re.finditer(r"\d+", lines[kk])]
                    got = 0
                    for pm in parts:
                        for a0, a1, num in nums:
                            if a0 <= pm.end() + 2 and a1 >= pm.start() - 2:
                                codes.append(pm.group(1) + num)
                                centers.append((pm.start() + pm.end()) / 2)
                                got += 1
                                break
                    if got:
                        break
        if codes:
            pairs = sorted(zip(centers, codes))
            # однакові шифри з повторної шапки лишаємо як є (їх прибирають далі)
            centers = [p[0] for p in pairs]
            codes = [p[1] for p in pairs]
        return codes, centers

    def header_names(block, codes, centers, left):
        """Формат B: назви колонок з багаторівневої шапки."""
        names = [[] for _ in codes]
        for ln in block:
            ph = [p for p in phrases(ln) if p[1] > left and not hcode_re.search(p[2])]
            ph = [p for p in ph if not re.fullmatch(r"(Шифр|ресурсу|Одиниця|виміру|Найменування ресурсу|Найменування|Одиниця виміру|ресурсу виміру)", p[2])]
            if not ph:
                continue
            srt = sorted(centers)
            gaps = [b - a for a, b in zip(srt, srt[1:]) if b - a > 0]
            sp = sorted(gaps)[len(gaps) // 2] if gaps else 1e9
            for j, c in enumerate(centers):
                best = None
                for q, p in enumerate(ph):
                    lo = (ph[q - 1][1] + p[0]) / 2 if q > 0 else -1e9
                    hi = (p[1] + ph[q + 1][0]) / 2 if q + 1 < len(ph) else 1e9
                    if lo <= c <= hi:
                        dist = 0 if p[0] <= c <= p[1] else min(abs(c - p[0]), abs(c - p[1]))
                        mid = (min(centers) + max(centers)) / 2
                        wide = len(ph) == 1 and (abs((p[0] + p[1]) / 2 - mid) <= sp * 0.4 or
                                                 (p[1] - p[0]) >= (max(centers) - min(centers)) / 2)
                        if wide or dist <= sp * 0.6:
                            best = p
                        break
                if best:
                    names[j].append(best[2])
        return [norm_space(" ".join(x)) for x in names]

    i = 0
    N = len(lines)
    while i < N:
        ln = lines[i]
        s = ln.strip()
        i += 1
        if not s:
            if st["skip"] == "vym":
                st["skip"] = None
            continue
        if re.fullmatch(r"(ЗМІСТ|Зміст)", s) and i > N * 0.7:
            break
        if st["mode"] == "table" and st["rows"] and st["rows"][-1]["code"].endswith("-") \
                and re.fullmatch(r"\d{2,6}(-\d+)?", s) and len(ln) - len(ln.lstrip()) <= st["code_col"] + 2:
            st["rows"][-1]["code"] += s
            continue
        if s in ("КОШТОРИСНІ НОРМИ",) or re.fullmatch(r"\d{1,3}", s) and st["mode"] != "table":
            continue
        if re.fullmatch(r"\d{2,3}", s):
            continue

        # ---------- формат A: заголовок таблиці ----------
        m = table_re.search(s) if kind == "A" else None
        if m and s.startswith("Табли"):
            if st["mode"] == "group":
                flush_run()
            g = m.group(1)
            a = int(m.group(2)); b = int(m.group(3) or m.group(2))
            title = ["%s-%s-%d" % (prefix, g, k) for k in range(a, b + 1)]
            k1 = i
            while k1 < min(i + 9, N) and not colnum_re.match(lines[k1]):
                k1 += 1
            hdr, cen = codes_with_centers(i, k1)
            if len(set(hdr)) < len(hdr) and len(hdr) != len(title):
                last = {}
                for c, x in zip(hdr, cen):
                    last[c] = x
                hdr = list(dict.fromkeys(hdr))
                cen = [last[c] for c in hdr]
            ok = hdr and len(set(hdr)) == len(hdr) and len({c.split("-")[1] for c in hdr}) == 1 \
                and len(hdr) >= len(title)
            if ok:
                codes = hdr
            elif len(title) == len(hdr):
                codes = title
                issues.append({"type": "fixed_header", "hdr": hdr, "used": title})
            else:
                # шифри в шапці розірвані/неповні — беремо з назви таблиці, центри — з рядка номерів колонок
                codes = title
                cen = []
                if k1 < N and colnum_re.match(lines[k1]):
                    nums = [(m.start() + m.end()) / 2 for m in re.finditer(r"\d+", lines[k1])][3:]
                    if len(nums) == len(title):
                        cen = nums
                issues.append({"type": "header_mismatch", "hdr": hdr, "title": title})
            start_table(codes, cen if len(cen) == len(codes) else [])
            st["group"] = codes[0].split("-")[1] if codes else g
            st["title_at"] = i
            continue

        # формат A без «Таблиця …»: шапка «Шифр … » з шифрами норм
        if kind == "A" and re.match(r"^(Шифр|Найменування ресурсу)", s) and i - st.get("title_at", -99) > 4:
            k1 = i - 1
            while k1 < min(i + 8, N) and not colnum_re.match(lines[k1]):
                k1 += 1
            if k1 < N and colnum_re.match(lines[k1]):
                hdr, cen = codes_with_centers(i - 1, k1)
                if hdr and len(set(hdr)) < len(hdr):
                    last = {}
                    for c, x in zip(hdr, cen):
                        last[c] = x
                    hdr = list(dict.fromkeys(hdr))
                    cen = [last[c] for c in hdr]
                if hdr and (st["mode"] != "table" or not (set(hdr) & set(st["codes"]))):
                    if st["mode"] == "group":
                        flush_run()
                    start_table(hdr, cen)
                    st["title_at"] = i
                    i = k1
                    continue

        # ---------- група ----------
        mg = group_re.match(ln)
        if mg and not s.startswith("Групи"):
            if st["mode"] == "group":
                flush_run()
            flush_rows()
            g = mg.group(1)
            gname = norm_space(mg.group(2) or "")
            if not gname:
                for k in range(i - 2, max(i - 5, 0), -1):
                    if lines[k].strip():
                        gname = norm_space(lines[k])
                        break
            st.update(mode="group", group=g, heading="", run=[], last=None, skip="gname", hdr_block=[])
            groups[g] = {"name": gname, "vym": "", "sklad": ""}
            continue

        # ---------- формат B: продовження групи ----------
        if kind == "B" and re.match(r"^(Кінець|Продовження)\s+групи", s):
            flush_rows()
            st.update(mode="group", skip=None, hdr_block=[])
            continue

        if st["mode"] == "group":
            g = st["group"]
            if s.startswith("Склад робіт") or s.startswith("Склад робiт"):
                st["skip"] = "sklad"
                groups[g]["sklad"] = norm_space(s.split(":", 1)[1] if ":" in s else s)
                continue
            if re.match(r"^(Вимірник|ВИМІРНИК|Вимiрник)", s):
                st["skip"] = "vym"
                groups[g]["vym"] = norm_space(s.split(":", 1)[1] if ":" in s else s)
                continue
            cont = bool(re.match(r"[a-zа-яіїєґ0-9(«\[]", s))
            if kind == "A":
                mc = code_re.match(ln)
                if mc:
                    st["skip"] = None
                    flush_run()
                    code = mc.group(1)
                    if code.split("-")[1] != g:
                        fixed = "%s-%s-%s" % (prefix, g, code.split("-")[2])
                        issues.append({"type": "fixed_code_typo", "code": code, "fixed": fixed})
                        code = fixed
                    st["last"] = code
                    nr = norms.setdefault(code, {"code": code, "_raw": "", "res": []})
                    nr["_raw"] = norm_space(mc.group(2))
                    nr["_head"] = st["heading"]
                    nr["group"] = g
                    continue
                if st["skip"] in ("gname", "vym") and not cont:
                    st["skip"] = None
                if st["skip"] == "gname":
                    groups[g]["name"] += " " + s
                    continue
                if st["skip"] == "sklad" and MODE_M and re.match(r"[А-ЯІЇЄҐ]", s) \
                        and groups[g]["sklad"].rstrip().endswith((".", ";")) \
                        and not re.search(r"(^|\s)\d{1,2}\.\s*$", groups[g]["sklad"]):
                    st["skip"] = None  # РЕКНму: після складу робіт іде шапка норм
                if st["skip"] == "sklad":
                    groups[g]["sklad"] += " " + s
                    continue
                if st["skip"] == "vym":
                    groups[g]["vym"] += " " + s
                    continue
                st["run"].append(s)
                continue
            # формат B: збираємо шапку до рядка номерів колонок
            if st["skip"] == "gname" and cont and not hcode_re.search(s) and len(ln) - len(ln.lstrip()) > 8 \
                    and not re.search(r"\s{3,}", s):
                groups[g]["name"] += " " + s
                continue
            if st["skip"] == "sklad" and not re.search(r"\s{4,}", s):
                groups[g]["sklad"] += " " + s
                continue
            if colnum_re.match(ln) and st["hdr_block"]:
                block = st["hdr_block"]
                idx = [k for k, l in enumerate(block) if hcode_re.search(l)]
                if not idx:
                    issues.append({"type": "B_no_codes", "group": g, "block": " | ".join(norm_space(x) for x in block)[:200]})
                    st["hdr_block"] = []
                    continue
                codes, centers = [], []
                for k in idx:
                    for mm in hcode_re.finditer(block[k]):
                        codes.append(mm.group(0))
                        centers.append((mm.start() + mm.end()) / 2)
                # ліва межа — кінець колонки «Одиниця виміру»
                left = 0
                for l in block:
                    for mm in re.finditer(r"Одиниця|виміру", l):
                        left = max(left, mm.end())
                if not left:
                    left = min(centers) - 12
                names = header_names([l for k, l in enumerate(block) if k not in idx], codes, centers, left)
                st["tbl"] = st.get("tbl", 0) + 1
                for c, nm in zip(codes, names):
                    nr = norms.setdefault(c, {"code": c, "_raw": "", "res": []})
                    nr["_raw"] = nm
                    nr["_tbl"] = st["tbl"]
                    nr["group"] = c.split("-")[1]
                nums = [(m.start() + m.end()) / 2 for m in re.finditer(r"\d+", ln)][3:]
                start_table(codes, nums if len(nums) == len(codes) else centers)
                st["code_col"] = len(ln) - len(ln.lstrip()) + 4
                continue
            st["skip"] = None
            st["hdr_block"].append(ln)
            continue

        if st["mode"] == "table":
            if re.match(r"^(Закінчення|Продовження)\s+табл", s):
                continue
            if "Найменування ресурсу" in s or s.startswith("Шифр") or re.fullmatch(r"ресурсу(\s+виміру)?", s):
                continue
            if colnum_re.match(ln):
                st["code_col"] = len(ln) - len(ln.lstrip()) + 4
                nums = [(m.start() + m.end()) / 2 for m in re.finditer(r"\d+", ln)][3:]
                if len(nums) == len(st["codes"]):
                    keep = st["rows"][-1:] if st["rows"] and st["rows"][-1]["code"].endswith("-") else []
                    st["rows"] = st["rows"][:len(st["rows"]) - len(keep)]
                    flush_rows()  # рядки до цієї шапки — за старими позиціями колонок
                    st["rows"] = keep
                    st["centers"] = nums  # номери колонок стоять там само, де значення
                continue
            ind = len(ln) - len(ln.lstrip())
            if re.fullmatch(r"[123]", s) and ind <= st["code_col"] and (s == "1" or st.get("orphan")):
                # шифр рядка окремо, а назва — рядком вище
                parts = []
                o = st.get("orphan")
                if o:
                    if o[1] is not None and st["rows"] and st["rows"][-1]["parts"] and st["rows"][-1]["parts"][-1][0] == o[0]:
                        st["rows"][-1]["parts"].pop()
                    parts.append((o[0], 0))
                parts.append((ln, len(ln)))
                st["rows"].append({"code": s, "parts": parts, "sup": "", "sec": st["sec"]})
                st["orphan"] = None
                continue
            if re.fullmatch(r"[23]", s):
                st["sup"] = s
                continue
            sec = section_of(s)
            if sec and not res_code_re.match(ln):
                st["sec"] = sec
                continue
            if st["rows"] and st["rows"][-1]["code"].endswith("-"):
                mm = re.match(r"^(\s*)(\d{1,6}(?:-\d+)?)(\s|$)", ln)
                if mm and len(mm.group(1)) <= st["code_col"] + 2:
                    st["rows"][-1]["code"] += mm.group(2)
                    st["rows"][-1]["parts"].append((ln, mm.end(2)))
                    continue
            mr = res_code_re.match(ln)
            is_row = mr and len(mr.group(1)) <= st["code_col"]
            if is_row and re.fullmatch(r"[1-9]\d?", mr.group(2)):
                rest = mr.group(3).strip()
                ends_vals = (bool(re.search(r"\s(\(?\d+(?:,\d+)?\)?|—|–|-)\s*$", rest)) or
                             (len(rest.split()) > 1 and nu(rest.split()[-1]) is not None)) and not rest[:1].isdigit()
                if not ends_vals and ((mr.group(2) not in ("1", "2", "3") and not re.match(r"(Витрати|Затрати)", rest))
                                      or not re.match(r"(Витрати|Середн|Затрати)", rest)):
                    is_row = False
                    if not st["rows"] or mr.group(2) not in ("1", "2", "3") or rest[:1].isupper():
                        flush_rows()
                        st["mode"] = None
                        continue
            mh = re.match(r"^(\d+(?:\.\d+)*)\.?\s+([А-ЯІЇЄҐ][а-яіїєґА-ЯІЇЄҐ'’]{2,}.*)$", s)
            is_head = bool(mh) and not is_row and ind <= st["code_col"] + 2 and (
                "." in mh.group(1) or not re.search(r"\d", mh.group(2)))
            if is_head:
                flush_rows()
                st["mode"] = None
                continue
            if is_row and mr.group(2) in ("За", "за"):
                # «за / проектом» на двох рядках
                is_row = True
            if is_row:
                st["orphan"] = None
                code = re.sub(r"^[Зз]а(\s+про[єе]ктом)?$", "За проєктом", mr.group(2))
                st["rows"].append({"code": code, "parts": [(ln, mr.start(3))], "sup": st["sup"], "sec": st["sec"]})
                st["sup"] = ""
                continue
            if st["rows"]:
                st["rows"][-1]["parts"].append((ln, 0))
                st["orphan"] = (ln, len(st["rows"]) - 1) if not re.search(r"\d", s) else None
            else:
                st["orphan"] = (ln, None)
            continue
    flush_rows()

    # одиниці: «м» без індексу → найчастіша одиниця цього ресурсу
    ucount = defaultdict(Counter)
    for nr in norms.values():
        for r in nr["res"]:
            if r["c"] in ("142-10-2", "142-010-2"):
                r["c"] = "142-0010-2"
            ucount[r["c"]][r["u"]] += 1
    for nr in norms.values():
        for r in nr["res"]:
            if r["u"] == "м" and r["c"] != "За проєктом":
                best = ucount[r["c"]].most_common(1)[0][0]
                if best in ("м2", "м3"):
                    r["u"] = best
            if r["c"] == "142-0010-2":
                r["u"] = "м3"

    out = []
    for code, nr in norms.items():
        head = nr.get("_head", "")
        raw = nr.get("_raw", "")
        g = groups.get(code.split("-")[1], {})
        if kind == "A":
            if head:
                h = head[:-1] if head.endswith(":") else head
                name = h + " " + raw if raw else h
            else:
                name = raw
        else:
            gn = g.get("name", "")
            name = (gn + ": " + raw) if raw else gn
        if MODE_M:
            for r in nr["res"]:
                if r["c"] == "27":
                    r["c"] = "1"
        labor = next((r["q"] for r in nr["res"] if r["c"] == "1"), None)
        out.append({
            "code": code,
            "name": clean_name(name),
            "gname": clean_name(g.get("name", "")),
            "group": code.split("-")[1],
            "unit": g.get("vym", ""),
            "tbl": nr.get("_tbl"),
            "labor": labor,
            "grade": next((r["q"] for r in nr["res"] if r["c"] == "2"), None),
            "res": [r for r in nr["res"] if r["c"] not in ("1", "2")],
        })
        if not raw:
            issues.append({"type": "no_name", "code": code})
        if labor is None and not nr["res"]:
            issues.append({"type": "no_resources", "code": code})
    def key(c):
        return [int(x) if x.isdigit() else 0 for x in c["code"].split("-")]
    out.sort(key=key)
    return {"groups": groups, "norms": out, "issues": issues}


if __name__ == "__main__":
    txt = open(sys.argv[1], encoding="utf-8").read()
    _k = sys.argv[sys.argv.index("--kind") + 1] if "--kind" in sys.argv else "A"
    kind = "B" if _k == "B" else "A"
    MODE_M = _k == "M"  # РЕКНму: формат A, праця монтажників має код 27
    data = parse(txt, sys.argv[2], kind)
    json.dump(data, open(sys.argv[3], "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print("груп:", len(data["groups"]), "норм:", len(data["norms"]),
          "рядків:", sum(len(n["res"]) for n in data["norms"]),
          "проблем:", dict(Counter(x["type"] for x in data["issues"])))
