"""КП з «Обліку» → вхідний файл кошторису (для zrobyty.py / oblik_koshtorys).
python3 kp2kosht.py kp.json vhid.json [--fop fops.json] [--client clients.json] [--contract contracts.json] [--site sites.json] [--vat 0|1] [--name "..."]
kp.json — один запис колекції offers (oblik_query), де rows: [{name, qty, unit, price, mat}].
Роботи шукаються в normy/vidpovidnosti.json (точна назва, інакше найближча за словами).
Матеріали КП: якщо підходять до ресурсу норми — їхня ціна замінює каталог (ciny);
інакше — окрема позиція «за ціною КП». Транспортні рядки не переносяться (транспорт уже в цінах матеріалів).
Друкує звіт: що пораховано за нормами, що входить в інші норми, що без норми і потребує рішення."""
import json, re, sys, os, math, collections
T = os.path.dirname(os.path.abspath(__file__)); N = os.path.dirname(T)
def arg(k, d=None):
    return sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
def low(s): return re.sub(r"[ʼ’`']", "'", (s or '').lower().replace('ґ', 'г'))
STOP = set('для та з із на в у по при без від до або під над комплекс робіт роботи шт м2 м3 мп'.split())
SYN = [(r'відкос', 'укос'), (r'фугуванн\w*|фуга\b|фугу', 'затирка'), (r'зашивк\w*|обшивк\w*', 'монтаж'), (r'\bгкл\b', 'гіпсокартон'),
       (r'\bгрунт', 'ґрунт'), (r'шпаклюванн\w*', 'шпаклівка'), (r'укладанн\w*|укладк\w*', 'укладання'), (r'встановленн\w*|установк\w*', 'установка')]
def toks(s):
    s = low(s)
    for a, b in SYN: s = re.sub(a, b, s)
    return [w[:5] for w in re.findall(r"[а-яіїєa-z']+", s) if len(w) >= 3 and w not in STOP]
def ubase(u):
    u = low(u).replace(' ', '').replace('.', '')
    m = re.match(r'^(\d+)?(.*)$', u); mul = int(m.group(1)) if m.group(1) else 1; b = m.group(2)
    b = {'м²': 'м2', 'м³': 'м3', 'мп': 'м', 'пм': 'м', 'погм': 'м', 'щт': 'шт', 'штук': 'шт', 'комплект': 'компл', 'комплекс': 'компл'}.get(b, b)
    return mul, b
CONSUM = r'валик|пензел|ванночк|скотч|рукавиц|ганчір|мішки для сміття|плівка захисна|ніж|леза|диск відрізн|диски|свердл|бур\b'
MSYN = [(r'фарб\w*', 'фарба дисперсія'), (r'шпаклів\w*|шпаклюв\w*', 'шпаклювання'), (r'ґрунт\w*|грунт\w*', 'ґрунтовка'), (r'клей для плитк\w*', 'клей облицювання плиткою'),
        (r'затирк\w*|фуг\w*', 'заповнення швів'), (r'гкл|гіпсокартон\w*', 'плити гіпсокартонні'), (r'профіль cd|профіль ud|профіл\w*', 'профілі металеві'),
        (r'xps|пінополістирол\w*|пінопласт\w*', 'плити теплоізоляційні пінополістирол'), (r'мінват\w*|мінеральн\w* ват\w*', 'плити теплоізоляційні мінераловатні'),
        (r'штукатурк\w*|цпс', 'суміш штукатурна розчин'), (r'наждач\w*', 'папір шліфувальний')]
def mtoks(s):
    s = low(s)
    for a, b in MSYN: s = re.sub(a, b, s)
    return set(w[:4] for w in re.findall(r"[а-яіїєa-z']+", s) if len(w) >= 3 and w not in STOP)
def pack(name, unit):
    """кількість базових одиниць в 1 одиниці КП: (к-сть, одиниця)"""
    n = low(name); u = ubase(unit)[1]
    m = re.search(r'(\d+(?:[,.]\d+)?)\s*(кг|л|м2|м²|м\b|шт)', n)
    if u in ('мішок', 'відро', 'каністра', 'упак', 'уп', 'балон', 'шт', 'рулон') and m:
        b = {'м²': 'м2'}.get(m.group(2), m.group(2)); return float(m.group(1).replace(',', '.')), b
    if u == 'мішок': return 25.0, 'кг'
    if u == 'лист' and re.search(r'гіпсокартон|гкл', n): return 3.0, 'м2'
    if u == 'лист' and re.search(r'пінополістир|xps|пінопласт', n): return 0.72, 'м2'
    return None
def conv(price, u_from, u_to):
    """ціна за u_from → ціна за u_to (або None)"""
    m1, b1 = ubase(u_from); m2, b2 = ubase(u_to)
    p = price / m1
    if b1 == b2: return p * m2
    if b1 == 'кг' and b2 == 'т': return p * 1000 * m2
    if b1 == 'т' and b2 == 'кг': return p / 1000 * m2
    if b1 in ('л', 'кг') and b2 in ('л', 'кг'): return p * m2
    return None

V = json.load(open(f'{N}/vidpovidnosti.json'))['works']
VN = {low(k).strip(): (k, v) for k, v in V.items()}
try:
    for a_, w_ in json.load(open(f'{N}/vidpovidnosti_aliasy.json'))['a'].items():
        if w_ in V: VN[low(a_).strip()] = (w_, V[w_])
except FileNotFoundError: pass
PR = {}
try:
    for w in json.load(open(os.environ.get('PRICE_JSON', f'{N}/tsiny/prais_roboty.json'))): PR[w['name']] = w.get('alt') or ''
except Exception: pass
VT = [(k, v, set(toks(k))) for k, v in V.items()] + [(k, v, set(toks(a))) for k, v in V.items() for a in re.split(r',\s*', PR.get(k, '')) if a]
DF = collections.Counter(w for _, _, t in VT for w in t)
def wsc(a, b):
    if not a or not b: return 0
    W = lambda S: sum(1 / math.log(2 + DF.get(w, 1)) for w in S)
    return W(a & b) / W(a | b)
def find_work(name, unit=''):
    key = low(name).strip()
    if key in VN: return VN[key][0], VN[key][1], 1.0
    tl = toks(name); t = set(tl)
    if not t: return None, None, 0
    ub = ubase(unit)[1]
    def score(x):
        if tl[0] not in x[2]: return 0          # перше слово (дія: демонтаж/монтаж/укладання…) має збігатися
        return wsc(t, x[2]) + (0.1 if ubase(x[1]['unit'])[1] == ub else 0)
    best = max(VT, key=score); sc = score(best)
    return (best[0], best[1], min(sc, 0.99)) if sc >= 0.45 else (None, None, sc)

def main():
    kp = json.load(open(sys.argv[1])); out = sys.argv[2]
    if isinstance(kp, list): kp = kp[0]
    items, ciny, zvit = [], {}, collections.defaultdict(list); ciny_w = {}
    norm_keys = {}
    db = {}
    def dbz(zb):
        if zb not in db: db[zb] = json.load(open(f'{N}/{zb}.json'))
        return db[zb]
    works = [r for r in kp.get('rows', []) if not r.get('mat')]
    mats = [r for r in kp.get('rows', []) if r.get('mat')]
    for r in works:
        q = float(r.get('qty') or 0); s_kp = q * float(r.get('price') or 0)
        nm, v, sc = find_work(r['name'], r.get('unit', ''))
        if not v:
            zvit['не знайдено в словнику'].append(f"{r['name']} — {q:g} {r.get('unit','')}, {s_kp:,.0f} грн у КП"); continue
        tag = '' if sc == 1.0 else f' (≈ «{nm}», схожість {sc:.0%})'
        if v['s'] in ('i',):
            zvit['входить в інші норми'].append(f"{r['name']}{tag}: {v['note']}"); continue
        if v['s'] in ('x', 'k'):
            zvit['без норми — потрібне рішення'].append(f"{r['name']}{tag} — {q:g} {r.get('unit','')}, {s_kp:,.0f} грн у КП: {v['note']}"); continue
        mk, bk = ubase(r.get('unit')), ubase(v['unit'])
        if mk[1] != bk[1]:
            zvit['одиниця КП не збігається з прайсом — уточнити обсяг'].append(f"{r['name']}: у КП «{r.get('unit')}», у прайсі «{v['unit']}»")
            continue
        for x in v['n']:
            items.append({'zb': x['zb'], 'c': x['c'], 'q': round(q * x['f'] * mk[0] / bk[0], 6), 'kp': r['name']})
            d = dbz(x['zb'])
            nn = next(n for n in d['norms'] if n['c'] == x['c'])
            for rr in nn['x']:
                k = rr[0]; rn, ru = d['res'][k]
                if ru in ('люд.год', 'маш.год') or k.split('|')[0] in ('1', '2', '3'): continue
                norm_keys[k] = (rn, ru)
        zvit['за нормами' + (' (аналог)' if v['s'] == 'a' else '')].append(f"{r['name']}{tag} → " + ', '.join(f"{x['zb']} {x['c']}" for x in v['n']) + (f" ({v['note']})" if v['note'] else ''))
    # матеріали КП
    NK = [(k, rn, ru, mtoks(rn)) for k, (rn, ru) in norm_keys.items()]
    for r in mats:
        name = r['name']; q = float(r.get('qty') or 0); p = float(r.get('price') or 0)
        if p <= 0:
            zvit['матеріали без ціни в КП — у кошторисі за нормою'].append(f"{name} — {q:g} {r.get('unit','')}"); continue
        if re.search(r'транспорт|доставк', low(name)):
            zvit['не перенесено'].append(f"{name} ({q*p:,.0f} грн) — транспорт уже в цінах матеріалів (3 % + заготівельно-складські 2 %)"); continue
        if re.search(CONSUM, low(name)):
            zvit['не перенесено'].append(f"{name} ({q*p:,.0f} грн) — малоцінний інструмент і витратне приладдя входять у загальновиробничі витрати"); continue
        t = mtoks(name); best = None; bs = 0
        pk = pack(name, r.get('unit', ''))
        def cp(ru):
            c = conv(p, r.get('unit', ''), ru)
            if c is None and pk: c = conv(p / pk[0], pk[1], ru)
            return c
        for k, rn, ru, rt in NK:
            if not t or not rt: continue
            s = len(t & rt) / len(t)
            if s > bs and cp(ru) is not None: best, bs = (k, rn, ru), s
        if best and bs >= 0.5:
            pu = cp(best[2])
            if best[0] in ciny:  # кілька матеріалів КП на один ресурс — середня ціна з вагою за сумою
                p0, w0 = ciny_w[best[0]]; w1 = q * p
                pu = (p0 * w0 + pu * w1) / (w0 + w1) if (w0 + w1) else pu; ciny_w[best[0]] = (pu, w0 + w1)
            else: ciny_w[best[0]] = (pu, q * p)
            ciny[best[0]] = round(pu, 4)
            zvit['ціни матеріалів з КП'].append(f"{name}: {p:g} грн/{r.get('unit')} → «{best[1][:50]}» {pu:,.2f} грн/{best[2]}")
        else:
            items.append({'mat': name, 'unit': r.get('unit', ''), 'q': q, 'p': p, 'obg': 'Ціна КП'})
            zvit['матеріали окремими позиціями (ціна КП)'].append(f"{name} — {q:g} {r.get('unit','')} × {p:g} грн")
    # шапка
    meta = {'obekt': kp.get('object') or kp.get('title', ''), 'roboty': kp.get('title', ''), 'na_datu': kp.get('date', '')}
    def load(path, idv):
        if not path or not idv: return None
        L = json.load(open(path)); L = L if isinstance(L, list) else [L]
        return next((x for x in L if x.get('id') == idv), None)
    fop = load(arg('--fop'), kp.get('fop'))
    if fop: meta.update(pidryadnyk=fop.get('name', ''), edrpou=fop.get('edrpou', ''), genpidryadnyk=fop.get('name', ''))
    cl = load(arg('--client'), kp.get('client'))
    if cl: meta.update(zamovnyk=cl.get('name', ''))
    if arg('--contract'):
        L = json.load(open(arg('--contract'))); L = L if isinstance(L, list) else [L]
        ct = next((c for c in L if c.get('site') == kp.get('site')), None)
        if ct:
            meta.update(dogovir=ct.get('no', ''), dogovir_data=ct.get('date', ''), adresa=ct.get('addr', ''))
            if not cl and ct.get('client') and arg('--client'):
                cl = load(arg('--client'), ct['client']); meta.update(zamovnyk=(cl or {}).get('name', ''))
    st = load(arg('--site'), kp.get('site'))
    if st: meta.setdefault('adresa', st.get('addr') or st.get('address') or ''); meta['budova'] = st.get('name', meta['obekt'])
    vh = {'name': arg('--name', kp.get('title', 'Кошторис за КП')), 'kp_id': kp.get('id'), 'items': items, 'ciny': ciny, 'meta': meta,
          'zvit': {k: v for k, v in zvit.items()}}
    if arg('--vat') is not None: vh['vat_payer'] = arg('--vat') == '1'
    json.dump(vh, open(out, 'w'), ensure_ascii=False, indent=1)
    kp_works = sum(float(r.get('qty') or 0) * float(r.get('price') or 0) for r in works)
    print(f"Позицій за нормами: {sum(1 for i in items if 'zb' in i)}, матеріалів окремо: {sum(1 for i in items if 'mat' in i)}, цін з КП: {len(ciny)}; роботи в КП: {kp_works:,.0f} грн")
    for k, v in zvit.items():
        print(f'\n## {k} ({len(v)})'); print('\n'.join('  - ' + x for x in v))

if __name__ == '__main__':
    main()
