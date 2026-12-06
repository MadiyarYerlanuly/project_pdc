/* Mini-Spark — Clean Editorial SVG Data Visualizations (100% offline-ready).
 * Uses restrained semantic tokens (--chart-primary, --chart-done, --chart-track)
 * so the data speaks for itself without decorative clutter. */
window.MS = window.MS || {};

(function () {
  const r1 = (v) => Math.round(v * 10) / 10;

  function smoothPath(pts) {
    if (!pts.length) return "";
    if (pts.length === 1) return `M${r1(pts[0][0])} ${r1(pts[0][1])}`;
    if (pts.length === 2) return `M${r1(pts[0][0])} ${r1(pts[0][1])} L${r1(pts[1][0])} ${r1(pts[1][1])}`;
    let d = `M${r1(pts[0][0])} ${r1(pts[0][1])}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[i + 2] || p2;
      const cp1x = p1[0] + (p2[0] - p0[0]) / 6;
      const cp1y = p1[1] + (p2[1] - p0[1]) / 6;
      const cp2x = p2[0] - (p3[0] - p1[0]) / 6;
      const cp2y = p2[1] - (p3[1] - p1[1]) / 6;
      d += ` C${r1(cp1x)} ${r1(cp1y)}, ${r1(cp2x)} ${r1(cp2y)}, ${r1(p2[0])} ${r1(p2[1])}`;
    }
    return d;
  }

  /* Clean Donut Ring for Keyspace Queue Breakdown */
  MS.donutChart = function (segments) {
    const size = 112, cx = 56, cy = 56, radius = 44, stroke = 12;
    const circ = 2 * Math.PI * radius;
    const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0);
    let offset = 0;
    let arcs = "";

    if (total > 0) {
      segments.forEach((seg) => {
        if (seg.value <= 0) return;
        const len = (seg.value / total) * circ;
        arcs += `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="none"
          stroke="${seg.color}" stroke-width="${stroke}"
          stroke-dasharray="${r1(len)} ${r1(circ - len)}"
          stroke-dashoffset="${r1(-offset)}"
          transform="rotate(-90 ${cx} ${cy})"/>`;
        offset += len;
      });
    }

    return `<svg viewBox="0 0 ${size} ${size}" role="img" aria-label="Keyspace queue breakdown">
      <circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="var(--chart-track)" stroke-width="${stroke}"/>
      ${arcs}
    </svg>`;
  };

  /* Editorial Area Spline with Clean Peak Callout */
  MS.telemetrySpline = function (history, opts) {
    const w = 540, h = 250, padL = 48, padR = 16, padT = 32, padB = 28;
    const raw = history && history.length ? history.slice(-48) : [0, 0, 0, 0];
    const vals = raw.length === 1 ? [raw[0], raw[0]] : raw;
    const peak = Math.max(...vals, 0);
    const yMax = peak > 0 ? peak * 1.25 : 100;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const X = (i) => padL + (i / (vals.length - 1)) * plotW;
    const Y = (v) => padT + (1 - Math.min(1, Math.max(0, v / yMax))) * plotH;

    const pts = vals.map((v, i) => [X(i), Y(v)]);
    const line = smoothPath(pts);
    const base = padT + plotH;
    const area = `${line} L${r1(pts[pts.length - 1][0])} ${base} L${r1(pts[0][0])} ${base} Z`;

    let grid = "";
    [0, 0.33, 0.66, 1].map((f) => f * yMax).forEach((t) => {
      const yy = r1(Y(t));
      const lbl = t >= 1000 ? (t / 1000).toFixed(1) + "G" : Math.round(t) + "M";
      grid += `<line x1="${padL}" y1="${yy}" x2="${w - padR}" y2="${yy}" class="spline-grid"/>
               <text x="${padL - 10}" y="${yy + 4}" text-anchor="end" class="spline-axis">${lbl}</text>`;
    });

    const totalSec = Math.max(1, (opts && opts.elapsedMs ? opts.elapsedMs : vals.length * 500) / 1000);
    let xLabels = "";
    [0, 0.25, 0.5, 0.75, 1].forEach((f) => {
      const xx = r1(padL + f * plotW);
      const sec = (totalSec * f).toFixed(totalSec < 20 ? 1 : 0) + "s";
      xLabels += `<text x="${xx}" y="${h - 6}" text-anchor="middle" class="spline-axis">${sec}</text>`;
    });

    let hiIdx = vals.length - 1;
    for (let i = 0; i < vals.length; i++) {
      if (vals[i] >= vals[hiIdx]) hiIdx = i;
    }
    const [hx, hy] = pts[hiIdx];
    const hv = vals[hiIdx];
    let callout = "";
    if (hv > 0) {
      const cw = 144, ch = 44;
      const cx = Math.min(w - padR - cw, Math.max(padL, hx - cw / 2));
      const cy = Math.max(2, hy - ch - 12);
      const valTxt = MS.fmtMhs(hv);
      const effTxt = opts && opts.eff != null ? `Peak · ${opts.eff.toFixed(0)}% balance` : "Peak throughput";
      callout = `
        <line x1="${r1(hx)}" y1="${r1(hy)}" x2="${r1(hx)}" y2="${base}" stroke="var(--chart-primary)" stroke-dasharray="3 3" stroke-opacity="0.45"/>
        <circle cx="${r1(hx)}" cy="${r1(hy)}" r="4.5" fill="var(--chart-primary)" stroke="var(--bg-card)" stroke-width="2"/>
        <g transform="translate(${r1(cx)} ${r1(cy)})">
          <rect width="${cw}" height="${ch}" rx="8" class="spline-callout"/>
          <text x="12" y="16" class="spline-callout-title">${MS.esc(effTxt)}</text>
          <text x="12" y="34" class="spline-callout-val">${MS.esc(valTxt)}</text>
        </g>`;
    }

    return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Cluster throughput over time">
      <defs>
        <linearGradient id="splineFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--chart-primary)" stop-opacity="0.16"/>
          <stop offset="100%" stop-color="var(--chart-primary)" stop-opacity="0.0"/>
        </linearGradient>
      </defs>
      ${grid}
      ${xLabels}
      <path d="${area}" fill="url(#splineFill)"/>
      <path d="${line}" fill="none" stroke="var(--chart-primary)" stroke-width="2.2" stroke-linecap="round"/>
      ${callout}
    </svg>`;
  };

  /* Logarithmic Backend Comparison Bars */
  MS.barChartLog = function (rows) {
    const w = 1040, rowH = 44, padL = 148, padR = 185, h = rows.length * rowH + 28;
    const maxLog = Math.log10(Math.max(...rows.map((r) => r.mhs)) * 1.6);
    const x = (v) => padL + (Math.log10(Math.max(v, 1)) / maxLog) * (w - padL - padR);
    let s = `<svg viewBox="0 0 ${w} ${h}" class="chart" role="img" aria-label="Throughput by compute backend, log scale">`;
    [1, 10, 100].forEach((t) => {
      if (Math.log10(t) > maxLog) return;
      s += `<line x1="${x(t)}" y1="6" x2="${x(t)}" y2="${h - 22}" class="grid"/>
            <text x="${x(t)}" y="${h - 6}" class="axis" text-anchor="middle">${t} MH/s</text>`;
    });
    rows.forEach((r, i) => {
      const y = 8 + i * rowH;
      const gpu = /GPU/.test(r.label);
      s += `<text x="0" y="${y + 15}" class="lbl">${MS.esc(r.label)}</text>
            <text x="0" y="${y + 30}" class="sub">${MS.esc(r.detail)}</text>
            <rect x="${padL}" y="${y + 7}" width="${Math.max(6, x(r.mhs) - padL)}" height="18" rx="6" class="${gpu ? "bar-gpu" : "bar-cpu"}"/>
            <text x="${x(r.mhs) + 10}" y="${y + 17}" class="val">${r.mhs.toFixed(2)} MH/s</text>
            <text x="${x(r.mhs) + 10}" y="${y + 30}" class="sub">${r.speedup.toFixed(r.speedup >= 10 ? 1 : 2)}× · CPU ${r.cpuLoad}%</text>`;
    });
    return s + "</svg>";
  };

  /* Smooth Scaling Line Chart */
  MS.lineChart = function (o) {
    const w = 520, h = 250, padL = 46, padR = 34, padT = 22, padB = 34;
    const xMin = Math.min(...o.xs), xMax = Math.max(...o.xs);
    const yMin = o.yMin ?? 0, yMax = o.yMax;
    const X = (v) => padL + ((v - xMin) / (xMax - xMin || 1)) * (w - padL - padR);
    const Y = (v) => padT + (1 - (v - yMin) / (yMax - yMin)) * (h - padT - padB);
    let s = `<svg viewBox="0 0 ${w} ${h}" class="chart" role="img" aria-label="${MS.esc(o.aria || "chart")}">`;
    (o.yTicks || []).forEach((t) => {
      s += `<line x1="${padL}" y1="${Y(t)}" x2="${w - padR}" y2="${Y(t)}" class="grid"/>
            <text x="${padL - 8}" y="${Y(t) + 4}" text-anchor="end" class="axis">${o.yFmt ? o.yFmt(t) : t}</text>`;
    });
    o.xs.forEach((v) => {
      s += `<text x="${X(v)}" y="${h - 10}" text-anchor="middle" class="axis">${o.xFmt ? o.xFmt(v) : v}</text>`;
    });
    if (o.ref) {
      const rx = o.refAlign === "start" ? padL + 4 : o.refAlign === "center" ? (padL + w - padR) / 2 : w - padR;
      const ra = o.refAlign === "start" ? "start" : o.refAlign === "center" ? "middle" : "end";
      s += `<line x1="${padL}" y1="${Y(o.ref.y)}" x2="${w - padR}" y2="${Y(o.ref.y)}" class="ref"/>
            <text x="${rx}" y="${Y(o.ref.y) - 6}" text-anchor="${ra}" class="ref-lbl">${MS.esc(o.ref.label)}</text>`;
    }
    o.series.forEach((ser) => {
      const pts = ser.values.map((v, i) => [X(o.xs[i]), Y(v)]);
      const d = smoothPath(pts);
      const dy = ser.labelDy ?? -11;
      s += `<path d="${d}" class="ln ${ser.cls}"/>`;
      if (!ser.noDots) {
        pts.forEach(([px, py], i) => {
          s += `<circle cx="${r1(px)}" cy="${r1(py)}" r="4" class="dot ${ser.cls}"/>`;
          if (ser.labels && ser.labels[i]) {
            const anchor = i === 0 ? "start" : i === pts.length - 1 ? "end" : "middle";
            const dx = i === 0 ? 6 : i === pts.length - 1 ? -4 : 0;
            s += `<text x="${r1(px + dx)}" y="${r1(py + dy)}" text-anchor="${anchor}" class="pt-lbl">${MS.esc(ser.labels[i])}</text>`;
          }
        });
      }
    });
    return s + "</svg>";
  };

  /* Horizontal Stacked Bar Chart (for Paper [1] Fig. 9 & Paper [4] Fig. 7)
   * rows: [{ label, parts: [{ value, color, name }], totalLabel }] */
  MS.stackedBarH = function (rows, opts) {
    const w = 520, rowH = 54, padL = 152, padR = 68, h = rows.length * rowH + 34;
    const maxTotal = opts && opts.max ? opts.max : Math.max(...rows.map((r) => r.parts.reduce((a, p) => a + p.value, 0)), 1);
    const barW = w - padL - padR;

    let s = `<svg viewBox="0 0 ${w} ${h}" class="chart" role="img" aria-label="${MS.esc((opts && opts.aria) || "Stacked breakdown")}">`;
    rows.forEach((r, i) => {
      const y = 8 + i * rowH;
      s += `<text x="0" y="${y + 22}" class="lbl">${MS.esc(r.label)}</text>`;
      let curX = padL;
      r.parts.forEach((p) => {
        if (p.value <= 0) return;
        const pw = Math.max(2, (p.value / maxTotal) * barW);
        s += `<rect x="${r1(curX)}" y="${y + 8}" width="${r1(pw)}" height="20" rx="3" fill="${p.color}">
                <title>${MS.esc(p.name)}: ${p.value}</title>
              </rect>`;
        curX += pw;
      });
      if (r.totalLabel) {
        s += `<text x="${r1(curX + 8)}" y="${y + 22}" class="val">${MS.esc(r.totalLabel)}</text>`;
      }
    });

    if (opts && opts.legend) {
      let lx = 0;
      const ly = h - 8;
      opts.legend.forEach((lg) => {
        s += `<rect x="${lx}" y="${ly - 9}" width="9" height="9" rx="2" fill="${lg.color}"/>
              <text x="${lx + 14}" y="${ly - 1}" class="sub">${MS.esc(lg.name)}</text>`;
        lx += lg.name.length * 6.5 + 30;
      });
    }
    return s + "</svg>";
  };

  /* Paired Horizontal Comparison Bars (for Paper [5] Naive vs Macro-Period Decoder)
   * rows: [{ label, a, b, badge }] */
  MS.pairedBarH = function (rows, opts) {
    const w = 1000, rowH = 56, padL = 165, padR = 140, h = rows.length * rowH + 16;
    const maxV = Math.max(...rows.flatMap((r) => [r.a, r.b]), 1) * 1.1;
    const scale = (v) => (v / maxV) * (w - padL - padR);

    let s = `<svg viewBox="0 0 ${w} ${h}" class="chart" role="img" aria-label="${MS.esc((opts && opts.aria) || "Comparison chart")}">`;
    rows.forEach((r, i) => {
      const y = 8 + i * rowH;
      const wa = Math.max(4, scale(r.a));
      const wb = Math.max(4, scale(r.b));
      s += `<text x="0" y="${y + 18}" class="lbl">${MS.esc(r.label)}</text>
            <text x="0" y="${y + 34}" class="sub">${MS.esc(r.badge)}</text>
            <rect x="${padL}" y="${y + 4}" width="${r1(wa)}" height="14" rx="4" class="bar-cpu"/>
            <text x="${r1(padL + wa + 8)}" y="${y + 15}" class="sub">${r.a.toFixed(1)} ${opts.unit}</text>
            <rect x="${padL}" y="${y + 22}" width="${r1(wb)}" height="14" rx="4" class="bar-gpu"/>
            <text x="${r1(padL + wb + 8)}" y="${y + 33}" class="val">${r.b.toFixed(1)} ${opts.unit}</text>`;
    });
    return s + "</svg>";
  };
})();
