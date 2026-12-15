// Бот для власників: «створи задачу …» — справа одразу з'являється в «Обліку».
// З тексту беремо дату, час, об'єкт і виконавця; якщо об'єктів чи людей кілька — бот перепитує кнопками.
// Права ті самі, що в застосунку: общак на двох — лише власникам общаку; Дмитро не бачить і не створює справ общаку.
import { Fs } from "./firestore";
import { TOOLS, todayKyiv } from "./tools";
import { fold } from "./ownerbot";

type Ctx = { fs: Fs; props: { email: string; name?: string; duo: boolean }; env: any };
type Base = "trio" | "duo";
export type Draft = { title: string; date: string; from: string; to: string; site: string; siteName: string; base: Base; who: string; whoName: string };
type Opt = { id: string; name: string; base?: Base };
type Pending = { draft: Draft; ask: "site" | "who"; opts: Opt[]; whoOpts?: Opt[]; at: number };
export type BotReply = { text: string; kb?: string[][]; remove_kb?: boolean; task_id?: string };

const PEND_TTL = 1800, LAST_TTL = 1800;
const run = (name: string, a: any, c: Ctx) => { const t = TOOLS.find(x => x.name === name); if (!t) throw new Error(name); return t.run(a, c as any); };

// ---------- розпізнавання ----------
const END = String.raw`(?=$|[\s,.;:!?)»"])`;
const TRIGGER = new RegExp(String.raw`^\s*(?:(?:створи|створити|створіть|створюй|додай|додати|постав|поставити|запиши|записати|зроби|нова|нове|новая|новое|создай|создать|добавь|добавить|поставь|сделай)\s+)?(?:задачу|задача|задачі|завдання|справу|справа|задание|дело)${END}[\s:,.\-—–]*`, "i");
const REMIND = new RegExp(String.raw`^\s*(?:нагадай|нагадати|напомни|напомнить)(?:\s+(?:мені|мне|собі|себе))?${END}[\s:,.\-—–]*`, "i");
const UNDO = /^(скасуй|скасувати|видали|видалити|отмени|отменить|удали|удалить) (останню )?(последнюю )?(задачу|справу|задачи|задание)( останню| последнюю)?$/;

export const isTaskCommand = (text: string) => TRIGGER.test(text) || REMIND.test(text);

const MONTHS: [RegExp, number][] = [[/^(січ|янв)/, 1], [/^(лют|фев)/, 2], [/^(берез|март|марта)/, 3], [/^(квіт|апрел)/, 4], [/^(трав|мая|май)/, 5], [/^(черв|июн)/, 6],
  [/^(лип|июл)/, 7], [/^(серп|август)/, 8], [/^(верес|сентяб)/, 9], [/^(жовт|октяб)/, 10], [/^(листоп|нояб)/, 11], [/^(груд|декаб)/, 12]];
const WEEKDAYS: [RegExp, number][] = [[/^(понеділок|понеділка|понедельник|понедельника)$/i, 1], [/^(вівторок|вівторка|вторник|вторника)$/i, 2], [/^(середу|середа|середи|среду|среда|среды)$/i, 3],
  [/^(четвер|четверга|четверг)$/i, 4], [/^(п['’ʼ`]?ятницю|п['’ʼ`]?ятниця|п['’ʼ`]?ятниці|пятницу|пятница|пятницы)$/i, 5], [/^(суботу|субота|суботи|субботу|суббота|субботы)$/i, 6], [/^(неділю|неділя|неділі|воскресенье|воскресенья)$/i, 0]];
const WD_NAMES = ["нд", "пн", "вт", "ср", "чт", "пт", "сб"];

const addDays = (iso: string, n: number) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const wdOf = (iso: string) => new Date(iso + "T12:00:00Z").getUTCDay();
const pad = (n: number) => String(n).padStart(2, "0");
const hm = (h: number, m = 0) => h >= 0 && h <= 23 && m >= 0 && m <= 59 ? `${pad(h)}:${pad(m)}` : "";
const validDate = (y: number, m: number, d: number) => { const x = new Date(Date.UTC(y, m - 1, d)); return x.getUTCFullYear() === y && x.getUTCMonth() === m - 1 && x.getUTCDate() === d; };
// дата без року: якщо вже минула (більш ніж тиждень тому) — наступного року
function dayMonth(today: string, d: number, m: number, y?: number): string {
  let yy = y ? (y < 100 ? 2000 + y : y) : +today.slice(0, 4);
  if (!validDate(yy, m, d)) return "";
  let iso = `${yy}-${pad(m)}-${pad(d)}`;
  if (!y && iso < addDays(today, -7)) { yy++; if (!validDate(yy, m, d)) return ""; iso = `${yy}-${pad(m)}-${pad(d)}`; }
  return iso;
}

export type Parsed = { title: string; date: string; from: string; to: string; rest: string };
// дата й час із тексту; що розпізнали — вирізаємо з назви
export function parseWhen(src: string, today: string): Parsed {
  let s = " " + src.replace(/\s+/g, " ") + " "; let date = "", from = "", to = "";
  // перебираємо всі збіги (і ті, що перекриваються); перший, який підійшов, вирізаємо
  const cut = (re: RegExp, f: (m: RegExpExecArray) => boolean) => { const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g"); let m: RegExpExecArray | null;
    while ((m = g.exec(s))) { if (f(m)) { s = s.slice(0, m.index) + " " + s.slice(m.index + m[0].length); return; } g.lastIndex = m.index + 1; } };
  const P = String.raw`(?:на|до|к|у|в|во|з|с|по)\s+`;
  // час: «з 9 до 12», «до 15:00», «о 10», «о 10:30», «в 10:00», «на 9 годину», «о 7 вечора»
  const HS = String.raw`(?:\s*(?:год\S*|час\S*|ранку|утра|вечора|вечера|дня))?`;
  const pm = (h: number, tail: string) => /вечор|вечер/i.test(tail || "") && h < 12 ? h + 12 : h;
  cut(new RegExp(String.raw`\s(?:з|с|от)\s+(\d{1,2})(?:[:.](\d{2}))?\s*(?:до|по|-|–|—)\s*(\d{1,2})(?:[:.](\d{2}))?(${HS})` + END, "i"),
    m => { const a = hm(+m[1], +(m[2] || 0)), b = hm(pm(+m[3], m[5]), +(m[4] || 0)); if (!a || !b || a >= b) return false; from = a; to = b; return true; });
  if (!from) cut(new RegExp(String.raw`\sдо\s+(\d{1,2})(?::(\d{2})|(\s*(?:год\S*|час\S*|ранку|утра|вечора|вечера)))` + END, "i"),
    m => { const t = hm(pm(+m[1], m[3]), +(m[2] || 0)); if (!t) return false; to = t; return true; });
  if (!from && !to) cut(new RegExp(String.raw`\s(?:о|об)\s+(\d{1,2})(?:[:.](\d{2}))?(${HS})` + END, "i"),
    m => { const t = hm(pm(+m[1], m[3]), +(m[2] || 0)); if (!t) return false; from = t; return true; });
  if (!from && !to) cut(new RegExp(String.raw`\s(?:в|во|на|к)\s+(\d{1,2})(?::(\d{2})(${HS})|(\s*(?:год\S*|час\S*|ранку|утра|вечора|вечера)))` + END, "i"),
    m => { const t = hm(pm(+m[1], m[3] || m[4]), +(m[2] || 0)); if (!t) return false; from = t; return true; });
  if (!from && !to) cut(/\s(\d{1,2}):(\d{2})(?=$|[\s,.;!?])/, m => { const t = hm(+m[1], +m[2]); if (!t) return false; from = t; return true; });
  // дата
  cut(new RegExp(String.raw`\s(?:${P})?(післязавтра|послезавтра|позавтра)` + END, "i"), () => { date = addDays(today, 2); return true; });
  if (!date) cut(new RegExp(String.raw`\s(?:${P})?(завтра)` + END, "i"), () => { date = addDays(today, 1); return true; });
  if (!date) cut(new RegExp(String.raw`\s(?:${P})?(сьогодні|сегодня|сьогодня)` + END, "i"), () => { date = today; return true; });
  if (!date) cut(new RegExp(String.raw`\s(?:${P})?через\s+(\d{1,2}|один|одну|два|дві|две|три|чотири|четыре|п['’ʼ]?ять|пять|тиждень|неделю)\s*(дн\S*|день|тиж\S*|нед\S*)?` + END, "i"), m => {
    const words: Record<string, number> = { один: 1, одну: 1, два: 2, дві: 2, две: 2, три: 3, чотири: 4, четыре: 4, пять: 5, "пʼять": 5, "п'ять": 5, "п’ять": 5 };
    let n = /^\d+$/.test(m[1]) ? +m[1] : /^(тиждень|неделю)$/i.test(m[1]) ? 7 : words[m[1].toLowerCase()] || 0;
    if (/^(тиж|нед)/i.test(m[2] || "") && !/^(тиждень|неделю)$/i.test(m[1])) n *= 7;
    if (!(n > 0 && n <= 120)) return false; date = addDays(today, n); return true; });
  // «15.12», «на 5.1», «05.01.2027»; «2.5» без прийменника — це, мабуть, кількість, не дата
  if (!date) cut(new RegExp(String.raw`\s(${P})?(\d{1,2})[./](\d{1,2})(?:[./](\d{4}|\d{2}))?` + END, "i"), m => {
    if (!m[1] && !m[4] && m[3].length < 2) return false; const d = dayMonth(today, +m[2], +m[3], m[4] ? +m[4] : undefined); if (!d) return false; date = d; return true; });
  if (!date) cut(new RegExp(String.raw`\s(?:${P})?(\d{1,2})\s+([а-яіїєґё]+)(?:\s+(\d{4}))?` + END, "i"), m => {
    const mo = MONTHS.find(([re]) => re.test(m[2].toLowerCase())); if (!mo) return false; const d = dayMonth(today, +m[1], mo[1], m[3] ? +m[3] : undefined); if (!d) return false; date = d; return true; });
  if (!date) cut(new RegExp(String.raw`\s(?:(?:на|до|к|у|в|во|в\s+цю|в\s+эту|у\s+цю|наступн\S*|следующ\S*)\s+)*([а-яіїєґё'’ʼ]+)` + END, "i"), m => {
    const wd = WEEKDAYS.find(([re]) => re.test(m[1])); if (!wd) return false;
    let n = (wd[1] - wdOf(today) + 7) % 7; if (n === 0) n = 7; date = addDays(today, n); return true; });
  const title = s.replace(/\s+/g, " ").replace(/\s+([,.;:!?])/g, "$1").replace(/^[\s,.;:\-—–]+|[\s,;:\-—–]+$/g, "").trim();
  return { title, date: date || today, from, to, rest: s };
}

// ---------- пошук об'єкта й людей ----------
const ALIAS: Record<string, string[]> = {
  евген: ["женя", "жека", "евгений"], олександр: ["саша", "сашко", "александр", "шура"], олексий: ["леша", "льоша", "алексей", "олекса"], володимир: ["вова", "володя", "владимир"],
  дмитро: ["дима", "дмитрий", "митя"], сергий: ["серега", "серьожа", "сережа", "сергей"], наталия: ["наташа", "наталья", "натали"], натали: ["наташа"], анатолий: ["толя", "толик", "анатолич"],
  максим: ["макс"], микола: ["коля", "николай", "миколай"], иван: ["ваня"], андрий: ["андрей", "андрюха"], виталий: ["виталик", "витя"], виктор: ["витя"], юрий: ["юра"], богдан: ["богдан"],
  ярослав: ["ярик", "слава"], владислав: ["влад", "слава"], василь: ["вася", "василий"], петро: ["петя", "петр"], михайло: ["миша", "михаил"], роман: ["рома"], руслан: ["руся"],
  олег: ["олежка"], павло: ["паша", "павел"], тарас: ["тарас"], ирина: ["ира"], олена: ["лена", "елена"], оксана: ["оксана"], тетяна: ["таня", "татьяна"], людмила: ["люда"], валентина: ["валя"],
};
// ім'я з урахуванням відмінків: основа без кінцевих голосних («женя» → «жен»), далі до 3 літер закінчення («жені», «женею»)
const stemOf = (w: string) => { const s = w.replace(/[аеиоуюяй]+$/, ""); return s.length >= 3 ? s : w.slice(0, 3); };
const nmatch = (t: string, k: string) => { if (t.length < 3 || k.length < 3) return false; const st = stemOf(k); return t.startsWith(st) && t.length - st.length <= 3; };
// назва об'єкта: збіг перших 4 літер («медиону» = «медион»)
const wmatch = (t: string, w: string) => {
  if (t.length < 3 || w.length < 3) return false;
  if (w.length <= 4) return t.slice(0, 3) === w.slice(0, 3) && t.length <= w.length + 3;
  return t.slice(0, 4) === w.slice(0, 4) && Math.abs(t.length - w.length) <= 4;
};
// у «Обліку» ім'я йде першим, далі прізвище чи примітка («Максим плитка медіон»): шукаємо за ім'ям, решта слів лише уточнює
const nameKeys = (name: string) => { const w = fold(name).split(" ").filter(Boolean)[0] || ""; return w.length >= 3 ? [w, ...(ALIAS[w] || [])] : []; };
const nameRest = (name: string) => fold(name).split(" ").filter(Boolean).slice(1).filter(w => w.length >= 3);

const SITE_PREP = /^(на|в|у|во|по|з|зи|из|с|со|обект|объект|обекти|обекте|обекту|обекта)$/;
const STOP = new Set(["обект", "объект", "обекти", "обекте", "обекту", "обекта", "склад", "складу", "складі", "складе"]);
// кандидати в назву об'єкта: до 3 слів після «на / в / у / по / об'єкт»
function sitePhrases(tokens: string[]) {
  const out: number[][] = [];
  tokens.forEach((t, i) => { if (SITE_PREP.test(t)) { const idx: number[] = []; for (let j = i + 1; j < tokens.length && idx.length < 3; j++) { if (SITE_PREP.test(tokens[j]) && !STOP.has(tokens[j])) break; if (!STOP.has(tokens[j])) idx.push(j); } if (idx.length) out.push(idx); } });
  return out;
}

async function findSiteIn(c: Ctx, tokens: string[]): Promise<{ one?: Opt & { used: number[] }; many?: Opt[] }> {
  const phrases = sitePhrases(tokens); if (!phrases.length) return {};
  const all: any[] = (await run("oblik_find_sites", { active_only: true }, c)).filter((s: any) => !s.test); // лише активні: «на балкон» — не старий об'єкт «балкон»
  let best: { s: any; sc: number; used: number[] }[] = [];
  for (const s of all) {
    const ws = fold(s.name).split(" ").filter(w => w.length >= 3); if (!ws.length) continue;
    for (const ph of phrases) {
      const used = ph.filter(i => ws.some(w => wmatch(tokens[i], w))); if (!used.length || used[0] !== ph[0]) continue; // назва одразу після прийменника
      const sc = used.length / ws.length + used.length; best.push({ s, sc, used });
    }
  }
  if (!best.length) return {};
  const top = Math.max(...best.map(x => x.sc)); best = best.filter(x => x.sc === top);
  const uniq = new Map<string, { s: any; used: number[] }>(); for (const x of best) uniq.set(x.s.base + ":" + x.s.id, x);
  let list = [...uniq.values()];
  if (list.length === 1) { const x = list[0]; return { one: { id: x.s.id, name: x.s.name, base: x.s.base, used: x.used } }; }
  return { many: list.slice(0, 8).map(x => ({ id: x.s.id, name: x.s.name, base: x.s.base })) };
}

const SELF = /^(мени|мне|меня|себе|соби|я)$/;
async function findWho(c: Ctx, tokens: string[], skip: Set<number>, meId: string): Promise<{ one?: Opt; many?: Opt[]; self?: boolean }> {
  const people = (await c.fs.all("people")).filter((p: any) => !p.test && p.active !== false && (p.role === "owner" || p.role === "worker" || !p.role));
  const free = tokens.map((t, i) => skip.has(i) ? "" : t);
  const self = free.some(t => SELF.test(t));
  const hits = people.filter((p: any) => nameKeys(p.name).some(k => free.some(t => t && nmatch(t, k))))
    .map((p: any) => ({ p, sc: 1 + nameRest(p.name).filter(w => free.some(t => t && nmatch(t, w))).length }));
  if (!hits.length) return self ? { self: true } : {};
  const top = Math.max(...hits.map(x => x.sc)); let list = hits.filter(x => x.sc === top);
  // «Андрію» — це власник Андрій, а не «Андрій борода»: за рівного збігу лише за ім'ям перевага власнику
  if (list.length > 1 && top === 1) { const own = list.filter(x => x.p.role === "owner"); if (own.length === 1) list = own; }
  if (list.length === 1) return { one: { id: list[0].p.id, name: list[0].p.name } };
  return { many: list.slice(0, 8).map(x => ({ id: x.p.id, name: x.p.name })) };
}

// ---------- відповіді ----------
const fmtDate = (iso: string, today: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)} (${WD_NAMES[wdOf(iso)]})${iso === today ? ", сьогодні" : iso === addDays(today, 1) ? ", завтра" : ""}`;
const optKb = (opts: Opt[], none: string) => [...opts.map((o, i) => [`${i + 1}. ${o.name}`]), [none, "Скасувати"]];

async function create(c: Ctx, d: Draft, me: { id: string; name: string }, chatId: string): Promise<BotReply> {
  if (d.base === "duo" && !c.props.duo) throw new Error("Немає доступу до общаку на двох.");
  const coll = d.base === "duo" ? "duo_tasks" : "tasks"; const now = Date.now();
  const data = { title: d.title.slice(0, 2000), tools: "", mats: "", date: d.date, from: d.from, to: d.to, who: d.who, site: d.site, priv: "", done: false,
    by: "tgbot", byName: `${me.name} (Telegram)`, viaTelegram: true, createdAt: now, updatedAt: now };
  const id = await c.fs.add(coll, data);
  try { await c.fs.add(d.base === "duo" ? "duo_claude_log" : "claude_log", { action: "tg create_task", ref: id, data: JSON.stringify(data).slice(0, 4000), who: c.props.email, at: now }); } catch (_) {}
  await c.env.OAUTH_KV?.put("tg:last:" + chatId, JSON.stringify({ id, base: d.base, at: now }), { expirationTtl: LAST_TTL });
  const today = todayKyiv(); const time = d.from && d.to ? `, ${d.from}–${d.to}` : d.from ? `, з ${d.from}` : d.to ? `, до ${d.to}` : "";
  const lines = ["✅ Задачу створено в «Обліку»:", `📝 ${d.title}`, `📅 ${fmtDate(d.date, today)}${time}`];
  lines.push(`🏗 ${d.siteName || "без об'єкта"}`); lines.push(`👤 ${d.whoName || "без виконавця"}`);
  lines.push("Щоб прибрати її, напиши «скасуй задачу» протягом 30 хв.");
  return { text: lines.join("\n"), remove_kb: true, task_id: id };
}

async function askOrCreate(c: Ctx, d: Draft, whoOpts: Opt[] | undefined, me: { id: string; name: string }, chatId: string): Promise<BotReply> {
  if (whoOpts?.length) {
    await c.env.OAUTH_KV?.put("tg:pend:" + chatId, JSON.stringify({ draft: d, ask: "who", opts: whoOpts, at: Date.now() } as Pending), { expirationTtl: PEND_TTL });
    return { text: `Кому задача «${d.title}»? Знайшов кількох людей — вибери кнопкою або напиши номер:\n` + whoOpts.map((o, i) => `${i + 1}. ${o.name}`).join("\n"), kb: optKb(whoOpts, "Без виконавця") };
  }
  return create(c, d, me, chatId);
}

const pick = (text: string, opts: Opt[]): Opt | "none" | "cancel" | null => {
  const t = fold(text);
  if (/^(скасувати|скасуй|отмена|отменить|отмени|ни|нет|не треба|не надо)$/.test(t)) return "cancel";
  if (/^(0|без обекта|без объекта|без виконавця|без исполнителя|без людини|ниякого|никакого)$/.test(t)) return "none";
  const n = /^(\d{1,2})\b/.exec(t); if (n && +n[1] >= 1 && +n[1] <= opts.length) return opts[+n[1] - 1];
  const byName = opts.filter(o => fold(o.name) === t || fold(o.name).startsWith(t) && t.length >= 3); return byName.length === 1 ? byName[0] : null;
};

// головний вхід: відповідь бота, або null — повідомлення не про задачу
export async function ownerTask(text: string, c: Ctx, me: { id: string; name: string }, chatId: string): Promise<BotReply | null> {
  const kv = c.env.OAUTH_KV; const raw = String(text || "").trim(); if (!raw) return null;
  // відповідь на уточнення (кнопка або номер)
  const pendRaw = kv && await kv.get("tg:pend:" + chatId);
  if (pendRaw) {
    const P: Pending = JSON.parse(pendRaw); const ch = pick(raw, P.opts);
    if (ch) {
      await kv.delete("tg:pend:" + chatId);
      if (ch === "cancel") return { text: "Добре, задачу не створюю.", remove_kb: true };
      const d = { ...P.draft };
      if (P.ask === "site") { if (ch !== "none") { d.site = ch.id; d.siteName = ch.name; d.base = ch.base || "trio"; } return askOrCreate(c, d, P.whoOpts, me, chatId); }
      if (ch !== "none") { d.who = ch.id; d.whoName = ch.name; } else { d.who = ""; d.whoName = ""; }
      return create(c, d, me, chatId);
    }
    await kv.delete("tg:pend:" + chatId); // написали щось інше — уточнення скасовується
  }
  const f = fold(raw);
  if (UNDO.test(f)) {
    const last = kv && await kv.get("tg:last:" + chatId);
    if (!last) return { text: "Нещодавно створених через бота задач немає (скасувати можна протягом 30 хв). Решту видаляй у застосунку.", remove_kb: true };
    const L = JSON.parse(last); if (L.base === "duo" && !c.props.duo) return null;
    const coll = L.base === "duo" ? "duo_tasks" : "tasks"; const t = await c.fs.get(coll, L.id).catch(() => null);
    await kv.delete("tg:last:" + chatId);
    if (!t) return { text: "Цієї задачі вже немає в «Обліку».", remove_kb: true };
    await c.fs.delete(coll, L.id);
    try { await c.fs.add(L.base === "duo" ? "duo_claude_log" : "claude_log", { action: "tg undo_task", ref: L.id, data: JSON.stringify(t).slice(0, 4000), who: c.props.email, at: Date.now() }); } catch (_) {}
    return { text: `🗑 Задачу «${t.title}» прибрав з «Обліку».`, remove_kb: true };
  }
  const tm = TRIGGER.exec(raw), rm = tm ? null : REMIND.exec(raw);
  if (!tm && !rm) return null;
  const body = raw.slice((tm || rm)![0].length).trim();
  if (!body) return { text: "Напиши, що зробити, одним повідомленням. Наприклад:\n«створи задачу Жені привезти клей на Медион завтра о 9»\n«нагадай у п'ятницю подзвонити замовнику Посаду»" };
  const today = todayKyiv(); const p = parseWhen(body, today);
  const tokens = fold(p.rest).split(" ").filter(Boolean);
  const site = await findSiteIn(c, tokens);
  const who = rm ? { one: me.id ? { id: me.id, name: me.name } : undefined } as { one?: Opt; many?: Opt[]; self?: boolean } : await findWho(c, tokens, new Set(site.one?.used || []), me.id);
  let title = p.title.replace(/^(мені|мне|собі|себе)\s+/i, "") || body; title = title.charAt(0).toUpperCase() + title.slice(1);
  const d: Draft = { title, date: p.date, from: p.from, to: p.to, site: site.one?.id || "", siteName: site.one?.name || "", base: site.one?.base || "trio",
    who: who.one?.id || (who.many ? "" : me.id), whoName: who.one?.name || (who.many ? "" : me.name) };
  if (site.many) {
    await kv?.put("tg:pend:" + chatId, JSON.stringify({ draft: d, ask: "site", opts: site.many, whoOpts: who.many, at: Date.now() } as Pending), { expirationTtl: PEND_TTL });
    return { text: `На який об'єкт задача «${d.title}»? Знайшов кілька — вибери кнопкою або напиши номер:\n` + site.many.map((o, i) => `${i + 1}. ${o.name}`).join("\n"), kb: optKb(site.many, "Без об'єкта") };
  }
  return askOrCreate(c, d, who.many, me, chatId);
}
