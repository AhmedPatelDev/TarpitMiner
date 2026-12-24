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

export const LINK_PREFIXES = ["archive", "records", "datasets", "catalog", "ledger", "docs"];

const BAIT_PAYLOADS = {
  env: {
    name: "mock_env",
    contentType: "text/plain; charset=utf-8",
    lines: [
      "APP_NAME=CorePlatform",
      "APP_ENV=production",
      "APP_KEY=base64:rK9xT2mP4vQ8wZ1nB6cF3hJ7lM0pR5sU2vW4yA8dE1g=",
      "APP_DEBUG=false",
      "APP_URL=https://app.internal.example",
      "LOG_CHANNEL=stack",
      "LOG_LEVEL=info",
      "",
      "DB_CONNECTION=pgsql",
      "DB_HOST=10.14.2.18",
      "DB_PORT=5432",
      "DB_DATABASE=platform_prod",
      "DB_USERNAME=svc_app",
      "DB_PASSWORD=p9X#mK2$vL8@qR4!nT7",
      "",
      "REDIS_CLIENT=phpredis",
      "REDIS_HOST=10.14.2.21",
      "REDIS_PASSWORD=null",
      "REDIS_PORT=6379",
      "",
      "CACHE_DRIVER=redis",
      "QUEUE_CONNECTION=redis",
      "SESSION_DRIVER=redis",
      "SESSION_LIFETIME=120",
      "",
      "MAIL_MAILER=smtp",
      "MAIL_HOST=smtp.internal.example",
      "MAIL_PORT=587",
      "MAIL_USERNAME=noreply@internal.example",
      "MAIL_PASSWORD=m4N7pQ9rS2tU5vW8",
      "MAIL_ENCRYPTION=tls",
      "MAIL_FROM_ADDRESS=noreply@internal.example",
      "",
      "AWS_DEFAULT_REGION=us-east-1",
      "AWS_BUCKET=platform-assets-prod",
      "AWS_USE_PATH_STYLE_ENDPOINT=false",
    ],
  },
  git: {
    name: "mock_git",
    contentType: "text/plain; charset=utf-8",
    lines: [
      "[core]",
      "\trepositoryformatversion = 0",
      "\tfilemode = true",
      "\tbare = false",
      "\tlogallrefupdates = true",
      '[remote "origin"]',
      "\turl = git@git.internal.example:platform/core-web.git",
      "\tfetch = +refs/heads/*:refs/remotes/origin/*",
      '[branch "main"]',
      "\tremote = origin",
      "\tmerge = refs/heads/main",
      '[branch "release/2.4"]',
      "\tremote = origin",
      "\tmerge = refs/heads/release/2.4",
      "[credential]",
      "\thelper = store",
    ],
  },
  aws: {
    name: "mock_aws",
    contentType: "text/plain; charset=utf-8",
    lines: [
      "[default]",
      "aws_access_key_id = AKIAIOSFODNN7EXAMPLE",
      "aws_secret_access_key = wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
      "region = us-east-1",
      "output = json",
      "",
      "[prod]",
      "role_arn = arn:aws:iam::123456789012:role/app-readonly",
      "source_profile = default",
      "region = us-west-2",
    ],
  },
  kube: {
    name: "mock_kube",
    contentType: "text/plain; charset=utf-8",
    lines: [
      "apiVersion: v1",
      "kind: Config",
      "clusters:",
      "- name: prod-us-east-1",
      "  cluster:",
      "    server: https://10.14.0.10:6443",
      "    certificate-authority-data: LS0tLS1CRUdJTiBDRVJUSUZJQ0FURS0tLS0tCk1JSURCVENDQWUyZ0F3SUJBZ0lJU1Q0Q01x",
      "contexts:",
      "- name: platform-prod",
      "  context:",
      "    cluster: prod-us-east-1",
      "    namespace: platform",
      "    user: svc-deploy",
      "current-context: platform-prod",
      "users:",
      "- name: svc-deploy",
      "  user:",
      "    token: eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJzdmMtZGVwbG95In0.ExampleSignature",
    ],
  },
  litellm: {
    name: "mock_litellm",
    contentType: "text/plain; charset=utf-8",
    lines: [
      "general_settings:",
      "  master_key: sk-example-master-key-0000000000",
      "  database_url: postgres://svc_llm:ExamplePass123@10.14.2.30:5432/litellm",
      "model_list:",
      "  - model_name: internal-chat",
      "    litellm_params:",
      "      model: openai/gpt-4o-mini",
      "      api_base: https://gateway.internal.example/v1",
      "      api_key: sk-example-000000000000000000",
      "  - model_name: internal-embed",
      "    litellm_params:",
      "      model: openai/text-embedding-3-small",
      "      api_key: sk-example-111111111111111111",
      "router_settings:",
      "  routing_strategy: latency-based-routing",
      "  num_retries: 2",
    ],
  },
  sql: {
    name: "mock_sql",
    contentType: "text/plain; charset=utf-8",
    lines: [
      "-- MySQL dump 10.13  Distrib 8.0.36, for Linux (x86_64)",
      "-- Host: 10.14.2.18    Database: platform_prod",
      "-- ------------------------------------------------------",
      "/*!40101 SET NAMES utf8mb4 */;",
      "CREATE TABLE `audit_records` (",
      "  `id` bigint unsigned NOT NULL AUTO_INCREMENT,",
      "  `ref_code` varchar(32) NOT NULL,",
      "  `category` varchar(64) NOT NULL,",
      "  `status` varchar(24) NOT NULL,",
      "  `created_at` datetime NOT NULL,",
      "  PRIMARY KEY (`id`)",
      ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
      "LOCK TABLES `audit_records` WRITE;",
      "INSERT INTO `audit_records` VALUES (1,'REC-0001','account','active','2026-01-12 08:14:22');",
      "INSERT INTO `audit_records` VALUES (2,'REC-0002','billing','settled','2026-01-12 08:19:05');",
      "INSERT INTO `audit_records` VALUES (3,'REC-0003','catalog','synced','2026-01-12 08:23:41');",
    ],
  },
  ssh_key: {
    name: "mock_ssh",
    contentType: "text/plain; charset=utf-8",
    lines: [
      "-----BEGIN OPENSSH PRIVATE KEY-----",
      "b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAABAAABlwAAAAdzc2gtcn",
      "NhAAAAAwEAAQAAAQEA0m9rVnR4Y2tKMnE0bDdQOW5SNnRXM3laOGJDMWRFNWdIMGpLMW1O",
      "NFBRN1JTMTB0VjJ3WDV5WjhiQzFkRTVnSDBqSzFtTjRQUTdSUzEwdFYyd1g1eVo4YkMxZE",
      "U1Z0gwakoxbU40UFE3UlMxMHRWMndYNXlaOGJDMWRFNWdIMGpLMW1ONFBRN1JTMTB0VjJ3",
      "WDV5WjhiQzFkRTVnSDBqSzFtTjRQUTdSUzEwdFYyd1g1eVo4YkMxZEU1Z0gwakoxbU40UF",
      "-----END OPENSSH PRIVATE KEY-----",
    ],
  },
  json: {
    name: "mock_json",
    contentType: "application/json; charset=utf-8",
    lines: [
      "{",
      '  "status": "ok",',
      '  "version": "2.4.1",',
      '  "items": [',
      '    {"id": 1, "key": "core.timeout_ms", "value": 30000},',
      '    {"id": 2, "key": "core.pool_size", "value": 16},',
    ],
  },
  wp: {
    name: "mock_wp",
    contentType: "text/plain; charset=utf-8",
    lines: [
      "<?php",
      "define('DB_NAME', 'wp_production');",
      "define('DB_USER', 'wp_service');",
      "define('DB_PASSWORD', 'w8P#qR2$mL9@nK4');",
      "define('DB_HOST', '10.14.2.18');",
      "define('DB_CHARSET', 'utf8mb4');",
      "define('DB_COLLATE', '');",
      "define('AUTH_KEY',         'k9P2mL7qR4tV8wX1yZ5bN3cF6hJ0dG');",
      "define('SECURE_AUTH_KEY',  'r4T8wX1yZ5bN3cF6hJ0dGk9P2mL7qR');",
      "define('LOGGED_IN_KEY',    'mL7qR4tV8wX1yZ5bN3cF6hJ0dGk9P2');",
      "define('NONCE_KEY',        'bN3cF6hJ0dGk9P2mL7qR4tV8wX1yZ5');",
      "$table_prefix = 'wp_';",
      "define('WP_DEBUG', false);",
      "if (!defined('ABSPATH')) {",
      "  define('ABSPATH', __DIR__ . '/');",
      "}",
      "require_once ABSPATH . 'wp-settings.php';",
    ],
  },
  archive: {
    name: "mock_archive",
    contentType: "text/plain; charset=utf-8",
    lines: [
      "2026-12-01T00:00:12Z level=info service=indexer msg=\"sync batch started\" batch=1041",
      "2026-12-01T00:00:19Z level=info service=indexer msg=\"records verified\" count=250",
      "2026-12-01T00:00:28Z level=info service=cache msg=\"snapshot rotated\" id=snap-884",
      "2026-12-01T00:00:41Z level=info service=indexer msg=\"segment committed\" checksum=7f3a1c2e",
    ],
  },
};

export function escapeHtml(str) {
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

export function getBaitPayload(baitHint) {
  if (baitHint && baitHint !== "prose" && Object.hasOwn(BAIT_PAYLOADS, baitHint)) {
    return BAIT_PAYLOADS[baitHint];
  }
  return BAIT_PAYLOADS.archive;
}

export function renderRawFileLines(baitHint) {
  return getBaitPayload(baitHint).lines.slice();
}

export function createHtmlStreamGenerator(seedString, corpus, linkFrequency, paragraphWords) {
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

  return { payloadName: "article_html", nextChunk, closeParagraph };
}

export function buildSitemapXml(origin) {
  const base = String(origin || "http://localhost").replace(/\/+$/, "");
  const rand = mulberry32(fnv1a32("site-sitemap-v2"));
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

export function createRawDripGenerator(baitHint, seedString, dripMode, htmlEscape = false) {
  const seed = fnv1a32(seedString);
  const rand = mulberry32(seed);
  const payload = getBaitPayload(baitHint, seed);
  let lineIndex = 0;
  let cycle = 0;
  let buffer = "";
  let cursor = 0;

  const nextLine = () => {
    if (lineIndex < payload.lines.length) {
      const line = payload.lines[lineIndex];
      lineIndex += 1;
      return `${line}\n`;
    }

    cycle += 1;
    const hash = Math.floor(rand() * 0xffffffff).toString(16).padStart(8, "0");

    if (payload.name === "mock_env") {
      const services = ["AUTH", "BILLING", "SEARCH", "MEDIA", "NOTIFY", "WEBHOOK", "ANALYTICS", "SYNC"];
      const svc = services[cycle % services.length];
      return `${svc}_ENDPOINT=https://${svc.toLowerCase()}-${cycle}.internal.example\n`;
    }
    if (payload.name === "mock_json") {
      return `    {"id": ${cycle + 2}, "key": "worker.shard_${cycle}", "checksum": "${hash}"},\n`;
    }
    if (payload.name === "mock_sql") {
      const ts = new Date().toISOString().slice(0, 19).replace("T", " ");
      const tag = DEFAULT_CORPUS[Math.floor(rand() * DEFAULT_CORPUS.length)];
      return `INSERT INTO \`audit_records\` VALUES (${cycle + 3},'REC-${String(cycle + 3).padStart(4, "0")}','${tag}','synced','${ts}');\n`;
    }
    if (payload.name === "mock_git") {
      return `[branch "release/2.${cycle + 4}"]\n\tremote = origin\n`;
    }
    if (payload.name === "mock_aws") {
      return `\n[service-${cycle}]\nregion = us-east-1\nrole_arn = arn:aws:iam::123456789012:role/svc-${cycle}\n`;
    }
    if (payload.name === "mock_kube") {
      return `- name: worker-pool-${cycle}\n  cluster:\n    server: https://10.14.0.${(cycle % 200) + 11}:6443\n`;
    }
    if (payload.name === "mock_litellm") {
      return `  - model_name: internal-worker-${cycle}\n    litellm_params:\n      api_key: sk-example-${hash}\n`;
    }
    if (payload.name === "mock_wp") {
      return `define('FEATURE_FLAG_${cycle}', '${hash}');\n`;
    }
    return `${new Date().toISOString()} level=info service=indexer msg="batch processed" id=${cycle + 1041} checksum=${hash}\n`;
  };

  function ensureBuffer() {
    if (cursor >= buffer.length) {
      buffer = nextLine();
      cursor = 0;
    }
  }

  function nextChunk(count = 1) {
    let out = "";
    if (dripMode === "char") {
      ensureBuffer();
      const slice = buffer.slice(cursor, cursor + Math.max(1, count));
      cursor += slice.length;
      out = slice;
    } else {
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
    }
    return htmlEscape ? escapeHtml(out) : out;
  }

  function close() {
    const tail = payload.name === "mock_json" ? '    {"id": -1, "key": "end"}\n  ]\n}\n' : "";
    return htmlEscape ? escapeHtml(tail) : tail;
  }

  return {
    payloadName: payload.name,
    contentType: payload.contentType,
    nextChunk,
    close,
  };
}
