(function () {
  "use strict";

  const BASE = document.body.getAttribute("data-base") || "";
  const TOKEN = new URLSearchParams(location.search).get("token") || "";
  const PALETTE = ["#38bdf8", "#10b981", "#f59e0b", "#f43f5e", "#a78bfa", "#22d3ee", "#fb7185", "#84cc16", "#fb923c", "#60a5fa"];

  const metrics = { targets: "Hits", subnets: "Hits", isps: "Hits" };
  let autoRefresh = true;
  let refreshTimer = null;
  let lastData = null;

  const tooltip = document.getElementById("tooltip");

  function withToken(path, extraParams = {}) {
    const params = new URLSearchParams();
    if (TOKEN) params.set("token", TOKEN);
    for (const [k, v] of Object.entries(extraParams)) {
      if (v !== undefined && v !== null && v !== "") params.set(k, String(v));
    }
    const qs = params.toString();
    return `${BASE}${path}${qs ? `?${qs}` : ""}`;
  }

  function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return "0 B";
    const units = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
    return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
  }

  function formatDuration(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    if (s < 60) return `${s}s`;
    if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`;
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return `${h}h ${m}m`;
  }

  function trunc(str, max) {
    const s = String(str || "");
    return s.length > max ? `${s.slice(0, max - 1)}…` : s;
  }

  function esc(str) {
    const div = document.createElement("div");
    div.textContent = String(str ?? "");
    return div.innerHTML;
  }

  function showTip(evt, text) {
    tooltip.textContent = text;
    tooltip.style.display = "block";
    const x = Math.min(window.innerWidth - 330, evt.clientX + 12);
    const y = Math.min(window.innerHeight - 100, evt.clientY + 12);
    tooltip.style.left = `${Math.max(8, x)}px`;
    tooltip.style.top = `${Math.max(8, y)}px`;
  }

  function hideTip() {
    tooltip.style.display = "none";
  }

  function prepCanvas(canvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(240, Math.floor(rect.width));
    const h = Math.max(180, Math.floor(rect.height || 220));
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h };
  }

  function drawEmpty(canvas, msg = "No data yet") {
    const { ctx, w, h } = prepCanvas(canvas);
    ctx.fillStyle = "#64748b";
    ctx.font = "13px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(msg, w / 2, h / 2);
    canvas.onmousemove = null;
    canvas.onmouseleave = hideTip;
  }

  function drawHorizontalBars(canvas, items, color, formatVal) {
    if (!items || !items.length) return drawEmpty(canvas);
    const { ctx, w, h } = prepCanvas(canvas);
    const maxVal = Math.max(1, ...items.map((d) => d.value));
    const padL = 148;
    const padR = 54;
    const padT = 8;
    const padB = 8;
    const innerW = Math.max(40, w - padL - padR);
    const rowH = (h - padT - padB) / items.length;
    const barH = Math.max(6, Math.min(18, rowH * 0.65));

    const hitBoxes = [];
    items.forEach((item, idx) => {
      const y = padT + idx * rowH;
      const barW = Math.max(2, (item.value / maxVal) * innerW);

      ctx.fillStyle = "#94a3b8";
      ctx.font = "11px ui-monospace, SFMono-Regular, monospace";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(trunc(item.label, 21), padL - 8, y + rowH / 2);

      ctx.fillStyle = "#1e293b";
      ctx.fillRect(padL, y + (rowH - barH) / 2, innerW, barH);

      ctx.fillStyle = color;
      ctx.fillRect(padL, y + (rowH - barH) / 2, barW, barH);

      ctx.fillStyle = "#e2e8f0";
      ctx.textAlign = "left";
      ctx.fillText(formatVal ? formatVal(item.value) : String(item.value), padL + innerW + 6, y + rowH / 2);

      hitBoxes.push({ y, h: rowH, item });
    });

    canvas.onmousemove = (evt) => {
      const rect = canvas.getBoundingClientRect();
      const my = evt.clientY - rect.top;
      const hit = hitBoxes.find((b) => my >= b.y && my <= b.y + b.h);
      if (hit) {
        showTip(evt, `${hit.item.label}\n${formatVal ? formatVal(hit.item.value) : hit.item.value}`);
      } else {
        hideTip();
      }
    };
    canvas.onmouseleave = hideTip;
  }

  function drawLineChart(canvas, items, color, fillRgba) {
    if (!items || !items.length) return drawEmpty(canvas);
    const { ctx, w, h } = prepCanvas(canvas);
    const maxVal = Math.max(1, ...items.map((d) => d.value));
    const padL = 40;
    const padR = 14;
    const padT = 14;
    const padB = 26;
    const innerW = Math.max(40, w - padL - padR);
    const innerH = Math.max(40, h - padT - padB);

    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 1;
    ctx.fillStyle = "#64748b";
    ctx.font = "10px system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (let g = 0; g <= 4; g += 1) {
      const y = padT + (innerH * g) / 4;
      const val = Math.round(maxVal * (1 - g / 4));
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();
      ctx.fillText(String(val), padL - 6, y);
    }

    const pts = items.map((d, i) => ({
      x: padL + (items.length === 1 ? innerW / 2 : (i / (items.length - 1)) * innerW),
      y: padT + innerH - (d.value / maxVal) * innerH,
      d,
    }));

    ctx.beginPath();
    ctx.moveTo(pts[0].x, padT + innerH);
    for (const p of pts) ctx.lineTo(p.x, p.y);
    ctx.lineTo(pts[pts.length - 1].x, padT + innerH);
    ctx.closePath();
    ctx.fillStyle = fillRgba;
    ctx.fill();

    ctx.beginPath();
    pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke();

    const step = Math.max(1, Math.ceil(items.length / 10));
    ctx.fillStyle = "#64748b";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    pts.forEach((p, i) => {
      if (i % step === 0 || i === pts.length - 1) {
        ctx.fillText(p.d.label.slice(-5), p.x, h - padB + 6);
      }
    });

    canvas.onmousemove = (evt) => {
      const rect = canvas.getBoundingClientRect();
      const mx = evt.clientX - rect.left;
      let nearest = pts[0];
      let best = Infinity;
      for (const p of pts) {
        const dist = Math.abs(p.x - mx);
        if (dist < best) {
          best = dist;
          nearest = p;
        }
      }
      if (nearest) showTip(evt, `${nearest.d.label}\n${nearest.d.value} hit(s)`);
    };
    canvas.onmouseleave = hideTip;
  }

  function drawDoughnut(canvas, legendEl, items, onClickItem) {
    if (legendEl) legendEl.innerHTML = "";
    if (!items || !items.length) return drawEmpty(canvas);
    const total = items.reduce((s, d) => s + d.value, 0);
    if (total <= 0) return drawEmpty(canvas);

    const { ctx, w, h } = prepCanvas(canvas);
    const cx = w / 2;
    const cy = h / 2;
    const r = Math.min(w, h) * 0.38;
    const innerR = r * 0.54;

    const slices = [];
    let angle = -Math.PI / 2;
    items.forEach((item, idx) => {
      const sweep = (item.value / total) * Math.PI * 2;
      const color = PALETTE[idx % PALETTE.length];
      ctx.beginPath();
      ctx.arc(cx, cy, r, angle, angle + sweep);
      ctx.arc(cx, cy, innerR, angle + sweep, angle, true);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      slices.push({ start: angle, end: angle + sweep, item, color });
      angle += sweep;

      if (legendEl) {
        const el = document.createElement("span");
        el.className = "legend-item";
        el.innerHTML = `<span class="legend-swatch" style="background:${color}"></span>${esc(trunc(item.label, 24))} (${item.value})`;
        if (onClickItem) {
          el.addEventListener("click", () => onClickItem(item.label));
        }
        legendEl.appendChild(el);
      }
    });

    ctx.fillStyle = "#e2e8f0";
    ctx.font = "bold 16px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(total), cx, cy);

    const findSlice = (evt) => {
      const rect = canvas.getBoundingClientRect();
      const dx = evt.clientX - rect.left - cx;
      const dy = evt.clientY - rect.top - cy;
      const dist = Math.hypot(dx, dy);
      if (dist < innerR || dist > r) return null;
      let ang = Math.atan2(dy, dx);
      if (ang < -Math.PI / 2) ang += Math.PI * 2;
      return slices.find((s) => ang >= s.start && ang <= s.end) || null;
    };

    canvas.onmousemove = (evt) => {
      const hit = findSlice(evt);
      canvas.style.cursor = hit && onClickItem ? "pointer" : "default";
      if (hit) {
        const pct = Math.round((hit.item.value / total) * 100);
        showTip(evt, `${hit.item.label}\n${hit.item.value} (${pct}%)`);
      } else {
        hideTip();
      }
    };
    canvas.onmouseleave = hideTip;
    canvas.onclick = onClickItem
      ? (evt) => {
          const hit = findSlice(evt);
          if (hit) onClickItem(hit.item.label);
        }
      : null;
  }

  function drawSlotsChart(canvas, slots) {
    if (!slots || !slots.length) return drawEmpty(canvas);
    const { ctx, w, h } = prepCanvas(canvas);
    const padL = 42;
    const padR = 42;
    const padT = 18;
    const padB = 28;
    const innerW = Math.max(40, w - padL - padR);
    const innerH = Math.max(40, h - padT - padB);

    const maxBars = Math.max(1, ...slots.map((s) => s.trapped + s.released));
    const maxPeak = Math.max(1, ...slots.map((s) => s.peakStreams));
    const colW = innerW / slots.length;
    const barW = Math.max(2, colW * 0.72);

    ctx.strokeStyle = "#1e293b";
    ctx.fillStyle = "#64748b";
    ctx.font = "10px system-ui, sans-serif";
    ctx.textBaseline = "middle";
    for (let g = 0; g <= 4; g += 1) {
      const y = padT + (innerH * g) / 4;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();
      ctx.textAlign = "right";
      ctx.fillText(String(Math.round(maxBars * (1 - g / 4))), padL - 6, y);
      ctx.textAlign = "left";
      ctx.fillText(String(Math.round(maxPeak * (1 - g / 4))), w - padR + 6, y);
    }

    slots.forEach((slot, i) => {
      const x = padL + i * colW + (colW - barW) / 2;
      const tH = (slot.trapped / maxBars) * innerH;
      const rH = (slot.released / maxBars) * innerH;
      if (tH > 0) {
        ctx.fillStyle = "#10b981";
        ctx.fillRect(x, padT + innerH - tH, barW, tH);
      }
      if (rH > 0) {
        ctx.fillStyle = "#f59e0b";
        ctx.fillRect(x, padT + innerH - tH - rH, barW, rH);
      }
      if (i % 4 === 0 || i === slots.length - 1) {
        ctx.fillStyle = "#64748b";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText(slot.label, padL + i * colW + colW / 2, h - padB + 6);
      }
    });

    ctx.beginPath();
    slots.forEach((slot, i) => {
      const x = padL + i * colW + colW / 2;
      const y = padT + innerH - (slot.peakStreams / maxPeak) * innerH;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 2;
    ctx.stroke();

    canvas.onmousemove = (evt) => {
      const rect = canvas.getBoundingClientRect();
      const idx = Math.floor((evt.clientX - rect.left - padL) / colW);
      if (idx < 0 || idx >= slots.length) return hideTip();
      const slot = slots[idx];
      let text = `${slot.label} UTC\nTrapped: ${slot.trapped}\nReleased: ${slot.released}\nPeak Streams: ${slot.peakStreams}`;
      if (slot.topIps && slot.topIps.length) {
        text += `\nTop Sources:\n${slot.topIps.map((t) => `  ${t.label} x${t.value}`).join("\n")}`;
      }
      showTip(evt, text);
    };
    canvas.onmouseleave = hideTip;
  }

  function updateLinks() {
    document.getElementById("stix-7h").href = withToken("/stix.json", { range: "7h" });
    document.getElementById("stix-24h").href = withToken("/stix.json", { range: "24h" });
    document.getElementById("stix-30d").href = withToken("/stix.json", { range: "30d" });
    document.getElementById("export-json").href = withToken("/export.json");
  }

  function populateSelect(selectEl, values, defaultLabel, current) {
    const keep = values.includes(current) ? current : "all";
    selectEl.innerHTML = `<option value="all">${defaultLabel}</option>` +
      values.map((v) => `<option value="${esc(v)}"${v === keep ? " selected" : ""}>${esc(v)}</option>`).join("");
  }

  function renderWhitelist(whitelist, viewerIp) {
    const selfBtn = document.getElementById("wl-self-btn");
    if (selfBtn) {
      selfBtn.dataset.ip = viewerIp || "";
      selfBtn.textContent = viewerIp ? `Whitelist My IP (${viewerIp})` : "Whitelist My IP";
      selfBtn.disabled = !viewerIp;
    }

    const listEl = document.getElementById("wl-list");
    if (!listEl) return;
    const envSet = new Set(whitelist?.envIps || []);
    const all = whitelist?.ips || [];
    if (!all.length) {
      listEl.innerHTML = '<span style="color:#64748b">No whitelisted IPs yet.</span>';
      return;
    }
    listEl.innerHTML = all
      .map((ip) => {
        const isEnv = envSet.has(ip);
        return `<span class="wl-chip">${esc(ip)}${
          isEnv ? ' <span style="color:#64748b">(env)</span>' : ` <button type="button" data-wl-remove="${esc(ip)}" title="Remove">✕</button>`
        }</span>`;
      })
      .join("");
  }

  async function addWhitelistIp(ip) {
    const clean = String(ip || "").trim();
    if (!clean) return;
    try {
      const res = await fetch(withToken("/whitelist"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ip: clean }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || !result.ok) {
        throw new Error(result.error || `HTTP ${res.status}`);
      }
      document.getElementById("wl-input").value = "";
      await fetchData();
    } catch (err) {
      alert(`Failed to whitelist IP: ${err?.message || err}`);
    }
  }

  async function removeWhitelistIp(ip) {
    try {
      const res = await fetch(withToken("/whitelist/remove"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ip }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || !result.ok) {
        throw new Error(result.error || `HTTP ${res.status}`);
      }
      await fetchData();
    } catch (err) {
      alert(`Failed to remove IP: ${err?.message || err}`);
    }
  }

  function render(data) {
    lastData = data;
    const s = data.summary;
    renderWhitelist(data.whitelist, data.viewerIp);

    document.getElementById("since-meta").textContent = s.since
      ? `Tracking since ${s.since.replace("T", " ").slice(0, 19)} UTC · Updated ${data.generatedAt.slice(11, 19)} UTC`
      : `Awaiting first interception · Updated ${data.generatedAt.slice(11, 19)} UTC`;

    document.getElementById("kpi-hits").textContent = s.totalHits.toLocaleString();
    document.getElementById("kpi-uniques").textContent = `${s.uniqueIps.toLocaleString()} IPs / ${s.uniqueSubnets.toLocaleString()} subnets`;
    document.getElementById("kpi-time").textContent = formatDuration(s.totalWastedSeconds);
    document.getElementById("kpi-badbots").textContent = `${s.badBotHits.toLocaleString()} threat hits`;
    document.getElementById("kpi-bytes").textContent = formatBytes(s.totalBytes);
    document.getElementById("kpi-mode").textContent = s.serverTarpit ? "Server streaming ON" : "Browser-only mode";
    document.getElementById("kpi-trapped").textContent = `${s.currentlyTrapped} / ${s.maxConcurrentStreams}`;
    document.getElementById("kpi-browsers").textContent = `${s.activeBrowserSessions} browser session(s)`;
    document.getElementById("kpi-miners").textContent = String(s.activeMiners);
    document.getElementById("kpi-hashrate").textContent =
      `${s.totalHashrateKHs} KH/s · ${s.totalMinerThreads} thr · ${s.totalMinerStarts || 0} mined / ${s.totalJsSessions || 0} JS total (peak ${s.peakHashrateKHs || 0} KH/s)`;
    document.getElementById("kpi-subnets").textContent = String(s.flaggedSubnets);

    const hostSel = document.getElementById("filter-host");
    const typeSel = document.getElementById("filter-type");
    const badOnly = document.getElementById("filter-badbots").checked;
    populateSelect(hostSel, data.availableHosts || [], "All Hosts", hostSel.value);
    populateSelect(typeSel, data.availableAttackTypes || [], "All Types", typeSel.value);

    const hasFilter = hostSel.value !== "all" || typeSel.value !== "all" || badOnly;
    document.getElementById("clear-filters").style.display = hasFilter ? "inline-flex" : "none";

    const c = data.charts;
    const tKey = `topTargets${metrics.targets}`;
    const sKey = `topSubnets${metrics.subnets}`;
    const iKey = `topIsps${metrics.isps}`;
    const fmt = (mode) => (mode === "Bytes" ? formatBytes : mode === "Seconds" ? formatDuration : (v) => String(v));

    drawHorizontalBars(document.getElementById("chart-targets"), c[tKey], "#38bdf8", fmt(metrics.targets));
    drawHorizontalBars(document.getElementById("chart-subnets"), c[sKey], "#f59e0b", fmt(metrics.subnets));
    drawHorizontalBars(document.getElementById("chart-isps"), c[iKey], "#a78bfa", fmt(metrics.isps));
    drawHorizontalBars(document.getElementById("chart-types"), c.attackTypes, "#f43f5e", (v) => String(v));
    drawHorizontalBars(document.getElementById("chart-tiers"), c.attackerTiers, "#10b981", (v) => String(v));

    const imp = c.impostorStats?.find((x) => x.label === "Impostor Browser")?.value || 0;
    const cons = c.impostorStats?.find((x) => x.label === "Consistent UA")?.value || 0;
    document.getElementById("impostor-summary").textContent =
      `Impostor browsers (missing Accept-Language or Accept: */*): ${imp} · Consistent UA: ${cons}`;

    drawDoughnut(document.getElementById("chart-countries"), document.getElementById("legend-countries"), c.topCountries);
    drawDoughnut(document.getElementById("chart-hosts"), document.getElementById("legend-hosts"), c.topHosts, (host) => {
      hostSel.value = host;
      void fetchData();
    });

    drawSlotsChart(document.getElementById("chart-slots"), c.slots24h);
    drawLineChart(document.getElementById("chart-hourly"), c.hourlyTrend, "#10b981", "rgba(16, 185, 129, 0.14)");
    drawLineChart(document.getElementById("chart-daily"), c.dailyTrend, "#38bdf8", "rgba(56, 189, 248, 0.14)");

    const activeBody = document.getElementById("active-body");
    if (!data.activeConnections || !data.activeConnections.length) {
      activeBody.innerHTML = '<tr><td colspan="8" class="empty-msg">No active server streams.</td></tr>';
    } else {
      activeBody.innerHTML = data.activeConnections
        .map(
          (conn) => `<tr>
            <td class="mono">${esc(conn.ip)} <button type="button" class="btn btn-xs" data-wl-add="${esc(conn.ip)}" title="Whitelist and remove from metrics">Ignore</button><br><span style="color:#64748b">${esc(conn.subnet)}</span></td>
            <td class="mono">${esc(conn.host)}</td>
            <td><span class="badge">${esc(trunc(conn.path, 42))}</span></td>
            <td>${esc(conn.attackType)}</td>
            <td class="mono">${esc(conn.payload)}</td>
            <td class="text-right mono">${formatDuration(conn.elapsedSeconds)}</td>
            <td class="text-right mono">${formatBytes(conn.bytesSent)}</td>
            <td style="color:#94a3b8;max-width:240px;word-break:break-word;">${esc(trunc(conn.userAgent, 120))}</td>
          </tr>`
        )
        .join("");
    }

    const hitsBody = document.getElementById("hits-body");
    if (!data.recentHits || !data.recentHits.length) {
      hitsBody.innerHTML = '<tr><td colspan="8" class="empty-msg">No interceptions recorded yet.</td></tr>';
    } else {
      hitsBody.innerHTML = data.recentHits
        .map((hit) => {
          const flags = [];
          if (hit.isBadBot) flags.push('<span class="badge badge-red">Threat</span>');
          if (hit.isImpostorBrowser) flags.push('<span class="badge badge-amber">Impostor</span>');
          if (hit.jsExecuted) flags.push('<span class="badge">JS</span>');
          if (hit.minerStarted) {
            const rateLabel = hit.reportedHashrateKHs > 0 ? ` ${hit.reportedHashrateKHs} KH/s` : "";
            flags.push(`<span class="badge badge-green">Mined${esc(rateLabel)}</span>`);
          }
          const statusBadge =
            hit.status === "In Pit"
              ? '<span class="badge badge-green">In Pit</span>'
              : hit.released
              ? '<span class="badge badge-amber">Released</span>'
              : "";
          return `<tr>
            <td class="mono">${esc(hit.timestamp.replace("T", " ").slice(0, 19))}</td>
            <td class="mono">${esc(hit.host)}</td>
            <td><span class="badge">${esc(trunc(hit.path, 40))}</span></td>
            <td class="mono">${esc(hit.ip)} ${flags.join(" ")} <button type="button" class="btn btn-xs" data-wl-add="${esc(hit.ip)}" title="Whitelist and remove from metrics">Ignore</button></td>
            <td>${esc(hit.city)}, ${esc(hit.country)}<br><span style="color:#64748b;font-size:0.75rem">${esc(hit.isp)}</span></td>
            <td>${esc(hit.attackType)}<br><span class="mono" style="color:#64748b">${esc(hit.payload)} · ${esc(hit.status)}</span> ${statusBadge}</td>
            <td class="text-right mono">${formatDuration(hit.durationSeconds)}</td>
            <td class="text-right mono">${formatBytes(hit.bytesSent)}</td>
          </tr>`;
        })
        .join("");
    }
  }

  async function fetchData() {
    const statusEl = document.getElementById("live-status");
    const host = document.getElementById("filter-host").value;
    const attackType = document.getElementById("filter-type").value;
    const badBots = document.getElementById("filter-badbots").checked ? "1" : "";

    try {
      const res = await fetch(withToken("/data", { host, attackType, badBots }), { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      statusEl.textContent = "Live";
      render(data);
    } catch (err) {
      statusEl.textContent = "Offline";
      console.warn("[dashboard] Failed to refresh:", err);
    }
  }

  function scheduleRefresh() {
    if (refreshTimer) {
      clearInterval(refreshTimer);
      refreshTimer = null;
    }
    if (autoRefresh) {
      refreshTimer = setInterval(fetchData, 5000);
    }
  }

  document.querySelectorAll(".tab-group").forEach((group) => {
    const metricName = group.getAttribute("data-metric");
    group.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        group.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        metrics[metricName] = btn.getAttribute("data-val");
        if (lastData) render(lastData);
      });
    });
  });

  document.getElementById("filter-host").addEventListener("change", fetchData);
  document.getElementById("filter-type").addEventListener("change", fetchData);
  document.getElementById("filter-badbots").addEventListener("change", fetchData);
  document.getElementById("clear-filters").addEventListener("click", () => {
    document.getElementById("filter-host").value = "all";
    document.getElementById("filter-type").value = "all";
    document.getElementById("filter-badbots").checked = false;
    void fetchData();
  });

  document.getElementById("refresh-btn").addEventListener("click", fetchData);
  document.getElementById("autorefresh-btn").addEventListener("click", (evt) => {
    autoRefresh = !autoRefresh;
    evt.currentTarget.classList.toggle("active", autoRefresh);
    evt.currentTarget.textContent = autoRefresh ? "Auto-refresh: 5s" : "Auto-refresh: OFF";
    scheduleRefresh();
  });
  document.getElementById("import-btn").addEventListener("click", () => {
    document.getElementById("import-file").click();
  });

  document.getElementById("import-file").addEventListener("change", async (evt) => {
    const input = evt.currentTarget;
    const file = input.files && input.files[0];
    if (!file) return;

    const btn = document.getElementById("import-btn");
    const originalLabel = btn.textContent;
    btn.textContent = "Importing...";
    btn.disabled = true;

    try {
      const text = await file.text();
      const res = await fetch(withToken("/import"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: text,
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || !result.ok) {
        throw new Error(result.error || `HTTP ${res.status}`);
      }
      alert(`Imported ${result.imported} event(s), skipped ${result.skipped} duplicate(s). Total stored: ${result.total}.`);
      await fetchData();
    } catch (err) {
      alert(`Import failed: ${err?.message || err}`);
    } finally {
      input.value = "";
      btn.textContent = originalLabel;
      btn.disabled = false;
    }
  });

  document.getElementById("wl-add-btn").addEventListener("click", () => {
    void addWhitelistIp(document.getElementById("wl-input").value);
  });
  document.getElementById("wl-input").addEventListener("keydown", (evt) => {
    if (evt.key === "Enter") {
      evt.preventDefault();
      void addWhitelistIp(evt.currentTarget.value);
    }
  });
  document.getElementById("wl-self-btn").addEventListener("click", (evt) => {
    const ip = evt.currentTarget.dataset.ip || "";
    if (ip) void addWhitelistIp(ip);
  });
  document.addEventListener("click", (evt) => {
    const addBtn = evt.target.closest("[data-wl-add]");
    if (addBtn) {
      void addWhitelistIp(addBtn.getAttribute("data-wl-add"));
      return;
    }
    const remBtn = evt.target.closest("[data-wl-remove]");
    if (remBtn) {
      void removeWhitelistIp(remBtn.getAttribute("data-wl-remove"));
    }
  });

  document.getElementById("reset-btn").addEventListener("click", async () => {
    if (!confirm("Clear all recorded tarpit telemetry?")) return;
    await fetch(withToken("/reset"), { method: "POST" });
    void fetchData();
  });

  window.addEventListener("resize", () => {
    if (lastData) render(lastData);
  });

  updateLinks();
  void fetchData();
  scheduleRefresh();
})();
