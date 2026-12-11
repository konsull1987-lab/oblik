// Пошук у Google Контактах того, хто під'єднав конектор (лише читання, People API).
// Токен оновлення Google лежить у зашифрованих props входу (props.gRefresh).
export const CONTACT_SCOPES = ["https://www.googleapis.com/auth/contacts.readonly", "https://www.googleapis.com/auth/contacts.other.readonly"];
const RECONNECT = "Немає доступу до Google Контактів. Перепідключіть «Облік» у Налаштуваннях → Плагіни і дозвольте доступ до контактів.";

const tokens = new Map<string, { t: string; exp: number }>();
const warmed = new Set<string>();

async function accessToken(env: any, refresh?: string): Promise<string> {
  if (!refresh) throw new Error(RECONNECT);
  const c = tokens.get(refresh); if (c && c.exp > Date.now() + 60_000) return c.t;
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, refresh_token: refresh, grant_type: "refresh_token" }) });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(RECONNECT + (j.error ? ` (Google: ${j.error})` : ""));
  tokens.set(refresh, { t: j.access_token, exp: Date.now() + (Number(j.expires_in) || 3600) * 1000 });
  return j.access_token;
}

async function gget(tok: string, path: string, q: Record<string, string>) {
  const r = await fetch("https://people.googleapis.com/v1/" + path + "?" + new URLSearchParams(q), { headers: { Authorization: "Bearer " + tok } });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) {
    const m = String(j?.error?.message || r.status);
    if (r.status === 401) throw new Error(RECONNECT);
    if (r.status === 403 && /has not been used|is disabled|SERVICE_DISABLED/i.test(m + JSON.stringify(j))) throw new Error("У Google Cloud (проєкт oblik-instrumentu) не ввімкнено People API. APIs & Services → Library → People API → Enable.");
    if (r.status === 403) throw new Error(RECONNECT + " (Google: " + m + ")");
    throw new Error("Google Контакти: " + m);
  }
  return j;
}

const MASK = "names,phoneNumbers,emailAddresses,organizations,nicknames";
const OTHER_MASK = "names,phoneNumbers,emailAddresses";
const low = (s: any) => String(s || "").toLowerCase().replace(/ё/g, "е");
const digits = (s: any) => String(s || "").replace(/\D/g, "");

function slim(p: any, source: "contacts" | "other") {
  const name = p.names?.[0]?.displayName || p.nicknames?.[0]?.value || "";
  const org = (p.organizations || []).map((o: any) => [o.name, o.title].filter(Boolean).join(", ")).filter(Boolean).join("; ");
  return { id: p.resourceName, name, org: org || undefined, nick: p.nicknames?.[0]?.value || undefined,
    phones: (p.phoneNumbers || []).map((x: any) => ({ number: x.value, type: x.formattedType || x.type || undefined })),
    emails: (p.emailAddresses || []).map((x: any) => x.value), source };
}
function hay(c: any) { return low([c.name, c.org, c.nick, ...c.emails, ...c.phones.map((p: any) => p.number)].join(" ")); }
function score(c: any, words: string[], qd: string) {
  const h = hay(c); let s = words.filter(w => h.includes(w)).length;
  if (qd.length >= 5 && c.phones.some((p: any) => digits(p.number).includes(qd))) s += 10;
  return s;
}

export async function searchContacts(env: any, refresh: string | undefined, query: string, limit = 10) {
  const q = String(query || "").trim(); if (!q) throw new Error("Вкажіть, кого шукати");
  const tok = await accessToken(env, refresh);
  const words = low(q).split(/[\s,.;:«»"'()]+/).filter(w => w.length >= 2);
  const qd = digits(q);
  const found = new Map<string, any>();
  const add = (list: any[], src: "contacts" | "other") => { for (const r of list || []) { const p = r.person || r; if (p?.resourceName && !found.has(p.resourceName)) found.set(p.resourceName, slim(p, src)); } };
  // Google просить «розігріти» пошук порожнім запитом перед першим справжнім
  if (!warmed.has(refresh!)) { await gget(tok, "people:searchContacts", { query: "", readMask: MASK }).catch(() => {}); await gget(tok, "otherContacts:search", { query: "", readMask: OTHER_MASK }).catch(() => {}); warmed.add(refresh!); }
  add((await gget(tok, "people:searchContacts", { query: q, readMask: MASK, pageSize: "30" })).results, "contacts");
  add((await gget(tok, "otherContacts:search", { query: q, readMask: OTHER_MASK, pageSize: "30" }).catch(() => ({}))).results, "other");
  // кілька слів: Google шукає за початком фрази, тож ще й по кожному слову окремо
  if (words.length > 1) for (const w of words.filter(w => w.length >= 3).slice(0, 4))
    add((await gget(tok, "people:searchContacts", { query: w, readMask: MASK, pageSize: "30" })).results, "contacts");
  let scanned = false;
  // нічого не знайшлося за жодним словом — переглядаємо всі контакти (до 2000) і шукаємо входження
  if (![...found.values()].some(c => score(c, words, qd) > 0)) {
    scanned = true; let page = "";
    for (let i = 0; i < 2; i++) {
      const j = await gget(tok, "people/me/connections", { personFields: MASK, pageSize: "1000", ...(page ? { pageToken: page } : {}) });
      add(j.connections, "contacts"); page = j.nextPageToken || ""; if (!page) break;
    }
  }
  const rows = [...found.values()].map(c => ({ c, s: score(c, words, qd) })).filter(x => x.s > 0)
    .sort((a, b) => b.s - a.s || (a.c.source === "contacts" ? -1 : 1) - (b.c.source === "contacts" ? -1 : 1) || a.c.name.localeCompare(b.c.name, "uk"));
  const best = rows.length ? rows[0].s : 0;
  const lim = Math.max(1, Math.min(Number(limit) || 10, 30));
  return { query: q, total: rows.length, items: rows.slice(0, lim).map(x => ({ ...x.c, matched_words: words.length > 1 ? `${Math.min(x.s, words.length)} з ${words.length}` : undefined, partial: words.length > 1 && x.s < words.length ? true : undefined })),
    note: rows.length ? (best < words.length && words.length > 1 ? "Повного збігу всіх слів немає — показано найближчі." : undefined) : "Нічого не знайдено" + (scanned ? " (переглянуто всі контакти)." : "."),
    source_note: "other = «Інші контакти» Google (ті, з ким листувалися, не збережені вручну)." };
}
