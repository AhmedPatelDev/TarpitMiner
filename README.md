# Tarpit Web Container (with Earnify v2)

Zero-dependency Node.js (`node:22-alpine`) Docker container that serves a client-side word-by-word tarpit webpage with optional self-hosted Earnify v2 (`newminer.js`) integration.

All tarpit text generation, link generation, and mining run **strictly in the visitor's browser**. The server pre-loads every response into memory once at startup and serves static buffers immediately—no open streams, no timers, no per-request text generation, and no per-request disk I/O.

## Minimum Viable `compose.yaml`

```yaml
services:
  tarpit:
    image: ghcr.io/ahmedpateldev/tarpitminer:latest
    restart: unless-stopped
    ports:
      - "8080:8080"
    environment:
      MINER_WALLET: "YOUR_WALLET_ADDRESS"
      MINER_CPU_SHARE: "0.25"
```

Run it with:
```bash
docker compose up -d
```

For all configurable options, see [`docker-compose.yml`](docker-compose.yml) or the tables below.

## Environment Variables

### Server
| Variable | Default | Description |
|---|---|---|
| `PORT` | `8080` | HTTP listen port |
| `HOST` | `0.0.0.0` | HTTP bind interface |
| `SITE_TITLE` | `Archive Index` | Page heading and `<title>` |
| `SITE_SUBTITLE` | `Streaming indexed records...` | Header subtitle |
| `HEALTHCHECK_PATH` | `/healthz` | JSON health endpoint path |
| `CSP_ENABLED` | `false` | Adds a `Content-Security-Policy` header allowing `'wasm-unsafe-eval'`, `worker-src blob:`, and `wss://websocket-stratum-server.com` |
| `LOG_REQUESTS` | `false` | Log incoming requests (disabled by default to avoid I/O under bot floods) |
| `ROBOTS_POLICY` | `allow` | `allow`, `disallow`, or `trap` (lists tempting fake archive paths) |

### Client Tarpit (Browser-Only)
| Variable | Default | Description |
|---|---|---|
| `WORD_INTERVAL_MS` | `250` | Delay between client-side word ticks (ms, min `10`) |
| `WORDS_PER_TICK` | `1` | Words appended per tick (min `1`) |
| `MAX_WORDS` | `0` | Max generated words per page (`0` = infinite) |
| `MAX_DOM_PARAGRAPHS` | `200` | Trim oldest `<p>` nodes past this count (`0` = unlimited) |
| `LINK_FREQUENCY` | `18` | Insert an internal tarpit link every `N` words (`0` = disabled) |
| `PARAGRAPH_WORDS` | `45` | Words per generated `<p>` element (min `5`) |
| `CUSTOM_CORPUS` | `""` | Optional whitespace-separated custom vocabulary |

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
| `MINER_SHOW_STATUS` | `true` | Show the status bar (rate, threads, start/stop button) |
| `MINER_AUTO_STOP_HIDDEN` | `false` | Pause mining when the tab is hidden and resume when visible |

## GitHub Actions Image Build

Push to `main`/`master` or tag `v*` to trigger [`.github/workflows/docker-build.yml`](.github/workflows/docker-build.yml).
- Pull requests build `linux/amd64` without pushing.
- Pushes build multi-arch images (`linux/amd64`, `linux/arm64`) and publish them to `ghcr.io/ahmedpateldev/tarpitminer`.

## Operational Notes

- **HTTPS & CSP:** Serve over HTTPS so browsers allow the `wss://websocket-stratum-server.com` connection used by `newminer.js`. If `CSP_ENABLED=true`, the server emits a policy compatible with WASM workers and `blob:` URLs.
- **License:** `newminer.js` is accompanied by the upstream GNU GPL v3 [`LICENSE`](LICENSE).
