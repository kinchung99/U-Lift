/* U-Lift charts.js — inline SVG charts following DESIGN.md §5:
   one orange series, grey baseline at 1.0×, status bands named on-chart,
   dashed forecast, no double y-axes / rainbow / 3D, "Simulated data" label. */
window.UL = window.UL || {};

UL.charts = (function () {
  const O = '#FF7300', INK = '#2B2B2B', MUTED = '#757575', LINE = '#E6E6E6';
  const GOOD = '#0AAC23', WATCH = '#FBB315', ACT = '#DC3C3D';

  function trend(series, { width = 640, height = 220, forecastDays = null, simulated = true, fontScale = 1 } = {}) {
    if (!series.length) return '<p class="muted small">No trend data yet.</p>';
    const pad = { l: 36, r: 12, t: 10, b: 24 };
    const w = width - pad.l - pad.r, h = height - pad.t - pad.b;
    const maxY = Math.max(2.2, ...series.map((p) => p.ratio)) * 1.05;
    const minY = 0.7;
    const x = (k) => pad.l + (k / Math.max(series.length - 1, 1)) * w;
    const y = (v) => pad.t + h - ((v - minY) / (maxY - minY)) * h;
    const band = (a, b, fill, label) => {
      const y1 = y(Math.min(b, maxY)), y2 = y(a);
      return `<rect x="${pad.l}" y="${Math.min(y1, y2)}" width="${w}" height="${Math.abs(y1 - y2)}" fill="${fill}" opacity="0.12"/>` +
        `<text x="${pad.l + 4}" y="${Math.min(y1, y2) + 12 * fontScale}" font-size="${9 * fontScale}" fill="${MUTED}">${label}</text>`;
    };
    const line = series.map((p, k) => `${x(k)},${y(p.ratio)}`).join(' ');
    let fc = '';
    const last = series[series.length - 1];
    if (forecastDays != null && series.length > 1) {
      const fx = Math.min(x(series.length - 1) + Math.min(forecastDays, 14) * (w / Math.max(series.length - 1, 1)), pad.l + w);
      fc = `<line x1="${x(series.length - 1)}" y1="${y(last.ratio)}" x2="${fx}" y2="${y(2.0)}" stroke="${O}" stroke-width="2" stroke-dasharray="5 4"/>
        <text x="${pad.l + w - 150 * fontScale}" y="${y(2.0) - 6}" font-size="${11 * fontScale}" fill="${INK}" font-weight="600">reaches fix-now in ~${Math.round(forecastDays)} days</text>`;
    }
    const step = Math.ceil(series.length / 6);
    return `<svg viewBox="0 0 ${width} ${height}" style="width:100%;height:auto" role="img" aria-label="Drift trend">
      ${band(2.0, maxY, ACT, 'fix now')}${band(1.3, 2.0, WATCH, 'watch')}${band(minY, 1.3, GOOD, 'normal')}
      <line x1="${pad.l}" y1="${y(1)}" x2="${pad.l + w}" y2="${y(1)}" stroke="${MUTED}" stroke-width="1.5" stroke-dasharray="6 4"/>
      <text x="${pad.l - 30}" y="${y(1) + 4}" font-size="${10 * fontScale}" fill="${MUTED}">1.0×</text>
      <polyline points="${line}" fill="none" stroke="${O}" stroke-width="2.5"/>
      <circle cx="${x(series.length - 1)}" cy="${y(last.ratio)}" r="4" fill="${O}"/>
      ${fc}
      ${series.map((p, k) => k % step === 0 ? `<text x="${x(k) - 16}" y="${height - 6}" font-size="${9 * fontScale}" fill="${MUTED}">${p.day.slice(5)}</text>` : '').join('')}
      ${simulated ? `<text x="${pad.l + w - 90 * fontScale}" y="${pad.t + 12 * fontScale}" font-size="${10 * fontScale}" fill="${MUTED}" font-style="italic">Simulated data</text>` : ''}
    </svg>`;
  }

  function sparkline(series, { width = 140, height = 36 } = {}) {
    if (!series.length) return '';
    const vals = series.slice(-14).map((p) => p.ratio);
    const min = Math.min(...vals) - 0.1, max = Math.max(...vals) + 0.1;
    const pts = vals.map((v, k) => `${(k / Math.max(vals.length - 1, 1)) * width},${height - ((v - min) / (max - min)) * height}`).join(' ');
    const y1 = height - ((1 - min) / (max - min)) * height;
    return `<svg viewBox="0 0 ${width} ${height}" style="width:${width}px;height:${height}px" aria-hidden="true">
      <line x1="0" y1="${y1}" x2="${width}" y2="${y1}" stroke="${MUTED}" stroke-dasharray="3 3"/>
      <polyline points="${pts}" fill="none" stroke="${O}" stroke-width="2"/></svg>`;
  }

  /** 5 horizontal orange bars vs the 1.0× normal line. items: [{label, ratio|null}] */
  function fingerprintBars(items, { width = 420, rowH = 34, maxRatio = 2.0 } = {}) {
    const padL = 96, refX = padL + (width - padL - 16) * (1.0 / maxRatio);
    let rows = '';
    items.forEach((it, k) => {
      const y = k * rowH;
      if (it.ratio == null) {
        rows += `<text x="0" y="${y + 18}" font-size="12" fill="${INK}" font-weight="600">${it.label}</text>
          <text x="${padL}" y="${y + 18}" font-size="12" fill="${MUTED}">— not measured on this box</text>`;
        return;
      }
      const barW = Math.min(it.ratio / maxRatio, 1) * (width - padL - 16);
      const over = it.ratio >= 1.3;
      rows += `<text x="0" y="${y + 18}" font-size="12" fill="${INK}" font-weight="600">${it.label}</text>
        <rect x="${padL}" y="${y + 6}" width="${Math.max(barW, 2)}" height="14" rx="7" fill="${over ? ACT : O}"/>
        <text x="${padL + barW + 6}" y="${y + 18}" font-size="12" fill="${INK}" font-weight="700">${it.ratio.toFixed(2)}×</text>`;
    });
    return `<svg viewBox="0 0 ${width} ${items.length * rowH + 16}" style="width:100%;height:auto" role="img" aria-label="Ride fingerprint">
      <line x1="${refX}" y1="0" x2="${refX}" y2="${items.length * rowH}" stroke="${MUTED}" stroke-width="1.5" stroke-dasharray="5 4"/>
      ${rows}
      <text x="${refX - 22}" y="${items.length * rowH + 12}" font-size="10" fill="${MUTED}">1.0× = normal</text>
    </svg>`;
  }

  function beforeAfter(before, after, { width = 420, height = 150 } = {}) {
    const max = 2.0, padL = 90;
    const bw = (v) => (Math.min(v, max) / max) * (width - padL - 20);
    const row = (label, v, y, color) => `
      <text x="0" y="${y + 20}" font-size="13" fill="${INK}" font-weight="700">${label}</text>
      <rect x="${padL}" y="${y + 6}" width="${bw(v)}" height="20" rx="10" fill="${color}"/>
      <text x="${padL + bw(v) + 8}" y="${y + 21}" font-size="13" fill="${INK}" font-weight="700">${v.toFixed(2)}×</text>`;
    return `<svg viewBox="0 0 ${width} ${height}" style="width:100%;height:auto" role="img" aria-label="Before vs after repair">
      ${row('Before', before, 12, ACT)}
      ${row('After', after, 60, after <= 1.15 ? GOOD : ACT)}
      <line x1="${padL + bw(1)}" y1="4" x2="${padL + bw(1)}" y2="${height - 30}" stroke="${MUTED}" stroke-width="1.5" stroke-dasharray="5 4"/>
      <text x="0" y="${height - 8}" font-size="11" fill="${MUTED}">1 = this lift's normal · Verified needs under 1.15×</text>
    </svg>`;
  }

  function bars(data, { width = 560, height = 180, sample = true } = {}) {
    const pad = { l: 34, b: 24, t: 10 };
    const max = Math.max(...data.map((d) => d.hours)) * 1.1;
    const bw = (width - pad.l - 20) / data.length;
    return `<svg viewBox="0 0 ${width} ${height}" style="width:100%;height:auto" role="img" aria-label="Downtime per month">
      ${data.map((d, k) => {
        const h = (d.hours / max) * (height - pad.t - pad.b);
        const x = pad.l + k * bw;
        return `<rect x="${x + 8}" y="${height - pad.b - h}" width="${bw - 16}" height="${h}" rx="6" fill="${O}"/>
          <text x="${x + bw / 2}" y="${height - pad.b - h - 4}" font-size="11" fill="${INK}" font-weight="700" text-anchor="middle">${d.hours}</text>
          <text x="${x + bw / 2}" y="${height - 8}" font-size="10" fill="${MUTED}" text-anchor="middle">${d.month}</text>`;
      }).join('')}
      ${sample ? `<text x="${width - 70}" y="${pad.t + 8}" font-size="10" fill="${MUTED}" font-style="italic">Sample</text>` : ''}
    </svg>`;
  }

  /** Circular health gauge ring: colour follows the grade, number stays bold black. */
  function gaugeRing(grade, drift, size = 150) {
    const r = size / 2 - 12, c = 2 * Math.PI * r;
    const color = grade === 'A' || grade === 'B' ? GOOD : grade === 'C' ? WATCH : grade === 'D' ? ACT : INK;
    const frac = Math.min(Math.max((drift - 0.7) / 1.5, 0.05), 1);
    return `<div class="gauge" style="width:${size}px;height:${size}px">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="#EFEFEF" stroke-width="12" fill="none"/>
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="${color}" stroke-width="12" fill="none" stroke-linecap="round"
          stroke-dasharray="${c * frac} ${c}"/>
      </svg>
      <div class="gv"><div class="g">${grade}</div><div class="s">${drift.toFixed(2)}× drift</div></div>
    </div>`;
  }

  const PART_META = {
    door_rollers_track: { label: 'Door rollers / track' },
    brake: { label: 'Brake / brake switch' },
    door_locks: { label: 'Door locks / contacts' },
    guide_shoes: { label: 'Guide shoes / rails' },
    levelling_drive: { label: 'Levelling / drive' }
  };

  /** Mechanical cutaway with numbered clickable pins (data-part) coloured by risk. */
  function liftDiagram(risks, { width = 260, height = 320 } = {}) {
    const color = (part) => {
      const r = risks.find((x) => x.part === part);
      if (!r || r.status === 'no_data') return '#C9C9C9';
      return r.status === 'high' ? ACT : r.status === 'medium' ? WATCH : GOOD;
    };
    const ranked = [...risks].sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
    const pin = (part, cx, cy) => {
      const n = ranked.findIndex((r) => r.part === part) + 1;
      return `<g class="pin" data-part="${part}"><circle cx="${cx}" cy="${cy}" r="9" fill="#fff" stroke="${INK}" stroke-width="1.5"/>
        <text x="${cx}" y="${cy + 4}" text-anchor="middle" font-size="10" font-weight="800" fill="${INK}">${n}</text></g>`;
    };
    return `<svg viewBox="0 0 ${width} ${height}" style="width:100%;max-width:${width}px;height:auto" role="img" aria-label="Lift mechanical diagram">
      <rect x="40" y="10" width="150" height="300" fill="none" stroke="${LINE}" stroke-width="2" rx="8"/>
      <rect x="66" y="120" width="98" height="120" fill="#fff" stroke="${INK}" stroke-width="2" rx="10"/>
      <rect x="98" y="120" width="34" height="120" fill="none" stroke="${INK}" stroke-width="1.5"/>
      <rect x="86" y="248" width="58" height="14" rx="4" fill="${color('levelling_drive')}"/>
      <rect x="70" y="128" width="14" height="104" rx="3" fill="${color('guide_shoes')}"/>
      <rect x="146" y="128" width="14" height="104" rx="3" fill="${color('guide_shoes')}"/>
      <circle cx="96" cy="104" r="8" fill="${color('door_rollers_track')}"/>
      <circle cx="134" cy="104" r="8" fill="${color('door_rollers_track')}"/>
      <rect x="96" y="196" width="38" height="10" rx="3" fill="${color('door_locks')}"/>
      <rect x="120" y="30" width="14" height="88" rx="3" fill="${color('brake')}"/>
      <line x1="103" y1="10" x2="103" y2="104" stroke="#999" stroke-width="1"/>
      <line x1="127" y1="10" x2="127" y2="104" stroke="#999" stroke-width="1"/>
      ${pin('door_rollers_track', 96, 88)}${pin('brake', 142, 60)}${pin('door_locks', 152, 201)}${pin('guide_shoes', 56, 180)}${pin('levelling_drive', 115, 270)}
      <text x="40" y="326" font-size="9" fill="${MUTED}">Tap a pin to inspect</text>
    </svg>`;
  }

  return { trend, sparkline, fingerprintBars, beforeAfter, bars, gaugeRing, liftDiagram, PART_META };
})();
