import { describe, expect, test } from "bun:test";
import { sendToDiscord, DiscordError } from "../src/discord.ts";
import type { DiscordWebhookBody } from "../src/types.ts";

const URL = "https://discord.com/api/webhooks/123/abc";
const BODY: DiscordWebhookBody = { embeds: [{ title: "x" }] };
const NO_WAIT = [0, 0]; // backoff array of length 2 with no actual delay

type FakeResponse = Response | (() => Promise<Response>) | (() => Promise<never>);

function makeFetch(responses: FakeResponse[]) {
  let i = 0;
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string | URL | Request, init: RequestInit = {}) => {
    calls.push({ url: String(url), init });
    const item = responses[i++];
    if (!item) throw new Error("unexpected fetch call");
    if (typeof item === "function") return item();
    return item;
  }) as unknown as typeof fetch;
  return { fn, calls: () => calls };
}

function res(status: number, body = "", headers: Record<string, string> = {}): Response {
  return new Response(body, { status, headers });
}

describe("sendToDiscord", () => {
  test("resolves on 204 with one attempt", async () => {
    const { fn, calls } = makeFetch([res(204)]);
    const result = await sendToDiscord(URL, BODY, { fetchImpl: fn, backoffMs: NO_WAIT });
    expect(result.attempts).toBe(1);
    expect(calls()).toHaveLength(1);
  });

  test("resolves on 200", async () => {
    const { fn } = makeFetch([res(200, "{}")]);
    const r = await sendToDiscord(URL, BODY, { fetchImpl: fn, backoffMs: NO_WAIT });
    expect(r.attempts).toBe(1);
  });

  test("sends Content-Type and User-Agent headers", async () => {
    const { fn, calls } = makeFetch([res(204)]);
    await sendToDiscord(URL, BODY, { fetchImpl: fn, backoffMs: NO_WAIT, userAgent: "test/1.0" });
    const headers = calls()[0]!.init.headers as Record<string, string>;
    expect(headers["Content-Type"]).toBe("application/json");
    expect(headers["User-Agent"]).toBe("test/1.0");
  });

  test("does not retry on 400", async () => {
    const { fn, calls } = makeFetch([res(400, "bad")]);
    await expect(
      sendToDiscord(URL, BODY, { fetchImpl: fn, backoffMs: NO_WAIT }),
    ).rejects.toBeInstanceOf(DiscordError);
    expect(calls()).toHaveLength(1);
  });

  test("retries on 429 with Retry-After header then succeeds", async () => {
    const { fn, calls } = makeFetch([
      res(429, "{}", { "retry-after": "0" }),
      res(204),
    ]);
    const r = await sendToDiscord(URL, BODY, { fetchImpl: fn, backoffMs: NO_WAIT });
    expect(r.attempts).toBe(2);
    expect(calls()).toHaveLength(2);
  });

  test("retries on 429 with JSON retry_after when no header", async () => {
    const { fn, calls } = makeFetch([
      res(429, JSON.stringify({ retry_after: 0 })),
      res(204),
    ]);
    const r = await sendToDiscord(URL, BODY, { fetchImpl: fn, backoffMs: NO_WAIT });
    expect(r.attempts).toBe(2);
    expect(calls()).toHaveLength(2);
  });

  test("retries on 500 then succeeds", async () => {
    const { fn } = makeFetch([res(500, "boom"), res(204)]);
    const r = await sendToDiscord(URL, BODY, { fetchImpl: fn, backoffMs: NO_WAIT });
    expect(r.attempts).toBe(2);
  });

  test("throws after exhausting retries on repeated 500s", async () => {
    const { fn } = makeFetch([res(500), res(500)]);
    const err = await sendToDiscord(URL, BODY, {
      fetchImpl: fn,
      backoffMs: NO_WAIT,
    }).catch((e) => e);
    expect(err).toBeInstanceOf(DiscordError);
    expect((err as DiscordError).status).toBe(500);
  });

  test("treats AbortError as retryable", async () => {
    const abort = () => {
      const e = new Error("aborted") as Error & { name: string };
      e.name = "AbortError";
      throw e;
    };
    const { fn, calls } = makeFetch([abort, res(204)]);
    const r = await sendToDiscord(URL, BODY, { fetchImpl: fn, backoffMs: NO_WAIT });
    expect(r.attempts).toBe(2);
    expect(calls()).toHaveLength(2);
  });

  test("throws after exhausting on repeated timeouts", async () => {
    const abort = () => {
      const e = new Error("aborted") as Error & { name: string };
      e.name = "AbortError";
      throw e;
    };
    const { fn } = makeFetch([abort, abort]);
    const err = await sendToDiscord(URL, BODY, {
      fetchImpl: fn,
      backoffMs: NO_WAIT,
    }).catch((e) => e);
    expect(err).toBeInstanceOf(DiscordError);
    expect((err as DiscordError).message).toContain("timeout");
  });

  test("non-abort network error throws immediately without retry", async () => {
    const fail = () => Promise.reject(new TypeError("network down"));
    const { fn, calls } = makeFetch([fail]);
    const err = await sendToDiscord(URL, BODY, {
      fetchImpl: fn,
      backoffMs: NO_WAIT,
    }).catch((e) => e);
    expect(err).toBeInstanceOf(DiscordError);
    expect((err as DiscordError).message).toContain("network");
    expect(calls()).toHaveLength(1);
  });
});
