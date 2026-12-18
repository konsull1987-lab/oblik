// Кошторисні норми КНУ (РЕКНб/РЕКНр/РЕКНму) і розрахунок кошторису за Настановою (наказ Мінрегіону № 281).
// кошторисні норми КНУ (РЕКНб/РЕКНр) і розрахунок кошторису за Настановою.
// Дані — з публічного репозиторію konsull1987-lab/oblik, тека normy/ (кешуються Cloudflare на годину).
const NORMY_RAW = "https://raw.githubusercontent.com/konsull1987-lab/oblik/main/normy/";
const _normyCache = new Map<string, any>();
async function normyGet(path: string, asText?: boolean): Promise<any> {
  const key = (asText ? "t:" : "j:") + path;
  if (_normyCache.has(key)) return _normyCache.get(key);
  const r = await fetch(NORMY_RAW + path.split("/").map(encodeURIComponent).join("/"), { cf: { cacheTtl: 3600, cacheEverything: true } } as any);
  if (!r.ok) throw new Error("\u0411\u0430\u0437\u0430 \u043D\u043E\u0440\u043C \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430: " + path + " (" + r.status + ")");
  const v = asText ? await r.text() : await r.json();
  if (_normyCache.size > 40) _normyCache.clear();
  _normyCache.set(key, v);
  return v;
}
const normyLow = (s) => String(s || "").toLowerCase().replace(/ґ/g, "г").replace(/[’ʼ`]/g, "'");
const ZB_RE = /^РЕКН[брм]-\d{1,2}$/;
function normyZb(z: any): string {
  const s = String(z || "").trim().replace(/^рекн/i, "РЕКН").replace(/^РЕКНБ/, "РЕКНб").replace(/^РЕКНР/, "РЕКНр").replace(/^РЕКН[Мм][Уу]?-/, "РЕКНм-");
  if (!ZB_RE.test(s)) throw new Error("\u0437\u0431\u0456\u0440\u043D\u0438\u043A: \u0420\u0415\u041A\u041D\u0431-N, \u0420\u0415\u041A\u041D\u0440-N \u0430\u0431\u043E \u0420\u0415\u041A\u041D\u043C-N (\u043C\u043E\u043D\u0442\u0430\u0436 \u0443\u0441\u0442\u0430\u0442\u043A\u0443\u0432\u0430\u043D\u043D\u044F), \u043D\u0430\u043F\u0440. \u0420\u0415\u041A\u041D\u0431-15, \u0420\u0415\u041A\u041D\u043C-8");
  return s;
}
function normyGradeCoef(P: any, g: any): number {
  const k = P.labor.grade_coef, gg = Math.round(+g * 10) / 10, s = String(gg);
  if (k[s] !== void 0) return k[s];
  if (Number.isInteger(gg) && k[gg.toFixed(0)] !== void 0) return k[gg.toFixed(0)];
  const ks: [number, number][] = Object.entries(k as Record<string, number>).map(([a, b]) => [+a, +b] as [number, number]).sort((x, y) => x[0] - y[0]);
  for (let i = 0; i + 1 < ks.length; i++) if (ks[i][0] <= gg && gg <= ks[i + 1][0]) return ks[i][1] + (ks[i + 1][1] - ks[i][1]) * (gg - ks[i][0]) / (ks[i + 1][0] - ks[i][0]);
  return gg > ks[ks.length - 1][0] ? ks[ks.length - 1][1] : ks[0][1];
}
const normyRate = (P, g) => P.labor.monthly_wage / P.labor.hours_per_month * normyGradeCoef(P, g) / normyGradeCoef(P, P.labor.base_grade);
function normyMcode(c: any): string {
  const [a, b] = String(c).split(/-(.*)/s);
  return b && /^\d+$/.test(b) ? a + "-" + String(+b).padStart(4, "0") : c;
}
function normyKoef(KF: any, it: any): [number, string, boolean] {
  let k = 1, main = 0;
  const notes: string[] = [];
  for (const code of it.k || []) {
    const [c, f] = String(code).split(":");
    const tab = c.startsWith("\u0413") ? KF["\u0420\u0415\u041A\u041D\u0431"] : KF["\u0420\u0415\u041A\u041D\u0440"];
    const e = tab[c];
    if (!e || typeof e !== "object") throw new Error("\u043D\u0435\u0432\u0456\u0434\u043E\u043C\u0438\u0439 \u043A\u043E\u0435\u0444\u0456\u0446\u0456\u0454\u043D\u0442 " + code);
    const kk = f ? 1 + (e.k - 1) * f.split(",").reduce((s, x) => s + (e.chastky?.[x] || 0), 0) : e.k;
    if (!e.razom) main++;
    k *= kk;
    notes.push(c + " \u041A=" + +kk.toFixed(4));
  }
  if (main > 1) throw new Error("\u041A\u0456\u043B\u044C\u043A\u0430 \u043E\u0441\u043D\u043E\u0432\u043D\u0438\u0445 \u043A\u043E\u0435\u0444\u0456\u0446\u0456\u0454\u043D\u0442\u0456\u0432 \u0443\u043C\u043E\u0432 \u043E\u0434\u043D\u043E\u0447\u0430\u0441\u043D\u043E \u043D\u0435 \u0437\u0430\u0441\u0442\u043E\u0441\u043E\u0432\u0443\u044E\u0442\u044C");
  if (it.remont) {
    k *= KF.remont_po_REKNb.k;
    notes.push("\u0440\u0435\u043C\u043E\u043D\u0442 \u0437\u0430 \u0420\u0415\u041A\u041D\u0431 \u041A=" + KF.remont_po_REKNb.k);
  }
  let nomat = false;
  if (it.demontazh) {
    const e = KF.demontazh[it.demontazh];
    if (!e) throw new Error("demontazh: metal, zb, derevo, vnutr \u0430\u0431\u043E zovn");
    k *= e.k;
    nomat = true;
    notes.push("\u0434\u0435\u043C\u043E\u043D\u0442\u0430\u0436 (" + e.n + ") \u041A=" + e.k);
  }
  return [k, notes.join("; "), nomat];
}
const normyR2 = (x) => Math.round(x * 100) / 100;
export async function normyCalc(a: any): Promise<any> {
  const [P, MG, MAT, KF] = await Promise.all([normyGet("tsiny/params.json"), normyGet("tsiny/mashgod_min.json"), normyGet("tsiny/materialy_min.json"), normyGet("tsiny/koef.json")]);
  const items = Array.isArray(a.items) ? a.items : [];
  if (!items.length) throw new Error("items: \u0441\u043F\u0438\u0441\u043E\u043A \u0440\u043E\u0431\u0456\u0442 [{zb, c, q}]");
  if (items.length > 300) throw new Error("\u043D\u0435 \u0431\u0456\u043B\u044C\u0448\u0435 300 \u043F\u043E\u0437\u0438\u0446\u0456\u0439 \u0437\u0430 \u0440\u0430\u0437");
  const vatp = a.vat_payer === void 0 ? !!P.overheads.vat_payer : !!a.vat_payer;
  const Mp = P.materials, ciny = a.ciny || {};
  const kmat = (1 + Mp.transport_pct / 100) * (1 + Mp.zsv_pct / 100) / (vatp && Mp.prices_include_vat ? 1.2 : 1);
  const dbs: Record<string, any> = {};
  for (const it of items) {
    const zb = normyZb(it.zb);
    if (!dbs[zb]) dbs[zb] = normyGet(zb + ".json");
  }
  for (const z of Object.keys(dbs)) dbs[z] = await dbs[z];
  const rows: any[] = [], miss: string[] = [], T = { zp: 0, mash: 0, mash_zp: 0, mat: 0 };
  for (const it of items) {
    const zb = normyZb(it.zb), d = dbs[zb], c = String(it.c || "").trim();
    const n = d.norms.find((x) => x.c === c);
    if (!n) throw new Error("\u043D\u0435\u043C\u0430\u0454 \u043D\u043E\u0440\u043C\u0438 " + zb + " " + c);
    const q = +it.q;
    if (!(q > 0)) throw new Error(zb + " " + c + ": q \u2014 \u043E\u0431\u0441\u044F\u0433 \u0443 \u043E\u0434\u0438\u043D\u0438\u0446\u044F\u0445 \u043D\u043E\u0440\u043C\u0438 (> 0)");
    const g = n.r || P.labor.base_grade, rate = normyRate(P, g);
    const [kk, knote, nomat] = normyKoef(KF, it);
    const zp = (n.l || 0) * q * rate * kk;
    let mash = 0, mzp = 0, mat = 0, lab3 = 0;
    const det: any[] = [];
    for (const x of n.x) {
      const k = x[0], qq = x[1], fl = x[2] || "", [nm, u] = d.res[k], code = k.split("|")[0];
      if (qq === null || qq === void 0) {
        det.push([code, nm, u, null, null, null, "\u043D\u0435\u043C\u0430\u0454 \u043A\u0456\u043B\u044C\u043A\u043E\u0441\u0442\u0456 \u0432 \u043D\u043E\u0440\u043C\u0456"]);
        continue;
      }
      let Q = qq * q;
      if (code === "3" || u === "\u043C\u0430\u0448.\u0433\u043E\u0434") Q *= kk;
      if (code === "3") lab3 = Q;
      if (code === "1" || code === "2" || code === "3") continue;
      if (u === "\u043C\u0430\u0448.\u0433\u043E\u0434") {
        const m = MG.m[normyMcode(code)] || MG.m[code];
        if (!m) {
          miss.push(c + ": \u043C\u0430\u0448\u0438\u043D\u0430 " + code + " " + nm);
          det.push([code, nm, u, Q, null, null, "\u043D\u0435\u043C\u0430\u0454 \u0432 \u0420\u041A\u041D\u0415\u041C"]);
          continue;
        }
        if (fl.includes("e")) {
          mat += Q * m[2];
          det.push([code, nm, u, Q, m[2], normyR2(Q * m[2]), "\u0434\u043E\u0432\u0456\u0434\u043A\u043E\u0432\u043E: \u043B\u0438\u0448\u0435 \u0435\u043D\u0435\u0440\u0433\u043E\u043D\u043E\u0441\u0456\u0457 \u2192 \u043C\u0430\u0442\u0435\u0440\u0456\u0430\u043B\u0438"]);
        } else {
          mash += Q * m[0];
          mzp += Q * m[1];
          det.push([code, nm, u, Q, m[0], normyR2(Q * m[0]), "\u043C\u0430\u0448.\u0433\u043E\u0434", m[1]]);
        }
        continue;
      }
      if (nomat) continue;
      let pm = MAT[k], qual = pm && pm[1];
      if (ciny[k] !== void 0) {
        pm = [+ciny[k]];
        qual = "\u0446\u0456\u043D\u0430 \u0437 \u0437\u0430\u043F\u0438\u0442\u0443";
      }
      if (!pm) {
        miss.push(c + ": " + nm + " (" + u + ") \u2014 \u043A\u043B\u044E\u0447 \xAB" + k + "\xBB");
        det.push([code, nm, u, Q, null, null, "\u041D\u0415\u041C\u0410\u0404 \u0426\u0406\u041D\u0418"]);
        continue;
      }
      const pr = pm[0] * kmat;
      mat += Q * pr;
      det.push([code, nm, u, Q, normyR2(pr), normyR2(Q * pr), qual]);
    }
    const unit = String(d.groups[n.g]?.v || "").replace("\u043C\u0417", "\u043C3");
    rows.push({ zb, c, n: n.n, unit, q, lab_h: normyR2((n.l || 0) * q * kk), lab3_h: normyR2(lab3), grade: g, rate: normyR2(rate), k: +kk.toFixed(4), k_note: knote, zp: normyR2(zp), mash: normyR2(mash), mash_zp: normyR2(mzp), mat: normyR2(mat), pr: normyR2(zp + mash + mat), det });
    T.zp += zp; T.mash += mash; T.mash_zp += mzp; T.mat += mat;
  }
  const O = P.overheads, pv = T.zp + T.mash + T.mat, pct = (nm, def) => a[nm] === void 0 ? def : +a[nm];
  const zvv = pv * pct("zvv_pct", O.zvv_pct) / 100, adm = pv * pct("adm_pct", O.adm_pct) / 100, prib = pv * pct("profit_pct", O.profit_pct) / 100, riz = pv * pct("risk_pct", O.risk_pct || 0) / 100;
  const bez = pv + zvv + adm + prib + riz, vat = vatp ? bez * 0.2 : 0;
  const S: Record<string, number> = { pryami: pv, zp: T.zp, mash: T.mash, mash_zp: T.mash_zp, mat: T.mat, zvv, adm, prybutok: prib, ryzyky: riz, bez_pdv: bez, pdv: vat, razom: bez + vat };
  for (const k of Object.keys(S)) S[k] = normyR2(S[k]);
  return { name: a.name || "", date: P.date, params: { ZP_3_8: P.labor.monthly_wage, hours: P.labor.hours_per_month, kmat: +kmat.toFixed(4), vat_payer: vatp, transport_pct: Mp.transport_pct, zsv_pct: Mp.zsv_pct }, rows, sum: S, missing: miss };
}
export const NORMY_TOOLS: { name: string; description: string; inputSchema: any; write?: boolean; run: (a: any, c?: any) => Promise<any> }[] = [
  {
    name: "oblik_normy_find",
    description: "\u041F\u043E\u0448\u0443\u043A \u0434\u0435\u0440\u0436\u0430\u0432\u043D\u0438\u0445 \u043A\u043E\u0448\u0442\u043E\u0440\u0438\u0441\u043D\u0438\u0445 \u043D\u043E\u0440\u043C (\u041A\u041D\u0423 \u0420\u0415\u041A\u041D\u0431 \u2014 \u043D\u043E\u0432\u0435 \u0431\u0443\u0434\u0456\u0432\u043D\u0438\u0446\u0442\u0432\u043E, \u0420\u0415\u041A\u041D\u0440 \u2014 \u0440\u0435\u043C\u043E\u043D\u0442, \u0420\u0415\u041A\u041D\u043C \u2014 \u043C\u043E\u043D\u0442\u0430\u0436 \u0443\u0441\u0442\u0430\u0442\u043A\u0443\u0432\u0430\u043D\u043D\u044F: \u0435\u043B\u0435\u043A\u0442\u0440\u043E\u0443\u0441\u0442\u0430\u043D\u043E\u0432\u043A\u0438 (\u0430\u0432\u0442\u043E\u043C\u0430\u0442\u0438, \u0430\u043F\u0430\u0440\u0430\u0442\u0438 \u0432 \u0449\u0438\u0442\u0430\u0445, \u0437\u0430\u0437\u0435\u043C\u043B\u0435\u043D\u043D\u044F), \u0437\u0432'\u044F\u0437\u043E\u043A, \u043F\u0440\u0438\u043B\u0430\u0434\u0438) \u0437\u0430 \u0441\u043B\u043E\u0432\u0430\u043C\u0438 \u0432 \u043D\u0430\u0437\u0432\u0456 (\u043A\u043E\u0436\u043D\u0435 \u0441\u043B\u043E\u0432\u043E \u2014 \u043E\u0441\u043D\u043E\u0432\u0430, \u043D\u0430\u043F\u0440. \xAB\u0448\u0442\u0443\u043A\u0430\u0442\u0443\u0440 \u0446\u0435\u043C\u0435\u043D\u0442\u043D\u043E-\u0432\u0430\u043F\u043D \u0441\u0442\u0456\u043D\xBB). \u041F\u043E\u0432\u0435\u0440\u0442\u0430\u0454 \u0437\u0431\u0456\u0440\u043D\u0438\u043A, \u0448\u0438\u0444\u0440, \u043D\u0430\u0437\u0432\u0443, \u043E\u0434\u0438\u043D\u0438\u0446\u044E \u043D\u043E\u0440\u043C\u0438. \u0428\u0438\u0444\u0440\u0438 \u0420\u0415\u041A\u041D\u0431 \u0456 \u0420\u0415\u041A\u041D\u0440 \u0437\u0431\u0456\u0433\u0430\u044E\u0442\u044C\u0441\u044F \u2014 \u0437\u0430\u0432\u0436\u0434\u0438 \u043D\u0430\u0437\u0438\u0432\u0430\u0439\u0442\u0435 \u0437\u0431\u0456\u0440\u043D\u0438\u043A. \u041D\u0430\u0437\u0432\u0438 \u0420\u0415\u041A\u041D\u0440 \u0456\u043D\u043A\u043E\u043B\u0438 \u043D\u0435\u0442\u043E\u0447\u043D\u0456.",
    inputSchema: { type: "object", properties: {
      query: { type: "string", description: "\u043E\u0441\u043D\u043E\u0432\u0438 \u0441\u043B\u0456\u0432 \u0437 \u043D\u0430\u0437\u0432\u0438 \u0440\u043E\u0431\u043E\u0442\u0438" },
      zb: { type: "string", description: "\u0437\u0431\u0456\u0440\u043D\u0438\u043A, \u043D\u0430\u043F\u0440. \u0420\u0415\u041A\u041D\u0431-15, \u0420\u0415\u041A\u041D\u0440-12 \u0430\u0431\u043E \u0420\u0415\u041A\u041D\u043C-8 (\u043D\u0435\u043E\u0431\u043E\u0432'\u044F\u0437\u043A\u043E\u0432\u043E)" },
      limit: { type: "number", description: "\u0434\u043E 60, \u0437\u0430 \u0437\u0430\u043C\u043E\u0432\u0447\u0443\u0432\u0430\u043D\u043D\u044F\u043C 20" }
    }, required: ["query"] },
    run: async (a) => {
      const ws = normyLow(a.query).match(/[\p{L}\d'-]+/gu)?.map((w) => w.slice(0, 6)) || [];
      if (!ws.length) throw new Error("query: \u0441\u043B\u043E\u0432\u0430 \u0437 \u043D\u0430\u0437\u0432\u0438 \u0440\u043E\u0431\u043E\u0442\u0438");
      const zb = a.zb ? normyZb(a.zb) : null, lim = Math.min(60, Math.max(1, +a.limit || 20));
      let idx = _normyCache.get("idx:poshuk");
      if (!idx) {
        const txt = await normyGet("poshuk.tsv", true);
        idx = { lines: txt.split("\n"), low: normyLow(txt).split("\n") };
        _normyCache.delete("t:poshuk.tsv");
        _normyCache.set("idx:poshuk", idx);
      }
      const out: any[] = [];
      let total = 0;
      for (let i = 0; i < idx.low.length; i++) {
        const low = idx.low[i];
        if (!low || zb && !idx.lines[i].startsWith(zb + "\t")) continue;
        let ok = true;
        for (const w of ws) if (low.indexOf(w) < 0) { ok = false; break; }
        if (!ok) continue;
        total++;
        if (out.length < lim) {
          const [z, c, n, u] = idx.lines[i].split("\t");
          out.push({ zb: z, c, n, unit: u });
        }
      }
      return { found: total, shown: out.length, items: out };
    }
  },
  {
    name: "oblik_norma",
    description: "\u0421\u043A\u043B\u0430\u0434 \u043E\u0434\u043D\u0456\u0454\u0457 \u043A\u043E\u0448\u0442\u043E\u0440\u0438\u0441\u043D\u043E\u0457 \u043D\u043E\u0440\u043C\u0438: \u0442\u0440\u0443\u0434\u043E\u0432\u0438\u0442\u0440\u0430\u0442\u0438, \u0440\u043E\u0437\u0440\u044F\u0434, \u043C\u0430\u0448\u0438\u043D\u0438, \u043C\u0430\u0442\u0435\u0440\u0456\u0430\u043B\u0438 \u0437 \u043A\u0456\u043B\u044C\u043A\u0456\u0441\u0442\u044E \u043D\u0430 \u043E\u0434\u0438\u043D\u0438\u0446\u044E \u043D\u043E\u0440\u043C\u0438 \u0456 \u043F\u043E\u0442\u043E\u0447\u043D\u043E\u044E \u0446\u0456\u043D\u043E\u044E (\u043A\u0430\u0442\u0430\u043B\u043E\u0433 \xAB\u041E\u0431\u043B\u0456\u043A\u0443\xBB, \u043E\u0440\u0435\u043D\u0434\u0430 \u0442\u0435\u0445\u043D\u0456\u043A\u0438), \u0441\u043A\u043B\u0430\u0434 \u0440\u043E\u0431\u0456\u0442 \u0433\u0440\u0443\u043F\u0438 \u0456 \u0432\u0430\u0440\u0442\u0456\u0441\u0442\u044C \u043E\u0434\u0438\u043D\u0438\u0446\u0456 \u043D\u043E\u0440\u043C\u0438 (\u043F\u0440\u044F\u043C\u0456 \u0432\u0438\u0442\u0440\u0430\u0442\u0438).",
    inputSchema: { type: "object", properties: {
      zb: { type: "string", description: "\u0437\u0431\u0456\u0440\u043D\u0438\u043A, \u043D\u0430\u043F\u0440. \u0420\u0415\u041A\u041D\u0431-15" },
      c: { type: "string", description: "\u0448\u0438\u0444\u0440 \u043D\u043E\u0440\u043C\u0438, \u043D\u0430\u043F\u0440. 15-36-2" },
      vat_payer: { type: "boolean", description: "\u0447\u0438 \u043F\u043B\u0430\u0442\u043D\u0438\u043A \u041F\u0414\u0412 (\u0442\u043E\u0434\u0456 \u0446\u0456\u043D\u0438 \u043C\u0430\u0442\u0435\u0440\u0456\u0430\u043B\u0456\u0432 \u0431\u0435\u0437 \u041F\u0414\u0412)" }
    }, required: ["zb", "c"] },
    run: async (a) => {
      const zb = normyZb(a.zb), d = await normyGet(zb + ".json"), c = String(a.c || "").trim();
      const n = d.norms.find((x) => x.c === c);
      if (!n) throw new Error("\u043D\u0435\u043C\u0430\u0454 \u043D\u043E\u0440\u043C\u0438 " + zb + " " + c);
      const r = await normyCalc({ items: [{ zb, c, q: 1 }], vat_payer: a.vat_payer });
      const row = r.rows[0], gr = d.groups[n.g] || {};
      return { zb, c, n: n.n, unit: row.unit, sklad_robit: gr.s || "", zbirnyk: d.title, grade: row.grade, lab_h: row.lab_h, lab3_h: row.lab3_h, rate: row.rate,
        pryami_na_odynyciu: row.pr, zp: row.zp, mash: row.mash, mat: row.mat, resursy: row.det.map(([code, nm, u, q, p, s, note]) => ({ code, nm, u, q, price: p, sum: s, note })), missing: r.missing, date: r.date };
    }
  },
  {
    name: "oblik_koshtorys",
    description: "\u0420\u043E\u0437\u0440\u0430\u0445\u0443\u043D\u043E\u043A \u043A\u043E\u0448\u0442\u043E\u0440\u0438\u0441\u0443 \u0437\u0430 \u0434\u0435\u0440\u0436\u0430\u0432\u043D\u0438\u043C\u0438 \u043D\u043E\u0440\u043C\u0430\u043C\u0438 \u0456 \u041D\u0430\u0441\u0442\u0430\u043D\u043E\u0432\u043E\u044E (\u043D\u0430\u043A\u0430\u0437 \u2116 281): \u043F\u0440\u044F\u043C\u0456 \u0432\u0438\u0442\u0440\u0430\u0442\u0438 (\u0417\u041F \u0437\u0430 \u0440\u043E\u0437\u0440\u044F\u0434\u043E\u043C, \u043C\u0430\u0448\u0438\u043D\u0438, \u043C\u0430\u0442\u0435\u0440\u0456\u0430\u043B\u0438 + \u0442\u0440\u0430\u043D\u0441\u043F\u043E\u0440\u0442 \u0456 \u0437\u0430\u0433\u043E\u0442.-\u0441\u043A\u043B\u0430\u0434\u0441\u044C\u043A\u0456), \u0437\u0430\u0433\u0430\u043B\u044C\u043D\u043E\u0432\u0438\u0440\u043E\u0431\u043D\u0438\u0447\u0456 10 %, \u0430\u0434\u043C\u0456\u043D 3 %, \u043F\u0440\u0438\u0431\u0443\u0442\u043E\u043A 15 % \u0432\u0456\u0434 \u043F\u0440\u044F\u043C\u0438\u0445, \u041F\u0414\u0412. items: [{zb, c, q}] \u2014 q \u0443 \u043E\u0434\u0438\u043D\u0438\u0446\u044F\u0445 \u043D\u043E\u0440\u043C\u0438 (100 \u043C2 \u2192 150 \u043C2 = 1,5); \u043D\u0435\u043E\u0431\u043E\u0432'\u044F\u0437\u043A\u043E\u0432\u043E k (\u043A\u043E\u0435\u0444\u0456\u0446\u0456\u0454\u043D\u0442\u0438 \u0443\u043C\u043E\u0432: \u04131.1\u2026\u04131.8 \u0434\u043B\u044F \u0420\u0415\u041A\u041D\u0431, \u04111.1\u2026\u04111.8 \u0434\u043B\u044F \u0420\u0415\u041A\u041D\u0440, \u0447\u0430\u0441\u0442\u043A\u0438 \u043F.7/8 \u044F\u043A \xAB\u04131.7:\u0432\xBB), demontazh (metal|zb|derevo|vnutr|zovn), remont (true \u2014 \u0440\u0435\u043C\u043E\u043D\u0442 \u0437\u0430 \u043D\u043E\u0440\u043C\u0430\u043C\u0438 \u0420\u0415\u041A\u041D\u0431, \u041A 1,15). ciny \u2014 \u0441\u0432\u043E\u0457 \u0446\u0456\u043D\u0438 \u0440\u0435\u0441\u0443\u0440\u0441\u0456\u0432 {\xAB\u043A\u043B\u044E\u0447\xBB: \u0433\u0440\u043D \u0437\u0430 \u043E\u0434\u0438\u043D\u0438\u0446\u044E \u043D\u043E\u0440\u043C\u0438} \u0434\u043B\u044F \u043F\u043E\u0437\u0438\u0446\u0456\u0439 \u0437 missing. \u0420\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442 (rows, sum, missing) \u2014 \u0446\u0435 \u0432\u0445\u0456\u0434 \u0434\u043B\u044F \u0444\u043E\u0440\u043C Excel: \u043B\u043E\u043A\u0430\u043B\u044C\u043D\u0438\u0439 \u043A\u043E\u0448\u0442\u043E\u0440\u0438\u0441, \u0432\u0456\u0434\u043E\u043C\u0456\u0441\u0442\u044C \u0440\u0435\u0441\u0443\u0440\u0441\u0456\u0432, \u0434\u043E\u0433\u043E\u0432\u0456\u0440\u043D\u0430 \u0446\u0456\u043D\u0430, \u041A\u0411-2\u0432, \u041A\u0411-3 (\u0441\u043A\u0440\u0438\u043F\u0442 normy/tools/kb_forms.py \u0443 \u0440\u0435\u043F\u043E\u0437\u0438\u0442\u043E\u0440\u0456\u0457 konsull1987-lab/oblik). \u0414\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u0438 \u2014 \u0432\u0456\u0434 \u0456\u043C\u0435\u043D\u0456 \u0444\u0456\u0440\u043C\u0438, \u043D\u0435 \u0432\u0438\u0434\u0430\u0432\u0430\u0442\u0438 \u0437\u0430 \u0410\u0412\u041A.",
    inputSchema: { type: "object", properties: {
      name: { type: "string" },
      items: { type: "array", items: { type: "object", properties: {
        zb: { type: "string" }, c: { type: "string" }, q: { type: "number" },
        k: { type: "array", items: { type: "string" } }, demontazh: { type: "string" }, remont: { type: "boolean" }
      }, required: ["zb", "c", "q"] } },
      vat_payer: { type: "boolean", description: "\u0447\u0438 \u043F\u043B\u0430\u0442\u043D\u0438\u043A \u041F\u0414\u0412 \u0444\u0456\u0440\u043C\u0430/\u0424\u041E\u041F, \u0447\u0435\u0440\u0435\u0437 \u044F\u043A\u0443 \u043F\u043E\u0434\u0430\u0454\u0442\u044C\u0441\u044F \u043A\u043E\u0448\u0442\u043E\u0440\u0438\u0441" },
      ciny: { type: "object", description: "{\xAB\u043A\u043E\u0434|\u043E\u0434\u0438\u043D\u0438\u0446\u044F\xBB: \u0446\u0456\u043D\u0430}" },
      details: { type: "boolean", description: "\u0434\u043E\u0434\u0430\u0442\u0438 \u0440\u043E\u0437\u043A\u043B\u0430\u0434 \u0440\u0435\u0441\u0443\u0440\u0441\u0456\u0432 \u043F\u043E \u043A\u043E\u0436\u043D\u0456\u0439 \u043F\u043E\u0437\u0438\u0446\u0456\u0457 (\u043F\u043E\u0442\u0440\u0456\u0431\u043D\u043E \u0434\u043B\u044F \u0444\u043E\u0440\u043C Excel)" },
      zvv_pct: { type: "number" }, adm_pct: { type: "number" }, profit_pct: { type: "number" }, risk_pct: { type: "number" }
    }, required: ["items"] },
    run: async (a) => {
      const r = await normyCalc(a);
      if (!a.details) for (const x of r.rows) delete x.det;
      return r;
    }
  }
];
