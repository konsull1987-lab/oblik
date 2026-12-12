// Firestore REST через сервісний акаунт (без firebase-admin, який не працює у Workers).
export interface FsEnv { FIREBASE_PROJECT_ID: string; FIREBASE_SA_EMAIL?: string; FIREBASE_SA_KEY: string }

// FIREBASE_SA_KEY може бути або весь JSON-файл ключа, або тільки private_key.
function saCreds(env: FsEnv): { email: string; key: string } {
  const raw = (env.FIREBASE_SA_KEY || "").trim();
  if (raw.startsWith("{")) {
    const j = JSON.parse(raw);
    return { email: env.FIREBASE_SA_EMAIL || j.client_email, key: j.private_key };
  }
  return { email: env.FIREBASE_SA_EMAIL || "", key: raw.replace(/^"|"$/g, "") };
}

let cached: { token: string; exp: number } | null = null;

const b64url = (buf: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof buf === "string" ? new TextEncoder().encode(buf) : new Uint8Array(buf as ArrayBuffer);
  let s = ""; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

async function importKey(pem: string) {
  const body = pem.replace(/\\n/g, "\n").replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(body), c => c.charCodeAt(0));
  return crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
}

export async function accessToken(env: FsEnv): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.exp - 120 > now) return cached.token;
  const sa = saCreds(env);
  if (!sa.email || !sa.key) throw new Error("Немає ключа до бази: додай секрет FIREBASE_SA_KEY у Cloudflare");
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(JSON.stringify({
    iss: sa.email, scope: "https://www.googleapis.com/auth/datastore",
    aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600,
  }));
  const key = await importKey(sa.key);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${head}.${claim}`));
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${claim}.${b64url(sig)}` }),
  });
  if (!r.ok) throw new Error("Google token " + r.status + ": " + (await r.text()).slice(0, 200));
  const j: any = await r.json();
  cached = { token: j.access_token, exp: now + (j.expires_in || 3600) };
  return cached.token;
}

// ---- перетворення значень Firestore <-> JS ----
export function fromValue(v: any): any {
  if (!v || typeof v !== "object") return null;
  if ("nullValue" in v) return null;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("stringValue" in v) return v.stringValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("referenceValue" in v) return v.referenceValue;
  if ("geoPointValue" in v) return v.geoPointValue;
  if ("bytesValue" in v) return "[bytes]";
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(fromValue);
  if ("mapValue" in v) return fromFields(v.mapValue.fields || {});
  return null;
}
export const fromFields = (f: Record<string, any>) => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, fromValue(v)]));

export function toValue(x: any): any {
  if (x === null || x === undefined) return { nullValue: null };
  if (typeof x === "boolean") return { booleanValue: x };
  if (typeof x === "number") return Number.isInteger(x) ? { integerValue: String(x) } : { doubleValue: x };
  if (typeof x === "string") return { stringValue: x };
  if (Array.isArray(x)) return { arrayValue: { values: x.map(toValue) } };
  if (typeof x === "object") return { mapValue: { fields: toFields(x) } };
  return { stringValue: String(x) };
}
export const toFields = (o: Record<string, any>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, toValue(v)]));

const docId = (name: string) => name.split("/").pop()!;

// довідники, які можна недовго пам'ятати між викликами (зміни в застосунку видно щонайбільше через хвилину)
const DICT = new Set(["people", "sites", "duo_sites", "partners", "tools"]);
const DICT_TTL = 60_000;
const shared = new Map<string, { rows: any[]; exp: number }>();
export function clearShared() { shared.clear(); }
// «лише зміни» в застосунку: кожен запис у ці колекції отримує _u (час зміни, мс), кожне видалення — позначку в tomb / duo_tomb
export const DELTA = new Set(["tools", "people", "partners", "sites", "fin", "fops", "clients", "docs", "contracts", "tasks", "inbox", "moves", "duo_sites", "duo_fin", "duo_docs", "duo_contracts", "duo_tasks"]);
const stamp = (col: string, d: Record<string, any>) => DELTA.has(col) ? { ...d, _u: Date.now() } : d;
const unstamp = (x: any) => { if (x && "_u" in x) delete x._u; return x; };

export class Fs {
  reads = 0;
  private memo = new Map<string, any[]>();
  constructor(private env: FsEnv) {}
  private get base() { return `https://firestore.googleapis.com/v1/projects/${this.env.FIREBASE_PROJECT_ID}/databases/(default)/documents`; }
  private async call(url: string, init: RequestInit = {}) {
    const tok = await accessToken(this.env);
    const r = await fetch(url, { ...init, headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json", ...(init.headers || {}) } });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error("Firestore " + r.status + ": " + (await r.text()).slice(0, 300));
    return r.json() as Promise<any>;
  }
  async get(col: string, id: string): Promise<any> {
    const d = await this.call(`${this.base}/${col}/${encodeURIComponent(id)}`); this.reads++;
    return d ? unstamp({ id: docId(d.name), ...fromFields(d.fields) }) : null;
  }
  // запит з фільтрами (поле, оператор, значення): оператори EQUAL, NOT_EQUAL, GREATER_THAN_OR_EQUAL, LESS_THAN_OR_EQUAL, ...
  // orderBy — [поле, "DESCENDING" | "ASCENDING"]. Firestore рахує читання за кожен повернутий документ, тож фільтруємо на сервері.
  async query(col: string, where: [string, string, any][] = [], limit = 500, orderBy?: [string, "ASCENDING" | "DESCENDING"]): Promise<any[]> {
    const filters = where.map(([field, op, value]) => ({ fieldFilter: { field: { fieldPath: field }, op, value: toValue(value) } }));
    const structuredQuery: any = { from: [{ collectionId: col }], limit };
    if (filters.length === 1) structuredQuery.where = filters[0];
    else if (filters.length > 1) structuredQuery.where = { compositeFilter: { op: "AND", filters } };
    if (orderBy) structuredQuery.orderBy = [{ field: { fieldPath: orderBy[0] }, direction: orderBy[1] }];
    const res = await this.call(`${this.base}:runQuery`, { method: "POST", body: JSON.stringify({ structuredQuery }) });
    const rows = (res || []).filter((x: any) => x.document).map((x: any) => unstamp({ id: docId(x.document.name), ...fromFields(x.document.fields) }));
    this.reads += Math.max(1, rows.length);
    return rows;
  }
  // уся невелика колекція-довідник (люди, об'єкти, партнери): одне читання на виклик дії і коротка пам'ять між викликами
  async all(col: string): Promise<any[]> {
    const hit = this.memo.get(col); if (hit) return hit;
    const g = DICT.has(col) ? shared.get(col) : undefined;
    if (g && g.exp > Date.now()) { this.memo.set(col, g.rows); return g.rows; }
    const rows = await this.query(col, [], 5000); this.memo.set(col, rows);
    if (DICT.has(col)) shared.set(col, { rows, exp: Date.now() + DICT_TTL });
    return rows;
  }
  private touched(col: string) { this.memo.delete(col); shared.delete(col); }
  async add(col: string, data: Record<string, any>) {
    this.touched(col); data = stamp(col, data);
    const d = await this.call(`${this.base}/${col}`, { method: "POST", body: JSON.stringify({ fields: toFields(data) }) });
    return docId(d.name);
  }
  // оновлює лише вказані поля; документ має існувати
  async update(col: string, id: string, data: Record<string, any>) {
    this.touched(col); data = stamp(col, data);
    const mask = Object.keys(data).map(k => "updateMask.fieldPaths=" + encodeURIComponent("`" + k.replace(/`/g, "") + "`")).join("&");
    const d = await this.call(`${this.base}/${col}/${encodeURIComponent(id)}?${mask}&currentDocument.exists=true`, { method: "PATCH", body: JSON.stringify({ fields: toFields(data) }) });
    if (!d) throw new Error("Документ не знайдено: " + col + "/" + id);
    return true;
  }
  // створює або повністю перезаписує документ із заданим id
  async set(col: string, id: string, data: Record<string, any>) {
    this.touched(col); data = stamp(col, data);
    await this.call(`${this.base}/${col}/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ fields: toFields(data) }) });
    return true;
  }
  async delete(col: string, id: string) {
    this.touched(col);
    if (DELTA.has(col)) {
      // видалення й позначка для застосунку — одним пакетом
      const tomb = col.startsWith("duo_") ? "duo_tomb" : "tomb";
      const name = (c: string, i: string) => `${this.base.replace(/^https:\/\/firestore\.googleapis\.com\/v1\//, "")}/${c}/${i}`;
      await this.call(`${this.base}:commit`, { method: "POST", body: JSON.stringify({ writes: [
        { delete: name(col, id) },
        { update: { name: name(tomb, col + "__" + id), fields: toFields({ col, id, _u: Date.now() }) } },
      ] }) });
      return true;
    }
    await this.call(`${this.base}/${col}/${encodeURIComponent(id)}`, { method: "DELETE" });
    return true;
  }
}
