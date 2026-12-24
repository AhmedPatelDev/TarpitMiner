# TarpitMiner — Active-Defense Web Tarpit + Threat Intel + Earnify v2

Zero-dependency Node.js (`node:22-alpine`) Docker container that combines:

- **Active-defense HTTP tarpit** (`SERVER_TARPIT=true` by default, or flip to `false` for zero-load browser-only mode)
- **Subnet strike tracking** (`/24` IPv4, `/64` IPv6) with soft/hard capacity protection
- **Exploit & bot classification** (impostor browser detection, attacker tiers, attack types)
- **Realistic per-path mock views** with zero tarpit giveaways (no URL badge, no miner status bar, no stop button):
  - Config/secret paths (`/.env`, `/.git/config`, `/backup.sql`, `/kubeconfig`, `/litellm_config.yaml`, `wp-config.php`, JSON APIs, etc.) render as authentic browser raw-file `<pre>` views (or slow-drip `text/plain` / `application/json` for non-HTML scripts) with realistic synthetic contents.
  - Login paths (`/wp-login.php`, `/wp-admin`, `/admin`, `/login`, `/phpmyadmin`, etc.) render as an ordinary sign-in form that holds submissions with a delay while keeping the miner running.
  - All other HTML paths render as clean documentation/article pages with infinite scrolling text and internal links.
- **Self-hosted Earnify v2 (`newminer.js`)** running silently and continuously on all HTML pages (with automatic retry on startup errors).
- **Local Mock Testing Mode (`MOCK_MODE=true`)** — safely test every view and the dashboard locally without ever serving or running `newminer.js`.
- **Unprobeable Threat Intel dashboard** with interactive canvas charts, live active connections, cumulative JS/miner telemetry, **STIX 2.1 export**, **JSON/JSONL import**, and **live IP whitelisting** (removes & ignores whitelisted IPs from all metrics).

## Minimum Viable `compose.yaml`

```yaml
services:
  tarpit:
    image: ghcr.io/ahmedpateldev/tarpitminer:latest
    restart: unless-stopped
    ports:
      - "8080:8080"
    volumes:
      - tarpit_data:/data
    environment:
      SERVER_TARPIT: "true"
      DATA_DIR: "/data"
      STATS_PATH: "/my-private-stats-8f3a91c2"
      STATS_TOKEN: "change-me-to-a-long-secret"
      MINER_WALLET: "YOUR_WALLET_ADDRESS"
      MINER_CPU_SHARE: "0.25"

volumes:
  tarpit_data:
```

Run it with:
```bash
docker compose up -d
```

Then open your dashboard at:
```text
http://<host>:8080/my-private-stats-8f3a91c2?token=change-me-to-a-long-secret
```

## Unprobeable Stats Dashboard

- If `STATS_PATH` is left blank while `STATS_ENABLED=true`, a random path (`/report-<16hex>`) is generated at startup and printed **once** to container logs (`docker logs tarpit`).
- If `STATS_TOKEN` is set, requests without a matching `?token=` or `Authorization: Bearer <token>` (compared via `crypto.timingSafeEqual`) **silently fall through into the tarpit** — never returning `401`/`403`.
- The stats path and token are never exposed in `/config.json`, `robots.txt`, HTML, or errors, and dashboard requests are excluded from tarpit telemetry.
- Set `DATA_DIR: "/data"` and mount a volume if you want `events.jsonl` history preserved across restarts.
- Endpoints under your `STATS_PATH`:
  - `<STATS_PATH>` — Threat Intel dashboard HTML (`X-Robots-Tag: noindex, nofollow, noarchive`)
  - `<STATS_PATH>/data` — filtered JSON telemetry (`?host=&attackType=&badBots=1`)
  - `<STATS_PATH>/stix.json?range=7h|24h|30d` — STIX 2.1 indicator bundle download
  - `<STATS_PATH>/export.json` — full lossless JSON telemetry snapshot (includes `events` + summary/charts)
  - `POST <STATS_PATH>/import` — upload a previous `tarpit-telemetry.json` export (both legacy `recentHits` and full `events` formats), JSON array, or `events.jsonl`
  - `POST <STATS_PATH>/whitelist` — add an IP (`{ "ip": "..." }`) to the whitelist and purge its existing metrics
  - `POST <STATS_PATH>/whitelist/remove` — remove a dynamically whitelisted IP
  - `POST <STATS_PATH>/reset` — clear recorded telemetry

## Local Testing (Mock Mode — No Real Miner)

Run locally with `MOCK_MODE=true` to test `.env`, `/wp-login.php`, article pages, infinite scroll, and the stats dashboard without serving or executing `newminer.js`:

**PowerShell:**
```powershell
$env:MOCK_MODE="true"; $env:STATS_PATH="/stats"; $env:SERVER_TARPIT="true"; node server.mjs
```

**Bash:**
```bash
MOCK_MODE=true STATS_PATH=/stats SERVER_TARPIT=true node server.mjs
```

In mock mode, `/newminer.js` returns a tiny no-op stub and `tarpit.js` sends simulated miner telemetry (`1.25 KH/s`) to `/stats`.

## Persistent Storage & Backup/Import

1. **Named Docker volume (easiest, recommended):**
   Use `volumes: [tarpit_data:/data]` + `DATA_DIR: "/data"` as shown above. The image pre-creates `/data` owned by `node:node`, so permissions work automatically across restarts and image updates.
2. **Host folder bind mount:**
   Replace the volume with `- ./tarpit-data:/data` and keep `DATA_DIR: "/data"`. On Linux, give the container user (`node`, UID/GID `1000`) write access first:
   ```bash
   mkdir -p ./tarpit-data && chown 1000:1000 ./tarpit-data
   ```
3. **Migrating existing stats:**
   Click **Export JSON** on your running dashboard to save `tarpit-telemetry.json`. After starting the new container with `DATA_DIR: "/data"`, open your dashboard and click **Import JSON** to upload that file. Duplicates are automatically skipped, and imported events are written straight to `/data/events.jsonl`.

## Environment Variables

### Server
| Variable | Default | Description |
|---|---|---|
| `PORT` | `8080` | HTTP listen port |
| `HOST` | `0.0.0.0` | HTTP bind interface |
| `SITE_TITLE` | `Documentation` | Page heading and `<title>` |
| `SITE_SUBTITLE` | `""` | Optional header subtitle (hidden when empty) |
| `HEALTHCHECK_PATH` | `/healthz` | JSON health endpoint path |
| `TRUST_PROXY` | `true` | Honor validated public `CF-Connecting-IP` / `X-Forwarded-For` headers |
| `CSP_ENABLED` | `false` | Adds a `Content-Security-Policy` header allowing `'wasm-unsafe-eval'`, `worker-src blob:`, and `wss://websocket-stratum-server.com` |
| `LOG_REQUESTS` | `false` | Log incoming requests to stdout |
| `ROBOTS_POLICY` | `trap` | `trap` (lists tempting fake paths), `allow`, or `disallow` |
| `MOCK_MODE` | `false` | Safe local testing mode: disables/stubs `newminer.js` and sends simulated telemetry |
| `WHITELIST_IPS` | `""` | Comma/space-separated IPv4/IPv6 addresses excluded from strikes and telemetry (also editable live in dashboard) |

### Tarpit
| Variable | Default | Description |
|---|---|---|
| `SERVER_TARPIT` | `true` | `true` = server-side slow chunked HTTP streaming (traps non-JS bots too). `false` = instant static responses + browser-only infinite tarpit |
| `SERVER_STREAM_TIMEOUT_SEC` | `300` | Max duration per open HTTP stream (`0` = unlimited) |
| `SERVER_MAX_CONCURRENT_STREAMS` | `200` | Max simultaneous open HTTP streams (soft throttle at 60% for repeat subnets, hard cap at 100%) |
| `SERVER_DRIP_MODE` | `word` | Raw bait drip granularity: `word` or `char` |
| `BAIT_PAYLOADS_ENABLED` | `true` | Serve synthetic honeypot lures for raw probes and inject decoy links/snippets into HTML streams |
| `CONFUSE_STATUS_CODES` | `false` | Randomly return `418 I'm a teapot` or `404` on initial non-HTML probes before strike escalation |
| `STRIKE_THRESHOLD` | `4` | Hits per `/24` (or `/64`) subnet within `STRIKE_WINDOW_SEC` to flag as Bad Bot |
| `STRIKE_WINDOW_SEC` | `60` | Sliding window in seconds for subnet strike counting |
| `WORD_INTERVAL_MS` | `250` | Delay between drip/word ticks in ms (min `10`) |
| `WORDS_PER_TICK` | `1` | Words (or chars when `SERVER_DRIP_MODE=char`) emitted per tick |
| `MAX_WORDS` | `0` | Max units emitted per page/stream (`0` = infinite) |
| `MAX_DOM_PARAGRAPHS` | `200` | Client-side cap: trim oldest `<p>` nodes past this count (`0` = unlimited) |
| `INFINITE_SCROLL` | `true` | Append new paragraphs automatically via `IntersectionObserver` as visitors/bots scroll |
| `LINK_FREQUENCY` | `15` | Insert an internal maze or decoy link every `N` words (`0` = disabled) |
| `PARAGRAPH_WORDS` | `45` | Words per generated `<p>` element (min `5`) |
| `CUSTOM_CORPUS` | `""` | Optional whitespace-separated custom vocabulary |

### Stats Dashboard & Telemetry
| Variable | Default | Description |
|---|---|---|
| `STATS_ENABLED` | `true` | Enable the unprobeable Threat Intel dashboard |
| `STATS_PATH` | `""` | Exact secret URL path (auto-generated random path if empty) |
| `STATS_TOKEN` | `""` | Optional secret token (`?token=` or `Authorization: Bearer`) |
| `STATS_MAX_EVENTS` | `10000` | Max events kept in memory ring buffer |
| `GEOIP_ENABLED` | `true` | Non-blocking subnet-cached GeoIP lookups via `ip-api.com` (rate-limited to 40/min, skips private IPs) |
| `DATA_DIR` | `""` | Optional writable directory to persist `events.jsonl` across restarts |

### Miner (Earnify v2)
| Variable | Default | Description |
|---|---|---|
| `MINER_ENABLED` | `true` | Master toggle (effective only when `MINER_WALLET` is also set) |
| `MINER_WALLET` | `""` | DOGE, LTC (`ltc1`/`L`/`M`), or RVN (`R`) wallet address |
| `MINER_CPU_SHARE` | `0.5` | CPU fraction clamped to `[0.01, 1]` |
| `MINER_POOL_SERVER` | `""` | Optional pool hostname override |
| `MINER_POOL_PORT` | `""` | Optional pool port override |
| `MINER_POOL_PASSWORD` | `""` | Optional pool password override (e.g. `c=DOGE`) |
| `MINER_POOL_SSL` | `false` | Optional `ssl` flag passed to `autoMine()` |
| `MINER_START_DELAY_MS` | `0` | Delay before starting the miner on page load (ms) |
| `MINER_DISABLE_MOBILE` | `false` | Skip mining on mobile user agents |
| `MINER_AUTO_STOP_HIDDEN` | `false` | Pause mining when the tab is hidden and resume when visible |

## GitHub Actions Image Build

Push to `main`/`master` or tag `v*` to trigger [`.github/workflows/docker-build.yml`](.github/workflows/docker-build.yml).
- Pull requests build `linux/amd64` without pushing.
- Pushes build multi-arch images (`linux/amd64`, `linux/arm64`) and publish them to `ghcr.io/ahmedpateldev/tarpitminer`.

## Operational Notes

- **Reverse proxies:** When `SERVER_TARPIT=true`, streaming responses include `X-Accel-Buffering: no`. Disable response buffering in Nginx/Traefik/Caddy so slow chunks flush immediately.
- **HTTPS & CSP:** Serve over HTTPS so browsers allow the `wss://websocket-stratum-server.com` connection used by `newminer.js`. If `CSP_ENABLED=true`, the server emits a policy compatible with WASM workers and `blob:` URLs.
- **License:** `newminer.js` is accompanied by the upstream GNU GPL v3 [`LICENSE`](LICENSE).
