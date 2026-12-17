#!/usr/bin/env python3
"""Точні назви колонок (норм) з шапок таблиць PDF через геометрію клітинок (pdfplumber).

Використання: header_names_pdf.py <pdf> <prefix> <out.json>
Результат: {"<шифр>": ["рівень 1", "рівень 2", ...]}
"""
import json
import re
import sys

import pdfplumber


def main(pdf_path, prefix, out_path):
    code_re = re.compile(r"%s-\d+-\d+" % re.escape(prefix))
    res = {}
    with pdfplumber.open(pdf_path) as pdf:
        for page in pdf.pages:
            txt = page.extract_text() or ""
            if not code_re.search(txt):
                continue
            try:
                tables = page.find_tables()
            except Exception:
                continue
            for tb in tables:
                try:
                    words = page.crop(tb.bbox).extract_words()
                except Exception:
                    continue
                codes = [w for w in words if code_re.fullmatch(w["text"])]
                if not codes:
                    continue
                top_codes = min(c["top"] for c in codes)
                for c in codes:
                    if c["top"] > top_codes + 3:
                        continue  # шифри лише з рядка шапки
                    x = (c["x0"] + c["x1"]) / 2
                    hdr = [b for b in tb.cells if b[0] <= x <= b[2] and b[3] <= c["top"] + 1]
                    hdr.sort(key=lambda b: b[1])
                    parts = []
                    for b in hdr:
                        try:
                            t = page.crop(b).extract_text() or ""
                        except Exception:
                            t = ""
                        t = re.sub(r"\s+", " ", t).strip()
                        if t and t not in parts:
                            parts.append(t)
                    if parts and c["text"] not in res:
                        res[c["text"]] = parts
    json.dump(res, open(out_path, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print(pdf_path, "шапок:", len(res))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3])
