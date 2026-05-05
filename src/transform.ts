import type {
  DiscordEmbed,
  DiscordEmbedField,
  DiscordWebhookBody,
  YbugCustomField,
  YbugReport,
} from "./types.ts";

const TYPE_META: Record<string, { emoji: string; label: string }> = {
  "1": { emoji: "🐛", label: "Bug" },
  "2": { emoji: "✨", label: "Improvement" },
  "3": { emoji: "❓", label: "Question" },
  "4": { emoji: "💬", label: "Feedback" },
};

const PRIORITY_COLOR: Record<string, number> = {
  "1": 0xe74c3c, // Highest — red
  "2": 0xe67e22, // High    — orange
  "3": 0xf1c40f, // Medium  — yellow
  "4": 0x3498db, // Low     — blue
  "5": 0x95a5a6, // Lowest  — gray
};

const DEFAULT_COLOR = 0x5865f2;

const RATING_GLYPH: Record<string, string> = {
  stars: "★",
  hearts: "♥",
  emoji: "🙂",
};

const TITLE_MAX = 256;
const DESC_MAX = 4000;
const FIELD_NAME_MAX = 256;
const FIELD_VALUE_MAX = 1024;
const FOOTER_MAX = 2048;
const FIELDS_MAX = 25; // discord hard limit
const TOTAL_BUDGET = 5800; // discord caps at 6000; leave some headroom

function clamp(s: string, max: number): string {
  if (s.length <= max) return s;
  if (max <= 1) return s.slice(0, max);
  return s.slice(0, max - 1) + "…";
}

const isNonEmptyString = (s: unknown): s is string =>
  typeof s === "string" && s.length > 0;

function formatRating(rating: number | null, type: YbugReport["ratingType"]): string | null {
  if (!rating || rating < 1) return null;
  const glyph = RATING_GLYPH[type ?? "stars"] ?? "★";
  const filled = Math.max(0, Math.min(5, Math.round(rating)));
  return glyph.repeat(filled) + "·".repeat(5 - filled) + ` (${filled}/5)`;
}

function formatBrowser(attributes: YbugReport["attributes"]): string | null {
  if (!attributes) return null;
  const browser = [attributes.browser, attributes.browserVersion]
    .filter(isNonEmptyString)
    .join(" ");
  const platform = [attributes.platform, attributes.platformVersion]
    .filter(isNonEmptyString)
    .join(" ");
  const both = [browser, platform].filter(isNonEmptyString).join(" / ");
  return both || null;
}

function customFieldValue(field: YbugCustomField): string {
  const v = field.value;
  if (v === null || v === undefined) return "—";
  if (typeof v === "boolean") return v ? "✓" : "✗";
  if (typeof v === "object") return v.name ?? "—";
  return String(v);
}

export function toDiscordEmbed(report: YbugReport): DiscordWebhookBody {
  const typeMeta = report.type ? TYPE_META[report.type.id] : undefined;
  const typeLabel = typeMeta?.label ?? report.type?.name ?? "Feedback";
  const emoji = typeMeta?.emoji ?? "💬";

  const color =
    (report.priority && PRIORITY_COLOR[report.priority.id]) ?? DEFAULT_COLOR;

  const titleBits = [emoji, report.title].filter(isNonEmptyString);
  const title = clamp(titleBits.join(" "), TITLE_MAX);

  const headerLine = [typeLabel, report.priority?.name].filter(isNonEmptyString).join(" · ");
  const ratingLine = formatRating(report.rating, report.ratingType);
  const descParts: string[] = [];
  if (headerLine) descParts.push(`**${headerLine}**${ratingLine ? ` · ${ratingLine}` : ""}`);
  if (report.comment) descParts.push(report.comment);
  const description = clamp(descParts.join("\n\n"), DESC_MAX);

  const fields: DiscordEmbedField[] = [];

  const reporter = [report.reporter?.name, report.reporter?.email]
    .filter(isNonEmptyString)
    .join(" · ");
  if (reporter) {
    fields.push({
      name: "Reporter",
      value: clamp(reporter, FIELD_VALUE_MAX),
      inline: true,
    });
  }

  if (report.url) {
    fields.push({ name: "URL", value: clamp(report.url, FIELD_VALUE_MAX), inline: true });
  }

  const browser = formatBrowser(report.attributes);
  if (browser) {
    fields.push({ name: "Browser", value: clamp(browser, FIELD_VALUE_MAX), inline: true });
  }

  if (report.attributes?.location) {
    fields.push({
      name: "Location",
      value: clamp(report.attributes.location, FIELD_VALUE_MAX),
      inline: true,
    });
  }

  for (const cf of report.customFields ?? []) {
    if (fields.length >= FIELDS_MAX) break;
    fields.push({
      name: clamp(cf.name, FIELD_NAME_MAX),
      value: clamp(customFieldValue(cf), FIELD_VALUE_MAX),
      inline: true,
    });
  }

  const footer = clamp(`Ybug · ${report.projectId} · #${report.reportId}`, FOOTER_MAX);

  const embed: DiscordEmbed = {
    title,
    url: report.reportUrl,
    description: description || undefined,
    color,
    fields: fields.length ? fields : undefined,
    timestamp: report.createdAt,
    footer: { text: footer },
    ...(report.screenshotUrl ? { image: { url: report.screenshotUrl } } : {}),
  };

  return { embeds: [withinBudget(embed)] };
}

function embedSize(e: DiscordEmbed): number {
  let n = 0;
  n += e.title?.length ?? 0;
  n += e.description?.length ?? 0;
  n += e.footer?.text.length ?? 0;
  n += e.author?.name.length ?? 0;
  for (const f of e.fields ?? []) n += f.name.length + f.value.length;
  return n;
}

function withinBudget(embed: DiscordEmbed): DiscordEmbed {
  if (embedSize(embed) <= TOTAL_BUDGET) return embed;

  let fields = embed.fields ? [...embed.fields] : undefined;
  while (fields && fields.length > 0) {
    const trimmed: DiscordEmbed = { ...embed, fields };
    if (embedSize(trimmed) <= TOTAL_BUDGET) return trimmed;
    fields = fields.slice(0, -1);
  }

  const noFields: DiscordEmbed = { ...embed, fields: undefined };
  if (embedSize(noFields) <= TOTAL_BUDGET) return noFields;

  if (noFields.description) {
    const overflow = embedSize(noFields) - TOTAL_BUDGET;
    const newLen = Math.max(0, noFields.description.length - overflow - 1);
    return { ...noFields, description: clamp(noFields.description.slice(0, newLen), newLen) };
  }

  return noFields;
}
