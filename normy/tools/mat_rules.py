"""Ціни матеріалів норм за правилами: назва ресурсу норми -> позиція каталогу «Облік» з перерахунком одиниць.
Виклик: python3 mat_rules.py <тека normy> <matcat.json>
Результат дописується в tsiny/materialy.json (ручні записи з q='точно'/'аналог' не перезаписуються)."""
import json, re, sys, glob, os, collections
N = sys.argv[1] if len(sys.argv) > 2 else "."; CAT = json.load(open(sys.argv[2] if len(sys.argv) > 2 else "/home/claude/prices/matcat.json"))
BYN = {c['name']: c for c in CAT}
def C(name):
    it = BYN.get(name)
    if not it: raise KeyError(name)
    return it
def fl(s): return float(s.replace(',', '.'))
def mult(unit):
    m = re.match(r'^\s*(\d+)\s*(.*)$', unit)
    return (int(m.group(1)), m.group(2).strip()) if m else (1, unit.strip())
SRC = 'каталог «Облік», грудень 2026'

# --- допоміжні таблиці ---
REBAR_KG = {6: .222, 8: .395, 10: .617, 12: .888, 14: 1.21, 16: 1.58, 18: 2.0, 20: 2.47, 22: 2.98, 25: 3.85, 28: 4.83, 32: 6.31}
def rebar_price_t(d):
    ds = [k for k in REBAR_KG if f'Арматура {k} мм' in BYN]
    k = min(ds, key=lambda x: abs(x - d))
    it = C(f'Арматура {k} мм'); return it['price'] / REBAR_KG[k] * 1000, f"{it['name']}, м.п. {it['price']}", f"{REBAR_KG[k]} кг/м → за 1 т"
STEEL_KG = 48.0   # грн/кг: середнє з кутників 25–63 мм каталогу (45–58 грн/кг)
CONC = {'В3,5': 'М100', 'В5': 'М100', 'В7,5': 'М100', 'В10': 'М150', 'В12,5': 'М150', 'В15': 'М200', 'В20': 'М250', 'В22,5': 'М300', 'В25': 'М350', 'В30': 'М400', 'В35': 'М450 (W8, F200)'}
MORT = {25: 50, 50: 50, 75: 75, 100: 100, 150: 150, 200: 200}

def rule(name, unit):
    """-> (ціна за базову одиницю, базова одиниця, позиція, перерахунок, якість) або None"""
    n = name.lower()
    k, u = mult(unit)
    def out(p, base, item, conv, q='аналог'):
        return p, base, item, conv, q
    if re.match(r'^вода\b', n): return out(45, 'м3', '—', 'тариф водоканалу для підприємств', 'орієнтовно')
    if 'кисень' in n: return out(55, 'м3', '—', 'заправка балона 6,3 м³ ≈ 350 грн', 'орієнтовно')
    if 'ацетилен' in n: return out(300, 'м3', '—', 'ринкова ціна ацетилену', 'орієнтовно')
    if 'пропан' in n:
        it = C('Газ пропан (балон)'); return out(it['price'] * 2.0, 'м3', f"{it['name']}, кг {it['price']}", '1 м³ газу ≈ 2 кг')
    if n.startswith('електроди') or n.startswith('електрод '):
        it = C('Електроди зварювальні 3 мм'); return out(it['price'], 'кг', f"{it['name']}, кг {it['price']}", 'будь-який діаметр — за ціною 3 мм')
    if n.startswith('дрантя') or 'ганчір' in n:
        return out(105, 'кг', 'Ганчірки / ветош, упак 105', 'упаковка ≈ 1 кг', 'орієнтовно')
    if n.startswith('клоччя') or n.startswith('пакля'):
        return out(150, 'кг', '—', 'ринкова ціна', 'орієнтовно')
    if n.startswith('цвяхи'):
        it = C('Цвяхи оцинковані') if 'оцинк' in n else C('Цвяхи'); return out(it['price'], 'кг', f"{it['name']}, кг {it['price']}", 'за масою')
    if n.startswith('болти') or n.startswith('болт '):
        return out(120, 'кг', 'Болт М10×100 з гайкою, шт 20', '≈ 0,15 кг/шт → ≈ 130 грн/кг', 'орієнтовно')
    if n.startswith('дюбел'):
        if u == 'шт':
            it = C('Дюбель-цвях 6×40 (100 шт)'); return out(it['price'] / 100, 'шт', f"{it['name']}, {it['price']}", '/100')
        return out(150, 'кг', '—', 'дюбелі за масою', 'орієнтовно')
    if n.startswith('шурупи') or n.startswith('гвинти') or n.startswith('саморіз'):
        if u == 'шт':
            it = C('Саморізи для ГКЛ 3,5×25 (1000 шт)'); return out(it['price'] / 1000, 'шт', f"{it['name']}, {it['price']}", '/1000')
        return out(160, 'кг', '—', 'кріплення за масою', 'орієнтовно')
    m = re.search(r'бетон\w*.*?клас\w*\s*(?:бетону\s*)?(В\s?\d+(?:,\d)?)', name)
    if (n.startswith('суміші бетонні') or n.startswith('бетон')) and m:
        cls = m.group(1).replace(' ', ''); mk = CONC.get(cls)
        if mk:
            it = C(f'Бетон товарний {mk}'); return out(it['price'], 'м3', f"{it['name']}, м³ {it['price']}", f'{cls} ≈ {mk}', 'точно')
    if n.startswith('розчин'):
        m = re.search(r'марк\w*\s*М\s?(\d+)', name)
        if m:
            mk = int(m.group(1)); mk = min(MORT, key=lambda x: abs(x - mk)); mk = MORT[mk]
            it = C(f'Розчин кладковий товарний М{mk}'); return out(it['price'], 'м3', f"{it['name']}, м³ {it['price']}", f'марка М{mk}', 'точно')
        if 'цементно-вапн' in n or 'вапн' in n:
            it = C('Розчин кладковий товарний М50'); return out(it['price'], 'м3', f"{it['name']}, м³ {it['price']}", 'вапняний/цементно-вапняний ≈ М50', 'аналог')
        if 'цемент' in n:
            it = C('Розчин товарний М200'); return out(it['price'], 'м3', f"{it['name']}, м³ {it['price']}", 'цементний 1:2–1:3 ≈ М150–М200', 'аналог')
    if n.startswith('портландцемент') or n.startswith('цемент'):
        it = C('Цемент М500') if '500' in n else C('Цемент М400'); return out(it['price'] / 25, 'кг', f"{it['name']}, мішок {it['price']}", 'мішок 25 кг', 'точно')
    if n.startswith('вапно'):
        it = C('Вапно негашене (мішок 25 кг)') if 'негаш' in n else C('Вапно гідратне (мішок 25 кг)'); return out(it['price'] / 25, 'кг', f"{it['name']}, {it['price']}", 'мішок 25 кг')
    if n.startswith('гіпсов') and 'в' in n and 'яжуч' in n:
        it = C('Гіпс будівельний Г-5'); return out(it['price'], 'кг', f"{it['name']}, кг {it['price']}", 'Г-3…Г-5 → Г-5')
    if n.startswith('пісок'):
        it = C('Пісок'); return out(it['price'], 'т', f"{it['name']}, т {it['price']}", '1 м³ ≈ 1,5 т', 'точно') if u != 'м3' else out(it['price'] * 1.5, 'м3', f"{it['name']}, т {it['price']}", '1 м³ ≈ 1,5 т', 'точно')
    if n.startswith('щебінь') or n.startswith('щебень'):
        fr = re.search(r'фракці\w*\s*(\d+)\s*[-–]\s*(\d+)', name)
        nm = 'Щебінь фракції 20–40' if not fr or int(fr.group(1)) >= 20 else 'Щебінь фракції 5–20'
        it = C(nm); return out(it['price'] * (1.4 if u == 'м3' else 1), u if u in ('м3', 'т') else 'т', f"{it['name']}, т {it['price']}", '1 м³ ≈ 1,4 т' if u == 'м3' else 'за 1 т', 'точно')
    if n.startswith('цегла') and ('керамічн' in n or 'силікатн' in n):
        if 'силікат' in n: it = C('Цегла силікатна біла')
        elif 'потовщ' in n or 'полуторн' in n: it = C('Цегла полуторна')
        elif 'лицьов' in n or 'облицюв' in n: it = C('Цегла облицювальна')
        else: it = C('Цегла рядова')
        return out(it['price'], 'шт', f"{it['name']}, шт {it['price']}", 'за 1 шт', 'точно')
    if re.match(r'(бруски|брус)\b', n) and 'обрізн' in n:
        it = C('Брус'); return out(it['price'], 'м3', f"{it['name']}, м³ {it['price']}", 'за 1 м³', 'точно')
    if n.startswith('дошки'):
        it = C('Дошка необрізна') if 'необрізн' in n else C('Дошка обрізна'); return out(it['price'], 'м3', f"{it['name']}, м³ {it['price']}", 'за 1 м³', 'точно')
    if n.startswith('лісоматеріали круглі') or n.startswith('стояки'):
        return out(5500, 'м3', '—', 'кругляк хвойний, ринок', 'орієнтовно')
    if n.startswith('сталь арматурна') or n.startswith('арматура') or 'арматурн' in n[:40]:
        d = re.search(r'діаметр\w*\s*(\d+)', name); d = int(d.group(1)) if d else 12
        p, item, conv = rebar_price_t(d); return out(p, 'т', item, conv, 'точно')
    if n.startswith('катанка') or (n.startswith('дріт') and 'сталев' in n):
        it = C('Дріт сталевий 6 мм (катанка)'); return out(it['price'], 'кг', f"{it['name']}, кг {it['price']}", 'за масою')
    if n.startswith('дріт') and ("в'язальн" in n or 'відпален' in n or 'термічно' in n):
        it = C("Дріт в'язальний"); return out(it['price'], 'кг', f"{it['name']}, кг {it['price']}", 'за масою', 'точно')
    if re.match(r'(сталь кутова|кутник|швелер|двотавр|сталь листова|товстолистовий|тонколистовий|прокат|сталь смугова|сталь полосова|поковки|металоконструк|деталі|закладні|сталь круглa|сталь кругла|балки двотавр)', n):
        return out(STEEL_KG, 'кг', 'Кутник 25–63 мм, Швелер, Смуга (каталог)', 'прокат за масою ≈ 48 грн/кг', 'аналог')
    if n.startswith('бітуми') or n.startswith('бітум '):
        return out(32, 'кг', '—', 'бітум нафтовий БН, ринок', 'орієнтовно')
    if n.startswith('мастика') and 'бітум' in n:
        it = C('Мастика бітумна (відро 18 кг)'); return out(it['price'] / 18, 'кг', f"{it['name']}, {it['price']}", '/18 кг')
    if n.startswith('оліфа'):
        return out(260, 'кг', 'Оліфа натуральна (1 л), л 260', '1 л ≈ 0,93 кг ≈ 1 кг')
    if n.startswith('ґрунтовка гф-021') or n.startswith('грунтовка гф-021'):
        it = C('Ґрунтовка ГФ-021 червоно-коричнева (2,8 кг)'); return out(it['price'] / 2.8, 'кг', f"{it['name']}, {it['price']}", '/2,8 кг', 'точно')
    if n.startswith('ґрунтовк') or n.startswith('грунтовк'):
        it = C('Ґрунтовка глибокого проникнення (каністра 10 л)'); return out(it['price'] / 10, 'л' if u == 'л' else 'кг', f"{it['name']}, {it['price']}", '/10 л, 1 л ≈ 1 кг')
    if n.startswith('емаль') or n.startswith('фарба') and ('олійн' in n or 'пф' in n or 'земляна' in n):
        it = C('Емаль ПФ-115 біла (20 кг)'); return out(it['price'] / 20, 'кг', f"{it['name']}, {it['price']}", '/20 кг')
    if n.startswith('розчинник') or n.startswith('уайт'):
        it = C('Розчинник 646 (5 л)'); return out(it['price'] / 5 / 0.87, 'кг', f"{it['name']}, {it['price']}", '/5 л, 1 л ≈ 0,87 кг')
    if n.startswith('папір шліф') or n.startswith('шкурка'):
        return out(285, 'м2', 'Наждачний папір / сітка абразивна, шт 20', 'аркуш ≈ 0,07 м²', 'орієнтовно')
    if 'шпаклівк' in n:
        if 'клейов' in n or 'гіпс' in n or 'фініш' in n: it = C('Шпаклівка фінішна')
        elif 'цемент' in n or 'мінерал' in n: it = C('Шпаклівка цементна фасадна')
        else: it = C('Шпаклівка стартова')
        return out(it['price'] / 25, 'кг', f"{it['name']}, мішок {it['price']}", 'мішок 25 кг')
    if n.startswith('плитки керамічні') or n.startswith('плитка керамічна'):
        it = C('Плитка / керамограніт для підлоги') if ('підлог' in n or 'для підлог' in n) else C('Плитка керамічна настінна 25×40 (м²)')
        return out(it['price'], 'м2', f"{it['name']}, м² {it['price']}", 'за 1 м²')
    if 'гіпсокартон' in n and u in ('м2',):
        it = C('Гіпсокартон стіновий 12,5 мм'); return out(it['price'] / 3.0, 'м2', f"{it['name']}, лист {it['price']}", 'лист 1,2×2,5 = 3 м²')
    if n.startswith('плити') and 'пінополістирол' in n or n.startswith('пінополістирол'):
        it = C('Пінополістирол ПСБ-С-25 100 мм'); return out(it['price'] / 0.05, 'м3', f"{it['name']}, лист {it['price']}", 'лист 1×0,5×0,1 = 0,05 м³')
    if ('мінераловат' in n or 'мінеральн' in n and 'ват' in n) and u == 'м3':
        it = C('Мінеральна вата фасадна 100 мм (м²)'); return out(it['price'] / 0.1, 'м3', f"{it['name']}, м² {it['price']}", '1 м² × 0,1 м')
    if 'рубероїд' in n or n.startswith('матеріали рулонні') or 'наплавлюван' in n:
        it = C('Єврорубероїд Ізопласт ЕПП 4,0 (10 м²)'); return out(it['price'] / 10, 'м2', f"{it['name']}, рулон {it['price']}", '/10 м²')
    if n.startswith('клей') and 'плит' in n:
        it = C('Клей для плитки'); return out(it['price'] / 25, 'кг', f"{it['name']}, мішок {it['price']}", 'мішок 25 кг')
    if n.startswith('піна монтаж'):
        it = C('Піна монтажна професійна 65 л'); return out(it['price'] / 65 if u == 'л' else it['price'] / 0.85, 'л' if u == 'л' else 'шт', f"{it['name']}, балон {it['price']}", 'вихід 65 л' if u == 'л' else '1 балон', 'аналог')

    if 'заповнення швів' in n and ('облицюв' in n or 'плитк' in n) or n.startswith('затирк'):
        it = C('Затирка для швів цементна (мішок 2 кг)'); return out(it['price'] / 2, 'кг', f"{it['name']}, {it['price']}", '/2 кг', 'точно')
    if n.startswith('клей казеїн') or n.startswith('клей казеін') or ('клей' in n and 'гіпсокартон' in n):
        it = C('Клей для гіпсокартону (Перлфікс)'); return out(it['price'] / 30, 'кг', f"{it['name']}, мішок {it['price']}", 'мішок 30 кг; замість казеїнового клею')
    if n.startswith('стрічки армувальні') or n.startswith('стрічка армувальна'):
        it = C('Серпянка 90 м'); return out(it['price'] / 90, 'м', f"{it['name']}, {it['price']}", '/90 м')
    if n.startswith('т-профілі') or n.startswith('профілі т') or n.startswith('профіль т'):
        return out(25, 'м', 'Підвісна система Армстронг (м²) 140', 'профіль ≈ 25 грн/м (ринок)', 'орієнтовно')
    if n.startswith('кутик металевий пристінний') or n.startswith('кутник пристінний'):
        it = C('Кутник пристінний Армстронг 3 м'); return out(it['price'] / 3, 'м', f"{it['name']}, {it['price']}", '/3 м', 'точно')
    if n.startswith('тяга підвісу') or n.startswith('тяги підвісу'):
        it = C('Тяга для підвісу 1000 мм'); return out(it['price'], 'шт', f"{it['name']}, {it['price']}", '1 шт', 'точно')
    if n.startswith('підвіси в комплекті') or n.startswith('підвіс'):
        it = C('Підвіс анкерний (з тягою)'); return out(it['price'], 'шт', f"{it['name']}, {it['price']}", '1 шт')
    if n.startswith('плити стельові') or n.startswith('плита стельова'):
        it = C('Стеля Армстронг (плита)'); return out(it['price'] / 0.36, 'м2', f"{it['name']}, шт {it['price']}", 'плита 0,6×0,6 = 0,36 м²', 'точно')
    if n.startswith('профілі металеві') or n.startswith('профіль металевий') or n.startswith('профілі сталеві оцинк'):
        if '28/27' in n or 'ud' in n or 'напрям' in n: it = C('Профіль UD-27 3 м 0,45 мм'); L = 3
        else: it = C('Профіль CD-60 3 м 0,4 мм'); L = 3
        return out(it['price'] / L, 'м', f"{it['name']}, {it['price']}", f'/{L} м', 'точно')
    if n.startswith('плінтуси') or n.startswith('плінтус'):
        it = C("Плінтус дерев'яний 45 мм (м.п.)") if ('дерев' in n or 'пл-' in n) else C('Плінтус ПВХ')
        return out(it['price'], 'м', f"{it['name']}, м.п. {it['price']}", 'за 1 м')
    # --- друга хвиля: часті допоміжні матеріали ---
    if n.startswith('круги') and 'абразив' in n: return out(45, 'шт', '—', 'круг 180 мм, ринок', 'орієнтовно')
    if n.startswith('тканина мішкова') or n.startswith('рядно') or n.startswith('мішковина'): return out(40, 'м2', '—', 'ринок', 'орієнтовно')
    if n.startswith('брезент'): return out(120, 'м2', '—', 'ринок', 'орієнтовно')
    if ('гумов' in n and (n.startswith('вироби') or n.startswith('прокладки') or n.startswith('пластина'))) : return out(250, 'кг', '—', 'технічна гума, ринок', 'орієнтовно')
    if n.startswith('гідроізол') or n.startswith('толь') or n.startswith('пергамін') or n.startswith('руберойд') or n.startswith('рубероїд'):
        it = C('Руберойд'); return out(it['price'] / 10, 'м2', f"{it['name']}, рулон {it['price']}", 'рулон ≈ 10 м²')
    if re.match(r'(деталi|деталі|опори|фасонні|окремі конструктивні|пряжки|стрічка сталева|скоби|хомути|кронштейни|підвіски|закріпи)', n):
        return out(STEEL_KG * 1.25, 'кг', 'прокат каталогу ≈ 48 грн/кг', 'виготовлені сталеві вироби: прокат × 1,25', 'орієнтовно')
    if re.match(r'(канати прядив|каболка|очіс|пасмо|шпагат|мотузк)', n): return out(120, 'кг', '—', 'ринок', 'орієнтовно')
    if n.startswith('білило') or n.startswith('фарби сухі') or n.startswith('фарба'):
        it = C('Емаль ПФ-115 біла (20 кг)'); return out(it['price'] / 20, 'кг', f"{it['name']}, {it['price']}", '/20 кг')
    if n.startswith('щити опалубки') or n.startswith('щити дерев'):
        it = C('Фанера ламінована 18 мм (опалубка)'); return out(it['price'] / (1.22 * 2.44), 'м2', f"{it['name']}, лист {it['price']}", 'лист 1,22×2,44 м')
    if n.startswith('земля рослинна') or n.startswith('перегній') or n.startswith('чорнозем'):
        it = C('Чорнозем (самоскид 10 т)'); return out(it['price'] * 1.2, 'м3', f"{it['name']}, т {it['price']}", '1 м³ ≈ 1,2 т')
    if n.startswith('глина'): return out(300, 'м3', '—', 'ринок', 'орієнтовно')
    if n.startswith('бензин'): return out(80.10 / 0.75, 'кг', 'А-95 середня 80,10 грн/л (09.12.2026)', '1 л ≈ 0,75 кг', 'точно')
    if n.startswith('мастило') or n.startswith('солідол'): return out(180, 'кг', '—', 'ринок', 'орієнтовно')
    if 'пароніт' in n: return out(250, 'кг', '—', 'ринок', 'орієнтовно') if u in ('т', 'кг') else None
    if n.startswith('стрічка') and ('липк' in n or 'ізоляц' in n):
        it = C('Скотч армований'); return out(it['price'] / (0.05 * 25) if u == 'м2' else 300, 'м2' if u == 'м2' else 'кг', f"{it['name']}, шт {it['price']}", '50 мм × 25 м ≈ 1,25 м²' if u == 'м2' else 'ізострічки за масою', 'орієнтовно')
    if n.startswith('полотно скловолокн') or n.startswith('склотканин') or n.startswith('склосітк'): return out(25, 'м2', '—', 'ринок', 'орієнтовно')
    if n.startswith('сітка дротяна') or n.startswith('сітка рабиц'):
        it = C('Сітка «рабиця» оцинкована 1,5×10 м'); return out(it['price'] / 15, 'м2', f"{it['name']}, рулон {it['price']}", '/15 м²')
    if n.startswith('плівка поліетилен'):
        it = C('Плівка гідроізоляційна 200 мкм'); return out(it['price'] / 100, 'м2', f"{it['name']}, рулон {it['price']}", 'рулон ≈ 100 м²', 'орієнтовно')
    if n.startswith('мило'): return out(25, 'шт' if u == 'шт' else 'кг', '—', 'ринок', 'орієнтовно')
    if n.startswith('азбест'): return out(400, 'кг', '—', 'ринок', 'орієнтовно')
    if n.startswith('паста антисепт') or n.startswith('антисепт'): return out(60, 'кг', '—', 'ринок', 'орієнтовно')
    if n.startswith('повсть'): return out(100, 'кг', '—', 'ринок', 'орієнтовно')
    if n.startswith('сода') or n.startswith('кислота'): return out(40, 'кг', '—', 'ринок', 'орієнтовно')
    if n.startswith('клей') and ('бф' in n or 'гумов' in n or 'столяр' in n or '88' in n): return out(600, 'кг', '—', 'ринок', 'орієнтовно')
    if n.startswith('шлакопортландцемент'):
        it = C('Цемент М400'); return out(it['price'] / 25, 'кг', f"{it['name']}, мішок {it['price']}", 'мішок 25 кг')
    if n.startswith('цегла глиняна') or n.startswith('цегла звичайна'):
        it = C('Цегла рядова'); return out(it['price'], 'шт', f"{it['name']}, шт {it['price']}", 'за 1 шт', 'точно')
    if n.startswith('труби сталеві') and u in ('м',):
        d = re.search(r'діаметр\w*\s*(?:умовного проходу\s*)?(\d+)', name)
        ds = {21: 'Труба кругла сталева Ø 21 (1/2")', 27: 'Труба кругла сталева Ø 27 (3/4")', 32: 'Труба кругла сталева Ø 32', 57: 'Труба кругла сталева Ø 57', 76: 'Труба кругла сталева Ø 76'}
        dd = int(d.group(1)) if d else 32; k_ = min(ds, key=lambda x: abs(x - dd)); it = C(ds[k_])
        return out(it['price'], 'м', f"{it['name']}, м.п. {it['price']}", f'найближчий діаметр Ø{k_}', 'аналог' if abs(k_ - dd) > 5 else 'точно')
    # --- електромонтажні витратні (РЕКНму): ринкові оцінки, грудень 2026 ---
    E = lambda p, base, why='ринок, електромонтажні витратні': out(p, base, '—', why, 'орієнтовно')
    if n.startswith('витрата електроенергії') or n.startswith('електроенергія'): return out(9, unit.split()[-1] if unit else 'кВт.год', '—', 'тариф для підприємств, як у params.json', 'орієнтовно')
    if n.startswith('ацетон'): return E(120, 'кг')
    if n.startswith('бірка') or 'прикінцевлювач' in n: return E(1.5, 'шт')
    if n.startswith('перемичка заземлю'): return E(40, 'шт', 'провід ПВ-3 0,3 м + 2 наконечники')
    if n.startswith('наконечник') and 'прапор' not in n: return E(10, 'шт')
    if n.startswith('гільз') and ('поліетилен' in n or 'пвх' in n): return E(0.5, 'шт')
    if n.startswith('гільз'): return E(8, 'шт')
    if n.startswith('кільця нумерац') or n.startswith('кільця поліетилен'): return E(0.5, 'шт')
    if n.startswith('вазелін'): return E(150, 'кг')
    if n.startswith('лак'): return E(300 if 'електроізол' in n else 250, 'кг')
    if n.startswith('припо') or n.startswith('припій'): return E(1300, 'кг', 'ПОС-61, ринок')
    if n.startswith('каніфоль'): return E(400, 'кг')
    if n.startswith('патрони') and ('пістолет' in n or 'д або к' in n or 'д-' in n): return E(4, 'шт', 'патрон монтажний')
    if n.startswith('кнопка к2') or n.startswith('кнопка монтаж'): return E(3, 'шт')
    if n.startswith('стрічка монтажна'): return E(20, 'м', 'перфострічка монтажна')
    if n.startswith('стрічка кіперна') or n.startswith('стрічка тафтяна') or n.startswith('стрічка бавовня'): return E(6, 'м')
    if n.startswith('нитки'): return E(400, 'кг')
    if n.startswith('бязь') or n.startswith('міткаль') or n.startswith('батист'): return E(60, 'м2' if 'м2' in u else 'м')
    if n.startswith('плакат'): return E(40, 'шт')
    if n.startswith('паста «гои»') or n.startswith('паста гои'): return E(600, 'кг')
    if n.startswith('гас'): return E(75, 'кг')
    if n.startswith('парафін'): return E(120, 'кг')
    if n.startswith('стеарин'): return E(150, 'кг')
    if n.startswith('спирт'): return E(150, 'кг')
    if n.startswith('аргон'): return E(120, 'м3')
    if n.startswith('пропан-бутан'): return E(45, 'кг')
    if n.startswith('скобк') or n.startswith('скоби для провод'): return E(1, 'шт')
    if (n.startswith('проводи мідні') or n.startswith('дріт мідний')) and u in ('т', 'кг'): return E(600, 'кг', 'мідь, ринок')
    if n.startswith('пресшпан') or n.startswith('папір лакован') or n.startswith('папір кабельн'): return E(200, 'кг')
    if n.startswith('гума листова'): return E(150, 'кг')
    if n.startswith('труби полівінілхлорид') and u in ('т', 'кг'): return E(150, 'кг')
    if n.startswith('фарба маркувальн'): return E(300, 'кг')
    if n.startswith('емаль') and u in ('т', 'кг'): return E(250, 'кг')
    if n.startswith('розчинник') and u in ('т', 'кг'): return E(100, 'кг')
    if (n.startswith('сталь штабова') or n.startswith('сталь кутова') or n.startswith('сталь кругла') or n.startswith('металеві прокладки')) and u in ('т', 'кг'):
        return out(STEEL_KG, 'кг', '—', 'середня ціна прокату з каталогу кутників, грн/кг', 'аналог')
    if n.startswith('металеві конструкції') and u in ('т', 'кг'): return E(60, 'кг', 'прокат + виготовлення')
    if n.startswith('дрань'): return out(1.5, 'шт', '—', 'ринок', 'орієнтовно')
    if n.startswith('папір обгорт') or n.startswith('папір'): return out(60, 'кг', '—', 'ринок', 'орієнтовно')
    return None

def to_unit(p, base, unit):
    k, u = mult(unit)
    if u == base or {u, base} <= {'м', 'п.м', 'м.п.'}: return p * k
    conv = {('кг', 'т'): 1000, ('т', 'кг'): .001, ('кг', 'л'): 1, ('л', 'кг'): 1}
    if (base, u) in conv: return p * conv[(base, u)] * k
    if base == 'шт' and u == 'шт': return p * k
    return None

def main():
    res = {}; occ = collections.Counter()
    for f in glob.glob(f'{N}/РЕКН*.json'):
        d = json.load(open(f))
        for nr in d['norms']:
            for x in nr['x']: occ[x[0]] += 1
        for k, (nm, u) in d['res'].items():
            if u in ('люд.год', 'маш.год') or k.split('|')[0] in ('1', '2', '3'): continue
            res[k] = (nm, u)
    path = f'{N}/tsiny/materialy.json'; MAT = json.load(open(path))
    keep = {k: v for k, v in MAT['m'].items() if v.get('rule') is None}
    newm = dict(keep); stat = collections.Counter(); tot = 0; cov = 0
    for k, (nm, u) in res.items():
        tot += occ[k]
        if k in keep: cov += occ[k]; stat['ручні'] += 1; continue
        r = rule(nm, u)
        if not r:
            if k in MAT['m']: newm[k] = MAT['m'][k]  # назва могла змінитися через інший збірник — лишаємо стару ціну
            continue
        p, base, item, conv, q = r
        pu = to_unit(p, base, u)
        if pu is None: stat['не та одиниця'] += 1; continue
        newm[k] = {'p': round(pu, 2), 'item': item, 'conv': conv, 'q': q, 'src': SRC if item != '—' else 'ринкова оцінка, грудень 2026', 'rule': 1}
        stat[q] += 1; cov += occ[k]
    MAT['m'] = newm
    MAT['note'] = 'Ціни роздрібні з ПДВ. Ключ = код|одиниця норми; p = грн за одиницю норми. rule=1 — підібрано правилом (mat_rules.py), без rule — вручну.'
    json.dump(MAT, open(path, 'w'), ensure_ascii=False, indent=1)
    print('ресурсів-матеріалів', len(res), 'з ціною', len(newm), dict(stat))
    print('покриття використань у нормах, %', round(cov / tot * 100, 1))
    return res, occ, newm

if __name__ == '__main__':
    main()
