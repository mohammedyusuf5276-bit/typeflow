/**
 * TypeFlow — Vanilla JS + SVG Charting Engine
 * Zero external charting libraries. Accessible, responsive, interactive hover tooltips.
 */

import { escapeHtml, formatDateTime } from "./analytics.js";

const SVG_NS = "http://www.w3.org/2000/svg";

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function attachTooltip(container) {
  let tip = container.querySelector(".chart-tooltip");
  if (!tip) {
    tip = document.createElement("div");
    tip.className = "chart-tooltip";
    tip.hidden = true;
    container.appendChild(tip);
  }
  return {
    show(xPx, yPx, html) {
      tip.innerHTML = html;
      tip.hidden = false;
      const rect = container.getBoundingClientRect();
      const left = Math.min(Math.max(8, xPx + 12), Math.max(8, rect.width - 170));
      const top = Math.max(6, yPx - 36);
      tip.style.left = `${left}px`;
      tip.style.top = `${top}px`;
    },
    hide() {
      tip.hidden = true;
    },
  };
}

function renderEmptyChart(container, message) {
  container.innerHTML = `<div class="chart-empty" style="padding:48px 16px;text-align:center;color:var(--text-muted);font-size:13px;">${escapeHtml(message)}</div>`;
}

function buildSvgCanvas(container, width = 640, height = 230) {
  container.innerHTML = "";
  const svg = createSvgEl("svg", {
    viewBox: `0 0 ${width} ${height}`,
    class: "tf-chart-svg",
    role: "img",
  });
  container.appendChild(svg);
  return svg;
}

/**
 * 1. Dashboard & Historical Progress Chart (Net WPM + Accuracy %)
 */
export function renderProgressChart(container, series) {
  if (!series || series.length === 0) {
    renderEmptyChart(container, "Complete at least 1 test to view progress trends.");
    return;
  }

  const width = 680;
  const height = 240;
  const pad = { top: 18, right: 44, bottom: 30, left: 42 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const svg = buildSvgCanvas(container, width, height);
  svg.setAttribute("aria-label", "Performance progress chart showing Net WPM and Accuracy");
  const tooltip = attachTooltip(container);

  const maxWpm = Math.max(40, ...series.map((d) => Number(d.net_wpm) || 0)) * 1.15;
  const stepX = series.length > 1 ? plotW / (series.length - 1) : 0;
  const xAt = (i) => (series.length === 1 ? pad.left + plotW / 2 : pad.left + i * stepX);
  const yWpm = (v) => pad.top + plotH - (Math.max(0, v) / maxWpm) * plotH;
  const yAcc = (v) => pad.top + plotH - (Math.min(100, Math.max(0, v)) / 100) * plotH;

  // Horizontal grid lines
  for (let i = 0; i <= 4; i++) {
    const ratio = i / 4;
    const y = pad.top + plotH * (1 - ratio);
    svg.appendChild(createSvgEl("line", { x1: pad.left, y1: y, x2: width - pad.right, y2: y, class: "chart-grid-line" }));

    const wpmLabel = createSvgEl("text", { x: pad.left - 8, y: y + 4, "text-anchor": "end", class: "chart-axis-text" });
    wpmLabel.textContent = Math.round(maxWpm * ratio);
    svg.appendChild(wpmLabel);

    const accLabel = createSvgEl("text", { x: width - pad.right + 8, y: y + 4, "text-anchor": "start", class: "chart-axis-text" });
    accLabel.textContent = `${Math.round(ratio * 100)}%`;
    svg.appendChild(accLabel);
  }

  // Accuracy polyline (amber)
  if (series.length > 1) {
    const accPoints = series.map((d, i) => `${xAt(i).toFixed(1)},${yAcc(d.accuracy).toFixed(1)}`).join(" ");
    svg.appendChild(
      createSvgEl("polyline", {
        points: accPoints,
        fill: "none",
        stroke: "var(--amber)",
        "stroke-width": 2,
        "stroke-dasharray": "4 3",
        opacity: 0.9,
      })
    );

    // WPM area + line (accent)
    const wpmPts = series.map((d, i) => `${xAt(i).toFixed(1)},${yWpm(d.net_wpm).toFixed(1)}`);
    const areaPath = `M ${xAt(0).toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${wpmPts.join(" L ")} L ${xAt(series.length - 1).toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`;
    svg.appendChild(createSvgEl("path", { d: areaPath, fill: "var(--accent)", opacity: 0.12 }));

    svg.appendChild(
      createSvgEl("polyline", {
        points: wpmPts.join(" "),
        fill: "none",
        stroke: "var(--accent)",
        "stroke-width": 2.5,
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
      })
    );
  }

  // Data points & x labels
  series.forEach((d, i) => {
    const cx = xAt(i);
    const cyWpm = yWpm(d.net_wpm);
    const cyAcc = yAcc(d.accuracy);

    const accDot = createSvgEl("circle", { cx, cy: cyAcc, r: 3.5, fill: "var(--amber)", stroke: "var(--bg-surface)", "stroke-width": 1.5 });
    const wpmDot = createSvgEl("circle", { cx, cy: cyWpm, r: 4.5, fill: "var(--accent)", stroke: "var(--bg-surface)", "stroke-width": 1.5 });

    const hit = createSvgEl("circle", { cx, cy: cyWpm, r: 12, fill: "transparent", style: "cursor:pointer" });
    hit.addEventListener("mouseenter", () => {
      const rect = container.getBoundingClientRect();
      const px = (cx / width) * rect.width;
      const py = (cyWpm / height) * rect.height;
      tooltip.show(
        px,
        py,
        `#${i + 1} · ${d.net_wpm} WPM · ${d.accuracy}%<br><span style="opacity:0.75">${escapeHtml(d.category)} (${formatDateTime(d.created_at)})</span>`
      );
    });
    hit.addEventListener("mouseleave", () => tooltip.hide());

    svg.appendChild(accDot);
    svg.appendChild(wpmDot);
    svg.appendChild(hit);

    if (series.length <= 10 || i === 0 || i === series.length - 1 || i % Math.ceil(series.length / 6) === 0) {
      const lbl = createSvgEl("text", { x: cx, y: height - 8, "text-anchor": "middle", class: "chart-axis-text" });
      lbl.textContent = `#${i + 1}`;
      svg.appendChild(lbl);
    }
  });
}

/**
 * 2. Typing Speed Progression (Timeline per second during a test)
 */
export function renderTimelineChart(container, timeline) {
  if (!timeline || timeline.length === 0) {
    renderEmptyChart(container, "Timeline progression is recorded during active typing tests.");
    return;
  }

  const width = 660;
  const height = 225;
  const pad = { top: 16, right: 42, bottom: 28, left: 40 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const svg = buildSvgCanvas(container, width, height);
  svg.setAttribute("aria-label", "Typing speed and accuracy progression over test seconds");
  const tooltip = attachTooltip(container);

  const maxWpm = Math.max(40, ...timeline.map((p) => Math.max(p.wpm || 0, p.raw_wpm || 0))) * 1.15;
  const stepX = timeline.length > 1 ? plotW / (timeline.length - 1) : 0;
  const xAt = (i) => (timeline.length === 1 ? pad.left + plotW / 2 : pad.left + i * stepX);
  const yWpm = (v) => pad.top + plotH - (Math.max(0, v) / maxWpm) * plotH;
  const yAcc = (v) => pad.top + plotH - (Math.min(100, Math.max(0, v)) / 100) * plotH;

  for (let i = 0; i <= 4; i++) {
    const ratio = i / 4;
    const y = pad.top + plotH * (1 - ratio);
    svg.appendChild(createSvgEl("line", { x1: pad.left, y1: y, x2: width - pad.right, y2: y, class: "chart-grid-line" }));
    const l = createSvgEl("text", { x: pad.left - 8, y: y + 4, "text-anchor": "end", class: "chart-axis-text" });
    l.textContent = Math.round(maxWpm * ratio);
    svg.appendChild(l);
  }

  if (timeline.length > 1) {
    const rawPts = timeline.map((p, i) => `${xAt(i).toFixed(1)},${yWpm(p.raw_wpm).toFixed(1)}`).join(" ");
    svg.appendChild(
      createSvgEl("polyline", {
        points: rawPts,
        fill: "none",
        stroke: "var(--text-muted)",
        "stroke-width": 1.6,
        "stroke-dasharray": "3 3",
      })
    );

    const accPts = timeline.map((p, i) => `${xAt(i).toFixed(1)},${yAcc(p.accuracy).toFixed(1)}`).join(" ");
    svg.appendChild(
      createSvgEl("polyline", {
        points: accPts,
        fill: "none",
        stroke: "var(--amber)",
        "stroke-width": 1.8,
        opacity: 0.85,
      })
    );

    const wpmPts = timeline.map((p, i) => `${xAt(i).toFixed(1)},${yWpm(p.wpm).toFixed(1)}`);
    const areaD = `M ${xAt(0).toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${wpmPts.join(" L ")} L ${xAt(timeline.length - 1).toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`;
    svg.appendChild(createSvgEl("path", { d: areaD, fill: "var(--accent)", opacity: 0.13 }));
    svg.appendChild(
      createSvgEl("polyline", {
        points: wpmPts.join(" "),
        fill: "none",
        stroke: "var(--accent)",
        "stroke-width": 2.6,
        "stroke-linecap": "round",
      })
    );
  }

  timeline.forEach((p, i) => {
    const cx = xAt(i);
    const cy = yWpm(p.wpm);
    if (p.errors > 0 && (i === 0 || p.errors > timeline[i - 1].errors)) {
      svg.appendChild(
        createSvgEl("circle", {
          cx,
          cy: yAcc(p.accuracy),
          r: 4,
          fill: "var(--danger)",
          stroke: "var(--bg-surface)",
          "stroke-width": 1.5,
        })
      );
    }

    const hit = createSvgEl("circle", { cx, cy, r: 9, fill: "transparent", style: "cursor:pointer" });
    hit.addEventListener("mouseenter", () => {
      const rect = container.getBoundingClientRect();
      tooltip.show(
        (cx / width) * rect.width,
        (cy / height) * rect.height,
        `${p.second}s · Net ${p.wpm} WPM · Raw ${p.raw_wpm} · Acc ${p.accuracy}%`
      );
    });
    hit.addEventListener("mouseleave", () => tooltip.hide());
    svg.appendChild(hit);

    if (timeline.length <= 12 || i === 0 || i === timeline.length - 1 || i % Math.ceil(timeline.length / 6) === 0) {
      const xl = createSvgEl("text", { x: cx, y: height - 8, "text-anchor": "middle", class: "chart-axis-text" });
      xl.textContent = `${p.second}s`;
      svg.appendChild(xl);
    }
  });
}

/**
 * 3. Accuracy Progression Chart
 */
export function renderAccuracyProgressionChart(container, timeline) {
  if (!timeline || timeline.length === 0) {
    renderEmptyChart(container, "No per-second accuracy samples available.");
    return;
  }

  const width = 560;
  const height = 210;
  const pad = { top: 18, right: 20, bottom: 28, left: 44 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const svg = buildSvgCanvas(container, width, height);
  svg.setAttribute("aria-label", "Accuracy percentage over test duration");
  const tooltip = attachTooltip(container);

  const minAcc = Math.max(0, Math.floor(Math.min(...timeline.map((p) => p.accuracy)) / 10) * 10 - 5);
  const span = Math.max(10, 100 - minAcc);
  const stepX = timeline.length > 1 ? plotW / (timeline.length - 1) : 0;
  const xAt = (i) => (timeline.length === 1 ? pad.left + plotW / 2 : pad.left + i * stepX);
  const yAt = (v) => pad.top + plotH - ((Math.min(100, Math.max(minAcc, v)) - minAcc) / span) * plotH;

  for (let i = 0; i <= 4; i++) {
    const val = minAcc + (span * i) / 4;
    const y = pad.top + plotH * (1 - i / 4);
    svg.appendChild(createSvgEl("line", { x1: pad.left, y1: y, x2: width - pad.right, y2: y, class: "chart-grid-line" }));
    const lbl = createSvgEl("text", { x: pad.left - 8, y: y + 4, "text-anchor": "end", class: "chart-axis-text" });
    lbl.textContent = `${Math.round(val)}%`;
    svg.appendChild(lbl);
  }

  if (timeline.length > 1) {
    const pts = timeline.map((p, i) => `${xAt(i).toFixed(1)},${yAt(p.accuracy).toFixed(1)}`);
    const area = `M ${xAt(0).toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${pts.join(" L ")} L ${xAt(timeline.length - 1).toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`;
    svg.appendChild(createSvgEl("path", { d: area, fill: "var(--amber)", opacity: 0.14 }));
    svg.appendChild(createSvgEl("polyline", { points: pts.join(" "), fill: "none", stroke: "var(--amber)", "stroke-width": 2.4 }));
  }

  timeline.forEach((p, i) => {
    const cx = xAt(i);
    const cy = yAt(p.accuracy);
    svg.appendChild(createSvgEl("circle", { cx, cy, r: 3.2, fill: "var(--amber)" }));
    const hit = createSvgEl("circle", { cx, cy, r: 9, fill: "transparent", style: "cursor:pointer" });
    hit.addEventListener("mouseenter", () => {
      const rect = container.getBoundingClientRect();
      tooltip.show((cx / width) * rect.width, (cy / height) * rect.height, `${p.second}s · ${p.accuracy}% (${p.errors} errors)`);
    });
    hit.addEventListener("mouseleave", () => tooltip.hide());
    svg.appendChild(hit);

    if (timeline.length <= 10 || i === 0 || i === timeline.length - 1 || i % Math.ceil(timeline.length / 5) === 0) {
      const xl = createSvgEl("text", { x: cx, y: height - 8, "text-anchor": "middle", class: "chart-axis-text" });
      xl.textContent = `${p.second}s`;
      svg.appendChild(xl);
    }
  });
}

/**
 * 4. Speed vs Accuracy Scatter Plot
 */
export function renderSpeedVsAccuracyScatter(container, series, currentId = null) {
  if (!series || series.length === 0) {
    renderEmptyChart(container, "Complete more tests to inspect Speed vs Accuracy correlation.");
    return;
  }

  const width = 560;
  const height = 210;
  const pad = { top: 18, right: 22, bottom: 30, left: 44 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const svg = buildSvgCanvas(container, width, height);
  svg.setAttribute("aria-label", "Scatter plot of Accuracy versus Net WPM across completed tests");
  const tooltip = attachTooltip(container);

  const minAcc = Math.max(50, Math.floor(Math.min(...series.map((d) => d.accuracy)) / 5) * 5 - 5);
  const accSpan = Math.max(10, 100 - minAcc);
  const maxWpm = Math.max(40, ...series.map((d) => d.net_wpm)) * 1.15;

  const xAcc = (a) => pad.left + ((Math.min(100, Math.max(minAcc, a)) - minAcc) / accSpan) * plotW;
  const yWpm = (w) => pad.top + plotH - (Math.max(0, w) / maxWpm) * plotH;

  for (let i = 0; i <= 4; i++) {
    const y = pad.top + plotH * (1 - i / 4);
    svg.appendChild(createSvgEl("line", { x1: pad.left, y1: y, x2: width - pad.right, y2: y, class: "chart-grid-line" }));
    const lbl = createSvgEl("text", { x: pad.left - 8, y: y + 4, "text-anchor": "end", class: "chart-axis-text" });
    lbl.textContent = Math.round((maxWpm * i) / 4);
    svg.appendChild(lbl);

    const x = pad.left + (plotW * i) / 4;
    const xLbl = createSvgEl("text", { x, y: height - 8, "text-anchor": "middle", class: "chart-axis-text" });
    xLbl.textContent = `${Math.round(minAcc + (accSpan * i) / 4)}%`;
    svg.appendChild(xLbl);
  }

  series.forEach((d) => {
    const isCurrent = currentId && d.id === currentId;
    const cx = xAcc(d.accuracy);
    const cy = yWpm(d.net_wpm);
    const dot = createSvgEl("circle", {
      cx,
      cy,
      r: isCurrent ? 7 : 4.5,
      fill: isCurrent ? "var(--amber)" : "var(--accent)",
      opacity: isCurrent ? 1 : 0.72,
      stroke: "var(--bg-surface)",
      "stroke-width": 1.5,
      style: "cursor:pointer",
    });
    dot.addEventListener("mouseenter", () => {
      const rect = container.getBoundingClientRect();
      tooltip.show(
        (cx / width) * rect.width,
        (cy / height) * rect.height,
        `${d.net_wpm} WPM · ${d.accuracy}%${isCurrent ? " (Current)" : ""}`
      );
    });
    dot.addEventListener("mouseleave", () => tooltip.hide());
    svg.appendChild(dot);
  });
}

/**
 * 5. Historical Performance Bar + Trend Chart
 */
export function renderHistoricalPerformanceChart(container, series) {
  if (!series || series.length === 0) {
    renderEmptyChart(container, "No historical tests recorded yet.");
    return;
  }

  const recent = series.slice(-20);
  const width = 920;
  const height = 220;
  const pad = { top: 18, right: 24, bottom: 30, left: 44 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const svg = buildSvgCanvas(container, width, height);
  svg.setAttribute("aria-label", "Historical WPM bar chart across recent tests");
  const tooltip = attachTooltip(container);

  const maxWpm = Math.max(40, ...recent.map((d) => d.net_wpm)) * 1.15;
  const slotW = plotW / recent.length;
  const barW = Math.min(34, Math.max(10, slotW * 0.56));
  const yWpm = (w) => pad.top + plotH - (Math.max(0, w) / maxWpm) * plotH;

  for (let i = 0; i <= 4; i++) {
    const y = pad.top + plotH * (1 - i / 4);
    svg.appendChild(createSvgEl("line", { x1: pad.left, y1: y, x2: width - pad.right, y2: y, class: "chart-grid-line" }));
    const lbl = createSvgEl("text", { x: pad.left - 8, y: y + 4, "text-anchor": "end", class: "chart-axis-text" });
    lbl.textContent = Math.round((maxWpm * i) / 4);
    svg.appendChild(lbl);
  }

  recent.forEach((d, i) => {
    const cx = pad.left + i * slotW + slotW / 2;
    const topY = yWpm(d.net_wpm);
    const barH = Math.max(2, pad.top + plotH - topY);

    const rectEl = createSvgEl("rect", {
      x: cx - barW / 2,
      y: topY,
      width: barW,
      height: barH,
      rx: 3,
      fill: "var(--accent)",
      opacity: 0.78,
      style: "cursor:pointer",
    });
    rectEl.addEventListener("mouseenter", () => {
      const rect = container.getBoundingClientRect();
      tooltip.show(
        (cx / width) * rect.width,
        (topY / height) * rect.height,
        `${d.net_wpm} WPM · ${d.accuracy}% · ${escapeHtml(d.mode)} (${formatDateTime(d.created_at)})`
      );
    });
    rectEl.addEventListener("mouseleave", () => tooltip.hide());
    svg.appendChild(rectEl);

    if (recent.length <= 12 || i === 0 || i === recent.length - 1 || i % 3 === 0) {
      const xl = createSvgEl("text", { x: cx, y: height - 8, "text-anchor": "middle", class: "chart-axis-text" });
      xl.textContent = `#${series.length - recent.length + i + 1}`;
      svg.appendChild(xl);
    }
  });
}
