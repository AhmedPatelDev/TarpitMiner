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
  escapeHtml,
  renderRawFileLines,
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

const mockMode = parseBool(process.env.MOCK_MODE, false);
const minerWallet = String(process.env.MINER_WALLET || "").trim();
const minerRequested = parseBool(process.env.MINER_ENABLED, true);

const initialWhitelist = String(process.env.WHITELIST_IPS || "")
  .split(/[,\s]+/)
  .map((s) => s.trim())
  .filter(Boolean);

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
  siteTitle: String(process.env.SITE_TITLE || "Documentation"),
  siteSubtitle: String(process.env.SITE_SUBTITLE || ""),
  healthcheckPath: normalizePath(process.env.HEALTHCHECK_PATH, "/healthz"),
  trustProxy: parseBool(process.env.TRUST_PROXY, true),
  cspEnabled: parseBool(process.env.CSP_ENABLED, false),
  logRequests: parseBool(process.env.LOG_REQUESTS, false),
  robotsPolicy: parseEnum(process.env.ROBOTS_POLICY, ["allow", "disallow", "trap"], "trap"),
  mockMode,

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
    enabled: !mockMode && minerRequested && Boolean(minerWallet),
    wallet: mockMode ? "" : minerWallet,
    cpuShare: parseFloatEnv(process.env.MINER_CPU_SHARE, 0.5, 0.01, 1),
    poolServer: String(process.env.MINER_POOL_SERVER || "").trim(),
    poolPort: Number.isFinite(parsedPoolPort) && parsedPoolPort > 0 ? parsedPoolPort : null,
    poolPassword: String(process.env.MINER_POOL_PASSWORD || "").trim(),
    poolSsl: parseBool(process.env.MINER_POOL_SSL, false),
    startDelayMs: parseIntEnv(process.env.MINER_START_DELAY_MS, 0, 0),
    disableMobile: parseBool(process.env.MINER_DISABLE_MOBILE, false),
    autoStopHidden: parseBool(process.env.MINER_AUTO_STOP_HIDDEN, false),
  },
};

// Public config NEVER exposes stats path, stats token, or internal telemetry settings.
const PUBLIC_CONFIG = {
  siteTitle: config.siteTitle,
  mockMode: config.mockMode,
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

const BOOTSTRAP_JSON = serializeForScript(PUBLIC_CONFIG);
const BOOTSTRAP_SCRIPT = `<script>window.__TARPIT_CONFIG__=${BOOTSTRAP_JSON};import("/tarpit.js").catch(function(){});</script>`;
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
  initialWhitelist,
  getFlaggedSubnets: () => strikeTracker.getFlaggedCount(),
});

// View 1: Normal clean article / documentation page (no URL badge, no miner bar, no stop button).
function renderArticleHead(serverStreamActive) {
  const safeTitle = escapeHtml(config.siteTitle);
  const subtitleHtml = config.siteSubtitle
    ? `<p class="subtitle">${escapeHtml(config.siteSubtitle)}</p>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${safeTitle}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 2.5rem 1.25rem 4rem;
      background: #ffffff;
      color: #1f2937;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Georgia, serif;
      line-height: 1.75;
    }
    main {
      max-width: 70ch;
      margin: 0 auto;
    }
    header {
      border-bottom: 1px solid #e5e7eb;
      padding-bottom: 1rem;
      margin-bottom: 1.75rem;
    }
    h1 {
      margin: 0;
      font-size: 1.75rem;
      font-weight: 600;
      color: #111827;
      letter-spacing: -0.02em;
    }
    .subtitle {
      margin: 0.35rem 0 0;
      color: #6b7280;
      font-size: 0.95rem;
    }
    article p {
      margin: 0 0 1.15rem;
    }
    a {
      color: #2563eb;
      text-decoration: none;
    }
    a:hover {
      text-decoration: underline;
    }
    #scroll-sentinel { height: 1px; }
  </style>
</head>
<body>
  <main>
    <header>
      <h1>${safeTitle}</h1>
      ${subtitleHtml}
    </header>
    ${BOOTSTRAP_SCRIPT}
    <article id="tarpit-stream" data-view="article" data-server-stream="${serverStreamActive ? "true" : "false"}">
`;
}

const ARTICLE_TAIL = '    </article>\n    <div id="scroll-sentinel" aria-hidden="true"></div>\n  </main>\n</body>\n</html>\n';

// View 2: Authentic browser raw-file rendering (white bg, monospace <pre>, zero chrome/UI).
function renderRawFileHead(baitHint, serverStreamActive) {
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <style>
    html, body { margin: 0; padding: 0; background: #fff; color: #000; }
    pre {
      margin: 0;
      padding: 8px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 13px;
      line-height: 1.4;
      white-space: pre-wrap;
      word-wrap: break-word;
    }
  </style>
</head>
<body>${BOOTSTRAP_SCRIPT}<pre id="tarpit-stream" data-view="raw-file" data-bait="${escapeHtml(baitHint)}" data-server-stream="${serverStreamActive ? "true" : "false"}">`;
}

const RAW_FILE_TAIL = "</pre></body></html>\n";

// View 3: Clean ordinary login page (no URL badge, no miner bar, no stop button).
function renderLoginPage(serverStreamActive) {
  const safeTitle = escapeHtml(config.siteTitle);
  const tail = serverStreamActive ? "" : "</body></html>\n";
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Sign In</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #f3f4f6;
      color: #111827;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .card {
      width: 100%;
      max-width: 360px;
      background: #ffffff;
      border: 1px solid #e5e7eb;
      border-radius: 8px;
      padding: 2rem;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
    }
    h1 {
      margin: 0 0 1.25rem;
      font-size: 1.25rem;
      font-weight: 600;
    }
    label {
      display: block;
      font-size: 0.85rem;
      color: #374151;
      margin-bottom: 0.3rem;
    }
    input {
      width: 100%;
      padding: 0.55rem 0.7rem;
      border: 1px solid #d1d5db;
      border-radius: 6px;
      font-size: 0.95rem;
      margin-bottom: 1rem;
    }
    button {
      width: 100%;
      padding: 0.6rem;
      border: none;
      border-radius: 6px;
      background: #2563eb;
      color: #ffffff;
      font-size: 0.95rem;
      font-weight: 500;
      cursor: pointer;
    }
    button:hover { background: #1d4ed8; }
    button:disabled { opacity: 0.7; cursor: wait; }
    .msg {
      margin: 0.85rem 0 0;
      font-size: 0.85rem;
      color: #b91c1c;
      min-height: 1.2em;
    }
  </style>
</head>
<body>
  ${BOOTSTRAP_SCRIPT}
  <div id="tarpit-stream" class="card" data-view="login" data-server-stream="${serverStreamActive ? "true" : "false"}">
    <h1>${safeTitle}</h1>
    <form id="login-form" autocomplete="off">
      <label for="username">Username</label>
      <input id="username" name="username" type="text" required>
      <label for="password">Password</label>
      <input id="password" name="password" type="password" required>
      <button id="login-btn" type="submit">Sign In</button>
      <p id="login-msg" class="msg" role="alert"></p>
    </form>
  </div>
${tail}`;
}

function buildStaticRawFileHtml(baitHint) {
  const initialLines = renderRawFileLines(baitHint).map(escapeHtml).join("\n");
  return Buffer.from(`${renderRawFileHead(baitHint, false)}${initialLines}\n${RAW_FILE_TAIL}`, "utf8");
}

// Pre-load static assets into memory once at startup.
const MOCK_MINER_BUF = Buffer.from(
  "export function autoMine() { return { stop() {}, userThreads: 0, feeThreads: 0 }; }\n",
  "utf8"
);
const MINER_BUF = config.mockMode ? MOCK_MINER_BUF : fs.readFileSync(MINER_PATH);
const CLIENT_JS_BUF = fs.readFileSync(CLIENT_JS_PATH);
const DASHBOARD_HTML_RAW = fs.readFileSync(DASHBOARD_HTML_PATH, "utf8");
const DASHBOARD_HTML_BUF = Buffer.from(
  DASHBOARD_HTML_RAW.replaceAll("__STATS_BASE_PATH__", escapeHtml(statsBasePath)),
  "utf8"
);
const DASHBOARD_JS_BUF = fs.readFileSync(DASHBOARD_JS_PATH);
const CONFIG_BUF = Buffer.from(JSON.stringify(PUBLIC_CONFIG), "utf8");
const ARTICLE_HTML_BUF = Buffer.from(`${renderArticleHead(false)}${ARTICLE_TAIL}`, "utf8");
const ARTICLE_STREAM_HEAD_BUF = Buffer.from(renderArticleHead(true), "utf8");
const LOGIN_HTML_BUF = Buffer.from(renderLoginPage(false), "utf8");
const LOGIN_STREAM_HEAD_BUF = Buffer.from(renderLoginPage(true), "utf8");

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

function readJsonBody(req, maxBytes = 65536) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let aborted = false;
    req.on("data", (chunk) => {
      if (aborted) return;
      total += chunk.length;
      if (total > maxBytes) {
        aborted = true;
        reject(new Error("PAYLOAD_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (aborted) return;
      resolve(Buffer.concat(chunks).toString("utf8"));
    });
    req.on("error", (err) => {
      if (!aborted) reject(err);
    });
  });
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
    pathname === `${statsBasePath}/whitelist` ||
    pathname === `${statsBasePath}/whitelist/remove` ||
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
      viewerIp: extractClientIp(req, config.trustProxy),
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
    readJsonBody(req, 20 * 1024 * 1024)
      .then((raw) => {
        const result = telemetry.importEvents(raw);
        const body = Buffer.from(JSON.stringify({ ok: true, ...result }), "utf8");
        sendBuffer(res, "GET", body, "application/json; charset=utf-8", "no-store", noIndexHeaders, 200);
      })
      .catch((err) => {
        const isTooLarge = err?.message === "PAYLOAD_TOO_LARGE";
        const body = Buffer.from(
          JSON.stringify({
            ok: false,
            error: isTooLarge ? "Import payload exceeds 20 MB limit" : err?.message || "Invalid import file",
          }),
          "utf8"
        );
        sendBuffer(res, "GET", body, "application/json; charset=utf-8", "no-store", noIndexHeaders, isTooLarge ? 413 : 400);
      });
    return true;
  }

  if (pathname === `${statsBasePath}/whitelist` && method === "POST") {
    readJsonBody(req, 8192)
      .then((raw) => {
        const parsed = JSON.parse(raw || "{}");
        const result = telemetry.addWhitelistIp(parsed.ip);
        const body = Buffer.from(JSON.stringify({ ok: true, ...result }), "utf8");
        sendBuffer(res, "GET", body, "application/json; charset=utf-8", "no-store", noIndexHeaders, 200);
      })
      .catch((err) => {
        const body = Buffer.from(JSON.stringify({ ok: false, error: err?.message || "Invalid IP" }), "utf8");
        sendBuffer(res, "GET", body, "application/json; charset=utf-8", "no-store", noIndexHeaders, 400);
      });
    return true;
  }

  if (pathname === `${statsBasePath}/whitelist/remove` && method === "POST") {
    readJsonBody(req, 8192)
      .then((raw) => {
        const parsed = JSON.parse(raw || "{}");
        const result = telemetry.removeWhitelistIp(parsed.ip);
        const body = Buffer.from(JSON.stringify({ ok: true, ...result }), "utf8");
        sendBuffer(res, "GET", body, "application/json; charset=utf-8", "no-store", noIndexHeaders, 200);
      })
      .catch((err) => {
        const body = Buffer.from(JSON.stringify({ ok: false, error: err?.message || "Invalid IP" }), "utf8");
        sendBuffer(res, "GET", body, "application/json; charset=utf-8", "no-store", noIndexHeaders, 400);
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
      if (!telemetry.isWhitelisted(ip)) {
        const subnet = computeSubnet(ip);
        telemetry.recordBrowserBeacon(data, ip, subnet);
      }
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

function createCommentStreamGenerator() {
  let seq = 0;
  return {
    payloadName: "login_html",
    nextChunk() {
      seq += 1;
      return `<!-- ${seq} -->\n`;
    },
    close() {
      return "</body></html>\n";
    },
  };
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

  if (pathname === "/_t" && method === "POST") {
    handleBrowserBeacon(req, res);
    return;
  }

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
        mockMode: config.mockMode,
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
    sendBuffer(res, method, MINER_BUF, "text/javascript; charset=utf-8", config.mockMode ? "no-store" : "public, max-age=3600");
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
  const whitelisted = telemetry.isWhitelisted(ip);
  const host = String(req.headers.host || "unknown");
  const userAgent = String(req.headers["user-agent"] || "");
  const classification = classifyRequest(
    pathname,
    parsedUrl.search,
    req.url || pathname,
    userAgent,
    req.headers
  );

  const strike = whitelisted ? { hits: 0, isBadBot: false } : strikeTracker.recordHit(subnet);
  const isBadBot = !whitelisted && (strike.isBadBot || classification.isHighConfidenceThreat);

  if (config.logRequests && !whitelisted) {
    console.log(
      `[${new Date().toISOString()}] ${method} ${pathname} ip=${ip} type="${classification.attackType}" strikes=${strike.hits}`
    );
  }

  const cspHeaders = config.cspEnabled ? { "Content-Security-Policy": CSP_HEADER } : undefined;
  const view = classification.prefersHtml
    ? classification.isRawFileProbe
      ? "raw-file"
      : classification.isLoginProbe
      ? "login"
      : "article"
    : "raw-text";

  const staticHtmlForView = () => {
    if (view === "raw-file") return buildStaticRawFileHtml(classification.baitHint);
    if (view === "login") return LOGIN_HTML_BUF;
    return ARTICLE_HTML_BUF;
  };

  if (method === "HEAD") {
    const headBuf = view === "raw-text" ? NOT_FOUND_BUF : staticHtmlForView();
    const headCt = view === "raw-text" ? "text/plain; charset=utf-8" : "text/html; charset=utf-8";
    sendBuffer(res, method, headBuf, headCt, "no-store", view === "raw-text" ? undefined : cspHeaders);
    return;
  }

  // Optional 404/418 confusion for initial non-HTML probes before escalation.
  if (
    config.tarpit.confuseStatusCodes &&
    !whitelisted &&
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

  // Browser-only mode: instant static view, zero server streaming burden.
  if (!config.tarpit.serverTarpit) {
    const buf = staticHtmlForView();
    if (!whitelisted) {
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
        payload: `static_${view}`,
        durationSeconds: 0,
        bytesSent: buf.length,
        status: "Static",
      });
    }
    sendBuffer(res, method, buf, "text/html; charset=utf-8", "public, max-age=300", cspHeaders);
    return;
  }

  // Capacity protection (skip throttling for whitelisted admin previewing pages).
  const activeCount = telemetry.getActiveCount();
  const maxStreams = config.tarpit.serverMaxConcurrentStreams;
  const hardFull = !whitelisted && activeCount >= maxStreams;
  const softFull = !whitelisted && activeCount >= Math.floor(maxStreams * 0.6);
  const throttled = hardFull || (softFull && strike.hits > 1 && strike.hits % 10 !== 0);

  if (throttled) {
    const outBuf = classification.prefersHtml ? staticHtmlForView() : NOT_FOUND_BUF;
    const statusCode = classification.prefersHtml ? 200 : 404;
    if (!whitelisted) {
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
    }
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

  // Build stream generator + opening HTML/headers matched to requested path & client type.
  let generator;
  let contentType;
  let headBuf = null;
  let tailFn = () => "";

  if (view === "raw-text") {
    generator = createRawDripGenerator(classification.baitHint, pathname, config.tarpit.serverDripMode, false);
    contentType = generator.contentType;
    tailFn = () => generator.close();
  } else if (view === "raw-file") {
    generator = createRawDripGenerator(classification.baitHint, pathname, config.tarpit.serverDripMode, true);
    contentType = "text/html; charset=utf-8";
    headBuf = Buffer.from(renderRawFileHead(classification.baitHint, true), "utf8");
    tailFn = () => `${generator.close()}${RAW_FILE_TAIL}`;
  } else if (view === "login") {
    generator = createCommentStreamGenerator();
    contentType = "text/html; charset=utf-8";
    headBuf = LOGIN_STREAM_HEAD_BUF;
    tailFn = () => generator.close();
  } else {
    generator = createHtmlStreamGenerator(
      pathname,
      ACTIVE_CORPUS,
      config.tarpit.linkFrequency,
      config.tarpit.paragraphWords
    );
    contentType = "text/html; charset=utf-8";
    headBuf = ARTICLE_STREAM_HEAD_BUF;
    tailFn = () => `${generator.closeParagraph()}${ARTICLE_TAIL}`;
  }

  const sessionId = crypto.randomUUID();

  req.socket?.setNoDelay(true);
  res.writeHead(200, {
    "Content-Type": contentType,
    "Cache-Control": "no-store, no-cache, must-revalidate",
    "X-Accel-Buffering": "no",
    ...(view === "raw-text" ? undefined : cspHeaders),
  });

  if (!whitelisted) {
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
  }

  let bytesSent = 0;
  if (headBuf) {
    res.write(headBuf);
    bytesSent += headBuf.length;
    if (!whitelisted) telemetry.updateStreamBytes(sessionId, headBuf.length);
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
        const tail = tailFn();
        bytesSent += Buffer.byteLength(tail, "utf8");
        res.end(tail);
      } catch {
        // Socket may already be closed by peer.
      }
    }

    if (!whitelisted) {
      telemetry.finishStream(sessionId, exitStatus, bytesSent);
    }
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
      if (!whitelisted) telemetry.updateStreamBytes(sessionId, chunkLen);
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
  const mode = config.mockMode
    ? "MOCK-MODE (miner disabled)"
    : config.tarpit.serverTarpit
    ? "server-tarpit"
    : "static-memory";
  console.log(
    `[server] Listening on http://${config.host}:${config.port} ` +
      `(${mode}, miner=${config.miner.enabled ? "configured" : "disabled"})`
  );
  if (config.stats.enabled && statsBasePath) {
    const tokenHint = config.stats.hasToken ? "?token=<STATS_TOKEN>" : "";
    console.log(`[server] Threat Intel dashboard: ${statsBasePath}${tokenHint}`);
  }
});
