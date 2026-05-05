import { randomUUID } from "node:crypto";
import { loadConfig, makeRouteLookup, type Route } from "./config.ts";
import { verifySignature } from "./verify.ts";
import { toDiscordEmbed } from "./transform.ts";
import { sendToDiscord, DiscordError } from "./discord.ts";
import type { YbugReport } from "./types.ts";

const PORT = Number(Bun.env.PORT ?? 8080);
const CONFIG_PATH = Bun.env.CONFIG_PATH ?? "./config.json";
const MAX_BODY_BYTES = Number(Bun.env.MAX_BODY_BYTES ?? 256 * 1024) || 256 * 1024; // 256 KB

const config = await loadConfig(CONFIG_PATH);
const getRoute = makeRouteLookup(config);

console.log(
  JSON.stringify({
    ts: new Date().toISOString(),
    event: "boot",
    routes: Object.keys(config.routes),
  }),
);

type LogFields = {
  requestId: string;
  method: string;
  path: string;
  status: number;
  ms: number;
  bytes?: number;
  routeKey?: string;
  reportId?: number | string;
  attempts?: number;
  error?: string;
};

function log(fields: LogFields): void {
  console.log(JSON.stringify({ ts: new Date().toISOString(), ...fields }));
}

function text(body: string, status: number, headers: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/plain", ...headers },
  });
}

type HookResult = {
  response: Response;
  reportId?: number | string;
  error?: string;
  attempts?: number;
  bytes?: number;
};

async function handleHook(req: Request, route: Route): Promise<HookResult> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return { response: text("payload too large", 413) };
  }

  const buf = await req.arrayBuffer();
  const bytes = buf.byteLength;
  if (bytes > MAX_BODY_BYTES) {
    return { response: text("payload too large", 413), bytes };
  }
  const rawBody = new TextDecoder("utf-8").decode(buf);
  const sigHeader = req.headers.get("x-ybug-signature");

  if (!verifySignature(rawBody, sigHeader, route.secret)) {
    return { response: text("invalid signature", 401), bytes };
  }

  let report: YbugReport;
  try {
    report = JSON.parse(rawBody) as YbugReport;
  } catch {
    return { response: text("invalid json", 400), bytes };
  }

  if (!report || typeof report !== "object" || typeof report.title !== "string") {
    return { response: text("invalid payload", 400), bytes };
  }

  const embed = toDiscordEmbed(report);

  try {
    const { attempts } = await sendToDiscord(route.discordWebhookUrl, embed);
    return {
      response: new Response(null, { status: 204 }),
      reportId: report.reportId,
      attempts,
      bytes,
    };
  } catch (err) {
    const e = err as DiscordError;
    return {
      response: text("discord upstream error", 502),
      reportId: report.reportId,
      error: e.message,
      bytes,
    };
  }
}

function withRequestId(res: Response, requestId: string): Response {
  res.headers.set("X-Request-Id", requestId);
  return res;
}

const server = Bun.serve({
  port: PORT,
  async fetch(req): Promise<Response> {
    const requestId = randomUUID();
    const start = performance.now();
    const url = new URL(req.url);
    let status = 500;
    let bytes: number | undefined;
    let routeKey: string | undefined;
    let reportId: number | string | undefined;
    let attempts: number | undefined;
    let error: string | undefined;

    try {
      if (req.method === "GET" && url.pathname === "/healthz") {
        status = 200;
        return withRequestId(text("ok", 200), requestId);
      }

      const m = /^\/hooks\/([A-Za-z0-9_-]{1,64})$/.exec(url.pathname);
      if (m && req.method === "POST") {
        routeKey = m[1]!;
        const route = getRoute(routeKey);
        if (!route) {
          status = 404;
          return withRequestId(text("unknown route", 404), requestId);
        }
        const result = await handleHook(req, route);
        status = result.response.status;
        reportId = result.reportId;
        error = result.error;
        attempts = result.attempts;
        bytes = result.bytes;
        return withRequestId(result.response, requestId);
      }

      status = 404;
      return withRequestId(text("not found", 404), requestId);
    } catch (err) {
      error = (err as Error).message;
      status = 500;
      return withRequestId(text("internal error", 500), requestId);
    } finally {
      log({
        requestId,
        method: req.method,
        path: url.pathname,
        status,
        ms: Math.round(performance.now() - start),
        bytes,
        routeKey,
        reportId,
        attempts,
        error,
      });
    }
  },
});

console.log(
  JSON.stringify({
    ts: new Date().toISOString(),
    event: "listen",
    port: server.port,
  }),
);

let shuttingDown = false;
const shutdown = async (signal: string): Promise<void> => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(JSON.stringify({ ts: new Date().toISOString(), event: "shutdown", signal }));
  await server.stop(false);
  console.log(JSON.stringify({ ts: new Date().toISOString(), event: "shutdown_complete" }));
  process.exit(0);
};
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
