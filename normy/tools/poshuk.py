"""Пошук норм за словами: python3 poshuk.py "штукатурення цементно-вапн стін" [--zb РЕКНб-15] [-n 15]
Збіг — усі слова (за початком слова, без регістру). Друкує збірник, шифр, назву, одиницю."""
import json, sys, os, re
D = os.path.dirname(os.path.abspath(__file__)) + '/..'
a = [x for x in sys.argv[1:]]
zb = None; n = 15
if '--zb' in a: i = a.index('--zb'); zb = a[i + 1]; del a[i:i + 2]
if '-n' in a: i = a.index('-n'); n = int(a[i + 1]); del a[i:i + 2]
q = ' '.join(a).lower().replace('ґ', 'г')
ws = [w[:6] for w in re.findall(r"[\w'’-]+", q)]
P = json.load(open(f'{D}/poshuk.json'))
k = 0
for c, z, name, unit in P:
    if zb and z != zb: continue
    t = name.lower().replace('ґ', 'г')
    if all(w in t for w in ws):
        print(f'{z:10} {c:12} {name[:150]} | {unit}'); k += 1
        if k >= n: break
if not k: print('нічого не знайдено — спробуйте коротші основи слів')
