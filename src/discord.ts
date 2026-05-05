import type { DiscordWebhookBody } from "./types.ts";

export class DiscordError extends Error {
  constructor(
    message: string,
    public status: number,
    public body?: string,
  ) {
    super(message);
    this.name = "DiscordError";
  }
}

export type SendResult = { attempts: number };

export type SendOptions = {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  backoffMs?: number[];
  userAgent?: string;
};

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_BACKOFF_MS = [0, 500]; // first attempt immediate, one retry after 500ms
const DEFAULT_UA = "ybug-to-discord/0.1.0 (+https://github.com/AlexandreVig/ybug-to-discord)";
const MAX_BACKOFF_MS = 10_000;

const sleep = (ms: number) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());

function isAbortLike(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = (err as { name?: unknown }).name;
  return name === "AbortError" || name === "TimeoutError";
}

async function parseRetryAfter(res: Response, fallbackMs: number): Promise<{ waitMs: number; body: string }> {
  const text = await res.text().catch(() => "");
  let waitMs = fallbackMs;

  const header = res.headers.get("retry-after");
  if (header) {
    const n = Number.parseFloat(header);
    if (Number.isFinite(n) && n >= 0) waitMs = Math.min(MAX_BACKOFF_MS, n * 1000);
  } else if (text) {
    try {
      const j = JSON.parse(text) as { retry_after?: unknown };
      if (typeof j.retry_after === "number" && Number.isFinite(j.retry_after) && j.retry_after >= 0) {
        waitMs = Math.min(MAX_BACKOFF_MS, j.retry_after * 1000);
      }
    } catch {
      // not JSON; ignore
    }
  }

  return { waitMs, body: text };
}

export async function sendToDiscord(
  webhookUrl: string,
  body: DiscordWebhookBody,
  opts: SendOptions = {},
): Promise<SendResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const backoff = opts.backoffMs ?? DEFAULT_BACKOFF_MS;
  const userAgent = opts.userAgent ?? DEFAULT_UA;

  const payload = JSON.stringify(body);
  const headers = {
    "Content-Type": "application/json",
    "User-Agent": userAgent,
  };

  let lastErr: DiscordError | null = null;

  for (let attempt = 0; attempt < backoff.length; attempt++) {
    await sleep(backoff[attempt]!);

    let res: Response;
    try {
      res = await fetchImpl(webhookUrl, {
        method: "POST",
        headers,
        body: payload,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      if (isAbortLike(err)) {
        lastErr = new DiscordError(`discord timeout after ${timeoutMs}ms`, 0);
        continue;
      }
      throw new DiscordError(
        `discord network error: ${(err as Error).message}`,
        0,
      );
    }

    if (res.status >= 200 && res.status < 300) {
      // drain body to free the connection
      await res.text().catch(() => "");
      return { attempts: attempt + 1 };
    }

    if (res.status === 429) {
      const { waitMs, body: text } = await parseRetryAfter(res, 1000);
      lastErr = new DiscordError("discord 429 rate-limited", 429, text);
      // honor retry-after on top of any scheduled backoff
      await sleep(waitMs);
      continue;
    }

    if (res.status >= 500 && res.status < 600) {
      const text = await res.text().catch(() => "");
      lastErr = new DiscordError(`discord ${res.status}`, res.status, text);
      continue;
    }

    const text = await res.text().catch(() => "");
    throw new DiscordError(`discord ${res.status}: ${text.slice(0, 200)}`, res.status, text);
  }

  throw lastErr ?? new DiscordError("discord: exhausted retries", 0);
}
