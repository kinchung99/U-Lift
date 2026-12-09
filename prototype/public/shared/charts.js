/* U-Lift charts.js — precision inline SVG charts following DESIGN.md §5:
   one orange series, grey baseline at 1.0×, status bands named on-chart,
   dashed forecast, no double y-axes / rainbow / 3D, "Simulated data" label. */
window.UL = window.UL || {};

UL.charts = (function () {
  const O = '#FF7300', ODEEP = '#D35F00', INK = '#2B2B2B', MUTED = '#757575', LINE = '#E6E6E6';
  const GOOD = '#0AAC23', WATCH = '#FBB315', ACT = '#DC3C3D';
  let uid = 0;

  function trend(series, { width = 640, height = 220, forecastDays = null, simulated = true, fontScale = 1 } = {}) {
    if (!series.length) return '<p class="muted small">No trend data yet.</p>';
    const id = ++uid;
    const pad = { l: 42, r: 16, t: 14, b: 26 };
    const w = width - pad.l - pad.r, h = height - pad.t - pad.b;
    const maxY = Math.max(2.2, ...series.map((p) => p.ratio)) * 1.05;
    const minY = 0.7;
    const hasFc = forecastDays != null && series.length > 1;
    const fcSpan = hasFc ? Math.min(Math.max(forecastDays, 2), 14) : 0;
    const totalX = Math.max(series.length - 1, 1) + (hasFc ? Math.max(fcSpan, 5) : 0);
    const x = (k) => pad.l + (k / totalX) * w;
    const y = (v) => pad.t + h - ((v - minY) / (maxY - minY)) * h;
    const band = (a, b, fill, label, labelCol) => {
      const y1 = y(Math.min(b, maxY)), y2 = y(a);
      return `<rect x="${pad.l}" y="${Math.min(y1, y2)}" width="${w}" height="${Math.abs(y1 - y2)}" fill="${fill}" opacity="0.085"/>` +
        `<line x1="${pad.l}" y1="${Math.min(y1, y2)}" x2="${pad.l + w}" y2="${Math.min(y1, y2)}" stroke="${fill}" stroke-opacity=".22" stroke-width="1"/>` +
        `<text x="${pad.l + 8}" y="${Math.min(y1, y2) + 13 * fontScale}" font-size="${(9.5 * fontScale).toFixed(1)}" font-weight="600" fill="${labelCol || MUTED}">${label}</text>`;
    };
    const pts = series.map((p, k) => `${x(k).toFixed(1)},${y(p.ratio).toFixed(1)}`).join(' ');
    const area = `${x(0).toFixed(1)},${(pad.t + h).toFixed(1)} ${pts} ${x(series.length - 1).toFixed(1)},${(pad.t + h).toFixed(1)}`;
    let fc = '';
    const last = series[series.length - 1];
    if (hasFc) {
      const lx = x(series.length - 1), ly = y(last.ratio);
      const fx = Math.min(x(series.length - 1 + fcSpan), pad.l + w - 4);
      const fy = y(2.0);
      const labelTxt = `reaches fix-now in ~${Math.round(forecastDays)} days`;
      const pillW = Math.max(140, labelTxt.length * 6.4) * fontScale;
      const pillH = 20 * fontScale;
      const pillX = Math.max(pad.l + 8, Math.min(fx - pillW / 2, pad.l + w - pillW - 6));
      const pillY = (fy - pillH - 4 < pad.t + 18 * fontScale) ? fy + 6 : fy - pillH - 4;
      fc = `<line x1="${lx.toFixed(1)}" y1="${ly.toFixed(1)}" x2="${fx.toFixed(1)}" y2="${fy.toFixed(1)}" stroke="${O}" stroke-width="2" stroke-dasharray="5 4" stroke-linecap="round"/>
        <circle cx="${fx.toFixed(1)}" cy="${fy.toFixed(1)}" r="3.8" fill="#FFFFFF" stroke="${ACT}" stroke-width="2"/>
        <rect x="${pillX.toFixed(1)}" y="${pillY.toFixed(1)}" width="${pillW.toFixed(1)}" height="${pillH.toFixed(1)}" rx="${(pillH / 2).toFixed(1)}" fill="#FFFFFF" stroke="#E5E7EC" stroke-width="1"/>
        <text x="${(pillX + pillW / 2).toFixed(1)}" y="${(pillY + pillH * 0.68).toFixed(1)}" text-anchor="middle" font-size="${(10.5 * fontScale).toFixed(1)}" fill="${INK}" font-weight="700">${labelTxt}</text>`;
    }
    const step = Math.ceil(series.length / 6);
    const lx = x(series.length - 1), ly = y(last.ratio);
    return `<svg viewBox="0 0 ${width} ${height}" style="width:100%;height:auto" role="img" aria-label="Drift trend">
      <defs>
        <linearGradient id="tr-fill-${id}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${O}" stop-opacity=".22"/><stop offset="100%" stop-color="${O}" stop-opacity=".01"/>
        </linearGradient>
      </defs>
      ${band(2.0, maxY, ACT, 'Fix now', '#B52B2C')}${band(1.3, 2.0, WATCH, 'Watch', '#8A5E00')}${band(minY, 1.3, GOOD, 'Normal', '#087F1C')}
      <line x1="${pad.l}" y1="${y(1).toFixed(1)}" x2="${pad.l + w}" y2="${y(1).toFixed(1)}" stroke="#8F95A0" stroke-width="1.3" stroke-dasharray="5 4"/>
      <text x="${pad.l - 6}" y="${(y(1) + 3.5).toFixed(1)}" text-anchor="end" font-size="${(10 * fontScale).toFixed(1)}" font-weight="600" fill="${MUTED}">1.0×</text>
      <text x="${pad.l - 6}" y="${(y(1.3) + 3.5).toFixed(1)}" text-anchor="end" font-size="${(9.5 * fontScale).toFixed(1)}" fill="${MUTED}">1.3×</text>
      <text x="${pad.l - 6}" y="${(y(2.0) + 3.5).toFixed(1)}" text-anchor="end" font-size="${(9.5 * fontScale).toFixed(1)}" fill="${MUTED}">2.0×</text>
      <polygon points="${area}" fill="url(#tr-fill-${id})"/>
      <polyline points="${pts}" fill="none" stroke="${O}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="8" fill="${O}" opacity=".16"/>
      <circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="4.2" fill="${O}" stroke="#FFFFFF" stroke-width="2"/>
      ${fc}
      ${series.map((p, k) => k % step === 0 ? `<text x="${x(k).toFixed(1)}" y="${height - 7}" text-anchor="middle" font-size="${(9.5 * fontScale).toFixed(1)}" fill="${MUTED}">${p.day.slice(5)}</text>` : '').join('')}
      ${simulated ? `<text x="${pad.l + w - 4}" y="${pad.t + 12 * fontScale}" text-anchor="end" font-size="${(9.5 * fontScale).toFixed(1)}" fill="${MUTED}" font-style="italic">Simulated data</text>` : ''}
    </svg>`;
  }

  function sparkline(series, { width = 140, height = 36 } = {}) {
    if (!series.length) return '';
    const id = ++uid;
    const vals = series.slice(-14).map((p) => p.ratio);
    const min = Math.min(...vals) - 0.1, max = Math.max(...vals) + 0.1;
    const pts = vals.map((v, k) => `${((k / Math.max(vals.length - 1, 1)) * (width - 6) + 3).toFixed(1)},${(height - 4 - ((v - min) / (max - min)) * (height - 8)).toFixed(1)}`).join(' ');
    const y1 = height - 4 - ((1 - min) / (max - min)) * (height - 8);
    const lx = width - 3, ly = height - 4 - ((vals[vals.length - 1] - min) / (max - min)) * (height - 8);
    return `<svg viewBox="0 0 ${width} ${height}" style="width:${width}px;height:${height}px" aria-hidden="true">
      <defs><linearGradient id="sl-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${O}" stop-opacity=".18"/><stop offset="100%" stop-color="${O}" stop-opacity="0"/></linearGradient></defs>
      <polygon points="3,${height} ${pts} ${lx},${height}" fill="url(#sl-${id})"/>
      <line x1="0" y1="${y1.toFixed(1)}" x2="${width}" y2="${y1.toFixed(1)}" stroke="#C8CCD4" stroke-dasharray="3 3"/>
      <polyline points="${pts}" fill="none" stroke="${O}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="${lx}" cy="${ly.toFixed(1)}" r="2.6" fill="${O}" stroke="#FFFFFF" stroke-width="1"/></svg>`;
  }

  /** 5 horizontal orange bars vs the 1.0× normal line. items: [{label, ratio|null}] */
  function fingerprintBars(items, { width = 420, rowH = 34, maxRatio = 2.0 } = {}) {
    const padL = 96, span = width - padL - 56, refX = padL + span * (1.0 / maxRatio);
    let rows = '';
    items.forEach((it, k) => {
      const y = k * rowH;
      if (it.ratio == null) {
        rows += `<text x="0" y="${y + 18}" font-size="12" fill="${INK}" font-weight="600">${it.label}</text>
          <rect x="${padL}" y="${y + 7}" width="${span}" height="12" rx="6" fill="#F2F3F6"/>
          <text x="${padL + 8}" y="${y + 17}" font-size="10.5" fill="${MUTED}">not measured on this box</text>`;
        return;
      }
      const barW = Math.min(it.ratio / maxRatio, 1) * span;
      const over = it.ratio >= 1.3;
      rows += `<text x="0" y="${y + 18}" font-size="12" fill="${INK}" font-weight="600">${it.label}</text>
        <rect x="${padL}" y="${y + 7}" width="${span}" height="12" rx="6" fill="#F2F3F6"/>
        <rect x="${padL}" y="${y + 7}" width="${Math.max(barW, 4)}" height="12" rx="6" fill="${over ? ACT : O}"/>
        <text x="${padL + span + 10}" y="${y + 17.5}" font-size="12" fill="${over ? '#C62F30' : INK}" font-weight="700">${it.ratio.toFixed(2)}×</text>`;
    });
    return `<svg viewBox="0 0 ${width} ${items.length * rowH + 18}" style="width:100%;height:auto" role="img" aria-label="Ride fingerprint">
      ${rows}
      <line x1="${refX}" y1="2" x2="${refX}" y2="${items.length * rowH}" stroke="#8F95A0" stroke-width="1.4" stroke-dasharray="4 3"/>
      <text x="${refX}" y="${items.length * rowH + 13}" text-anchor="middle" font-size="10" font-weight="600" fill="${MUTED}">1.0× normal</text>
    </svg>`;
  }

  function beforeAfter(before, after, { width = 420, height = 148 } = {}) {
    const max = 2.0, padL = 78, span = width - padL - 64;
    const bw = (v) => (Math.min(v, max) / max) * span;
    const row = (label, v, y, color) => `
      <text x="0" y="${y + 19}" font-size="13" fill="${INK}" font-weight="700">${label}</text>
      <rect x="${padL}" y="${y + 5}" width="${span}" height="20" rx="10" fill="#F2F3F6"/>
      <rect x="${padL}" y="${y + 5}" width="${Math.max(bw(v), 6)}" height="20" rx="10" fill="${color}"/>
      <text x="${padL + span + 10}" y="${y + 20}" font-size="13" fill="${INK}" font-weight="700">${v.toFixed(2)}×</text>`;
    const refX = padL + bw(1);
    return `<svg viewBox="0 0 ${width} ${height}" style="width:100%;height:auto" role="img" aria-label="Before vs after repair">
      ${row('Before', before, 14, ACT)}
      ${row('After', after, 58, after <= 1.15 ? GOOD : ACT)}
      <line x1="${refX}" y1="6" x2="${refX}" y2="${height - 34}" stroke="#8F95A0" stroke-width="1.5" stroke-dasharray="5 4"/>
      <text x="${refX}" y="${height - 20}" text-anchor="middle" font-size="10" font-weight="600" fill="${MUTED}">1.0× normal</text>
      <text x="0" y="${height - 4}" font-size="11" fill="${MUTED}">Verified requires readings back under 1.15×.</text>
    </svg>`;
  }

  function bars(data, { width = 560, height = 184, sample = true } = {}) {
    const id = ++uid;
    const pad = { l: 28, r: 16, b: 26, t: 18 };
    const max = Math.max(...data.map((d) => d.hours)) * 1.12;
    const chartH = height - pad.t - pad.b;
    const bw = (width - pad.l - pad.r) / data.length;
    return `<svg viewBox="0 0 ${width} ${height}" style="width:100%;height:auto" role="img" aria-label="Downtime per month">
      <defs>
        <linearGradient id="br-${id}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#FF8C2B"/><stop offset="100%" stop-color="${ODEEP}"/>
        </linearGradient>
      </defs>
      <line x1="${pad.l}" y1="${pad.t + chartH * 0.5}" x2="${width - pad.r}" y2="${pad.t + chartH * 0.5}" stroke="#EFEFF3" stroke-dasharray="3 4"/>
      <line x1="${pad.l}" y1="${height - pad.b}" x2="${width - pad.r}" y2="${height - pad.b}" stroke="${LINE}"/>
      ${data.map((d, k) => {
        const h = (d.hours / max) * chartH;
        const x = pad.l + k * bw;
        const barW = Math.min(44, bw - 22);
        const bx = x + (bw - barW) / 2;
        return `<rect x="${bx}" y="${pad.t}" width="${barW}" height="${chartH}" rx="7" fill="#F6F7F9"/>
          <rect x="${bx}" y="${height - pad.b - h}" width="${barW}" height="${h}" rx="7" fill="url(#br-${id})"/>
          <text x="${x + bw / 2}" y="${height - pad.b - h - 6}" font-size="11.5" fill="${INK}" font-weight="700" text-anchor="middle">${d.hours}h</text>
          <text x="${x + bw / 2}" y="${height - 8}" font-size="10.5" font-weight="600" fill="${MUTED}" text-anchor="middle">${d.month}</text>`;
      }).join('')}
      ${sample ? `<text x="${width - pad.r}" y="${pad.t - 4}" text-anchor="end" font-size="10" fill="${MUTED}" font-style="italic">Sample</text>` : ''}
    </svg>`;
  }

  /** Circular health gauge ring: precision recessed double-track with semantic grade arc. */
  function gaugeRing(grade, drift, size = 152) {
    const r = size / 2 - 14, c = 2 * Math.PI * r;
    const color = grade === 'A' || grade === 'B' ? GOOD : grade === 'C' ? WATCH : grade === 'D' ? ACT : INK;
    const frac = Math.min(Math.max((drift - 0.7) / 1.5, 0.08), 1);
    return `<div class="gauge" style="width:${size}px;height:${size}px">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
        <circle cx="${size / 2}" cy="${size / 2}" r="${r + 8}" stroke="#F0F1F4" stroke-width="1.5" fill="none"/>
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="#F1F2F5" stroke-width="11" fill="none"/>
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="${color}" stroke-width="11" fill="none" stroke-linecap="round"
          stroke-dasharray="${(c * frac).toFixed(1)} ${c.toFixed(1)}"/>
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
