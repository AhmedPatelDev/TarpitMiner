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
  logRequests: parseBool(process.env.LOG_REQUESTS, true),
  robotsPolicy: parseEnum(process.env.ROBOTS_POLICY, ["allow", "disallow", "trap"], "allow"),

  tarpit: {
    mode: parseEnum(process.env.TARPIT_MODE, ["hybrid", "client", "server"], "hybrid"),
    streamDelayMs: parseIntEnv(process.env.STREAM_DELAY_MS, 350, 0),
    streamJitterMs: parseIntEnv(process.env.STREAM_JITTER_MS, 150, 0),
    streamWordsPerChunk: parseIntEnv(process.env.STREAM_WORDS_PER_CHUNK, 1, 1),
    streamMaxWords: parseIntEnv(process.env.STREAM_MAX_WORDS, 10000, 0),
    streamTimeoutSec: parseIntEnv(process.env.STREAM_TIMEOUT_SEC, 300, 0),
    maxConcurrentStreams: parseIntEnv(process.env.MAX_CONCURRENT_STREAMS, 200, 1),
    linkFrequency: parseIntEnv(process.env.LINK_FREQUENCY, 18, 0),
    paragraphWords: parseIntEnv(process.env.PARAGRAPH_WORDS, 45, 5),
    customCorpus: customCorpusWords,
    clientWordIntervalMs: parseIntEnv(process.env.CLIENT_WORD_INTERVAL_MS, 250, 10),
    clientWordsPerTick: parseIntEnv(process.env.CLIENT_WORDS_PER_TICK, 1, 1),
    clientMaxWords: parseIntEnv(process.env.CLIENT_MAX_WORDS, 0, 0),
    clientMaxDomParagraphs: parseIntEnv(process.env.CLIENT_MAX_DOM_PARAGRAPHS, 200, 0),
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

let activeStreams = 0;
const streamAborters = new Set();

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

function renderHeaderHtml(pathname) {
  const safeTitle = escapeHtml(config.siteTitle);
  const safeSubtitle = escapeHtml(config.siteSubtitle);
  const safePath = escapeHtml(pathname);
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
  <title>${safeTitle} — ${safePath}</title>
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
    .stream-end {
      margin-top: 2rem;
      padding-top: 1rem;
      border-top: 1px solid var(--border);
      color: var(--muted);
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.8rem;
    }
  </style>
</head>
<body>
  <main>
    <header>
      <h1>${safeTitle}</h1>
      <p class="subtitle">${safeSubtitle}</p>
      <div class="path-tag">${safePath}</div>
    </header>
    ${minerBarHtml}
    <section id="client-stream" aria-label="Indexed stream"></section>
    <script>window.__TARPIT_CONFIG__=${bootstrapJson};import("/tarpit.js").catch(function(e){console.error(e);});</script>
    <section id="server-stream" aria-label="Archival records">
`;
}

function serveFile(res, method, filePath, contentType, cacheControl) {
  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found\n");
      return;
    }

    res.writeHead(200, {
      "Content-Type": contentType,
      "Content-Length": String(stats.size),
      "Cache-Control": cacheControl,
    });

    if (method === "HEAD") {
      res.end();
      return;
    }

    const stream = fs.createReadStream(filePath);
    stream.on("error", () => {
      if (!res.headersSent) {
        res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      }
      res.end();
    });
    stream.pipe(res);
  });
}

function logRequest(req, note = "") {
  if (!config.logRequests) return;
  const ts = new Date().toISOString();
  const suffix = note ? ` ${note}` : "";
  console.log(`[${ts}] ${req.method} ${req.url} active=${activeStreams}${suffix}`);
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

  let parsedUrl;
  try {
    parsedUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  } catch {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Bad Request\n");
    return;
  }

  const pathname = parsedUrl.pathname;

  if (pathname === config.healthcheckPath) {
    const body = JSON.stringify({
      ok: true,
      mode: config.tarpit.mode,
      activeStreams,
      maxConcurrentStreams: config.tarpit.maxConcurrentStreams,
      minerConfigured: config.miner.enabled,
    });
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": String(Buffer.byteLength(body)),
      "Cache-Control": "no-store",
    });
    res.end(method === "HEAD" ? undefined : body);
    return;
  }

  if (pathname === "/config.json") {
    const body = JSON.stringify(PUBLIC_CONFIG);
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": String(Buffer.byteLength(body)),
      "Cache-Control": "no-store",
    });
    res.end(method === "HEAD" ? undefined : body);
    return;
  }

  if (pathname === "/newminer.js") {
    logRequest(req);
    serveFile(
      res,
      method,
      MINER_PATH,
      "text/javascript; charset=utf-8",
      "public, max-age=3600"
    );
    return;
  }

  if (pathname === "/tarpit.js") {
    logRequest(req);
    serveFile(
      res,
      method,
      CLIENT_JS_PATH,
      "text/javascript; charset=utf-8",
      "no-cache"
    );
    return;
  }

  if (pathname === "/robots.txt") {
    const body = buildRobotsTxt(config.robotsPolicy);
    res.writeHead(200, {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Length": String(Buffer.byteLength(body)),
      "Cache-Control": "no-cache",
    });
    res.end(method === "HEAD" ? undefined : body);
    return;
  }

  if (pathname === "/favicon.ico") {
    res.writeHead(204);
    res.end();
    return;
  }

  const headers = {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store, no-cache, must-revalidate",
    "X-Accel-Buffering": "no",
  };
  if (config.cspEnabled) {
    headers["Content-Security-Policy"] = CSP_HEADER;
  }

  req.socket?.setNoDelay(true);
  res.writeHead(200, headers);

  if (method === "HEAD") {
    logRequest(req, "(head)");
    res.end();
    return;
  }

  const headHtml = renderHeaderHtml(pathname);
  res.write(headHtml);

  const shouldServerStream =
    config.tarpit.mode !== "client" &&
    activeStreams < config.tarpit.maxConcurrentStreams;

  if (!shouldServerStream) {
    const reason =
      config.tarpit.mode === "client"
        ? "(client-only)"
        : "(concurrency-cap)";
    logRequest(req, reason);
    res.end("    </section>\n  </main>\n</body>\n</html>\n");
    return;
  }

  activeStreams += 1;
  logRequest(req, "(stream-start)");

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

  const cleanup = (closeResponse, note) => {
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
        res.end(`${generator.closeParagraph()}    </section>\n  </main>\n</body>\n</html>\n`);
      } catch {
        // Socket may already be closed by peer.
      }
    }

    if (note) {
      logRequest(req, note);
    }
  };

  const abortStream = () => cleanup(true, "(server-shutdown)");
  streamAborters.add(abortStream);

  req.on("close", () => cleanup(false));
  res.on("close", () => cleanup(false));
  res.on("error", () => cleanup(false));

  if (config.tarpit.streamTimeoutSec > 0) {
    timeoutTimer = setTimeout(() => {
      cleanup(true, "(stream-timeout)");
    }, config.tarpit.streamTimeoutSec * 1000);
    timeoutTimer.unref?.();
  }

  const sendNext = () => {
    if (done || res.writableEnded || res.destroyed) {
      cleanup(false);
      return;
    }

    let count = config.tarpit.streamWordsPerChunk;
    if (config.tarpit.streamMaxWords > 0) {
      const remaining = config.tarpit.streamMaxWords - wordsSent;
      if (remaining <= 0) {
        cleanup(true, "(stream-max-words)");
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

    if (config.tarpit.streamMaxWords > 0 && wordsSent >= config.tarpit.streamMaxWords) {
      cleanup(true, "(stream-max-words)");
      return;
    }

    const jitter =
      config.tarpit.streamJitterMs > 0
        ? Math.floor(Math.random() * (config.tarpit.streamJitterMs + 1))
        : 0;
    const delay = config.tarpit.streamDelayMs + jitter;

    chunkTimer = setTimeout(sendNext, delay);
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
    console.log("[server] Shutdown complete.");
    process.exit(0);
  });

  setTimeout(() => {
    process.exit(1);
  }, 5000).unref?.();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

server.listen(config.port, config.host, () => {
  console.log(
    `[server] Listening on http://${config.host}:${config.port} ` +
      `(mode=${config.tarpit.mode}, miner=${config.miner.enabled ? "configured" : "disabled"})`
  );
});
