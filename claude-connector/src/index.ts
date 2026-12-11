// Конектор «Облік» для Claude: OAuth для Claude + вхід через Google + MCP поверх Firestore.
import OAuthProvider from "@cloudflare/workers-oauth-provider";
import { mcpHandler } from "./mcp";
import { tgWebhook } from "./telegram";
import { CONTACT_SCOPES } from "./contacts";

export interface Env {
  OAUTH_KV: KVNamespace;
  OAUTH_PROVIDER: any;
  GOOGLE_CLIENT_ID: string; GOOGLE_CLIENT_SECRET: string;
  ALLOWED_EMAILS: string;   // через кому: хто може під'єднатися (зараз — лише Андрій)
  DUO_EMAILS: string;       // через кому: кому видно общак на двох (Андрій, Сергій). Дмитра тут ніколи немає.
  ALLOWED_REDIRECT_HOSTS?: string; // куди можна повертати вхід, за замовчуванням claude.ai,claude.com
  FIREBASE_PROJECT_ID: string; FIREBASE_SA_EMAIL?: string; FIREBASE_SA_KEY: string;
  OWNER_UID?: string;
  TELEGRAM_BOT_TOKEN?: string; // токен бота фірми від @BotFather (секрет)
}

const list = (s?: string) => String(s || "").split(",").map(x => x.trim().toLowerCase()).filter(Boolean);
const html = (t: string, status = 200) => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font:16px system-ui;padding:24px">${t}</body>`, { status, headers: { "Content-Type": "text/html; charset=utf-8" } });

function redirectAllowed(uri: string, env: Env) {
  try { const h = new URL(uri).hostname; const ok = list(env.ALLOWED_REDIRECT_HOSTS) .length ? list(env.ALLOWED_REDIRECT_HOSTS) : ["claude.ai", "claude.com"];
    return new URL(uri).protocol === "https:" && ok.some(d => h === d || h.endsWith("." + d)); } catch { return false; }
}

const authHandler = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/") return html("Конектор «Облік» для Claude працює.");
    if (url.pathname === "/tg") return tgWebhook(request, env as any);

    if (url.pathname === "/authorize") {
      const req = await env.OAUTH_PROVIDER.parseAuthRequest(request);
      if (!redirectAllowed(req.redirectUri, env)) return html("Цей застосунок не може під'єднатися до «Обліку».", 400);
      const state = crypto.randomUUID();
      await env.OAUTH_KV.put("st:" + state, JSON.stringify(req), { expirationTtl: 600 });
      const g = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      g.search = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: url.origin + "/callback", response_type: "code",
        scope: ["openid", "email", "profile", ...CONTACT_SCOPES].join(" "), state, prompt: "consent select_account",
        access_type: "offline", include_granted_scopes: "true" }).toString(); // contacts: лише читання, для пошуку номерів
      return Response.redirect(g.toString(), 302);
    }

    if (url.pathname === "/callback") {
      const state = url.searchParams.get("state") || ""; const code = url.searchParams.get("code") || "";
      const saved = state && await env.OAUTH_KV.get("st:" + state);
      if (!saved || !code) return html("Вхід не вдався або застарів. Спробуйте під'єднатися ще раз.", 400);
      await env.OAUTH_KV.delete("st:" + state);
      const tr = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: url.origin + "/callback", grant_type: "authorization_code" }) });
      if (!tr.ok) return html("Google не підтвердив вхід.", 400);
      const tok: any = await tr.json();
      const ui = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: "Bearer " + tok.access_token } });
      if (!ui.ok) return html("Не вдалося отримати дані акаунта Google.", 400);
      const u: any = await ui.json(); const email = String(u.email || "").toLowerCase();
      if (!u.email_verified || !list(env.ALLOWED_EMAILS).includes(email)) return html("Цьому акаунту Google доступ до «Обліку» через Claude не надано.", 403);
      const req = JSON.parse(saved);
      // токен оновлення Google (для пошуку в Контактах) зберігається в props, які бібліотека тримає зашифрованими
      const props = { email, name: u.name || "", duo: list(env.DUO_EMAILS).includes(email), gRefresh: tok.refresh_token || undefined, gScopes: String(tok.scope || "") };
      const { redirectTo } = await env.OAUTH_PROVIDER.completeAuthorization({ request: req, userId: encodeURIComponent(email), metadata: { email }, scope: req.scope || [], props });
      return Response.redirect(redirectTo, 302);
    }
    return new Response("Not found", { status: 404 });
  },
};

// адреса сервера потрібна для метаданих OAuth; беремо з самого запиту (…workers.dev)
let provider: OAuthProvider<Env> | null = null, providerOrigin = "";
function getProvider(origin: string) {
  if (!provider || providerOrigin !== origin) {
    providerOrigin = origin;
    provider = new OAuthProvider<Env>({
      apiRoute: "/mcp",
      apiHandler: mcpHandler as any,
      defaultHandler: authHandler as any,
      authorizeEndpoint: "/authorize",
      tokenEndpoint: "/token",
      clientRegistrationEndpoint: "/register",
      accessTokenTTL: 3600,
      resourceMetadata: { resource: origin + "/mcp", resource_name: "Облік" } as any,
    });
  }
  return provider;
}

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext) {
    return getProvider(new URL(request.url).origin.toLowerCase()).fetch(request, env, ctx);
  },
};
