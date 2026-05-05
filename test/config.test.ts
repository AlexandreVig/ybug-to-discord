import { describe, expect, test } from "bun:test";
import { validateConfig } from "../src/config.ts";

const VALID_WEBHOOK = "https://discord.com/api/webhooks/123456789/abc-DEF_xyz";

describe("validateConfig", () => {
  test("accepts a minimal valid config", () => {
    const cfg = validateConfig({
      routes: {
        prod: { secret: "x".repeat(32), discordWebhookUrl: VALID_WEBHOOK },
      },
    });
    expect(cfg.routes.prod!.discordWebhookUrl).toBe(VALID_WEBHOOK);
  });

  test("rejects a short secret", () => {
    expect(() =>
      validateConfig({ routes: { p: { secret: "tooshort", discordWebhookUrl: VALID_WEBHOOK } } }),
    ).toThrow(/secret/);
  });

  test("rejects a secret shorter than 32 chars", () => {
    expect(() =>
      validateConfig({
        routes: { p: { secret: "x".repeat(31), discordWebhookUrl: VALID_WEBHOOK } },
      }),
    ).toThrow(/secret/);
  });

  test("accepts a thread-targeted webhook URL", () => {
    const cfg = validateConfig({
      routes: {
        p: {
          secret: "x".repeat(32),
          discordWebhookUrl: `${VALID_WEBHOOK}?thread_id=123456789`,
        },
      },
    });
    expect(cfg.routes.p!.discordWebhookUrl).toContain("thread_id=");
  });

  test("rejects a non-discord webhook URL", () => {
    expect(() =>
      validateConfig({
        routes: { p: { secret: "x".repeat(32), discordWebhookUrl: "https://evil.example.com/x" } },
      }),
    ).toThrow(/discordWebhookUrl/);
  });

  test("rejects an empty routes object", () => {
    expect(() => validateConfig({ routes: {} })).toThrow(/at least one route/);
  });

  test("rejects an invalid key", () => {
    expect(() =>
      validateConfig({
        routes: { "bad key!": { secret: "x".repeat(32), discordWebhookUrl: VALID_WEBHOOK } },
      }),
    ).toThrow(/key must be/);
  });
});
