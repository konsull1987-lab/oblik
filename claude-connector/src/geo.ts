// 📍 Бот і геолокація власника: власник надсилає боту місце або вмикає «Транслювати геопозицію» —
// коли він приїздить на об'єкт чи склад, де в «Обліку» збережене місце (geo), бот пише, що там відкрито:
// справи цього об'єкта й ділянок, що треба привезти; на складі — що чекають об'єкти.
// Координати людини нікуди не записуються: у KV лише id об'єкта, де людина зараз, і час останнього нагадування.
// Права ті самі, що в застосунку: общак на двох — лише власникам общаку, Дмитро бачить лише спільну базу.
import { Fs } from "./firestore";
import { todayKyiv } from "./tools";

type Base = "trio" | "duo";
type Ctx = { fs: Fs; props: { email: string; name?: string; duo: boolean }; env: any };
export type GeoSite = { id: string; base: Base; name: string; type: string; lat: number; lon: number; r: number; parent: string };

const CACHE_S = 600;          // список місць об'єктів у KV — 10 хв (не читати базу на кожне оновлення трансляції)
const COOLDOWN_S = 3 * 3600;  // про той самий об'єкт — не частіше, ніж раз на 3 год
const MAX_ACC = 800;          // гірша точність — не визначаємо

export const geoDist = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const R = 6371e3, t = (x: number) => x * Math.PI / 180, dLa = t(b.lat - a.lat), dLo = t(b.lon - a.lon);
  const q = Math.sin(dLa / 2) ** 2 + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(q));
};
// межі об'єкта — як у застосунку: свої (geo.r) або авто за точністю
export const geoR = (r: number, acc: number) => r > 0 ? Math.max(r, Math.min(acc || 0, 150)) : Math.min(500, Math.max(200, 150 + (acc || 0)));

const basesOf = (c: Ctx): Base[] => c.props.duo ? ["trio", "duo"] : ["trio"];
const colOf = (name: string, b: Base) => b === "duo" ? "duo_" + name : name;

async function geoSites(c: Ctx, fresh: boolean): Promise<GeoSite[]> {
  const out: GeoSite[] = [];
  for (const b of basesOf(c)) {
    const k = "geo:sites:v1:" + b; const cached = !fresh && await c.env.OAUTH_KV?.get(k);
    if (cached) { out.push(...JSON.parse(cached)); continue; }
    const l: GeoSite[] = [];
    for (const s of await c.fs.all(colOf("sites", b))) {
      const g = s.geo; if (!g || !isFinite(+g.lat) || !isFinite(+g.lon) || s.test || (s.active === false && s.type !== "warehouse")) continue;
      l.push({ id: s.id, base: b, name: String(s.name || ""), type: s.type || "site", lat: +g.lat, lon: +g.lon, r: +g.r || 0, parent: s.parent || "" });
    }
    try { await c.env.OAUTH_KV?.put(k, JSON.stringify(l), { expirationTtl: CACHE_S }); } catch (_) {}
    out.push(...l);
  }
  return out;
}

export function nearest(sites: GeoSite[], p: { lat: number; lon: number; acc: number }) {
  let best: (GeoSite & { d: number }) | null = null, near: (GeoSite & { d: number }) | null = null;
  for (const s of sites) { const d = geoDist(p, s);
    if (!near || d < near.d) near = { ...s, d };
    if (p.acc <= MAX_ACC && d <= geoR(s.r, p.acc) && (!best || d < best.d)) best = { ...s, d }; }
  return { hit: best, near };
}

const dm = (iso: string) => iso ? iso.slice(8, 10) + "." + iso.slice(5, 7) : "";
const timeOf = (t: any) => t.from && t.to ? `${t.from}–${t.to}` : t.to ? "до " + t.to : t.from ? "з " + t.from : "";

// що відкрито на об'єкті — текст повідомлення
export async function hereText(c: Ctx, s: GeoSite): Promise<string> {
  const b = s.base, td = todayKyiv();
  const all = await c.fs.all(colOf("sites", b)); const byId = new Map(all.map((x: any) => [x.id, x]));
  const ids = [s.id, ...all.filter((x: any) => x.parent === s.id && x.id !== s.id).map((x: any) => x.id)];
  const people = new Map((await c.fs.all("people")).map((p: any) => [p.id, String(p.name || "")]));
  const vis = (t: any) => !t.priv || (!!c.env.OWNER_UID && t.priv === c.env.OWNER_UID);
  const tasks: any[] = [];
  for (const id of ids) for (const t of await c.fs.query(colOf("tasks", b), [["site", "EQUAL", id]], 300)) if (!t.done && vis(t)) tasks.push(t);
  tasks.sort((x, y) => String(x.date || "").localeCompare(String(y.date || "")) || String(x.to || x.from || "99").localeCompare(String(y.to || y.from || "99")));
  const wh = s.type === "warehouse";
  let out = `📍 Ти ${wh ? "на складі" : "на об'єкті"} «${s.name}»`;
  if (tasks.length) {
    out += `\nСправи тут (${tasks.length}):\n` + tasks.slice(0, 8).map(t => {
      const late = t.date && t.date < td, kid = t.site !== s.id ? byId.get(t.site)?.name : "";
      return `• ${late ? "⏰ " + dm(t.date) + " " : t.date && t.date !== td ? dm(t.date) + " " : ""}${timeOf(t) ? timeOf(t) + " " : ""}${String(t.title || "").split("\n")[0].slice(0, 120)}${kid ? " — " + kid : ""}${t.who && people.get(t.who) ? " (" + people.get(t.who) + ")" : ""}`;
    }).join("\n") + (tasks.length > 8 ? `\n…і ще ${tasks.length - 8}` : "");
  }
  const left = (n: any) => !n.done && !(n.kind === "material" && (+n.got || 0) >= (+n.qty || 1));
  if (!wh) {
    const needs = ids.flatMap(id => (byId.get(id)?.needs || []).filter(left));
    if (needs.length) out += `\nТреба привезти (${needs.length}): ` + needs.slice(0, 6).map((n: any) => `${n.name}${(+n.qty || 1) > 1 ? " " + (+n.qty) + (n.kind === "material" ? " " + (n.unit || "шт") : " шт") : ""}`).join(", ") + (needs.length > 6 ? "…" : "");
    if (!tasks.length && !needs.length) out += "\nВідкритих справ і потреб тут немає 👍";
  } else {
    const wait = all.filter((x: any) => x.type !== "warehouse" && x.active !== false && !x.test).map((x: any) => ({ name: x.name, n: (x.needs || []).filter(left).length })).filter(x => x.n).sort((a, b) => b.n - a.n);
    if (wait.length) out += "\nЧекають на об'єктах: " + wait.slice(0, 6).map(x => `${x.name} — ${x.n}`).join(", ");
    if (!tasks.length && !wait.length) out += "\nВідкритих справ тут немає 👍";
  }
  return out;
}

const fmtD = (m: number) => m < 1000 ? Math.round(m / 10) * 10 + " м" : (Math.round(m / 100) / 10).toString().replace(".", ",") + " км";

// місце від власника: разове (надіслав точку) або трансляція (live_period / оновлення edited_message)
// повертає текст для відповіді або null — нічого не писати
export async function ownerLocation(c: Ctx, chatId: string, loc: any, opt: { edited: boolean }): Promise<string | null> {
  const p = { lat: +loc.latitude, lon: +loc.longitude, acc: +loc.horizontal_accuracy || 50 };
  if (!isFinite(p.lat) || !isFinite(p.lon)) return null;
  const kv = c.env.OAUTH_KV as KVNamespace | undefined; const live = opt.edited || +loc.live_period > 0;
  const stK = "geo:st:" + chatId;
  // нова трансляція (не оновлення) — починаємо з чистого: перша ж точка на об'єкті нагадує (якщо не нагадував останні 3 год)
  const st = live && !opt.edited ? {} : JSON.parse((kv && await kv.get(stK)) || "{}");
  const sites = await geoSites(c, !live);
  const { hit, near } = nearest(sites, p);
  if (!live) {
    // разова точка: відповідаємо завжди
    if (hit) { if (kv) await kv.put(stK, JSON.stringify({ site: hit.id, at: Date.now() }), { expirationTtl: 86400 }); return await hereText(c, hit); }
    return "📍 Поруч немає об'єкта чи складу з місцем у «Обліку»." + (near ? ` Найближчий — «${near.name}», ${fmtD(near.d)}.` : "")
      + "\nЩоб бот і застосунок впізнавали місце: в «Обліку» відкрий об'єкт → ⚙️ Дані → «📍 Я зараз на об'єкті — запам'ятати місце».";
  }
  let intro = "";
  if (!opt.edited) intro = "📡 Бачу трансляцію геопозиції. Напишу, щойно приїдеш на об'єкт чи склад, де в «Обліку» збережене місце." + (sites.length ? "" : "\nПоки місце не збережене в жодного об'єкта: відкрий об'єкт → ⚙️ Дані → «📍 Я зараз на об'єкті».");
  if (hit) {
    if (st.site === hit.id) return intro || null;
    if (kv) await kv.put(stK, JSON.stringify({ site: hit.id, at: Date.now() }), { expirationTtl: 86400 });
    const cdK = "geo:cd:" + chatId + ":" + hit.id;
    if (kv && await kv.get(cdK)) return intro || null;
    if (kv) await kv.put(cdK, "1", { expirationTtl: COOLDOWN_S });
    return (intro ? intro + "\n\n" : "") + await hereText(c, hit);
  }
  // поїхав: забуваємо об'єкт, лише коли далеко за його межами (щоб не смикало на краю)
  if (st.site) { const was = sites.find(s => s.id === st.site);
    if (!was || geoDist(p, was) > geoR(was.r, p.acc) + 200) { if (kv) await kv.put(stK, JSON.stringify({ site: "", at: Date.now() }), { expirationTtl: 86400 }); } }
  return intro || null;
}
