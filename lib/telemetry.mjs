import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { computeSubnet, isPrivateIp, normalizeIp } from "./classifier.mjs";

const SLOT_MINUTES = 30;
const SLOT_COUNT = 48;
const MAX_GEO_CACHE = 5000;
const BROWSER_STALE_MS = 45000;
const GEO_MAX_PER_MIN = 40;

function incrementMap(map, key, amount = 1) {
  const k = key || "Unknown";
  map.set(k, (map.get(k) || 0) + amount);
}

function topEntries(map, limit) {
  return Array.from(map.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([label, value]) => ({ label, value }));
}

function eventDedupKey(ev) {
  if (ev.sessionId) return `sid:${ev.sessionId}`;
  return `${ev.timestamp}|${ev.ip}|${ev.path}|${ev.durationSeconds}|${ev.bytesSent}`;
}

function getSlotKey(tsMs) {
  const d = new Date(tsMs);
  const minute = d.getUTCMinutes() < SLOT_MINUTES ? "00" : "30";
  const iso = d.toISOString();
  return `${iso.slice(0, 13)}:${minute}`;
}

export function createTelemetry({
  maxEvents = 10000,
  geoipEnabled = true,
  dataDir = "",
  maxConcurrentStreams = 200,
  serverTarpit = true,
  initialWhitelist = [],
  getFlaggedSubnets = () => 0,
}) {
  const events = [];
  const activeStreams = new Map();
  const browserSessions = new Map();
  const seenJsSids = new Set();
  const seenMinerSids = new Set();
  const geoCache = new Map();
  const geoPending = new Set();
  const slotPeaks = new Map();

  const envWhitelist = new Set();
  for (const raw of initialWhitelist) {
    const clean = normalizeIp(raw);
    if (clean && net.isIP(clean) !== 0) envWhitelist.add(clean);
  }
  const dynamicWhitelist = new Set();

  let geoTokens = GEO_MAX_PER_MIN;
  let firstTimestamp = null;
  let peakHashrateKHs = 0;

  const eventsFilePath = dataDir ? path.join(dataDir, "events.jsonl") : "";
  const whitelistFilePath = dataDir ? path.join(dataDir, "whitelist.json") : "";

  function hydrateCountersFromEvent(ev) {
    if (!firstTimestamp || ev.timestamp < firstTimestamp) {
      firstTimestamp = ev.timestamp;
    }
    const sidKey = ev.sessionId || `${ev.timestamp}|${ev.ip}`;
    if (ev.jsExecuted && (seenJsSids.size < 20000 || seenJsSids.has(sidKey))) {
      seenJsSids.add(sidKey);
    }
    if (ev.minerStarted && (seenMinerSids.size < 20000 || seenMinerSids.has(sidKey))) {
      seenMinerSids.add(sidKey);
    }
    const rate = Number(ev.reportedHashrateKHs) || 0;
    if (rate > peakHashrateKHs) {
      peakHashrateKHs = Number(rate.toFixed(2));
    }
  }

  function rebuildCounters() {
    firstTimestamp = null;
    seenJsSids.clear();
    seenMinerSids.clear();
    peakHashrateKHs = 0;
    for (const ev of events) {
      hydrateCountersFromEvent(ev);
    }
  }

  function normalizeLoadedEvent(raw) {
    if (!raw || typeof raw !== "object" || !raw.timestamp) return null;
    const ip = normalizeIp(raw.ip || "0.0.0.0") || "0.0.0.0";
    const tsDate = new Date(raw.timestamp);
    const timestamp = Number.isFinite(tsDate.getTime()) ? tsDate.toISOString() : String(raw.timestamp);
    return {
      sessionId: raw.sessionId ? String(raw.sessionId) : "",
      timestamp,
      host: String(raw.host || "unknown"),
      path: String(raw.path || "/"),
      method: String(raw.method || "GET"),
      ip,
      subnet: raw.subnet ? String(raw.subnet) : computeSubnet(ip),
      country: String(raw.country || "UNKNOWN"),
      city: String(raw.city || "UNKNOWN"),
      isp: String(raw.isp || "UNKNOWN"),
      userAgent: String(raw.userAgent || "").slice(0, 260),
      attackType: String(raw.attackType || "Generic Probe / Visitor"),
      attackerTier: String(raw.attackerTier || "Browser / Human-Like"),
      isImpostorBrowser: Boolean(raw.isImpostorBrowser),
      isBadBot: Boolean(raw.isBadBot),
      released: Boolean(raw.released),
      statusCode: Number(raw.statusCode) || 200,
      payload: String(raw.payload || "static_html"),
      durationSeconds: Math.max(0, Number(raw.durationSeconds) || 0),
      bytesSent: Math.max(0, Number(raw.bytesSent) || 0),
      status: String(raw.status || "Completed"),
      jsExecuted: Boolean(raw.jsExecuted),
      minerStarted: Boolean(raw.minerStarted),
      reportedHashrateKHs: Math.max(0, Number(raw.reportedHashrateKHs) || 0),
    };
  }

  function rewriteEventsDisk() {
    if (!eventsFilePath) return;
    try {
      const tmpPath = `${eventsFilePath}.tmp`;
      const content = events.length
        ? `${events.map((ev) => JSON.stringify(ev)).join("\n")}\n`
        : "";
      fs.writeFileSync(tmpPath, content, "utf8");
      fs.renameSync(tmpPath, eventsFilePath);
    } catch (err) {
      console.warn("[telemetry] Failed to rewrite events.jsonl:", err?.message || err);
    }
  }

  function saveWhitelistDisk() {
    if (!whitelistFilePath) return;
    try {
      const tmpPath = `${whitelistFilePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(Array.from(dynamicWhitelist), null, 2), "utf8");
      fs.renameSync(tmpPath, whitelistFilePath);
    } catch (err) {
      console.warn("[telemetry] Failed to save whitelist.json:", err?.message || err);
    }
  }

  function isWhitelisted(rawIp) {
    const ip = normalizeIp(rawIp);
    if (!ip) return false;
    return envWhitelist.has(ip) || dynamicWhitelist.has(ip);
  }

  function getWhitelist() {
    const all = Array.from(new Set([...envWhitelist, ...dynamicWhitelist])).sort();
    return {
      ips: all,
      envIps: Array.from(envWhitelist).sort(),
      dynamicIps: Array.from(dynamicWhitelist).sort(),
    };
  }

  if (dataDir) {
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      if (fs.existsSync(whitelistFilePath)) {
        const parsedWl = JSON.parse(fs.readFileSync(whitelistFilePath, "utf8"));
        if (Array.isArray(parsedWl)) {
          for (const raw of parsedWl) {
            const clean = normalizeIp(raw);
            if (clean && net.isIP(clean) !== 0) dynamicWhitelist.add(clean);
          }
        }
      }
      if (fs.existsSync(eventsFilePath)) {
        const raw = fs.readFileSync(eventsFilePath, "utf8");
        const lines = raw.split(/\r?\n/).filter(Boolean);
        const start = Math.max(0, lines.length - maxEvents);
        for (let i = start; i < lines.length; i += 1) {
          try {
            const parsed = normalizeLoadedEvent(JSON.parse(lines[i]));
            if (parsed && !isWhitelisted(parsed.ip)) {
              events.push(parsed);
              hydrateCountersFromEvent(parsed);
            }
          } catch {
            // Skip corrupted lines.
          }
        }
      }
    } catch (err) {
      console.warn("[telemetry] Failed to initialize DATA_DIR:", err?.message || err);
    }
  }

  const refillTimer = setInterval(() => {
    geoTokens = GEO_MAX_PER_MIN;
    const cutoff = Date.now() - BROWSER_STALE_MS;
    for (const [sid, session] of browserSessions) {
      if (session.lastSeen < cutoff) {
        browserSessions.delete(sid);
      }
    }
    const oldestSlot = getSlotKey(Date.now() - (SLOT_COUNT + 2) * SLOT_MINUTES * 60000);
    for (const key of slotPeaks.keys()) {
      if (key < oldestSlot) slotPeaks.delete(key);
    }
  }, 60000);
  refillTimer.unref?.();

  function addWhitelistIp(rawIp) {
    const ip = normalizeIp(rawIp);
    if (!ip || net.isIP(ip) === 0) {
      throw new Error("Invalid IPv4 or IPv6 address");
    }
    dynamicWhitelist.add(ip);
    saveWhitelistDisk();

    let purged = 0;
    for (let i = events.length - 1; i >= 0; i -= 1) {
      if (normalizeIp(events[i].ip) === ip) {
        events.splice(i, 1);
        purged += 1;
      }
    }
    for (const [sid, active] of activeStreams) {
      if (normalizeIp(active.ip) === ip) {
        activeStreams.delete(sid);
        purged += 1;
      }
    }
    for (const [sid, session] of browserSessions) {
      if (normalizeIp(session.ip) === ip) {
        browserSessions.delete(sid);
      }
    }

    if (purged > 0) {
      rebuildCounters();
      rewriteEventsDisk();
    }

    return { ip, purged, whitelist: getWhitelist() };
  }

  function removeWhitelistIp(rawIp) {
    const ip = normalizeIp(rawIp);
    if (!ip || net.isIP(ip) === 0) {
      throw new Error("Invalid IPv4 or IPv6 address");
    }
    if (envWhitelist.has(ip) && !dynamicWhitelist.has(ip)) {
      throw new Error("IP is pinned via WHITELIST_IPS environment variable");
    }
    dynamicWhitelist.delete(ip);
    saveWhitelistDisk();
    return { ip, whitelist: getWhitelist() };
  }

  function appendEventDisk(event) {
    if (!eventsFilePath) return;
    fs.appendFile(eventsFilePath, `${JSON.stringify(event)}\n`, "utf8", () => {
      // Best-effort async append.
    });
  }

  function trimEvents() {
    if (events.length > maxEvents) {
      events.splice(0, events.length - maxEvents);
    }
  }

  function recordPeakStream() {
    const key = getSlotKey(Date.now());
    const current = activeStreams.size;
    const prev = slotPeaks.get(key) || 0;
    if (current > prev) slotPeaks.set(key, current);
  }

  function backfillGeo(subnet, geo) {
    for (let i = events.length - 1; i >= 0 && i >= events.length - 500; i -= 1) {
      const ev = events[i];
      if (ev.subnet === subnet && ev.country === "UNKNOWN") {
        ev.country = geo.country;
        ev.city = geo.city;
        ev.isp = geo.isp;
      }
    }
  }

  function lookupGeoAsync(ip, subnet) {
    if (!geoipEnabled || !ip || isPrivateIp(ip)) return;
    if (geoCache.has(subnet) || geoPending.has(subnet)) return;
    if (geoTokens <= 0) return;

    geoTokens -= 1;
    geoPending.add(subnet);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2000);
    timeout.unref?.();

    fetch(`http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,city,isp`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && data.status === "success") {
          const geo = {
            country: data.country || "UNKNOWN",
            city: data.city || "UNKNOWN",
            isp: data.isp || "UNKNOWN",
          };
          if (geoCache.size >= MAX_GEO_CACHE) {
            const firstKey = geoCache.keys().next().value;
            if (firstKey !== undefined) geoCache.delete(firstKey);
          }
          geoCache.set(subnet, geo);
          backfillGeo(subnet, geo);
        }
      })
      .catch(() => {
        // Ignore GeoIP failures cleanly.
      })
      .finally(() => {
        clearTimeout(timeout);
        geoPending.delete(subnet);
      });
  }

  function getCachedGeo(ip, subnet) {
    if (isPrivateIp(ip)) {
      return { country: "LOCAL", city: "Private Network", isp: "Local / Private" };
    }
    const cached = geoCache.get(subnet);
    if (cached) return cached;
    lookupGeoAsync(ip, subnet);
    return { country: "UNKNOWN", city: "UNKNOWN", isp: "UNKNOWN" };
  }

  function recordEvent(rawEvent) {
    const ip = normalizeIp(rawEvent.ip || "0.0.0.0") || "0.0.0.0";
    if (isWhitelisted(ip)) return null;

    const geo = getCachedGeo(ip, rawEvent.subnet);
    const ts = rawEvent.timestamp || new Date().toISOString();
    const ev = {
      sessionId: rawEvent.sessionId || "",
      timestamp: ts,
      host: rawEvent.host || "unknown",
      path: rawEvent.path || "/",
      method: rawEvent.method || "GET",
      ip,
      subnet: rawEvent.subnet || "unknown",
      country: rawEvent.country || geo.country,
      city: rawEvent.city || geo.city,
      isp: rawEvent.isp || geo.isp,
      userAgent: String(rawEvent.userAgent || "").slice(0, 260),
      attackType: rawEvent.attackType || "Generic Probe / Visitor",
      attackerTier: rawEvent.attackerTier || "Browser / Human-Like",
      isImpostorBrowser: Boolean(rawEvent.isImpostorBrowser),
      isBadBot: Boolean(rawEvent.isBadBot),
      released: Boolean(rawEvent.released),
      statusCode: rawEvent.statusCode || 200,
      payload: rawEvent.payload || "static_html",
      durationSeconds: Math.max(0, Number(rawEvent.durationSeconds) || 0),
      bytesSent: Math.max(0, Number(rawEvent.bytesSent) || 0),
      status: rawEvent.status || "Completed",
      jsExecuted: Boolean(rawEvent.jsExecuted),
      minerStarted: Boolean(rawEvent.minerStarted),
      reportedHashrateKHs: Math.max(0, Number(rawEvent.reportedHashrateKHs) || 0),
    };

    if (!firstTimestamp || ts < firstTimestamp) {
      firstTimestamp = ts;
    }

    events.push(ev);
    trimEvents();
    appendEventDisk(ev);
    return ev;
  }

  function startStream(meta) {
    const ip = normalizeIp(meta.ip || "0.0.0.0") || "0.0.0.0";
    if (isWhitelisted(ip)) return null;

    const geo = getCachedGeo(ip, meta.subnet);
    const record = {
      sessionId: meta.sessionId,
      ip,
      subnet: meta.subnet,
      host: meta.host || "unknown",
      path: meta.path || "/",
      method: meta.method || "GET",
      userAgent: String(meta.userAgent || "").slice(0, 260),
      country: geo.country,
      city: geo.city,
      isp: geo.isp,
      attackType: meta.attackType || "Generic Probe / Visitor",
      attackerTier: meta.attackerTier || "Browser / Human-Like",
      isImpostorBrowser: Boolean(meta.isImpostorBrowser),
      isBadBot: Boolean(meta.isBadBot),
      payload: meta.payload || "article_html",
      statusCode: meta.statusCode || 200,
      startedAt: Date.now(),
      timestamp: new Date().toISOString(),
      bytesSent: 0,
      status: "In Pit",
      jsExecuted: false,
      minerStarted: false,
      reportedHashrateKHs: 0,
    };
    activeStreams.set(record.sessionId, record);
    recordPeakStream();
    return record;
  }

  function updateStreamBytes(sessionId, addedBytes) {
    const record = activeStreams.get(sessionId);
    if (record) {
      record.bytesSent += Math.max(0, Number(addedBytes) || 0);
    }
  }

  function finishStream(sessionId, exitStatus, finalBytes = null) {
    const record = activeStreams.get(sessionId);
    if (!record) return null;
    activeStreams.delete(sessionId);

    const durationSeconds = Math.max(0, Math.round((Date.now() - record.startedAt) / 1000));
    const bytesSent = finalBytes !== null ? Math.max(record.bytesSent, finalBytes) : record.bytesSent;
    const cachedGeo = geoCache.get(record.subnet);

    return recordEvent({
      sessionId: record.sessionId,
      timestamp: record.timestamp,
      host: record.host,
      path: record.path,
      method: record.method,
      ip: record.ip,
      subnet: record.subnet,
      country: cachedGeo?.country || record.country,
      city: cachedGeo?.city || record.city,
      isp: cachedGeo?.isp || record.isp,
      userAgent: record.userAgent,
      attackType: record.attackType,
      attackerTier: record.attackerTier,
      isImpostorBrowser: record.isImpostorBrowser,
      isBadBot: record.isBadBot,
      released: false,
      statusCode: record.statusCode,
      payload: record.payload,
      durationSeconds,
      bytesSent,
      status: exitStatus || "Completed",
      jsExecuted: record.jsExecuted,
      minerStarted: record.minerStarted,
      reportedHashrateKHs: record.reportedHashrateKHs,
    });
  }

  function recordBrowserBeacon(data, rawIp, subnet) {
    const ip = normalizeIp(rawIp);
    if (isWhitelisted(ip)) return;

    const sid = String(data?.sid || "").trim().slice(0, 64);
    if (!sid) return;
    if (browserSessions.size > 5000 && !browserSessions.has(sid)) {
      const cutoff = Date.now() - BROWSER_STALE_MS;
      for (const [k, v] of browserSessions) {
        if (v.lastSeen < cutoff) browserSessions.delete(k);
      }
      if (browserSessions.size > 5000) {
        const firstKey = browserSessions.keys().next().value;
        if (firstKey !== undefined) browserSessions.delete(firstKey);
      }
    }

    const rate = Number(data.hashrateKHs);
    const safeRate = Number.isFinite(rate) && rate >= 0 ? rate : 0;
    const isMining = Boolean(data.mining);
    const beaconPath = String(data.path || "/").slice(0, 160);
    const now = Date.now();

    if (seenJsSids.size < 20000 || seenJsSids.has(sid)) {
      seenJsSids.add(sid);
    }
    if (isMining && (seenMinerSids.size < 20000 || seenMinerSids.has(sid))) {
      seenMinerSids.add(sid);
    }

    browserSessions.set(sid, {
      sid,
      ip,
      subnet,
      path: beaconPath,
      lastSeen: now,
      mining: isMining,
      hashrateKHs: safeRate,
      userThreads: Math.max(0, Number.parseInt(data.userThreads, 10) || 0),
      feeThreads: Math.max(0, Number.parseInt(data.feeThreads, 10) || 0),
      wordsRendered: Math.max(0, Number.parseInt(data.wordsRendered, 10) || 0),
    });

    let liveTotalRate = 0;
    for (const s of browserSessions.values()) {
      if (s.mining) liveTotalRate += s.hashrateKHs;
    }
    if (liveTotalRate > peakHashrateKHs) {
      peakHashrateKHs = Number(liveTotalRate.toFixed(2));
    }

    let matched = null;
    for (const active of activeStreams.values()) {
      if (active.ip === ip && active.path === beaconPath) {
        matched = active;
      }
    }
    if (!matched) {
      for (const active of activeStreams.values()) {
        if (active.ip === ip) matched = active;
      }
    }
    if (!matched) {
      const twoMinAgo = now - 120000;
      for (let i = events.length - 1; i >= 0 && i >= events.length - 100; i -= 1) {
        const ev = events[i];
        const evMs = Date.parse(ev.timestamp);
        if (Number.isFinite(evMs) && evMs < twoMinAgo) break;
        if (ev.ip === ip && ev.path === beaconPath) {
          matched = ev;
          break;
        }
      }
    }
    if (matched) {
      matched.jsExecuted = true;
      if (isMining) {
        matched.minerStarted = true;
        if (safeRate > (matched.reportedHashrateKHs || 0)) {
          matched.reportedHashrateKHs = safeRate;
        }
      }
    }
  }

  function getDashboardData({ host = "", attackType = "", badBotsOnly = false, viewerIp = "" } = {}) {
    const now = Date.now();
    const staleCutoff = now - BROWSER_STALE_MS;
    for (const [sid, session] of browserSessions) {
      if (session.lastSeen < staleCutoff) {
        browserSessions.delete(sid);
      }
    }

    const hostFilter = String(host || "").trim();
    const typeFilter = String(attackType || "").trim();

    const availableHostsSet = new Set();
    const availableTypesSet = new Set();

    const targetsHits = new Map();
    const targetsSeconds = new Map();
    const targetsBytes = new Map();
    const subnetsHits = new Map();
    const subnetsSeconds = new Map();
    const subnetsBytes = new Map();
    const ispsHits = new Map();
    const ispsSeconds = new Map();
    const ispsBytes = new Map();
    const countries = new Map();
    const hosts = new Map();
    const attackTypes = new Map();
    const attackerTiers = new Map();

    const hourlyTrend = new Array(24).fill(0);
    const dailyLabels = [];
    const dailyMap = new Map();
    for (let d = 29; d >= 0; d -= 1) {
      const dateStr = new Date(now - d * 86400000).toISOString().slice(0, 10);
      dailyLabels.push(dateStr);
      dailyMap.set(dateStr, 0);
    }

    const slotStartMs = Math.floor(now / (SLOT_MINUTES * 60000)) * (SLOT_MINUTES * 60000) - (SLOT_COUNT - 1) * SLOT_MINUTES * 60000;
    const slotOrder = [];
    const slotData = new Map();
    for (let i = 0; i < SLOT_COUNT; i += 1) {
      const ms = slotStartMs + i * SLOT_MINUTES * 60000;
      const key = getSlotKey(ms);
      slotOrder.push(key);
      slotData.set(key, {
        label: key.slice(11, 16),
        trapped: 0,
        released: 0,
        peakStreams: slotPeaks.get(key) || 0,
        ips: new Map(),
      });
    }

    const uniqueIps = new Set();
    const uniqueSubnets = new Set();
    let totalHits = 0;
    let totalWastedSeconds = 0;
    let totalBytes = 0;
    let badBotHits = 0;
    let impostorCount = 0;
    const filteredEvents = [];

    const ingest = (ev, isActive = false) => {
      availableHostsSet.add(ev.host);
      availableTypesSet.add(ev.attackType);

      if (hostFilter && hostFilter !== "all" && ev.host !== hostFilter) return;
      if (typeFilter && typeFilter !== "all" && ev.attackType !== typeFilter) return;
      if (badBotsOnly && !ev.isBadBot) return;

      const dur = isActive ? Math.max(0, Math.round((now - ev.startedAt) / 1000)) : ev.durationSeconds;
      const bytes = ev.bytesSent;

      totalHits += 1;
      totalWastedSeconds += dur;
      totalBytes += bytes;
      uniqueIps.add(ev.ip);
      uniqueSubnets.add(ev.subnet);
      if (ev.isBadBot) badBotHits += 1;
      if (ev.isImpostorBrowser) impostorCount += 1;

      const targetPath = ev.path.split("?")[0] || "/";
      incrementMap(targetsHits, targetPath, 1);
      incrementMap(targetsSeconds, targetPath, dur);
      incrementMap(targetsBytes, targetPath, bytes);

      incrementMap(subnetsHits, ev.subnet, 1);
      incrementMap(subnetsSeconds, ev.subnet, dur);
      incrementMap(subnetsBytes, ev.subnet, bytes);

      incrementMap(ispsHits, ev.isp, 1);
      incrementMap(ispsSeconds, ev.isp, dur);
      incrementMap(ispsBytes, ev.isp, bytes);

      incrementMap(countries, ev.country, 1);
      incrementMap(hosts, ev.host, 1);
      incrementMap(attackTypes, ev.attackType, 1);
      incrementMap(attackerTiers, ev.attackerTier, 1);

      if (ev.timestamp && ev.timestamp.length >= 16) {
        const hour = Number.parseInt(ev.timestamp.slice(11, 13), 10);
        if (hour >= 0 && hour < 24) hourlyTrend[hour] += 1;

        const day = ev.timestamp.slice(0, 10);
        if (dailyMap.has(day)) dailyMap.set(day, dailyMap.get(day) + 1);

        const evMs = Date.parse(ev.timestamp);
        if (Number.isFinite(evMs)) {
          const sk = getSlotKey(evMs);
          const slot = slotData.get(sk);
          if (slot) {
            if (ev.released) slot.released += 1;
            else slot.trapped += 1;
            incrementMap(slot.ips, ev.ip, 1);
          }
        }
      }

      filteredEvents.push({
        timestamp: ev.timestamp,
        host: ev.host,
        path: targetPath,
        ip: ev.ip,
        subnet: ev.subnet,
        country: ev.country,
        city: ev.city,
        isp: ev.isp,
        userAgent: ev.userAgent,
        attackType: ev.attackType,
        attackerTier: ev.attackerTier,
        isImpostorBrowser: ev.isImpostorBrowser,
        isBadBot: ev.isBadBot,
        released: Boolean(ev.released),
        statusCode: ev.statusCode,
        payload: ev.payload,
        durationSeconds: dur,
        bytesSent: bytes,
        status: isActive ? "In Pit" : ev.status,
        jsExecuted: Boolean(ev.jsExecuted),
        minerStarted: Boolean(ev.minerStarted),
        reportedHashrateKHs: Math.max(0, Number(ev.reportedHashrateKHs) || 0),
      });
    };

    for (const ev of events) ingest(ev, false);
    for (const active of activeStreams.values()) ingest(active, true);

    filteredEvents.sort((a, b) => (a.timestamp < b.timestamp ? 1 : a.timestamp > b.timestamp ? -1 : 0));

    let activeMiners = 0;
    let totalHashrateKHs = 0;
    let totalMinerThreads = 0;
    for (const session of browserSessions.values()) {
      if (session.mining) {
        activeMiners += 1;
        totalHashrateKHs += session.hashrateKHs;
        totalMinerThreads += session.userThreads + session.feeThreads;
      }
    }

    const activeConnections = Array.from(activeStreams.values())
      .map((s) => ({
        sessionId: s.sessionId,
        ip: s.ip,
        subnet: s.subnet,
        host: s.host,
        path: s.path,
        country: s.country,
        isp: s.isp,
        attackType: s.attackType,
        payload: s.payload,
        userAgent: s.userAgent,
        elapsedSeconds: Math.max(0, Math.round((now - s.startedAt) / 1000)),
        bytesSent: s.bytesSent,
      }))
      .sort((a, b) => b.elapsedSeconds - a.elapsedSeconds);

    const slots24h = slotOrder.map((key) => {
      const slot = slotData.get(key);
      return {
        label: slot.label,
        trapped: slot.trapped,
        released: slot.released,
        peakStreams: slot.peakStreams,
        topIps: topEntries(slot.ips, 3),
      };
    });

    return {
      generatedAt: new Date().toISOString(),
      viewerIp: normalizeIp(viewerIp),
      whitelist: getWhitelist(),
      summary: {
        since: firstTimestamp,
        totalHits,
        totalWastedSeconds,
        totalBytes,
        currentlyTrapped: activeStreams.size,
        maxConcurrentStreams,
        activeBrowserSessions: browserSessions.size,
        activeMiners,
        totalHashrateKHs: Number(totalHashrateKHs.toFixed(2)),
        totalMinerThreads,
        totalJsSessions: seenJsSids.size,
        totalMinerStarts: seenMinerSids.size,
        peakHashrateKHs,
        uniqueIps: uniqueIps.size,
        uniqueSubnets: uniqueSubnets.size,
        badBotHits,
        flaggedSubnets: getFlaggedSubnets(),
        serverTarpit,
      },
      availableHosts: Array.from(availableHostsSet).sort(),
      availableAttackTypes: Array.from(availableTypesSet).sort(),
      charts: {
        topTargetsHits: topEntries(targetsHits, 15),
        topTargetsSeconds: topEntries(targetsSeconds, 15),
        topTargetsBytes: topEntries(targetsBytes, 15),
        topSubnetsHits: topEntries(subnetsHits, 10),
        topSubnetsSeconds: topEntries(subnetsSeconds, 10),
        topSubnetsBytes: topEntries(subnetsBytes, 10),
        topIspsHits: topEntries(ispsHits, 10),
        topIspsSeconds: topEntries(ispsSeconds, 10),
        topIspsBytes: topEntries(ispsBytes, 10),
        topCountries: topEntries(countries, 10),
        topHosts: topEntries(hosts, 15),
        attackTypes: topEntries(attackTypes, 12),
        attackerTiers: topEntries(attackerTiers, 10),
        impostorStats: [
          { label: "Impostor Browser", value: impostorCount },
          { label: "Consistent UA", value: Math.max(0, totalHits - impostorCount) },
        ],
        hourlyTrend: hourlyTrend.map((value, hour) => ({
          label: `${String(hour).padStart(2, "0")}:00`,
          value,
        })),
        dailyTrend: dailyLabels.map((label) => ({
          label,
          value: dailyMap.get(label) || 0,
        })),
        slots24h,
      },
      activeConnections,
      recentHits: filteredEvents.slice(0, 250),
    };
  }

  function buildStixBundle(range = "24h") {
    const rangeMap = {
      "7h": 7 * 3600000,
      "24h": 24 * 3600000,
      "30d": 30 * 86400000,
    };
    const windowMs = rangeMap[range] || rangeMap["24h"];
    const cutoffMs = Date.now() - windowMs;
    const byIp = new Map();

    const add = (ev) => {
      if (!ev.ip || isPrivateIp(ev.ip)) return;
      const evMs = Date.parse(ev.timestamp);
      if (!Number.isFinite(evMs) || evMs < cutoffMs) return;
      let agg = byIp.get(ev.ip);
      if (!agg) {
        agg = {
          ip: ev.ip,
          hits: 0,
          wastedSeconds: 0,
          firstSeen: ev.timestamp,
          lastSeen: ev.timestamp,
          attackTypes: new Set(),
        };
        byIp.set(ev.ip, agg);
      }
      agg.hits += 1;
      agg.wastedSeconds += Number(ev.durationSeconds) || 0;
      if (ev.timestamp < agg.firstSeen) agg.firstSeen = ev.timestamp;
      if (ev.timestamp > agg.lastSeen) agg.lastSeen = ev.timestamp;
      agg.attackTypes.add(ev.attackType);
    };

    for (const ev of events) add(ev);
    for (const active of activeStreams.values()) {
      add({ ...active, durationSeconds: Math.round((Date.now() - active.startedAt) / 1000) });
    }

    const nowIso = new Date().toISOString();
    const objects = Array.from(byIp.values()).map((agg, idx) => {
      const isV6 = agg.ip.includes(":");
      const pattern = isV6
        ? `[ipv6-addr:value = '${agg.ip}']`
        : `[ipv4-addr:value = '${agg.ip}']`;
      const types = Array.from(agg.attackTypes).join(", ");
      const idHash = `${agg.ip}-${idx}`.replace(/[^a-zA-Z0-9-]/g, "");
      return {
        type: "indicator",
        spec_version: "2.1",
        id: `indicator--tarpit-${idHash}`,
        created: nowIso,
        modified: nowIso,
        name: `Tarpit Source ${agg.ip}`,
        description: `Trapped ${agg.hits} time(s) (${agg.wastedSeconds}s wasted). Observed types: ${types}.`,
        indicator_types: ["malicious-activity"],
        pattern,
        pattern_type: "stix",
        valid_from: agg.firstSeen,
        labels: Array.from(agg.attackTypes),
      };
    });

    return {
      type: "bundle",
      id: `bundle--tarpit-${Date.now()}`,
      spec_version: "2.1",
      objects,
    };
  }

  function exportAllData() {
    return {
      ...getDashboardData(),
      events,
    };
  }

  function importEvents(rawText) {
    const trimmed = String(rawText || "").trim();
    if (!trimmed) {
      throw new Error("Empty import payload");
    }

    let candidates = null;
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        candidates = parsed;
      } else if (parsed && typeof parsed === "object") {
        if (Array.isArray(parsed.events)) {
          candidates = parsed.events;
        } else if (Array.isArray(parsed.recentHits)) {
          candidates = parsed.recentHits;
        }
      }
    } catch {
      // Fall back to JSONL parsing below.
    }

    if (!candidates) {
      const lines = trimmed.split(/\r?\n/).filter((line) => line.trim().length > 0);
      const parsedLines = [];
      for (const line of lines) {
        try {
          const obj = JSON.parse(line);
          if (obj && typeof obj === "object") parsedLines.push(obj);
        } catch {
          // Ignore non-JSON lines.
        }
      }
      if (parsedLines.length > 0) {
        candidates = parsedLines;
      }
    }

    if (!candidates || candidates.length === 0) {
      throw new Error("No valid events found in JSON/JSONL file");
    }

    const existingKeys = new Set(events.map(eventDedupKey));
    let imported = 0;
    let skipped = 0;

    for (const raw of candidates) {
      const ev = normalizeLoadedEvent(raw);
      if (!ev || isWhitelisted(ev.ip)) {
        skipped += 1;
        continue;
      }
      const key = eventDedupKey(ev);
      if (existingKeys.has(key)) {
        skipped += 1;
        continue;
      }
      existingKeys.add(key);
      events.push(ev);
      imported += 1;
    }

    if (imported > 0) {
      events.sort((a, b) => (a.timestamp < b.timestamp ? -1 : a.timestamp > b.timestamp ? 1 : 0));
      trimEvents();
      rebuildCounters();
      rewriteEventsDisk();
    }

    return {
      imported,
      skipped,
      total: events.length,
    };
  }

  function reset() {
    events.length = 0;
    browserSessions.clear();
    slotPeaks.clear();
    rebuildCounters();
    if (eventsFilePath) {
      try {
        fs.writeFileSync(eventsFilePath, "", "utf8");
      } catch {
        // Ignore truncate errors.
      }
    }
  }

  function close() {
    clearInterval(refillTimer);
  }

  return {
    isWhitelisted,
    getWhitelist,
    addWhitelistIp,
    removeWhitelistIp,
    recordEvent,
    startStream,
    updateStreamBytes,
    finishStream,
    recordBrowserBeacon,
    getDashboardData,
    exportAllData,
    importEvents,
    buildStixBundle,
    getActiveCount: () => activeStreams.size,
    reset,
    close,
  };
}
