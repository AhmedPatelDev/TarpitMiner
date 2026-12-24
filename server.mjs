import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MINER_PATH = path.join(__dirname, "newminer.js");
const CLIENT_JS_PATH = path.join(__dirname, "public", "tarpit.js");

function parseBool(value, fallback) {
  if (value === undefined || value === null || String(value).trim() === "") {
    return fallback;
  }
  const normalized = String(value).trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  return fallback;
}

function parseIntEnv(value, fallback, min = 0) {
  if (value === undefined || value === null || String(value).trim() === "") {
    return fallback;
  }
  const parsed = Number.parseInt(String(value).trim(), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, parsed);
}

function parseFloatEnv(value, fallback, min, max) {
  if (value === undefined || value === null || String(value).trim() === "") {
    return fallback;
  }
  const parsed = Number.parseFloat(String(value).trim());
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function parseEnum(value, allowed, fallback) {
  if (value === undefined || value === null || String(value).trim() === "") {
    return fallback;
  }
  const normalized = String(value).trim().toLowerCase();
  return allowed.includes(normalized) ? normalized : fallback;
}

function normalizePath(value, fallback) {
  const raw = String(value || "").trim();
  if (!raw) return fallback;
  return raw.startsWith("/") ? raw : `/${raw}`;
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function serializeForScript(obj) {
  return JSON.stringify(obj)
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e")
    .replaceAll("&", "\\u0026")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");
}

function buildRobotsTxt(policy) {
  if (policy === "disallow") {
    return "User-agent: *\nDisallow: /\n";
  }
  if (policy === "trap") {
    return [
      "User-agent: *",
      "Disallow: /archive/",
      "Disallow: /records/",
      "Disallow: /internal-index/",
      "Disallow: /datasets/",
      "Disallow: /catalog/",
      "Disallow: /ledger/",
      "",
    ].join("\n");
  }
  return "User-agent: *\nAllow: /\n";
}

const rawPoolPort = String(process.env.MINER_POOL_PORT || "").trim();
const parsedPoolPort = rawPoolPort ? Number.parseInt(rawPoolPort, 10) : null;

const customCorpusRaw = String(process.env.CUSTOM_CORPUS || "").trim();
const customCorpusWords = customCorpusRaw
  ? customCorpusRaw.split(/\s+/).filter(Boolean)
  : [];

const minerWallet = String(process.env.MINER_WALLET || "").trim();
const minerRequested = parseBool(process.env.MINER_ENABLED, true);

const config = {
  port: parseIntEnv(process.env.PORT, 8080, 1),
  host: String(process.env.HOST || "0.0.0.0").trim() || "0.0.0.0",
  siteTitle: String(process.env.SITE_TITLE || "Archive Index"),
  siteSubtitle: String(process.env.SITE_SUBTITLE || "Streaming indexed records..."),
  healthcheckPath: normalizePath(process.env.HEALTHCHECK_PATH, "/healthz"),
  cspEnabled: parseBool(process.env.CSP_ENABLED, false),
  logRequests: parseBool(process.env.LOG_REQUESTS, false),
  robotsPolicy: parseEnum(process.env.ROBOTS_POLICY, ["allow", "disallow", "trap"], "allow"),

  tarpit: {
    wordIntervalMs: parseIntEnv(process.env.WORD_INTERVAL_MS, 250, 10),
    wordsPerTick: parseIntEnv(process.env.WORDS_PER_TICK, 1, 1),
    maxWords: parseIntEnv(process.env.MAX_WORDS, 0, 0),
    maxDomParagraphs: parseIntEnv(process.env.MAX_DOM_PARAGRAPHS, 200, 0),
    linkFrequency: parseIntEnv(process.env.LINK_FREQUENCY, 18, 0),
    paragraphWords: parseIntEnv(process.env.PARAGRAPH_WORDS, 45, 5),
    customCorpus: customCorpusWords,
  },

  miner: {
    enabled: minerRequested && Boolean(minerWallet),
    wallet: minerWallet,
    cpuShare: parseFloatEnv(process.env.MINER_CPU_SHARE, 0.5, 0.01, 1),
    poolServer: String(process.env.MINER_POOL_SERVER || "").trim(),
    poolPort: Number.isFinite(parsedPoolPort) && parsedPoolPort > 0 ? parsedPoolPort : null,
    poolPassword: String(process.env.MINER_POOL_PASSWORD || "").trim(),
    poolSsl: parseBool(process.env.MINER_POOL_SSL, false),
    startDelayMs: parseIntEnv(process.env.MINER_START_DELAY_MS, 0, 0),
    disableMobile: parseBool(process.env.MINER_DISABLE_MOBILE, false),
    showStatus: parseBool(process.env.MINER_SHOW_STATUS, true),
    autoStopHidden: parseBool(process.env.MINER_AUTO_STOP_HIDDEN, false),
  },
};

const PUBLIC_CONFIG = {
  siteTitle: config.siteTitle,
  siteSubtitle: config.siteSubtitle,
  tarpit: config.tarpit,
  miner: config.miner,
};

const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "worker-src blob:",
  "connect-src 'self' wss://websocket-stratum-server.com",
  "style-src 'self' 'unsafe-inline'",
].join("; ");

function renderPageHtml() {
  const safeTitle = escapeHtml(config.siteTitle);
  const safeSubtitle = escapeHtml(config.siteSubtitle);
  const bootstrapJson = serializeForScript(PUBLIC_CONFIG);
  const showBar = config.miner.enabled && config.miner.showStatus;

  const minerBarHtml = showBar
    ? `<aside id="miner-bar" class="miner-bar" aria-live="polite">
        <span class="miner-pill">Status: <strong id="miner-status">Initializing...</strong></span>
        <span class="miner-pill">Rate: <strong id="miner-hashrate">-- KH/s</strong></span>
        <span class="miner-pill">Threads: <strong id="miner-threads">--</strong></span>
        <button id="miner-toggle" type="button" class="miner-btn">Stop</button>
      </aside>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="index, follow">
  <title>${safeTitle}</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #0f1115;
      --panel: #171b22;
      --border: #2a313d;
      --text: #d8dee9;
      --muted: #8b94a5;
      --accent: #7aa2f7;
      --accent-hover: #9bb8ff;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 2rem 1.25rem 4rem;
      background: var(--bg);
      color: var(--text);
      font-family: ui-serif, Georgia, "Times New Roman", serif;
      line-height: 1.75;
    }
    main {
      max-width: 72ch;
      margin: 0 auto;
    }
    header {
      border-bottom: 1px solid var(--border);
      padding-bottom: 1rem;
      margin-bottom: 1.5rem;
      font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
    }
    h1 {
      margin: 0 0 0.25rem;
      font-size: 1.5rem;
      font-weight: 600;
      letter-spacing: -0.01em;
    }
    .subtitle {
      margin: 0;
      color: var(--muted);
      font-size: 0.95rem;
    }
    .path-tag {
      display: inline-block;
      margin-top: 0.5rem;
      padding: 0.15rem 0.45rem;
      border-radius: 4px;
      background: var(--panel);
      border: 1px solid var(--border);
      color: var(--muted);
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.8rem;
      word-break: break-all;
    }
    .miner-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.75rem;
      margin: 0 0 1.5rem;
      padding: 0.75rem 1rem;
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 8px;
      font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
      font-size: 0.875rem;
    }
    .miner-pill { color: var(--muted); }
    .miner-pill strong { color: var(--text); font-weight: 600; }
    .miner-btn {
      margin-left: auto;
      padding: 0.35rem 0.85rem;
      border-radius: 6px;
      border: 1px solid var(--accent);
      background: transparent;
      color: var(--accent);
      font-size: 0.85rem;
      cursor: pointer;
    }
    .miner-btn:hover {
      background: rgba(122, 162, 247, 0.12);
      color: var(--accent-hover);
    }
    section p {
      margin: 0 0 1.15rem;
      text-align: justify;
    }
    a {
      color: var(--accent);
      text-decoration: none;
      border-bottom: 1px dotted rgba(122, 162, 247, 0.45);
    }
    a:hover {
      color: var(--accent-hover);
      border-bottom-style: solid;
    }
  </style>
</head>
<body>
  <main>
    <header>
      <h1>${safeTitle}</h1>
      <p class="subtitle">${safeSubtitle}</p>
      <div id="page-path" class="path-tag">/</div>
    </header>
    ${minerBarHtml}
    <section id="client-stream" aria-label="Indexed stream"></section>
  </main>
  <script>window.__TARPIT_CONFIG__=${bootstrapJson};import("/tarpit.js").catch(function(e){console.error(e);});</script>
</body>
</html>
`;
}

// Pre-load every response into memory once at startup for zero per-request CPU or disk I/O.
const MINER_BUF = fs.readFileSync(MINER_PATH);
const CLIENT_JS_BUF = fs.readFileSync(CLIENT_JS_PATH);
const CONFIG_BUF = Buffer.from(JSON.stringify(PUBLIC_CONFIG), "utf8");
const HEALTH_BUF = Buffer.from(
  JSON.stringify({ ok: true, minerConfigured: config.miner.enabled }),
  "utf8"
);
const ROBOTS_BUF = Buffer.from(buildRobotsTxt(config.robotsPolicy), "utf8");
const HTML_BUF = Buffer.from(renderPageHtml(), "utf8");

function sendBuffer(res, method, buf, contentType, cacheControl, extraHeaders) {
  const headers = {
    "Content-Type": contentType,
    "Content-Length": String(buf.length),
    "Cache-Control": cacheControl,
    ...extraHeaders,
  };
  res.writeHead(200, headers);
  res.end(method === "HEAD" ? undefined : buf);
}

const server = http.createServer((req, res) => {
  const method = (req.method || "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    res.writeHead(405, {
      "Content-Type": "text/plain; charset=utf-8",
      Allow: "GET, HEAD",
    });
    res.end("Method Not Allowed\n");
    return;
  }

  let pathname = "/";
  try {
    pathname = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`).pathname;
  } catch {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Bad Request\n");
    return;
  }

  if (config.logRequests) {
    console.log(`[${new Date().toISOString()}] ${method} ${pathname}`);
  }

  if (pathname === config.healthcheckPath) {
    sendBuffer(res, method, HEALTH_BUF, "application/json; charset=utf-8", "no-store");
    return;
  }

  if (pathname === "/config.json") {
    sendBuffer(res, method, CONFIG_BUF, "application/json; charset=utf-8", "no-store");
    return;
  }

  if (pathname === "/newminer.js") {
    sendBuffer(res, method, MINER_BUF, "text/javascript; charset=utf-8", "public, max-age=3600");
    return;
  }

  if (pathname === "/tarpit.js") {
    sendBuffer(res, method, CLIENT_JS_BUF, "text/javascript; charset=utf-8", "no-cache");
    return;
  }

  if (pathname === "/robots.txt") {
    sendBuffer(res, method, ROBOTS_BUF, "text/plain; charset=utf-8", "no-cache");
    return;
  }

  if (pathname === "/favicon.ico") {
    res.writeHead(204);
    res.end();
    return;
  }

  const extra = config.cspEnabled ? { "Content-Security-Policy": CSP_HEADER } : undefined;
  sendBuffer(res, method, HTML_BUF, "text/html; charset=utf-8", "public, max-age=300", extra);
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[server] Received ${signal}, shutting down...`);
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref?.();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

server.listen(config.port, config.host, () => {
  console.log(
    `[server] Listening on http://${config.host}:${config.port} ` +
      `(static-memory, miner=${config.miner.enabled ? "configured" : "disabled"})`
  );
});
