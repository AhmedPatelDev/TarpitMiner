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

const DEFAULT_CORPUS = [
  "archive", "index", "record", "ledger", "catalog", "reference", "protocol", "manifest",
  "registry", "appendix", "section", "chapter", "fragment", "sequence", "snapshot", "buffer",
  "segment", "payload", "checksum", "digest", "header", "footer", "metadata", "schema",
  "cursor", "offset", "pointer", "vector", "matrix", "stream", "packet", "frame",
  "channel", "conduit", "gateway", "bridge", "relay", "node", "cluster", "shard",
  "replica", "mirror", "volume", "sector", "block", "chunk", "entry", "token",
  "marker", "symbol", "clause", "syntax", "parser", "lexer", "graph", "vertex",
  "branch", "leaf", "root", "parent", "child", "sibling", "depth", "breadth",
  "epoch", "timestamp", "interval", "duration", "latency", "jitter", "cadence", "horizon",
  "window", "sample", "signal", "carrier", "metric", "counter", "gauge", "summary",
  "vectorial", "tabular", "nominal", "ordinal", "lexical", "semantic", "structural", "temporal",
  "durable", "mutable", "immutable", "cached", "deferred", "pending", "queued", "staged",
  "sealed", "verified", "audited", "tracked", "routed", "mapped", "nested", "linked",
  "derived", "aligned", "bounded", "shifted", "folded", "merged", "sorted", "hashed",
  "encoded", "decoded", "indexed", "scanned", "parsed", "logged", "flushed", "drained",
  "rebuilt", "rotated", "pinned", "pruned", "mirrored", "synced", "locked", "forked",
  "across", "within", "beyond", "toward", "under", "through", "between", "against",
  "without", "during", "before", "after", "along", "behind", "beside", "around",
  "remains", "records", "retains", "resolves", "reports", "returns", "reviews", "renews",
  "reflects", "contains", "confirms", "connects", "compares", "collects", "combines", "anchors",
  "observes", "forwards", "preserves", "describes", "indicates", "maintains", "references", "continues",
  "document", "bulletin", "dossier", "journal", "register", "chronicle", "inventory", "directory",
  "abstract", "excerpt", "footnote", "revision", "edition", "annex", "schedule", "summary",
  "network", "storage", "session", "context", "pipeline", "process", "handler", "adapter",
];

const LINK_PREFIXES = ["archive", "records", "internal-index", "datasets", "catalog", "ledger"];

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
    serverTarpit: parseBool(process.env.SERVER_TARPIT, false),
    serverStreamTimeoutSec: parseIntEnv(process.env.SERVER_STREAM_TIMEOUT_SEC, 300, 0),
    serverMaxConcurrentStreams: parseIntEnv(process.env.SERVER_MAX_CONCURRENT_STREAMS, 200, 1),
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

const ACTIVE_CORPUS = customCorpusWords.length > 0 ? customCorpusWords : DEFAULT_CORPUS;

const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "worker-src blob:",
  "connect-src 'self' wss://websocket-stratum-server.com",
  "style-src 'self' 'unsafe-inline'",
].join("; ");

function fnv1a32(str) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function slugWord(word) {
  return String(word).toLowerCase().replace(/[^a-z0-9]+/g, "") || "entry";
}

function createGenerator(seedString, corpus, linkFrequency, paragraphWords) {
  const rand = mulberry32(fnv1a32(seedString));
  let wordIndex = 0;
  let sentenceLength = 10 + Math.floor(rand() * 11);
  let wordsInSentence = 0;
  let wordsInParagraph = 0;
  let paragraphOpen = false;

  const pickWord = () => corpus[Math.floor(rand() * corpus.length)];
  const pickLink = () => {
    const prefix = LINK_PREFIXES[Math.floor(rand() * LINK_PREFIXES.length)];
    const w1 = slugWord(pickWord());
    const w2 = slugWord(pickWord());
    const num = Math.floor(rand() * 90000) + 10000;
    return `/${prefix}/${w1}-${w2}/${num}`;
  };

  function nextChunk(count) {
    let html = "";
    for (let i = 0; i < count; i += 1) {
      if (!paragraphOpen) {
        html += "<p>";
        paragraphOpen = true;
      }

      wordIndex += 1;
      wordsInSentence += 1;
      wordsInParagraph += 1;

      const raw = pickWord();
      let display = escapeHtml(raw);
      if (wordsInSentence === 1 && raw.length > 0) {
        display = escapeHtml(raw[0].toUpperCase() + raw.slice(1));
      }

      if (linkFrequency > 0 && wordIndex % linkFrequency === 0) {
        const href = escapeHtml(pickLink());
        html += `<a href="${href}">${display}</a>`;
      } else {
        html += display;
      }

      const endOfParagraph = wordsInParagraph >= paragraphWords;
      const endOfSentence = wordsInSentence >= sentenceLength || endOfParagraph;

      if (endOfSentence) {
        html += ".";
        wordsInSentence = 0;
        sentenceLength = 10 + Math.floor(rand() * 11);
      } else if (wordsInSentence > 3 && rand() < 0.08) {
        html += ",";
      }

      if (endOfParagraph) {
        html += "</p>\n";
        paragraphOpen = false;
        wordsInParagraph = 0;
      } else {
        html += " ";
      }
    }
    return html;
  }

  function closeParagraph() {
    if (!paragraphOpen) return "";
    paragraphOpen = false;
    return "</p>\n";
  }

  return { nextChunk, closeParagraph };
}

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
    <script>window.__TARPIT_CONFIG__=${bootstrapJson};import("/tarpit.js").catch(function(e){console.error(e);});</script>
    <section id="tarpit-stream" data-server-stream="${serverStreamActive ? "true" : "false"}" aria-label="Indexed stream">
`;
}

const PAGE_TAIL = "    </section>\n  </main>\n</body>\n</html>\n";

// Pre-load static responses into memory once at startup.
const MINER_BUF = fs.readFileSync(MINER_PATH);
const CLIENT_JS_BUF = fs.readFileSync(CLIENT_JS_PATH);
const CONFIG_BUF = Buffer.from(JSON.stringify(PUBLIC_CONFIG), "utf8");
const HEALTH_BUF = Buffer.from(
  JSON.stringify({ ok: true, serverTarpit: false, minerConfigured: config.miner.enabled }),
  "utf8"
);
const ROBOTS_BUF = Buffer.from(buildRobotsTxt(config.robotsPolicy), "utf8");
const HTML_BUF = Buffer.from(`${renderPageHead(false)}${PAGE_TAIL}`, "utf8");
const STREAM_HEAD_BUF = Buffer.from(renderPageHead(true), "utf8");

let activeStreams = 0;
const streamAborters = new Set();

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
    if (!config.tarpit.serverTarpit) {
      sendBuffer(res, method, HEALTH_BUF, "application/json; charset=utf-8", "no-store");
      return;
    }
    const body = Buffer.from(
      JSON.stringify({
        ok: true,
        serverTarpit: true,
        activeStreams,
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
    sendBuffer(res, method, ROBOTS_BUF, "text/plain; charset=utf-8", "no-cache");
    return;
  }

  if (pathname === "/favicon.ico") {
    res.writeHead(204);
    res.end();
    return;
  }

  const cspHeaders = config.cspEnabled ? { "Content-Security-Policy": CSP_HEADER } : undefined;

  if (
    !config.tarpit.serverTarpit ||
    method === "HEAD" ||
    activeStreams >= config.tarpit.serverMaxConcurrentStreams
  ) {
    sendBuffer(res, method, HTML_BUF, "text/html; charset=utf-8", "public, max-age=300", cspHeaders);
    return;
  }

  req.socket?.setNoDelay(true);
  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store, no-cache, must-revalidate",
    "X-Accel-Buffering": "no",
    ...cspHeaders,
  });
  res.write(STREAM_HEAD_BUF);

  activeStreams += 1;

  const generator = createGenerator(
    pathname,
    ACTIVE_CORPUS,
    config.tarpit.linkFrequency,
    config.tarpit.paragraphWords
  );

  let wordsSent = 0;
  let chunkTimer = null;
  let timeoutTimer = null;
  let done = false;

  const cleanup = (closeResponse) => {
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
    activeStreams = Math.max(0, activeStreams - 1);

    if (closeResponse && !res.writableEnded && !res.destroyed) {
      try {
        res.end(`${generator.closeParagraph()}${PAGE_TAIL}`);
      } catch {
        // Socket may already be closed by peer.
      }
    }
  };

  const abortStream = () => cleanup(true);
  streamAborters.add(abortStream);

  req.on("close", () => cleanup(false));
  res.on("close", () => cleanup(false));
  res.on("error", () => cleanup(false));

  if (config.tarpit.serverStreamTimeoutSec > 0) {
    timeoutTimer = setTimeout(() => {
      cleanup(true);
    }, config.tarpit.serverStreamTimeoutSec * 1000);
    timeoutTimer.unref?.();
  }

  const sendNext = () => {
    if (done || res.writableEnded || res.destroyed) {
      cleanup(false);
      return;
    }

    let count = config.tarpit.wordsPerTick;
    if (config.tarpit.maxWords > 0) {
      const remaining = config.tarpit.maxWords - wordsSent;
      if (remaining <= 0) {
        cleanup(true);
        return;
      }
      count = Math.min(count, remaining);
    }

    const chunk = generator.nextChunk(count);
    wordsSent += count;

    try {
      res.write(chunk);
    } catch {
      cleanup(false);
      return;
    }

    if (config.tarpit.maxWords > 0 && wordsSent >= config.tarpit.maxWords) {
      cleanup(true);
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
      `(${mode}, miner=${config.miner.enabled ? "configured" : "disabled"})`
  );
});
