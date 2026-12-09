/* U-Lift twin.js — precision architectural & mechanical SVG visualizations shared by
   Dashboard, JMB, Technician, and Hardware Studio:
   building(): nocturnal architectural sectional elevation with live cars, hoistways, Pi pods & 5G mast
   elevator(): mechanical engineering cutaway of one lift, parts colour-coded by AI wear risk
   netmap():   edge-node telemetry topology (Pi nodes -> U Mobile 5G -> U-Lift cloud AI -> apps)
   spark():    compact sensor sparkline with area fill against the 1.0x normal line
   pulse()/ping(): event-driven packet animations (SMIL). */
window.UL = window.UL || {};

UL.twin = (function () {
  const O = '#FF7300', OSOFT = '#FF9C40', INK = '#2B2B2B', MUTED = '#757575';
  const GOOD = '#0AAC23', GOODT = '#087F1C', WATCH = '#FBB315', ACT = '#DC3C3D';
  let uid = 0;

  const short = (id) => { const m = /-([A-Z])-L(\d)/.exec(id || ''); return m ? m[1] + m[2] : id; };
  const statusOf = (l) => (l.open_p0 > 0 ? 'p0' : l.stopped || l.grade === 'E' ? 'out_of_service' : l.status || 'good');
  const carTone = (s, g) => {
    if (s === 'p0') return { top: '#E84A4B', bot: '#9E1E20', rim: '#FF7B7C', text: '#FFFFFF' };
    if (s === 'out_of_service') return { top: '#52555E', bot: '#34373E', rim: '#6F737E', text: '#E6E6EA' };
    if (g === 'A') return { top: '#14A330', bot: '#076B19', rim: '#3FD45C', text: '#FFFFFF' };
    if (g === 'B') return { top: '#18B838', bot: '#097E1F', rim: '#4EE06B', text: '#FFFFFF' };
    if (g === 'C') return { top: '#FFC438', bot: '#D99200', rim: '#FFE08A', text: INK };
    if (g === 'D') return { top: '#E84849', bot: '#AA2022', rim: '#FF7D7E', text: '#FFFFFF' };
    return { top: '#52555E', bot: '#34373E', rim: '#6F737E', text: '#E6E6EA' };
  };
  const STATUS_WORD = { good: 'running well', watch: 'watch', act_now: 'act now', out_of_service: 'stopped', p0: 'possible entrapment', sensor_offline: 'sensor offline' };
  const METRIC = { start_jerk: 'Start jerk', stop_jolt: 'Stop jolt', shake_rms: 'Shaft shake', door_jolt: 'Door jolt', top_speed_mps: 'Top speed', trip_s: 'Trip time', door_sound_db: 'Door sound', door_open_s: 'Door open time', door_close_s: 'Door close time' };
  const metric = (m) => METRIC[m] || m.replace(/_/g, ' ');
  const hash = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

  /* ---------------- building digital twin (nocturnal architectural elevation) ---------------- */
  function building(lifts, { selected } = {}) {
    const id = ++uid;
    const W = 900, H = 336, ground = 298;
    const blocks = {};
    lifts.forEach((l) => { (blocks[l.block] = blocks[l.block] || []).push(l); });
    const keys = Object.keys(blocks).sort();
    const n = Math.max(keys.length, 1), x0 = 20, x1 = 776, gap = 16;
    const bw = (x1 - x0 - gap * (n - 1)) / n;
    const towerX = 844, towerTop = 58;
    const rises = [10, 24, 4, 30, 14, 20];

    let defs = `
      <linearGradient id="tw-sky-${id}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#141519"/><stop offset="100%" stop-color="#0A0B0D"/>
      </linearGradient>
      <radialGradient id="tw-glow-${id}" cx="93%" cy="18%" r="48%">
        <stop offset="0%" stop-color="${O}" stop-opacity=".22"/><stop offset="55%" stop-color="${O}" stop-opacity=".05"/><stop offset="100%" stop-color="${O}" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="tw-bldg-${id}" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#22242A"/><stop offset="55%" stop-color="#18191E"/><stop offset="100%" stop-color="#121317"/>
      </linearGradient>
      <linearGradient id="tw-shaft-${id}" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#07080A"/><stop offset="50%" stop-color="#0E1015"/><stop offset="100%" stop-color="#08090C"/>
      </linearGradient>
      <linearGradient id="tw-mast-${id}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#8C939E"/><stop offset="100%" stop-color="#3A3F47"/>
      </linearGradient>
      <filter id="tw-bloom-${id}" x="-60%" y="-60%" width="220%" height="220%">
        <feGaussianBlur stdDeviation="2.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
      <pattern id="tw-grid-${id}" width="36" height="36" patternUnits="userSpaceOnUse">
        <path d="M 36 0 L 0 0 0 36" fill="none" stroke="#FFFFFF" stroke-opacity=".035" stroke-width=".75"/>
      </pattern>`;

    let out = `
      <rect x="0" y="0" width="${W}" height="${H}" rx="12" fill="url(#tw-sky-${id})"/>
      <rect x="0" y="0" width="${W}" height="${ground}" fill="url(#tw-grid-${id})"/>
      <rect x="0" y="0" width="${W}" height="${ground}" fill="url(#tw-glow-${id})"/>`;

    // Subtle elevation datum lines
    for (let gy = 98; gy < ground; gy += 50) {
      out += `<line x1="12" y1="${gy}" x2="${W - 12}" y2="${gy}" stroke="#FFFFFF" stroke-opacity=".03" stroke-dasharray="2 6"/>`;
    }

    // Back-layer RF arcs & packets (behind towers so foreground stays crisp)
    let arcs = '', packets = '';
    keys.forEach((b, k) => {
      const x = x0 + k * (bw + gap), top = 54 + rises[k % rises.length];
      const ax = x + bw / 2, ay = top - 18;
      const ctrlY = Math.min(ay, towerTop) - 24 - (k % 2) * 8;
      const d = `M${ax.toFixed(1)} ${ay} Q ${((ax + towerX) / 2).toFixed(1)} ${ctrlY} ${towerX} ${towerTop + 14}`;
      arcs += `<path d="${d}" fill="none" stroke="${O}" stroke-opacity=".22" stroke-width="1.1" stroke-dasharray="2 5"/>`;
      packets += `<g opacity="0" data-pkt="${b}">
        <circle r="6" fill="${O}" opacity=".32" filter="url(#tw-bloom-${id})"/>
        <circle r="2.8" fill="#FFD3A6"/>
        <animateMotion dur="0.95s" begin="indefinite" fill="freeze" path="${d}"/>
        <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.08;.86;1" dur="0.95s" begin="indefinite" fill="freeze"/>
      </g>`;
    });
    out += arcs;

    // Residential apartment blocks (Blocks A-F)
    keys.forEach((b, k) => {
      const x = x0 + k * (bw + gap), top = 54 + rises[k % rises.length];
      const ax = x + bw / 2, ay = top - 18;
      const bh = ground - top;
      const s1 = x + bw * 0.34, s2 = x + bw * 0.66, sw = 28;
      const shaftTop = top + 16, shaftBot = ground - 10, carH = 29, carW = 22;

      // Rooftop mechanical penthouse + parapet + RF transceiver mast
      out += `<g>
        <rect x="${x + 14}" y="${top - 10}" width="${bw - 28}" height="10" rx="2" fill="#1F2228" stroke="#30343D" stroke-width=".8"/>
        <line x1="${x + 20}" y1="${top - 5}" x2="${x + bw - 20}" y2="${top - 5}" stroke="#343943" stroke-width="1" stroke-dasharray="3 3"/>
        <line x1="${ax}" y1="${top - 10}" x2="${ax}" y2="${ay}" stroke="#7B828E" stroke-width="1.4"/>
        <circle cx="${ax}" cy="${ay}" r="4.5" fill="${O}" opacity=".22"/>
        <circle cx="${ax}" cy="${ay}" r="2.2" fill="${OSOFT}"/>
      </g>`;

      // Main architectural tower body + subtle cornice highlight + podium lobby
      out += `<rect x="${x}" y="${top}" width="${bw}" height="${bh}" rx="4" fill="url(#tw-bldg-${id})" stroke="#2C3038" stroke-width="1"/>
        <line x1="${x + 2}" y1="${top + 1}" x2="${x + bw - 2}" y2="${top + 1}" stroke="#FFFFFF" stroke-opacity=".14" stroke-width="1"/>
        <rect x="${x - 2}" y="${ground - 8}" width="${bw + 4}" height="8" rx="1.5" fill="#1D2026" stroke="#2F333C" stroke-width=".8"/>`;

      // Architectural floor slab ribs & subtle illuminated residential window louvers on left/right wings
      const leftWinX = x + 6, rightWinX = x + bw - 17;
      for (let wy = top + 16; wy < ground - 16; wy += 14) {
        out += `<line x1="${x + 1}" y1="${wy + 10}" x2="${x + bw - 1}" y2="${wy + 10}" stroke="#FFFFFF" stroke-opacity=".04" stroke-width=".7"/>`;
        [leftWinX, rightWinX].forEach((wx, side) => {
          const h = hash(`${b}${wy}${side}`);
          const warm = h % 7 === 0, soft = h % 5 === 1;
          const fill = warm ? '#734C1F' : soft ? '#2B313C' : '#111317';
          const opacity = warm ? '.75' : soft ? '.85' : '.95';
          out += `<rect x="${wx}" y="${wy}" width="11" height="6" rx="1" fill="${fill}" fill-opacity="${opacity}"/>`;
          if (warm) out += `<line x1="${wx + 1}" y1="${wy + 5.5}" x2="${wx + 10}" y2="${wy + 5.5}" stroke="#FF9C40" stroke-opacity=".35" stroke-width=".8"/>`;
        });
      }

      // Two glass hoistways + engineered cars per block
      blocks[b].sort((p, q) => p.name.localeCompare(q.name)).forEach((l, j) => {
        const sx = (j === 0 ? s1 : s2) - sw / 2;
        const st = statusOf(l), sel = l.id === selected;
        const travel = shaftBot - shaftTop - carH - 6;
        const still = st === 'out_of_service' || st === 'p0';
        const rest = st === 'out_of_service' ? travel : st === 'p0' ? Math.round(travel * 0.45) : 0;
        const h = hash(l.id), dur = 8 + (h % 7), delay = -(((Date.now() / 1000) + (h % 9)) % (2 * dur)).toFixed(2);
        const online = l.box_id ? !!l.sensor_online : null;
        const tone = carTone(st, l.grade);
        const cid = `c-${id}-${k}-${j}`;
        defs += `<linearGradient id="${cid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${tone.top}"/><stop offset="100%" stop-color="${tone.bot}"/></linearGradient>`;

        // Keep exact DOM sibling order expected by dashboard.js markTwinSelection():
        // 1) <rect class="shaft">   2) ONE <g> rail/rope group   3) <g class="car">
        let railTicks = '';
        for (let ry = shaftTop + 14; ry < shaftBot - 8; ry += 14) {
          railTicks += `<line x1="${sx + 2}" y1="${ry}" x2="${sx + 4.5}" y2="${ry}" stroke="#272B33" stroke-width=".8"/><line x1="${sx + sw - 4.5}" y1="${ry}" x2="${sx + sw - 2}" y2="${ry}" stroke="#272B33" stroke-width=".8"/>`;
        }
        out += `<rect class="shaft" x="${sx}" y="${shaftTop}" width="${sw}" height="${shaftBot - shaftTop}" rx="3" fill="url(#tw-shaft-${id})" stroke="${sel ? O : '#2A2E36'}" stroke-width="${sel ? 1.5 : 1}"/>
          <g pointer-events="none">
            <line x1="${sx + 3}" y1="${shaftTop + 2}" x2="${sx + 3}" y2="${shaftBot - 2}" stroke="#1E222A" stroke-width="1"/>
            <line x1="${sx + sw - 3}" y1="${shaftTop + 2}" x2="${sx + sw - 3}" y2="${shaftBot - 2}" stroke="#1E222A" stroke-width="1"/>
            <line x1="${sx + sw / 2 - 1.5}" y1="${shaftTop + 1}" x2="${sx + sw / 2 - 1.5}" y2="${shaftBot - 1}" stroke="#353A44" stroke-width=".85"/>
            <line x1="${sx + sw / 2 + 1.5}" y1="${shaftTop + 1}" x2="${sx + sw / 2 + 1.5}" y2="${shaftBot - 1}" stroke="#282C34" stroke-width=".75"/>
            ${railTicks}
          </g>
          <g class="car ${still ? 'still' : ''} ${sel ? 'selected' : ''}" data-lift="${l.id}" tabindex="0" role="button" aria-label="Block ${l.block} ${l.name}, grade ${l.grade}, ${STATUS_WORD[st] || st}" transform="translate(${sx + (sw - carW) / 2} ${shaftTop + 3})">
            <title>Block ${l.block} ${l.name}: grade ${l.grade}, ${STATUS_WORD[st] || st}${online === false ? ', Pi node offline' : ''}</title>
            <g class="car-move" style="--d:${dur}s;--dl:${delay}s;--travel:${travel}px;${still ? `transform:translateY(${rest}px)` : ''}">
              ${online ? `<circle class="node-glow" cx="${carW / 2}" cy="-3.5" r="7.5" fill="${O}" opacity=".45" filter="url(#tw-bloom-${id})"/>` : ''}
              <rect x="${carW / 2 - 6}" y="-5.5" width="12" height="4.5" rx="1.2" fill="#23262D" stroke="${online === false ? '#5A5E68' : online ? O : '#3C4049'}" stroke-width=".8"/>
              <rect x="${carW / 2 - 3}" y="-4.3" width="6" height="2" rx=".8" fill="${online === false ? '#686D78' : online ? OSOFT : '#434852'}"/>
              ${st === 'p0' ? `<rect x="-3.5" y="-3.5" width="${carW + 7}" height="${carH + 7}" rx="6" fill="none" stroke="${ACT}" stroke-width="1.8" filter="url(#tw-bloom-${id})"><animate attributeName="opacity" values="1;.2;1" dur="1.1s" repeatCount="indefinite"/></rect>` : ''}
              <rect class="car-body" width="${carW}" height="${carH}" rx="3.5" fill="url(#${cid})" stroke="${sel ? '#fff' : 'none'}" stroke-width="1.8"/>
              <line x1="2.5" y1="1.5" x2="${carW - 2.5}" y2="1.5" stroke="${tone.rim}" stroke-opacity=".7" stroke-width="1"/>
              <line x1="${carW / 2}" y1="3" x2="${carW / 2}" y2="${carH - 3}" stroke="#000000" stroke-opacity=".16" stroke-width="1"/>
              <rect x="2" y="${carH - 3.5}" width="${carW - 4}" height="1.8" rx=".8" fill="#000000" fill-opacity=".28"/>
              <text x="${carW / 2}" y="${carH / 2 + 4.2}" text-anchor="middle" font-size="11.5" font-weight="800" fill="${tone.text}">${st === 'p0' ? '!' : l.grade}</text>
            </g>
          </g>`;
      });

      out += `<text x="${ax}" y="${ground + 22}" text-anchor="middle" font-size="11" font-weight="600" fill="#A4AAB4">Block ${b}</text>`;
    });

    // Engineered 5G macro lattice tower + massive-MIMO panels + RF wavefront rings
    out += `<g>
      <path d="M${towerX - 18} ${ground} L${towerX - 3.5} ${towerTop + 26} L${towerX + 3.5} ${towerTop + 26} L${towerX + 18} ${ground}" fill="none" stroke="url(#tw-mast-${id})" stroke-width="1.7" stroke-linejoin="round"/>
      <line x1="${towerX}" y1="${towerTop + 2}" x2="${towerX}" y2="${towerTop + 28}" stroke="#8D94A0" stroke-width="2.2" stroke-linecap="round"/>
      <g stroke="#505662" stroke-width="1.1" fill="none">
        <path d="M${towerX - 15} ${ground - 26} L${towerX + 12} ${ground - 72} M${towerX + 15} ${ground - 26} L${towerX - 12} ${ground - 72}"/>
        <path d="M${towerX - 12} ${ground - 72} L${towerX + 9} ${ground - 120} M${towerX + 12} ${ground - 72} L${towerX - 9} ${ground - 120}"/>
        <path d="M${towerX - 9} ${ground - 120} L${towerX + 6} ${ground - 166} M${towerX + 9} ${ground - 120} L${towerX - 6} ${ground - 166}"/>
        <line x1="${towerX - 12}" y1="${ground - 72}" x2="${towerX + 12}" y2="${ground - 72}"/>
        <line x1="${towerX - 9}" y1="${ground - 120}" x2="${towerX + 9}" y2="${ground - 120}"/>
        <line x1="${towerX - 6}" y1="${ground - 166}" x2="${towerX + 6}" y2="${ground - 166}"/>
      </g>
      <rect x="${towerX - 10}" y="${towerTop + 10}" width="5" height="20" rx="1.5" fill="#B5BCC8" stroke="#2D313A" stroke-width=".7"/>
      <rect x="${towerX + 5}" y="${towerTop + 10}" width="5" height="20" rx="1.5" fill="#B5BCC8" stroke="#2D313A" stroke-width=".7"/>
      <rect x="${towerX - 2.5}" y="${towerTop + 8}" width="5" height="22" rx="1.5" fill="#D5DBE5" stroke="#2D313A" stroke-width=".7"/>
      <g stroke="${O}" fill="none" stroke-linecap="round">
        <path d="M${towerX - 14} ${towerTop + 6} a16 16 0 0 0 0 20" stroke-width="1.8" stroke-opacity=".85"/>
        <path d="M${towerX + 14} ${towerTop + 6} a16 16 0 0 1 0 20" stroke-width="1.8" stroke-opacity=".85"/>
        <path d="M${towerX - 21} ${towerTop - 1} a26 26 0 0 0 0 34" stroke-width="1.4" stroke-opacity=".48"/>
        <path d="M${towerX + 21} ${towerTop - 1} a26 26 0 0 1 0 34" stroke-width="1.4" stroke-opacity=".48"/>
        <path d="M${towerX - 28} ${towerTop - 7} a36 36 0 0 0 0 46" stroke-width="1" stroke-opacity=".22"/>
        <path d="M${towerX + 28} ${towerTop - 7} a36 36 0 0 1 0 46" stroke-width="1" stroke-opacity=".22"/>
      </g>
      <circle cx="${towerX}" cy="${towerTop + 4}" r="5.5" fill="${O}" opacity=".35" filter="url(#tw-bloom-${id})"/>
      <circle cx="${towerX}" cy="${towerTop + 4}" r="2.6" fill="#FFD3A6"/>
      <rect x="${towerX - 20}" y="${ground - 6}" width="40" height="6" rx="1.5" fill="#23262E" stroke="#343943" stroke-width=".8"/>
      <text x="${towerX}" y="${ground + 22}" text-anchor="middle" font-size="11" font-weight="700" fill="#D5D9E0">U Mobile 5G</text>
    </g>
    <line x1="10" y1="${ground}" x2="${W - 10}" y2="${ground}" stroke="#2F333D" stroke-width="1.2"/>
    ${packets}`;

    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Digital twin of the estate: every lift car and its Pi node"><defs>${defs}</defs>${out}</svg>`;
  }

  /** Fire a packet from a block's roof to the 5G tower. */
  function pulse(root, liftId) {
    if (!root) return;
    const m = /-([A-Z])-L\d/.exec(liftId || ''); if (!m) return;
    const c = root.querySelector(`[data-pkt="${m[1]}"]`);
    if (c) c.querySelectorAll('animate, animateMotion').forEach((a) => { try { a.beginElement(); } catch {} });
  }

  /* ---------------- elevator mechanical cutaway (precision CAD illustration) ---------------- */
  const RISK_COL = { high: ACT, medium: WATCH, low: GOOD };
  function elevator(full, { part: selPart, floor } = {}) {
    const id = ++uid;
    const risks = full.risk_leaderboard || [];
    const statusOfPart = (p) => { const r = risks.find((x) => x.part === p); return (r && r.status) || 'no_data'; };
    const col = (p) => RISK_COL[statusOfPart(p)] || '#B6BCC6';
    const isRisky = (p) => ['high', 'medium'].includes(statusOfPart(p));
    const floors = full.lift.floors || 12;
    const f = Math.max(0, Math.min(floors, floor == null ? 0 : floor));
    const top = 96, bot = 300;
    const carY = bot - (f / floors) * (bot - top);
    const cwY = 340 - ((bot - carY) / (bot - top)) * 240;
    const box = full.box, online = box ? !!box.sensor_online : null;
    const sel = (p) => (p === selPart ? 'sel' : '');
    const part = (p, label, inner) => `<g class="part ${sel(p)}" data-part="${p}" tabindex="0" role="button" aria-label="${label}"><title>${label}</title>${inner}</g>`;

    let landings = '', brackets = '';
    for (let k = 0; k <= floors; k++) {
      const y = bot + 104 - (k / floors) * (bot - top);
      const active = k === f;
      landings += `<g data-floor="${k}">
        <line x1="53" y1="${y}" x2="60" y2="${y}" stroke="${active ? O : '#C9CDD4'}" stroke-width="${active ? 2 : 1}"/>
        <text x="49" y="${y + 3}" text-anchor="end" font-size="8.5" font-weight="${active ? 800 : 500}" fill="${active ? '#B84E00' : MUTED}">${k === 0 ? 'G' : k}</text>
      </g>`;
      if (k > 0 && k < floors && k % 2 === 0) {
        brackets += `<rect x="64" y="${y - 2}" width="9" height="4" rx="1" fill="#D4D8DF"/><rect x="171" y="${y - 2}" width="8" height="4" rx="1" fill="#D4D8DF"/>`;
      }
    }

    return `<svg viewBox="28 0 218 434" role="img" aria-label="Engineering cutaway of Block ${full.lift.block} ${full.lift.name}">
      <defs>
        <linearGradient id="el-shaft-${id}" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#F1F3F6"/><stop offset="14%" stop-color="#FAFBFC"/><stop offset="86%" stop-color="#F8F9FB"/><stop offset="100%" stop-color="#ECEFF3"/>
        </linearGradient>
        <linearGradient id="el-steel-${id}" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#FFFFFF"/><stop offset="48%" stop-color="#EEF0F4"/><stop offset="100%" stop-color="#DFE3EA"/>
        </linearGradient>
        <linearGradient id="el-door-${id}" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#F8F9FB"/><stop offset="50%" stop-color="#ECEFF4"/><stop offset="100%" stop-color="#E2E6EC"/>
        </linearGradient>
        <linearGradient id="el-dark-${id}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#3C4049"/><stop offset="100%" stop-color="#1E2025"/>
        </linearGradient>
        <linearGradient id="el-sheave-${id}" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#E6E9EF"/><stop offset="50%" stop-color="#FFFFFF"/><stop offset="100%" stop-color="#CFD4DC"/>
        </linearGradient>
        <linearGradient id="el-cw-${id}" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#CDD2DA"/><stop offset="50%" stop-color="#E4E7EC"/><stop offset="100%" stop-color="#B9C0CA"/>
        </linearGradient>
        <filter id="el-sh-${id}" x="-18%" y="-12%" width="136%" height="130%">
          <feDropShadow dx="0" dy="3" stdDeviation="2.5" flood-color="#1A1D24" flood-opacity=".12"/>
        </filter>
        <clipPath id="hw-${id}"><rect x="60" y="82" width="170" height="334"/></clipPath>
      </defs>

      <!-- Machine Room Enclosure -->
      <rect x="42" y="6" width="198" height="72" rx="10" fill="#F4F5F8" stroke="#E0E3E8" stroke-width="1.2"/>
      <rect x="42" y="74" width="198" height="8" fill="#E3E6EC" stroke="#D3D7DF" stroke-width=".8"/>
      <text x="52" y="20" font-size="8.5" fill="${MUTED}" font-weight="700" letter-spacing=".3">MACHINE ROOM</text>

      <!-- Drive shaft & traction bedplate -->
      <rect x="52" y="68" width="144" height="6" rx="2" fill="#464B55"/>
      <line x1="98" y1="50" x2="148" y2="50" stroke="#3B3F48" stroke-width="5" stroke-linecap="round"/>

      <!-- Part: Traction Drive Motor -->
      ${part('levelling_drive', 'Levelling / drive motor', `
        <rect class="part-hit" x="54" y="32" width="48" height="36" rx="6" fill="url(#el-dark-${id})" stroke="${col('levelling_drive')}" stroke-width="${isRisky('levelling_drive') ? 2.4 : 1.4}"/>
        <rect x="59" y="37" width="38" height="4" rx="1.5" fill="${col('levelling_drive')}" fill-opacity=".9"/>
        <path d="M59 46h38M59 51h38M59 56h38M59 61h38" stroke="#FFFFFF" stroke-opacity=".28" stroke-width="1.4" stroke-linecap="round"/>
        <rect x="50" y="40" width="5" height="20" rx="1.5" fill="#2A2D34"/>
        <circle cx="96" cy="39" r="2.2" fill="${col('levelling_drive')}"/>`)}

      <!-- Part: Electromagnetic Drum Brake -->
      ${part('brake', 'Brake / brake switch', `
        <rect x="108" y="30" width="26" height="40" fill="transparent"/>
        <circle class="part-hit" cx="121" cy="50" r="10.5" fill="#DFE3EA" stroke="${col('brake')}" stroke-width="2.2"/>
        <circle cx="121" cy="50" r="4.2" fill="#3B3F48"/>
        <path d="M111 38 Q121 32 131 38" fill="none" stroke="${col('brake')}" stroke-width="4" stroke-linecap="round"/>
        <path d="M111 62 Q121 68 131 62" fill="none" stroke="${col('brake')}" stroke-width="4" stroke-linecap="round"/>`)}

      <!-- Grooved Traction Sheave -->
      <g>
        <circle cx="168" cy="50" r="25" fill="url(#el-sheave-${id})" stroke="#383C45" stroke-width="2.2"/>
        <circle cx="168" cy="50" r="19" fill="none" stroke="#9AA1AD" stroke-width="1.2" stroke-dasharray="6 4"/>
        <circle cx="168" cy="50" r="11" fill="#F2F4F7" stroke="#B7BDC7" stroke-width="1"/>
        <circle cx="168" cy="50" r="4.5" fill="#2B2B2B"/>
        <path d="M138.5 82 L138.5 50 A29.5 29.5 0 0 1 197.5 50 L197.5 82" fill="none" stroke="#6E7480" stroke-width="1.4"/>
        <path d="M141.5 82 L141.5 50 A26.5 26.5 0 0 1 194.5 50 L194.5 82" fill="none" stroke="#8F96A2" stroke-width="1.2"/>
      </g>

      <!-- Structural Hoistway -->
      <rect x="60" y="82" width="170" height="334" fill="url(#el-shaft-${id})" stroke="#DDE1E8" stroke-width="1.4"/>
      ${landings}
      ${brackets}

      <!-- Precision T-Section Car Guide Rails & Counterweight Rails -->
      <rect x="72" y="82" width="4" height="334" fill="#CBD0D9"/><line x1="74" y1="82" x2="74" y2="416" stroke="#8C93A0" stroke-width="1"/>
      <rect x="168" y="82" width="4" height="334" fill="#CBD0D9"/><line x1="170" y1="82" x2="170" y2="416" stroke="#8C93A0" stroke-width="1"/>
      <line x1="184" y1="82" x2="184" y2="416" stroke="#D9DDE4" stroke-width="2"/>
      <line x1="208" y1="82" x2="208" y2="416" stroke="#D9DDE4" stroke-width="2"/>

      <!-- Pit Floor + Spring Buffers -->
      <rect x="60" y="416" width="170" height="7" rx="1" fill="#C9CFD8"/>
      <g stroke="#8E95A1" stroke-width="1.4" fill="none">
        <rect x="116" y="405" width="12" height="11" rx="2" fill="#E3E6EC"/>
        <path d="M118 408h8M118 411h8M118 414h8"/>
        <rect x="191" y="408" width="10" height="8" rx="1.5" fill="#E3E6EC"/>
      </g>

      <!-- Animated Shaft Contents -->
      <g clip-path="url(#hw-${id})">
        <!-- Counterweight -->
        <g class="elev-cw" style="transform:translateY(${cwY}px)">
          <line x1="194.5" y1="-420" x2="194.5" y2="0" stroke="#7A818E" stroke-width="1.3"/>
          <line x1="197.5" y1="-420" x2="197.5" y2="0" stroke="#9EA5B0" stroke-width="1.1"/>
          <rect x="186" y="0" width="20" height="58" rx="2.5" fill="url(#el-cw-${id})" stroke="#7B828E" stroke-width="1.2"/>
          <path d="M187 12h18M187 24h18M187 36h18M187 48h18" stroke="#9AA1AD" stroke-width="1"/>
        </g>

        <!-- Brushed Stainless Elevator Car + Roof Pi 5 Pod -->
        <g class="elev-car" data-floor="${f}" style="transform:translateY(${carY}px)">
          <!-- Twin Hoist Ropes & Shackle -->
          <line x1="138.5" y1="-420" x2="138.5" y2="-6" stroke="#747B88" stroke-width="1.3"/>
          <line x1="141.5" y1="-420" x2="141.5" y2="-6" stroke="#99A0AC" stroke-width="1.1"/>
          <rect x="134" y="-7" width="12" height="7" rx="1.5" fill="#474C56"/>

          <!-- Compact U-Lift Pi 5 Box on Car Roof -->
          <g>
            ${online ? `<circle class="node-glow" cx="107" cy="-10" r="15" fill="${O}" opacity=".2"/>` : ''}
            <rect x="90" y="-16" width="34" height="14" rx="3" fill="url(#el-dark-${id})" stroke="${online === false ? '#9EA4B0' : O}" stroke-width="1.2"><title>Pi node ${box ? box.id : ''}${online === false ? ' (offline)' : ''}</title></rect>
            <rect x="93" y="-13" width="18" height="2.4" rx="1" fill="${online === false ? '#7C828D' : O}"/>
            <circle cx="118" cy="-9" r="2.2" fill="${online === false ? '#8E94A0' : GOOD}"/>
            <text x="102" y="-5.8" text-anchor="middle" font-size="6.8" font-weight="800" fill="#E6E9EF" letter-spacing=".4">Pi 5</text>
            <line x1="120" y1="-16" x2="120" y2="-25" stroke="#2B2B2B" stroke-width="1.5" stroke-linecap="round"/>
            <path d="M123.5 -26.5 a5 5 0 0 1 0 6.5 M126.5 -29 a9 9 0 0 1 0 11.5" stroke="${online === false ? '#A4AAB5' : O}" stroke-width="1.3" fill="none" stroke-linecap="round"/>
          </g>

          <!-- Car Crosshead & Brushed Steel Cab Shell -->
          <rect x="78" y="-2" width="88" height="4" rx="1.5" fill="#3B3F48"/>
          <rect x="80" y="2" width="84" height="102" rx="6" fill="url(#el-steel-${id})" stroke="#383C45" stroke-width="1.8" filter="url(#el-sh-${id})"/>
          <!-- Recessed interior cab trim -->
          <rect x="87" y="19" width="70" height="80" rx="2.5" fill="#CFD4DC" stroke="#AEB5C0" stroke-width=".9"/>

          <!-- Part: Door Header Track & Hanger Rollers -->
          ${part('door_rollers_track', 'Door rollers / track', `
            <rect class="part-hit" x="87" y="7" width="70" height="10" rx="2.5" fill="${col('door_rollers_track')}" stroke="#2B2B2B" stroke-opacity=".22" stroke-width=".8"/>
            <line x1="92" y1="12" x2="152" y2="12" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="1.4"/>
            <circle cx="101" cy="12" r="3.4" fill="#FFFFFF" stroke="#383C45" stroke-width="1.1"/>
            <circle cx="143" cy="12" r="3.4" fill="#FFFFFF" stroke="#383C45" stroke-width="1.1"/>`)}

          <!-- Center-Opening Brushed Steel Elevator Doors -->
          <rect x="89" y="21" width="32.5" height="76" rx="1.5" fill="url(#el-door-${id})" stroke="#5B616C" stroke-width="1"/>
          <rect x="122.5" y="21" width="32.5" height="76" rx="1.5" fill="url(#el-door-${id})" stroke="#5B616C" stroke-width="1"/>
          <line x1="94" y1="26" x2="116" y2="90" stroke="#FFFFFF" stroke-opacity=".5" stroke-width="1.2"/>
          <line x1="128" y1="26" x2="150" y2="90" stroke="#FFFFFF" stroke-opacity=".5" stroke-width="1.2"/>
          <line x1="122" y1="21" x2="122" y2="97" stroke="#2F333C" stroke-width="1.3"/>

          <!-- Part: Door Interlock / Safety Edge -->
          ${part('door_locks', 'Door locks / contacts', `
            <rect class="part-hit" x="118.5" y="42" width="7" height="28" rx="2.5" fill="${col('door_locks')}" stroke="#FFFFFF" stroke-width="1"/>
            <circle cx="122" cy="56" r="1.4" fill="#FFFFFF"/>`)}

          <!-- Part: Top & Bottom Guide Shoes gripping the T-Rails -->
          ${part('guide_shoes', 'Guide shoes / rails', `
            <rect class="part-hit" x="70" y="6" width="10" height="16" rx="2" fill="${col('guide_shoes')}" stroke="#383C45" stroke-width=".9"/>
            <rect x="70" y="82" width="10" height="16" rx="2" fill="${col('guide_shoes')}" stroke="#383C45" stroke-width=".9"/>
            <rect x="164" y="6" width="10" height="16" rx="2" fill="${col('guide_shoes')}" stroke="#383C45" stroke-width=".9"/>
            <rect x="164" y="82" width="10" height="16" rx="2" fill="${col('guide_shoes')}" stroke="#383C45" stroke-width=".9"/>`)}

          <!-- Car Sill & Toe Guard -->
          <rect x="79" y="103" width="86" height="5" rx="1.5" fill="#32363F"/>
        </g>
      </g>
    </svg>`;
  }

  /** Ranked part list that sits next to the cutaway. */
  function partList(full, selPart) {
    const risks = full.risk_leaderboard || [];
    return risks.map((r) => `<button class="part-row ${r.part === selPart ? 'sel' : ''}" data-part="${r.part}">
        <span class="sw" style="background:${RISK_COL[r.status] || '#B6BCC6'}"></span>
        <span class="pn"><b>${r.label}</b></span>
        <span class="pr">${r.status === 'no_data' ? '—' : r.score.toFixed(2) + '×'}</span></button>`).join('');
  }

  /* ---------------- edge node network (precision telemetry topology) ---------------- */
  function netmap(lifts, { selected } = {}) {
    const id = ++uid;
    const W = 760, H = 304;
    const blocks = {};
    lifts.forEach((l) => { (blocks[l.block] = blocks[l.block] || []).push(l); });
    const keys = Object.keys(blocks).sort();
    const rowH = 46, y0 = 16, hub = { x: 348, y: H / 2 }, cloud = { x: 462, y: H / 2 - 36, w: 132, h: 72 };
    const apps = [['JMB Ops', 'Building & proof', '/manager/'], ['Technician', 'Jobs & P0 rescue', '/tech/'], ['Residents', 'QR passport & SOS', '/resident/']];
    let links = '', nodes = '', pulses = '';

    keys.forEach((b, r) => {
      const y = y0 + r * rowH, sy = y + 18, sx = 204;
      const path = `M${sx} ${sy} C ${sx + 68} ${sy}, ${hub.x - 86} ${hub.y}, ${hub.x - 32} ${hub.y}`;
      const anyOnline = blocks[b].some((l) => l.sensor_online);
      links += `<rect x="4" y="${y}" width="${sx - 4}" height="36" rx="11" fill="#F6F7F9" stroke="#EAECEF" stroke-width="1"/>
        <path d="${path}" fill="none" stroke="${anyOnline ? '#D7DCE4' : '#ECEEF2'}" stroke-width="1.6"/>
        <circle cx="${sx}" cy="${sy}" r="2.2" fill="${anyOnline ? O : '#C9CDD4'}"/>`;
      pulses += `<g opacity="0" data-ping="${b}">
        <circle r="6" fill="${O}" opacity=".28"/>
        <circle r="3" fill="${O}"/>
        <animateMotion dur=".85s" begin="indefinite" fill="freeze" path="${path}"/>
        <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.1;.85;1" dur=".85s" begin="indefinite" fill="freeze"/>
      </g>`;
      blocks[b].sort((p, q) => p.name.localeCompare(q.name)).forEach((l, j) => {
        const x = 8 + j * 96, w = 90, h = 28, cy = y + 4;
        const st = statusOf(l);
        const online = l.box_id ? !!l.sensor_online : null;
        const dot = st === 'p0' ? ACT : online ? GOOD : '#B8BEC8';
        const gCol = l.grade === 'C' ? '#9A6B00' : l.grade === 'D' ? '#C62F30' : l.grade === 'E' ? INK : '#087F1C';
        const gBg = l.grade === 'C' ? '#FFF4D6' : l.grade === 'D' ? '#FDECEC' : l.grade === 'E' ? '#EAECEF' : '#E7F6EA';
        nodes += `<g class="node ${l.id === selected ? 'sel' : ''}" data-lift="${l.id}" tabindex="0" role="button" aria-label="Pi node ${short(l.id)}, ${online === false ? 'offline' : 'online'}">
          <title>Pi node ${l.box_id || '(none)'} on Block ${l.block} ${l.name}${online === false ? ' (offline)' : ''}</title>
          <rect class="n-body" x="${x}" y="${cy}" width="${w}" height="${h}" rx="8" fill="#FFFFFF" stroke="#DFE3EA" filter="url(#nm-sh-${id})"/>
          <circle cx="${x + 13}" cy="${cy + h / 2}" r="6" fill="${dot}" fill-opacity=".16"/>
          <circle cx="${x + 13}" cy="${cy + h / 2}" r="3.2" fill="${dot}"/>
          <text x="${x + 24}" y="${cy + h / 2 + 4}" font-size="11" font-weight="700" fill="${INK}">Pi ${short(l.id)}</text>
          <rect x="${x + w - 22}" y="${cy + 5}" width="17" height="18" rx="5" fill="${gBg}"/>
          <text x="${x + w - 13.5}" y="${cy + 17.5}" text-anchor="middle" font-size="10" font-weight="800" fill="${gCol}">${l.grade}</text>
        </g>`;
      });
    });

    const ax = 642;
    const appNodes = apps.map(([label, sub, href], k) => {
      const y = H / 2 - 74 + k * 54;
      const d = `M${cloud.x + cloud.w} ${H / 2} C ${cloud.x + cloud.w + 26} ${H / 2}, ${ax - 26} ${y + 20}, ${ax} ${y + 20}`;
      return `<path d="${d}" fill="none" stroke="#D8DDE5" stroke-width="1.5"/>
        <circle cx="${ax}" cy="${y + 20}" r="2.2" fill="#B5BCC7"/>
        <a href="${href}">
          <rect x="${ax}" y="${y}" width="112" height="40" rx="11" fill="#FFFFFF" stroke="#DFE3EA" filter="url(#nm-sh-${id})"/>
          <rect x="${ax + 1}" y="${y + 8}" width="3" height="24" rx="1.5" fill="${O}"/>
          <text x="${ax + 14}" y="${y + 18}" font-size="11.5" font-weight="700" fill="${INK}">${label}</text>
          <text x="${ax + 14}" y="${y + 31}" font-size="9.5" font-weight="500" fill="${MUTED}">${sub}</text>
        </a>`;
    }).join('');

    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Edge node telemetry network">
      <defs>
        <pattern id="nm-dots-${id}" width="18" height="18" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r=".9" fill="#D8DCE4" opacity=".6"/>
        </pattern>
        <linearGradient id="nm-cloud-${id}" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#22252C"/><stop offset="100%" stop-color="#0C0D10"/>
        </linearGradient>
        <radialGradient id="nm-5g-${id}" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="${O}" stop-opacity=".24"/><stop offset="100%" stop-color="${O}" stop-opacity="0"/>
        </radialGradient>
        <filter id="nm-sh-${id}" x="-10%" y="-15%" width="120%" height="145%">
          <feDropShadow dx="0" dy="1.5" stdDeviation="1.5" flood-color="#171A21" flood-opacity=".06"/>
        </filter>
      </defs>
      <rect x="0" y="0" width="${W}" height="${H}" rx="12" fill="url(#nm-dots-${id})"/>
      ${links}
      <!-- Dual channel 5G -> Cloud fiber/slice link -->
      <line x1="${hub.x + 32}" y1="${hub.y - 3}" x2="${cloud.x}" y2="${hub.y - 3}" stroke="${O}" stroke-width="2" class="flow"/>
      <line x1="${hub.x + 32}" y1="${hub.y + 4}" x2="${cloud.x}" y2="${hub.y + 4}" stroke="#CFD4DC" stroke-width="1.2" stroke-dasharray="2 4"/>
      ${appNodes}
      <!-- U Mobile 5G Core Medallion -->
      <circle cx="${hub.x}" cy="${hub.y}" r="42" fill="url(#nm-5g-${id})"/>
      <circle cx="${hub.x}" cy="${hub.y}" r="30" fill="#FFFFFF" stroke="${O}" stroke-width="1.6" filter="url(#nm-sh-${id})"/>
      <circle cx="${hub.x}" cy="${hub.y}" r="24" fill="#FFF7EE" stroke="${OSOFT}" stroke-opacity=".45" stroke-width="1"/>
      <g transform="translate(${hub.x - 10.5} ${hub.y - 12}) scale(.88)" fill="none" stroke="#B84E00" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${UL.icon('tower').replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g>
      <text x="${hub.x}" y="${hub.y + 48}" text-anchor="middle" font-size="11" font-weight="700" fill="${INK}">U Mobile 5G</text>
      <text x="${hub.x}" y="${hub.y + 62}" text-anchor="middle" font-size="9.5" font-weight="500" fill="${MUTED}">Priority P0 slice</text>
      <!-- U-Lift Cloud AI Blade Module -->
      <rect x="${cloud.x}" y="${cloud.y}" width="${cloud.w}" height="${cloud.h}" rx="14" fill="url(#nm-cloud-${id})" stroke="#333742" stroke-width="1" filter="url(#nm-sh-${id})"/>
      <rect x="${cloud.x + 12}" y="${cloud.y + 11}" width="${cloud.w - 24}" height="3" rx="1.5" fill="${O}"/>
      <circle cx="${cloud.x + cloud.w - 15}" cy="${cloud.y + cloud.h - 14}" r="2.5" fill="${GOOD}"/>
      <circle cx="${cloud.x + cloud.w - 24}" cy="${cloud.y + cloud.h - 14}" r="2.5" fill="${O}"/>
      <text x="${cloud.x + 14}" y="${cloud.y + 34}" font-size="12" font-weight="700" fill="#FFFFFF">U-Lift Cloud</text>
      <text x="${cloud.x + 14}" y="${cloud.y + 50}" font-size="10.5" font-weight="600" fill="${OSOFT}">AI Engine</text>
      ${nodes}${pulses}
    </svg>`;
  }
  function ping(root, liftId) {
    if (!root) return;
    const m = /-([A-Z])-L\d/.exec(liftId || ''); if (!m) return;
    const c = root.querySelector(`[data-ping="${m[1]}"]`);
    if (c) c.querySelectorAll('animate, animateMotion').forEach((a) => { try { a.beginElement(); } catch {} });
  }

  /* ---------------- sparkline ---------------- */
  function spark(ratios, { w = 140, h = 30 } = {}) {
    const id = ++uid;
    const vals = ratios.filter((v) => v != null && isFinite(v));
    if (vals.length < 2) return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><line x1="0" y1="${h / 2}" x2="${w}" y2="${h / 2}" stroke="#DADADA" stroke-dasharray="3 3"/></svg>`;
    const lo = Math.min(0.8, ...vals), hi = Math.max(1.4, ...vals);
    const x = (k) => (k / (vals.length - 1)) * (w - 6) + 3;
    const y = (v) => h - 4 - ((v - lo) / (hi - lo)) * (h - 8);
    const last = vals[vals.length - 1];
    const pts = vals.map((v, k) => `${x(k).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
    const area = `${x(0).toFixed(1)},${h} ${pts} ${x(vals.length - 1).toFixed(1)},${h}`;
    return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="sp-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${O}" stop-opacity=".2"/><stop offset="100%" stop-color="${O}" stop-opacity="0"/></linearGradient></defs>
      <polygon points="${area}" fill="url(#sp-${id})"/>
      <line x1="0" y1="${y(1).toFixed(1)}" x2="${w}" y2="${y(1).toFixed(1)}" stroke="#C8CCD4" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>
      <polyline points="${pts}" fill="none" stroke="${O}" stroke-width="1.8" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="${x(vals.length - 1).toFixed(1)}" cy="${y(last).toFixed(1)}" r="2.7" fill="${last >= 1.3 ? ACT : O}" stroke="#FFFFFF" stroke-width="1"/>
    </svg>`;
  }

  /** Smoothly move an already-rendered cutaway car to a new floor (keeps the CSS transition). */
  function moveTo(root, full, floor) {
    const car = root && root.querySelector('.elev-car'); const cw = root && root.querySelector('.elev-cw');
    if (!car) return;
    const floors = full.lift.floors || 12, top = 96, bot = 300;
    const f = Math.max(0, Math.min(floors, floor || 0));
    const carY = bot - (f / floors) * (bot - top);
    car.style.transform = `translateY(${carY}px)`;
    if (cw) cw.style.transform = `translateY(${340 - ((bot - carY) / (bot - top)) * 240}px)`;
    root.querySelectorAll('[data-floor]').forEach((g) => {
      const on = Number(g.dataset.floor) === f, ln = g.querySelector('line'), tx = g.querySelector('text');
      ln.setAttribute('stroke', on ? O : '#C9CDD4'); ln.setAttribute('stroke-width', on ? 2 : 1);
      tx.setAttribute('font-weight', on ? 800 : 500); tx.setAttribute('fill', on ? '#B84E00' : MUTED);
    });
  }

  return { building, pulse, elevator, partList, netmap, ping, spark, moveTo, short, statusOf, metric, STATUS_WORD };
})();
