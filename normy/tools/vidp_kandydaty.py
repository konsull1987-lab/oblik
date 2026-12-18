"""Кандидати норм для робіт прайсу «Обліку» (допоміжний інструмент для складання normy/vidpovidnosti.json).
python3 vidp_kandydaty.py price.json out.json"""
import json, re, math, sys, os, collections
D = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = json.load(open(f'{D}/poshuk.json'))
CAT_ZB = {
 'Земляні роботи': ['РЕКНб-1', 'РЕКНр-1'], 'Фундамент і бетон': ['РЕКНб-6', 'РЕКНр-2', 'РЕКНб-8'], 'Кладка': ['РЕКНб-8', 'РЕКНр-3'],
 'Покрівля': ['РЕКНб-12', 'РЕКНб-10', 'РЕКНр-8'], 'Фасад і утеплення': ['РЕКНб-15', 'РЕКНб-26', 'РЕКНр-11', 'РЕКНр-19'],
 'Огорожі та благоустрій': ['РЕКНб-47', 'РЕКНб-27', 'РЕКНр-18', 'РЕКНб-9', 'РЕКНб-6'], 'Сходи': ['РЕКНб-9', 'РЕКНб-6', 'РЕКНр-9'],
 'Зварювальні роботи': ['РЕКНб-9'], 'Навіси, тераси, гаражі': ['РЕКНб-9', 'РЕКНб-10', 'РЕКНб-12'],
 'Звукоізоляція': ['РЕКНб-10', 'РЕКНб-15', 'РЕКНб-26'], 'Гідроізоляція': ['РЕКНб-11', 'РЕКНб-15', 'РЕКНр-19', 'РЕКНб-8'],
 'Штукатурка і шпаклівка': ['РЕКНб-15', 'РЕКНр-11', 'РЕКНр-12'], 'Підготовчі та інше': ['РЕКНб-15', 'РЕКНр-20', 'РЕКНб-46', 'РЕКНр-12'],
 'Вивіз сміття та такелаж': ['РЕКНр-20', 'РЕКНб-46', 'РЕКНб-1'], 'Вікна і двері': ['РЕКНб-10', 'РЕКНр-6'], 'Малярні роботи': ['РЕКНб-15', 'РЕКНр-12'],
 'Шпалери та декор': ['РЕКНб-15', 'РЕКНр-13'], 'Гіпсокартон': ['РЕКНб-10', 'РЕКНб-15'], 'Плиткові роботи': ['РЕКНб-15', 'РЕКНб-11', 'РЕКНр-13', 'РЕКНр-7'],
 'Стяжка і підлога': ['РЕКНб-11', 'РЕКНр-7'], 'Електромонтаж': ['РЕКНб-21', 'РЕКНр-17'], 'Сантехніка і опалення': ['РЕКНб-16', 'РЕКНб-17', 'РЕКНб-18', 'РЕКНр-15'],
 'Вентиляція і кондиціонування': ['РЕКНб-20'], 'Демонтаж': ['РЕКНр-%d' % i for i in range(1, 21)] + ['РЕКНб-46'], 'Транспортні послуги': [],
 'Інші роботи': ['РЕКНб-%d' % i for i in (6, 8, 9, 10, 11, 12, 15, 46)] + ['РЕКНр-20']}
STOP = set('для та з із на в у по при без від до або під над все всі вся до монтаж влаштування улаштування встановлення установлення робіт роботи шт м2 м3 комплекс'.split())
def toks(s):
    s = (s or '').lower().replace('ґ', 'г').replace('’', "'")
    return [w[:5] for w in re.findall(r"[а-яіїєa-z']+", s) if len(w) >= 3 and w not in STOP]
idx = collections.defaultdict(list); NT = []
for i, (c, z, n, u) in enumerate(P):
    t = set(toks(n)); NT.append(t)
    for w in t: idx[(z, w)].append(i)
DF = collections.Counter(w for t in NT for w in t)
def base_unit(u):
    u = (u or '').replace(' ', '').replace('мЗ', 'м3').lower()
    m = re.match(r'^(\d+)?(.*)$', u); mul = int(m.group(1)) if m.group(1) else 1; b = m.group(2)
    b = {'м²': 'м2', 'м³': 'м3', 'м.п.': 'м', 'п.м': 'м', 'м.п': 'м', 'пог.м': 'м'}.get(b, b)
    return mul, b
def cands(w, k=4):
    t = toks(w['name']); zbs = CAT_ZB.get(w['cat'], [])
    if not t or not zbs: return []
    sc = collections.Counter()
    for z in zbs:
        for x in set(t):
            for i in idx.get((z, x), ()): sc[i] += 1 / math.log(2 + DF[x])
    wm, wu = base_unit(w['unit'])
    out = []
    for i, s in sc.most_common(40):
        c, z, n, u = P[i]; nm, nu = base_unit(u)
        s2 = s / sum(1 / math.log(2 + DF.get(x, 1)) for x in set(t)) + (0.15 if nu == wu else 0) + (0.05 if z.startswith('РЕКНб') else 0)
        out.append((round(s2, 3), z, c, n, u, (1 / nm) if nu == wu else None))
    out.sort(key=lambda x: -x[0])
    return out[:k]
if __name__ == '__main__':
    W = json.load(open(sys.argv[1])); res = []
    for w in W: res.append({'w': w, 'c': cands(w)})
    json.dump(res, open(sys.argv[2], 'w'), ensure_ascii=False)
    print(len(res), sum(1 for r in res if r['c'] and r['c'][0][0] >= .6))
