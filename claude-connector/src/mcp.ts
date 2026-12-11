// Мінімальний MCP-сервер (Streamable HTTP, без сесій, відповіді JSON).
import { Fs, FsEnv } from "./firestore";
import { TOOLS, Props, ToolEnv } from "./tools";

const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const json = (body: any, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function handle(msg: any, ctx: { fs: Fs; props: Props; env: ToolEnv }) {
  const { id, method, params } = msg || {};
  const ok = (result: any) => ({ jsonrpc: "2.0", id, result });
  const err = (code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
  if (!method) return err(-32600, "Invalid request");
  if (id === undefined || id === null) return null; // сповіщення — без відповіді
  switch (method) {
    case "initialize": {
      const v = PROTOCOLS.includes(params?.protocolVersion) ? params.protocolVersion : PROTOCOLS[0];
      return ok({ protocolVersion: v, capabilities: { tools: { listChanged: false } }, serverInfo: { name: "oblik", title: "Облік", version: "0.3.0" },
        instructions: "Застосунок «Облік» будівельної фірми (Полтава). Дати YYYY-MM-DD за Києвом. base: trio — спільна база на трьох, duo — общак на двох. Перед створенням знайдіть об'єкт чи людину пошуком і перепитайте, якщо збігів кілька. Гроші (нарахування, виплати, прихід, зміни й видалення записів) записуйте лише після того, як назвали користувачу суму, людину, об'єкт і дату й отримали його згоду. Повідомлення в Telegram (oblik_tg_send) надсилайте лише після того, як показали користувачу точний текст і отримувача й отримали його «так»." });
    }
    case "ping": return ok({});
    case "tools/list":
      return ok({ tools: TOOLS.map(t => ({ name: t.name, description: t.description, inputSchema: t.inputSchema,
        annotations: { readOnlyHint: !t.write, destructiveHint: /delete|edit|update/.test(t.name), openWorldHint: false } })) });
    case "tools/call": {
      const t = TOOLS.find(x => x.name === params?.name);
      if (!t) return err(-32602, "Невідома дія: " + params?.name);
      try {
        const res = await t.run(params?.arguments || {}, ctx);
        return ok({ content: [{ type: "text", text: JSON.stringify(res, null, 1) }], structuredContent: Array.isArray(res) ? { items: res } : res });
      } catch (e: any) {
        return ok({ content: [{ type: "text", text: "Помилка: " + String(e?.message || e) }], isError: true });
      }
    }
    default: return err(-32601, "Method not found: " + method);
  }
}

export const mcpHandler = {
  async fetch(request: Request, env: FsEnv & ToolEnv, ctx: ExecutionContext & { props: Props }) {
    if (request.method === "GET") return new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
    if (request.method === "DELETE") return new Response(null, { status: 204 });
    if (request.method !== "POST") return new Response("Method Not Allowed", { status: 405 });
    const props = ctx.props;
    if (!props?.email) return json({ error: "unauthorized" }, 401);
    let body: any; try { body = await request.json(); } catch { return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400); }
    const c = { fs: new Fs(env), props, env: { ...env, ORIGIN: new URL(request.url).origin } };
    if (Array.isArray(body)) {
      const out = (await Promise.all(body.map(m => handle(m, c)))).filter(Boolean);
      return out.length ? json(out) : new Response(null, { status: 202 });
    }
    const r = await handle(body, c);
    return r ? json(r) : new Response(null, { status: 202 });
  },
};
