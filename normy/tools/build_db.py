#!/usr/bin/env python3
"""Збирає компактну базу норм з результатів parse2.py.

out/<b|r>_<NN>.json → db/<РЕКНб|РЕКНр>-<NN>.json + db/index.json
Формат збірника:
  {
    "id": "РЕКНб-15", "title": "...", "order": "...",
    "groups": {"1": {"n": назва, "v": вимірник, "s": склад робіт}},
    "res": {"111-0105|т": ["Папір обгортковий…", "т"], ...},   # довідник ресурсів
    "norms": [{"c": шифр, "n": назва, "g": група, "l": праця, "r": розряд,
               "x": [[ключ_ресурсу, кількість, прапорці], ...]}]
  }
Прапорці: "e" — у дужках (не враховується в ціні норми), "p" — «за проєктом»/П.
"""
import json
import glob
import os
import re
import sys
from collections import Counter, defaultdict

TITLES_B = {
    1: "Земляні роботи", 2: "Гірничорозкривні роботи", 3: "Буропідривні роботи", 4: "Свердловини",
    5: "Пальові роботи. Опускні колодязі. Закріплення ґрунтів",
    6: "Бетонні та залізобетонні конструкції монолітні", 7: "Бетонні та залізобетонні конструкції збірні",
    8: "Конструкції з цегли та блоків", 9: "Металеві конструкції", 10: "Дерев'яні конструкції",
    11: "Підлоги", 12: "Покрівлі", 13: "Захист будівельних конструкцій та устаткування від корозії",
    14: "Конструкції в сільському будівництві", 15: "Оздоблювальні роботи", 16: "Трубопроводи внутрішні",
    17: "Водопровід і каналізація — внутрішнє обладнання", 18: "Опалення — внутрішнє обладнання",
    19: "Газопостачання — внутрішнє обладнання", 20: "Вентиляція та кондиціювання повітря",
    21: "Електроосвітлення будинків", 22: "Водопровід — зовнішні мережі", 23: "Каналізація — зовнішні мережі",
    24: "Теплопостачання та газопроводи — зовнішні мережі", 26: "Теплоізоляційні роботи",
    25: "Магістральні та промислові трубопроводи газонафтопродуктів", 27: "Автомобільні дороги",
    28: "Залізниці", 29: "Тунелі та метрополітени", 30: "Мости і труби", 31: "Аеродроми", 32: "Трамвайні колії",
    33: "Лінії електропередачі", 34: "Споруди зв'язку, радіомовлення і телебачення",
    36: "Земляні конструкції гідротехнічних споруд", 37: "Бетонні та залізобетонні конструкції гідротехнічних споруд",
    38: "Кам'яні конструкції гідротехнічних споруд", 39: "Металеві конструкції гідротехнічних споруд",
    40: "Дерев'яні конструкції гідротехнічних споруд", 41: "Гідроізоляційні роботи в гідротехнічних спорудах",
    42: "Берегоукріплювальні роботи", 43: "Судновозні колії стапелів та сліпів", 44: "Підводнобудівельні (водолазні) роботи",
    45: "Промислові печі і труби", 46: "Роботи при реконструкції будівель та споруд",
    47: "Озеленення. Захисні лісонасадження. Багаторічні плодові насадження",
}
TITLES_R = {
    1: "Земляні роботи", 2: "Фундаменти", 3: "Стіни", 4: "Перекриття", 5: "Перегородки", 6: "Прорізи",
    7: "Підлоги", 8: "Дахи, покрівлі", 9: "Сходи, ґанки", 10: "Пічні роботи", 11: "Штукатурні роботи",
    12: "Малярні роботи", 13: "Склярські, шпалерні та облицювальні роботи", 14: "Ліпні роботи",
    15: "Внутрішні санітарно-технічні роботи", 16: "Зовнішні інженерні мережі", 17: "Електромонтажні роботи",
    18: "Благоустрій", 19: "Ізоляційні роботи", 20: "Інші ремонтно-будівельні роботи",
}


def main(src_dir, dst_dir):
    os.makedirs(dst_dir, exist_ok=True)
    index = []
    for f in sorted(glob.glob(os.path.join(src_dir, "*.json"))):
        base = os.path.basename(f)[:-5]
        kind, num = base.split("_")
        num = int(num)
        d = json.load(open(f, encoding="utf-8"))
        if kind == "b":
            cid, title = "РЕКНб-%d" % num, TITLES_B.get(num, "")
            order = "КНУ РЕКНб, наказ Мінрегіону від 31.12.2021 № 374"
        else:
            cid, title = "РЕКНр-%d" % num, TITLES_R.get(num, "")
            order = "КНУ РЕКНр, наказ Мінрегіону від 15.06.2021 № 156"
        names = defaultdict(Counter)
        for n in d["norms"]:
            for r in n["res"]:
                key = r["c"] if r["c"] != "За проєктом" else "П:" + r["n"]
                names[key + "|" + r["u"]][r["n"]] += 1
        res = {k: [c.most_common(1)[0][0], k.rsplit("|", 1)[1]] for k, c in names.items()}
        norms = []
        for n in d["norms"]:
            xs = []
            for r in n["res"]:
                key = (r["c"] if r["c"] != "За проєктом" else "П:" + r["n"]) + "|" + r["u"]
                fl = ""
                if r.get("excl"):
                    fl += "e"
                if r.get("proj") or r["c"] == "За проєктом":
                    fl += "p"
                item = [key, r["q"]]
                if fl:
                    item.append(fl)
                xs.append(item)
            norms.append({"c": n["code"], "n": n["name"], "g": n["group"], "l": n["labor"], "r": n["grade"], "x": xs})
        groups = {g: {"n": v.get("name", ""), "v": v.get("vym", ""), "s": v.get("sklad", "")} for g, v in d["groups"].items()}
        out = {"id": cid, "title": title, "order": order, "groups": groups, "res": res, "norms": norms}
        path = os.path.join(dst_dir, cid + ".json")
        json.dump(out, open(path, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
        iss = Counter(x["type"] for x in d["issues"])
        index.append({"id": cid, "title": title, "norms": len(norms),
                      "rows": sum(len(n["x"]) for n in norms), "file": cid + ".json",
                      "kb": os.path.getsize(path) // 1024,
                      "issues": {k: v for k, v in iss.items() if k in ("no_values", "unit_inside", "extra_values")}})
    index.sort(key=lambda x: (x["id"].split("-")[0], int(x["id"].split("-")[1])))
    # покажчик для пошуку: [шифр, збірник, назва, вимірник]
    poshuk = []
    for x in index:
        dd = json.load(open(os.path.join(dst_dir, x["file"]), encoding="utf-8"))
        for n in dd["norms"]:
            poshuk.append([n["c"], x["id"], n["n"], dd["groups"].get(n["g"], {}).get("v", "")])
    json.dump(poshuk, open(os.path.join(dst_dir, "poshuk.json"), "w", encoding="utf-8"),
              ensure_ascii=False, separators=(",", ":"))
    json.dump({"collections": index}, open(os.path.join(dst_dir, "index.json"), "w", encoding="utf-8"),
              ensure_ascii=False, indent=1)
    print("збірників:", len(index), "норм:", sum(x["norms"] for x in index),
          "рядків:", sum(x["rows"] for x in index), "КБ:", sum(x["kb"] for x in index))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
