export type Route = {
  name?: string;
  secret: string;
  discordWebhookUrl: string;
};

export type Config = {
  routes: Record<string, Route>;
};

const DISCORD_WEBHOOK_RE =
  /^https:\/\/(?:[a-z]+\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+\/?(?:\?[^\s]*)?$/;

const MIN_SECRET_LEN = 32;

export function validateConfig(raw: unknown): Config {
  if (!raw || typeof raw !== "object") {
    throw new Error("config: root must be an object");
  }
  const routes = (raw as { routes?: unknown }).routes;
  if (!routes || typeof routes !== "object") {
    throw new Error("config.routes: must be an object");
  }
  const out: Record<string, Route> = {};
  for (const [key, value] of Object.entries(routes as Record<string, unknown>)) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(key)) {
      throw new Error(`config.routes.${key}: key must be 1-64 chars [A-Za-z0-9_-]`);
    }
    if (!value || typeof value !== "object") {
      throw new Error(`config.routes.${key}: must be an object`);
    }
    const v = value as Record<string, unknown>;
    if (typeof v.secret !== "string" || v.secret.length < MIN_SECRET_LEN) {
      throw new Error(
        `config.routes.${key}.secret: must be a string of at least ${MIN_SECRET_LEN} chars`,
      );
    }
    if (typeof v.discordWebhookUrl !== "string" || !DISCORD_WEBHOOK_RE.test(v.discordWebhookUrl)) {
      throw new Error(`config.routes.${key}.discordWebhookUrl: must be a valid Discord webhook URL`);
    }
    if (v.name !== undefined && typeof v.name !== "string") {
      throw new Error(`config.routes.${key}.name: must be a string when present`);
    }
    out[key] = {
      secret: v.secret,
      discordWebhookUrl: v.discordWebhookUrl,
      ...(typeof v.name === "string" ? { name: v.name } : {}),
    };
  }
  if (Object.keys(out).length === 0) {
    throw new Error("config.routes: at least one route is required");
  }
  return { routes: out };
}

export async function loadConfig(path: string): Promise<Config> {
  const file = Bun.file(path);
  if (!(await file.exists())) {
    throw new Error(`config: file not found at ${path}`);
  }
  let raw: unknown;
  try {
    raw = await file.json();
  } catch (err) {
    throw new Error(`config: invalid JSON at ${path}: ${(err as Error).message}`);
  }
  return validateConfig(raw);
}

export function makeRouteLookup(config: Config): (key: string) => Route | undefined {
  return (key) => config.routes[key];
}
