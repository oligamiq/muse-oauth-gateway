import type { GatewayEnv } from "./index";

const SH_PATH = /^\/mcp\/sh$/;
const SESSION_ID = /^[!-~]{1,256}$/;

function fixedHttps(value?: string): URL | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.href === value && url.protocol === "https:" &&
      !url.username && !url.password && !url.search && !url.hash ? url : null;
  } catch {
    return null;
  }
}

async function diagnosticBody(request: Request): Promise<string | null> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const bytes = new Uint8Array(64 * 1024);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.byteLength > bytes.length) {
        void reader.cancel().catch(() => {});
        return null;
      }
      bytes.set(value, length);
      length += value.byteLength;
    }
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes.subarray(0, length));
    const message = JSON.parse(text);
    if (message?.jsonrpc !== "2.0" || Array.isArray(message) || typeof message.method !== "string" ||
        ("id" in message && !(typeof message.id === "string" || Number.isSafeInteger(message.id)))) return null;
    return text;
  } catch {
    return null;
  }
}

export async function relayShDiagnostic(request: Request, incoming: URL, env: GatewayEnv): Promise<Response | null> {
  const path = env.SH_MCP_PATH;
  const resource = fixedHttps(env.SH_MCP_RESOURCE);
  const reserved = [path, resource?.pathname].filter((p): p is string => !!p && SH_PATH.test(p));
  if (!reserved.length) return null;
  let incomingPath = incoming.pathname;
  try {
    incomingPath = decodeURIComponent(incomingPath);
  } catch { /* Keep malformed encoding so known SH descendants are still refused. */ }
  const normalized = incomingPath.replace(/[\\/]+/g, "/").toLowerCase();
  if (!reserved.some(p => normalized === p || normalized.startsWith(p + "/"))) return null;
  if (!path || !reserved.includes(path) || !resource || resource.pathname !== path ||
      incoming.href !== resource.href) return new Response(null, { status: 404 });

  const target = fixedHttps(env.SH_MCP_UPSTREAM_URL);
  const key = env.SH_MCP_UPSTREAM_API_KEY;
  if (!target || target.pathname !== "/mcp" || target.origin === resource.origin || !key?.trim()) return new Response(null, { status: 503 });

  // The outer OAuth Provider authenticates the bearer. Its token summary must
  // also confirm the configured login and one explicit audience for this route.
  const bearer = request.headers.get("authorization")?.match(/^Bearer ([^\s,]+)$/i)?.[1];
  if (!bearer || !env.OAUTH_PROVIDER || !env.ALLOWED_GITHUB_LOGIN) return new Response(null, { status: 403 });
  try {
    const token = await env.OAUTH_PROVIDER.unwrapToken(bearer);
    const audience = typeof token?.audience === "string" ? [token.audience] : token?.audience;
    if (!token || token.userId !== env.ALLOWED_GITHUB_LOGIN || audience?.length !== 1 ||
        audience[0] !== resource.href) return new Response(null, { status: 403 });
  } catch {
    return new Response(null, { status: 403 });
  }

  if (request.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return new Response(null, { status: 415 });
  }
  const body = await diagnosticBody(request);
  if (!body) return new Response(null, { status: 400 });

  try {
    const headers = new Headers({
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "x-api-key": key,
    });
    const session = request.headers.get("mcp-session-id");
    if (session && !SESSION_ID.test(session)) return new Response(null, { status: 400 });
    if (session) headers.set("mcp-session-id", session);
    const upstream = await fetch(target.href, { method: "POST", headers, body, redirect: "manual" });
    if (upstream.status >= 300 && upstream.status < 400) {
      await upstream.body?.cancel();
      return new Response(null, { status: 502 });
    }
    const responseHeaders = new Headers({ "cache-control": "no-store" });
    const type = upstream.headers.get("content-type");
    if (type && /^(application\/json|text\/event-stream)(\s*;|$)/i.test(type)) {
      responseHeaders.set("content-type", type);
    }
    const upstreamSession = upstream.headers.get("mcp-session-id");
    if (upstreamSession && SESSION_ID.test(upstreamSession)) responseHeaders.set("mcp-session-id", upstreamSession);
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch {
    return new Response(null, { status: 502 });
  }
}
