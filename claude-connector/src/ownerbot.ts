// Бот для власників: прості питання — відповідь одразу з «Обліку»; решта — в окрему категорію повідомлень власників для Claude.
// Права ті самі, що в застосунку: общак на двох бачать лише власники общаку (Андрій, Сергій), Дмитро — лише спільну базу.
import { Fs } from "./firestore";
import { TOOLS, todayKyiv } from "./tools";
import { isDuoPerson } from "./telegram";

const list = (s?: string) => String(s || "").split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean);
// українська й російська пишуться по-різному: і/и/ы/ї → и, є/э → е, ґ → г, ё → е; апострофи прибираємо
export const fold = (s: any) => String(s || "").toLowerCase().replace(/ё/g, "е").replace(/[’'`ʼ]/g, "").replace(/[іїы]/g, "и").replace(/[єэ]/g, "е").replace(/ґ/g, "г")
  .replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim();
// слово збігається, якщо збігаються перші 4 літери (відмінки: «жені» = «женя», «медиону» = «медион»)
const wm = (q: string, w: string) => q.length >= 3 && w.length >= 3 && (q.length < 4 || w.length < 4 ? w.startsWith(q) || q.startsWith(w) : q.slice(0, 4) === w.slice(0, 4));
const score = (tokens: string[], name: string) => { const ws = fold(name).split(" "); return tokens.filter(t => ws.some(w => wm(t, w))).length; };
const money = (n: number) => { const r = Math.round((+n || 0) * 100) / 100; const [i, d] = Math.abs(r).toFixed(2).split(".");
  return (r < 0 ? "−" : "") + i.replace(/\B(?=(\d{3})+(?!\d))/g, " ") + (d !== "00" ? "," + d : "") + " грн"; };

export const OWNER_HELP = `Я відповідаю одразу на такі питання:
• мій день — справи на сьогодні й прострочені
• завтра — справи на завтра
• борги — кому ми винні
• борг Женя — розрахунок з людиною (можна з об'єктом: борг Женя Медион)
• де болгарка — у кого інструмент
• об'єкт Посад — картка об'єкта
• ціни Посад — погоджені ціни по об'єкту
• договір Посад — договір по об'єкту
• створи задачу … — нова справа в «Обліку», напр.: «створи задачу Жені привезти клей на Медион завтра о 9»
• нагадай … — справа тобі, напр.: «нагадай у п'ятницю подзвонити замовнику»
• скасуй задачу — прибрати щойно створену
• 📍 надішли місце (скріпка → Геопозиція) — скажу, що відкрито на об'єкті, де ти; «Транслювати геопозицію» — сам напишу, щойно приїдеш
Усе інше я записую, і Claude розбере й відповість.`;

type Ctx = { fs: Fs; props: { email: string; name?: string; duo: boolean }; env: any };
const run = (name: string, a: any, c: Ctx) => { const t = TOOLS.find(x => x.name === name); if (!t) throw new Error(name); return t.run(a, c as any); };

async function findSite(c: Ctx, q: string): Promise<{ one?: any; many?: any[] }> {
  const toks = fold(q).split(" ").filter(Boolean);
  let all: any[] = await run("oblik_find_sites", { active_only: false }, c);
  all = all.filter(s => !s.test).map(s => ({ ...s, sc: score(toks, s.name + " " + (s.customer || "")) })).filter(s => s.sc > 0);
  if (!all.length) return {};
  const best = Math.max(...all.map(s => s.sc)); let top = all.filter(s => s.sc === best);
  if (top.length > 1) { const act = top.filter(s => s.active); if (act.length) top = act; }
  if (top.length > 1) { const exact = top.filter(s => fold(s.name) === fold(q)); if (exact.length === 1) top = exact; }
  return top.length === 1 ? { one: top[0] } : { many: top.slice(0, 8) };
}
const pickList = (what: string, xs: any[]) => `Знайшов кілька ${what}, уточни назву:\n` + xs.map(x => "• " + x.name).join("\n");

async function day(c: Ctx, me: string, tomorrow: boolean) {
  const td = todayKyiv(tomorrow ? 1 : 0); const d: any = await run("oblik_my_day", { date: td }, c);
  const rows: any[] = d.tasks.filter((t: any) => !t.done);
  const line = (t: any) => `• ${t.date < td ? "⏰ " + t.date.slice(8, 10) + "." + t.date.slice(5, 7) + " " : ""}${t.time ? t.time + " " : ""}${t.title}${t.site ? " — " + t.site : ""}${t.who ? " (" + t.who + ")" : ""}`;
  const mine = rows.filter(t => t.who === me), other = rows.filter(t => t.who !== me);
  const sort = (a: any[]) => a.sort((x, y) => (x.date || "").localeCompare(y.date || "") || (x.time || "").localeCompare(y.time || ""));
  let out = `${tomorrow ? "Завтра" : "Сьогодні"}, ${td.slice(8, 10)}.${td.slice(5, 7)}:`;
  if (!rows.length) out += "\nНевиконаних справ немає.";
  if (mine.length) out += "\nТвої:\n" + sort(mine).slice(0, 15).map(line).join("\n");
  if (other.length) out += "\nІнші:\n" + sort(other).slice(0, 15).map(line).join("\n") + (other.length > 15 ? `\n…і ще ${other.length - 15}` : "");
  if (!tomorrow && d.deliver?.length) out += "\nТреба привезти: " + d.deliver.slice(0, 6).map((x: any) => `${x.site} (${x.items.length})`).join(", ");
  return out;
}

async function debts(c: Ctx) {
  const rows: any[] = (await run("oblik_worker_balance", {}, c)).filter((x: any) => x.debt > 0.5);
  if (!rows.length) return "Боргів перед людьми немає.";
  const sum = rows.reduce((s, x) => s + x.debt, 0);
  return "Ми винні:\n" + rows.slice(0, 25).map(x => `• ${x.name} — ${money(x.debt)}`).join("\n") + `\nРазом: ${money(sum)}`;
}

async function debt(c: Ctx, q: string) {
  const toks = fold(q).split(" ").filter(Boolean);
  const people = (await c.fs.all("people")).filter((p: any) => p.role !== "owner" && !p.test).map((p: any) => ({ ...p, sc: score(toks, p.name) })).filter((p: any) => p.sc > 0);
  if (!people.length) return `Не знайшов людину «${q}». Напиши ім'я, як у «Обліку».`;
  const best = Math.max(...people.map((p: any) => p.sc)); const top = people.filter((p: any) => p.sc === best);
  if (top.length > 1) return pickList("людей", top);
  const p = top[0]; const nameWords = fold(p.name).split(" ");
  const rest = toks.filter(t => !nameWords.some(w => wm(t, w)));
  const b: any = await run("oblik_worker_balance", { worker_id: p.id, last: 200 }, c);
  let out = `${p.name}: нараховано ${money(b.accrued)}, виплачено ${money(b.paid)}. ` + (b.debt > 0.5 ? `Ми винні ${money(b.debt)}.` : b.debt < -0.5 ? `Має аванс ${money(-b.debt)}.` : "Боргу немає.");
  if (rest.length) {
    const s = await findSite(c, rest.join(" "));
    if (s.many) return out + "\n" + pickList("об'єктів", s.many);
    if (s.one) { let acc = 0, paid = 0;
      for (const f of b.records) if (f.site === s.one.name) { const v = +f.amount || 0; if (f.type === "accrual") { if (v < 0) paid -= v; else acc += v; } else if (f.type === "out") paid += v; }
      out += `\nПо об'єкту ${s.one.name}: нараховано ${money(acc)}, виплачено ${money(paid)}, різниця ${money(acc - paid)}.`; }
  }
  return out;
}

async function tools(c: Ctx, q: string) {
  const all: any[] = await run("oblik_find_tools", { limit: 300 }, c); const toks = fold(q).split(" ").filter(Boolean);
  const hit = all.map(t => ({ ...t, sc: score(toks, `${t.name} ${t.brand} ${t.inv}`) })).filter(t => t.sc === toks.length || (toks.length > 2 && t.sc >= toks.length - 1));
  if (!hit.length) return `Інструмент «${q}» не знайшов.`;
  return hit.slice(0, 12).map(t => `• ${t.name}${t.brand ? " " + t.brand : ""}${t.qty > 1 ? " (" + t.qty + " шт)" : ""} — ${t.holder || "без відповідального"}${t.site ? ", " + (t.site === "🤝" ? "об'єкт іншої бази" : t.site) : ""}${t.status && t.status !== "ok" ? " [" + t.status + "]" : ""}`).join("\n")
    + (hit.length > 12 ? `\n…і ще ${hit.length - 12}` : "");
}

async function site(c: Ctx, q: string, what: "card" | "prices" | "contract") {
  const f = await findSite(c, q);
  if (f.many) return pickList("об'єктів", f.many);
  if (!f.one) return `Об'єкт «${q}» не знайшов.`;
  const s: any = await run("oblik_get_site", { site_id: f.one.id, base: f.one.base }, c);
  if (what === "card") {
    const lines = [`🏗 ${s.name}${s.active === false ? " (не активний)" : ""}`];
    if (s.customer) lines.push("Замовник: " + s.customer + (s.custPhone ? ", " + s.custPhone : ""));
    for (const k of (s.contacts || []).slice(0, 3)) lines.push("Контакт: " + [k.name, k.phone].filter(Boolean).join(", "));
    if (+s.contract) lines.push("Сума за договором: " + money(s.contract));
    if (s.open_tasks?.length) lines.push("Відкриті справи:\n" + s.open_tasks.slice(0, 8).map((t: any) => `• ${t.date ? t.date.slice(8, 10) + "." + t.date.slice(5, 7) + " " : ""}${t.title}${t.who ? " (" + t.who + ")" : ""}`).join("\n"));
    const need = (s.needs || []).filter((n: any) => !n.done);
    if (need.length) lines.push("Треба привезти: " + need.slice(0, 10).map((n: any) => `${n.name}${n.qty ? " " + n.qty + (n.unit ? " " + n.unit : "") : ""}`).join(", "));
    return lines.join("\n");
  }
  const contracts: any[] = (await run("oblik_query", { collection: "contracts", field: "site", equals: s.id, base: f.one.base, limit: 10 }, c)) || [];
  if (what === "prices") {
    const items: any[] = s.approved?.items?.length ? s.approved.items : contracts.flatMap(k => k.items || []);
    if (!items.length) return `По об'єкту ${s.name} погоджених цін у «Обліку» немає.`;
    const src = s.approved?.items?.length ? `за погодженим КП${s.approved.no ? " № " + s.approved.no : ""}` : "за договором";
    return `Ціни для замовника, ${s.name}, ${src}:\n` + items.slice(0, 40).map(i => `• ${String(i.name || "").trim()} — ${money(i.price)}/${i.unit || "од"}`).join("\n") + (items.length > 40 ? `\n…і ще ${items.length - 40}` : "");
  }
  if (!contracts.length) return `Договору по об'єкту ${s.name} в «Обліку» немає.` + (+s.contract ? ` Сума за договором: ${money(s.contract)}.` : "");
  return contracts.slice(0, 3).map(k => { const its: any[] = k.items || []; const sum = +k.total || its.reduce((a, i) => a + (+i.qty || 0) * (+i.price || 0), 0);
    return `📄 Договір № ${k.no || "—"} від ${k.date || "—"}${k.until ? ", до " + k.until : ""}\n${s.name}${k.addr ? ", " + k.addr : ""}\nСума: ${money(sum)}${k.prepay ? `, аванс ${k.prepay}%` : ""}${k.days ? `, строк ${k.days} днів` : ""}`
      + (its.length ? "\n" + its.slice(0, 15).map(i => `• ${i.name} — ${i.qty} ${i.unit || ""} × ${money(i.price)}`).join("\n") : "") + (k.orig?.name ? `\nФайл у застосунку: ${k.orig.name}` : ""); }).join("\n\n");
}

// відповідь на повідомлення власника: текст відповіді, або null — тоді повідомлення записується для Claude
export async function ownerAnswer(text: string, c: Ctx, me: string): Promise<string | null> {
  const t = fold(text); if (!t) return null;
  if (/^(start|help|допомога|помощь|команди|команды|меню|що (ти )?вмие(ш)?|что (ты )?умееш(ь)?|що вмие бот|что умеет бот)$/.test(t) || text.trim() === "?") return OWNER_HELP;
  if (/^(мий|мои|мой|моя) (день|справи|дела)$|^(справи|дела|задачи|сьогодни|сегодня)$/.test(t)) return day(c, me, false);
  if (/^(завтра|справи на завтра|дела на завтра)$/.test(t)) return day(c, me, true);
  if (/^(борги|долги|хто винен|кому (ми )?винни|кому (мы )?должны)$/.test(t)) return debts(c);
  let m = /^(борг|долг|скильки (ми )?винни|сколько (мы )?должны|розрахунок|расчет)\s+(.+)$/.exec(t); if (m) return debt(c, m[m.length - 1]);
  m = /^(де|где|инструмент)\s+(.+)$/.exec(t); if (m) return tools(c, m[2]);
  m = /^(обект|объект)\s+(.+)$/.exec(t); if (m) return site(c, m[2], "card");
  m = /^(цини|цина|цены|цена|прайс)\s+(.+)$/.exec(t); if (m) return site(c, m[2], "prices");
  m = /^(договир|договор)\s+(.+)$/.exec(t); if (m) return site(c, m[2], "contract");
  return null;
}

// контекст власника для бота: общак — лише власникам общаку; приватні справи — лише тому, чиї вони
export function ownerCtx(fs: Fs, p: any, env: any): Ctx {
  const emails = list(p.email); const first = list(env.ALLOWED_EMAILS)[0];
  const e = { ...env }; if (!(first && emails.includes(first))) delete e.OWNER_UID;
  return { fs, props: { email: emails[0] || "", name: p.name || "", duo: isDuoPerson(p, env) }, env: e };
}
