import { describe, expect, test } from "bun:test";
import { toDiscordEmbed } from "../src/transform.ts";
import type { YbugReport } from "../src/types.ts";

const SAMPLE: YbugReport = {
  id: "t3str3p0rt",
  title: "Sample feedback report",
  reportId: 1,
  projectId: "t3stpr0j3ctkey",
  reporter: { name: "Tester", email: "tester@ybug.io", phone: null },
  url: "https://www.example.com",
  comment: "Lorem ipsum dolor sit amet.",
  rating: 5,
  ratingType: "stars",
  netPromoterScore: null,
  priority: { id: "2", name: "High" },
  type: { id: "1", name: "Bug" },
  sourceType: "widget",
  createdAt: "2019-11-10T06:58:01Z",
  updatedAt: "2023-03-11T09:05:56Z",
  attributes: {
    browser: "Safari",
    browserVersion: "12.1.1",
    platform: "macOS",
    platformVersion: "10.14.5",
    location: "US, California, San Francisco",
  },
  customUserData: null,
  reportUrl: "https://ybug.io/dashboard/reports/detail/t3str3p0rt",
  screenshotUrl: "https://ybug.io/screenshot.jpg",
  videoUrl: null,
  customFields: [
    { id: "a", name: "Dropdown", value: { id: "x", name: "Example option" } },
    { id: "b", name: "Text", value: "hello" },
    { id: "c", name: "Checked", value: true },
    { id: "d", name: "Number", value: 1234 },
  ],
};

describe("toDiscordEmbed", () => {
  test("renders the documented sample payload", () => {
    const out = toDiscordEmbed(SAMPLE);
    expect(out.embeds).toHaveLength(1);
    const embed = out.embeds![0]!;
    expect(embed.title).toContain("Sample feedback report");
    expect(embed.title).toContain("🐛");
    expect(embed.url).toBe(SAMPLE.reportUrl!);
    expect(embed.color).toBe(0xe67e22);
    expect(embed.image?.url).toBe(SAMPLE.screenshotUrl!);
    expect(embed.timestamp).toBe(SAMPLE.createdAt);
    expect(embed.footer?.text).toContain(SAMPLE.projectId);
    expect(embed.fields?.find((f) => f.name === "Reporter")?.value).toContain("tester@ybug.io");
    expect(embed.fields?.find((f) => f.name === "URL")?.value).toBe(SAMPLE.url!);
    expect(embed.fields?.find((f) => f.name === "Browser")?.value).toContain("Safari");
    expect(embed.fields?.find((f) => f.name === "Dropdown")?.value).toBe("Example option");
    expect(embed.fields?.find((f) => f.name === "Checked")?.value).toBe("✓");
    expect(embed.fields?.find((f) => f.name === "Number")?.value).toBe("1234");
  });

  test("clamps long descriptions", () => {
    const long = "x".repeat(10_000);
    const out = toDiscordEmbed({ ...SAMPLE, comment: long });
    const embed = out.embeds![0]!;
    expect(embed.description!.length).toBeLessThanOrEqual(4000);
    expect(embed.description!.endsWith("…")).toBe(true);
  });

  test("survives nullish fields", () => {
    const minimal: YbugReport = {
      ...SAMPLE,
      reporter: { name: null, email: null, phone: null },
      url: null,
      comment: null,
      rating: null,
      ratingType: null,
      priority: null,
      type: null,
      attributes: null,
      screenshotUrl: null,
      customFields: null,
    };
    const out = toDiscordEmbed(minimal);
    const embed = out.embeds![0]!;
    expect(embed.title).toBeTruthy();
    expect(embed.image).toBeUndefined();
    expect(embed.fields ?? []).toEqual([]);
  });

  test("caps fields at 25 even with many custom fields", () => {
    const many = Array.from({ length: 40 }, (_, i) => ({
      id: String(i),
      name: `cf${i}`,
      value: `v${i}`,
    }));
    const out = toDiscordEmbed({ ...SAMPLE, customFields: many });
    expect(out.embeds![0]!.fields!.length).toBe(25);
  });

  test("uses default color when priority unknown", () => {
    const out = toDiscordEmbed({ ...SAMPLE, priority: { id: "99", name: "Weird" } });
    expect(out.embeds![0]!.color).toBe(0x5865f2);
  });
});
