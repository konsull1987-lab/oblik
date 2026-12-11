// Дії, які Claude може виконувати в «Обліку».
// Головне правило: общак на двох (колекції duo_*) — лише для тих, у кого props.duo === true (Андрій і Сергій).
import { Fs } from "./firestore";

export interface Props { email: string; name?: string; duo: boolean }
export interface ToolEnv { OWNER_UID?: string }
type Base = "trio" | "duo";
type Tool = { name: string; description: string; inputSchema: any; write?: boolean; run: (a: any, c: Ctx) => Promise<any> };
interface Ctx { fs: Fs; props: Props; env: ToolEnv }

// колекції, які в застосунку мають окрему копію в общаку на двох
const SPLIT = new Set(["fin", "sites", "tasks", "docs", "contracts", "photos", "offers", "kpdrafts", "files", "del", "log"]);
// що дозволено читати загальним запитом
const READABLE = new Set(["tools", "people", "tasks", "sites", "fin", "firmdocs", "docs", "contracts", "clients", "fops", "tenders", "moves", "partners", "inbox", "offers", "photos"]);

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
  for (const b of bases(c)) for (const s of await c.fs.query(col(c, "sites", b), [], 2000)) sites.set(s.id, s.name);
  for (const p of await c.fs.query("people", [], 2000)) people.set(p.id, p.name);
  return { sites, people };
}

export const TOOLS: Tool[] = [
  {
    name: "oblik_my_day",
    description: "Мій день в «Обліку»: справи на дату (за замовчуванням сьогодні, Київ) і прострочені невиконані, справи на завтра, що треба привезти на активні об'єкти, нові повідомлення від працівників.",
    inputSchema: { type: "object", properties: { date: { type: "string", description: "YYYY-MM-DD" } } },
    run: async (a, c) => {
      const td = isDate(a.date) ? a.date : todayKyiv(); const tm = new Date(Date.parse(td + "T12:00:00Z") + 864e5).toISOString().slice(0, 10);
      const { sites, people } = await names(c); const out: any = { date: td, tasks: [], tomorrow: [], deliver: [], inbox: [] };
      for (const b of bases(c)) {
        const all = (await c.fs.query(col(c, "tasks", b), [["date", "LESS_THAN_OR_EQUAL", tm]], 1000)).filter(t => visible(t, c));
        out.tasks.push(...all.filter(t => t.date === td || (t.date < td && !t.done)).map(t => slimTask(t, b, sites, people)));
        out.tomorrow.push(...all.filter(t => t.date === tm).map(t => slimTask(t, b, sites, people)));
        for (const s of await c.fs.query(col(c, "sites", b), [], 2000)) {
          if (s.type === "warehouse" || s.active === false) continue;
          const l = (s.needs || []).filter((n: any) => !n.done).map((n: any) => ({ name: n.name, qty: n.qty, kind: n.kind || "tool", ordered: !!n.ordered }));
          if (l.length) out.deliver.push({ site: s.name, site_id: s.id, base: b, items: l });
        }
      }
      const since = Date.now() - 3 * 864e5;
      out.inbox = (await c.fs.query("inbox", [], 300)).filter(m => (+m.at || +m.createdAt || 0) > since).slice(0, 30)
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
      for (const b of bases(c, a.base)) for (const s of await c.fs.query(col(c, "sites", b), [], 2000)) {
        if (a.active_only !== false && s.active === false) continue;
        if (q && !`${s.name} ${s.customer || ""} ${s.note || ""}`.toLowerCase().includes(q)) continue;
        out.push({ id: s.id, base: b, name: s.name, type: s.type || "site", customer: s.customer || "", active: s.active !== false, rooms: (s.rooms || []).length, test: !!s.test });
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
      return (await c.fs.query("people", [], 2000)).filter(p => !q || String(p.name || "").toLowerCase().includes(q))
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
      const all = await c.fs.query(col(c, "sites", b), [], 2000);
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
        const w: [string, string, any][] = []; if (a.site_id) w.push(["site", "EQUAL", a.site_id]); else if (a.worker_id) w.push(["worker", "EQUAL", a.worker_id]);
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
    inputSchema: { type: "object", required: ["collection"], properties: { collection: { type: "string" }, field: { type: "string" }, equals: {}, limit: { type: "number", default: 100 }, base: { type: "string", enum: ["trio", "duo"], default: "trio" } } },
    run: async (a, c) => {
      if (!READABLE.has(a.collection)) throw new Error("Ця колекція недоступна");
      const b = one(c, a.base);
      const rows = await c.fs.query(col(c, a.collection, b), a.field ? [[a.field, "EQUAL", a.equals]] : [], Math.min(1000, Math.max(1, +a.limit || 100)));
      return a.collection === "tasks" ? rows.filter(t => visible(t, c)) : rows;
    },
  },
];
