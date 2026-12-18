// Дії, які Claude може виконувати в «Обліку».
// Головне правило: общак на двох (колекції duo_*) — лише для тих, у кого props.duo === true (Андрій і Сергій).
import { Fs } from "./firestore";
import { tgApi, makeLink, ensureWebhook, isDuoPerson, isExt } from "./telegram";
import { searchContacts } from "./contacts";
import { NORMY_TOOLS } from "./normy";

export interface Props { email: string; name?: string; duo: boolean; gRefresh?: string; gScopes?: string }
export interface ToolEnv { GOOGLE_CLIENT_ID?: string; GOOGLE_CLIENT_SECRET?: string; OWNER_UID?: string; TELEGRAM_BOT_TOKEN?: string; DUO_EMAILS?: string; OAUTH_KV?: KVNamespace; ORIGIN?: string }
type Base = "trio" | "duo";
type Tool = { name: string; description: string; inputSchema: any; write?: boolean; run: (a: any, c: Ctx) => Promise<any> };
interface Ctx { fs: Fs; props: Props; env: ToolEnv }

// колекції, які в застосунку мають окрему копію в общаку на двох
const CLIENT_FIELDS = ["name", "short", "edrpou", "ipn", "address", "signerTitle", "signerName", "repText", "iban", "bank", "phone", "email", "note"];
const SPLIT = new Set(["fin", "sites", "tasks", "docs", "contracts", "photos", "offers", "kpdrafts", "files", "del", "log", "kbacts"]);
// що дозволено читати загальним запитом
const READABLE = new Set(["tools", "people", "tasks", "sites", "fin", "firmdocs", "docs", "contracts", "clients", "fops", "tenders", "moves", "partners", "inbox", "offers", "photos", "kbacts"]);

function bases(c: Ctx, base?: string): Base[] {
  if (base === "duo") { if (!c.props.duo) throw new Error("Немає доступу до общаку на двох."); return ["duo"]; }
  if (base === "trio") return ["trio"];
  return c.props.duo ? ["trio", "duo"] : ["trio"];
}
function col(c: Ctx, name: string, base: Base) {
  if (/^(demo_)?duo_/.test(name)) throw new Error("Пряме звернення до duo_ заборонене; вкажіть base.");
  if (base === "duo") { if (!c.props.duo) throw new Error("Немає доступу до общаку на двох."); return SPLIT.has(name) ? "duo_" + name : name; }
  return name;
}
const one = (c: Ctx, base?: string): Base => { const b = base || "trio"; if (b !== "trio" && b !== "duo") throw new Error("base: trio або duo"); bases(c, b); return b as Base; };

export function todayKyiv(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 864e5);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Kiev", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
const isDate = (s: any) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const isTime = (s: any) => s === undefined || s === "" || (typeof s === "string" && /^\d{2}:\d{2}$/.test(s));
const visible = (t: any, c: Ctx) => !t.priv || (!!c.env.OWNER_UID && t.priv === c.env.OWNER_UID);
const stamp = () => { const now = Date.now(); return { by: "claude", byName: "Claude", viaClaude: true, createdAt: now, updatedAt: now }; };

async function audit(c: Ctx, base: Base, action: string, ref: string, data: any) {
  // журнал дій Claude; для общаку — окрема колекція, щоб її не бачив Дмитро
  try { await c.fs.add(base === "duo" ? "duo_claude_log" : "claude_log", { action, ref, data: JSON.stringify(data).slice(0, 4000), who: c.props.email, at: Date.now() }); } catch (_) {}
}
const slimTask = (t: any, base: Base, sites: Map<string, string>, people: Map<string, string>) => ({
  id: t.id, base, date: t.date, time: t.from && t.to ? `${t.from}–${t.to}` : t.to ? "до " + t.to : t.from ? "з " + t.from : "",
  title: t.title, site: t.site ? sites.get(t.site) || t.site : "", who: t.who ? people.get(t.who) || t.who : "", done: !!t.done,
  tools: t.tools || undefined, mats: t.mats || undefined,
});
async function names(c: Ctx) {
  const sites = new Map<string, string>(); const people = new Map<string, string>();
  for (const b of bases(c)) for (const s of await c.fs.all(col(c, "sites", b))) sites.set(s.id, s.name);
  for (const p of await c.fs.all("people")) people.set(p.id, p.name);
  return { sites, people };
}

const OVERDUE_DAYS = 45;

const BASE_TOOLS: Tool[] = [
  {
    name: "oblik_my_day",
    description: "Мій день в «Обліку»: справи на дату (за замовчуванням сьогодні, Київ) і прострочені невиконані, справи на завтра, що треба привезти на активні об'єкти, нові повідомлення від працівників.",
    inputSchema: { type: "object", properties: { date: { type: "string", description: "YYYY-MM-DD" } } },
    run: async (a, c) => {
      const td = isDate(a.date) ? a.date : todayKyiv(); const tm = new Date(Date.parse(td + "T12:00:00Z") + 864e5).toISOString().slice(0, 10);
      const { sites, people } = await names(c); const out: any = { date: td, tasks: [], tomorrow: [], deliver: [], inbox: [] };
      for (const b of bases(c)) {
        // не всі справи за всю історію: вікно останніх тижнів + невиконані старші (done == false)
        const from = new Date(Date.parse(td + "T12:00:00Z") - OVERDUE_DAYS * 864e5).toISOString().slice(0, 10);
        const byId = new Map<string, any>();
        for (const t of await c.fs.query(col(c, "tasks", b), [["date", "GREATER_THAN_OR_EQUAL", from], ["date", "LESS_THAN_OR_EQUAL", tm]], 1000)) byId.set(t.id, t);
        for (const t of await c.fs.query(col(c, "tasks", b), [["done", "EQUAL", false]], 500)) if (t.date && t.date <= tm) byId.set(t.id, t);
        const all = [...byId.values()].filter(t => visible(t, c));
        out.tasks.push(...all.filter(t => t.date === td || (t.date < td && !t.done)).map(t => slimTask(t, b, sites, people)));
        out.tomorrow.push(...all.filter(t => t.date === tm).map(t => slimTask(t, b, sites, people)));
        for (const s of await c.fs.all(col(c, "sites", b))) {
          if (s.type === "warehouse" || s.active === false) continue;
          const l = (s.needs || []).filter((n: any) => !n.done).map((n: any) => ({ name: n.name, qty: n.qty, kind: n.kind || "tool", ordered: !!n.ordered }));
          if (l.length) out.deliver.push({ site: s.name, site_id: s.id, base: b, items: l });
        }
      }
      const since = Date.now() - 3 * 864e5;
      out.inbox = (await c.fs.query("inbox", [], 40, ["at", "DESCENDING"])).filter(m => (+m.at || +m.createdAt || 0) > since).slice(0, 30)
        .map(m => ({ id: m.id, from: m.byName || m.from || m.name || "", text: String(m.text || m.note || m.title || "").slice(0, 300), at: m.at || m.createdAt }));
      return out;
    },
  },
  {
    name: "oblik_find_sites",
    description: "Знайти об'єкти (будівельні об'єкти й склади) за назвою або замовником. Повертає id, базу (trio — на трьох, duo — общак на двох), назву, замовника, чи активний.",
    inputSchema: { type: "object", properties: { query: { type: "string" }, active_only: { type: "boolean", default: true }, base: { type: "string", enum: ["trio", "duo"] } } },
    run: async (a, c) => {
      const q = String(a.query || "").toLowerCase(); const out: any[] = [];
      for (const b of bases(c, a.base)) for (const s of await c.fs.all(col(c, "sites", b))) {
        if (a.active_only !== false && s.active === false) continue;
        if (q && !`${s.name} ${s.customer || ""} ${s.note || ""}`.toLowerCase().includes(q)) continue;
        out.push({ id: s.id, base: b, name: s.name, type: s.type || "site", customer: s.customer || "", active: s.active !== false, rooms: (s.rooms || []).length, test: !!s.test, has_place: !!s.geo });
      }
      return out.slice(0, 100);
    },
  },
  {
    name: "oblik_get_site",
    description: "Повна картка об'єкта: замовник, контакти, договір, приміщення з розмірами (rooms), що треба привезти (needs), відкриті справи, підсумок фінансів по об'єкту.",
    inputSchema: { type: "object", required: ["site_id"], properties: { site_id: { type: "string" }, base: { type: "string", enum: ["trio", "duo"] } } },
    run: async (a, c) => {
      const b = one(c, a.base); const s: any = await c.fs.get(col(c, "sites", b), a.site_id);
      if (!s) throw new Error("Об'єкт не знайдено в базі " + b);
      const { sites, people } = await names(c);
      const tasks = (await c.fs.query(col(c, "tasks", b), [["site", "EQUAL", a.site_id]], 500)).filter(t => visible(t, c) && !t.done).map(t => slimTask(t, b, sites, people));
      const fin: Record<string, number> = {};
      for (const f of await c.fs.query(col(c, "fin", b), [["site", "EQUAL", a.site_id]], 5000)) { const k = `${f.type}${f.kind ? " · " + f.kind : ""}`; fin[k] = (fin[k] || 0) + (+f.amount || 0); }
      return { ...s, base: b, open_tasks: tasks, finance_by_type: fin };
    },
  },
  {
    name: "oblik_list_people",
    description: "Люди в «Обліку»: власники, працівники, бригади, підсобники. Для пошуку id виконавця.",
    inputSchema: { type: "object", properties: { query: { type: "string" } } },
    run: async (a, c) => {
      const q = String(a.query || "").toLowerCase();
      return (await c.fs.all("people")).filter(p => !q || String(p.name || "").toLowerCase().includes(q))
        .map(p => ({ id: p.id, name: p.name, role: p.role || "", crew: !!p.crew, helper: !!p.helper, phone: p.phone || p.tel || "" })).slice(0, 200);
    },
  },
  {
    name: "oblik_list_tasks",
    description: "Справи за період (від–до, YYYY-MM-DD), можна для одного об'єкта.",
    inputSchema: { type: "object", required: ["from", "to"], properties: { from: { type: "string" }, to: { type: "string" }, site_id: { type: "string" }, include_done: { type: "boolean", default: true }, base: { type: "string", enum: ["trio", "duo"] } } },
    run: async (a, c) => {
      if (!isDate(a.from) || !isDate(a.to)) throw new Error("from і to у форматі YYYY-MM-DD");
      const { sites, people } = await names(c); const out: any[] = [];
      for (const b of bases(c, a.base)) {
        const w: [string, string, any][] = [["date", "GREATER_THAN_OR_EQUAL", a.from], ["date", "LESS_THAN_OR_EQUAL", a.to]];
        for (const t of await c.fs.query(col(c, "tasks", b), w, 1000)) {
          if (!visible(t, c) || (a.site_id && t.site !== a.site_id) || (a.include_done === false && t.done)) continue;
          out.push(slimTask(t, b, sites, people));
        }
      }
      return out.sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time));
    },
  },
  {
    name: "oblik_create_task",
    description: "Створити справу в «Обліку» (з'явиться на вкладці «Сьогодні» на вказану дату). Кілька пунктів — заголовок із двокрапкою і пункти з нового рядка.",
    write: true,
    inputSchema: { type: "object", required: ["title", "date"], properties: {
      title: { type: "string" }, date: { type: "string", description: "YYYY-MM-DD" }, time_from: { type: "string", description: "HH:MM" }, time_to: { type: "string", description: "HH:MM" },
      site_id: { type: "string" }, who_person_id: { type: "string" }, base: { type: "string", enum: ["trio", "duo"], default: "trio" } } },
    run: async (a, c) => {
      const b = one(c, a.base);
      if (!String(a.title || "").trim() || !isDate(a.date) || !isTime(a.time_from) || !isTime(a.time_to)) throw new Error("Перевірте назву, дату (YYYY-MM-DD) і час (HH:MM)");
      if (a.site_id && !(await c.fs.get(col(c, "sites", b), a.site_id))) throw new Error("Об'єкт не знайдено в базі " + b);
      const d = { title: String(a.title).trim().slice(0, 2000), date: a.date, from: a.time_from || "", to: a.time_to || "", who: a.who_person_id || "", site: a.site_id || "", done: false, ...stamp() };
      const id = await c.fs.add(col(c, "tasks", b), d); await audit(c, b, "create_task", id, d);
      return { ok: true, id, base: b };
    },
  },
  {
    name: "oblik_set_task_done",
    description: "Позначити справу виконаною або знову відкритою.",
    write: true,
    inputSchema: { type: "object", required: ["task_id", "done"], properties: { task_id: { type: "string" }, done: { type: "boolean" }, base: { type: "string", enum: ["trio", "duo"], default: "trio" } } },
    run: async (a, c) => {
      const b = one(c, a.base); const t = await c.fs.get(col(c, "tasks", b), a.task_id);
      if (!t || !visible(t, c)) throw new Error("Справу не знайдено в базі " + b);
      const d: any = a.done ? { done: true, doneAt: Date.now(), doneBy: "claude", doneByName: "Claude", updatedAt: Date.now() } : { done: false, updatedAt: Date.now() };
      await c.fs.update(col(c, "tasks", b), a.task_id, d); await audit(c, b, "set_task_done", a.task_id, d);
      return { ok: true };
    },
  },
  {
    name: "oblik_create_site",
    description: "Створити новий об'єкт. base: trio — спільна база на трьох (за замовчуванням), duo — общак на двох (лише Андрій і Сергій). test: true — тестовий об'єкт, що не впливає на фінанси.",
    write: true,
    inputSchema: { type: "object", required: ["name"], properties: {
      name: { type: "string" }, customer: { type: "string" }, customer_phone: { type: "string" }, note: { type: "string", description: "адреса або примітка" },
      contract: { type: "number", description: "сума договору, грн" }, test: { type: "boolean" }, base: { type: "string", enum: ["trio", "duo"], default: "trio" } } },
    run: async (a, c) => {
      const b = one(c, a.base); const name = String(a.name || "").trim(); if (!name) throw new Error("Вкажіть назву");
      const all = await c.fs.all(col(c, "sites", b));
      if (all.some(s => String(s.name).trim().toLowerCase() === name.toLowerCase())) throw new Error("Об'єкт з такою назвою вже є в базі " + b);
      const order = Math.max(0, ...all.map(s => +s.order || 0)) + 1;
      const d = { name, note: String(a.note || "").trim(), type: "site", active: true, split: false, perm: false, test: !!a.test, parent: "",
        customer: String(a.customer || "").trim(), custPhone: String(a.customer_phone || "").trim(), contacts: [], contract: +a.contract || 0, order, ...stamp() };
      const id = await c.fs.add(col(c, "sites", b), d); await audit(c, b, "create_site", id, d);
      return { ok: true, id, base: b };
    },
  },
  {
    name: "oblik_add_rooms",
    description: "Додати приміщення із замірами до об'єкта (для КП). Розміри в метрах: l довжина, w ширина, h висота; wn вікон шт, ww/wh розмір вікна; dn дверей шт, dw/dh розмір дверей; для непрямокутних — area площа і perim периметр.",
    write: true,
    inputSchema: { type: "object", required: ["site_id", "rooms"], properties: {
      site_id: { type: "string" }, base: { type: "string", enum: ["trio", "duo"], default: "trio" },
      rooms: { type: "array", items: { type: "object", required: ["name"], properties: Object.fromEntries([["name", { type: "string" }], ...["l", "w", "h", "wn", "ww", "wh", "dn", "dw", "dh", "area", "perim"].map(k => [k, { type: "number" }])]) } } } },
    run: async (a, c) => {
      const b = one(c, a.base); const cn = col(c, "sites", b); const s: any = await c.fs.get(cn, a.site_id);
      if (!s) throw new Error("Об'єкт не знайдено в базі " + b);
      if (!Array.isArray(a.rooms) || !a.rooms.length || a.rooms.length > 50) throw new Error("Передайте від 1 до 50 приміщень");
      const add = a.rooms.map((r: any) => { const o: any = { id: Math.random().toString(36).slice(2, 10), name: String(r.name || "Приміщення").trim().slice(0, 80), byClaude: true };
        for (const k of ["l", "w", "h", "wn", "ww", "wh", "dn", "dw", "dh", "area", "perim"]) { const v = +r[k]; if (v > 0 && v < 1000) o[k] = Math.round(v * 1000) / 1000; } return o; });
      const rooms = [...(s.rooms || []), ...add];
      await c.fs.update(cn, a.site_id, { rooms, updatedAt: Date.now() }); await audit(c, b, "add_rooms", a.site_id, add);
      return { ok: true, added: add.length, total_rooms: rooms.length };
    },
  },
  {
    name: "oblik_finance_summary",
    description: "Підсумок фінансів (лише читання): суми за типами записів (accrual — нарахування, out — виплати/витрати, in — надходження тощо) за період, по об'єкту або по виконавцю.",
    inputSchema: { type: "object", properties: { from: { type: "string" }, to: { type: "string" }, site_id: { type: "string" }, worker_id: { type: "string" }, base: { type: "string", enum: ["trio", "duo"] } } },
    run: async (a, c) => {
      const res: any = {};
      for (const b of bases(c, a.base)) {
        const w = finWhere(a);
        const rows = (await c.fs.query(col(c, "fin", b), w, 20000)).filter(f => (!a.from || f.date >= a.from) && (!a.to || f.date <= a.to) && (!a.worker_id || f.worker === a.worker_id));
        const by: Record<string, { sum: number; n: number }> = {};
        for (const f of rows) { const k = `${f.type}${f.kind ? " · " + f.kind : ""}`; (by[k] ||= { sum: 0, n: 0 }); by[k].sum += +f.amount || 0; by[k].n++; }
        res[b] = { records: rows.length, by_type: by };
      }
      return res;
    },
  },
  {
    name: "oblik_query",
    description: "Загальне читання записів однієї колекції для аналізу (без змін). Колекції: tools, people, tasks, sites, fin, firmdocs, docs, contracts, clients, fops, tenders, moves, partners, inbox, offers, photos. Фільтр — поле дорівнює значенню.",
    inputSchema: { type: "object", required: ["collection"], properties: { collection: { type: "string" }, field: { type: "string" }, equals: {}, limit: { type: "number", default: 30 },
      newest_by: { type: "string", description: "поле часу (at, createdAt, date) — найновіші першими; лише без field" }, base: { type: "string", enum: ["trio", "duo"], default: "trio" } } },
    run: async (a, c) => {
      if (!READABLE.has(a.collection)) throw new Error("Ця колекція недоступна");
      const b = one(c, a.base);
      const order: [string, "DESCENDING"] | undefined = !a.field && typeof a.newest_by === "string" && /^[A-Za-z_]+$/.test(a.newest_by) ? [a.newest_by, "DESCENDING"] : undefined;
      const rows = await c.fs.query(col(c, a.collection, b), a.field ? [[a.field, "EQUAL", a.equals]] : [], Math.min(500, Math.max(1, +a.limit || 30)), order);
      return a.collection === "tasks" ? rows.filter(t => visible(t, c)) : rows;
    },
  },
];

// ================== Повний доступ: фінанси, справи, об'єкти, люди, партнери, інструмент ==================
const KINDS = ["Матеріали", "Зарплата", "Субпідряд", "Підсоба", "Інструменти", "Доставка", "Відкат", "Податки", "Інше"];
const LOGGED = new Set(["fin", "tools", "sites", "people", "docs", "contracts", "fops", "clients"]);
const r2 = (n: number) => Math.round(n * 100) / 100;
const baseProp = { type: "string", enum: ["trio", "duo"], default: "trio" };
const isTestSite = (x: any) => !!x && (x.test === true || (x.test !== false && /^\s*(тест|test|пісочниця)(\s|$)/i.test(x.name || "")));

// хто працює: власник, чий e-mail записано в картці (поле email може містити кілька адрес)
async function me(c: Ctx): Promise<{ id: string; name: string }> {
  const em = String(c.props.email || "").toLowerCase();
  const own = (await c.fs.all("people")).filter(p => p.role === "owner");
  const p = own.find(o => String(o.email || "").toLowerCase().split(/[\s,;]+/).includes(em));
  return p ? { id: p.id, name: p.name } : { id: "", name: c.props.name || em };
}
const who = async (c: Ctx) => { const m = await me(c); return { by: "claude", byName: (m.name || "Claude") + " (через Claude)", viaClaude: true }; };

// журнал змін застосунку («як було → як стало»), щоб дії через Claude було видно в історії
async function logChange(c: Ctx, base: Base, coll: string, id: string, op: "add" | "edit" | "del", before: any, after: any) {
  if (!LOGGED.has(coll)) return;
  const lc = base === "duo" && SPLIT.has(coll) ? "duo_log" : "log";
  const strip = (o: any) => { if (!o) return null; const { id: _i, ...r } = o; return r; };
  try { const w = await who(c); await c.fs.add(lc, { at: Date.now(), by: "claude", byName: w.byName, op, col: coll, id, before: strip(before), after: strip(after) }); } catch (_) {}
}
async function addDoc(c: Ctx, b: Base, coll: string, data: any) {
  const id = await c.fs.add(col(c, coll, b), data); await logChange(c, b, coll, id, "add", null, data); await audit(c, b, "add " + coll, id, data); return id;
}
async function setDoc(c: Ctx, b: Base, coll: string, id: string, data: any, before: any) {
  await c.fs.set(col(c, coll, b), id, data); await logChange(c, b, coll, id, before ? "edit" : "add", before, data); await audit(c, b, "set " + coll, id, data);
}
async function updDoc(c: Ctx, b: Base, coll: string, id: string, data: any, before: any) {
  await c.fs.update(col(c, coll, b), id, data); await logChange(c, b, coll, id, "edit", before, { ...(before || {}), ...data }); await audit(c, b, "update " + coll, id, data);
}
async function delDoc(c: Ctx, b: Base, coll: string, id: string, before: any) {
  await c.fs.delete(col(c, coll, b), id); await logChange(c, b, coll, id, "del", before, null); await audit(c, b, "delete " + coll, id, before);
}

// 📍 місце об'єкта: {lat, lon, at, r?} — той самий формат, що пише кнопка «Я зараз на об'єкті» в застосунку
export function parsePlace(x: string): { lat: number; lon: number } | null {
  const t = String(x || "").replace(/%2C/gi, ",");
  const m = /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(t) || /[?&](?:q|query|ll|destination)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/.exec(t) || /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(t) || /^\s*(-?\d+[.,]\d+)\s*[,;\s]\s*(-?\d+[.,]\d+)\s*$/.exec(t);
  if (!m) return null; const lat = +m[1].replace(",", "."), lon = +m[2].replace(",", ".");
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}
function placeArg(a: any, cur: any): any {
  if (a.clear_place) return null;
  let p: { lat: number; lon: number } | null = null;
  if (a.maps_link !== undefined) { p = parsePlace(a.maps_link); if (!p) throw new Error("З посилання не вийшло взяти координати. Дайте посилання з точкою (…@49.58,34.55… або ?q=49.58,34.55) чи lat і lon."); }
  else if (a.lat !== undefined || a.lon !== undefined) { if (!isFinite(+a.lat) || !isFinite(+a.lon) || Math.abs(+a.lat) > 90 || Math.abs(+a.lon) > 180) throw new Error("lat і lon — числа"); p = { lat: +a.lat, lon: +a.lon }; }
  const r = a.radius_m !== undefined ? Math.round(+a.radius_m || 0) : undefined;
  if (r !== undefined && r !== 0 && (r < 30 || r > 1000)) throw new Error("radius_m — від 30 до 1000 м або 0 (авто)");
  if (!p && r === undefined) return undefined;
  if (!p && !cur) throw new Error("Спершу вкажіть місце (lat/lon або maps_link)");
  const g: any = p ? { lat: +p.lat.toFixed(6), lon: +p.lon.toFixed(6), at: Date.now(), by: "claude" } : { ...cur };
  const rr = r !== undefined ? r : +cur?.r || 0; if (rr > 0) g.r = rr; else delete g.r;
  return g;
}
async function needSite(c: Ctx, b: Base, id: string) { const s = await c.fs.get(col(c, "sites", b), id); if (!s) throw new Error("Об'єкт не знайдено в базі " + b); return s; }
async function needPerson(c: Ctx, id: string, role?: string) {
  const p = await c.fs.get("people", id); if (!p) throw new Error("Людину не знайдено: " + id);
  if (role && p.role !== role) throw new Error(`«${p.name}» — не ${role === "owner" ? "власник" : "працівник"}`); return p;
}
async function ownerId(c: Ctx, given?: string) {
  if (given) return (await needPerson(c, given, "owner")).id;
  const m = await me(c); if (!m.id) throw new Error("Не зрозуміло, з чиїх грошей: вкажіть owner_id (id власника з oblik_list_people)"); return m.id;
}
const amountOk = (a: any) => { const n = +a; if (!(n > 0) || n > 1e8) throw new Error("Сума має бути більшою за 0"); return r2(n); };
const dateOr = (d: any) => { if (d === undefined || d === "") return todayKyiv(); if (!isDate(d)) throw new Error("Дата у форматі YYYY-MM-DD"); return d; };

// записи по людях за правилами застосунку: нарахування мінус виплати; підсобникам — завжди нуль
// для однієї людини читаємо лише її записи; для всіх — лише записи з виконавцем (не весь журнал фінансів)
async function workerLedger(c: Ctx, workerId?: string) {
  const people = new Map<string, any>(); for (const p of await c.fs.all("people")) people.set(p.id, p);
  const rows: any[] = [];
  for (const b of bases(c)) {
    const test = new Set((await c.fs.all(col(c, "sites", b))).filter(isTestSite).map(s => s.id));
    const w: [string, string, any][] = workerId ? [["worker", "EQUAL", workerId]] : [["worker", "NOT_EQUAL", ""]];
    for (const f of await c.fs.query(col(c, "fin", b), w, 30000)) if (f.worker) rows.push({ ...f, base: b, _test: test.has(f.site) || people.get(f.worker)?.test === true });
  }
  return { people, rows };
}
const isHelperPay = (f: any, people: Map<string, any>) => f.type === "out" && (f.kind === "Підсоба" || !!people.get(f.worker)?.helper);
function totals(rows: any[], people: Map<string, any>) {
  const t: Record<string, { acc: number; paid: number }> = {};
  for (const f of rows) { if (f._test) continue; const x = t[f.worker] ||= { acc: 0, paid: 0 }; const v = +f.amount || 0;
    if (f.type === "accrual") { if (v < 0) x.paid -= v; else x.acc += v; } else if (f.type === "out") { x.paid += v; if (isHelperPay(f, people)) x.acc += v; } }
  for (const [id, x] of Object.entries(t)) if (people.get(id)?.helper) x.acc = x.paid;
  return t;
}

// фільтр для fin, який Firestore виконує без складених індексів: одна рівність АБО діапазон дат
function finWhere(a: any, more = false): [string, string, any][] {
  if (a.site_id) return [["site", "EQUAL", a.site_id]];
  if (a.worker_id) return [["worker", "EQUAL", a.worker_id]];
  if (more && a.owner_id) return [["owner", "EQUAL", a.owner_id]];
  const w: [string, string, any][] = [];
  if (isDate(a.from)) w.push(["date", "GREATER_THAN_OR_EQUAL", a.from]);
  if (isDate(a.to)) w.push(["date", "LESS_THAN_OR_EQUAL", a.to]);
  if (!w.length && more && a.type) w.push(["type", "EQUAL", a.type]);
  return w;
}
async function finNames(c: Ctx) { const { sites, people } = await names(c); return (f: any, b: Base) => ({
  id: f.id, base: b, date: f.date, type: f.type, kind: f.kind || "", amount: f.amount, site: f.site ? sites.get(f.site) || f.site : "",
  worker: f.worker ? people.get(f.worker) || f.worker : "", owner: f.owner ? people.get(f.owner) || f.owner : "", note: f.note || "",
  ...(f.pair ? { pair: f.pair } : {}), ...(f.taxOf ? { taxOf: f.taxOf } : {}), byName: f.byName || "" }); }

const EXTRA: Tool[] = [
  {
    name: "oblik_worker_balance",
    description: "Розрахунки з людьми (як у застосунку): скільки нараховано, виплачено і хто кому винен. Без worker_id — список усіх з ненульовим боргом/авансом; з worker_id — підсумок і останні записи цієї людини. debt > 0 — ми винні людині, debt < 0 — людина має аванс.",
    inputSchema: { type: "object", properties: { worker_id: { type: "string" }, last: { type: "number", default: 20 } } },
    run: async (a, c) => {
      const { people, rows } = await workerLedger(c, a.worker_id || undefined); const t = totals(rows, people);
      if (!a.worker_id) return Object.entries(t).map(([id, x]) => ({ worker_id: id, name: people.get(id)?.name || id, accrued: r2(x.acc), paid: r2(x.paid), debt: r2(x.acc - x.paid) }))
        .filter(x => Math.round(x.debt) !== 0).sort((x, y) => y.debt - x.debt);
      const p = await needPerson(c, a.worker_id); const x = t[a.worker_id] || { acc: 0, paid: 0 }; const fn = await finNames(c);
      const mine = rows.filter(f => f.worker === a.worker_id).sort((x, y) => (y.date || "").localeCompare(x.date || "") || (+y.createdAt || 0) - (+x.createdAt || 0));
      return { worker_id: p.id, name: p.name, helper: !!p.helper, test: !!p.test, accrued: r2(x.acc), paid: r2(x.paid), debt: r2(x.acc - x.paid),
        records: mine.slice(0, Math.min(200, +a.last || 20)).map(f => fn(f, f.base)) };
    },
  },
  {
    name: "oblik_list_fin",
    description: "Список фінансових записів з id (для перевірки, виправлення чи видалення). Фільтри: період, об'єкт, людина, власник, тип (accrual — нарахування, out — виплата/витрата, in — прихід), стаття.",
    inputSchema: { type: "object", properties: { from: { type: "string" }, to: { type: "string" }, site_id: { type: "string" }, worker_id: { type: "string" }, owner_id: { type: "string" },
      type: { type: "string", enum: ["accrual", "out", "in"] }, kind: { type: "string" }, limit: { type: "number", default: 50 }, base: { type: "string", enum: ["trio", "duo"] } } },
    run: async (a, c) => {
      const fn = await finNames(c); const out: any[] = [];
      for (const b of bases(c, a.base)) {
        const w = finWhere(a, true);
        // без жодного фільтра — лише найновіші записи, а не весь журнал
        const rows = w.length ? await c.fs.query(col(c, "fin", b), w, 30000) : await c.fs.query(col(c, "fin", b), [], Math.min(2000, Math.max(200, (+a.limit || 50) * 4)), ["date", "DESCENDING"]);
        for (const f of rows) {
          if ((a.from && !(f.date >= a.from)) || (a.to && !(f.date <= a.to)) || (a.worker_id && f.worker !== a.worker_id) || (a.owner_id && f.owner !== a.owner_id) || (a.type && f.type !== a.type) || (a.kind && f.kind !== a.kind)) continue;
          out.push({ ...fn(f, b), _c: +f.createdAt || 0 });
        }
      }
      return out.sort((x, y) => (y.date || "").localeCompare(x.date || "") || y._c - x._c).slice(0, Math.min(500, +a.limit || 50)).map(({ _c, ...x }) => x);
    },
  },
  {
    name: "oblik_add_accrual",
    description: "Нарахувати людині за роботу (як «Нарахування» в застосунку). pay_now — одразу й виплатити (запис «Зарплата · виплата одразу» з грошей pay_owner_id, за замовчуванням ваших). advance_given — записати аванс, виданий раніше (мінусове нарахування). Якщо людині вже винні, дія поверне попередження: перепитайте користувача, чи це НОВА робота, і повторіть з confirm_debt: true; якщо він просто віддає борг — використайте oblik_add_payment. Перед записом назвіть користувачу людину, суму, об'єкт і дату.",
    write: true,
    inputSchema: { type: "object", required: ["worker_id", "amount"], properties: {
      worker_id: { type: "string" }, amount: { type: "number" }, date: { type: "string" }, site_id: { type: "string" }, note: { type: "string" },
      pay_now: { type: "boolean" }, pay_owner_id: { type: "string" }, advance_given: { type: "boolean" }, confirm_debt: { type: "boolean" }, base: baseProp } },
    run: async (a, c) => {
      const b = one(c, a.base); const p = await needPerson(c, a.worker_id, "worker"); let amount = amountOk(a.amount); const date = dateOr(a.date);
      if (a.site_id) await needSite(c, b, a.site_id);
      const neg = !!a.advance_given; if (neg) amount = -amount;
      if (!neg) { const { people, rows } = await workerLedger(c, p.id); const x = totals(rows, people)[p.id]; const debt = x ? Math.round(x.acc - x.paid) : 0;
        if (debt > 0 && !a.confirm_debt) return { ok: false, needs_confirm: true, message: `${p.name}: уже винні ${debt} грн. Це нова робота (борг зросте до ${debt + amount}${a.pay_now ? ", а нову суму виплачено одразу" : ""})? Якщо ж ви віддаєте гроші за вже нараховане — це виплата (oblik_add_payment).` }; }
      const now = Date.now(); const w = await who(c); const note = String(a.note || "").trim();
      const base = { date, amount, note, updatedAt: now, ...w };
      const data = { ...base, type: "accrual", owner: "", site: a.site_id || "", kind: "", worker: p.id, createdAt: now };
      const id = await addDoc(c, b, "fin", data); const res: any = { ok: true, id, base: b, worker: p.name, amount };
      if (a.pay_now && !neg && !p.helper) {
        const own = await ownerId(c, a.pay_owner_id);
        const pay = { ...base, type: "out", owner: own, site: a.site_id || "", kind: "Зарплата", worker: p.id, note: (note ? note + " · " : "") + "виплата одразу", createdAt: now + 1 };
        res.payment_id = await addDoc(c, b, "fin", pay);
      }
      return res;
    },
  },
  {
    name: "oblik_add_payment",
    description: `Записати виплату чи витрату (як «Виплата / витрата» в застосунку): виплата людині (kind «Зарплата», worker_id), підсобнику («Підсоба»), матеріали, доставка тощо. kind: ${KINDS.join(", ")}. owner_id — з чиїх грошей (за замовчуванням ваших). partner_id — магазин/субпідрядник з партнерів. Перед записом назвіть користувачу суму, кому, статтю, об'єкт і дату.`,
    write: true,
    inputSchema: { type: "object", required: ["amount", "kind"], properties: {
      amount: { type: "number" }, kind: { type: "string", enum: KINDS }, worker_id: { type: "string" }, site_id: { type: "string" }, owner_id: { type: "string" },
      partner_id: { type: "string" }, date: { type: "string" }, note: { type: "string" }, base: baseProp } },
    run: async (a, c) => {
      const b = one(c, a.base); const amount = amountOk(a.amount); const date = dateOr(a.date);
      if (!KINDS.includes(a.kind)) throw new Error("Стаття: " + KINDS.join(", "));
      if ((a.kind === "Зарплата" || a.kind === "Підсоба") && !a.worker_id) throw new Error("Для статті «" + a.kind + "» вкажіть worker_id");
      if (a.worker_id) await needPerson(c, a.worker_id, "worker"); if (a.site_id) await needSite(c, b, a.site_id);
      if (a.partner_id && !(await c.fs.get("partners", a.partner_id))) throw new Error("Партнера не знайдено");
      const own = await ownerId(c, a.owner_id); const now = Date.now();
      const data: any = { date, amount, note: String(a.note || "").trim(), updatedAt: now, ...(await who(c)), type: "out", owner: own, site: a.site_id || "", kind: a.kind,
        worker: a.kind !== "Матеріали" ? (a.worker_id || "") : "", ...(a.partner_id ? { partner: a.partner_id } : {}), createdAt: now };
      const id = await addDoc(c, b, "fin", data); return { ok: true, id, base: b, amount, kind: a.kind };
    },
  },
  {
    name: "oblik_add_income",
    description: "Записати прихід грошей від замовника (як «Прихід» у застосунку). tax_rate — податок ЄП у відсотках (у застосунку зазвичай 7); 0 або без нього — без податку. close_site: true — закрити об'єкт і поділити прибуток (лише коли користувач прямо попросив). owner_id — хто отримав гроші (за замовчуванням ви). Перед записом назвіть суму, об'єкт, податок і дату.",
    write: true,
    inputSchema: { type: "object", required: ["amount"], properties: {
      amount: { type: "number" }, site_id: { type: "string" }, owner_id: { type: "string" }, date: { type: "string" }, note: { type: "string" },
      tax_rate: { type: "number" }, close_site: { type: "boolean" }, base: baseProp } },
    run: async (a, c) => {
      const b = one(c, a.base); const amount = amountOk(a.amount); const date = dateOr(a.date); if (a.site_id) await needSite(c, b, a.site_id);
      if (a.close_site && !a.site_id) throw new Error("Щоб закрити об'єкт, вкажіть site_id");
      const own = await ownerId(c, a.owner_id); const now = Date.now(); const w = await who(c);
      const data = { date, amount, note: String(a.note || "").trim(), updatedAt: now, ...w, type: "in", owner: own, site: a.site_id || "", kind: "", worker: "", createdAt: now };
      const id = await addDoc(c, b, "fin", data); const res: any = { ok: true, id, base: b, amount };
      const rate = +a.tax_rate || 0;
      if (rate > 0 && rate < 50) { const ta = Math.round(amount * rate) / 100;
        const tx = { date, amount: ta, note: `ЄП ${rate}% від ${amount} грн`, updatedAt: now, by: w.by, byName: w.byName, viaClaude: true, type: "out", owner: own, site: a.site_id || "", kind: "Податки", worker: "", taxOf: id, taxRate: rate, createdAt: now };
        await setDoc(c, b, "fin", id + "_tax", tx, null); res.tax = ta; }
      if (a.close_site) { const s = await needSite(c, b, a.site_id); await updDoc(c, b, "sites", a.site_id, { active: false, split: true, updatedAt: now }, s); res.site_closed = true; }
      return res;
    },
  },
  {
    name: "oblik_add_transfer",
    description: "Взаємозалік між власниками: один віддав гроші іншому (два пов'язані записи, як у застосунку).",
    write: true,
    inputSchema: { type: "object", required: ["from_owner_id", "to_owner_id", "amount"], properties: {
      from_owner_id: { type: "string" }, to_owner_id: { type: "string" }, amount: { type: "number" }, date: { type: "string" }, note: { type: "string" }, base: baseProp } },
    run: async (a, c) => {
      const b = one(c, a.base); const amount = amountOk(a.amount); const date = dateOr(a.date);
      if (a.from_owner_id === a.to_owner_id) throw new Error("Виберіть різних людей");
      await needPerson(c, a.from_owner_id, "owner"); await needPerson(c, a.to_owner_id, "owner");
      if (b === "duo" && ![a.from_owner_id, a.to_owner_id].every(x => ["andriy", "serhiy"].includes(x))) throw new Error("В общаку на двох — лише Андрій і Сергій");
      const now = Date.now(); const pid = "x" + now;
      const x = { date, amount, note: String(a.note || "").trim(), updatedAt: now, ...(await who(c)), site: "", kind: "Взаємозалік", worker: "", pair: pid, xfrom: a.from_owner_id, xto: a.to_owner_id, createdAt: now };
      const outId = await addDoc(c, b, "fin", { ...x, type: "out", owner: a.from_owner_id });
      const inId = await addDoc(c, b, "fin", { ...x, type: "in", owner: a.to_owner_id });
      return { ok: true, ids: [outId, inId], base: b, amount };
    },
  },
  {
    name: "oblik_edit_fin",
    description: "Виправити фінансовий запис (сума, дата, примітка, об'єкт, людина, власник, стаття, партнер). Для приходу з податком податок перерахується; для взаємозаліку змінюються обидві частини. Спершу знайдіть запис через oblik_list_fin і покажіть користувачу, що саме зміниться.",
    write: true,
    inputSchema: { type: "object", required: ["fin_id"], properties: {
      fin_id: { type: "string" }, amount: { type: "number" }, date: { type: "string" }, note: { type: "string" }, site_id: { type: "string" }, worker_id: { type: "string" },
      owner_id: { type: "string" }, kind: { type: "string", enum: KINDS }, partner_id: { type: "string" }, base: baseProp } },
    run: async (a, c) => {
      const b = one(c, a.base); const cn = col(c, "fin", b); const f = await c.fs.get(cn, a.fin_id); if (!f) throw new Error("Запис не знайдено в базі " + b);
      if (f.taxOf) throw new Error("Це автоматичний податок — змініть сам прихід");
      const up: any = {};
      if (a.amount !== undefined) { const v = +a.amount; if (!v || Math.abs(v) > 1e8) throw new Error("Невірна сума"); if (v < 0 && f.type !== "accrual") throw new Error("Мінусова сума — лише для нарахування"); up.amount = r2(v); }
      if (a.date !== undefined) up.date = dateOr(a.date);
      if (a.note !== undefined) up.note = String(a.note).trim();
      if (a.site_id !== undefined) { if (a.site_id) await needSite(c, b, a.site_id); up.site = a.site_id; }
      if (a.worker_id !== undefined) { if (a.worker_id) await needPerson(c, a.worker_id, "worker"); up.worker = a.worker_id; }
      if (a.owner_id !== undefined) { if (f.type === "accrual") throw new Error("У нарахування немає власника"); await needPerson(c, a.owner_id, "owner"); up.owner = a.owner_id; }
      if (a.kind !== undefined) { if (f.type !== "out") throw new Error("Стаття — лише для виплат/витрат"); up.kind = a.kind; }
      if (a.partner_id !== undefined) up.partner = a.partner_id;
      if (!Object.keys(up).length) throw new Error("Нічого не змінюється");
      Object.assign(up, { updatedAt: Date.now() });
      await updDoc(c, b, "fin", f.id, up, f); const res: any = { ok: true, id: f.id };
      if (f.pair) { const pp = (await c.fs.query(cn, [["pair", "EQUAL", f.pair]], 5)).filter(x => x.id !== f.id);
        for (const x of pp) { const u: any = { updatedAt: up.updatedAt }; for (const k of ["amount", "date", "note"]) if (k in up) u[k] = up[k]; await updDoc(c, b, "fin", x.id, u, x); res.pair_updated = x.id; } }
      const tx = f.type === "in" ? await c.fs.get(cn, f.id + "_tax") : null;
      if (tx) { const amt = up.amount ?? f.amount, rate = +tx.taxRate || 0; const u: any = { updatedAt: up.updatedAt, date: up.date ?? f.date, site: up.site ?? f.site, owner: up.owner ?? f.owner };
        if (rate) { u.amount = Math.round(amt * rate) / 100; u.note = `ЄП ${rate}% від ${amt} грн`; } await updDoc(c, b, "fin", tx.id, u, tx); res.tax_updated = u.amount; }
      return res;
    },
  },
  {
    name: "oblik_delete_fin",
    description: "Видалити фінансовий запис (разом з другою частиною взаємозаліку й автоматичним податком). Незворотно: перед викликом покажіть користувачу запис (дата, сума, кому) і отримайте його «так».",
    write: true,
    inputSchema: { type: "object", required: ["fin_id"], properties: { fin_id: { type: "string" }, base: baseProp } },
    run: async (a, c) => {
      const b = one(c, a.base); const cn = col(c, "fin", b); const f = await c.fs.get(cn, a.fin_id); if (!f) throw new Error("Запис не знайдено в базі " + b);
      if (f.taxOf) throw new Error("Це автоматичний податок — видаліть сам прихід або змініть його");
      const list = [f]; if (f.pair) list.push(...(await c.fs.query(cn, [["pair", "EQUAL", f.pair]], 5)).filter(x => x.id !== f.id));
      const tx = await c.fs.get(cn, f.id + "_tax"); const now = Date.now(); const del = col(c, "del", b);
      if (tx) { await delDoc(c, b, "fin", tx.id, tx); await c.fs.set(del, tx.id, { at: now, fromSheet: false, amount: tx.amount, date: tx.date || "" }); }
      for (const x of list) { await delDoc(c, b, "fin", x.id, x); await c.fs.set(del, x.id, { at: now, fromSheet: (+x.createdAt || 0) < 1e12, amount: x.amount, date: x.date || "" }); }
      return { ok: true, deleted: list.map(x => x.id).concat(tx ? [tx.id] : []) };
    },
  },
  {
    name: "oblik_edit_task",
    description: "Змінити справу: назву, дату, час, об'єкт, виконавця. Порожній рядок прибирає поле.",
    write: true,
    inputSchema: { type: "object", required: ["task_id"], properties: { task_id: { type: "string" }, title: { type: "string" }, date: { type: "string" }, time_from: { type: "string" }, time_to: { type: "string" },
      site_id: { type: "string" }, who_person_id: { type: "string" }, base: baseProp } },
    run: async (a, c) => {
      const b = one(c, a.base); const cn = col(c, "tasks", b); const t = await c.fs.get(cn, a.task_id); if (!t || !visible(t, c)) throw new Error("Справу не знайдено в базі " + b);
      const up: any = {};
      if (a.title !== undefined) { if (!String(a.title).trim()) throw new Error("Назва не може бути порожньою"); up.title = String(a.title).trim().slice(0, 2000); }
      if (a.date !== undefined) { if (!isDate(a.date)) throw new Error("Дата YYYY-MM-DD"); up.date = a.date; }
      if (a.time_from !== undefined) { if (!isTime(a.time_from)) throw new Error("Час HH:MM"); up.from = a.time_from; }
      if (a.time_to !== undefined) { if (!isTime(a.time_to)) throw new Error("Час HH:MM"); up.to = a.time_to; }
      if (a.site_id !== undefined) { if (a.site_id) await needSite(c, b, a.site_id); up.site = a.site_id; }
      if (a.who_person_id !== undefined) { if (a.who_person_id) await needPerson(c, a.who_person_id); up.who = a.who_person_id; }
      if (!Object.keys(up).length) throw new Error("Нічого не змінюється");
      up.updatedAt = Date.now(); await c.fs.update(cn, t.id, up); await audit(c, b, "edit_task", t.id, up);
      return { ok: true, id: t.id, note: (t.tools || t.mats) && "site" in up ? "У справі є інструмент/матеріали — список «Потрібно» на об'єкті застосунок оновить сам, коли відкриють справу." : undefined };
    },
  },
  {
    name: "oblik_delete_task",
    description: "Видалити справу. Незворотно: спершу назвіть користувачу справу (дата, назва) і отримайте «так». Якщо справу просто зроблено — краще oblik_set_task_done.",
    write: true,
    inputSchema: { type: "object", required: ["task_id"], properties: { task_id: { type: "string" }, base: baseProp } },
    run: async (a, c) => {
      const b = one(c, a.base); const cn = col(c, "tasks", b); const t = await c.fs.get(cn, a.task_id); if (!t || !visible(t, c)) throw new Error("Справу не знайдено в базі " + b);
      await c.fs.delete(cn, t.id); await audit(c, b, "delete_task", t.id, t);
      if ((t.tools || t.mats) && t.site) { const sc = col(c, "sites", b); const s = await c.fs.get(sc, t.site);
        if (s && (s.needs || []).some((n: any) => n.tid === t.id && !n.done)) await updDoc(c, b, "sites", s.id, { needs: (s.needs || []).filter((n: any) => n.tid !== t.id || n.done) }, s); }
      return { ok: true };
    },
  },
  {
    name: "oblik_edit_site",
    description: "Змінити картку об'єкта чи складу: назва, адреса/примітка, замовник, телефон замовника, сума договору, тестовий; місце на карті (lat/lon або maps_link — посилання Google Maps чи «49.58, 34.55») і межі radius_m (50–500 м, 0 — авто), clear_place — прибрати місце. За місцем застосунок і бот впізнають, що власник на об'єкті. active: false — перенести в архів без поділу прибутку; щоб закрити з поділом прибутку, використайте oblik_add_income з close_site або split: true.",
    write: true,
    inputSchema: { type: "object", required: ["site_id"], properties: { site_id: { type: "string" }, name: { type: "string" }, note: { type: "string" }, customer: { type: "string" }, customer_phone: { type: "string" },
      contract: { type: "number" }, active: { type: "boolean" }, split: { type: "boolean" }, test: { type: "boolean" },
      lat: { type: "number" }, lon: { type: "number" }, maps_link: { type: "string" }, radius_m: { type: "number" }, clear_place: { type: "boolean" }, base: baseProp } },
    run: async (a, c) => {
      const b = one(c, a.base); const s = await needSite(c, b, a.site_id); const up: any = {};
      const place = placeArg(a, s.geo); if (place !== undefined) up.geo = place;
      if (a.name !== undefined) { const n = String(a.name).trim(); if (!n) throw new Error("Назва не може бути порожньою"); up.name = n; }
      for (const [k, f] of [["note", "note"], ["customer", "customer"], ["customer_phone", "custPhone"]]) if (a[k] !== undefined) up[f] = String(a[k]).trim();
      if (a.contract !== undefined) up.contract = +a.contract || 0;
      for (const k of ["active", "split", "test"]) if (a[k] !== undefined) up[k] = !!a[k];
      if (!Object.keys(up).length) throw new Error("Нічого не змінюється");
      up.updatedAt = Date.now(); await updDoc(c, b, "sites", s.id, up, s);
      if (up.geo !== undefined) { try { await c.env.OAUTH_KV?.delete("geo:sites:v1:" + b); } catch (_) {} }
      return { ok: true, id: s.id, ...(up.geo !== undefined ? { place: up.geo } : {}) };
    },
  },
  {
    name: "oblik_add_needs",
    description: "Додати в «Потрібно» на об'єкт, що привезти: інструмент (kind tool) або матеріали (kind material) з кількістю.",
    write: true,
    inputSchema: { type: "object", required: ["site_id", "items"], properties: { site_id: { type: "string" }, base: baseProp,
      items: { type: "array", items: { type: "object", required: ["name"], properties: { name: { type: "string" }, qty: { type: "number" }, unit: { type: "string" }, kind: { type: "string", enum: ["tool", "material"] } } } } } },
    run: async (a, c) => {
      const b = one(c, a.base); const s = await needSite(c, b, a.site_id);
      if (!Array.isArray(a.items) || !a.items.length || a.items.length > 100) throw new Error("Передайте від 1 до 100 позицій");
      const add = a.items.map((r: any) => { const name = String(r.name || "").trim().slice(0, 200); if (!name) throw new Error("Порожня назва позиції");
        return r.kind === "material" ? { name, qty: +r.qty || 1, unit: String(r.unit || "шт").trim(), kind: "material", byClaude: true } : { name, qty: +r.qty || 1, kind: "tool", byClaude: true }; });
      const needs = [...(s.needs || []), ...add]; await updDoc(c, b, "sites", s.id, { needs, updatedAt: Date.now() }, s);
      return { ok: true, added: add.length };
    },
  },
  {
    name: "oblik_set_need",
    description: "Позначити позицію з «Потрібно» на об'єкті: done — привезли, ordered — замовлено; або remove — прибрати зі списку. Позицію шукає за назвою (частина назви, без регістру); якщо збігів кілька — поверне їх для уточнення.",
    write: true,
    inputSchema: { type: "object", required: ["site_id", "name"], properties: { site_id: { type: "string" }, name: { type: "string" }, done: { type: "boolean" }, ordered: { type: "boolean" }, remove: { type: "boolean" }, base: baseProp } },
    run: async (a, c) => {
      const b = one(c, a.base); const s = await needSite(c, b, a.site_id); const q = String(a.name || "").toLowerCase().trim(); if (!q) throw new Error("Вкажіть назву позиції");
      const l = (s.needs || []).map((n: any) => ({ ...n })); let hits = l.map((n: any, i: number) => [n, i] as [any, number]).filter(([n]) => String(n.name || "").toLowerCase() === q);
      if (!hits.length) hits = l.map((n: any, i: number) => [n, i] as [any, number]).filter(([n]) => String(n.name || "").toLowerCase().includes(q));
      if (!hits.length) throw new Error("Такої позиції немає в «Потрібно»"); if (hits.length > 1) return { ok: false, many: hits.map(([n]) => ({ name: n.name, qty: n.qty, done: !!n.done, ordered: !!n.ordered })) };
      const [n, i] = hits[0]; let needs = l;
      if (a.remove) needs = l.filter((_: any, k: number) => k !== i);
      else { if (a.done !== undefined) { n.done = !!a.done; if (n.done) n.got = n.got || n.qty; } if (a.ordered !== undefined) n.ordered = !!a.ordered; needs[i] = n; }
      await updDoc(c, b, "sites", s.id, { needs, updatedAt: Date.now() }, s); return { ok: true, item: n.name };
    },
  },
  {
    name: "oblik_save_person",
    description: "Додати нового працівника/бригаду або змінити картку людини (без person_id — нова). Поля: ім'я, телефон, бригада (crew + members — id учасників), підсобник (helper — розрахунок одразу, без боргів), тестова людина (test), активний. Власників тут не створюють; у власника можна змінити телефон, примітку і пошту (email — з неї бот фірми впізнає власника; лише якщо користувач сам її назвав).",
    write: true,
    inputSchema: { type: "object", properties: { person_id: { type: "string" }, name: { type: "string" }, phone: { type: "string" }, crew: { type: "boolean" }, members: { type: "array", items: { type: "string" } },
      helper: { type: "boolean" }, test: { type: "boolean" }, active: { type: "boolean" }, note: { type: "string" }, email: { type: "string", description: "лише для власника" } } },
    run: async (a, c) => {
      const up: any = {};
      if (a.email !== undefined) { const e = String(a.email).trim().toLowerCase(); if (!/^[^\s@,;]+@[^\s@,;]+\.[a-z]{2,}$/.test(e)) throw new Error("Пошта у форматі name@example.com"); up.email = e; }
      if (a.name !== undefined) { const n = String(a.name).trim(); if (!n) throw new Error("Ім'я не може бути порожнім"); up.name = n; }
      if (a.phone !== undefined) up.phone = String(a.phone).trim();
      if (a.note !== undefined) up.note = String(a.note).trim();
      for (const k of ["crew", "helper", "test", "active"]) if (a[k] !== undefined) up[k] = !!a[k];
      if (up.crew) up.helper = false;
      if (a.members !== undefined) { if (!Array.isArray(a.members)) throw new Error("members — список id"); for (const m of a.members) await needPerson(c, m, "worker"); up.members = a.members; }
      if (!a.person_id) {
        if (!up.name) throw new Error("Вкажіть ім'я");
        const dup = (await c.fs.all("people")).find(p => String(p.name || "").trim().toLowerCase() === up.name.toLowerCase());
        if (dup) throw new Error(`«${dup.name}» уже є (id ${dup.id}) — змініть цю картку через person_id`);
        const d = { name: up.name, phone: up.phone || "", role: "worker", since: todayKyiv(), phones: [], crew: !!up.crew, helper: !!up.helper, test: !!up.test, members: up.members || [], active: up.active !== false, ...(up.note ? { note: up.note } : {}), ...(await who(c)), createdAt: Date.now() };
        return { ok: true, id: await addDoc(c, "trio", "people", d) };
      }
      const p = await needPerson(c, a.person_id); if (p.role === "owner" && Object.keys(up).some(k => !["phone", "note", "email"].includes(k))) throw new Error("У власника тут можна змінити лише телефон, примітку і пошту");
      if (up.email !== undefined) {
        if (p.role !== "owner") throw new Error("Пошту тут можна вказати лише власнику");
        if (!c.props.duo) throw new Error("Пошту власника може змінити лише власник общаку");
        const taken = (await c.fs.all("people")).find(o => o.id !== p.id && String(o.email || "").toLowerCase().split(/[\s,;]+/).includes(up.email)); if (taken) throw new Error(`Ця пошта вже в картці «${taken.name}»`);
      }
      if (!Object.keys(up).length) throw new Error("Нічого не змінюється");
      up.updatedAt = Date.now(); await updDoc(c, "trio", "people", p.id, up, p); return { ok: true, id: p.id };
    },
  },
  {
    name: "oblik_save_partner",
    description: "Додати або змінити партнера (без partner_id — новий): субпідрядник (sub), магазин/база (shop), послуги й техніка (svc), інше (oth). Контакти — список {name, tel}.",
    write: true,
    inputSchema: { type: "object", properties: { partner_id: { type: "string" }, name: { type: "string" }, type: { type: "string", enum: ["sub", "shop", "svc", "oth"] }, tags: { type: "array", items: { type: "string" } },
      contacts: { type: "array", items: { type: "object", properties: { name: { type: "string" }, tel: { type: "string" } } } }, address: { type: "string" }, link: { type: "string" }, note: { type: "string" }, fav: { type: "boolean" }, active: { type: "boolean" } } },
    run: async (a, c) => {
      const up: any = {};
      if (a.name !== undefined) { const n = String(a.name).trim(); if (!n) throw new Error("Вкажіть назву"); up.name = n; }
      if (a.type !== undefined) up.type = a.type;
      if (a.tags !== undefined) up.tags = (a.tags || []).map((x: any) => String(x).trim()).filter(Boolean);
      if (a.contacts !== undefined) { const cs = (a.contacts || []).map((x: any) => ({ name: String(x.name || "").trim(), tel: String(x.tel || "").trim() })).filter((x: any) => x.name || x.tel);
        Object.assign(up, { contacts: cs, contact: cs.find((x: any) => x.name)?.name || "", phone: cs.map((x: any) => x.tel).filter(Boolean).join(", ") }); }
      for (const k of ["address", "link", "note"]) if (a[k] !== undefined) up[k] = String(a[k]).trim();
      for (const k of ["fav", "active"]) if (a[k] !== undefined) up[k] = !!a[k];
      up.updatedAt = Date.now();
      if (!a.partner_id) {
        if (!up.name) throw new Error("Вкажіть назву");
        const dup = (await c.fs.all("partners")).find(p => String(p.name || "").trim().toLowerCase() === up.name.toLowerCase());
        if (dup) throw new Error(`«${dup.name}» уже є (id ${dup.id})`);
        const d = { type: "oth", tags: [], contacts: [], contact: "", phone: "", address: "", link: "", note: "", fav: false, active: true, ...up, createdAt: Date.now(), by: "claude", viaClaude: true };
        const id = await c.fs.add("partners", d); await audit(c, "trio", "add partner", id, d); return { ok: true, id };
      }
      const p = await c.fs.get("partners", a.partner_id); if (!p) throw new Error("Партнера не знайдено");
      await c.fs.update("partners", p.id, up); await audit(c, "trio", "update partner", p.id, up); return { ok: true, id: p.id };
    },
  },
  {
    name: "oblik_find_tools",
    description: "Знайти інструмент за назвою, маркою чи інвентарним номером; можна лише в людини (holder_id) або на об'єкті (site_id). Повертає id, кількість, у кого й де.",
    inputSchema: { type: "object", properties: { query: { type: "string" }, holder_id: { type: "string" }, site_id: { type: "string" }, limit: { type: "number", default: 50 } } },
    run: async (a, c) => {
      const { sites, people } = await names(c); const q = String(a.query || "").toLowerCase();
      const w: [string, string, any][] = a.holder_id ? [["holder", "EQUAL", a.holder_id]] : a.site_id ? [["site", "EQUAL", a.site_id]] : [];
      return (w.length ? await c.fs.query("tools", w, 5000) : await c.fs.all("tools")).filter(t => !q || `${t.name} ${t.brand || ""} ${t.model || ""} ${t.inv || ""}`.toLowerCase().includes(q))
        .slice(0, Math.min(300, +a.limit || 50)).map(t => ({ id: t.id, name: t.name, brand: t.brand || "", inv: t.inv || "", qty: Math.max(1, +t.qty || 1), status: t.status || "ok",
          holder: t.holder ? people.get(t.holder) || t.holder : "", site: t.site ? sites.get(t.site) || "🤝" : "" }));
    },
  },
  {
    name: "oblik_move_tool",
    description: "Передати інструмент: кому (to_person_id — хто відповідає) і на який об'єкт (to_site_id, можна без об'єкта). qty — скільки штук (за замовчуванням усі). Запис потрапить в історію переміщень.",
    write: true,
    inputSchema: { type: "object", required: ["tool_id"], properties: { tool_id: { type: "string" }, to_person_id: { type: "string" }, to_site_id: { type: "string" }, qty: { type: "number" }, note: { type: "string" } } },
    run: async (a, c) => {
      const t = await c.fs.get("tools", a.tool_id); if (!t) throw new Error("Інструмент не знайдено");
      const holder = a.to_person_id || t.holder || ""; if (a.to_person_id) await needPerson(c, a.to_person_id);
      // об'єкт шукаємо в доступних базах; об'єкти общаку в спільний журнал не називаємо
      let siteId = a.to_site_id === undefined ? (t.site || "") : a.to_site_id; let destDuo = false;
      if (a.to_site_id) { let found = false; for (const b of bases(c)) if (await c.fs.get(col(c, "sites", b), a.to_site_id)) { found = true; if (b === "duo" && !(await c.fs.get("sites", a.to_site_id))) destDuo = true; } if (!found) throw new Error("Об'єкт не знайдено"); }
      const srcDuo = !!t.site && !(await c.fs.get("sites", t.site));
      const all = Math.max(1, +t.qty || 1); const qty = Math.min(Math.max(1, Math.floor(+a.qty || all)), all); const now = Date.now();
      const namesM: any = {}; for (const pid of [t.holder, holder]) if (pid) { const p = await c.fs.get("people", pid); if (p) namesM[pid] = p.name; }
      for (const sid of [t.site, siteId]) if (sid) { const s = await c.fs.get("sites", sid); if (s) namesM[sid] = s.name; }
      let note = String(a.note || "").trim(); if (srcDuo || destDuo) note = "🤝";
      let toolRef = t.id;
      if (qty >= all) await updDoc(c, "trio", "tools", t.id, { holder, site: siteId || "", updatedAt: now, movedAt: now, checkMiss: false }, t);
      else { await updDoc(c, "trio", "tools", t.id, { qty: all - qty, updatedAt: now }, t); const { id: _i, ...cp } = t;
        toolRef = await addDoc(c, "trio", "tools", { ...cp, qty, holder, site: siteId || "", inv: "", createdAt: now, updatedAt: now, movedAt: now, checkMiss: false, ackAt: 0 }); }
      const w = await who(c);
      await c.fs.add("moves", { tool: toolRef, toolName: t.name, toolInv: t.inv || "", qty, fromHolder: t.holder || "", toHolder: holder, fromSite: t.site || "", toSite: siteId || "", note, at: now, by: "claude", byName: w.byName, names: namesM });
      return { ok: true, moved: qty, tool_id: toolRef };
    },
  },
  {
    name: "oblik_save_client",
    description: "Додати замовника (клієнта) з реквізитами або змінити реквізити наявного (без client_id — новий). Замовник у застосунку має один набір реквізитів — він і діє в договорах, рахунках і актах. Поля як у формі «Замовники»: name — повна назва, edrpou, ipn, address, signerTitle (посада підписанта), signerName (Прізвище І. Б.), repText («в особі … що діє на підставі …»), iban, bank, phone, email; short — як його звуть у фірмі (напр. «Посад»), note. Порожній рядок очищає поле. Видаляти замовників не можна. Спершу знайдіть замовника через oblik_query (clients) і скажіть користувачу, що зміниться.",
    write: true,
    inputSchema: { type: "object", properties: { client_id: { type: "string" }, name: { type: "string" }, short: { type: "string" }, edrpou: { type: "string" }, ipn: { type: "string" }, address: { type: "string" },
      signerTitle: { type: "string" }, signerName: { type: "string" }, repText: { type: "string" }, iban: { type: "string" }, bank: { type: "string" }, phone: { type: "string" }, email: { type: "string" }, note: { type: "string" } } },
    run: async (a, c) => {
      const up: any = {};
      for (const k of CLIENT_FIELDS) if (a[k] !== undefined && a[k] !== null) up[k] = String(a[k]).replace(/\s+/g, " ").trim().slice(0, k === "repText" || k === "note" ? 600 : 300);
      if (up.name !== undefined && !up.name) throw new Error("Назва замовника не може бути порожньою");
      for (const k of ["edrpou", "ipn"]) if (up[k]) { up[k] = up[k].replace(/\s/g, ""); if (!/^\d{8,12}$/.test(up[k])) throw new Error((k === "edrpou" ? "ЄДРПОУ" : "ІПН") + " — лише цифри (8–12)"); }
      if (up.iban) { up.iban = up.iban.replace(/\s/g, "").toUpperCase(); if (!/^UA\d{27}$/.test(up.iban)) throw new Error("IBAN у форматі UA + 27 цифр"); }
      if (up.email) { up.email = up.email.toLowerCase(); if (!/^[^\s@,;]+@[^\s@,;]+\.[a-z]{2,}$/.test(up.email)) throw new Error("Пошта у форматі name@example.com"); }
      const all = await c.fs.all("clients"); const nn = (x: any) => String(x || "").toLowerCase().replace(/[^a-zа-яіїєґ0-9]/gi, "");
      const clash = (id?: string) => all.find(x => x.id !== id && ((up.edrpou && String(x.edrpou || "").replace(/\s/g, "") === up.edrpou) || (up.name && nn(x.name) === nn(up.name))));
      const now = Date.now();
      if (!a.client_id) {
        if (!up.name) throw new Error("Вкажіть назву замовника");
        const dup = clash(); if (dup) throw new Error(`«${dup.name}» уже є (id ${dup.id}) — змініть цього замовника через client_id`);
        const d = { ...Object.fromEntries(Object.entries(up).filter(([, v]) => v !== "")), createdAt: now, updatedAt: now, by: "claude", viaClaude: true };
        const id = await addDoc(c, "trio", "clients", d); return { ok: true, id, client: await c.fs.get("clients", id) };
      }
      const cur = await c.fs.get("clients", a.client_id); if (!cur) throw new Error("Замовника не знайдено");
      if (!Object.keys(up).length) throw new Error("Нічого не змінюється");
      const dup = clash(cur.id); if (dup) throw new Error(`Такий ЄДРПОУ чи назва вже в замовника «${dup.name}» (id ${dup.id})`);
      await updDoc(c, "trio", "clients", cur.id, { ...up, updatedAt: now }, cur); return { ok: true, id: cur.id, client: await c.fs.get("clients", cur.id) };
    },
  },
  {
    name: "oblik_update_record",
    description: "Змінити поля будь-якого іншого запису застосунку, для якого немає окремої дії (клієнти, ФОПи, тендери, КП, документи, договори, повідомлення від працівників — напр. inbox status: \"done\", інструмент). Фінанси, справи, людей і партнерів міняйте окремими діями. Спершу прочитайте запис через oblik_query і скажіть користувачу, що зміниться.",
    write: true,
    inputSchema: { type: "object", required: ["collection", "id", "fields"], properties: { collection: { type: "string", enum: ["clients", "fops", "tenders", "offers", "docs", "contracts", "firmdocs", "inbox", "tools", "sites", "kpdrafts", "kbacts"] },
      id: { type: "string" }, fields: { type: "object" }, base: baseProp } },
    run: async (a, c) => {
      const ok = ["clients", "fops", "tenders", "offers", "docs", "contracts", "firmdocs", "inbox", "tools", "sites", "kpdrafts", "kbacts"];
      if (!ok.includes(a.collection)) throw new Error("Ця колекція змінюється окремою дією або недоступна");
      const b = one(c, a.base); const cur = await c.fs.get(col(c, a.collection, b), a.id); if (!cur) throw new Error("Запис не знайдено в базі " + b);
      const fields = a.fields && typeof a.fields === "object" ? a.fields : {};
      const bad = Object.keys(fields).filter(k => ["id", "email", "wkey", "priv", "by", "createdAt", "role"].includes(k) || k.includes(".") || k.startsWith("_"));
      if (bad.length) throw new Error("Ці поля змінювати не можна: " + bad.join(", ")); if (!Object.keys(fields).length) throw new Error("Нічого не змінюється");
      await updDoc(c, b, a.collection, a.id, { ...fields, updatedAt: Date.now() }, cur); return { ok: true };
    },
  },
];


// ================== Telegram-бот фірми ==================
// отримувач: людина з «Обліку» або ext_… — отримувач без картки (напр. Віра), під'єднаний за посиланням з name
async function tgRecipient(c: Ctx, id: string) {
  if (isExt(id)) { const l = await c.fs.get("tg_chats", id); if (!l || (l.duo && !c.props.duo)) throw new Error("Отримувача не знайдено: " + id); return { id, name: String(l.name || ""), ext: true, duo: !!l.duo, link: l }; }
  const p = await needPerson(c, id); return { id: p.id, name: p.name, ext: false, duo: isDuoPerson(p, c.env as any), link: await c.fs.get("tg_chats", p.id) };
}
const TG_TOOLS: Tool[] = [
  {
    name: "oblik_tg_status",
    description: "Telegram-бот фірми: чи під'єднаний бот, його назва, і хто з людей уже під'єднався (натиснув «Старт» за своїм посиланням) — тільки їм можна надсилати.",
    inputSchema: { type: "object", properties: {} },
    run: async (_a, c) => {
      const e: any = c.env;
      if (!e.TELEGRAM_BOT_TOKEN) return { bot: null, note: "Бот ще не під'єднаний: потрібен секрет TELEGRAM_BOT_TOKEN у Cloudflare." };
      const me = await tgApi(e, "getMe"); const hook = await ensureWebhook(e, e.ORIGIN || "");
      const people = new Map((await c.fs.all("people")).map(p => [p.id, p]));
      const linked = (await c.fs.query("tg_chats", [], 500)).filter(x => !(x.duo && !c.props.duo)).map(x => ({ person_id: x.id, name: people.get(x.id)?.name || x.name, ...(x.ext ? { no_card: true } : {}), telegram: x.username ? "@" + x.username : x.tg_name || "", since: x.linkedAt }));
      return { bot: "@" + me.username, webhook: hook.ok, linked };
    },
  },
  {
    name: "oblik_tg_link",
    description: "Персональне посилання на бота фірми (діє 14 днів, одноразове). Для людини з «Обліку» — person_id. Для отримувача без картки працівника (напр. Віра, що веде таблицю обсягів) — name замість person_id; duo_ok: true лише якщо користувач сказав, що ця людина працює з общаком на двох (тоді їй можна надсилати об'єкти общаку, а її відповіді не йдуть у спільні «Від працівників»). Користувач сам пересилає посилання; після «Старт» можна писати через oblik_tg_send (person_id = повернений recipient_id).",
    write: true,
    inputSchema: { type: "object", properties: { person_id: { type: "string" }, name: { type: "string", description: "Ім'я отримувача без картки, напр. «Віра»" }, duo_ok: { type: "boolean" } } },
    run: async (a, c) => {
      const e: any = c.env;
      if (!a.person_id) {
        const name = String(a.name || "").trim().slice(0, 60); if (!name) throw new Error("Вкажіть person_id або name");
        if (a.duo_ok && !c.props.duo) throw new Error("Позначити отримувача для общаку на двох може лише власник общаку");
        const id = "ext_" + [...crypto.getRandomValues(new Uint8Array(6))].map(b => b.toString(16).padStart(2, "0")).join("");
        const r = await makeLink(e, e.ORIGIN || "", { id, name, ext: true, duo: !!a.duo_ok });
        await audit(c, a.duo_ok ? "duo" : "trio", "tg_link", id, { name, ext: true });
        return { recipient_id: id, person: name, ...r, text_to_forward: `${name}, це бот нашої фірми в Telegram — сюди приходитимуть повідомлення. Відкрийте посилання і натисніть «Старт»: ${r.link}` };
      }
      const p = await needPerson(c, a.person_id);
      const r = await makeLink(e, e.ORIGIN || "", { id: p.id, name: p.name });
      await audit(c, "trio", "tg_link", p.id, { name: p.name });
      return { recipient_id: p.id, person: p.name, ...r, text_to_forward: `${p.name}, це бот нашої фірми в Telegram — сюди приходитимуть завдання й розрахунки. Відкрийте посилання і натисніть «Старт»: ${r.link}` };
    },
  },
  {
    name: "oblik_tg_send",
    description: "Надіслати повідомлення людині в Telegram від бота фірми. Спершу викличте без confirmed — повернеться точний текст і отримувач; покажіть їх користувачу дослівно і лише після його «так» викличте ще раз з тим самим текстом і confirmed: true. Ніколи не включайте в текст нічого з общаку на двох для людей поза общаком.",
    write: true,
    inputSchema: { type: "object", required: ["person_id", "text"], properties: { person_id: { type: "string", description: "id людини або recipient_id (ext_…) з oblik_tg_link" }, text: { type: "string", description: "Звичайний текст, до 4000 символів" }, confirmed: { type: "boolean" },
      answers: { type: "array", items: { type: "string" }, description: "id отриманих від цієї людини повідомлень (з oblik_tg_history), на які це відповідь — після надсилання позначаються «відповіли»" } } },
    run: async (a, c) => {
      const e: any = c.env; const p = await tgRecipient(c, a.person_id);
      const text = String(a.text || "").trim(); if (!text) throw new Error("Порожній текст"); if (text.length > 4000) throw new Error("Задовгий текст: до 4000 символів");
      const link = p.link;
      if (!link?.chat_id) throw new Error(`${p.name} ще не під'єднаний до бота. Створіть посилання oblik_tg_link і перешліть йому.`);
      const duoTo = p.duo;
      if (!duoTo && c.props.duo) { // общак на двох не йде людям поза общаком (Дмитро, працівники)
        const hit = (await c.fs.all(col(c, "sites", "duo"))).map(s => String(s.name || "").trim()).filter(n => n.length >= 4).find(n => text.toLowerCase().includes(n.toLowerCase()));
        if (hit) throw new Error(`У тексті є об'єкт з общаку на двох («${hit}») — ${p.name} цього бачити не може. Приберіть його з тексту.`);
      }
      if (a.confirmed !== true) return { preview: true, to: p.name, telegram: link.username ? "@" + link.username : link.tg_name || "", text, note: "Ще НЕ надіслано. Покажіть текст і отримувача користувачу; після його «так» викличте з confirmed: true." };
      const r = await tgApi(e, "sendMessage", { chat_id: link.chat_id, text });
      await audit(c, duoTo && c.props.duo ? "duo" : "trio", "tg_send", p.id, { to: p.name, text });
      const answered: string[] = [];
      for (const qid of (Array.isArray(a.answers) ? a.answers : []).map(String).slice(0, 50)) {
        const cols = p.ext && p.duo ? ["duo_tg_inbox"] : ["inbox", "owner_msgs", ...(c.props.duo ? ["duo_owner_msgs"] : [])];
        for (const qc of cols) { const q = await c.fs.get(qc, qid).catch(() => null);
          if (q && (q.rid || q.pid) === p.id) { await c.fs.update(qc, qid, qc === "inbox" ? { status: "done" } : { status: "answered", answeredAt: Date.now() }); answered.push(qid); break; } }
      }
      return { ok: true, sent_to: p.name, message_id: r.message_id, ...(answered.length ? { answered } : {}) };
    },
  },
  {
    name: "oblik_tg_history",
    description: "Листування з людиною через бота фірми: що їй надіслано (дослівно) і що вона написала боту, від старших до новіших. only_new: true — лише її повідомлення без відповіді (для отримувачів общаку, напр. Віри, це її питання). Щоб відповісти — oblik_tg_send з answers: [id питань] після «так» користувача.",
    inputSchema: { type: "object", required: ["person_id"], properties: { person_id: { type: "string", description: "id людини або recipient_id (ext_…)" }, only_new: { type: "boolean" }, limit: { type: "number", default: 20 } } },
    run: async (a, c) => {
      const p = await tgRecipient(c, a.person_id); const n = Math.min(100, Math.max(1, +a.limit || 20));
      const inc = p.ext && p.duo
        ? (await c.fs.query("duo_tg_inbox", [["rid", "EQUAL", p.id]], 300)).map(q => ({ dir: "in", id: q.id, at: q.at, text: q.text, status: q.status }))
        : [...(await c.fs.query("inbox", [["pid", "EQUAL", p.id]], 300)).filter(q => q.src === "telegram"),
            ...(await c.fs.query("owner_msgs", [["pid", "EQUAL", p.id]], 300)), ...(c.props.duo ? await c.fs.query("duo_owner_msgs", [["pid", "EQUAL", p.id]], 300) : [])]
          .map(q => ({ dir: "in", id: q.id, at: q.at, text: q.text, status: q.status === "new" ? "new" : q.status === "auto" ? "auto" : "answered", ...(q.answer ? { bot_answer: q.answer } : {}) }));
      if (a.only_new) { const rows = inc.filter(x => x.status === "new").sort((x, y) => x.at - y.at); return { person: p.name, new_messages: rows.slice(-n) }; }
      const logs = [...(c.props.duo ? [await c.fs.query("duo_claude_log", [["ref", "EQUAL", p.id]], 300)] : []), await c.fs.query("claude_log", [["ref", "EQUAL", p.id]], 300)].flat();
      const out = logs.filter(l => l.action === "tg_send").map(l => { let d: any = {}; try { d = JSON.parse(l.data || "{}"); } catch (_) {} return { dir: "out", at: l.at, text: String(d.text || "") }; });
      const rows = [...out, ...inc].sort((x, y) => x.at - y.at).slice(-n);
      return { person: p.name, messages: rows.map(r => ({ ...r, when: new Date(r.at).toLocaleString("uk-UA", { timeZone: "Europe/Kyiv", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) })) };
    },
  },
  {
    name: "oblik_owner_msgs",
    description: "Повідомлення власників (Андрій, Сергій, Дмитро) боту фірми — окрема категорія, не «Від працівників». Прості питання бот відповідає сам (status auto, answer — його відповідь); status new — чекає на Claude. Щоб відповісти — oblik_tg_send тому власнику з answers: [id] (Андрію — це його власна розмова; іншим — після «так» Андрія).",
    inputSchema: { type: "object", properties: { only_new: { type: "boolean", default: true }, limit: { type: "number", default: 30 } } },
    run: async (a, c) => {
      const n = Math.min(100, Math.max(1, +a.limit || 30)); const rows: any[] = [];
      for (const [b, coll] of [["trio", "owner_msgs"], ...(c.props.duo ? [["duo", "duo_owner_msgs"]] : [])] as [Base, string][])
        for (const q of await c.fs.query(coll, a.only_new === false ? [] : [["status", "EQUAL", "new"]], 300)) rows.push({ id: q.id, base: b, person_id: q.pid, from: q.from, text: q.text, status: q.status, at: q.at, ...(q.answer ? { bot_answer: q.answer } : {}) });
      return rows.sort((x, y) => x.at - y.at).slice(-n).map(r => ({ ...r, when: new Date(r.at).toLocaleString("uk-UA", { timeZone: "Europe/Kyiv", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) }));
    },
  },
  {
    name: "oblik_tg_unlink",
    description: "Від'єднати людину від бота (більше не надсилати їй повідомлень). Спершу перепитайте користувача.",
    write: true,
    inputSchema: { type: "object", required: ["person_id"], properties: { person_id: { type: "string" } } },
    run: async (a, c) => {
      const p = await tgRecipient(c, a.person_id); const link = p.link; if (!link) throw new Error(`${p.name} не під'єднаний до бота`);
      await c.fs.delete("tg_chats", p.id); await audit(c, "trio", "tg_unlink", p.id, { name: p.name }); return { ok: true };
    },
  },
];

// ================== Google Контакти (лише читання) ==================
const CONTACT_TOOLS: Tool[] = [
  {
    name: "oblik_contacts_search",
    description: "Пошук номера телефону (і пошти) в Google Контактах користувача за іменем, організацією, частиною номера чи пошти. Лише читання. Кілька слів шукаються і разом, і окремо; результати впорядковані за кількістю збігів слів. source: contacts — збережені контакти, other — «Інші контакти» Google.",
    inputSchema: { type: "object", required: ["query"], properties: { query: { type: "string", description: "Ім'я, організація, частина номера чи пошти, напр. «міська рада»" }, limit: { type: "number", description: "до 30, за замовчуванням 10" } } },
    run: async (a, c) => searchContacts(c.env, c.props.gRefresh, a.query, a.limit),
  },
];


// ================== Прайс робіт і матеріалів (лише читання) ==================
// Як у застосунку: прайс робіт — meta/price {items:[{cat,name,unit,price,alt,src}]} (ціна замовнику);
// людям — ціна мінус відсоток (за замовчуванням 40%), округлена вгору до 10 грн, як у застосунку («Для людей −%»).
// Матеріали — довідник meta/matcat (+ matcat_0…N, орієнтовні ціни) і актуальні ціни meta/matprices (+ matprices_0…N).
const normW = (t: any) => String(t || "").toLowerCase().replace(/ё/g, "е").replace(/[’'`"«»().,;:!?\-–—/\\]+/g, " ").replace(/\s+/g, " ").trim();
const normName = (s: any) => String(s || "").toLowerCase().replace(/[«»"'’ʼ`.,()\-–—/]/g, " ").replace(/\s+/g, " ").trim();
const normUnitP = (u: any) => String(u || "").toLowerCase().replace(/\.$/, "").replace(/\s+/g, "").replace("м2", "м²").replace("м3", "м³").trim();
// кожне слово запиту має збігтися з початком якогось слова (як пошук у застосунку)
function wordHit(text: string, q: string) {
  const h = normW(text), ws = normW(q).split(" ").filter(Boolean), ts = h.split(" ");
  return ws.every(w => h.includes(w) || ts.some(t => t.startsWith(w.slice(0, Math.min(w.length, Math.max(3, w.length - 2))))));
}
// скільки слів запиту збіглося (для пошуку «будь-яке слово», коли за всіма словами нічого немає)
const wordScore = (text: string, q: string) => normW(q).split(" ").filter(Boolean).filter(w => wordHit(text, w)).length;
const crewOf = (price: number, pct: number) => Math.ceil(price * (1 - pct / 100) / 10 - 1e-9) * 10;
async function sharded(c: Ctx, head: string, field: "items" | "map") {
  const d: any = await c.fs.get("meta", head); if (!d) return { head: null, parts: [] as any[] };
  const n = +d.sharded > 0 ? Math.min(20, +d.sharded) : 0;
  const parts = n ? await Promise.all(Array.from({ length: n }, (_, i) => c.fs.get("meta", head + "_" + i))) : [d];
  return { head: d, parts: parts.filter(Boolean).map((x: any) => x[field]) };
}
const PRICE_TOOLS: Tool[] = [
  {
    name: "oblik_prices",
    description: "Прайс фірми з «Обліку» (лише читання): роботи (ціна замовнику і ціна людям — мінус crew_pct %, за замовчуванням 40%, округлено вгору до 10 грн, як у застосунку) і матеріали (актуальна ціна з прайсу матеріалів, інакше орієнтовна з довідника). Пошук за словами в назві, синонімах і розділі (кожне слово — початок слова, як у застосунку; укр./рос. назви з синонімів). kind: works | materials | all. Без query — список розділів з кількістю позицій.",
    inputSchema: { type: "object", properties: {
      query: { type: "string", description: "слова з назви, напр. «точка водопровід», «каналізація», «цемент»" },
      kind: { type: "string", enum: ["works", "materials", "all"], default: "all" },
      cat: { type: "string", description: "розділ (частина назви), напр. «Сантехніка»" },
      crew_pct: { type: "number", description: "скільки відсотків мінус для людей, за замовчуванням 40" },
      limit: { type: "number", description: "до 200, за замовчуванням 40" } } },
    run: async (a, c) => {
      const kind = a.kind || "all"; if (!["works", "materials", "all"].includes(kind)) throw new Error("kind: works, materials або all");
      const q = String(a.query || "").trim(), cq = String(a.cat || "").trim(), lim = Math.min(200, Math.max(1, +a.limit || 40));
      const pct = a.crew_pct === undefined || a.crew_pct === null || a.crew_pct === "" ? 40 : +a.crew_pct;
      if (!(pct >= 0 && pct < 100)) throw new Error("crew_pct: від 0 до 99");
      const out: any = { crew_pct: pct };
      const pick = (list: any[], text: (x: any) => string) => {
        let l = cq ? list.filter(x => normW(x.cat).includes(normW(cq))) : list;
        if (!q) return { hits: l, loose: false };
        const strict = l.filter(x => wordHit(text(x), q)); if (strict.length) return { hits: strict, loose: false };
        const sc = l.map(x => [x, wordScore(text(x), q)] as [any, number]).filter(([, n]) => n > 0).sort((x, y) => y[1] - x[1]);
        return { hits: sc.map(([x]) => x), loose: true };
      };
      const cats = (l: any[]) => { const m = new Map<string, number>(); for (const x of l) m.set(x.cat || "Інше", (m.get(x.cat || "Інше") || 0) + 1); return [...m].map(([cat, n]) => ({ cat, n })); };
      if (kind !== "materials") {
        const d: any = await c.fs.get("meta", "price"); const items: any[] = Array.isArray(d?.items) ? d.items : [];
        let al: Record<string, string> = {};
        if (q) { const x: any = await c.fs.get("meta", "aliases").catch(() => null); al = (x && x.map) || {}; }
        const byName = new Map(items.map(x => [normW(x.name), x]));
        const viaAlias = new Map<string, string>(); // назва роботи → як пишуть
        if (q) for (const [k, v] of Object.entries(al)) { const it = byName.get(normW(v)); if (it && wordHit(k, q) && !viaAlias.has(it.name)) viaAlias.set(it.name, k); }
        const { hits, loose } = pick(items, x => [x.name, x.alt, x.cat].join(" "));
        const seen = new Set(hits.map(x => x.name)); const extra = [...viaAlias.keys()].filter(n => !seen.has(n)).map(n => byName.get(normW(n)));
        const all = [...(loose ? extra : hits), ...(loose ? hits : extra)].filter(Boolean);
        out.works = { total: items.length, updatedAt: d?.updatedAt ? new Date(+d.updatedAt).toISOString().slice(0, 10) : undefined, seedVer: d?.seedVer,
          ...(q || cq ? { found: all.length, loose_match: loose || undefined,
            items: all.slice(0, lim).map(x => ({ cat: x.cat, name: x.name, unit: x.unit, price: +x.price || 0, crew_price: +x.price > 0 ? crewOf(+x.price, pct) : 0,
              alt: x.alt || undefined, src: x.src || undefined, as_written: viaAlias.get(x.name) })) } : { cats: cats(items) }) };
        if (!d) out.works.note = "Прайс робіт у базі не знайдено.";
      }
      if (kind !== "works") {
        const [cat, mp] = await Promise.all([sharded(c, "matcat", "items"), sharded(c, "matprices", "map")]);
        const items: any[] = cat.parts.flatMap((x: any) => Array.isArray(x) ? x : []);
        const prices: Record<string, any> = Object.assign({}, ...mp.parts.map((x: any) => x && typeof x === "object" ? x : {}));
        const list: any[] = []; const have = new Set<string>();
        for (const m of items) { const k = normName(m.name); have.add(k); const p = prices[k];
          const ok = p && +p.price > 0 && (!p.unit || !m.unit || normUnitP(p.unit) === normUnitP(m.unit));
          list.push({ cat: m.cat, name: m.name, unit: m.unit, price: ok ? +p.price : +m.price || 0, src: ok ? p.src || "прайс матеріалів" : "довідник (орієнтовно)",
            date: ok && p.at ? new Date(+p.at).toISOString().slice(0, 10) : undefined, catalog_price: ok && +m.price > 0 && +m.price !== +p.price ? +m.price : undefined, alt: m.alt || undefined }); }
        for (const [k, p] of Object.entries(prices)) if (!have.has(k) && +p?.price > 0)
          list.push({ cat: "Інше (лише в цінах)", name: k, unit: p.unit, price: +p.price, src: p.src || "прайс матеріалів", date: p.at ? new Date(+p.at).toISOString().slice(0, 10) : undefined, note: p.title || undefined });
        const { hits, loose } = pick(list, x => [x.name, x.alt, x.cat, x.note].join(" "));
        out.materials = { total: list.length, with_actual_price: list.filter(x => x.src !== "довідник (орієнтовно)").length,
          ...(q || cq ? { found: hits.length, loose_match: loose || undefined, items: hits.slice(0, lim) } : { cats: cats(list) }) };
        if (!cat.head && !mp.head) out.materials.note = "Прайс матеріалів у базі не знайдено.";
      }
      return out;
    },
  },
];


// ================== Акти КБ-2в / довідки КБ-3: історія для накопичувальних сум ==================
const KB_SUMS = ["bez_pdv", "budivelni", "inshi", "pdv", "razom"] as const;
const kbNum = (x: any) => Math.round((+x || 0) * 100) / 100;
async function kbList(c: Ctx, b: Base, site: string) {
  const L = (await c.fs.query(col(c, "kbacts", b), [["site", "EQUAL", site]], 500)).filter((x: any) => !x.cancelled);
  return L.sort((x: any, y: any) => String(x.period || "").localeCompare(String(y.period || "")) || String(x.date || "").localeCompare(String(y.date || "")));
}
const KB_TOOLS: Tool[] = [
  {
    name: "oblik_kb_acts",
    description: "Історія актів КБ-2в (довідок КБ-3) об'єкта: номери, періоди, суми і накопичені суми з початку будівництва та з початку року — для колонок 1 і 2 довідки КБ-3 наступного акта. Лише читання. Скасовані акти (cancelled) не враховуються.",
    inputSchema: { type: "object", required: ["site_id"], properties: { site_id: { type: "string" }, base: baseProp,
      period: { type: "string", description: "звітний місяць нового акта YYYY-MM: накопичення рахуються з актів до нього" } } },
    run: async (a, c) => {
      const b = one(c, a.base); const site = await needSite(c, b, a.site_id); const L = await kbList(c, b, a.site_id);
      const per = String(a.period || ""); if (per && !/^\d{4}-\d{2}$/.test(per)) throw new Error("period: YYYY-MM");
      const before = per ? L.filter((x: any) => String(x.period) < per) : L;
      const sum = (arr: any[]) => Object.fromEntries(KB_SUMS.map(k => [k, kbNum(arr.reduce((s, x) => s + (+x.sum?.[k] || 0), 0))]));
      const yr = per ? per.slice(0, 4) : String(new Date().getFullYear());
      const nums = L.map((x: any) => parseInt(String(x.no), 10)).filter(n => n > 0);
      return { site: { id: a.site_id, name: site.name }, acts: L.map((x: any) => ({ id: x.id, no: x.no, period: x.period, date: x.date, kp_id: x.kp_id || undefined, sum: x.sum, note: x.note || undefined })),
        prev: { start: sum(before), year: sum(before.filter((x: any) => String(x.period).startsWith(yr))) }, next_no: String((nums.length ? Math.max(...nums) : 0) + 1),
        note: "Суми в гривнях. У КБ-3 колонка 1 = prev.start + цей акт, колонка 2 = prev.year + цей акт." };
    },
  },
  {
    name: "oblik_kb_act_save",
    description: "Записати підписаний (або готовий до підпису) акт КБ-2в в історію об'єкта, щоб наступна довідка КБ-3 мала правильні накопичені суми. Лише після того, як користувачу показано номер, період, суми і він сказав «так». Суми в гривнях: bez_pdv — всього без ПДВ, budivelni — будівельні роботи, inshi — інші витрати, pdv, razom — з ПДВ. Видаляти не можна; помилковий акт позначається cancelled: true через oblik_update_record (kbacts).",
    write: true,
    inputSchema: { type: "object", required: ["site_id", "no", "period", "sum"], properties: { site_id: { type: "string" }, base: baseProp, no: { type: "string" },
      period: { type: "string", description: "YYYY-MM" }, date: { type: "string", description: "дата акта YYYY-MM-DD" }, kp_id: { type: "string" }, contract_id: { type: "string" },
      sum: { type: "object", properties: { bez_pdv: { type: "number" }, budivelni: { type: "number" }, inshi: { type: "number" }, pdv: { type: "number" }, razom: { type: "number" } }, required: ["bez_pdv", "razom"] },
      rows: { type: "array", description: "позиції акта: [{zb, c, n, unit, q, s}] (необов'язково)", items: { type: "object" } }, note: { type: "string" } } },
    run: async (a, c) => {
      const b = one(c, a.base); await needSite(c, b, a.site_id);
      const per = String(a.period || ""); if (!/^\d{4}-\d{2}$/.test(per)) throw new Error("period: YYYY-MM");
      const date = a.date ? String(a.date) : todayKyiv(); if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("date: YYYY-MM-DD");
      const no = String(a.no || "").trim().slice(0, 30); if (!no) throw new Error("Вкажіть номер акта");
      const s: any = Object.fromEntries(KB_SUMS.map(k => [k, kbNum(a.sum?.[k])]));
      if (KB_SUMS.some(k => s[k] < 0)) throw new Error("Суми не можуть бути від'ємними");
      if (!(s.bez_pdv > 0)) throw new Error("bez_pdv має бути більше 0");
      if (!a.sum?.budivelni && !a.sum?.inshi) s.budivelni = s.bez_pdv;
      if (Math.abs(s.budivelni + s.inshi - s.bez_pdv) > 1) throw new Error("budivelni + inshi має дорівнювати bez_pdv");
      if (Math.abs(s.bez_pdv + s.pdv - s.razom) > 1) throw new Error("bez_pdv + pdv має дорівнювати razom");
      const L = await kbList(c, b, a.site_id); if (L.some((x: any) => String(x.no) === no)) throw new Error(`Акт № ${no} на цьому об'єкті вже записано`);
      const rows = Array.isArray(a.rows) ? a.rows.slice(0, 500).map((r: any) => ({ zb: String(r.zb || "").slice(0, 20), c: String(r.c || "").slice(0, 30), n: String(r.n || "").slice(0, 200),
        unit: String(r.unit || "").slice(0, 40), q: +r.q || 0, s: kbNum(r.s) })) : [];
      const now = Date.now();
      const d: any = { site: a.site_id, no, period: per, date, sum: s, rows, createdAt: now, updatedAt: now, by: "claude", viaClaude: true };
      if (a.kp_id) d.kp_id = String(a.kp_id); if (a.contract_id) d.contract_id = String(a.contract_id); if (a.note) d.note = String(a.note).slice(0, 500);
      const id = await addDoc(c, b, "kbacts", d); return { ok: true, id, no, period: per, sum: s };
    },
  },
];

export const TOOLS: Tool[] = [...BASE_TOOLS, ...EXTRA, ...TG_TOOLS, ...CONTACT_TOOLS, ...PRICE_TOOLS, ...(NORMY_TOOLS as Tool[]), ...KB_TOOLS];
