"""Форми КБ-2в (додаток 36) і КБ-3 (додаток 37) до Настанови з результату kosht.py.
Виклик: python3 kb_forms.py rezultat.json meta.json vyhid.xlsx [--forms=kosht,akt]
kosht — локальний кошторис (дод.1), відомість ресурсів (дод.4), договірна ціна (дод.30); akt — КБ-2в (дод.36) і КБ-3 (дод.37).
meta.json: {"pidryadnyk","edrpou","zamovnyk","genpidryadnyk","dogovir","dogovir_data","obekt","adresa","akt_no","period","prev_cum","prev_year"}"""
import json, sys, collections
from openpyxl import Workbook
from openpyxl.styles import Font, Alignment, Border, Side, PatternFill
from openpyxl.utils import get_column_letter as L
from openpyxl.comments import Comment

args = [a for a in sys.argv[1:] if not a.startswith('--')]
r = json.load(open(args[0])); meta = json.load(open(args[1])) if len(args) > 2 else {}
out = args[-1]
FORMS = next((a.split('=',1)[1].split(',') for a in sys.argv if a.startswith('--forms=')), ['akt'])
FN = 'Times New Roman'
f = Font(name=FN, size=10); fb = Font(name=FN, size=10, bold=True); fh = Font(name=FN, size=12, bold=True)
fin = Font(name=FN, size=10, color='0000FF')
thin = Side(style='thin'); B = Border(left=thin, right=thin, top=thin, bottom=thin)
WR = Alignment(wrap_text=True, vertical='top'); CW = Alignment(wrap_text=True, vertical='center', horizontal='center')
YEL = PatternFill('solid', fgColor='FFFF00')
N2 = '#,##0.00'; N3 = '#,##0.000'

wb = Workbook()
# ---------- Параметри ----------
ps = wb.active; ps.title = 'Параметри'
pr = r['params']
rows = [
    ('Загальновиробничі витрати, % від прямих', 10, 'Настанова, Зміна № 5 (п.5.15): не більше 10 % на період дії постанови КМУ № 1512'),
    ('Адміністративні витрати, % від прямих', 3, 'Зміна № 5 (п.5.17): не більше 3 %'),
    ('Прибуток, % від прямих', 15, 'Настанова п.5.30 у ред. Зміни № 5: не більше 15 % від прямих витрат'),
    ('Ризики, % від прямих', 0, 'п.5.31 — за умовами замовника'),
    ('Інфляційні витрати, % від прямих', 0, 'за умовами договору'),
    ('Платник ПДВ (1 — так, 0 — ні)', 1 if pr.get('vat_payer') else 0, 'Якщо 1 — ціни матеріалів у розрахунку вже без ПДВ, ПДВ 20 % нараховується в кінці'),
    ('Кошти на тимчасові будівлі, грн', 0, 'за потреби'),
    ('Кошти на зимовий (літній) період, грн', 0, 'за потреби'),
    ('Інші витрати, грн', 0, 'за потреби'),
    ('Податки, збори (без ПДВ), грн', 0, 'за потреби'),
]
ps['A1'] = 'Параметри нарахувань (сині — можна змінювати)'; ps['A1'].font = fh
for i, (a, v, s) in enumerate(rows, start=3):
    ps.cell(i, 1, a).font = f; c = ps.cell(i, 2, v); c.font = fin; c.fill = YEL; ps.cell(i, 3, s).font = Font(name=FN, size=9, italic=True)
    c.number_format = '0.0' if '%' in a else ('0' if 'ПДВ' in a else N2)
P = {k: f"'Параметри'!$B${i}" for i, k in enumerate(['zvv', 'adm', 'prib', 'riz', 'inf', 'vat', 'tymch', 'zym', 'insh', 'podat'], start=3)}
i = len(rows) + 4
for a, v in [('ЗП робітника розряду 3,8, грн/міс', pr['ZP_3_8']), ('Годин на місяць', pr['hours']),
             ('Коефіцієнт до цін матеріалів (транспорт 3 %, загот.-складські 2 %, ПДВ)', pr['kmat']), ('Дата цін', r['date'])]:
    ps.cell(i, 1, a).font = f; ps.cell(i, 2, v).font = f; i += 1
ps.cell(i + 1, 1, 'Ці величини вже враховані в цінах аркуша «Ресурси». Щоб змінити їх, кошторис треба перерахувати.').font = Font(name=FN, size=9, italic=True)
ps.column_dimensions['A'].width = 52; ps.column_dimensions['B'].width = 14; ps.column_dimensions['C'].width = 90

# ---------- Ресурси ----------
rs = wb.create_sheet('Ресурси')
hd = ['№ поз.', 'Шифр ресурсу', 'Найменування ресурсу', 'Од.', 'Кількість на обсяг', 'Ціна, грн', 'Сума, грн', 'Вид', 'у т.ч. ЗП машиністів, грн', 'Примітка']
for j, h in enumerate(hd, 1):
    c = rs.cell(1, j, h); c.font = fb; c.alignment = CW; c.border = B
rr = 2
for pn, x in enumerate(r['rows'], 1):
    if x.get('grade'):
        rs.cell(rr, 1, pn); rs.cell(rr, 2, '1'); rs.cell(rr, 3, f"Затрати праці робітників-будівельників (розряд {x['grade']})"); rs.cell(rr, 4, 'люд.год')
        rs.cell(rr, 5, x['lab_h']); rs.cell(rr, 6, x['rate']); rs.cell(rr, 7, f'=ROUND(E{rr}*F{rr},2)'); rs.cell(rr, 8, 'ЗП'); rr += 1
    for code, nm, u, Q, price, s, note, *zpm in x['det']:
        if Q is None or price is None:
            rs.cell(rr, 1, pn); rs.cell(rr, 2, code); rs.cell(rr, 3, nm); rs.cell(rr, 4, u); rs.cell(rr, 10, note); rr += 1; continue
        kind = 'маш' if note == 'маш.год' else 'мат'
        rs.cell(rr, 1, pn); rs.cell(rr, 2, code); rs.cell(rr, 3, nm); rs.cell(rr, 4, u); rs.cell(rr, 5, round(Q, 6)); rs.cell(rr, 6, price)
        rs.cell(rr, 7, f'=ROUND(E{rr}*F{rr},2)'); rs.cell(rr, 8, kind); rs.cell(rr, 10, note)
        if kind == 'маш':
            # ЗП машиністів і ремонтників у вартості маш.год (mashgod.json)
            rs.cell(rr, 9, f'=ROUND(E{rr}*{zpm[0] if zpm else 0},2)')
        rr += 1
for row in rs.iter_rows(min_row=2, max_row=rr - 1, max_col=10):
    for c in row:
        c.font = f; c.border = B; c.alignment = WR
    row[4].number_format = '#,##0.0000'; row[5].number_format = N2; row[6].number_format = N2; row[8].number_format = N2
RL = rr - 1
for j, w in enumerate([7, 16, 60, 9, 13, 12, 13, 7, 13, 34], 1):
    rs.column_dimensions[L(j)].width = w
rs.freeze_panes = 'A2'
R = lambda col: f"'Ресурси'!${col}$2:${col}${RL}"

if "akt" in FORMS:
    # ---------- КБ-2в ----------
    ws = wb.create_sheet('КБ-2в', 0)
    W = [6, 46, 17, 15, 10, 13, 12, 13, 14, 13]
    for j, w in enumerate(W, 1): ws.column_dimensions[L(j)].width = w
    ws['H1'] = 'Додаток 36 до Настанови (пункт 6.1)'; ws['H1'].font = f
    ws['I3'] = 'Форма № КБ-2в'; ws['I3'].font = fb
    hdr = [('', meta.get('pidryadnyk', ''), '(найменування підприємства, організації)'),
           ('Ідентифікаційний код ЄДРПОУ', meta.get('edrpou', ''), None),
           ('Замовник', meta.get('zamovnyk', ''), None),
           ('Генпідрядник', meta.get('genpidryadnyk', meta.get('pidryadnyk', '')), None),
           ('Субпідрядник', meta.get('subpidryadnyk', ''), None),
           ('Договір №', f"{meta.get('dogovir', '')} від {meta.get('dogovir_data', '')}", None),
           ("Найменування об'єкта будівництва та його адреса", meta.get('adresa', ''), None),
           ("Найменування об'єкта", meta.get('obekt', r.get('name', '')), None)]
    row = 4
    for a, v, hint in hdr:
        ws.cell(row, 1, a).font = f; c = ws.cell(row, 3, v); c.font = fin; c.fill = YEL
        ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=2); ws.merge_cells(start_row=row, start_column=3, end_row=row, end_column=8)
        row += 1
    row += 1
    ws.cell(row, 1, f"АКТ № {meta.get('akt_no', '___')}").font = fh; ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=10); ws.cell(row, 1).alignment = CW; row += 1
    ws.cell(row, 1, 'приймання виконаних будівельних робіт').font = fh; ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=10); ws.cell(row, 1).alignment = CW; row += 1
    ws.cell(row, 1, f"за {meta.get('period', '____________ 20__ року')}").font = fb; ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=10); ws.cell(row, 1).alignment = CW; row += 2
    h0 = row
    H = {1: '№ Ч.ч.', 2: 'Найменування робіт і витрат', 3: 'Обґрунтування (шифр і № позиції нормативу)', 4: 'Одиниця виміру', 5: 'Кількість',
         9: 'Виконано робіт (витрати), грн'}
    for j, t in H.items():
        ws.cell(h0, j, t); ws.merge_cells(start_row=h0, start_column=j, end_row=h0 + 3, end_column=j)
    ws.cell(h0, 6, 'Поточна ціна одиниці виміру, грн'); ws.merge_cells(start_row=h0, start_column=6, end_row=h0, end_column=8)
    ws.cell(h0 + 1, 6, 'Всього'); ws.merge_cells(start_row=h0 + 1, start_column=6, end_row=h0 + 3, end_column=6)
    ws.cell(h0 + 1, 7, 'у тому числі'); ws.merge_cells(start_row=h0 + 1, start_column=7, end_row=h0 + 1, end_column=8)
    ws.cell(h0 + 2, 7, 'заробітна плата'); ws.merge_cells(start_row=h0 + 2, start_column=7, end_row=h0 + 3, end_column=7)
    ws.cell(h0 + 2, 8, 'експлуатація машин та механізмів')
    ws.cell(h0 + 3, 8, 'у тому числі заробітна плата машиністів та робітників, зайнятих на ремонті та технічному обслуговуванні')
    ws.cell(h0, 10, 'Витрати труда робітників-будівельників на обсяг робіт, люд.год'); ws.merge_cells(start_row=h0, start_column=10, end_row=h0 + 1, end_column=10)
    ws.cell(h0 + 2, 10, 'Витрати труда робітників, що обслуговують машини, на обсяг робіт, люд.год'); ws.merge_cells(start_row=h0 + 2, start_column=10, end_row=h0 + 3, end_column=10)
    for rr_ in range(h0, h0 + 5):
        for j in range(1, 11):
            c = ws.cell(rr_, j); c.font = f; c.alignment = CW; c.border = B
    for j in range(1, 11): ws.cell(h0 + 4, j, j)
    ws.row_dimensions[h0 + 3].height = 95
    for rr_ in (h0, h0 + 1, h0 + 2): ws.row_dimensions[rr_].height = 30
    row = h0 + 5
    first = row
    pos_rows = []
    for pn, x in enumerate(r['rows'], 1):
        a, b = row, row + 1
        ws.cell(a, 1, pn); ws.cell(a, 2, x['n'] + (f" [{x['k_note']}]" if x.get('k_note') else '')); ws.cell(a, 3, f"{x['zb']} {x['c']}".strip()); ws.cell(a, 4, x['unit']); ws.cell(a, 5, x['q'])
        ws.cell(a, 6, f"=ROUND(SUMIFS({R('G')},{R('A')},A{a})/E{a},2)")
        ws.cell(a, 7, f"=ROUND(SUMIFS({R('G')},{R('A')},A{a},{R('H')},\"ЗП\")/E{a},2)")
        ws.cell(a, 8, f"=ROUND(SUMIFS({R('G')},{R('A')},A{a},{R('H')},\"маш\")/E{a},2)")
        ws.cell(b, 8, f"=ROUND(SUMIFS({R('I')},{R('A')},A{a})/E{a},2)")
        ws.cell(a, 9, f'=ROUND(E{a}*F{a},2)')
        ws.cell(a, 10, f"=SUMIFS({R('E')},{R('A')},A{a},{R('H')},\"ЗП\")"); ws.cell(b, 10, x['lab3_h'])
        for j in (1, 2, 3, 4, 5, 6, 7, 9):
            ws.merge_cells(start_row=a, start_column=j, end_row=b, end_column=j)
        import math
        nl = max(math.ceil(len(x['n']) / 48), math.ceil(len(x['unit']) / 14), 2)
        ws.row_dimensions[a].height = max(14, nl * 13 - 14); ws.row_dimensions[b].height = 14
        pos_rows.append(a); row += 2
    last = row - 1
    for rr_ in range(first, last + 1):
        for j in range(1, 11):
            c = ws.cell(rr_, j); c.font = f; c.border = B; c.alignment = WR
            if j >= 5: c.number_format = N2 if j != 5 else N3
        ws.cell(rr_, 10).number_format = N2
    # підсумкова частина
    S9 = lambda col: '+'.join(f'E{a}*{col}{a}' for a in pos_rows)
    tot = []
    def line(code, name, formula, bold=False):
        global row
        ws.cell(row, 1, code); ws.cell(row, 2, name); ws.cell(row, 4, 'грн'); ws.cell(row, 9, formula)
        for j in range(1, 11):
            c = ws.cell(row, j); c.font = fb if bold else f; c.border = B; c.alignment = WR
        ws.cell(row, 9).number_format = N2
        if len(name) > 48: ws.row_dimensions[row].height = 13 * (len(name) // 48 + 1)
        tot.append(row); row += 1; return row - 1
    rI = line('I', 'Разом прямі витрати', f'=SUM(I{first}:I{last})', True)
    ws.cell(row, 2, 'у тому числі:').font = f; row += 1
    rZP = line('', '– заробітна плата', '=ROUND(' + S9('G') + ',2)')
    rM = line('', '– вартість експлуатації машин', '=ROUND(' + S9('H') + ',2)')
    rMat = line('', '– вартість матеріалів, виробів і комплектів', f'=I{rI}-I{rZP}-I{rM}')
    rII = line('II', 'Загальновиробничі витрати', f'=ROUND(I{rI}*{P["zvv"]}/100,2)')
    rIII = line('III', 'Кошти на зведення і розбирання тимчасових будівель і споруд', f'={P["tymch"]}')
    rIV = line('IV', 'Кошти на виконання будівельних робіт у зимовий (літній) період', f'={P["zym"]}')
    r14 = line('', 'Разом вартість будівельних робіт (I+II+III+IV)', f'=I{rI}+I{rII}+I{rIII}+I{rIV}', True)
    rV = line('V', 'Інші витрати', f'={P["insh"]}')
    r15 = line('', 'Разом (I + II + III + IV + V)', f'=I{r14}+I{rV}', True)
    rVI = line('VI', 'Прибуток', f'=ROUND(I{rI}*{P["prib"]}/100,2)')
    rVII = line('VII', 'Адміністративні витрати', f'=ROUND(I{rI}*{P["adm"]}/100,2)')
    rVIII = line('VIII', 'Кошти на покриття ризиків', f'=ROUND(I{rI}*{P["riz"]}/100,2)')
    rIX = line('IX', 'Кошти на покриття додаткових витрат, пов’язаних з інфляційними процесами', f'=ROUND(I{rI}*{P["inf"]}/100,2)')
    r19 = line('', 'Разом (I + II + III + IV + V + VI + VII + VIII + IX)', f'=I{r15}+I{rVI}+I{rVII}+I{rVIII}+I{rIX}', True)
    rX = line('X', 'Податки, збори, обов’язкові платежі, встановлені чинним законодавством і не враховані складовими вартості будівництва (без ПДВ)', f'={P["podat"]}')
    r110 = line('', 'Разом (I + II + III + IV + V + VI + VII + VIII + IX + X)', f'=I{r19}+I{rX}', True)
    rXI = line('XI', 'Податок на додану вартість', f'=ROUND(I{r110}*0.2*{P["vat"]},2)')
    rAll = line('', 'Всього по акту', f'=I{r110}+I{rXI}', True)
    row += 1
    for t in ['М.П. Замовник: _______________________ __________________ «___» _________ 20__ року',
              'М.П. Інженер: _______________________ __________________ «___» _________ 20__ року',
              'М.П. Генпідрядник (підрядник): _______________________ __________________ «___» _________ 20__ року']:
        ws.cell(row, 1, t).font = f; row += 2
    ws.print_title_rows = f'{h0}:{h0 + 4}'
    ws.page_setup.orientation = 'landscape'; ws.page_setup.fitToWidth = 1; ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True

    # ---------- КБ-3 ----------
    k3 = wb.create_sheet('КБ-3', 1)
    for j, w in enumerate([46, 22, 22, 22], 1): k3.column_dimensions[L(j)].width = w
    k3['C1'] = 'Додаток 37 до Настанови (пункт 6.1)'; k3['C1'].font = f
    k3['D3'] = 'Форма № КБ-3'; k3['D3'].font = fb
    row = 5
    for a, ref in [('', 'C4'), ('Ідентифікаційний код ЄДРПОУ', 'C5'), ('Замовник', 'C6'), ('Генпідрядник', 'C7'), ('Субпідрядник', 'C8'), ('Договір №', 'C9'), ("Найменування об'єкта будівництва та його адреса", 'C10')]:
        k3.cell(row, 1, a).font = f; c = k3.cell(row, 2, f"='КБ-2в'!{ref}"); c.font = Font(name=FN, size=10, color='008000')
        k3.merge_cells(start_row=row, start_column=2, end_row=row, end_column=4); row += 1
    row += 1
    k3.cell(row, 1, 'ДОВІДКА ПРО ВАРТІСТЬ ВИКОНАНИХ БУДІВЕЛЬНИХ РОБІТ ТА ВИТРАТИ *').font = fh; k3.merge_cells(start_row=row, start_column=1, end_row=row, end_column=4); k3.cell(row, 1).alignment = CW; row += 1
    k3.cell(row, 1, f"за {meta.get('period', '____________ 20__ року')}").font = fb; k3.merge_cells(start_row=row, start_column=1, end_row=row, end_column=4); k3.cell(row, 1).alignment = CW; row += 1
    k3.cell(row, 4, '(тис. грн)').font = f; row += 1
    t0 = row
    k3.cell(t0, 1, "Найменування об'єктів, пускових комплексів"); k3.merge_cells(start_row=t0, start_column=1, end_row=t0 + 1, end_column=1)
    k3.cell(t0, 2, 'Вартість виконаних робіт та витрати'); k3.merge_cells(start_row=t0, start_column=2, end_row=t0, end_column=4)
    k3.cell(t0 + 1, 2, 'з початку будівництва по звітний місяць включно'); k3.cell(t0 + 1, 3, 'з початку року по звітний місяць включно'); k3.cell(t0 + 1, 4, 'у тому числі за звітний місяць')
    for j, t in enumerate(['А', 1, 2, 3], 1): k3.cell(t0 + 2, j, t)
    k3.row_dimensions[t0 + 1].height = 45
    # звітний місяць = з акту; попередні накопичення — вводяться
    kb = lambda rr_: f"='КБ-2в'!I{rr_}/1000"
    lines = [('Всього вартість виконаних робіт по об’єкту будівництва (без ПДВ)', f"='КБ-2в'!I{r110}/1000", True),
             ('у тому числі:\n1. Будівельні роботи', f"=('КБ-2в'!I{r110}-'КБ-2в'!I{rV})/1000", False),
             ('2. Інші витрати', f"='КБ-2в'!I{rV}/1000", False),
             ('Податок на додану вартість (ПДВ)', f"='КБ-2в'!I{rXI}/1000", False),
             ('Всього вартість виконаних будівельних робіт з ПДВ', f"='КБ-2в'!I{rAll}/1000", True),
             ('Вартість змонтованого устаткування (без ПДВ)', '=0', False),
             ('Вартість встановленого (що не монтується) устаткування, вартість меблів, інвентарю (без ПДВ)', '=0', False),
             ('Податок на додану вартість (ПДВ)', '=0', False),
             ('Всього вартість устаткування, меблів, інвентарю з ПДВ', '=0', True)]
    row = t0 + 3; m0 = row
    pc = meta.get('prev_cum', [0] * len(lines)); py = meta.get('prev_year', [0] * len(lines))
    if meta.get('kb_prev'):  # результат oblik_kb_acts → prev (грн) → тис. грн за рядками КБ-3
        _o = ['bez_pdv', 'budivelni', 'inshi', 'pdv', 'razom']
        pc = [round((meta['kb_prev'].get('start', {}).get(x, 0) or 0) / 1000, 3) for x in _o] + [0] * 4
        py = [round((meta['kb_prev'].get('year', {}).get(x, 0) or 0) / 1000, 3) for x in _o] + [0] * 4
    for i_, (name, fm, bold) in enumerate(lines):
        k3.cell(row, 1, name); k3.cell(row, 4, fm)
        k3.cell(row, 2, f'=D{row}+{pc[i_] if i_ < len(pc) else 0}'); k3.cell(row, 3, f'=D{row}+{py[i_] if i_ < len(py) else 0}')
        for j in range(1, 5):
            c = k3.cell(row, j); c.font = fb if bold else f; c.border = B; c.alignment = WR
            if j > 1: c.number_format = '#,##0.000'
        row += 1
    k3.cell(row, 1, 'Разом')
    for j, col in enumerate('BCD', 2): k3.cell(row, j, f'={col}{m0 + 4}+{col}{m0 + 8}')
    k3.cell(row + 1, 1, 'у тому числі ПДВ')
    for j, col in enumerate('BCD', 2): k3.cell(row + 1, j, f'={col}{m0 + 3}+{col}{m0 + 7}')
    for rr_ in (row, row + 1):
        for j in range(1, 5):
            c = k3.cell(rr_, j); c.font = fb if rr_ == row else f; c.border = B; c.alignment = WR
            if j > 1: c.number_format = '#,##0.000'
    for rr_ in range(t0, t0 + 3):
        for j in range(1, 5):
            c = k3.cell(rr_, j); c.font = f; c.border = B; c.alignment = CW
    row += 3
    k3.cell(row, 1, '* Витрати – вартість устаткування, меблів, інвентарю, придбання яких покладено на виконавця робіт.').font = Font(name=FN, size=9, italic=True)
    k3.cell(row + 2, 1, 'М.П. Замовник: _______________________ __________________ «___» _______ 20__ року').font = f
    k3.cell(row + 4, 1, 'М.П. Генпідрядник (підрядник): _______________________ __________________ «___» _______ 20__ року').font = f
    k3.cell(m0, 2).comment = Comment('Колонки 1 і 2 = звітний місяць + накопичене раніше (вписується у формулу або в meta.json → prev_cum / prev_year).', 'Claude')
    k3.page_setup.orientation = 'portrait'; k3.sheet_properties.pageSetUpPr.fitToPage = True; k3.page_setup.fitToHeight = 0

if "kosht" in FORMS:
    import math
    # ---------- Локальний кошторис (додаток 1) ----------
    lk = wb.create_sheet('Локальний кошторис', 0)
    for j, w in enumerate([6, 17, 46, 15, 10, 13, 13, 14, 13, 13, 11, 12], 1): lk.column_dimensions[L(j)].width = w
    lk['J1'] = 'Додаток 1 до Настанови (пункт 3.11)'; lk['J1'].font = f
    c = lk.cell(3, 1, meta.get('budova', meta.get('obekt', r.get('name', '')))); c.font = fin; c.fill = YEL
    lk.merge_cells('A3:F3'); lk['A4'] = "(найменування об'єкта будівництва)"; lk['A4'].font = Font(name=FN, size=9, italic=True)
    lk.cell(6, 1, f"Локальний кошторис на будівельні роботи № {meta.get('kosht_no', '1')}").font = fh; lk.merge_cells('A6:L6'); lk['A6'].alignment = CW
    c = lk.cell(7, 1, 'на ' + meta.get('roboty', r.get('name', ''))); c.font = fin; c.fill = YEL; lk.merge_cells('A7:L7'); lk['A7'].alignment = CW
    lk.cell(9, 1, 'Основа: ' + meta.get('osnova', 'креслення (специфікації) № ____')).font = f
    lk.cell(13, 1, f"Складений в поточних цінах станом на «{meta.get('na_datu', r['date'])}»").font = f
    h0 = 15
    hd = [(1, '№ Ч.ч.'), (2, 'Обґрунтування (шифр норми)'), (3, 'Найменування робіт і витрат'), (4, 'Одиниця виміру'), (5, 'Кількість')]
    for j, t in hd:
        lk.cell(h0, j, t); lk.merge_cells(start_row=h0, start_column=j, end_row=h0 + 2, end_column=j)
    lk.cell(h0, 6, 'Вартість одиниці, грн'); lk.merge_cells(start_row=h0, start_column=6, end_row=h0, end_column=7)
    lk.cell(h0 + 1, 6, 'Всього'); lk.cell(h0 + 2, 6, 'заробітної плати')
    lk.cell(h0 + 1, 7, 'Експлуатації машин'); lk.cell(h0 + 2, 7, 'в тому числі заробітної плати')
    lk.cell(h0, 8, 'Загальна вартість, грн'); lk.merge_cells(start_row=h0, start_column=8, end_row=h0, end_column=10)
    lk.cell(h0 + 1, 8, 'Всього'); lk.merge_cells(start_row=h0 + 1, start_column=8, end_row=h0 + 2, end_column=8)
    lk.cell(h0 + 1, 9, 'заробітної плати'); lk.merge_cells(start_row=h0 + 1, start_column=9, end_row=h0 + 2, end_column=9)
    lk.cell(h0 + 1, 10, 'Експлуатації машин'); lk.cell(h0 + 2, 10, 'в тому числі заробітної плати')
    lk.cell(h0, 11, 'Витрати труда робітників, люд.год, не зайнятих обслуговуванням машин / тих, що обслуговують машини'); lk.merge_cells(start_row=h0, start_column=11, end_row=h0, end_column=12)
    lk.cell(h0 + 1, 11, 'на одиницю'); lk.merge_cells(start_row=h0 + 1, start_column=11, end_row=h0 + 2, end_column=11)
    lk.cell(h0 + 1, 12, 'всього'); lk.merge_cells(start_row=h0 + 1, start_column=12, end_row=h0 + 2, end_column=12)
    for rr_ in range(h0, h0 + 4):
        for j in range(1, 13):
            c = lk.cell(rr_, j); c.font = f; c.alignment = CW; c.border = B
    for j in range(1, 13): lk.cell(h0 + 3, j, j)
    lk.row_dimensions[h0].height = 62; lk.row_dimensions[h0 + 2].height = 42
    row = h0 + 4; first = row; prow = []
    for pn, x in enumerate(r['rows'], 1):
        a, b = row, row + 1
        lk.cell(a, 1, pn); lk.cell(a, 2, f"{x['zb']} {x['c']}".strip()); lk.cell(a, 3, x['n'] + (f" [{x['k_note']}]" if x.get('k_note') else '')); lk.cell(a, 4, x['unit']); lk.cell(a, 5, x['q'])
        lk.cell(a, 6, f"=ROUND(SUMIFS({R('G')},{R('A')},A{a})/E{a},2)")
        lk.cell(b, 6, f"=ROUND(SUMIFS({R('G')},{R('A')},A{a},{R('H')},\"ЗП\")/E{a},2)")
        lk.cell(a, 7, f"=ROUND(SUMIFS({R('G')},{R('A')},A{a},{R('H')},\"маш\")/E{a},2)")
        lk.cell(b, 7, f"=ROUND(SUMIFS({R('I')},{R('A')},A{a})/E{a},2)")
        lk.cell(a, 8, f'=ROUND(E{a}*F{a},2)'); lk.cell(a, 9, f'=ROUND(E{a}*F{b},2)')
        lk.cell(a, 10, f'=ROUND(E{a}*G{a},2)'); lk.cell(b, 10, f'=ROUND(E{a}*G{b},2)')
        lk.cell(a, 11, f"=ROUND(L{a}/E{a},4)"); lk.cell(b, 11, f"=ROUND(L{b}/E{a},4)")
        lk.cell(a, 12, f"=SUMIFS({R('E')},{R('A')},A{a},{R('H')},\"ЗП\")"); lk.cell(b, 12, x['lab3_h'])
        for j in (1, 2, 3, 4, 5, 8, 9):
            lk.merge_cells(start_row=a, start_column=j, end_row=b, end_column=j)
        nl = max(math.ceil(len(x['n']) / 48), math.ceil(len(x['unit']) / 14), 2)
        lk.row_dimensions[a].height = max(14, nl * 13 - 14); lk.row_dimensions[b].height = 14
        prow.append(a); row += 2
    last = row - 1
    for rr_ in range(first, last + 1):
        for j in range(1, 13):
            c = lk.cell(rr_, j); c.font = f; c.border = B; c.alignment = WR
            if j >= 5: c.number_format = N2
        lk.cell(rr_, 5).number_format = N3; lk.cell(rr_, 11).number_format = '#,##0.0000'
    sumc = lambda col, rows_: '=' + '+'.join(f'{col}{a}' for a in rows_)
    def tline(name, frm, bold=False, col=8):
        global row
        lk.cell(row, 1, name); lk.merge_cells(start_row=row, start_column=1, end_row=row, end_column=7)
        lk.cell(row, col, frm)
        for j in range(1, 13):
            c = lk.cell(row, j); c.font = fb if bold else f; c.border = B
        lk.cell(row, col).number_format = N2
        row += 1; return row - 1
    lI = tline('Разом прямі витрати', f'=SUM(H{first}:H{last})', True)
    tline('   в тому числі:', None)
    lMat = tline('   вартість матеріалів, виробів і комплектів', f'=H{lI}-H{row + 1}-SUM(J{first}:J{last})+SUM(J{first}:J{last})-SUM(J{first}:J{last})')
    lZP = tline('   всього заробітна плата', f"={'+'.join(f'I{a}' for a in prow)}+{'+'.join(f'J{a + 1}' for a in prow)}")
    lk.cell(lMat, 8, f"=H{lI}-{'-'.join(f'I{a}' for a in prow)}-{'-'.join(f'J{a}' for a in prow)}")
    lZVV = tline('Загальновиробничі витрати', f"=ROUND(H{lI}*{P['zvv']}/100,2)")
    tline('   трудомісткість у загальновиробничих витратах', '—')
    tline('   заробітна плата у загальновиробничих витратах', '—')
    lAll = tline('Всього по кошторису', f'=H{lI}+H{lZVV}', True)
    lTr = tline('Кошторисна трудомісткість, люд.год', f"={'+'.join(f'L{a}+L{a + 1}' for a in prow)}")
    lZPk = tline('Кошторисна заробітна плата', f'=H{lZP}')
    lk.cell(lTr, 8).number_format = N2
    lk.cell(10, 5, 'Кошторисна вартість'); lk.cell(10, 8, f'=H{lAll}/1000'); lk.cell(10, 9, 'тис. грн')
    lk.cell(11, 5, 'Кошторисна трудомісткість'); lk.cell(11, 8, f'=H{lTr}/1000'); lk.cell(11, 9, 'тис. люд.год')
    lk.cell(12, 5, 'Кошторисна заробітна плата'); lk.cell(12, 8, f'=H{lZPk}/1000'); lk.cell(12, 9, 'тис. грн')
    grade = sum(x['grade'] * x['lab_h'] for x in r['rows']) / max(1e-9, sum(x['lab_h'] for x in r['rows'] if x.get('grade')))
    lk.cell(13, 5, 'Середній розряд робіт'); lk.cell(13, 8, round(grade, 1)); lk.cell(13, 9, 'розряд')
    for rr_ in (10, 11, 12, 13):
        for j in (5, 8, 9): lk.cell(rr_, j).font = f
        lk.cell(rr_, 8).number_format = '#,##0.000'
    lk.cell(13, 1).value = f"Складений в поточних цінах станом на «{meta.get('na_datu', r['date'])}»"
    row += 1
    lk.cell(row, 1, 'Склав ______________________ [посада, підпис (ініціали, прізвище)]').font = f
    lk.cell(row + 2, 1, 'Перевірив ______________________ [посада, підпис (ініціали, прізвище)]').font = f
    lk.print_title_rows = f'{h0}:{h0 + 3}'; lk.page_setup.orientation = 'landscape'
    lk.sheet_properties.pageSetUpPr.fitToPage = True; lk.page_setup.fitToWidth = 1; lk.page_setup.fitToHeight = 0

    # ---------- Відомість ресурсів (додаток 4) ----------
    vr = wb.create_sheet('Відомість ресурсів', 1)
    for j, w in enumerate([6, 16, 56, 10, 12, 13, 13, 13, 13], 1): vr.column_dimensions[L(j)].width = w
    vr['G1'] = 'Додаток 4 до Настанови (пункт 3.21)'; vr['G1'].font = f
    vr['A3'] = 'ВІДОМІСТЬ РЕСУРСІВ ДО ЛОКАЛЬНОГО КОШТОРИСУ'; vr['A3'].font = fh; vr.merge_cells('A3:I3'); vr['A3'].alignment = CW
    hd = ['№ Ч.ч.', 'Шифр ресурсу', 'Найменування', 'Одиниця виміру', 'Кількість', 'Поточна ціна за одиницю, грн', 'у тому числі: відпускна ціна, грн', 'транспортна складова, грн', 'заготівельно-складські витрати, грн']
    for j, t in enumerate(hd, 1):
        c = vr.cell(5, j, t); c.font = f; c.alignment = CW; c.border = B
        vr.cell(6, j, j).font = f; vr.cell(6, j).border = B; vr.cell(6, j).alignment = CW
    vr.row_dimensions[5].height = 55
    agg = collections.OrderedDict(); lab = 0; labg = 0; lab3 = 0
    for x in r['rows']:
        lab += x['lab_h']; labg += x['lab_h'] * x['grade']; lab3 += x['lab3_h']
        for code, nm, u, Q, price, s, note, *z in x['det']:
            if Q is None or price is None: continue
            kind = 'маш' if note == 'маш.год' else 'мат'
            key = (kind, code, u, round(price, 4))
            if key not in agg: agg[key] = [nm, 0.0]
            agg[key][1] += Q
    row = 7
    def sec(t):
        global row
        vr.cell(row, 1, t).font = fb; vr.merge_cells(start_row=row, start_column=1, end_row=row, end_column=9); vr.cell(row, 1).alignment = CW; row += 1
    def vline(n_, code, name, u, q, pr=None, split=False):
        global row
        vals = [n_, code, name, u, round(q, 4), pr]
        for j, v in enumerate(vals, 1): vr.cell(row, j, v)
        if split and pr is not None:
            tp = r['params'].get('transport_pct', 3) / 100; zp_ = r['params'].get('zsv_pct', 2) / 100
            vr.cell(row, 7, f'=ROUND(F{row}/{(1 + tp) * (1 + zp_)},2)')
            vr.cell(row, 8, f'=ROUND(G{row}*{tp},2)')
            vr.cell(row, 9, f'=F{row}-G{row}-H{row}')
        for j in range(1, 10):
            c = vr.cell(row, j); c.font = f; c.border = B; c.alignment = WR
            if j >= 5: c.number_format = N2
        vr.cell(row, 5).number_format = '#,##0.0000'
        row += 1
    sec('I. Витрати труда'); i_ = 1
    vline(i_, '', 'Витрати труда робітників-будівельників', 'люд.год', lab); i_ += 1
    vline(i_, '', 'Середній розряд робіт, що виконуються робітниками-будівельниками', 'розряд', round(labg / max(lab, 1e-9), 1)); i_ += 1
    vline(i_, '', 'Витрати труда робітників, зайнятих на керуванні та обслуговуванні машин', 'люд.год', lab3); i_ += 1
    sec('II. Будівельні машини і механізми')
    for (kind, code, u, pr), (nm, q) in agg.items():
        if kind == 'маш': vline(i_, code, nm, u, q, pr); i_ += 1
    sec('III. Будівельні матеріали, вироби та комплекти')
    for (kind, code, u, pr), (nm, q) in agg.items():
        if kind == 'мат': vline(i_, code if not code.startswith('П:') else 'за проєктом', nm + (' (енергоносії)' if u == 'маш.год' else ''), u, q, pr, split=(u != 'маш.год')); i_ += 1
    row += 1
    vr.cell(row, 1, f"Поточні ціни матеріальних ресурсів прийняті станом на {meta.get('na_datu', r['date'])}").font = f
    vr.cell(row + 1, 1, 'Машини в дужках у нормах (ручний механізований інструмент) — лише енергоносії, віднесені до матеріалів (Загальні вказівки, п.2.8).').font = Font(name=FN, size=9, italic=True)
    vr.cell(row + 3, 1, 'Склав ______________________ [посада, підпис (ініціали, прізвище)]').font = f
    vr.cell(row + 5, 1, 'Перевірив ______________________ [посада, підпис (ініціали, прізвище)]').font = f
    vr.print_title_rows = '5:6'; vr.sheet_properties.pageSetUpPr.fitToPage = True; vr.page_setup.fitToHeight = 0

    # ---------- Договірна ціна (додаток 30) ----------
    dc = wb.create_sheet('Договірна ціна', 2)
    for j, w in enumerate([7, 12, 52, 15, 15, 15], 1): dc.column_dimensions[L(j)].width = w
    dc['E1'] = 'Додаток 30 до Настанови (пункт 5.2)'; dc['E1'].font = f
    rows_h = [('Замовник', meta.get('zamovnyk', '')), ('Підрядник', meta.get('pidryadnyk', ''))]
    rr_ = 3
    for a, v in rows_h:
        dc.cell(rr_, 1, a).font = f; c = dc.cell(rr_, 3, v); c.font = fin; c.fill = YEL; rr_ += 1
    dc.cell(6, 1, 'ДОГОВІРНА ЦІНА').font = fh; dc.merge_cells('A6:F6'); dc['A6'].alignment = CW
    c = dc.cell(7, 1, 'на будівництво ' + meta.get('budova', meta.get('obekt', r.get('name', '')))); c.font = fin; c.fill = YEL; dc.merge_cells('A7:F7'); dc['A7'].alignment = CW
    dc.cell(8, 1, f"що здійснюється в {meta.get('rik', r['date'][:4])} році").font = f
    dc.cell(9, 1, f"Вид договірної ціны: {meta.get('vyd_ciny', 'динамічна')}".replace('ціны', 'ціни')).font = f
    dc.cell(10, 1, 'Визначена згідно з Настановою з визначення вартості будівництва (наказ Мінрегіону № 281 від 01.11.2021, зі змінами)').font = f
    dc.cell(11, 1, f"Складена в поточних цінах станом на «{meta.get('na_datu', r['date'])}»").font = f
    t0 = 13
    for j, t in [(1, '№ Ч.ч.'), (2, 'Обґрунтування'), (3, 'Найменування витрат'), (4, 'всього')]:
        dc.cell(t0, j, t); dc.merge_cells(start_row=t0, start_column=j, end_row=t0 + 1, end_column=j)
    dc.cell(t0, 5, 'у тому числі:'); dc.merge_cells(start_row=t0, start_column=5, end_row=t0, end_column=6)
    dc.cell(t0 + 1, 5, 'будівельних робіт'); dc.cell(t0 + 1, 6, 'інших витрат')
    dc.cell(t0 - 1, 4, 'Вартість, тис. грн').font = fb
    for j in range(1, 7):
        for k_ in (t0, t0 + 1):
            c = dc.cell(k_, j); c.font = f; c.alignment = CW; c.border = B
        dc.cell(t0 + 2, j, j).border = B; dc.cell(t0 + 2, j).alignment = CW; dc.cell(t0 + 2, j).font = f
    LK = "'Локальний кошторис'!"
    row = t0 + 3
    def dline(no, ob, name, bud, insh, bold=False):
        global row
        dc.cell(row, 1, no); dc.cell(row, 2, ob); dc.cell(row, 3, name)
        dc.cell(row, 5, bud); dc.cell(row, 6, insh)
        if not (bud is None and insh is None): dc.cell(row, 4, f'=E{row}+F{row}')
        for j in range(1, 7):
            c = dc.cell(row, j); c.font = fb if bold else f; c.border = B; c.alignment = WR
            if j >= 4: c.number_format = '#,##0.000'
        row += 1; return row - 1
    sec_ = lambda t: dline('', '', t, None, None, True)
    sec_('Розділ І. Будівельні роботи')
    d1 = dline('1', '', 'Прямі витрати', f'={LK}H{lI}/1000', 0)
    dline('', '', 'в т.ч.', None, None)
    dline('', 'Розр. № 1', 'Заробітна плата', f'={LK}H{lZP}/1000', 0)
    dline('', 'Розр. № 2', 'Вартість матеріальних ресурсів', f'={LK}H{lMat}/1000', 0)
    dline('', 'Розр. № 3', 'Вартість експлуатації будівельних машин та механізмів', f"=({'+'.join(f'{LK}J{a}' for a in prow)})/1000", 0)
    d2 = dline('2', 'Розр. № 4', 'Загальновиробничі витрати', f'={LK}H{lZVV}/1000', 0)
    d3 = dline('3', 'Розр. № 5', 'Кошти на зведення (пристосування) та розбирання титульних тимчасових будівель і споруд', f"={P['tymch']}/1000", 0)
    d4 = dline('4', 'Розр. № 6', 'Кошти на виконання будівельних робіт у зимовий період', f"={P['zym']}/1000", 0)
    d5 = dline('5', 'Розр. № 7', 'Кошти на виконання будівельних робіт у літній період', 0, 0)
    d6 = dline('6', 'Розр. № 8', 'Інші витрати', 0, f"={P['insh']}/1000")
    dR = dline('', '', 'Разом', f'=SUM(E{d1},E{d2}:E{d6})', f'=SUM(F{d1},F{d2}:F{d6})', True)
    d7 = dline('7', 'Розр. № 9', 'Прибуток', f"=ROUND(E{d1}*{P['prib']}/100,3)", 0)
    d8 = dline('8', 'Розр. № 10', 'Кошти на покриття адміністративних витрат будівельної організації', 0, f"=ROUND(E{d1}*{P['adm']}/100,3)")
    d9 = dline('9', 'Розр. № 11', 'Кошти на покриття ризиків', f"=ROUND(E{d1}*{P['riz']}/100,3)", 0)
    d10 = dline('10', 'Розр. № 12', 'Кошти на покриття додаткових витрат, пов’язаних з інфляційними процесами', f"=ROUND(E{d1}*{P['inf']}/100,3)", 0)
    dR2 = dline('', '', 'Разом (ч.ч.1 – 10)', f'=E{dR}+SUM(E{d7}:E{d10})', f'=F{dR}+SUM(F{d7}:F{d10})', True)
    d11 = dline('11', 'Розр. № 13', 'Податки, збори, обов’язкові платежі, встановлені чинним законодавством і не враховані складовими вартості будівництва (крім ПДВ)', 0, f"={P['podat']}/1000")
    dRI = dline('', '', 'Разом по розділу І', f'=E{dR2}+E{d11}', f'=F{dR2}+F{d11}', True)
    d12 = dline('12', '', 'Податок на додану вартість', 0, f"=ROUND(D{dRI}*0.2*{P['vat']},3)")
    dVI = dline('', '', 'Всього по розділу І', f'=E{dRI}+E{d12}', f'=F{dRI}+F{d12}', True)
    sec_('Розділ ІІ. Устаткування, меблі та інвентар')
    d13 = dline('13', 'Розр. № 14', 'Витрати на придбання та доставку устаткування на будову', 0, 0)
    dVII = dline('', '', 'Всього по розділу ІІ (з ПДВ)', f'=E{d13}', f'=F{d13}*(1+0.2*{P["vat"]})', True)
    dline('', '', 'Всього договірна ціна (р.І + р.ІІ)', f'=E{dVI}+E{dVII}', f'=F{dVI}+F{dVII}', True)
    row += 1
    dc.cell(row, 1, 'Керівник підприємства (організації) – замовника  ____________________').font = f
    dc.cell(row + 2, 1, 'Керівник (генеральної) підрядної організації  ____________________').font = f
    dc.sheet_properties.pageSetUpPr.fitToPage = True; dc.page_setup.fitToHeight = 0

wb.save(out); print('ok', out, 'позицій', len(r['rows']), 'рядків ресурсів', RL - 1)
