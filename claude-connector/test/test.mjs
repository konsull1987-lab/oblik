// Перевірка на тестових даних. Запуск: npm run build, далі в окремій папці:
//   sed 's#from "cloudflare:workers"#from "./cfstub.mjs"#' dist/worker.js > worker.mjs; echo 'export class WorkerEntrypoint {}' > cfstub.mjs; node test.mjs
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
  people: { p1: { name: "Іван", role: "worker" } }, inbox: {}, fin: { f1: { type: "out", kind: "Матеріали", site: "s1", amount: 1200, date: "2026-12-05" } } };
const log = [];
const enc = v => v === null ? { nullValue: null } : typeof v === "boolean" ? { booleanValue: v } : typeof v === "number" ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
  : typeof v === "string" ? { stringValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
const dec = v => "stringValue" in v ? v.stringValue : "integerValue" in v ? +v.integerValue : "doubleValue" in v ? v.doubleValue : "booleanValue" in v ? v.booleanValue : "nullValue" in v ? null
  : "arrayValue" in v ? (v.arrayValue.values || []).map(dec) : Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, dec(x)]));
const docOut = (c, id) => ({ name: `projects/p/databases/(default)/documents/${c}/${id}`, fields: enc(db[c][id]).mapValue.fields });
let googleUser = { email: "andriy@x.com", email_verified: true, name: "Андрій" };
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const req = input instanceof Request ? input : new Request(input, init); const u = new URL(req.url); const body = await req.text();
  const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });
  if (u.host === "oauth2.googleapis.com") { const p = new URLSearchParams(body);
    if (p.get("grant_type") === "authorization_code") { if (p.get("client_secret") !== "gsec") return J({}, 400); return J({ access_token: "gtok" }); }
    const [h, c, s] = p.get("assertion").split("."); const claim = JSON.parse(Buffer.from(c, "base64url")); log.push("jwt:" + claim.iss + ":" + claim.scope);
    const { createVerify, createPublicKey } = await import("node:crypto"); const ok = createVerify("RSA-SHA256").update(h + "." + c).verify(createPublicKey(privateKey), Buffer.from(s, "base64url"));
    if (!ok) return J({ error: "bad sig" }, 400); return J({ access_token: "fstok", expires_in: 3600 }); }
  if (u.host === "openidconnect.googleapis.com") return J(googleUser);
  if (u.host === "firestore.googleapis.com") {
    if (req.headers.get("Authorization") !== "Bearer fstok") return J({}, 401);
    const path = decodeURIComponent(u.pathname).split("/documents")[1] || "";
    if (u.pathname.endsWith(":runQuery")) { const q = JSON.parse(body).structuredQuery; const c = q.from[0].collectionId; log.push("query:" + c);
      const fs = !q.where ? [] : q.where.fieldFilter ? [q.where.fieldFilter] : q.where.compositeFilter.filters.map(f => f.fieldFilter);
      const rows = Object.keys(db[c] || {}).filter(id => fs.every(f => { const v = db[c][id][f.field.fieldPath], w = dec(f.value);
        return f.op === "EQUAL" ? v === w : f.op === "LESS_THAN_OR_EQUAL" ? v <= w : f.op === "GREATER_THAN_OR_EQUAL" ? v >= w : true; }));
      return J(rows.length ? rows.map(id => ({ document: docOut(c, id) })) : [{ readTime: "x" }]); }
    const parts = path.split("/").filter(Boolean);
    if (req.method === "POST" && parts.length === 1) { const c = parts[0], id = "n" + randomBytes(3).toString("hex"); (db[c] ||= {})[id] = dec({ mapValue: JSON.parse(body) }); log.push("add:" + c + "/" + id); return J(docOut(c, id)); }
    if (req.method === "GET" && parts.length === 2) { const [c, id] = parts; return db[c]?.[id] ? J(docOut(c, id)) : J({}, 404); }
    if (req.method === "PATCH") { const [c, id] = parts; if (!db[c]?.[id]) return J({}, 404); Object.assign(db[c][id], dec({ mapValue: JSON.parse(body) })); log.push("patch:" + c + "/" + id + "?" + u.searchParams.getAll("updateMask.fieldPaths").join(",")); return J(docOut(c, id)); }
  }
  throw new Error("unexpected fetch " + req.url);
};
const call = (path, init = {}) => worker.fetch(new Request(ORIGIN + path, init), env, ctx);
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
const tl = await mcp(L.token, "tools/list", {}); assert(tl.result.tools.length === 11, "дій: " + tl.result.tools.length);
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

// Користувач без общаку (як Дмитро)
googleUser = { email: "dima@x.com", email_verified: true }; log.length = 0;
const D = await login(); assert(!!D.token, "вхід без общаку");
const dday = await tool(D.token, "oblik_my_day", { date: "2026-12-11" });
assert(!dday.err && !dday.data.tasks.some(t => t.base === "duo") && !log.some(l => /duo_/.test(l)), "без общаку: жодного запиту до duo_");
const dd = await tool(D.token, "oblik_create_task", { title: "x", date: "2026-12-12", base: "duo" }); assert(dd.err, "без общаку: запис у общак заборонено");
const dg = await tool(D.token, "oblik_get_site", { site_id: "ds1", base: "duo" }); assert(dg.err, "без общаку: читання об'єкта общаку заборонено");
const dsf = await tool(D.token, "oblik_find_sites", {}); assert(!dsf.err && !dsf.data.items.some(s => s.base === "duo"), "без общаку: пошук лише по спільній базі");
// Чужий акаунт і чужий застосунок
googleUser = { email: "stranger@x.com", email_verified: true }; const S = await login(); assert(S.status === 403, "чужий акаунт Google — відмова");
googleUser = { email: "andriy@x.com", email_verified: false }; const NV = await login(); assert(NV.status === 403, "непідтверджена пошта — відмова");
googleUser = { email: "andriy@x.com", email_verified: true }; const E = await login("https://evil.example.com/cb"); assert(E.status === 400, "чужа адреса повернення — відмова");
assert((await mcp("badtoken", "tools/list", {})).error || true, "поганий токен");
const bt = await call("/mcp", { method: "POST", headers: { Authorization: "Bearer x:y:z" }, body: "{}" }); assert(bt.status === 401, "поганий токен — 401");
console.log(log.filter(l => l.startsWith("jwt")).slice(0, 1));
