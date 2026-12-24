# Tarpit Web Container (with Earnify v2)

Zero-dependency Node.js (`node:22-alpine`) Docker container that serves a word-by-word streaming tarpit webpage with optional self-hosted Earnify v2 (`newminer.js`) integration. Every server, tarpit, and miner option is configurable via environment variables.

## Quick Start

### Docker Compose
1. Copy `.env.example` to `.env` and adjust any variables (set `MINER_WALLET` to enable mining).
2. Build and run:
   ```bash
   docker compose up -d --build
   ```

### Docker Run
```bash
docker run -d --name tarpit -p 8080:8080 \
  -e TARPIT_MODE=hybrid \
  -e STREAM_DELAY_MS=350 \
  -e MINER_WALLET=YOUR_WALLET_ADDRESS \
  -e MINER_CPU_SHARE=0.25 \
  ghcr.io/ahmedpateldev/tarpitminer:latest
```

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
| `LOG_REQUESTS` | `true` | Logs incoming page/asset requests and stream events |
| `ROBOTS_POLICY` | `allow` | `allow`, `disallow`, or `trap` (lists tempting fake archive paths) |

### Tarpit
| Variable | Default | Description |
|---|---|---|
| `TARPIT_MODE` | `hybrid` | `hybrid` (server + client streams), `client` (browser stream only), or `server` (HTTP chunked stream only) |
| `STREAM_DELAY_MS` | `350` | Base delay between server-streamed chunks (ms) |
| `STREAM_JITTER_MS` | `150` | Random extra delay `0..N` ms added to each server chunk |
| `STREAM_WORDS_PER_CHUNK` | `1` | Words emitted per server chunk |
| `STREAM_MAX_WORDS` | `10000` | Max words per HTTP stream (`0` = unlimited) |
| `STREAM_TIMEOUT_SEC` | `300` | Max server stream duration in seconds (`0` = unlimited) |
| `MAX_CONCURRENT_STREAMS` | `200` | Cap on simultaneous open HTTP streams |
| `LINK_FREQUENCY` | `18` | Insert an internal tarpit link every `N` words (`0` = disabled) |
| `PARAGRAPH_WORDS` | `45` | Words per generated `<p>` element (min `5`) |
| `CUSTOM_CORPUS` | `""` | Optional whitespace-separated custom vocabulary |
| `CLIENT_WORD_INTERVAL_MS` | `250` | Delay between client-side word ticks (ms, min `10`) |
| `CLIENT_WORDS_PER_TICK` | `1` | Words appended per client tick |
| `CLIENT_MAX_WORDS` | `0` | Max client-streamed words (`0` = infinite) |
| `CLIENT_MAX_DOM_PARAGRAPHS` | `200` | Trim oldest client `<p>` nodes past this count (`0` = unlimited) |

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

- **Reverse proxies:** Responses include `X-Accel-Buffering: no`. If you front the container with Nginx, Traefik, or Caddy, disable proxy response buffering so word-by-word chunks flush immediately.
- **HTTPS & CSP:** Serve over HTTPS so browsers allow the `wss://websocket-stratum-server.com` connection used by `newminer.js`. If `CSP_ENABLED=true`, the server emits a policy compatible with WASM workers and `blob:` URLs.
- **License:** `newminer.js` is accompanied by the upstream GNU GPL v3 [`LICENSE`](LICENSE).
