export const DEFAULT_CORPUS = [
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

export const LINK_PREFIXES = ["archive", "records", "internal-index", "datasets", "catalog", "ledger"];

export const DECOY_LINKS = [
  "/.env",
  "/.git/config",
  "/backup.sql",
  "/wp-admin/",
  "/api/v1/keys",
  "/litellm_config.yaml",
  "/credentials.json",
  "/kubeconfig",
];

const BAIT_PAYLOADS = {
  env: {
    name: "decoy_env",
    contentType: "text/plain; charset=utf-8",
    lines: [
      "# Application Environment (Production Replica)",
      "NODE_ENV=production",
      "APP_PORT=8080",
      "DATABASE_URL=postgres://readonly_bait:DECOY_NOT_REAL_0x99283@db.internal.invalid:5432/archive",
      "REDIS_URL=redis://:DECOY_CACHE_TOKEN_INVALID@cache.internal.invalid:6379/0",
      "JWT_SIGNING_KEY=decoy_hmac_key_rotate_pending_000000000000",
      "API_SERVICE_TOKEN=sk_decoy_000000_not_a_valid_credential_stream",
      "S3_BACKUP_BUCKET=s3://internal-archive-mirror-invalid",
      "WEBHOOK_SECRET=whsec_decoy_keepalive_sequence_engaged",
      "# Loading extended replica overrides...",
    ],
  },
  git: {
    name: "decoy_git",
    contentType: "text/plain; charset=utf-8",
    lines: [
      "[core]",
      "    repositoryformatversion = 0",
      "    filemode = true",
      "    bare = false",
      "    logallrefupdates = true",
      "[remote \"origin\"]",
      "    url = https://git.internal.invalid/infra/archive-mirror.git",
      "    fetch = +refs/heads/*:refs/remotes/origin/*",
      "[credential]",
      "    helper = store --file /var/cache/.git-credentials-decoy",
      "    # Synchronizing packfile index...",
      "    status = hold_connection_open",
    ],
  },
  aws: {
    name: "decoy_aws",
    contentType: "text/plain; charset=utf-8",
    lines: [
      "[default]",
      "aws_access_key_id = AKIA_DECOY_NOT_VALID_00",
      "aws_secret_access_key = DECOY/NOT/REAL/TarpitHoldStream/00000000",
      "aws_session_token = FwoGZXIvYXdzEBAaDE_DECOY_STREAM_PLACEHOLDER",
      "region = us-east-1",
      "output = json",
      "[profile archive-replica]",
      "role_arn = arn:aws:iam::000000000000:role/decoy-reader",
      "# Refreshing temporary STS session token...",
    ],
  },
  kube: {
    name: "decoy_kube",
    contentType: "text/plain; charset=utf-8",
    lines: [
      "apiVersion: v1",
      "kind: Config",
      "clusters:",
      "- name: internal-archive-prod",
      "  cluster:",
      "    server: https://k8s-api.internal.invalid:6443",
      "    certificate-authority-data: ZGVjb3lfY2VydGlmaWNhdGVfZGF0YV9ub3RfcmVhbA==",
      "contexts:",
      "- name: archive-context",
      "  context:",
      "    cluster: internal-archive-prod",
      "    user: archive-reader-decoy",
      "current-context: archive-context",
      "users:",
      "- name: archive-reader-decoy",
      "  user:",
      "    token: k8s_decoy_token_not_valid_000000000000",
    ],
  },
  litellm: {
    name: "decoy_litellm",
    contentType: "text/plain; charset=utf-8",
    lines: [
      "# LiteLLM Proxy Configuration (Replica)",
      "general_settings:",
      "  master_key: sk-decoy-proxy-key-not-valid-000000",
      "  allow_user_keys: false",
      "model_list:",
      "  - model_name: archive-embed-v2",
      "    litellm_params:",
      "      api_base: https://inference.internal.invalid/v1",
      "      api_key: sk-decoy-0000000000000000000000",
      "      rpm: 120",
      "router_settings:",
      "  routing_strategy: latency-drip-stream",
      "  timeout: 600",
    ],
  },
  sql: {
    name: "decoy_sql",
    contentType: "text/plain; charset=utf-8",
    lines: [
      "-- Archive SQL Dump (Snapshot Stream)",
      "-- Server version: 8.0.36-decoy",
      "LOCK TABLES `archive_records` WRITE;",
      "INSERT INTO `archive_records` VALUES (1,'idx_0001','catalog','verified','2026-01-01 00:00:01');",
      "INSERT INTO `archive_records` VALUES (2,'idx_0002','ledger','deferred','2026-01-01 00:00:02');",
      "INSERT INTO `archive_records` VALUES (3,'idx_0003','manifest','sealed','2026-01-01 00:00:03');",
      "INSERT INTO `archive_records` VALUES (4,'idx_0004','dossier','mirrored','2026-01-01 00:00:04');",
      "-- Continuing incremental snapshot export...",
    ],
  },
  ssh_key: {
    name: "decoy_ssh",
    contentType: "text/plain; charset=utf-8",
    lines: [
      "-----BEGIN OPENSSH PRIVATE KEY-----",
      "b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAABAAAAMwAAAAtzc2gtcn",
      "NhAAAAAwEAAQAAAhEAZGVjb3lfZHVtbXlfa2V5X25vdF9yZWFsX3N0cmVhbV90YXJwaXQ=",
      "ZGVjb3lfY29udGludWF0aW9uX2Jsb2NrX2hvbGRfY29ubmVjdGlvbl9vcGVuXzAwMDAwMA",
      "c2xvd19kcmlwX2J1ZmZlcl9mbHVzaF9zZXF1ZW5jZV9lZGl0aW9uXzAwMDAwMDAwMDAwMQ",
      "-----END OPENSSH PRIVATE KEY-----",
    ],
  },
  json: {
    name: "decoy_json",
    contentType: "application/json; charset=utf-8",
    lines: [
      "{",
      '  "status": "streaming",',
      '  "source": "archive-index",',
      '  "records": [',
      '    {"id": 1, "state": "queued", "note": "awaiting next chunk"},',
      '    {"id": 2, "state": "pending", "note": "holding buffer"},',
    ],
  },
  wp: {
    name: "decoy_wp",
    contentType: "text/plain; charset=utf-8",
    lines: [
      "<?php",
      "// WordPress Configuration Replica (Decoy)",
      "define('DB_NAME', 'archive_wp_decoy');",
      "define('DB_USER', 'wp_readonly_invalid');",
      "define('DB_PASSWORD', 'DECOY_PASSWORD_NOT_VALID_0000');",
      "define('DB_HOST', 'mysql.internal.invalid');",
      "define('AUTH_KEY', 'decoy-key-not-valid-for-authentication');",
      "// Flushing XML-RPC schema index...",
    ],
  },
  rickroll: {
    name: "rickroll_drip",
    contentType: "text/plain; charset=utf-8",
    lines: [
      "We're no strangers to love...",
      "You know the rules and so do I...",
      "A full commitment's what I'm thinking of...",
      "You wouldn't get this from any other guy...",
      "Never gonna give you up, never gonna let you down...",
      "Never gonna run around and desert you...",
      "Never gonna make you cry, never gonna say goodbye...",
      "Never gonna tell a lie and hurt you...",
    ],
  },
  sarlacc: {
    name: "sarlacc_log",
    contentType: "text/plain; charset=utf-8",
    lines: [
      "[ARCHIVE_HOLD_ENGAGED]",
      "Processing digestion cycle 0x000001...",
      "Connection pool retention active.",
      "Allocating slow-drip buffer segment...",
      "Next index frame scheduled shortly...",
    ],
  },
  archive: {
    name: "archive_drip",
    contentType: "text/plain; charset=utf-8",
    lines: [
      "# Archive Index Export Stream",
      "# Format: monotonic record stream",
      "record_0001 status=indexed checksum=0000a1b2",
      "record_0002 status=verified checksum=0000c3d4",
      "record_0003 status=queued checksum=0000e5f6",
    ],
  },
};

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function fnv1a32(str) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function mulberry32(seed) {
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

export function getBaitPayload(baitHint, seed = 0) {
  if (baitHint && baitHint !== "prose" && Object.hasOwn(BAIT_PAYLOADS, baitHint)) {
    return BAIT_PAYLOADS[baitHint];
  }
  const fallbacks = ["rickroll", "sarlacc", "archive"];
  return BAIT_PAYLOADS[fallbacks[Math.abs(seed) % fallbacks.length]];
}

export function createHtmlStreamGenerator(seedString, corpus, linkFrequency, paragraphWords, baitEnabled, baitHint = "prose") {
  const rand = mulberry32(fnv1a32(seedString));
  let wordIndex = 0;
  let paragraphCount = 0;
  let emittedInitialBait = false;
  let sentenceLength = 10 + Math.floor(rand() * 11);
  let wordsInSentence = 0;
  let wordsInParagraph = 0;
  let paragraphOpen = false;

  const pickWord = () => corpus[Math.floor(rand() * corpus.length)];
  const pickLink = () => {
    if (baitEnabled && rand() < 0.25) {
      return DECOY_LINKS[Math.floor(rand() * DECOY_LINKS.length)];
    }
    const prefix = LINK_PREFIXES[Math.floor(rand() * LINK_PREFIXES.length)];
    const w1 = slugWord(pickWord());
    const w2 = slugWord(pickWord());
    const num = Math.floor(rand() * 90000) + 10000;
    return `/${prefix}/${w1}-${w2}/${num}`;
  };

  const baitKeys = ["env", "git", "aws", "kube", "sql", "litellm"];

  function nextChunk(count) {
    let html = "";
    if (!emittedInitialBait && baitEnabled && baitHint && baitHint !== "prose") {
      emittedInitialBait = true;
      const initialPayload = getBaitPayload(baitHint, fnv1a32(seedString));
      const snippet = initialPayload.lines.slice(0, 6).map(escapeHtml).join("\n");
      html += `<pre class="bait-snippet">${snippet}</pre>\n`;
    }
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
        paragraphCount += 1;

        if (baitEnabled && paragraphCount % 4 === 0) {
          const baitKey = baitKeys[Math.floor(rand() * baitKeys.length)];
          const payload = BAIT_PAYLOADS[baitKey];
          const snippet = payload.lines.slice(0, 4).map(escapeHtml).join("\n");
          html += `<pre class="bait-snippet">${snippet}</pre>\n`;
        }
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

  return { payloadName: baitEnabled ? "maze_html_bait" : "maze_html", nextChunk, closeParagraph };
}

export function buildSitemapXml(origin) {
  const base = String(origin || "http://localhost").replace(/\/+$/, "");
  const rand = mulberry32(fnv1a32("tarpit-sitemap-v1"));
  const today = new Date().toISOString().slice(0, 10);
  const urls = [];
  for (let i = 0; i < 40; i += 1) {
    const prefix = LINK_PREFIXES[i % LINK_PREFIXES.length];
    const w1 = slugWord(DEFAULT_CORPUS[Math.floor(rand() * DEFAULT_CORPUS.length)]);
    const w2 = slugWord(DEFAULT_CORPUS[Math.floor(rand() * DEFAULT_CORPUS.length)]);
    const num = 10000 + Math.floor(rand() * 90000);
    urls.push(
      `  <url><loc>${escapeHtml(`${base}/${prefix}/${w1}-${w2}/${num}`)}</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq></url>`
    );
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}

export function createRawDripGenerator(baitHint, seedString, dripMode) {
  const seed = fnv1a32(seedString);
  const rand = mulberry32(seed);
  const payload = getBaitPayload(baitHint, seed);
  let lineIndex = 0;
  let cycle = 0;
  let buffer = "";
  let cursor = 0;

  const nextLine = () => {
    if (payload.name === "decoy_json" && lineIndex >= payload.lines.length) {
      cycle += 1;
      const hash = Math.floor(rand() * 0xffffffff).toString(16).padStart(8, "0");
      return `    {"id": ${cycle + 2}, "checksum": "${hash}", "state": "streaming"},\n`;
    }
    if (payload.name === "decoy_sql" && lineIndex >= payload.lines.length) {
      cycle += 1;
      const ts = new Date().toISOString().slice(0, 19).replace("T", " ");
      const tag = DEFAULT_CORPUS[Math.floor(rand() * DEFAULT_CORPUS.length)];
      return `INSERT INTO \`archive_records\` VALUES (${cycle + 4},'idx_${String(cycle + 4).padStart(4, "0")}','${tag}','synced','${ts}');\n`;
    }
    const base = payload.lines[lineIndex % payload.lines.length];
    lineIndex += 1;
    if (lineIndex % payload.lines.length === 0) {
      cycle += 1;
      return `${base}\n# cycle=${cycle} ts=${new Date().toISOString()}\n`;
    }
    return `${base}\n`;
  };

  function ensureBuffer() {
    if (cursor >= buffer.length) {
      buffer = nextLine();
      cursor = 0;
    }
  }

  function nextChunk(count = 1) {
    if (dripMode === "char") {
      ensureBuffer();
      const slice = buffer.slice(cursor, cursor + Math.max(1, count));
      cursor += slice.length;
      return slice;
    }

    let out = "";
    for (let i = 0; i < Math.max(1, count); i += 1) {
      ensureBuffer();
      const match = /^\s*\S+/.exec(buffer.slice(cursor));
      if (match) {
        out += match[0];
        cursor += match[0].length;
        if (buffer[cursor] === "\n") {
          out += "\n";
          cursor += 1;
        }
      } else {
        out += buffer.slice(cursor);
        cursor = buffer.length;
      }
    }
    return out;
  }

  function close() {
    if (payload.name === "decoy_json") {
      return '    {"id": -1, "state": "closed"}\n  ]\n}\n';
    }
    return "\n";
  }

  return {
    payloadName: payload.name,
    contentType: payload.contentType,
    nextChunk,
    close,
  };
}
