"""Легкі файли для конектора «Облік» (воркер читає їх з GitHub): tsiny/mashgod_min.json, tsiny/materialy_min.json, poshuk.tsv.
Запускати після зміни params.json, materialy.json або бази норм: python3 tools/build_min.py"""
import json, sys, os
D = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, os.path.join(D, 'tools'))
from tsiny_lib import load_params, mach_cost, MCODE_ALIAS
P = load_params(f'{D}/tsiny/params.json'); R = json.load(open(f'{D}/tsiny/rknem.json'))['machines']
P2 = json.loads(json.dumps(P)); P2['machines']['rent'] = {}
mg = {}
for m in R:
    c = mach_cost(P, m); pp = mach_cost(P2, m)['parts']
    mg[m['c']] = [c['total'], c['zp'], round(sum(pp[k] for k in ('palyvo', 'el', 'povitria', 'mastyla', 'gidr')), 2)]
for a, b in MCODE_ALIAS.items(): mg[a] = mg[b]
json.dump({'date': P['date'], 'm': mg}, open(f'{D}/tsiny/mashgod_min.json', 'w'), ensure_ascii=False, separators=(',', ':'))
M = json.load(open(f'{D}/tsiny/materialy.json'))['m']
json.dump({k: [v['p'], v['q']] for k, v in M.items()}, open(f'{D}/tsiny/materialy_min.json', 'w'), ensure_ascii=False, separators=(',', ':'))
with open(f'{D}/poshuk.tsv', 'w') as f:
    for c, z, n, u in json.load(open(f'{D}/poshuk.json')): f.write(f"{z}\t{c}\t{n.replace(chr(9), ' ')}\t{u}\n")
print('ok', len(mg), len(M))
