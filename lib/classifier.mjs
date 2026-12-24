import net from "node:net";

const MAX_STRIKE_ENTRIES = 20000;

export function normalizeIp(rawIp) {
  if (!rawIp) return "";
  const trimmed = String(rawIp).trim();
  if (trimmed.toLowerCase().startsWith("::ffff:")) {
    const candidate = trimmed.slice(7);
    if (net.isIP(candidate) === 4) return candidate;
  }
  return trimmed;
}

export function isPrivateIp(rawIp) {
  const ip = normalizeIp(rawIp);
  const kind = net.isIP(ip);
  if (kind === 4) {
    const parts = ip.split(".").map((p) => Number.parseInt(p, 10));
    if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0 && parts[2] === 2) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }
  if (kind === 6) {
    const lower = ip.toLowerCase();
    if (lower === "::1" || lower === "::") return true;
    if (lower.startsWith("fc") || lower.startsWith("fd")) return true;
    if (lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb")) {
      return true;
    }
    return false;
  }
  return true;
}

export function extractClientIp(req, trustProxy) {
  const socketIp = normalizeIp(req.socket?.remoteAddress || "") || "0.0.0.0";
  if (!trustProxy) return socketIp;

  const cfIp = normalizeIp(req.headers["cf-connecting-ip"] || "");
  if (cfIp && net.isIP(cfIp) !== 0 && !isPrivateIp(cfIp)) {
    return cfIp;
  }

  const xff = req.headers["x-forwarded-for"];
  if (xff) {
    const first = normalizeIp(String(xff).split(",")[0] || "");
    if (first && net.isIP(first) !== 0 && !isPrivateIp(first)) {
      return first;
    }
  }

  return socketIp;
}

function expandIpv6(ip) {
  const halves = ip.split("::");
  const left = halves[0] ? halves[0].split(":").filter(Boolean) : [];
  const right = halves.length > 1 && halves[1] ? halves[1].split(":").filter(Boolean) : [];
  const missing = Math.max(0, 8 - (left.length + right.length));
  const full = [...left, ...Array(missing).fill("0"), ...right];
  return full.slice(0, 8).map((block) => block.padStart(4, "0").toLowerCase());
}

export function computeSubnet(rawIp) {
  const ip = normalizeIp(rawIp);
  const kind = net.isIP(ip);
  if (kind === 4) {
    const parts = ip.split(".");
    return `${parts[0]}.${parts[1]}.${parts[2]}`;
  }
  if (kind === 6) {
    const blocks = expandIpv6(ip);
    return blocks.slice(0, 4).join("-");
  }
  return "unknown";
}

const MAZE_PREFIX_RE = /^\/(archive|records|internal-index|datasets|catalog|ledger|docs)\//i;

const SECRET_ENV_RE = /(\/|^)\.(env|aws|azure|kube|docker|ssh|htpasswd|netrc|npmrc|pypirc)(\/|$|\.|~)|(^|\/)(env|__env|env-config|runtime-env|runtime-config|app-config|firebase-config|aws-config|credentials?|secrets?|api-keys|keys|tokens|service[-_]?account|gcp[-_]?(sa|key)|oauth|config\.(env|js|php|ya?ml|json))(\.[a-z0-9]+)*$/i;
const GIT_RE = /(\/|^)\.(git|svn|hg)(\/|$)|(^|\/)git-credentials/i;
const AWS_RE = /(\/|^)\.aws(\/|$)|aws[_-]?(s3[_-]?)?(config|credentials|exports)|vertex|bedrock/i;
const KUBE_RE = /(\/|^)\.kube(\/|$)|kubeconfig|serviceaccount|\/api\/v1\/namespaces/i;
const LITELLM_RE = /litellm|mcp|\/sse(\/|$)|claude_desktop_config|opencode|cline_mcp_settings|\/\.well-known\/(tdmrep\.json|ai-plugin\.json)|^\/ai\/(site-profile|agent|llms?)/i;
const SQL_RE = /\.(sql|sql\.gz|sqlite3?|dump)$|(^|\/)(backup|dump|database|db|site|www|archive)[a-z0-9_-]*\.(zip|rar|7z|tar|tar\.gz|tgz|gz|sql)$|\/(phpmyadmin|pma|myadmin|sqladmin|dbadmin|adminer)/i;
const SSH_KEY_RE = /(^|\/)(id_rsa|id_ed25519|id_ecdsa|passwd-s3fs|service\.pwd|oauth-private\.key)(\.pub)?$|\.(pem|p12|pfx|ppk|kdbx|tfstate|tfvars)(\.backup)?$/i;
const WP_CONFIG_RE = /(wp-config\.php|xmlrpc\.php)/i;
const WP_CMS_RE = /\/wp-(admin|includes?|login|content|json|cron|config|signup|trackback|activate|links-opml|[a-z-]+\.php)|xmlrpc|^\/([a-z0-9-]+\/)?(wordpress|wp)(\/|$)|^\/(administrator\/|sites\/default\/|readme\.html)/i;
const API_LLM_RE = /\/(actuator|graphql|api\/v[0-9]|v[0-9]\/|v2\/_catalog|rest\/api)/i;
const SHELL_DEBUG_RE = /phpinfo|(^|\/)(info|pinfo|infos|php|phpversion|shell|cmd|c99|wso|up|upload|debug|editor|alfa|ioxi-o)\.php$|^\/(_profiler|_ignition|_debugbar|telescope|livewire\/update|debug(\/|$)|trace\.axd|elmah\.axd|vendor\/(phpunit|composer|laravel|symfony|bin)|storage\/logs\/)|(^|\/)[a-z0-9_.-]*(debug|laravel|error|access)\.log$/i;
const APPLIANCE_RE = /^\/(cgi-bin|php-cgi|HNAP1|boaform|goform|SDK|webadmin|admingui|ecp|owa|RDWeb|autodiscover|global-protect|\+CSCOE\+|WebInterface|fortisandbox|jmx-console|web-console|invoker|solr|zabbix|pentaho|geoserver|jeecg-boot|sitecore|_vti_[a-z]+|jenkins|nacos|druid|struts|manager\/html|names\.nsf|console\/login|_cluster|_cat|_nodes)(\/|$|\.|\?)|\.(asp|aspx|ashx|asmx|axd|jsp|jspx|jspa|action|do|cfm|cfc|nsf|rsp|exe|dll)$/i;
const INJECTION_QUERY_RE = /(allow_url_include|auto_prepend_file|php:\/\/|jndi:|rest_route=|union(\s|%20|\+|\/\*)+(all(\s|%20|\+)+)?select|sleep\(|benchmark\(|information_schema|<script|%3cscript|onerror=|\/bin\/(ba)?sh|base64_decode|eval\(|system\(|passthru|\.\.\/|%2e%2e)/i;
const INJECTION_RAW_RE = /(%2e%2e|\.%2e|%2e\.|%c0%ae|%c0%af|%252e|%25%32%65|%00)/i;

const RAW_FILE_VIEW_RE = /(\/|^)\.(env|git|aws|kube|ssh|htpasswd|netrc|npmrc|pypirc)(\/|$|\.|~)|\.(ya?ml|json|sql|sql\.gz|sqlite3?|dump|key|pem|p12|pfx|ini|conf|cfg|log|bak|old|swp|txt|env|toml|xml)$/i;
const LOGIN_VIEW_RE = /^\/(wp-login\.php|wp-admin|admin|login|signin|sign-in|administrator|phpmyadmin|pma|adminer|console\/login|user\/login|account\/login)(\/|$|\.)/i;

const SECURITY_SCANNER_UA_RE = /(censys|shadowserver|shodan|zgrab|masscan|nmap|nuclei|nikto|sqlmap|acunetix|nessus|qualys|dirbuster|gobuster|ffuf|wfuzz)/i;
const AI_BOT_UA_RE = /(gptbot|chatgpt-user|oai-searchbot|claudebot|claude-web|anthropic-ai|bytespider|ccbot|perplexitybot|amazonbot|meta-externalagent|diffbot|omgili|google-extended|applebot-extended|cohere-ai|ai2bot)/i;
const GENERIC_BOT_UA_RE = /(bot|crawler|spider|scraper|curl|wget|python-requests|python-urllib|httpx|aiohttp|go-http-client|java\/|okhttp|axios|node-fetch|libwww-perl|scrapy|headlesschrome|phantomjs)/i;
const CLAIMS_BROWSER_RE = /(mozilla|chrome|safari|firefox)/i;

export function classifyRequest(pathname, queryString, rawUrl, userAgent, headers) {
  const pathStr = String(pathname || "/");
  const queryStr = String(queryString || "");
  const rawStr = String(rawUrl || pathStr);
  const ua = String(userAgent || "");
  const accept = String(headers?.accept || "");
  const hasAcceptLang = Boolean(headers?.["accept-language"]);

  let attackType = "Generic Probe / Visitor";
  let baitHint = "prose";
  let isHighConfidenceThreat = false;

  if (INJECTION_QUERY_RE.test(queryStr) || INJECTION_RAW_RE.test(rawStr)) {
    attackType = "Traversal & Injection Probe";
    baitHint = "env";
    isHighConfidenceThreat = true;
  } else if (GIT_RE.test(pathStr)) {
    attackType = "Credential & Secret Discovery";
    baitHint = "git";
    isHighConfidenceThreat = true;
  } else if (AWS_RE.test(pathStr)) {
    attackType = "Credential & Secret Discovery";
    baitHint = "aws";
    isHighConfidenceThreat = true;
  } else if (KUBE_RE.test(pathStr)) {
    attackType = "Credential & Secret Discovery";
    baitHint = "kube";
    isHighConfidenceThreat = true;
  } else if (SSH_KEY_RE.test(pathStr)) {
    attackType = "Credential & Secret Discovery";
    baitHint = "ssh_key";
    isHighConfidenceThreat = true;
  } else if (LITELLM_RE.test(pathStr)) {
    attackType = "API & LLM/MCP Probing";
    baitHint = "litellm";
    isHighConfidenceThreat = true;
  } else if (SQL_RE.test(pathStr)) {
    attackType = "Credential & Secret Discovery";
    baitHint = "sql";
    isHighConfidenceThreat = true;
  } else if (SECRET_ENV_RE.test(pathStr)) {
    attackType = "Credential & Secret Discovery";
    baitHint = "env";
    isHighConfidenceThreat = true;
  } else if (WP_CONFIG_RE.test(pathStr)) {
    attackType = "WordPress / CMS Enumeration";
    baitHint = "wp";
    isHighConfidenceThreat = true;
  } else if (WP_CMS_RE.test(pathStr)) {
    attackType = "WordPress / CMS Enumeration";
    baitHint = "wp";
    isHighConfidenceThreat = true;
  } else if (SHELL_DEBUG_RE.test(pathStr)) {
    attackType = "Web Shell & Framework Debug";
    baitHint = "env";
    isHighConfidenceThreat = true;
  } else if (APPLIANCE_RE.test(pathStr)) {
    attackType = "Appliance & Enterprise Exploit";
    baitHint = "json";
    isHighConfidenceThreat = true;
  } else if (API_LLM_RE.test(pathStr)) {
    attackType = "API & LLM/MCP Probing";
    baitHint = "json";
    isHighConfidenceThreat = true;
  } else if (AI_BOT_UA_RE.test(ua)) {
    attackType = "AI Scraper / Bot Crawler";
    baitHint = "archive";
  } else if (MAZE_PREFIX_RE.test(pathStr)) {
    attackType = "Tarpit Maze Navigation";
    baitHint = "prose";
  }

  const isImpostorBrowser =
    CLAIMS_BROWSER_RE.test(ua) && (!hasAcceptLang || accept.trim() === "*/*");

  let attackerTier = "Browser / Human-Like";
  if (SECURITY_SCANNER_UA_RE.test(ua)) {
    attackerTier = "Tier 1 (Security / Research Scanner)";
    isHighConfidenceThreat = true;
  } else if (AI_BOT_UA_RE.test(ua)) {
    attackerTier = "Tier 2 (Cloud / AI Infrastructure)";
  } else if (isImpostorBrowser) {
    attackerTier = "Tier 3 (Spoofed Browser / Masked Script)";
  } else if (GENERIC_BOT_UA_RE.test(ua) || !ua || isHighConfidenceThreat) {
    attackerTier = "Tier 3 (Automated Script / Scanner)";
  }

  const prefersHtml =
    accept.toLowerCase().includes("text/html") ||
    accept.toLowerCase().includes("application/xhtml");

  const isRawFileProbe =
    RAW_FILE_VIEW_RE.test(pathStr) ||
    WP_CONFIG_RE.test(pathStr) ||
    /(^|\/)(kubeconfig|credentials?|id_rsa|id_ed25519|phpinfo\.php|composer\.json|package\.json|dockerfile)$/i.test(pathStr) ||
    API_LLM_RE.test(pathStr) ||
    LITELLM_RE.test(pathStr);

  const isLoginProbe = !isRawFileProbe && LOGIN_VIEW_RE.test(pathStr);

  return {
    attackType,
    baitHint,
    isHighConfidenceThreat,
    isImpostorBrowser,
    attackerTier,
    prefersHtml,
    isRawFileProbe,
    isLoginProbe,
  };
}

export function createStrikeTracker(windowSec, threshold) {
  const windowMs = Math.max(1000, (Number(windowSec) || 60) * 1000);
  const limit = Math.max(1, Number(threshold) || 4);
  const buckets = new Map();

  const cleanup = () => {
    const cutoff = Date.now() - windowMs;
    for (const [key, entry] of buckets) {
      if (entry.resetAt <= cutoff) {
        buckets.delete(key);
      }
    }
  };

  const timer = setInterval(cleanup, Math.min(windowMs, 60000));
  timer.unref?.();

  function recordHit(subnet) {
    const now = Date.now();
    let entry = buckets.get(subnet);
    if (!entry || now - entry.resetAt >= windowMs) {
      if (buckets.size >= MAX_STRIKE_ENTRIES) {
        cleanup();
        if (buckets.size >= MAX_STRIKE_ENTRIES) {
          const firstKey = buckets.keys().next().value;
          if (firstKey !== undefined) buckets.delete(firstKey);
        }
      }
      entry = { count: 0, resetAt: now };
      buckets.set(subnet, entry);
    }
    entry.count += 1;
    return {
      hits: entry.count,
      isBadBot: entry.count >= limit,
    };
  }

  function getFlaggedCount() {
    const now = Date.now();
    let count = 0;
    for (const entry of buckets.values()) {
      if (now - entry.resetAt < windowMs && entry.count >= limit) {
        count += 1;
      }
    }
    return count;
  }

  function close() {
    clearInterval(timer);
  }

  return { recordHit, getFlaggedCount, close };
}
