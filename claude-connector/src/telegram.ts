// Telegram-бот фірми: Claude надсилає людям повідомлення через бота, люди відповідають боту — це падає в «Від працівників» (inbox),
// відповіді отримувачів общаку на двох (Віра) — у duo_tg_inbox, а власникам бот сам відповідає на прості питання (ownerbot.ts)
// і сам створює задачі за «створи задачу …» (ownertask.ts),
// решта їхніх повідомлень — у owner_msgs (Дмитро) або duo_owner_msgs (власники общаку).
// Бот може писати лише тим, хто сам натиснув «Старт» за персональним посиланням (oblik_tg_link).
// Токен бота — лише секрет TELEGRAM_BOT_TOKEN у Cloudflare.
import { Fs, FsEnv } from "./firestore";
import { ownerAnswer, ownerCtx, OWNER_HELP } from "./ownerbot";
import { ownerTask, BotReply } from "./ownertask";
import { ownerLocation } from "./geo";

export interface TgEnv extends FsEnv { TELEGRAM_BOT_TOKEN?: string; OAUTH_KV: KVNamespace; DUO_EMAILS?: string }

const CHATS = "tg_chats"; // id документа = id людини в people, або ext_… для отримувача без картки (напр. Віра)
const LINK_TTL = 14 * 864e5;
const list = (s?: string) => String(s || "").split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean);

export async function tgSecret(token: string) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("oblik-tg:" + token));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, "0")).join("").slice(0, 48);
}

export async function tgApi(env: { TELEGRAM_BOT_TOKEN?: string }, method: string, body: any = {}) {
  const token = (env.TELEGRAM_BOT_TOKEN || "").trim();
  if (!token) throw new Error("Бот ще не під'єднаний: додайте секрет TELEGRAM_BOT_TOKEN у Cloudflare (Settings → Variables and Secrets).");
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  let j: any = null; try { j = await r.json(); } catch (_) {}
  if (!j?.ok) {
    const d = String(j?.description || r.status);
    if (r.status === 401) throw new Error("Telegram не прийняв токен бота (TELEGRAM_BOT_TOKEN). Перевірте, що вставлено весь токен від @BotFather.");
    if (/blocked by the user|user is deactivated|chat not found/i.test(d)) throw new Error("Людина заблокувала бота або видалила чат. Потрібне нове посилання (oblik_tg_link). Telegram: " + d);
    throw new Error("Telegram: " + d);
  }
  return j.result;
}

async function botInfo(env: TgEnv) {
  const k = "tg:me:" + (await tgSecret(env.TELEGRAM_BOT_TOKEN || "")).slice(0, 12);
  const cached = await env.OAUTH_KV.get(k);
  if (cached) return JSON.parse(cached);
  const me = await tgApi(env, "getMe");
  const info = { username: me.username, name: me.first_name };
  await env.OAUTH_KV.put(k, JSON.stringify(info), { expirationTtl: 86400 });
  return info;
}

// адреса, на яку Telegram шле повідомлення боту: <адреса конектора>/tg
export async function ensureWebhook(env: TgEnv, origin: string) {
  if (!origin) return { ok: false, note: "невідома адреса конектора" };
  const url = origin + "/tg";
  const secret = await tgSecret(env.TELEGRAM_BOT_TOKEN || "");
  // v2: крім повідомлень — ще й оновлення трансляції геопозиції (edited_message)
  const k = "tg:hook2:" + secret.slice(0, 12);
  if ((await env.OAUTH_KV.get(k)) === url) return { ok: true, url };
  const info = await tgApi(env, "getWebhookInfo");
  if (info.url !== url || !(info.allowed_updates || []).includes("edited_message")) await tgApi(env, "setWebhook", { url, secret_token: secret, allowed_updates: ["message", "edited_message"] });
  await env.OAUTH_KV.put(k, url, { expirationTtl: 7 * 86400 });
  return { ok: true, url };
}

const randCode = () => { const b = crypto.getRandomValues(new Uint8Array(12)); let s = ""; for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };

export const isExt = (id: string) => /^ext_[a-z0-9]{6,}$/.test(String(id || ""));

export async function makeLink(env: TgEnv, origin: string, person: { id: string; name: string; ext?: boolean; duo?: boolean }) {
  const me = await botInfo(env);
  await ensureWebhook(env, origin);
  const code = randCode();
  await env.OAUTH_KV.put("tg:link:" + code, JSON.stringify({ pid: person.id, at: Date.now(), ...(person.ext ? { ext: true, name: person.name, duo: !!person.duo } : {}) }), { expirationTtl: Math.round(LINK_TTL / 1000) });
  return { bot: "@" + me.username, link: `https://t.me/${me.username}?start=${code}`, valid_days: 14 };
}

// чи людина — власник із доступом до общаку на двох (пошта в картці є в DUO_EMAILS)
export const isDuoPerson = (p: any, env: { DUO_EMAILS?: string }) =>
  p?.role === "owner" && list(p.email).some(e => list(env.DUO_EMAILS).includes(e));

// ---------- вхідні повідомлення від Telegram ----------
export async function tgWebhook(request: Request, env: TgEnv): Promise<Response> {
  const ok = () => new Response("ok");
  if (request.method !== "POST") return new Response("Method Not Allowed", { status: 405 });
  const token = (env.TELEGRAM_BOT_TOKEN || "").trim();
  if (!token) return new Response("not configured", { status: 404 });
  if (request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== await tgSecret(token)) return new Response("forbidden", { status: 403 });
  let u: any; try { u = await request.json(); } catch { return ok(); }
  // після розгортання вебхук сам дописує оновлення трансляції (раз, далі з KV)
  try { await ensureWebhook(env, new URL(request.url).origin); } catch (_) {}
  // виправлений текст не обробляємо вдруге — з edited_message беремо лише оновлення трансляції геопозиції
  const edited = !u?.message && !!u?.edited_message;
  const m = u?.message || (u?.edited_message?.location ? u.edited_message : null); if (!m?.chat || m.chat.type !== "private" || m.from?.is_bot) return ok();
  const chatId = String(m.chat.id); const fs = new Fs(env);
  const say = (text: string) => tgApi(env, "sendMessage", { chat_id: chatId, text }).catch(() => {});
  const text = String(m.text || m.caption || "").trim();
  try {
    const st = /^\/start(?:@\w+)?(?:\s+(\S+))?/.exec(m.text || "");
    if (st) {
      const code = st[1] || ""; const raw = code && await env.OAUTH_KV.get("tg:link:" + code);
      if (!raw) {
        const known = (await fs.query(CHATS, [["chat_id", "EQUAL", chatId]], 1))[0];
        await say(known ? `Вітаю, ${known.name}! Ви вже під'єднані — повідомлення від фірми приходитимуть сюди.` : "Це бот будівельної фірми. Щоб отримувати повідомлення, попросіть у власника фірми персональне посилання і відкрийте його.");
        return ok();
      }
      await env.OAUTH_KV.delete("tg:link:" + code);
      const L = JSON.parse(raw); const pid = String(L.pid || "");
      const p = L.ext && isExt(pid) ? { name: String(L.name || "") } : await fs.get("people", pid);
      if (!p) { await say("Посилання застаріло. Попросіть нове."); return ok(); }
      await fs.set(CHATS, pid, { chat_id: chatId, tg_user_id: String(m.from?.id || ""), username: m.from?.username || "", tg_name: [m.from?.first_name, m.from?.last_name].filter(Boolean).join(" "),
        name: p.name || "", linkedAt: Date.now(), ...(L.ext ? { ext: true, duo: !!L.duo } : {}) });
      await say(`Готово, ${p.name}! Тепер повідомлення від фірми приходитимуть сюди. Можете відповідати тут — ми побачимо.`);
      if (!L.ext && (p as any).role === "owner") await say(OWNER_HELP);
      return ok();
    }
    // 📍 місце від власника: що відкрито на об'єкті, де він зараз; від інших геопозицію не беремо й нікуди не пишемо.
    // Трансляція шле оновлення часто — хто це, тримаємо в KV 10 хв, щоб не читати базу щоразу.
    if (m.location) {
      const ck = "geo:who:" + chatId; let who: any = edited ? JSON.parse((await env.OAUTH_KV.get(ck)) || "null") : null;
      if (!who) { const l = (await fs.query(CHATS, [["chat_id", "EQUAL", chatId]], 1))[0]; const pp = l && !l.ext ? await fs.get("people", l.id).catch(() => null) : null;
        who = { p: pp?.role === "owner" ? { name: pp.name || "", role: "owner", email: pp.email || "" } : null };
        await env.OAUTH_KV.put(ck, JSON.stringify(who), { expirationTtl: 600 }); }
      if (who.p) { const ans = await ownerLocation(ownerCtx(fs, who.p, env), chatId, m.location, { edited }); if (ans) await say(ans.slice(0, 4000)); }
      return ok();
    }
    const link = (await fs.query(CHATS, [["chat_id", "EQUAL", chatId]], 1))[0];
    if (!link) { await say("Це бот будівельної фірми. Щоб писати сюди, попросіть у власника фірми персональне посилання."); return ok(); }
    const extra = m.photo ? "📷 Фото в Telegram" : m.document ? "📎 Файл у Telegram: " + (m.document.file_name || "") : m.voice ? "🎤 Голосове в Telegram" : "";
    const body = [text, extra].filter(Boolean).join("\n").slice(0, 4000);
    if (!body) return ok();
    // отримувач з общаку на двох (не з картки, напр. Віра): питання лише в duo_tg_inbox — їх бачать тільки власники общаку
    if (link.ext && link.duo) {
      await fs.add("duo_tg_inbox", { rid: link.id, from: String(link.name || "").slice(0, 80), text: body, tg_msg: String(m.message_id || ""), at: Date.now(), status: "new" });
      await say("Отримано ✅ Відповідь надійде трохи згодом.");
      return ok();
    }
    const p = link.ext ? null : await fs.get("people", link.id).catch(() => null);
    // власники (Андрій, Сергій, Дмитро): прості питання — відповідь одразу, решта — окрема категорія для Claude, не «Від працівників»
    if (p?.role === "owner") {
      const c = ownerCtx(fs, p, env); const coll = c.props.duo ? "duo_owner_msgs" : "owner_msgs";
      let ans: string | null = null, rich: BotReply | null = null;
      if (text && !m.photo && !m.document && !m.voice) {
        try { rich = await ownerTask(text, c, { id: link.id, name: String(p.name || "") }, chatId); } catch (e: any) { rich = { text: "Не вийшло створити задачу: " + String(e?.message || e).slice(0, 200), remove_kb: true }; }
        if (rich) ans = rich.text;
        else { try { ans = await ownerAnswer(text, c, String(p.name || "")); } catch (e: any) { ans = "Не вийшло відповісти: " + String(e?.message || e).slice(0, 200); } }
      }
      await fs.add(coll, { pid: link.id, from: String(p.name || "").slice(0, 80), text: body, tg_msg: String(m.message_id || ""), at: Date.now(), status: ans ? "auto" : "new",
        ...(ans ? { answer: ans.slice(0, 1500) } : {}), ...(rich?.task_id ? { task_id: rich.task_id } : {}) });
      const markup = rich?.kb ? { reply_markup: { keyboard: rich.kb.map(r => r.map(t => ({ text: t.slice(0, 60) }))), one_time_keyboard: true, resize_keyboard: true } }
        : rich?.remove_kb ? { reply_markup: { remove_keyboard: true } } : {};
      await tgApi(env, "sendMessage", { chat_id: chatId, text: (ans || "Записав ✅ Claude розбере й відповість. Що я вмію одразу — напиши «допомога».").slice(0, 4000), ...markup }).catch(() => {});
      return ok();
    }
    await fs.add("inbox", { site: "", siteName: "", kind: "other", text: body, photos: [], from: String(p?.name || link.name || "").slice(0, 80), phone: String(p?.phone || "").slice(0, 30),
      pid: link.id, src: "telegram", tg_msg: String(m.message_id || ""), email: "", uid: "", at: Date.now(), status: "new" });
    await say("Отримано ✅");
  } catch (_) { /* Telegram повторює запити на помилки — відповідаємо 200 завжди */ }
  return ok();
}
