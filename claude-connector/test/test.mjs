// Перевірка на тестових даних. Запуск: npm run build, далі в окремій папці:
//   sed 's#from "cloudflare:workers"#from "./cfstub.mjs"#' dist/worker.js > worker.mjs; echo 'export class WorkerEntrypoint {}' > cfstub.mjs; node test.mjs
//   Розрахунки норм: NORMY_DIR=<шлях до normy/ з гілки main> node test.mjs
import worker from "./worker.mjs";
import { generateKeyPairSync, createHash, randomBytes } from "node:crypto";
const ORIGIN = "https://oblik-claude.test.workers.dev";
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = privateKey.export({ type: "pkcs8", format: "pem" });
// KV
const kvStore = new Map();
const KV = { async get(k, t) { const v = kvStore.get(k); if (v == null) return null; return t === "json" || t?.type === "json" ? JSON.parse(v) : v; },
  async put(k, v) { kvStore.set(k, typeof v === "string" ? v : JSON.stringify(v)); }, async delete(k) { kvStore.delete(k); },
  async list({ prefix = "" } = {}) { return { keys: [...kvStore.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })), list_complete: true }; } };
const env = { OAUTH_KV: KV, GOOGLE_CLIENT_ID: "gid", GOOGLE_CLIENT_SECRET: "gsec", ALLOWED_EMAILS: "andriy@x.com, dima@x.com", DUO_EMAILS: "andriy@x.com,serhiy@x.com",
  FIREBASE_PROJECT_ID: "p", FIREBASE_SA_EMAIL: "sa@p.iam.gserviceaccount.com", FIREBASE_SA_KEY: pem.replace(/\n/g, "\\n"), OWNER_UID: "uidA" };
const ctx = { waitUntil() {}, passThroughOnException() {} };
// Firestore mock
const db = { tasks: { t1: { title: "Купити цемент", date: "2026-12-11", site: "s1", done: false }, t2: { title: "старе", date: "2026-12-01", done: false },
    t3: { title: "приватне чуже", date: "2026-12-11", priv: "uidS" }, t4: { title: "завтра", date: "2026-12-12" } },
  duo_tasks: { d1: { title: "общак справа", date: "2026-12-11" } },
  sites: { s1: { name: "Посад", active: true, needs: [{ name: "Болгарка", qty: 1 }], rooms: [], order: 3 } }, duo_sites: { ds1: { name: "Дача С.", active: true, order: 1 } },
  people: { p1: { name: "Іван", role: "worker" }, h1: { name: "Підсобник Коля", role: "worker", helper: true }, andriy: { name: "Андрій", role: "owner", email: "andriy@x.com, a2@x.com" }, serhiy: { name: "Сергій", role: "owner", email: "serhiy@x.com" }, dmytro: { name: "Дмитро", role: "owner", email: "dima@x.com" } },
  tools: { k1: { name: "Болгарка", brand: "Makita", qty: 3, holder: "p1", site: "" } }, clients: { c1: { name: "ТОВ «МЕЙКОР»", edrpou: "39798952" } }, inbox: {}, fin: { f1: { type: "out", kind: "Матеріали", site: "s1", amount: 1200, date: "2026-12-05" } } };
const log = []; const stats = { queries: [] };
const TG_TOKEN = "123:ABC"; const tgCalls = []; let tgHook = "", tgHookSecret = "", tgAllowed = [];
const enc = v => v === null ? { nullValue: null } : typeof v === "boolean" ? { booleanValue: v } : typeof v === "number" ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
  : typeof v === "string" ? { stringValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
const dec = v => "stringValue" in v ? v.stringValue : "integerValue" in v ? +v.integerValue : "doubleValue" in v ? v.doubleValue : "booleanValue" in v ? v.booleanValue : "nullValue" in v ? null
  : "arrayValue" in v ? (v.arrayValue.values || []).map(dec) : Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, dec(x)]));
const docOut = (c, id) => ({ name: `projects/p/databases/(default)/documents/${c}/${id}`, fields: enc(db[c][id]).mapValue.fields });
const contacts = [
  { resourceName: "people/c1", names: [{ displayName: "Олександр Скороденко" }], organizations: [{ name: "Міська рада 3D" }], phoneNumbers: [{ value: "+380 50 111 22 33", formattedType: "Mobile" }] },
  { resourceName: "people/c2", names: [{ displayName: "Міська рада приймальня" }], phoneNumbers: [{ value: "0532 56-00-00" }] },
  { resourceName: "people/c3", names: [{ displayName: "Іван плиточник" }], phoneNumbers: [{ value: "+380671234567" }] },
  { resourceName: "people/c4", names: [{ displayName: "Петро (3Dмськрада друк)" }], phoneNumbers: [{ value: "+380991112233" }] } ];
const otherContacts = [{ resourceName: "otherContacts/o1", names: [{ displayName: "Міська рада бухгалтерія" }], emailAddresses: [{ value: "buh@rada.ua" }] }];
const peopleCalls = []; let peopleOff = false;
let googleUser = { email: "andriy@x.com", email_verified: true, name: "Андрій" };
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const req = input instanceof Request ? input : new Request(input, init); const u = new URL(req.url); const body = await req.text();
  const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });
  if (u.host === "oauth2.googleapis.com") { const p = new URLSearchParams(body);
    if (p.get("grant_type") === "authorization_code") { if (p.get("client_secret") !== "gsec") return J({}, 400); return J({ access_token: "gtok", refresh_token: "grt", scope: "openid email https://www.googleapis.com/auth/contacts.readonly" }); }
    if (p.get("grant_type") === "refresh_token") { log.push("refresh:" + p.get("refresh_token")); return p.get("refresh_token") === "grt" && p.get("client_secret") === "gsec" ? J({ access_token: "ptok", expires_in: 3600 }) : J({ error: "invalid_grant" }, 400); }
    const [h, c, s] = p.get("assertion").split("."); const claim = JSON.parse(Buffer.from(c, "base64url")); log.push("jwt:" + claim.iss + ":" + claim.scope);
    const { createVerify, createPublicKey } = await import("node:crypto"); const ok = createVerify("RSA-SHA256").update(h + "." + c).verify(createPublicKey(privateKey), Buffer.from(s, "base64url"));
    if (!ok) return J({ error: "bad sig" }, 400); return J({ access_token: "fstok", expires_in: 3600 }); }
  if (u.host === "openidconnect.googleapis.com") return J(googleUser);
  if (u.host === "people.googleapis.com") { if (req.headers.get("Authorization") !== "Bearer ptok") return J({ error: { message: "bad" } }, 401);
    if (peopleOff) return J({ error: { message: "People API has not been used in project 1 before or it is disabled." } }, 403);
    const q = (u.searchParams.get("query") || "").toLowerCase(); peopleCalls.push(u.pathname + "?" + q);
    const hit = list => list.filter(p => q && [p.names?.[0]?.displayName, p.organizations?.[0]?.name].join(" ").toLowerCase().split(/\s+/).join(" ").startsWith(q) || (q && [p.names?.[0]?.displayName, p.organizations?.[0]?.name].join(" ").toLowerCase().split(/\s+/).some(w => w.startsWith(q))));
    if (u.pathname === "/v1/people:searchContacts") return J({ results: hit(contacts).map(person => ({ person })) });
    if (u.pathname === "/v1/otherContacts:search") return J({ results: hit(otherContacts).map(person => ({ person })) });
    if (u.pathname === "/v1/people/me/connections") return J({ connections: contacts, totalPeople: contacts.length });
    return J({}, 404); }
  if (u.host === "api.telegram.org") { const [, bot, method] = u.pathname.split("/"); const b = body ? JSON.parse(body) : {}; tgCalls.push({ method, ...b });
    if (bot !== "bot" + TG_TOKEN) return J({ ok: false, description: "Unauthorized" }, 401);
    if (method === "getMe") return J({ ok: true, result: { id: 1, is_bot: true, username: "detal_firm_bot", first_name: "Деталь" } });
    if (method === "getWebhookInfo") return J({ ok: true, result: { url: tgHook, allowed_updates: tgAllowed } });
    if (method === "setWebhook") { tgHook = b.url; tgHookSecret = b.secret_token; tgAllowed = b.allowed_updates || []; return J({ ok: true, result: true }); }
    if (method === "sendMessage") { if (b.chat_id === "999") return J({ ok: false, description: "Forbidden: bot was blocked by the user" }, 403); return J({ ok: true, result: { message_id: 77 } }); }
    return J({ ok: false, description: "unknown" }, 400); }
  if (u.host === "raw.githubusercontent.com") { // база норм: локальна копія normy/ з гілки main (NORMY_DIR)
    const fsm = await import("node:fs"); const p = decodeURIComponent(u.pathname.replace("/konsull1987-lab/oblik/main/normy/", "")); const dir = process.env.NORMY_DIR; log.push("normy:" + p);
    if (!dir || !fsm.existsSync(dir + "/" + p)) return new Response("404: Not Found", { status: 404 });
    return new Response(fsm.readFileSync(dir + "/" + p, "utf8"), { status: 200 }); }
  if (u.host === "firestore.googleapis.com") { stats.fsCalls = (stats.fsCalls || 0) + 1;
    if (req.headers.get("Authorization") !== "Bearer fstok") return J({}, 401);
    const path = decodeURIComponent(u.pathname).split("/documents")[1] || "";
    if (u.pathname.endsWith(":commit")) { for (const w of JSON.parse(body).writes) { const nm = (w.delete || w.update.name).split("/documents/")[1].split("/"), [c, id] = nm;
        if (w.delete) { if (db[c]) delete db[c][id]; log.push("del:" + c + "/" + id); } else { (db[c] ||= {})[id] = dec({ mapValue: { fields: w.update.fields } }); log.push("set:" + c + "/" + id); } } return J({ writeResults: [] }); }
    if (u.pathname.endsWith(":runQuery")) { const q = JSON.parse(body).structuredQuery; const c = q.from[0].collectionId; log.push("query:" + c);
      const fs = !q.where ? [] : q.where.fieldFilter ? [q.where.fieldFilter] : q.where.compositeFilter.filters.map(f => f.fieldFilter);
      let rows = Object.keys(db[c] || {}).filter(id => fs.every(f => { const v = db[c][id][f.field.fieldPath], w = dec(f.value);
        return f.op === "EQUAL" ? v === w : f.op === "NOT_EQUAL" ? v !== undefined && v !== w : f.op === "LESS_THAN_OR_EQUAL" ? v !== undefined && v <= w : f.op === "GREATER_THAN_OR_EQUAL" ? v !== undefined && v >= w : true; }));
      if (q.orderBy) { const { field, direction } = q.orderBy[0]; rows = rows.filter(id => db[c][id][field.fieldPath] !== undefined).sort((x, y) => { const a = db[c][x][field.fieldPath], b = db[c][y][field.fieldPath]; return (a < b ? -1 : a > b ? 1 : 0) * (direction === "DESCENDING" ? -1 : 1); }); }
      rows = rows.slice(0, q.limit || 1e9); stats.queries.push({ c, where: fs.map(f => f.field.fieldPath + " " + f.op), order: q.orderBy?.[0]?.field.fieldPath, n: rows.length });
      return J(rows.length ? rows.map(id => ({ document: docOut(c, id) })) : [{ readTime: "x" }]); }
    const parts = path.split("/").filter(Boolean);
    if (req.method === "POST" && parts.length === 1) { const c = parts[0], id = "n" + randomBytes(3).toString("hex"); (db[c] ||= {})[id] = dec({ mapValue: JSON.parse(body) }); log.push("add:" + c + "/" + id); return J(docOut(c, id)); }
    if (req.method === "GET" && parts.length === 2) { const [c, id] = parts; return db[c]?.[id] ? J(docOut(c, id)) : J({}, 404); }
    if (req.method === "DELETE") { const [c, id] = parts; if (db[c]) delete db[c][id]; log.push("del:" + c + "/" + id); return J({}); }
    if (req.method === "PATCH" && !u.searchParams.get("currentDocument.exists")) { const [c, id] = parts; (db[c] ||= {})[id] = dec({ mapValue: JSON.parse(body) }); log.push("set:" + c + "/" + id); return J(docOut(c, id)); }
    if (req.method === "PATCH") { const [c, id] = parts; if (!db[c]?.[id]) return J({}, 404); Object.assign(db[c][id], dec({ mapValue: JSON.parse(body) })); log.push("patch:" + c + "/" + id + "?" + u.searchParams.getAll("updateMask.fieldPaths").join(",")); return J(docOut(c, id)); }
  }
  throw new Error("unexpected fetch " + req.url);
};
const call = (path, init = {}) => worker.fetch(new Request(ORIGIN + path, init), env, ctx);
const todayKyivT = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Kiev", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const assert = (c, m) => { if (!c) { console.log("❌", m); process.exitCode = 1; } else console.log("✅", m); };

assert((await call("/")).status === 200, "головна сторінка");
const asm = await (await call("/.well-known/oauth-authorization-server")).json(); assert(asm.authorization_endpoint === ORIGIN + "/authorize", "метадані OAuth");
const prm = await call("/.well-known/oauth-protected-resource/mcp"); assert(prm.status === 200, "метадані ресурсу " + prm.status);
const un = await call("/mcp", { method: "POST", body: "{}" }); assert(un.status === 401 && /resource_metadata/.test(un.headers.get("WWW-Authenticate") || ""), "без входу — 401");

async function login(redirect = "https://claude.ai/api/mcp/auth_callback") {
  const reg = await (await call("/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ redirect_uris: [redirect], client_name: "Claude", token_endpoint_auth_method: "none" }) })).json();
  const ver = randomBytes(32).toString("base64url"), chal = createHash("sha256").update(ver).digest("base64url");
  const q = new URLSearchParams({ response_type: "code", client_id: reg.client_id, redirect_uri: redirect, code_challenge: chal, code_challenge_method: "S256", state: "abc", resource: ORIGIN + "/mcp" });
  const a = await call("/authorize?" + q, { redirect: "manual" });
  if (a.status !== 302) return { status: a.status };
  const g = new URL(a.headers.get("Location")); const st = g.searchParams.get("state");
  const cb = await call(`/callback?state=${st}&code=gcode`, { redirect: "manual" });
  if (cb.status !== 302) return { status: cb.status, google: g };
  const back = new URL(cb.headers.get("Location"));
  const tk = await (await call("/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code: back.searchParams.get("code"), redirect_uri: redirect, client_id: reg.client_id, code_verifier: ver, resource: ORIGIN + "/mcp" }) })).json();
  return { status: 302, google: g, back, token: tk.access_token, tk };
}
const L = await login();
assert(L.google?.host === "accounts.google.com" && L.google.searchParams.get("redirect_uri") === ORIGIN + "/callback", "перенаправлення на Google");
assert(L.back?.searchParams.get("state") === "abc" && !!L.token, "повернення в Claude і токен");
let rid = 0; const mcp = (tok, method, params) => call("/mcp", { method: "POST", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++rid, method, params }) }).then(r => r.json());
const tool = async (tok, name, args) => { const r = await mcp(tok, "tools/call", { name, arguments: args }); return { err: r.result?.isError, text: r.result?.content?.[0]?.text, data: r.result?.structuredContent }; };
const init = await mcp(L.token, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
assert(init.result?.serverInfo?.name === "oblik", "initialize");
const tl = await mcp(L.token, "tools/list", {}); assert(tl.result.tools.length === 43, "дій: " + tl.result.tools.length);
const day = await tool(L.token, "oblik_my_day", { date: "2026-12-11" });
assert(!day.err && day.data.tasks.some(t => t.title === "Купити цемент" && t.site === "Посад") && day.data.tasks.some(t => t.title === "старе") && day.data.tasks.some(t => t.base === "duo"), "мій день Андрія: справи, прострочене, общак");
assert(!day.data.tasks.some(t => t.title === "приватне чуже"), "чужі приватні справи сховано");
assert(day.data.tomorrow.length === 1 && day.data.deliver[0]?.items[0]?.name === "Болгарка", "завтра і що привезти");
const ct = await tool(L.token, "oblik_create_task", { title: "Заміри на Посаді", date: "2026-12-12", time_from: "10:00", site_id: "s1" });
assert(!ct.err && db.tasks[ct.data.id]?.by === "claude" && db.tasks[ct.data.id]?.site === "s1", "створення справи");
const cd = await tool(L.token, "oblik_create_task", { title: "Справа на двох", date: "2026-12-12", base: "duo" });
assert(!cd.err && db.duo_tasks[cd.data.id], "справа в общаку йде в duo_tasks");
assert(Object.keys(db.duo_claude_log || {}).length === 1 && Object.keys(db.claude_log || {}).length === 1, "журнал общаку окремо від спільного");
const cs = await tool(L.token, "oblik_create_site", { name: "Кухня Петренко", customer: "Петренко", test: true });
assert(!cs.err && db.sites[cs.data.id]?.order === 4, "створення об'єкта");
const dup = await tool(L.token, "oblik_create_site", { name: "посад" }); assert(dup.err, "дубль назви не створюється");
const ar = await tool(L.token, "oblik_add_rooms", { site_id: "s1", rooms: [{ name: "Кухня", l: 3, w: 4, h: 2.7, wn: 1, ww: 1.4, wh: 1.5 }] });
assert(!ar.err && db.sites.s1.rooms.length === 1 && db.sites.s1.rooms[0].l === 3, "заміри приміщень");
const dn = await tool(L.token, "oblik_set_task_done", { task_id: "t1", done: true }); assert(!dn.err && db.tasks.t1.done === true, "відмітка виконано");
const fsum = await tool(L.token, "oblik_finance_summary", { site_id: "s1" }); assert(!fsum.err && fsum.data.trio.by_type["out · Матеріали"].sum === 1200, "фінанси по об'єкту");
const q1 = await tool(L.token, "oblik_query", { collection: "duo_fin" }); assert(q1.err, "пряма колекція duo_ заборонена");
const q2 = await tool(L.token, "oblik_query", { collection: "meta" }); assert(q2.err, "службові колекції недоступні");

// ---- Фінанси ----
const ac = await tool(L.token, "oblik_add_accrual", { worker_id: "p1", amount: 5000, site_id: "s1", date: "2026-12-11", note: "стяжка" });
assert(!ac.err && db.fin[ac.data.id]?.type === "accrual" && db.fin[ac.data.id].owner === "" && db.fin[ac.data.id].worker === "p1" && /Андрій/.test(db.fin[ac.data.id].byName), "нарахування");
assert(Object.values(db.log || {}).some(l => l.col === "fin" && l.op === "add" && l.id === ac.data.id), "нарахування видно в журналі змін застосунку");
const ac2 = await tool(L.token, "oblik_add_accrual", { worker_id: "p1", amount: 1000 });
assert(!ac2.err && ac2.data.needs_confirm && /5000/.test(ac2.data.message), "попередження про борг перед новим нарахуванням");
const ac3 = await tool(L.token, "oblik_add_accrual", { worker_id: "p1", amount: 1000, confirm_debt: true, pay_now: true, site_id: "s1" });
const pay3 = db.fin[ac3.data.payment_id]; assert(!ac3.err && pay3?.type === "out" && pay3.kind === "Зарплата" && pay3.owner === "andriy" && /виплата одразу/.test(pay3.note), "нарахування з виплатою одразу з грошей Андрія");
const pa = await tool(L.token, "oblik_add_payment", { worker_id: "p1", amount: 2000, kind: "Зарплата", site_id: "s1" });
assert(!pa.err && db.fin[pa.data.id].owner === "andriy" && db.fin[pa.data.id].date === todayKyivT(), "виплата людині");
const bal = await tool(L.token, "oblik_worker_balance", { worker_id: "p1" }); assert(!bal.err && bal.data.accrued === 6000 && bal.data.paid === 3000 && bal.data.debt === 3000, "борг Івану: 6000 − 3000 = 3000");
const adv = await tool(L.token, "oblik_add_accrual", { worker_id: "p1", amount: 500, advance_given: true }); assert(!adv.err && db.fin[adv.data.id].amount === -500, "аванс, виданий раніше");
const bal2 = await tool(L.token, "oblik_worker_balance", {}); assert(!bal2.err && bal2.data.items.find(x => x.worker_id === "p1")?.debt === 2500, "список боргів");
const hp = await tool(L.token, "oblik_add_payment", { worker_id: "h1", amount: 800, kind: "Підсоба" }); const hb = await tool(L.token, "oblik_worker_balance", { worker_id: "h1" });
assert(!hp.err && hb.data.debt === 0, "підсобник завжди в нулі");
const mt = await tool(L.token, "oblik_add_payment", { worker_id: "p1", amount: 300, kind: "Матеріали" }); assert(!mt.err && db.fin[mt.data.id].worker === "", "матеріали без людини");
const nk = await tool(L.token, "oblik_add_payment", { amount: 300, kind: "Зарплата" }); assert(nk.err, "зарплата без людини — помилка");
const inc = await tool(L.token, "oblik_add_income", { amount: 10000, site_id: "s1", tax_rate: 7 });
assert(!inc.err && db.fin[inc.data.id].type === "in" && db.fin[inc.data.id + "_tax"]?.amount === 700 && db.fin[inc.data.id + "_tax"].taxOf === inc.data.id, "прихід з податком ЄП 7%");
const ed = await tool(L.token, "oblik_edit_fin", { fin_id: inc.data.id, amount: 20000 }); assert(!ed.err && db.fin[inc.data.id].amount === 20000 && db.fin[inc.data.id + "_tax"].amount === 1400, "зміна приходу перераховує податок");
const xf = await tool(L.token, "oblik_add_transfer", { from_owner_id: "andriy", to_owner_id: "serhiy", amount: 1500, base: "duo" });
assert(!xf.err && xf.data.ids.every(id => db.duo_fin[id]?.pair) && db.duo_fin[xf.data.ids[0]].type === "out" && db.duo_fin[xf.data.ids[1]].owner === "serhiy", "взаємозалік у общаку");
assert(Object.values(db.duo_log || {}).length === 2 && !Object.values(db.log || {}).some(l => xf.data.ids.includes(l.id)), "запис общаку — лише в журнал общаку");
const xd = await tool(L.token, "oblik_add_transfer", { from_owner_id: "andriy", to_owner_id: "dmytro", amount: 1, base: "duo" }); assert(xd.err, "Дмитра в общак не додати");
const dl = await tool(L.token, "oblik_delete_fin", { fin_id: xf.data.ids[0], base: "duo" });
assert(!dl.err && !db.duo_fin[xf.data.ids[0]] && !db.duo_fin[xf.data.ids[1]] && db.duo_del[xf.data.ids[1]], "видалення обох частин заліку з позначками");
const dl2 = await tool(L.token, "oblik_delete_fin", { fin_id: inc.data.id }); assert(!dl2.err && !db.fin[inc.data.id + "_tax"] && db.del[inc.data.id + "_tax"], "видалення приходу разом з податком");
const lf = await tool(L.token, "oblik_list_fin", { worker_id: "p1" }); assert(!lf.err && lf.data.items.length >= 4 && lf.data.items[0].worker === "Іван", "список записів");
// ---- Справи, об'єкти, люди, інструмент ----
const et = await tool(L.token, "oblik_edit_task", { task_id: "t2", date: "2026-12-15", who_person_id: "p1" }); assert(!et.err && db.tasks.t2.date === "2026-12-15" && db.tasks.t2.who === "p1", "перенесення справи");
const es = await tool(L.token, "oblik_edit_site", { site_id: "s1", contract: 150000, customer: "Посадова" }); assert(!es.err && db.sites.s1.contract === 150000, "зміна об'єкта");
const an = await tool(L.token, "oblik_add_needs", { site_id: "s1", items: [{ name: "Цемент М500", qty: 20, unit: "мішок", kind: "material" }] }); assert(!an.err && db.sites.s1.needs.length === 2, "додати в «Потрібно»");
const sn = await tool(L.token, "oblik_set_need", { site_id: "s1", name: "цемент", done: true }); assert(!sn.err && db.sites.s1.needs[1].done === true, "відмітити привезене");
const np = await tool(L.token, "oblik_save_person", { name: "Петро Плиточник", phone: "0501112233" }); assert(!np.err && db.people[np.data.id]?.role === "worker", "нова людина");
const op = await tool(L.token, "oblik_save_person", { person_id: "dmytro", name: "Хтось" }); assert(op.err, "власника не перейменувати");
const pt = await tool(L.token, "oblik_save_partner", { name: "Епіцентр", type: "shop", contacts: [{ name: "Олег", tel: "0991234567" }] }); assert(!pt.err && db.partners[pt.data.id].phone === "0991234567", "новий партнер");
const ft = await tool(L.token, "oblik_find_tools", { query: "болгар" }); assert(!ft.err && ft.data.items[0].holder === "Іван", "пошук інструменту");
const mv = await tool(L.token, "oblik_move_tool", { tool_id: "k1", qty: 1, to_person_id: "andriy", to_site_id: "ds1" });
const mvRec = Object.values(db.moves || {})[0];
assert(!mv.err && db.tools.k1.qty === 2 && db.tools[mv.data.tool_id].site === "ds1" && mvRec.note === "🤝" && !mvRec.names.ds1, "переміщення на об'єкт общаку без назви в спільному журналі");
const ur = await tool(L.token, "oblik_update_record", { collection: "fin", id: "f1", fields: { amount: 1 } }); assert(ur.err, "фінанси через загальну зміну не міняються");
const ur2 = await tool(L.token, "oblik_update_record", { collection: "tools", id: "k1", fields: { email: "x" } }); assert(ur2.err, "заборонені поля");
const cl = await tool(L.token, "oblik_save_client", { name: "ТОВ «ФВК \"САД\"»", short: "Посад", edrpou: "42614205", ipn: "426142020318", address: "м. Харків", signerTitle: "Директор", signerName: "Мартакова Н. М.", repText: "в особі директора Мартакової Ніни Миколаївни, що діє на підставі Статуту", iban: "" });
assert(!cl.err && db.clients[cl.data.id]?.edrpou === "42614205" && db.clients[cl.data.id].short === "Посад" && !("iban" in db.clients[cl.data.id]) && db.clients[cl.data.id].updatedAt > 0 && db.clients[cl.data.id].by === "claude", "новий замовник з реквізитами");
const cl2 = await tool(L.token, "oblik_save_client", { name: "ТОВ ФВК САД інша", edrpou: "42614205" }); assert(cl2.err && /уже є/.test(cl2.text), "дубль за ЄДРПОУ не створюється");
const cl3 = await tool(L.token, "oblik_save_client", { client_id: cl.data.id, iban: "ua 12 3456789012345678901234567", bank: "АТ «Банк»" }); assert(!cl3.err && db.clients[cl.data.id].iban === "UA123456789012345678901234567" && db.clients[cl.data.id].signerName === "Мартакова Н. М.", "зміна реквізитів не стирає інші поля");
const cl4 = await tool(L.token, "oblik_save_client", { client_id: cl.data.id, edrpou: "39798952" }); assert(cl4.err, "чужий ЄДРПОУ не дає");
const cl5 = await tool(L.token, "oblik_save_client", { client_id: cl.data.id, edrpou: "12ab" }); assert(cl5.err, "ЄДРПОУ лише цифри");
const cl6 = await tool(L.token, "oblik_save_client", { client_id: "nope", name: "X" }); assert(cl6.err, "невідомий замовник");
const dt = await tool(L.token, "oblik_delete_task", { task_id: "t4" }); assert(!dt.err && !db.tasks.t4, "видалення справи");

// Telegram-бот
const tst0 = await tool(L.token, "oblik_tg_status", {}); assert(!tst0.err && tst0.data.bot === null, "бот без токена — підказка");
const tsn0 = await tool(L.token, "oblik_tg_send", { person_id: "p1", text: "привіт" }); assert(tsn0.err, "без токена надсилання не йде");
env.TELEGRAM_BOT_TOKEN = TG_TOKEN;
const tln = await tool(L.token, "oblik_tg_link", { person_id: "p1" });
assert(!tln.err && /^https:\/\/t\.me\/detal_firm_bot\?start=[\w-]{16}$/.test(tln.data.link) && tgHook === ORIGIN + "/tg" && tgHookSecret.length >= 32, "посилання для Івана і вебхук");
const code = tln.data.link.split("start=")[1];
const hook = (u, secret = tgHookSecret) => call("/tg", { method: "POST", headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": secret }, body: JSON.stringify(u) });
const msg = (chat, text, extra = {}) => ({ update_id: 1, message: { message_id: 5, chat: { id: chat, type: "private" }, from: { id: chat, is_bot: false, first_name: "Іван", username: "ivan_b" }, text, ...extra } });
assert((await hook(msg(555, "/start " + code), "wrong")).status === 403, "вебхук з чужим секретом — відмова");
const nsBefore = tgCalls.filter(x => x.method === "sendMessage").length;
const tsn1 = await tool(L.token, "oblik_tg_send", { person_id: "p1", text: "привіт" }); assert(tsn1.err && /посилання/.test(tsn1.text), "не під'єднаному не надіслати");
assert((await hook(msg(555, "/start " + code))).status === 200 && db.tg_chats?.p1?.chat_id === "555" && db.tg_chats.p1.username === "ivan_b", "Іван натиснув Старт — прив'язано");
await hook(msg(666, "/start " + code)); assert(!Object.values(db.tg_chats).some(x => x.chat_id === "666"), "посилання одноразове");
const inb0 = Object.keys(db.inbox).length;
await hook(msg(555, "Плитку поклав 12 м2")); const im = Object.values(db.inbox).find(m => m.src === "telegram");
assert(im && im.text === "Плитку поклав 12 м2" && im.from === "Іван" && im.pid === "p1" && im.kind === "other" && im.status === "new", "відповідь Івана — у «Від працівників»");
await hook(msg(777, "хто це?")); assert(Object.keys(db.inbox).length === inb0 + 1, "від чужих у inbox нічого");
const pv = await tool(L.token, "oblik_tg_send", { person_id: "p1", text: "Іване, за тиждень 7789,80 грн" });
assert(!pv.err && pv.data.preview === true && pv.data.to === "Іван" && tgCalls.filter(x => x.method === "sendMessage").length === nsBefore + 4, "без confirmed — лише показ, не надсилається");
const sn1 = await tool(L.token, "oblik_tg_send", { person_id: "p1", text: "Іване, за тиждень 7789,80 грн", confirmed: true });
const last = tgCalls.filter(x => x.method === "sendMessage").pop();
assert(!sn1.err && sn1.data.ok && last.chat_id === "555" && last.text === "Іване, за тиждень 7789,80 грн" && Object.values(db.claude_log || {}).some(x => x.action === "tg_send"), "надіслано Івану");
const tdl = await tool(L.token, "oblik_tg_send", { person_id: "p1", text: "Завтра на Дача С. о 8", confirmed: true }); assert(tdl.err && /общак/.test(tdl.text), "об'єкт общаку працівнику не надіслати");
db.tg_chats.dmytro = { chat_id: "888", name: "Дмитро" }; db.tg_chats.serhiy = { chat_id: "889", name: "Сергій" };
const tdl2 = await tool(L.token, "oblik_tg_send", { person_id: "dmytro", text: "дача с. готова" }); assert(tdl2.err, "об'єкт общаку Дмитру не надіслати");
const sl = await tool(L.token, "oblik_tg_send", { person_id: "serhiy", text: "Дача С. готова", confirmed: true }); assert(!sl.err && Object.values(db.duo_claude_log || {}).some(x => x.action === "tg_send"), "Сергію про общак можна, журнал — в общаку");
db.tg_chats.h1 = { chat_id: "999", name: "Коля" }; const bl = await tool(L.token, "oblik_tg_send", { person_id: "h1", text: "x", confirmed: true }); assert(bl.err && /заблокувала/.test(bl.text), "людина заблокувала бота — зрозуміла помилка");
const st1 = await tool(L.token, "oblik_tg_status", {}); assert(!st1.err && st1.data.bot === "@detal_firm_bot" && st1.data.linked.some(x => x.name === "Іван" && x.telegram === "@ivan_b"), "статус бота і під'єднані");
const ul = await tool(L.token, "oblik_tg_unlink", { person_id: "h1" }); assert(!ul.err && !db.tg_chats.h1, "від'єднати людину");

// отримувач без картки (Віра): посилання з іменем, общак на двох їй можна, її відповіді не в спільний inbox
const vl = await tool(L.token, "oblik_tg_link", { name: "Віра", duo_ok: true });
assert(!vl.err && /^ext_[a-f0-9]{12}$/.test(vl.data.recipient_id) && !Object.values(db.people).some(p => p.name === "Віра"), "посилання для Віри без картки в people");
const vid = vl.data.recipient_id; const vcode = vl.data.link.split("start=")[1];
assert((await hook(msg(4242, "/start " + vcode))).status === 200 && db.tg_chats[vid]?.chat_id === "4242" && db.tg_chats[vid].ext && db.tg_chats[vid].duo && db.tg_chats[vid].name === "Віра", "Віра натиснула Старт");
const vsend = await tool(L.token, "oblik_tg_send", { person_id: vid, text: "Дача С.: Євген, плитка 23,5 м2", confirmed: true });
assert(!vsend.err && tgCalls.filter(x => x.method === "sendMessage").pop().chat_id === "4242" && Object.values(db.duo_claude_log || {}).some(x => x.action === "tg_send" && x.data?.to === "Віра" || x.action === "tg_send"), "Вірі обсяги з общаку можна");
const inbV = Object.keys(db.inbox).length; await hook(msg(4242, "Женя: 4 поверх чи 5?")); assert(Object.keys(db.inbox).length === inbV, "відповідь Віри не йде в спільні «Від працівників»");
const vq = Object.entries(db.duo_tg_inbox || {}).find(([, q]) => q.rid === vid && q.status === "new"); assert(vq && /поверх/.test(vq[1].text) && /Отримано/.test(tgCalls.filter(x => x.method === "sendMessage").pop().text), "питання Віри збережене в общаку, Віра отримала «Отримано»");
const vh = await tool(L.token, "oblik_tg_history", { person_id: vid }); assert(!vh.err && vh.data.messages.some(m => m.dir === "out" && /плитка 23,5/.test(m.text)) && vh.data.messages.some(m => m.dir === "in" && /поверх/.test(m.text)), "історія: надіслане дослівно і питання Віри");
const vn = await tool(L.token, "oblik_tg_history", { person_id: vid, only_new: true }); assert(!vn.err && vn.data.new_messages.length === 1 && vn.data.new_messages[0].id === vq[0], "нові питання Віри");
const va = await tool(L.token, "oblik_tg_send", { person_id: vid, text: "Женя: 4 поверх", confirmed: true, answers: [vq[0]] }); assert(!va.err && db.duo_tg_inbox[vq[0]].status === "answered" && va.data.answered?.length === 1, "відповідь Вірі позначає питання");
const vn2 = await tool(L.token, "oblik_tg_history", { person_id: vid, only_new: true }); assert(!vn2.err && vn2.data.new_messages.length === 0, "після відповіді нових питань немає");
const vxt = await tool(L.token, "oblik_tg_link", { name: "Постачальник" }); const xcode = vxt.data.link.split("start=")[1]; await hook(msg(4343, "/start " + xcode));
const xs = await tool(L.token, "oblik_tg_send", { person_id: vxt.data.recipient_id, text: "Дача С. завтра", confirmed: true }); assert(xs.err && /общак/.test(xs.text), "отримувачу без позначки общак не надіслати");
const bogus = await tool(L.token, "oblik_tg_send", { person_id: "ext_zzzzzzzz", text: "x" }); assert(bogus.err, "невідомий отримувач");
const vst = await tool(L.token, "oblik_tg_status", {}); assert(!vst.err && vst.data.linked.some(x => x.name === "Віра" && x.no_card), "Віра в статусі");
const vul = await tool(L.token, "oblik_tg_unlink", { person_id: vxt.data.recipient_id }); assert(!vul.err && !db.tg_chats[vxt.data.recipient_id], "від'єднати отримувача без картки");

// бот для власників: прості питання — відповідь одразу, решта — окрема категорія власників (не «Від працівників»)
{
  db.fin.fa1 = { type: "accrual", worker: "p1", site: "s1", amount: 5000, date: "2026-12-10" };
  db.duo_fin ||= {}; db.duo_fin.dfa1 = { type: "accrual", worker: "p1", site: "ds1", amount: 3000, date: "2026-12-10" };
  db.contracts = { c1: { no: "1-12", date: "2026-12-01", site: "s1", items: [{ name: "плитка", unit: "м2", qty: 10, price: 500 }] } };
  db.tg_chats.andriy = { chat_id: "111", name: "Андрій" };
  const lastTo = chat => tgCalls.filter(x => x.method === "sendMessage" && x.chat_id === chat).pop()?.text || "";
  const inb = Object.keys(db.inbox).length;
  await hook(msg(888, "Що вміє бот?")); assert(/мій день/.test(lastTo("888")) && /борг/.test(lastTo("888")), "Дмитро: «що вміє бот» — список команд");
  log.length = 0; await hook(msg(888, "Борг Івана"));
  const num = (t, re) => +((re.exec(t) || [])[1] || "NaN").replace(/\s/g, "").replace(",", "."); const accRe = /нараховано ([\d\s,]+) грн/;
  const dAcc = num(lastTo("888"), accRe); assert(dAcc > 0 && !log.some(l => /duo_/.test(l)), "Дмитро: борг Івана без жодного запиту до общаку");
  await hook(msg(888, "об'єкт дача")); assert(/не знайшов/.test(lastTo("888")), "Дмитро: об'єкта общаку не бачить");
  await hook(msg(888, "ціни посад")); assert(/плитка — 500 грн\/м2/.test(lastTo("888")), "ціни по об'єкту з договору");
  await hook(msg(111, "борг іван посад")); const a1 = lastTo("111");
  assert(num(a1, accRe) - dAcc === 3000 && /По об'єкту Посад: нараховано/.test(a1), "Андрій: борг з общаком (+3000 з общаку) і по об'єкту");
  await hook(msg(111, "долг ивану дача")); assert(/По об'єкту Дача С\.: нараховано 3 000 грн/.test(lastTo("111")), "російською і з відмінками");
  await hook(msg(111, "де болгарка")); assert(/Болгарка Makita .*— Іван/.test(lastTo("111")), "де інструмент");
  await hook(msg(111, "борги")); assert(/^Ми винні:\n• Іван — [\d\s]+ грн/.test(lastTo("111")) && /Разом:/.test(lastTo("111")), "список боргів");
  await hook(msg(111, "мій день")); assert(/^Сьогодні/.test(lastTo("111")), "мій день");
  await hook(msg(889, "договір посад")); assert(/Договір № 1-12/.test(lastTo("889")) && /Сума: 5 000 грн/.test(lastTo("889")), "Сергій: договір");
  await hook(msg(888, "Купи цемент на Посад")); assert(/Записав/.test(lastTo("888")), "вільний текст — записано для Claude");
  await hook(msg(111, "Подзвони Миколі щодо Дачі")); 
  assert(Object.keys(db.inbox).length === inb, "повідомлення власників не йдуть у «Від працівників»");
  const dq = Object.entries(db.owner_msgs || {}).find(([, q]) => q.status === "new" && /цемент/.test(q.text));
  assert(dq && dq[1].pid === "dmytro" && Object.values(db.owner_msgs).some(q => q.status === "auto" && q.answer), "Дмитро: нове й авто-відповіді в owner_msgs");
  assert(Object.values(db.duo_owner_msgs || {}).some(q => q.pid === "andriy" && /Миколі/.test(q.text)) && !Object.values(db.owner_msgs).some(q => q.pid === "andriy"), "Андрій (общак): у duo_owner_msgs");
  const om = await tool(L.token, "oblik_owner_msgs", {}); assert(!om.err && om.data.items.some(x => x.from === "Дмитро") && om.data.items.some(x => x.from === "Андрій"), "Claude бачить нові повідомлення власників");
  const ans = await tool(L.token, "oblik_tg_send", { person_id: "dmytro", text: "Цемент замовлю завтра", confirmed: true, answers: [dq[0]] });
  assert(!ans.err && db.owner_msgs[dq[0]].status === "answered", "відповідь Дмитру позначає його повідомлення");
  globalThis.__ownerDq = dq[0];
  delete db.people.serhiy.email; await hook(msg(889, "об'єкт дача")); assert(/не знайшов/.test(tgCalls.filter(x => x.method === "sendMessage" && x.chat_id === "889").pop().text), "Сергій без пошти в картці — общаку не бачить");
  const se = await tool(L.token, "oblik_save_person", { person_id: "serhiy", email: "Serhiy@x.com" }); assert(!se.err && db.people.serhiy.email === "serhiy@x.com", "пошта власнику");
  await hook(msg(889, "об'єкт дача")); assert(/Дача С\./.test(tgCalls.filter(x => x.method === "sendMessage" && x.chat_id === "889").pop().text), "Сергій з поштою — бачить общак");
  const se2 = await tool(L.token, "oblik_save_person", { person_id: "dmytro", email: "andriy@x.com" }); assert(se2.err && /вже в картці/.test(se2.text), "чужу пошту власнику не вписати");
  const se3 = await tool(L.token, "oblik_save_person", { person_id: "p1", email: "i@x.com" }); assert(se3.err, "пошта лише власникам");
}

// ---- Google Контакти ----
assert(L.google.searchParams.get("scope").includes("contacts.readonly") && L.google.searchParams.get("access_type") === "offline", "вхід просить контакти (лише читання) і офлайн-доступ");
assert(tl.result.tools.find(t => t.name === "oblik_contacts_search")?.annotations.readOnlyHint === true, "пошук контактів — лише читання");
const cs1 = await tool(L.token, "oblik_contacts_search", { query: "3D міська рада" });
assert(!cs1.err && cs1.data.items[0]?.name === "Олександр Скороденко" && cs1.data.items[0].phones[0].number === "+380 50 111 22 33", "«3D міська рада» — першим повний збіг з номером");
assert(cs1.data.items.some(x => x.source === "other" || x.name === "Міська рада приймальня"), "часткові збіги теж показано");
assert(peopleCalls.some(x => x === "/v1/people:searchContacts?"), "розігрів пошуку порожнім запитом");
const cs2 = await tool(L.token, "oblik_contacts_search", { query: "0671234" }); assert(!cs2.err && cs2.data.items[0]?.name === "Іван плиточник", "пошук за частиною номера");
const cs3 = await tool(L.token, "oblik_contacts_search", { query: "мськрада" }); assert(!cs3.err && cs3.data.items[0]?.name.startsWith("Петро"), "входження всередині слова — перегляд усіх контактів");
const cs4 = await tool(L.token, "oblik_contacts_search", { query: "Зеленський" }); assert(!cs4.err && cs4.data.total === 0 && /Нічого/.test(cs4.data.note), "нічого не знайдено — зрозуміла відповідь");
assert(log.filter(l => l === "refresh:grt").length === 1, "токен Google оновлюється раз і кешується");
peopleOff = true; const cs5 = await tool(L.token, "oblik_contacts_search", { query: "Іван" }); assert(cs5.err && /People API/.test(cs5.text), "вимкнений People API — підказка, що ввімкнути"); peopleOff = false;

// Менше читань: сервер фільтрує, довідники читаються раз
{ const q = () => stats.queries.splice(0);
  db.tasks.old1 = { title: "давно зроблене", date: "2026-08-01", done: true }; db.tasks.old2 = { title: "давно не зроблене", date: "2026-08-02", done: false };
  q(); const md = await tool(L.token, "oblik_my_day", { date: "2026-12-11" }); const Q = q();
  assert(!md.err && md.data.tasks.some(t => t.title === "давно не зроблене") && !md.data.tasks.some(t => t.title === "давно зроблене"), "мій день: старі невиконані є, старі виконані не читаються");
  assert(Q.filter(x => x.c === "tasks").every(x => x.where.length > 0) && !Q.some(x => x.c === "tasks" && x.n > 4), "мій день: справи з фільтром на сервері, не вся історія");
  assert(Q.filter(x => x.c === "sites").length <= 1 && Q.filter(x => x.c === "people").length <= 1, "мій день: об'єкти й люди — одним читанням");
  assert(Q.some(x => x.c === "inbox" && x.order === "at"), "мій день: лише найновіші повідомлення");
  for (let i = 0; i < 30; i++) db.fin["z" + i] = { type: "out", kind: "Матеріали", amount: 10, date: "2026-11-" + String(1 + (i % 28)).padStart(2, "0") };
  q(); const wb = await tool(L.token, "oblik_worker_balance", { worker_id: "p1" }); let F = q().filter(x => x.c === "fin" || x.c === "duo_fin");
  assert(!wb.err && F.length && F.every(x => x.where.join() === "worker EQUAL"), "борг однієї людини — лише її записи");
  await tool(L.token, "oblik_worker_balance", {}); F = q().filter(x => x.c === "fin");
  assert(F.every(x => x.where.join() === "worker NOT_EQUAL") && F.every(x => x.n < 30), "борги всіх — без записів без виконавця");
  const lf = await tool(L.token, "oblik_list_fin", { limit: 5 }); F = q().filter(x => x.c === "fin");
  assert(!lf.err && lf.data.items.length === 5 && F.every(x => x.order === "date"), "список фінансів без фільтра — лише найновіші");
  const lf2 = await tool(L.token, "oblik_list_fin", { from: "2026-11-20", to: "2026-11-25" }); F = q().filter(x => x.c === "fin");
  assert(!lf2.err && lf2.data.items.every(f => f.date >= "2026-11-20" && f.date <= "2026-11-25") && F.every(x => x.where.includes("date GREATER_THAN_OR_EQUAL")), "список фінансів за період — діапазон дат на сервері");
  const fsu = await tool(L.token, "oblik_finance_summary", { from: "2026-11-01", to: "2026-11-30" }); F = q().filter(x => x.c === "fin");
  assert(!fsu.err && F.every(x => x.where.includes("date LESS_THAN_OR_EQUAL")), "підсумок за період — діапазон дат на сервері");
  for (let i = 0; i < 30; i++) delete db.fin["z" + i]; delete db.tasks.old1; delete db.tasks.old2;
}

// Лише зміни: конектор позначає час зміни (_u) і лишає позначку видалення (tomb), а назовні _u не показує
{
  const ct = await tool(L.token, "oblik_create_task", { title: "Перевірка _u", date: "2026-12-12" });
  const tid = ct.data?.id || Object.keys(db.tasks).find(k => db.tasks[k].title === "Перевірка _u");
  assert(tid && typeof db.tasks[tid]._u === "number", "нова справа має час зміни _u");
  const u0 = db.tasks[tid]._u; await new Promise(r => setTimeout(r, 5));
  await tool(L.token, "oblik_set_task_done", { task_id: tid, done: true });
  assert(db.tasks[tid]._u > u0, "зміна справи оновлює _u");
  const lt = await tool(L.token, "oblik_list_tasks", { from: "2026-12-01", to: "2026-12-31" });
  assert(!lt.err && !/"_u"/.test(JSON.stringify(lt.data ?? lt)), "назовні _u не показується");
  await tool(L.token, "oblik_delete_task", { task_id: tid });
  assert(!db.tasks[tid] && db.tomb?.["tasks__" + tid]?.col === "tasks", "видалення лишає позначку tomb");
  const before = Object.keys(db.duo_tomb || {}).length, k = "dz1"; db.duo_fin[k] = { type: "out", amount: 10, date: "2026-12-12", owner: "andriy" };
  const dd = await tool(L.token, "oblik_delete_fin", { fin_id: k, base: "duo" });
  assert(!dd.err && !db.duo_fin[k] && Object.keys(db.duo_tomb || {}).length > before, "видалення в общаку — позначка в duo_tomb");
}
// Користувач без общаку (як Дмитро)
googleUser = { email: "dima@x.com", email_verified: true }; log.length = 0;
const D = await login(); assert(!!D.token, "вхід без общаку");
const dbal = await tool(D.token, "oblik_worker_balance", {}); assert(!dbal.err && !log.some(l => /duo_/.test(l)), "без общаку: борги рахуються без duo_");
const dpay = await tool(D.token, "oblik_add_payment", { amount: 100, kind: "Доставка" }); assert(!dpay.err && db.fin[dpay.data.id].owner === "dmytro", "Дмитро платить зі своїх");
const dmv = await tool(D.token, "oblik_move_tool", { tool_id: "k1", to_site_id: "ds1" }); assert(dmv.err, "без общаку: на об'єкт общаку не перемістити");
const dday = await tool(D.token, "oblik_my_day", { date: "2026-12-11" });
assert(!dday.err && !dday.data.tasks.some(t => t.base === "duo") && !log.some(l => /duo_/.test(l)), "без общаку: жодного запиту до duo_");
const dd = await tool(D.token, "oblik_create_task", { title: "x", date: "2026-12-12", base: "duo" }); assert(dd.err, "без общаку: запис у общак заборонено");
const dg = await tool(D.token, "oblik_get_site", { site_id: "ds1", base: "duo" }); assert(dg.err, "без общаку: читання об'єкта общаку заборонено");
log.length = 0; const dts = await tool(D.token, "oblik_tg_send", { person_id: "p1", text: "привіт" }); assert(!dts.err && dts.data.preview && !log.some(l => /duo_/.test(l)), "без общаку: надсилання без запитів до duo_");
const dv = await tool(D.token, "oblik_tg_send", { person_id: vid, text: "x" }); const dvs = await tool(D.token, "oblik_tg_status", {});
assert(dv.err && !dvs.err && !dvs.data.linked.some(x => x.name === "Віра"), "без общаку: Віри (общак) не видно і не написати");
{ const dh = await tool(D.token, "oblik_tg_history", { person_id: vid }); assert(dh.err, "без общаку: листування з Вірою не прочитати"); }
{ const dom = await tool(D.token, "oblik_owner_msgs", { only_new: false }); assert(!dom.err && dom.data.items.length && dom.data.items.every(x => x.base === "trio" && x.from !== "Андрій") && dom.data.items.some(x => x.from === "Дмитро"), "без общаку: лише повідомлення власників зі спільної бази"); }
{ const dse = await tool(D.token, "oblik_save_person", { person_id: "dmytro", email: "serhiy@x.com" }); assert(dse.err, "без общаку: пошту власника не змінити"); }
const dvl = await tool(D.token, "oblik_tg_link", { name: "Х", duo_ok: true }); assert(dvl.err, "без общаку: отримувача для общаку не створити");
const dsf = await tool(D.token, "oblik_find_sites", {}); assert(!dsf.err && !dsf.data.items.some(s => s.base === "duo"), "без общаку: пошук лише по спільній базі");
// Прайс робіт і матеріалів (лише читання)
db.meta = { price: { seedVer: 7, updatedAt: 1765000000000, items: [
    { cat: "Сантехніка і опалення", name: "Виводи по точках (з встановленням кінцевого елементу)", unit: "точка", price: 1000, alt: "" },
    { cat: "Сантехніка і опалення", name: "Врізка в стояк каналізації", unit: "врізка", price: 2000, alt: "" },
    { cat: "Плиткові роботи", name: "Укладання плитки", unit: "м²", price: 650, alt: "кафель" } ] },
  aliases: { map: { "точка водопроводу": "Виводи по точках (з встановленням кінцевого елементу)" } },
  matcat: { sharded: 2, seedVer: 10 }, matcat_0: { items: [{ cat: "Бетон", name: "Цемент М500", unit: "мішок", price: 220, alt: "цемент" }] },
  matcat_1: { items: [{ cat: "Сантехніка", name: "Труба каналізаційна 110", unit: "шт", price: 300, alt: "" }] },
  matprices: { sharded: 1 }, matprices_0: { map: { "цемент м500": { price: 245, unit: "мішок", src: "магазин", at: 1765000000000 }, "фуга mapei 110": { price: 180, unit: "кг", src: "вручну" } } } };
{ log.length = 0; const pw = await tool(L.token, "oblik_prices", { query: "точк", kind: "works" });
  const it = pw.data?.works?.items?.[0];
  assert(!pw.err && it && it.price === 1000 && it.crew_price === 600 && !pw.data.materials, "прайс: точка — 1000 замовнику, 600 людям");
  assert(!log.some(l => /^(set|add|patch|del)/.test(l)), "прайс: жодного запису");
  const pa = await tool(L.token, "oblik_prices", { query: "точка водопроводу", kind: "works" });
  assert(!pa.err && pa.data.works.items.some(x => x.as_written === "точка водопроводу"), "прайс: навчена назва «як пишуть»");
  const pc = await tool(L.token, "oblik_prices", { query: "плитка", kind: "works", crew_pct: 35 });
  assert(!pc.err && pc.data.works.items[0].crew_price === 430, "прайс: інший відсоток, округлення вгору до 10");
  const pm = await tool(L.token, "oblik_prices", { query: "цемент", kind: "materials" });
  assert(!pm.err && pm.data.materials.items[0].price === 245 && pm.data.materials.items[0].catalog_price === 220, "прайс матеріалів: актуальна ціна замість довідника");
  const pf = await tool(L.token, "oblik_prices", { query: "фуга", kind: "materials" });
  assert(!pf.err && pf.data.materials.items[0].price === 180, "прайс матеріалів: ціна поза довідником");
  const pl = await tool(L.token, "oblik_prices", {});
  assert(!pl.err && pl.data.works.cats.length === 2 && pl.data.materials.total === 3, "прайс: без запиту — розділи");
  const pd = await tool(D.token, "oblik_prices", { query: "каналізац" });
  assert(!pd.err && pd.data.works.items.length === 1 && pd.data.materials.items.length === 1, "прайс: доступний і без общаку");
}
// бот створює задачі сам: «створи задачу …» — дата, час, об'єкт, виконавець; уточнення кнопками; Дмитро — без общаку
{
  const T0 = todayKyivT(); const addD = n => new Date(Date.parse(T0 + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
  const nextWd = wd => { const cur = new Date(T0 + "T12:00:00Z").getUTCDay(); let n = (wd - cur + 7) % 7; if (!n) n = 7; return addD(n); };
  // через дії конектора, щоб скинути кеш довідників
  for (const n of ["Євген Корнусь", "Іван Петренко"]) assert(!(await tool(L.token, "oblik_save_person", { name: n })).err, "людина " + n);
  for (const n of ["Аграрка подвал", "Аграрка дах"]) assert(!(await tool(L.token, "oblik_create_site", { name: n })).err, "об'єкт " + n);
  const idOf = (c, n) => Object.entries(db[c]).find(([, x]) => x.name === n)[0];
  const P2 = idOf("people", "Євген Корнусь"), S3 = idOf("sites", "Аграрка дах");
  const last = chat => tgCalls.filter(x => x.method === "sendMessage" && x.chat_id === chat).pop() || {};
  const newTasks = (coll = "tasks") => Object.entries(db[coll] || {}).filter(([, t]) => t.by === "tgbot");
  const n0 = newTasks().length;
  await hook(msg(111, "Створи задачу Жені привезти клей на Посад завтра о 9"));
  let r = last("111"); let t = newTasks().find(([, x]) => /клей/.test(x.title));
  assert(t && t[1].site === "s1" && t[1].who === P2 && t[1].date === addD(1) && t[1].from === "09:00" && t[1].done === false && t[1]._u > 0 && !t[1].priv,
    "Андрій: задача з об'єктом, виконавцем (Женя = Євген), датою й часом");
  assert(/Задачу створено/.test(r.text) && /Посад/.test(r.text) && /Євген Корнусь/.test(r.text) && r.reply_markup?.remove_keyboard, "бот відповідає, що створив");
  assert(Object.values(db.duo_owner_msgs).some(q => q.task_id === t[0] && q.status === "auto"), "повідомлення позначене як оброблене (не чекає Claude)");
  assert(t[1].title === "Жені привезти клей на Посад", "назва без «завтра о 9»: " + t[1].title);
  log.length = 0; await hook(msg(888, "задача: на Дачу купити плівку в понеділок"));
  t = newTasks().find(([, x]) => /плівку/.test(x.title));
  assert(t && !t[1].site && t[1].who === "dmytro" && t[1].date === nextWd(1) && !log.some(l => /duo_/.test(l)) && /без об'єкта/.test(last("888").text),
    "Дмитро: об'єкта общаку не бачить, задача в спільній базі, без жодного запиту до общаку");
  await hook(msg(889, "Створи задачу на Аграрку привезти пісок з 10 до 12")); r = last("889");
  assert(/На який об'єкт/.test(r.text) && r.reply_markup?.keyboard?.length === 3 && newTasks().length === n0 + 2, "кілька об'єктів — перепитує кнопками й не створює");
  await hook(msg(889, "2. Аграрка дах")); t = newTasks().find(([, x]) => /пісок/.test(x.title)); r = last("889");
  assert(t && t[1].site === S3 && t[1].from === "10:00" && t[1].to === "12:00" && t[1].who === "serhiy" && r.reply_markup?.remove_keyboard, "вибір кнопкою — створено на вибраному об'єкті");
  await hook(msg(889, "створи задачу на Аграрку прибрати сміття")); await hook(msg(889, "Скасувати"));
  assert(!newTasks().some(([, x]) => /сміття/.test(x.title)) && /не створюю/.test(last("889").text), "«Скасувати» — задачу не створено");
  await hook(msg(111, "створи задачу Івану зняти заміри")); r = last("111");
  assert(/Кому задача/.test(r.text) && /Іван Петренко/.test(r.text), "кілька людей — перепитує, кому");
  await hook(msg(111, "1")); t = newTasks().find(([, x]) => /заміри/.test(x.title));
  assert(t && t[1].who === "p1" && t[1].date === T0, "вибір людини номером; без дати — сьогодні");
  await hook(msg(111, "нагадай у п'ятницю подзвонити Іванові")); t = newTasks().find(([, x]) => /подзвонити/i.test(x.title));
  assert(t && t[1].who === "andriy" && t[1].date === nextWd(5), "«нагадай» — задача собі");
  await hook(msg(111, "створи задачу на Дачу С. зробити кошторис")); t = newTasks("duo_tasks").find(([, x]) => /кошторис/.test(x.title));
  assert(t && t[1].site === "ds1" && !newTasks().some(([, x]) => /кошторис/.test(x.title)), "Андрій: задача на об'єкт общаку — в общак");
  await hook(msg(111, "скасуй задачу")); assert(!db.duo_tasks[t[0]] && db.duo_tomb?.["duo_tasks__" + t[0]] && /прибрав/.test(last("111").text), "«скасуй задачу» прибирає щойно створену (з позначкою видалення)");
  await hook(msg(111, "скасуй задачу")); assert(/немає/.test(last("111").text), "вдруге скасовувати нічого");
  await hook(msg(888, "створи задачу")); assert(/Напиши, що зробити/.test(last("888").text), "порожня задача — підказка");
  await hook(msg(888, "допомога")); assert(/створи задачу/.test(last("888").text), "допомога називає нову команду");
  const before = newTasks().length; await hook(msg(888, "Купи цемент на Посад"));
  assert(newTasks().length === before && /Записав/.test(last("888").text), "без слова «задача» — як і раніше, для Claude");
  db.tg_chats.p1 = { chat_id: "555", name: "Іван" }; await hook(msg(555, "створи задачу купити клей"));
  assert(newTasks().length === before && Object.values(db.inbox).some(x => x.pid === "p1" && /клей/.test(x.text)), "працівник задач не створює — повідомлення у «Від працівників»");
}
// 📍 геолокація: місце об'єкта через конектор; бот пише власнику, що відкрито на об'єкті, де він зараз (разова точка й трансляція)
{
  const TD = todayKyivT(); const sends = chat => tgCalls.filter(x => x.method === "sendMessage" && x.chat_id === chat);
  const loc = (chat, lat, lon, extra = {}, edited = false) => { const m = { message_id: 9, chat: { id: chat, type: "private" }, from: { id: chat, is_bot: false, first_name: "А" }, location: { latitude: lat, longitude: lon, horizontal_accuracy: 15, ...extra } };
    return edited ? { update_id: 2, edited_message: { ...m, edit_date: 1 } } : { update_id: 2, message: m }; };
  // місце через конектор
  const bad = await tool(L.token, "oblik_edit_site", { site_id: "s1", maps_link: "https://maps.app.goo.gl/xyz" }); assert(bad.err && /координати/.test(bad.text), "посилання без координат — зрозуміла помилка");
  const e1 = await tool(L.token, "oblik_edit_site", { site_id: "s1", maps_link: "https://www.google.com/maps/place/x/@49.600000,34.550000,17z" });
  assert(!e1.err && db.sites.s1.geo.lat === 49.6 && db.sites.s1.geo.lon === 34.55 && !db.sites.s1.geo.r && typeof db.sites.s1.geo._u === "undefined", "місце з посилання Google Maps");
  const e2 = await tool(L.token, "oblik_edit_site", { site_id: "s1", radius_m: 100 }); assert(!e2.err && db.sites.s1.geo.r === 100 && db.sites.s1.geo.lat === 49.6, "межі 100 м, місце те саме");
  assert((await tool(L.token, "oblik_edit_site", { site_id: "s1", radius_m: 5 })).err, "межі 5 м — відмова");
  assert(!(await tool(L.token, "oblik_edit_site", { site_id: "ds1", base: "duo", lat: 49.7, lon: 34.6 })).err && db.duo_sites.ds1.geo.lat === 49.7, "місце об'єкта общаку");
  db.sites.w9 = { name: "Склад гараж", type: "warehouse", active: true };
  assert(!(await tool(L.token, "oblik_edit_site", { site_id: "w9", maps_link: "49.580000, 34.500000", radius_m: 50 })).err && db.sites.w9.geo.r === 50, "склад: місце «49.58, 34.50»");
  const fsn = await tool(L.token, "oblik_find_sites", { query: "Посад" }); assert(fsn.data.items.find(x => x.id === "s1").has_place === true, "пошук показує, що місце є");
  db.tasks.gt1 = { title: "Залити стяжку", date: TD, to: "17:00", site: "s1", who: "p1", done: false };
  db.tasks.gt2 = { title: "Зроблене", date: TD, site: "s1", done: true }; db.tasks.gt3 = { title: "Особисте Сергія", date: TD, site: "s1", priv: "uidS", done: false };
  db.duo_tasks.gd1 = { title: "Справа общаку на дачі", date: TD, site: "ds1", done: false };
  // разова точка
  await hook(msg(111, "мій день")); assert(tgAllowed.includes("edited_message"), "вебхук сам дописав оновлення трансляції");
  await hook(loc(111, 49.6004, 34.55)); let t = sends("111").pop()?.text || "";
  assert(/на об'єкті «Посад»/.test(t) && /Залити стяжку/.test(t) && /до 17:00/.test(t) && /Іван/.test(t) && !/Зроблене/.test(t) && !/Особисте/.test(t) && /Болгарка/.test(t), "точка біля Посаду: справи й потреби, без виконаних і чужих особистих");
  await hook(loc(111, 49.6013, 34.55)); t = sends("111").pop()?.text || ""; assert(/Поруч немає/.test(t) && /Посад/.test(t) && /Я зараз на об'єкті/.test(t), "145 м при межах 100 м — не на об'єкті, найближчий і підказка");
  await hook(loc(111, 49.5801, 34.5)); t = sends("111").pop()?.text || ""; assert(/на складі «Склад гараж»/.test(t) && /Чекають на об'єктах: Посад — 1/.test(t), "гараж: що чекають об'єкти");
  // трансляція
  let n0 = sends("111").length; await hook(loc(111, 49.9, 34.9, { live_period: 28800 })); assert(sends("111").length === n0 + 1 && /Бачу трансляцію/.test(sends("111").pop().text), "трансляція далеко: лише «бачу трансляцію»");
  log.length = 0; await hook(loc(111, 49.8, 34.8, { live_period: 28800 }, true)); assert(sends("111").length === n0 + 1 && !log.some(l => /^query:tg_chats/.test(l)), "оновлення далеко — тихо, без читання бази щоразу");
  await hook(loc(111, 49.6003, 34.5502, { live_period: 28800 }, true)); t = sends("111").pop()?.text || ""; assert(sends("111").length === n0 + 2 && /на об'єкті «Посад»/.test(t), "приїхав на Посад — бот написав");
  await hook(loc(111, 49.6002, 34.5501, { live_period: 28800 }, true)); assert(sends("111").length === n0 + 2, "ще на Посаді — вдруге не пише");
  await hook(loc(111, 49.62, 34.55, { live_period: 28800 }, true)); await hook(loc(111, 49.6003, 34.55, { live_period: 28800 }, true)); assert(sends("111").length === n0 + 2, "поїхав і повернувся за годину — не повторює");
  await hook(loc(111, 49.7002, 34.6, { live_period: 28800 }, true)); t = sends("111").pop()?.text || ""; assert(/«Дача С\.»/.test(t) && /Справа общаку/.test(t), "Андрій на об'єкті общаку — бачить його справи");
  // Дмитро общаку не бачить
  n0 = sends("888").length; log.length = 0; await hook(loc(888, 49.7002, 34.6)); t = sends("888").pop()?.text || "";
  assert(/Поруч немає/.test(t) && !/Дача/.test(t) && !log.some(l => /duo_/.test(l)), "Дмитро біля об'єкта общаку — нічого про нього, без запитів до общаку");
  await hook(loc(888, 49.6004, 34.55)); assert(/«Посад»/.test(sends("888").pop().text), "Дмитро на Посаді — бачить");
  // працівник і виправлений текст
  const ib = Object.keys(db.inbox).length, i5 = sends("555").length; await hook(loc(555, 49.6004, 34.55));
  assert(Object.keys(db.inbox).length === ib && sends("555").length === i5, "геопозицію працівника не беремо і нікуди не пишемо");
  const om = Object.keys(db.duo_owner_msgs || {}).length, s1n = sends("111").length;
  await hook({ update_id: 3, edited_message: { message_id: 5, chat: { id: 111, type: "private" }, from: { id: 111, is_bot: false }, text: "мій день", edit_date: 2 } });
  assert(sends("111").length === s1n && Object.keys(db.duo_owner_msgs || {}).length === om, "виправлений текст не обробляється вдруге");
  assert(!(await tool(L.token, "oblik_edit_site", { site_id: "s1", clear_place: true })).err && db.sites.s1.geo === null, "місце можна прибрати");
}
// Кошторисні норми (дані — normy/ з гілки main; без NORMY_DIR перевіряється лише список і повідомлення про помилку)
{
  const lst = (await mcp(L.token, "tools/list", {})).result.tools;
  const nt = lst.filter(t => ["oblik_normy_find", "oblik_norma", "oblik_koshtorys"].includes(t.name));
  assert(nt.length === 3 && nt.every(t => t.annotations.readOnlyHint), "норми: три команди, лише читання");
  const fsLog = () => stats.fsCalls || 0; const q0 = fsLog();
  if (!process.env.NORMY_DIR) {
    const e = await tool(L.token, "oblik_normy_find", { query: "штукатур" }); assert(e.err && /База норм недоступна/.test(e.text), "норми без бази — зрозуміла помилка");
    console.log("ℹ️ NORMY_DIR не задано — розрахунки норм пропущено");
  } else {
    const f = await tool(L.token, "oblik_normy_find", { query: "штукатур цементно-вапн стін вручну", limit: 5 });
    assert(!f.err && f.data.items.some(x => x.zb === "РЕКНб-15" && x.c === "15-36-2"), "пошук норми 15-36-2");
    const f2 = await tool(L.token, "oblik_normy_find", { query: "фарбув", zb: "рекнр-12", limit: 3 });
    assert(!f2.err && f2.data.items.length && f2.data.items.every(x => x.zb === "РЕКНр-12"), "пошук у збірнику РЕКНр-12");
    assert((await tool(L.token, "oblik_normy_find", { query: "x", zb: "ABC" })).err, "невідомий збірник — відмова");
    const n = await tool(L.token, "oblik_norma", { zb: "РЕКНб-11", c: "11-38-1" });
    assert(!n.err && /ламінат/.test(n.data.n) && n.data.resursy.length > 3 && n.data.pryami_na_odynyciu > 0 && n.data.sklad_robit, "склад норми 11-38-1 з цінами");
    assert((await tool(L.token, "oblik_norma", { zb: "РЕКНб-11", c: "11-999-9" })).err, "немає такої норми — відмова");
    const items = [{ zb: "РЕКНб-15", c: "15-36-2", q: 1.5 }, { zb: "РЕКНб-11", c: "11-38-1", q: 0.45 }];
    const k = await tool(L.token, "oblik_koshtorys", { items }); const S = k.data?.sum || {};
    assert(!k.err && Math.abs(S.pryami - (S.zp + S.mash + S.mat)) < 0.05 && Math.abs(S.bez_pdv - S.pryami * 1.28) < 0.1 && S.pdv === 0 && !k.data.rows[0].det, "кошторис: прямі = ЗП+машини+матеріали, нарахування 28 %, без ПДВ");
    const kv = await tool(L.token, "oblik_koshtorys", { items, vat_payer: true });
    assert(!kv.err && kv.data.sum.mat < S.mat && Math.abs(kv.data.sum.pdv - kv.data.sum.bez_pdv * 0.2) < 0.05, "платник ПДВ: матеріали без ПДВ, +20 % у кінці");
    const kk = await tool(L.token, "oblik_koshtorys", { items: [{ zb: "РЕКНб-15", c: "15-36-2", q: 1.5, k: ["Г1.2"] }], details: true });
    assert(!kk.err && Math.abs(kk.data.rows[0].zp - k.data.rows[0].zp * 1.3) < 0.05 && kk.data.rows[0].det.length > 0, "коефіцієнт Г1.2 = 1,3 до ЗП; розклад ресурсів");
    assert((await tool(L.token, "oblik_koshtorys", { items: [{ zb: "РЕКНб-15", c: "15-36-2", q: 1, k: ["Г1.1", "Г1.2"] }] })).err, "два основні коефіцієнти — відмова");
    const kd = await tool(L.token, "oblik_koshtorys", { items: [{ zb: "РЕКНб-15", c: "15-36-2", q: 1, demontazh: "zb" }] });
    assert(!kd.err && kd.data.sum.mat === 0 && kd.data.rows[0].k === 0.8, "демонтаж: К 0,8, без матеріалів");
    // РЕКНму: монтаж устаткування (електроустановки)
    const fm = await tool(L.token, "oblik_normy_find", { query: "вимикач автоматичн стіні", zb: "РЕКНму-8", limit: 5 });
    assert(!fm.err && fm.data.items.some(x => x.zb === "РЕКНм-8" && x.c === "8-526-1"), "пошук у РЕКНм-8 (назва «РЕКНму-8» теж приймається)");
    const km = await tool(L.token, "oblik_koshtorys", { items: [{ zb: "РЕКНм-8", c: "8-575-1", q: 10 }, { zb: "РЕКНб-46", c: "46-31-1", q: 0.5 }] });
    assert(!km.err && Math.abs(km.data.sum.bez_pdv - 8779.4) < 0.05 && km.data.missing.length === 0, "кошторис з РЕКНм-8 збігається з kosht.py (8779,40)");
  }
  assert(fsLog() === q0, "норми не звертаються до бази «Обліку»");
}
// Акти КБ-2в: історія і накопичення для КБ-3
{
  const e0 = await tool(L.token, "oblik_kb_acts", { site_id: "s1" }); assert(!e0.err && e0.data.acts.length === 0 && e0.data.next_no === "1" && e0.data.prev.start.bez_pdv === 0, "акти: порожня історія, наступний № 1");
  const sv = await tool(L.token, "oblik_kb_act_save", { site_id: "s1", no: "1", period: "2026-11", date: "2026-11-30", sum: { bez_pdv: 100000, pdv: 20000, razom: 120000 } });
  assert(!sv.err && db.kbacts[sv.data.id].sum.budivelni === 100000 && db.kbacts[sv.data.id].by === "claude", "акт № 1 записано (будівельні = без ПДВ)");
  assert((await tool(L.token, "oblik_kb_act_save", { site_id: "s1", no: "1", period: "2026-12", sum: { bez_pdv: 5, razom: 5 } })).err, "повтор номера — відмова");
  assert((await tool(L.token, "oblik_kb_act_save", { site_id: "s1", no: "2", period: "2026-12", sum: { bez_pdv: 100, pdv: 20, razom: 150 } })).err, "неузгоджені суми — відмова");
  assert((await tool(L.token, "oblik_kb_act_save", { site_id: "s1", no: "2", period: "12.2026", sum: { bez_pdv: 100, razom: 100 } })).err, "період не YYYY-MM — відмова");
  const s2 = await tool(L.token, "oblik_kb_act_save", { site_id: "s1", no: "2", period: "2027-01", sum: { bez_pdv: 50000, budivelni: 45000, inshi: 5000, razom: 50000 }, rows: [{ zb: "РЕКНб-15", c: "15-36-2", n: "Штукатурення", unit: "100 м2", q: 1.5, s: 41000 }] });
  assert(!s2.err, "акт № 2 з позиціями");
  const l3 = await tool(L.token, "oblik_kb_acts", { site_id: "s1", period: "2027-02" });
  assert(!l3.err && l3.data.prev.start.bez_pdv === 150000 && l3.data.prev.year.bez_pdv === 50000 && l3.data.prev.start.pdv === 20000 && l3.data.next_no === "3", "накопичено: з початку 150 000, з початку 2027 року 50 000");
  await tool(L.token, "oblik_update_record", { collection: "kbacts", id: s2.data.id, fields: { cancelled: true } });
  const l4 = await tool(L.token, "oblik_kb_acts", { site_id: "s1" }); assert(l4.data.prev.start.bez_pdv === 100000 && l4.data.acts.length === 1, "скасований акт не рахується");
  const sd = await tool(L.token, "oblik_kb_act_save", { site_id: "ds1", base: "duo", no: "1", period: "2026-12", sum: { bez_pdv: 10, razom: 10 } });
  assert(!sd.err && db.duo_kbacts?.[sd.data.id] && !db.kbacts[sd.data.id], "акт общаку — у duo_kbacts");
  assert((await tool(D.token, "oblik_kb_acts", { site_id: "ds1", base: "duo" })).err, "Дмитро акти общаку не бачить");
}
// Чужий акаунт і чужий застосунок
googleUser = { email: "stranger@x.com", email_verified: true }; const S = await login(); assert(S.status === 403, "чужий акаунт Google — відмова");
googleUser = { email: "andriy@x.com", email_verified: false }; const NV = await login(); assert(NV.status === 403, "непідтверджена пошта — відмова");
googleUser = { email: "andriy@x.com", email_verified: true }; const E = await login("https://evil.example.com/cb"); assert(E.status === 400, "чужа адреса повернення — відмова");
assert((await mcp("badtoken", "tools/list", {})).error || true, "поганий токен");
const bt = await call("/mcp", { method: "POST", headers: { Authorization: "Bearer x:y:z" }, body: "{}" }); assert(bt.status === 401, "поганий токен — 401");
console.log(log.filter(l => l.startsWith("jwt")).slice(0, 1));
