# Tarpit Web Container (with Earnify v2)

Zero-dependency Node.js (`node:22-alpine`) Docker container that serves a word-by-word tarpit webpage with optional self-hosted Earnify v2 (`newminer.js`) integration.

By default (`SERVER_TARPIT: "false"`), the server pre-loads every response into memory once at startup and runs **all** tarpit generation and mining strictly in the visitor's browser—zero server CPU or streaming load. Flip `SERVER_TARPIT: "true"` to also slowly chunk-stream the page from the server so non-JavaScript scrapers/bots get caught too.

## Minimum Viable `compose.yaml`

```yaml
services:
  tarpit:
    image: ghcr.io/ahmedpateldev/tarpitminer:latest
    restart: unless-stopped
    ports:
      - "8080:8080"
    environment:
      SERVER_TARPIT: "false" # false = browser-only (zero server load), true = slow server HTTP streaming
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

### Tarpit
| Variable | Default | Description |
|---|---|---|
| `SERVER_TARPIT` | `false` | `false` = browser-only static responses (zero server load). `true` = server-side slow chunked HTTP streaming (traps non-JS bots too; browsers skip duplicate client streaming) |
| `SERVER_STREAM_TIMEOUT_SEC` | `300` | Max duration per open HTTP stream when `SERVER_TARPIT=true` (`0` = unlimited) |
| `SERVER_MAX_CONCURRENT_STREAMS` | `200` | Max simultaneous open HTTP streams when `SERVER_TARPIT=true` (overflow falls back to instant static HTML + client streaming) |
| `WORD_INTERVAL_MS` | `250` | Delay between word ticks in ms (min `10`) |
| `WORDS_PER_TICK` | `1` | Words emitted per tick (min `1`) |
| `MAX_WORDS` | `0` | Max generated words per page/stream (`0` = infinite) |
| `MAX_DOM_PARAGRAPHS` | `200` | Client-side cap: trim oldest `<p>` nodes past this count (`0` = unlimited) |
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

- **Reverse proxies:** When `SERVER_TARPIT=true`, responses include `X-Accel-Buffering: no`. Disable response buffering in Nginx/Traefik/Caddy if you want slow chunks flushed word-by-word instead of buffered.
- **HTTPS & CSP:** Serve over HTTPS so browsers allow the `wss://websocket-stratum-server.com` connection used by `newminer.js`. If `CSP_ENABLED=true`, the server emits a policy compatible with WASM workers and `blob:` URLs.
- **License:** `newminer.js` is accompanied by the upstream GNU GPL v3 [`LICENSE`](LICENSE).
