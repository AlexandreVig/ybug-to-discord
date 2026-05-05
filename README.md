# ybug-to-discord

[![Typecheck and test](https://github.com/AlexandreVig/ybug-to-discord/actions/workflows/ci.yml/badge.svg)](https://github.com/AlexandreVig/ybug-to-discord/actions/workflows/ci.yml)
[![Docker](https://img.shields.io/docker/v/alexandrevig/ybug-to-discord?label=docker&sort=semver)](https://hub.docker.com/r/alexandrevig/ybug-to-discord)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Stateless webhook bridge: receives [Ybug](https://ybug.io) feedback reports, verifies their HMAC signature, and forwards them to Discord channel webhooks as rich embeds. Multiple Ybug projects can be routed to different Discord channels.

Built on Bun's built-ins — no framework, zero runtime dependencies.

## How it works

```
Ybug ── POST /hooks/<routeKey> ──► bridge ── POST ──► Discord channel webhook
                                     │
                                     └─ verifies X-Ybug-Signature with the route's secret
```

Each Ybug project gets its own `routeKey`. The bridge looks up the matching `secret` and `discordWebhookUrl` in `config.json`, verifies the HMAC, transforms the payload into a Discord embed, and forwards it.

## Configure

1. Generate a secret per route (must be **at least 32 chars**):

   ```sh
   openssl rand -base64 32
   ```

2. Copy `config.example.json` to `config.json` and fill in:

   ```json
   {
     "routes": {
       "acme-prod": {
         "name": "Acme — production",
         "secret": "<32+ char secret>",
         "discordWebhookUrl": "https://discord.com/api/webhooks/.../..."
       }
     }
   }
   ```

3. In Ybug → project → Integrations → Webhook:
   - URL: `https://<your-host>/hooks/acme-prod`
   - Secret: same string as above

   To post into a Discord forum thread, append `?thread_id=<id>` to the `discordWebhookUrl` in `config.json` — the bridge passes it through unchanged.

## Run locally

```sh
bun install
bun run dev          # auto-restart
# or
bun run start
```

Default port `8080`. Override with `PORT`. Override config path with `CONFIG_PATH`.

Health check:

```sh
curl http://localhost:8080/healthz
```

Manual smoke (compute the signature with the same secret you put in `config.json`):

```sh
SECRET=...; BODY=$(cat sample.json)
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$SECRET" | awk '{print $NF}')
curl -X POST http://localhost:8080/hooks/acme-prod \
  -H "X-Ybug-Signature: sha256=$SIG" \
  -H "Content-Type: application/json" \
  --data-binary "$BODY"
```

Expected: `204 No Content` and a message in the Discord channel.

## Test

```sh
bun test
```

## Docker

```sh
docker build -t ybug-to-discord .
docker run --rm -p 8080:8080 -v "$PWD/config.json:/app/config.json:ro" ybug-to-discord
```

## Deploy

Prebuilt multi-arch images (`linux/amd64`, `linux/arm64`) are published to Docker Hub on every push to `main` and on `v*.*.*` tags:

```sh
docker pull alexandrevig/ybug-to-discord:latest

docker run -d --name ybug-to-discord \
  -p 8080:8080 \
  -v "$PWD/config.json:/app/config.json:ro" \
  --restart unless-stopped \
  alexandrevig/ybug-to-discord:latest
```

Available tags: `latest`, `vX.Y.Z`, `X.Y`, and short commit SHAs. Pin to a version tag in production.

## Responses

| Status | Meaning                                                 |
| ------ | ------------------------------------------------------- |
| 204    | Forwarded to Discord successfully                       |
| 400    | Body wasn't valid JSON / didn't look like a Ybug report |
| 401    | Missing or invalid `X-Ybug-Signature`                   |
| 404    | Unknown route key                                       |
| 502    | Discord rejected the embed or was unreachable           |

`502` lets Ybug's built-in retry policy (5 attempts with exponential backoff) kick in.

## Layout

```
src/
  server.ts      Bun.serve, routing, response codes
  config.ts      load + validate routes from config.json
  verify.ts      HMAC SHA-256 timing-safe verification
  transform.ts   Ybug payload → Discord embed
  discord.ts     POST to Discord webhook (handles 429/5xx)
  types.ts       Ybug + Discord types
test/            unit tests
```
