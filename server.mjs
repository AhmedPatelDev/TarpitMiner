import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  extractClientIp,
  computeSubnet,
  classifyRequest,
  createStrikeTracker,
} from "./lib/classifier.mjs";
import {
  DEFAULT_CORPUS,
  buildSitemapXml,
  createHtmlStreamGenerator,
  createRawDripGenerator,
} from "./lib/payloads.mjs";
import { createTelemetry } from "./lib/telemetry.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MINER_PATH = path.join(__dirname, "newminer.js");
const CLIENT_JS_PATH = path.join(__dirname, "public", "tarpit.js");
const DASHBOARD_HTML_PATH = path.join(__dirname, "public", "dashboard.html");
const DASHBOARD_JS_PATH = path.join(__dirname, "public", "dashboard.js");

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

function normalizePath(value, fallback, stripTrailing = false) {
  let raw = String(value || "").trim();
  if (!raw) return fallback;
  raw = `/${raw.replace(/^\/+/, "")}`;
  if (stripTrailing && raw.length > 1) {
    raw = raw.replace(/\/+$/, "");
  }
  return raw;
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

function getRequestOrigin(req) {
  const host = String(req.headers.host || "localhost").trim() || "localhost";
  const forwardedProto = config.trustProxy
    ? String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase()
    : "";
  const proto = forwardedProto === "https" || forwardedProto === "http" ? forwardedProto : "http";
  return `${proto}://${host}`;
}

function buildRobotsTxt(policy, origin = "") {
  if (policy === "disallow") {
    return "User-agent: *\nDisallow: /\n";
  }
  const sitemapLine = origin ? `Sitemap: ${origin}/sitemap.xml` : "";
  if (policy === "trap") {
    return [
      "User-agent: *",
      "Disallow: /archive/",
      "Disallow: /records/",
      "Disallow: /internal-index/",
      "Disallow: /datasets/",
      "Disallow: /catalog/",
      "Disallow: /ledger/",
      "Disallow: /.env",
      "Disallow: /backup.sql",
      "Disallow: /wp-admin/",
      ...(sitemapLine ? ["", sitemapLine] : []),
      "",
    ].join("\n");
  }
  return ["User-agent: *", "Allow: /", ...(sitemapLine ? ["", sitemapLine] : []), ""].join("\n");
}

function timingSafeMatch(a, b) {
  const bufA = Buffer.from(String(a || ""), "utf8");
  const bufB = Buffer.from(String(b || ""), "utf8");
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

const rawPoolPort = String(process.env.MINER_POOL_PORT || "").trim();
const parsedPoolPort = rawPoolPort ? Number.parseInt(rawPoolPort, 10) : null;

const customCorpusRaw = String(process.env.CUSTOM_CORPUS || "").trim();
const customCorpusWords = customCorpusRaw
  ? customCorpusRaw.split(/\s+/).filter(Boolean)
  : [];

const minerWallet = String(process.env.MINER_WALLET || "").trim();
const minerRequested = parseBool(process.env.MINER_ENABLED, true);

const statsEnabled = parseBool(process.env.STATS_ENABLED, true);
const rawStatsPath = String(process.env.STATS_PATH || "").trim();
const statsBasePath = statsEnabled
  ? rawStatsPath
    ? normalizePath(rawStatsPath, "", true)
    : `/report-${crypto.randomBytes(8).toString("hex")}`
  : "";
const statsToken = String(process.env.STATS_TOKEN || "").trim();
const statsTokenBuf = Buffer.from(statsToken, "utf8");

const config = {
  port: parseIntEnv(process.env.PORT, 8080, 1),
  host: String(process.env.HOST || "0.0.0.0").trim() || "0.0.0.0",
  siteTitle: String(process.env.SITE_TITLE || "Archive Index"),
  siteSubtitle: String(process.env.SITE_SUBTITLE || "Streaming indexed records..."),
  healthcheckPath: normalizePath(process.env.HEALTHCHECK_PATH, "/healthz"),
  trustProxy: parseBool(process.env.TRUST_PROXY, true),
  cspEnabled: parseBool(process.env.CSP_ENABLED, false),
  logRequests: parseBool(process.env.LOG_REQUESTS, false),
  robotsPolicy: parseEnum(process.env.ROBOTS_POLICY, ["allow", "disallow", "trap"], "trap"),

  tarpit: {
    serverTarpit: parseBool(process.env.SERVER_TARPIT, true),
    serverStreamTimeoutSec: parseIntEnv(process.env.SERVER_STREAM_TIMEOUT_SEC, 300, 0),
    serverMaxConcurrentStreams: parseIntEnv(process.env.SERVER_MAX_CONCURRENT_STREAMS, 200, 1),
    serverDripMode: parseEnum(process.env.SERVER_DRIP_MODE, ["word", "char"], "word"),
    baitPayloadsEnabled: parseBool(process.env.BAIT_PAYLOADS_ENABLED, true),
    confuseStatusCodes: parseBool(process.env.CONFUSE_STATUS_CODES, false),
    strikeThreshold: parseIntEnv(process.env.STRIKE_THRESHOLD, 4, 1),
    strikeWindowSec: parseIntEnv(process.env.STRIKE_WINDOW_SEC, 60, 1),
    wordIntervalMs: parseIntEnv(process.env.WORD_INTERVAL_MS, 250, 10),
    wordsPerTick: parseIntEnv(process.env.WORDS_PER_TICK, 1, 1),
    maxWords: parseIntEnv(process.env.MAX_WORDS, 0, 0),
    maxDomParagraphs: parseIntEnv(process.env.MAX_DOM_PARAGRAPHS, 200, 0),
    infiniteScroll: parseBool(process.env.INFINITE_SCROLL, true),
    linkFrequency: parseIntEnv(process.env.LINK_FREQUENCY, 15, 0),
    paragraphWords: parseIntEnv(process.env.PARAGRAPH_WORDS, 45, 5),
    customCorpus: customCorpusWords,
  },

  stats: {
    enabled: statsEnabled,
    basePath: statsBasePath,
    hasToken: Boolean(statsToken),
    maxEvents: parseIntEnv(process.env.STATS_MAX_EVENTS, 10000, 100),
    geoipEnabled: parseBool(process.env.GEOIP_ENABLED, true),
    dataDir: String(process.env.DATA_DIR || "").trim(),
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

// Public config NEVER exposes stats path, stats token, or internal telemetry settings.
const PUBLIC_CONFIG = {
  siteTitle: config.siteTitle,
  siteSubtitle: config.siteSubtitle,
  tarpit: {
    serverTarpit: config.tarpit.serverTarpit,
    baitPayloadsEnabled: config.tarpit.baitPayloadsEnabled,
    wordIntervalMs: config.tarpit.wordIntervalMs,
    wordsPerTick: config.tarpit.wordsPerTick,
    maxWords: config.tarpit.maxWords,
    maxDomParagraphs: config.tarpit.maxDomParagraphs,
    infiniteScroll: config.tarpit.infiniteScroll,
    linkFrequency: config.tarpit.linkFrequency,
    paragraphWords: config.tarpit.paragraphWords,
    customCorpus: config.tarpit.customCorpus,
  },
  miner: config.miner,
};

const ACTIVE_CORPUS = customCorpusWords.length > 0 ? customCorpusWords : DEFAULT_CORPUS;

const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "worker-src blob:",
  "connect-src 'self' wss://websocket-stratum-server.com",
  "style-src 'self' 'unsafe-inline'",
].join("; ");

const strikeTracker = createStrikeTracker(
  config.tarpit.strikeWindowSec,
  config.tarpit.strikeThreshold
);

const telemetry = createTelemetry({
  maxEvents: config.stats.maxEvents,
  geoipEnabled: config.stats.geoipEnabled,
  dataDir: config.stats.dataDir,
  maxConcurrentStreams: config.tarpit.serverMaxConcurrentStreams,
  serverTarpit: config.tarpit.serverTarpit,
  getFlaggedSubnets: () => strikeTracker.getFlaggedCount(),
});

function renderPageHead(serverStreamActive) {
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
    .bait-snippet {
      margin: 0 0 1.25rem;
      padding: 0.75rem 1rem;
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 6px;
      color: var(--muted);
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.8rem;
      line-height: 1.5;
      overflow-x: auto;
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
    #scroll-sentinel {
      height: 1px;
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
    <script>window.__TARPIT_CONFIG__=${bootstrapJson};import("/tarpit.js").catch(function(e){console.error(e);});</script>
    <section id="tarpit-stream" data-server-stream="${serverStreamActive ? "true" : "false"}" aria-label="Indexed stream">
`;
}

const PAGE_TAIL = "    </section>\n    <div id=\"scroll-sentinel\" aria-hidden=\"true\"></div>\n  </main>\n</body>\n</html>\n";

// Pre-load static assets into memory once at startup.
const MINER_BUF = fs.readFileSync(MINER_PATH);
const CLIENT_JS_BUF = fs.readFileSync(CLIENT_JS_PATH);
const DASHBOARD_HTML_RAW = fs.readFileSync(DASHBOARD_HTML_PATH, "utf8");
const DASHBOARD_HTML_BUF = Buffer.from(
  DASHBOARD_HTML_RAW.replaceAll("__STATS_BASE_PATH__", escapeHtml(statsBasePath)),
  "utf8"
);
const DASHBOARD_JS_BUF = fs.readFileSync(DASHBOARD_JS_PATH);
const CONFIG_BUF = Buffer.from(JSON.stringify(PUBLIC_CONFIG), "utf8");
const HTML_BUF = Buffer.from(`${renderPageHead(false)}${PAGE_TAIL}`, "utf8");
const STREAM_HEAD_BUF = Buffer.from(renderPageHead(true), "utf8");

const TEAPOT_BUF = Buffer.from(
  "<!DOCTYPE html><html><head><title>418 I'm a teapot</title></head><body><h1>418 I'm a teapot</h1><p>The HTCPCP server refuses the attempt to brew coffee with a teapot.</p></body></html>\n",
  "utf8"
);
const NOT_FOUND_BUF = Buffer.from(
  "<!DOCTYPE html><html><head><title>404 Not Found</title></head><body><h1>404 Not Found</h1><p>The requested URL was not found on this server.</p></body></html>\n",
  "utf8"
);

const streamAborters = new Set();

function sendBuffer(res, method, buf, contentType, cacheControl, extraHeaders, statusCode = 200) {
  const headers = {
    "Content-Type": contentType,
    "Content-Length": String(buf.length),
    "Cache-Control": cacheControl,
    ...extraHeaders,
  };
  res.writeHead(statusCode, headers);
  res.end(method === "HEAD" ? undefined : buf);
}

function isAuthorizedForStats(req, parsedUrl) {
  if (!config.stats.hasToken) return true;
  const queryToken = parsedUrl.searchParams.get("token") || "";
  if (queryToken && timingSafeMatch(queryToken, statsToken)) return true;
  const auth = String(req.headers.authorization || "");
  if (auth.startsWith("Bearer ")) {
    const bearer = auth.slice(7).trim();
    if (bearer && Buffer.byteLength(bearer, "utf8") === statsTokenBuf.length) {
      return timingSafeMatch(bearer, statsToken);
    }
  }
  return false;
}

function handleStatsRoute(req, res, method, parsedUrl) {
  if (!config.stats.enabled || !statsBasePath) return false;
  const pathname = parsedUrl.pathname;
  const isStatsPath =
    pathname === statsBasePath ||
    pathname === `${statsBasePath}/` ||
    pathname === `${statsBasePath}/app.js` ||
    pathname === `${statsBasePath}/data` ||
    pathname === `${statsBasePath}/stix.json` ||
    pathname === `${statsBasePath}/export.json` ||
    pathname === `${statsBasePath}/import` ||
    pathname === `${statsBasePath}/reset`;

  if (!isStatsPath) return false;

  // Fail silently into the tarpit if token is missing or wrong so the endpoint is not probeable.
  if (!isAuthorizedForStats(req, parsedUrl)) return false;

  const noIndexHeaders = {
    "X-Robots-Tag": "noindex, nofollow, noarchive",
  };

  if ((pathname === statsBasePath || pathname === `${statsBasePath}/`) && (method === "GET" || method === "HEAD")) {
    sendBuffer(res, method, DASHBOARD_HTML_BUF, "text/html; charset=utf-8", "no-store", noIndexHeaders);
    return true;
  }

  if (pathname === `${statsBasePath}/app.js` && (method === "GET" || method === "HEAD")) {
    sendBuffer(res, method, DASHBOARD_JS_BUF, "text/javascript; charset=utf-8", "no-store", noIndexHeaders);
    return true;
  }

  if (pathname === `${statsBasePath}/data` && (method === "GET" || method === "HEAD")) {
    const data = telemetry.getDashboardData({
      host: parsedUrl.searchParams.get("host") || "",
      attackType: parsedUrl.searchParams.get("attackType") || "",
      badBotsOnly: parsedUrl.searchParams.get("badBots") === "1",
    });
    const body = Buffer.from(JSON.stringify(data), "utf8");
    sendBuffer(res, method, body, "application/json; charset=utf-8", "no-store", noIndexHeaders);
    return true;
  }

  if (pathname === `${statsBasePath}/stix.json` && (method === "GET" || method === "HEAD")) {
    const range = parsedUrl.searchParams.get("range") || "24h";
    const bundle = telemetry.buildStixBundle(range);
    const body = Buffer.from(JSON.stringify(bundle, null, 2), "utf8");
    sendBuffer(res, method, body, "application/stix+json; charset=utf-8", "no-store", {
      ...noIndexHeaders,
      "Content-Disposition": `attachment; filename="tarpit-stix-${range}.json"`,
    });
    return true;
  }

  if (pathname === `${statsBasePath}/export.json` && (method === "GET" || method === "HEAD")) {
    const data = telemetry.exportAllData();
    const body = Buffer.from(JSON.stringify(data, null, 2), "utf8");
    sendBuffer(res, method, body, "application/json; charset=utf-8", "no-store", {
      ...noIndexHeaders,
      "Content-Disposition": 'attachment; filename="tarpit-telemetry.json"',
    });
    return true;
  }

  if (pathname === `${statsBasePath}/import` && method === "POST") {
    const MAX_IMPORT_BYTES = 20 * 1024 * 1024;
    const chunks = [];
    let totalBytes = 0;
    let aborted = false;

    req.on("data", (chunk) => {
      if (aborted) return;
      totalBytes += chunk.length;
      if (totalBytes > MAX_IMPORT_BYTES) {
        aborted = true;
        const body = Buffer.from(JSON.stringify({ ok: false, error: "Import payload exceeds 20 MB limit" }), "utf8");
        sendBuffer(res, "GET", body, "application/json; charset=utf-8", "no-store", noIndexHeaders, 413);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (aborted) return;
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        const result = telemetry.importEvents(raw);
        const body = Buffer.from(JSON.stringify({ ok: true, ...result }), "utf8");
        sendBuffer(res, "GET", body, "application/json; charset=utf-8", "no-store", noIndexHeaders, 200);
      } catch (err) {
        const body = Buffer.from(
          JSON.stringify({ ok: false, error: err?.message || "Invalid import file" }),
          "utf8"
        );
        sendBuffer(res, "GET", body, "application/json; charset=utf-8", "no-store", noIndexHeaders, 400);
      }
    });

    req.on("error", () => {
      if (!aborted && !res.headersSent) {
        res.writeHead(400, { "Content-Type": "application/json; charset=utf-8", ...noIndexHeaders });
        res.end(JSON.stringify({ ok: false, error: "Upload interrupted" }));
      }
    });
    return true;
  }

  if (pathname === `${statsBasePath}/reset` && method === "POST") {
    telemetry.reset();
    const body = Buffer.from(JSON.stringify({ ok: true }), "utf8");
    sendBuffer(res, "GET", body, "application/json; charset=utf-8", "no-store", noIndexHeaders);
    return true;
  }

  return false;
}

function handleBrowserBeacon(req, res) {
  let raw = "";
  let tooLarge = false;
  req.on("data", (chunk) => {
    raw += chunk.toString("utf8");
    if (raw.length > 2048) {
      tooLarge = true;
      req.destroy();
    }
  });
  req.on("end", () => {
    if (tooLarge) return;
    try {
      const data = JSON.parse(raw || "{}");
      const ip = extractClientIp(req, config.trustProxy);
      const subnet = computeSubnet(ip);
      telemetry.recordBrowserBeacon(data, ip, subnet);
    } catch {
      // Ignore malformed beacons cleanly.
    }
    res.writeHead(204, { "Cache-Control": "no-store" });
    res.end();
  });
  req.on("error", () => {
    if (!res.headersSent) {
      res.writeHead(204);
      res.end();
    }
  });
}

const server = http.createServer((req, res) => {
  const method = (req.method || "GET").toUpperCase();

  let parsedUrl;
  try {
    const safeReqUrl = String(req.url || "/").replace(/^\/+/, "/");
    parsedUrl = new URL(safeReqUrl, `http://${req.headers.host || "localhost"}`);
  } catch {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Bad Request\n");
    return;
  }

  const pathname = parsedUrl.pathname;

  // Browser telemetry heartbeat
  if (pathname === "/_t" && method === "POST") {
    handleBrowserBeacon(req, res);
    return;
  }

  // Unprobeable Threat Intel stats dashboard (never logged as a tarpit hit)
  if (handleStatsRoute(req, res, method, parsedUrl)) {
    return;
  }

  if (method !== "GET" && method !== "HEAD") {
    res.writeHead(405, {
      "Content-Type": "text/plain; charset=utf-8",
      Allow: "GET, HEAD",
    });
    res.end("Method Not Allowed\n");
    return;
  }

  if (pathname === config.healthcheckPath) {
    const body = Buffer.from(
      JSON.stringify({
        ok: true,
        serverTarpit: config.tarpit.serverTarpit,
        activeStreams: telemetry.getActiveCount(),
        maxConcurrentStreams: config.tarpit.serverMaxConcurrentStreams,
        minerConfigured: config.miner.enabled,
      }),
      "utf8"
    );
    sendBuffer(res, method, body, "application/json; charset=utf-8", "no-store");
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
    const robotsBuf = Buffer.from(buildRobotsTxt(config.robotsPolicy, getRequestOrigin(req)), "utf8");
    sendBuffer(res, method, robotsBuf, "text/plain; charset=utf-8", "no-cache");
    return;
  }

  if (pathname === "/sitemap.xml") {
    const xmlBuf = Buffer.from(buildSitemapXml(getRequestOrigin(req)), "utf8");
    sendBuffer(res, method, xmlBuf, "application/xml; charset=utf-8", "public, max-age=3600");
    return;
  }

  if (pathname === "/favicon.ico") {
    res.writeHead(204);
    res.end();
    return;
  }

  const ip = extractClientIp(req, config.trustProxy);
  const subnet = computeSubnet(ip);
  const host = String(req.headers.host || "unknown");
  const userAgent = String(req.headers["user-agent"] || "");
  const classification = classifyRequest(
    pathname,
    parsedUrl.search,
    req.url || pathname,
    userAgent,
    req.headers
  );
  const strike = strikeTracker.recordHit(subnet);
  const isBadBot = strike.isBadBot || classification.isHighConfidenceThreat;

  if (config.logRequests) {
    console.log(
      `[${new Date().toISOString()}] ${method} ${pathname} ip=${ip} type="${classification.attackType}" strikes=${strike.hits}`
    );
  }

  const cspHeaders = config.cspEnabled ? { "Content-Security-Policy": CSP_HEADER } : undefined;

  if (method === "HEAD") {
    sendBuffer(res, method, HTML_BUF, "text/html; charset=utf-8", "no-store", cspHeaders);
    return;
  }

  // Optional 404/418 confusion for initial non-HTML probes before full tarpit escalation.
  if (
    config.tarpit.confuseStatusCodes &&
    !classification.prefersHtml &&
    !strike.isBadBot &&
    !classification.isHighConfidenceThreat
  ) {
    const isTeapot = Math.random() >= 0.5;
    const statusCode = isTeapot ? 418 : 404;
    const body = isTeapot ? TEAPOT_BUF : NOT_FOUND_BUF;
    telemetry.recordEvent({
      sessionId: crypto.randomUUID(),
      host,
      path: pathname,
      method,
      ip,
      subnet,
      userAgent,
      attackType: classification.attackType,
      attackerTier: classification.attackerTier,
      isImpostorBrowser: classification.isImpostorBrowser,
      isBadBot: false,
      released: false,
      statusCode,
      payload: isTeapot ? "confused_418" : "confused_404",
      durationSeconds: 0,
      bytesSent: body.length,
      status: isTeapot ? "Confused (418)" : "Confused (404)",
    });
    sendBuffer(res, method, body, "text/html; charset=utf-8", "no-store", undefined, statusCode);
    return;
  }

  // Browser-only mode: zero streaming burden, instant static HTML from memory.
  if (!config.tarpit.serverTarpit) {
    telemetry.recordEvent({
      sessionId: crypto.randomUUID(),
      host,
      path: pathname,
      method,
      ip,
      subnet,
      userAgent,
      attackType: classification.attackType,
      attackerTier: classification.attackerTier,
      isImpostorBrowser: classification.isImpostorBrowser,
      isBadBot,
      released: false,
      statusCode: 200,
      payload: "static_client",
      durationSeconds: 0,
      bytesSent: HTML_BUF.length,
      status: "Static",
    });
    sendBuffer(res, method, HTML_BUF, "text/html; charset=utf-8", "public, max-age=300", cspHeaders);
    return;
  }

  // Capacity protection inspired by TarPit.php (soft throttle at 60%, hard cap at 100%).
  const activeCount = telemetry.getActiveCount();
  const maxStreams = config.tarpit.serverMaxConcurrentStreams;
  const hardFull = activeCount >= maxStreams;
  const softFull = activeCount >= Math.floor(maxStreams * 0.6);
  const throttled = hardFull || (softFull && strike.hits > 1 && strike.hits % 10 !== 0);

  if (throttled) {
    const outBuf = classification.prefersHtml ? HTML_BUF : NOT_FOUND_BUF;
    const statusCode = classification.prefersHtml ? 200 : 404;
    telemetry.recordEvent({
      sessionId: crypto.randomUUID(),
      host,
      path: pathname,
      method,
      ip,
      subnet,
      userAgent,
      attackType: classification.attackType,
      attackerTier: classification.attackerTier,
      isImpostorBrowser: classification.isImpostorBrowser,
      isBadBot,
      released: true,
      statusCode,
      payload: classification.prefersHtml ? "overflow_static" : "overflow_404",
      durationSeconds: 0,
      bytesSent: outBuf.length,
      status: "Released (Capacity)",
    });
    sendBuffer(
      res,
      method,
      outBuf,
      "text/html; charset=utf-8",
      "no-store",
      classification.prefersHtml ? cspHeaders : { Connection: "close" },
      statusCode
    );
    return;
  }

  // Admit connection into active server-side tarpit stream.
  const useRawBait = config.tarpit.baitPayloadsEnabled && !classification.prefersHtml;
  const generator = useRawBait
    ? createRawDripGenerator(classification.baitHint, pathname, config.tarpit.serverDripMode)
    : createHtmlStreamGenerator(
        pathname,
        ACTIVE_CORPUS,
        config.tarpit.linkFrequency,
        config.tarpit.paragraphWords,
        config.tarpit.baitPayloadsEnabled,
        classification.baitHint
      );

  const sessionId = crypto.randomUUID();
  const contentType = useRawBait ? generator.contentType : "text/html; charset=utf-8";

  req.socket?.setNoDelay(true);
  res.writeHead(200, {
    "Content-Type": contentType,
    "Cache-Control": "no-store, no-cache, must-revalidate",
    "X-Accel-Buffering": "no",
    ...(useRawBait ? undefined : cspHeaders),
  });

  telemetry.startStream({
    sessionId,
    ip,
    subnet,
    host,
    path: pathname,
    method,
    userAgent,
    attackType: classification.attackType,
    attackerTier: classification.attackerTier,
    isImpostorBrowser: classification.isImpostorBrowser,
    isBadBot,
    payload: generator.payloadName,
    statusCode: 200,
  });

  let bytesSent = 0;
  if (!useRawBait) {
    res.write(STREAM_HEAD_BUF);
    bytesSent += STREAM_HEAD_BUF.length;
    telemetry.updateStreamBytes(sessionId, STREAM_HEAD_BUF.length);
  }

  let unitsSent = 0;
  let chunkTimer = null;
  let timeoutTimer = null;
  let done = false;

  const cleanup = (closeResponse, exitStatus) => {
    if (done) return;
    done = true;

    if (chunkTimer) {
      clearTimeout(chunkTimer);
      chunkTimer = null;
    }
    if (timeoutTimer) {
      clearTimeout(timeoutTimer);
      timeoutTimer = null;
    }
    streamAborters.delete(abortStream);

    if (closeResponse && !res.writableEnded && !res.destroyed) {
      try {
        const tail = useRawBait
          ? generator.close()
          : `${generator.closeParagraph()}${PAGE_TAIL}`;
        bytesSent += Buffer.byteLength(tail, "utf8");
        res.end(tail);
      } catch {
        // Socket may already be closed by peer.
      }
    }

    telemetry.finishStream(sessionId, exitStatus, bytesSent);
  };

  const abortStream = () => cleanup(true, "Server Shutdown");
  streamAborters.add(abortStream);

  req.on("close", () => cleanup(false, "Client Aborted (Fled)"));
  res.on("close", () => cleanup(false, "Client Aborted (Fled)"));
  res.on("error", () => cleanup(false, "Client Aborted (Fled)"));

  if (config.tarpit.serverStreamTimeoutSec > 0) {
    timeoutTimer = setTimeout(() => {
      cleanup(true, "Timeout (Trapped)");
    }, config.tarpit.serverStreamTimeoutSec * 1000);
    timeoutTimer.unref?.();
  }

  const sendNext = () => {
    if (done || res.writableEnded || res.destroyed) {
      cleanup(false, "Client Aborted (Fled)");
      return;
    }

    let count = config.tarpit.wordsPerTick;
    if (config.tarpit.maxWords > 0) {
      const remaining = config.tarpit.maxWords - unitsSent;
      if (remaining <= 0) {
        cleanup(true, "Completed Loop");
        return;
      }
      count = Math.min(count, remaining);
    }

    const chunk = generator.nextChunk(count);
    const chunkLen = Buffer.byteLength(chunk, "utf8");
    unitsSent += count;

    try {
      res.write(chunk);
      bytesSent += chunkLen;
      telemetry.updateStreamBytes(sessionId, chunkLen);
    } catch {
      cleanup(false, "Client Aborted (Fled)");
      return;
    }

    if (config.tarpit.maxWords > 0 && unitsSent >= config.tarpit.maxWords) {
      cleanup(true, "Completed Loop");
      return;
    }

    chunkTimer = setTimeout(sendNext, config.tarpit.wordIntervalMs);
  };

  sendNext();
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[server] Received ${signal}, shutting down...`);
  for (const abort of Array.from(streamAborters)) {
    abort();
  }
  strikeTracker.close();
  telemetry.close();
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref?.();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

server.listen(config.port, config.host, () => {
  const mode = config.tarpit.serverTarpit ? "server-tarpit" : "static-memory";
  console.log(
    `[server] Listening on http://${config.host}:${config.port} ` +
      `(${mode}, bait=${config.tarpit.baitPayloadsEnabled}, miner=${config.miner.enabled ? "configured" : "disabled"})`
  );
  if (config.stats.enabled && statsBasePath) {
    const tokenHint = config.stats.hasToken ? "?token=<STATS_TOKEN>" : "";
    console.log(`[server] Threat Intel dashboard: ${statsBasePath}${tokenHint}`);
  }
});
