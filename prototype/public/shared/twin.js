/* U-Lift twin.js — the visual models shared by the dashboard, JMB and Technician views:
   building(): dark digital twin of the estate, every lift car with its Pi node on the roof
   elevator(): cutaway of one lift, parts coloured by AI wear risk, car at its last floor
   netmap():   edge-node network, Pi nodes -> U Mobile 5G -> U-Lift cloud AI -> apps
   spark():    tiny sensor sparkline against the 1.0x normal line
   pulse()/ping(): event-driven packet animations (SMIL, so they run without layout work). */
window.UL = window.UL || {};

UL.twin = (function () {
  const O = '#FF7300', INK = '#2B2B2B', MUTED = '#757575';
  const GOOD = '#0AAC23', GOODT = '#087F1C', WATCH = '#FBB315', ACT = '#DC3C3D';
  let uid = 0;

  const short = (id) => { const m = /-([A-Z])-L(\d)/.exec(id || ''); return m ? m[1] + m[2] : id; };
  const statusOf = (l) => (l.open_p0 > 0 ? 'p0' : l.stopped || l.grade === 'E' ? 'out_of_service' : l.status || 'good');
  const carFill = (s, g) => s === 'p0' ? ACT : s === 'out_of_service' ? '#5A5A5A' : g === 'A' ? GOODT : g === 'B' ? GOOD : g === 'C' ? WATCH : g === 'D' ? ACT : '#5A5A5A';
  const STATUS_WORD = { good: 'running well', watch: 'watch', act_now: 'act now', out_of_service: 'stopped', p0: 'possible entrapment', sensor_offline: 'sensor offline' };
  const METRIC = { start_jerk: 'Start jerk', stop_jolt: 'Stop jolt', shake_rms: 'Shaft shake', door_jolt: 'Door jolt', top_speed_mps: 'Top speed', trip_s: 'Trip time', door_sound_db: 'Door sound', door_open_s: 'Door open time', door_close_s: 'Door close time' };
  const metric = (m) => METRIC[m] || m.replace(/_/g, ' ');
  const hash = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

  /* ---------------- building digital twin ---------------- */
  function building(lifts, { selected } = {}) {
    const W = 900, H = 330, ground = 296;
    const blocks = {};
    lifts.forEach((l) => { (blocks[l.block] = blocks[l.block] || []).push(l); });
    const keys = Object.keys(blocks).sort();
    const n = Math.max(keys.length, 1), x0 = 22, x1 = 786, gap = 18;
    const bw = (x1 - x0 - gap * (n - 1)) / n;
    const towerX = 846, towerTop = 66;
    const rises = [6, 22, 0, 30, 12, 18];
    let out = '';

    keys.forEach((b, k) => {
      const x = x0 + k * (bw + gap), top = 52 + rises[k % rises.length];
      const ax = x + bw / 2, ay = top - 14;
      // link + packet to the 5G cell
      out += `<path d="M${ax} ${ay} Q ${(ax + towerX) / 2} ${Math.min(ay, towerTop) - 34} ${towerX} ${towerTop + 8}" fill="none" stroke="${O}" stroke-opacity=".2" stroke-dasharray="2 6"/>`;
      out += `<circle r="3.5" fill="#FF9C40" opacity="0" data-pkt="${b}">
        <animateMotion dur="1s" begin="indefinite" fill="freeze" path="M${ax} ${ay} Q ${(ax + towerX) / 2} ${Math.min(ay, towerTop) - 34} ${towerX} ${towerTop + 8}"/>
        <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.08;.85;1" dur="1s" begin="indefinite" fill="freeze"/></circle>`;
      // building body, antenna, windows
      out += `<rect x="${x}" y="${top}" width="${bw}" height="${ground - top}" rx="6" fill="#151515" stroke="#262626"/>
        <rect x="${x + 4}" y="${top - 5}" width="${bw - 8}" height="5" rx="2" fill="#1d1d1d"/>
        <line x1="${ax}" y1="${top - 5}" x2="${ax}" y2="${ay}" stroke="#555" stroke-width="1.5"/>
        <circle cx="${ax}" cy="${ay}" r="2.5" fill="${O}"/>`;
      const s1 = x + bw * 0.33, s2 = x + bw * 0.67, sw = 28;
      for (let wy = top + 14; wy < ground - 12; wy += 16) {
        [x + 7, x + bw - 18].forEach((wx, side) => {
          const lit = hash(`${b}${wy}${side}`) % 5 === 0;
          out += `<rect x="${wx}" y="${wy}" width="11" height="7" rx="1.5" fill="${lit ? '#4a3418' : '#202020'}"/>`;
        });
      }
      // shafts + cars
      const shaftTop = top + 14, shaftBot = ground - 4, carH = 28, carW = 22;
      blocks[b].sort((p, q) => p.name.localeCompare(q.name)).forEach((l, j) => {
        const sx = (j === 0 ? s1 : s2) - sw / 2;
        const st = statusOf(l), sel = l.id === selected;
        const travel = shaftBot - shaftTop - carH - 6;
        const still = st === 'out_of_service' || st === 'p0';
        const rest = st === 'out_of_service' ? travel : st === 'p0' ? Math.round(travel * 0.45) : 0;
        // Phase follows the wall clock, so a re-render never makes a car jump.
        const h = hash(l.id), dur = 8 + (h % 7), delay = -(((Date.now() / 1000) + (h % 9)) % (2 * dur)).toFixed(2);
        const online = l.box_id ? !!l.sensor_online : null;
        const fill = carFill(st, l.grade);
        out += `<rect class="shaft" x="${sx}" y="${shaftTop}" width="${sw}" height="${shaftBot - shaftTop}" rx="4" fill="#0c0c0c" stroke="${sel ? O : '#2a2a2a'}" stroke-width="${sel ? 1.5 : 1}"/>
          <line x1="${sx + sw / 2}" y1="${shaftTop}" x2="${sx + sw / 2}" y2="${shaftBot}" stroke="#262626"/>
          <g class="car ${still ? 'still' : ''} ${sel ? 'selected' : ''}" data-lift="${l.id}" tabindex="0" role="button" aria-label="Block ${l.block} ${l.name}, grade ${l.grade}, ${STATUS_WORD[st] || st}" transform="translate(${sx + (sw - carW) / 2} ${shaftTop + 3})">
            <title>Block ${l.block} ${l.name}: grade ${l.grade}, ${STATUS_WORD[st] || st}${online === false ? ', Pi node offline' : ''}</title>
            <g class="car-move" style="--d:${dur}s;--dl:${delay}s;--travel:${travel}px;${still ? `transform:translateY(${rest}px)` : ''}">
              ${online ? `<circle class="node-glow" cx="${carW / 2}" cy="-3" r="8" fill="${O}" opacity=".5"/>` : ''}
              <rect x="${carW / 2 - 5}" y="-5" width="10" height="4" rx="1.5" fill="${online === false ? '#6b6b6b' : online ? O : '#3a3a3a'}"/>
              ${st === 'p0' ? `<rect x="-4" y="-4" width="${carW + 8}" height="${carH + 8}" rx="7" fill="none" stroke="${ACT}" stroke-width="2"><animate attributeName="opacity" values="1;.2;1" dur="1.2s" repeatCount="indefinite"/></rect>` : ''}
              <rect class="car-body" width="${carW}" height="${carH}" rx="4" fill="${fill}" stroke="${sel ? '#fff' : 'none'}" stroke-width="2"/>
              <text x="${carW / 2}" y="${carH / 2 + 4.5}" text-anchor="middle" font-size="12" font-weight="800" fill="${l.grade === 'C' && st !== 'p0' ? INK : '#fff'}">${st === 'p0' ? '!' : l.grade}</text>
            </g>
          </g>`;
      });
      out += `<text x="${ax}" y="${ground + 20}" text-anchor="middle" font-size="11" font-weight="600" fill="#9a9a9a">Block ${b}</text>`;
    });

    // 5G cell tower
    out += `<g stroke="#6b6b6b" stroke-width="1.5" fill="none">
        <path d="M${towerX - 16} ${ground} L${towerX} ${towerTop + 14} L${towerX + 16} ${ground}"/>
        <path d="M${towerX - 11} ${ground - 60} L${towerX + 9} ${ground - 110} M${towerX + 11} ${ground - 60} L${towerX - 9} ${ground - 110} M${towerX - 6} ${ground - 140} L${towerX + 5} ${ground - 175} M${towerX + 6} ${ground - 140} L${towerX - 5} ${ground - 175}"/></g>
      <g stroke="${O}" stroke-width="2" fill="none" stroke-linecap="round">
        <path d="M${towerX - 10} ${towerTop + 2} a14 14 0 0 0 0 16"/><path d="M${towerX + 10} ${towerTop + 2} a14 14 0 0 1 0 16"/>
        <path d="M${towerX - 17} ${towerTop - 4} a24 24 0 0 0 0 28" stroke-opacity=".55"/><path d="M${towerX + 17} ${towerTop - 4} a24 24 0 0 1 0 28" stroke-opacity=".55"/></g>
      <circle cx="${towerX}" cy="${towerTop + 10}" r="3.5" fill="${O}"/>
      <text x="${towerX}" y="${ground + 20}" text-anchor="middle" font-size="11" font-weight="600" fill="#9a9a9a">U Mobile 5G</text>
      <line x1="8" y1="${ground}" x2="${W - 8}" y2="${ground}" stroke="#2a2a2a"/>`;

    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Digital twin of the estate: every lift car and its Pi node">${out}</svg>`;
  }

  /** Fire a packet from a block's roof to the 5G tower. */
  function pulse(root, liftId) {
    if (!root) return;
    const m = /-([A-Z])-L\d/.exec(liftId || ''); if (!m) return;
    const c = root.querySelector(`[data-pkt="${m[1]}"]`);
    if (c) c.querySelectorAll('animate, animateMotion').forEach((a) => { try { a.beginElement(); } catch {} });
  }

  /* ---------------- elevator cutaway ---------------- */
  const RISK_COL = { high: ACT, medium: WATCH, low: GOOD };
  function elevator(full, { part: selPart, floor } = {}) {
    const id = ++uid;
    const risks = full.risk_leaderboard || [];
    const col = (p) => { const r = risks.find((x) => x.part === p); return (r && RISK_COL[r.status]) || '#CFCFCF'; };
    const floors = full.lift.floors || 12;
    const f = Math.max(0, Math.min(floors, floor == null ? 0 : floor));
    const top = 96, bot = 300;
    const carY = bot - (f / floors) * (bot - top);
    const cwY = 340 - ((bot - carY) / (bot - top)) * 240;
    const box = full.box, online = box ? !!box.sensor_online : null;
    const sel = (p) => (p === selPart ? 'sel' : '');
    const part = (p, label, inner) => `<g class="part ${sel(p)}" data-part="${p}" tabindex="0" role="button" aria-label="${label}"><title>${label}</title>${inner}</g>`;

    let landings = '';
    for (let k = 0; k <= floors; k++) {
      const y = bot + 104 - (k / floors) * (bot - top);
      landings += `<g data-floor="${k}"><line x1="54" y1="${y}" x2="60" y2="${y}" stroke="${k === f ? O : '#D0D0D0'}" stroke-width="${k === f ? 2 : 1}"/>
        <text x="50" y="${y + 3}" text-anchor="end" font-size="8.5" font-weight="${k === f ? 800 : 500}" fill="${k === f ? '#B84E00' : MUTED}">${k === 0 ? 'G' : k}</text></g>`;
    }

    return `<svg viewBox="30 0 214 430" role="img" aria-label="Cutaway of Block ${full.lift.block} ${full.lift.name}">
      <defs><clipPath id="hw-${id}"><rect x="60" y="80" width="170" height="336"/></clipPath></defs>
      <rect x="40" y="8" width="200" height="72" rx="12" fill="#F7F7F9" stroke="#ECECEE"/>
      <text x="52" y="23" font-size="9" fill="${MUTED}" font-weight="600">Machine room</text>
      <line x1="104" y1="52" x2="142" y2="52" stroke="${INK}" stroke-width="3"/>
      ${part('levelling_drive', 'Levelling / drive motor', `<rect class="part-hit" x="56" y="36" width="46" height="32" rx="7" fill="${col('levelling_drive')}"/><path d="M64 46h30M64 52h30M64 58h30" stroke="#fff" stroke-opacity=".55"/>`)}
      ${part('brake', 'Brake / brake switch', `<rect x="108" y="32" width="22" height="40" fill="transparent"/><circle class="part-hit" cx="119" cy="52" r="8" fill="${col('brake')}"/><rect x="112" y="37" width="14" height="5" rx="2" fill="${col('brake')}"/><rect x="112" y="62" width="14" height="5" rx="2" fill="${col('brake')}"/>`)}
      <circle cx="168" cy="52" r="24" fill="#fff" stroke="${INK}" stroke-width="2"/><circle cx="168" cy="52" r="17" fill="none" stroke="#C9C9C9"/><circle cx="168" cy="52" r="4" fill="${INK}"/>
      <path d="M140 80 L140 52 A28 28 0 0 1 196 52 L196 80" fill="none" stroke="#8a8a8a" stroke-width="1.6"/>
      <rect x="60" y="80" width="170" height="336" fill="none" stroke="#ECECEE" stroke-width="1.5"/>
      <line x1="60" y1="416" x2="230" y2="416" stroke="#CFCFCF" stroke-width="2"/>
      ${landings}
      <line x1="74" y1="80" x2="74" y2="416" stroke="#DADADA" stroke-width="3"/><line x1="170" y1="80" x2="170" y2="416" stroke="#DADADA" stroke-width="3"/>
      <line x1="183" y1="80" x2="183" y2="416" stroke="#EAEAEA" stroke-width="2"/><line x1="209" y1="80" x2="209" y2="416" stroke="#EAEAEA" stroke-width="2"/>
      <g clip-path="url(#hw-${id})">
        <g class="elev-cw" style="transform:translateY(${cwY}px)">
          <line x1="196" y1="-420" x2="196" y2="0" stroke="#8a8a8a" stroke-width="1.6"/>
          <rect x="186" y="0" width="20" height="56" rx="3" fill="#E6E6EA" stroke="#BDBDBD"/>
          <path d="M188 14h16M188 28h16M188 42h16" stroke="#C9C9C9"/>
        </g>
        <g class="elev-car" data-floor="${f}" style="transform:translateY(${carY}px)">
          <line x1="140" y1="-420" x2="140" y2="-14" stroke="#8a8a8a" stroke-width="1.6"/>
          ${online ? `<circle class="node-glow" cx="111" cy="-8" r="16" fill="${O}" opacity=".18"/>` : ''}
          <rect x="96" y="-14" width="30" height="13" rx="3" fill="${online === false ? '#9E9E9E' : O}"><title>Pi node ${box ? box.id : ''}${online === false ? ' (offline)' : ''}</title></rect>
          <text x="111" y="-4.6" text-anchor="middle" font-size="8.5" font-weight="800" fill="${INK}">Pi</text>
          <line x1="120" y1="-14" x2="120" y2="-22" stroke="${INK}" stroke-width="1.2"/>
          <path d="M124 -24 a5 5 0 0 1 0 6 M127 -26 a9 9 0 0 1 0 10" stroke="${online === false ? '#9E9E9E' : O}" stroke-width="1.3" fill="none"/>
          <rect x="80" y="0" width="84" height="104" rx="8" fill="#fff" stroke="${INK}" stroke-width="2"/>
          ${part('door_rollers_track', 'Door rollers / track', `<rect class="part-hit" x="88" y="7" width="68" height="9" rx="3" fill="${col('door_rollers_track')}"/><circle cx="100" cy="11.5" r="3" fill="#fff"/><circle cx="144" cy="11.5" r="3" fill="#fff"/>`)}
          <rect x="90" y="20" width="32" height="76" rx="2" fill="#F7F7F9" stroke="${INK}" stroke-width="1.2"/>
          <rect x="122" y="20" width="32" height="76" rx="2" fill="#F7F7F9" stroke="${INK}" stroke-width="1.2"/>
          ${part('door_locks', 'Door locks / contacts', `<rect class="part-hit" x="118" y="44" width="8" height="26" rx="2.5" fill="${col('door_locks')}"/>`)}
          ${part('guide_shoes', 'Guide shoes / rails', `<rect class="part-hit" x="70" y="6" width="10" height="16" rx="2" fill="${col('guide_shoes')}"/><rect x="70" y="82" width="10" height="16" rx="2" fill="${col('guide_shoes')}"/><rect x="164" y="6" width="10" height="16" rx="2" fill="${col('guide_shoes')}"/><rect x="164" y="82" width="10" height="16" rx="2" fill="${col('guide_shoes')}"/>`)}
          <rect x="80" y="104" width="84" height="4" rx="1" fill="${INK}"/>
        </g>
      </g>
    </svg>`;
  }

  /** Ranked part list that sits next to the cutaway. */
  function partList(full, selPart) {
    const risks = full.risk_leaderboard || [];
    return risks.map((r, k) => `<button class="part-row ${r.part === selPart ? 'sel' : ''}" data-part="${r.part}">
        <span class="sw" style="background:${RISK_COL[r.status] || '#CFCFCF'}"></span>
        <span class="pn"><b>${r.label}</b></span>
        <span class="pr">${r.status === 'no_data' ? '—' : r.score.toFixed(2) + '×'}</span></button>`).join('');
  }

  /* ---------------- edge node network ---------------- */
  function netmap(lifts, { selected } = {}) {
    const W = 760, H = 300;
    const blocks = {};
    lifts.forEach((l) => { (blocks[l.block] = blocks[l.block] || []).push(l); });
    const keys = Object.keys(blocks).sort();
    const rowH = 46, y0 = 14, hub = { x: 352, y: H / 2 }, cloud = { x: 470, y: H / 2 - 32, w: 124, h: 64 };
    const apps = [['JMB', 'ops', '/manager/'], ['Technician', 'wrench', '/tech/'], ['Residents', 'users', '/resident/']];
    let links = '', nodes = '', pulses = '';
    keys.forEach((b, r) => {
      const y = y0 + r * rowH, sy = y + 18, sx = 200;
      const path = `M${sx} ${sy} C ${sx + 70} ${sy}, ${hub.x - 90} ${hub.y}, ${hub.x - 28} ${hub.y}`;
      const anyOnline = blocks[b].some((l) => l.sensor_online);
      links += `<rect x="4" y="${y}" width="${sx - 4}" height="36" rx="12" fill="#F7F7F9"/>
        <path d="${path}" fill="none" stroke="${anyOnline ? '#E0E0E4' : '#EFEFEF'}" stroke-width="1.5"/>`;
      pulses += `<circle r="4" fill="${O}" opacity="0" data-ping="${b}">
        <animateMotion dur=".9s" begin="indefinite" fill="freeze" path="${path}"/>
        <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.1;.85;1" dur=".9s" begin="indefinite" fill="freeze"/></circle>`;
      blocks[b].sort((p, q) => p.name.localeCompare(q.name)).forEach((l, j) => {
        const x = 8 + j * 96, w = 90, h = 28, cy = y + 4;
        const st = statusOf(l);
        const online = l.box_id ? !!l.sensor_online : null;
        const dot = st === 'p0' ? ACT : online ? GOOD : '#BDBDBD';
        nodes += `<g class="node ${l.id === selected ? 'sel' : ''}" data-lift="${l.id}" tabindex="0" role="button" aria-label="Pi node ${short(l.id)}, ${online === false ? 'offline' : 'online'}">
          <title>Pi node ${l.box_id || '(none)'} on Block ${l.block} ${l.name}${online === false ? ' (offline)' : ''}</title>
          <rect class="n-body" x="${x}" y="${cy}" width="${w}" height="${h}" rx="9" fill="#fff" stroke="#E2E2E6"/>
          <circle cx="${x + 14}" cy="${cy + h / 2}" r="4" fill="${dot}"/>
          <text x="${x + 25}" y="${cy + h / 2 + 4}" font-size="11.5" font-weight="700" fill="${INK}">Pi ${short(l.id)}</text>
          <text x="${x + w - 10}" y="${cy + h / 2 + 4}" text-anchor="end" font-size="10.5" font-weight="800" fill="${l.grade === 'C' ? '#7A5200' : l.grade === 'D' ? '#C62F30' : l.grade === 'E' ? INK : '#087F1C'}">${l.grade}</text>
        </g>`;
      });
    });
    const ax = 650;
    const appNodes = apps.map(([label, , href], k) => {
      const y = H / 2 - 62 + k * 44;
      return `<path d="M${cloud.x + cloud.w} ${H / 2} C ${cloud.x + cloud.w + 30} ${H / 2}, ${ax - 30} ${y + 16}, ${ax} ${y + 16}" fill="none" stroke="#E2E2E6" stroke-width="1.5"/>
        <a href="${href}"><rect x="${ax}" y="${y}" width="102" height="32" rx="16" fill="#fff" stroke="#E2E2E6"/>
        <text x="${ax + 51}" y="${y + 20}" text-anchor="middle" font-size="11.5" font-weight="700" fill="${INK}">${label}</text></a>`;
    }).join('');
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Edge node network">
      ${links}
      <line x1="${hub.x + 28}" y1="${hub.y}" x2="${cloud.x}" y2="${hub.y}" stroke="${O}" stroke-width="2" class="flow"/>
      ${appNodes}
      <circle cx="${hub.x}" cy="${hub.y}" r="28" fill="#FDF2E4" stroke="${O}" stroke-width="1.5"/>
      <g transform="translate(${hub.x - 11} ${hub.y - 14}) scale(.92)" fill="none" stroke="#B84E00" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${UL.icon('tower').replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g>
      <text x="${hub.x}" y="${hub.y + 46}" text-anchor="middle" font-size="11" font-weight="700" fill="${INK}">U Mobile 5G</text>
      <text x="${hub.x}" y="${hub.y + 60}" text-anchor="middle" font-size="10" fill="${MUTED}">P0 on priority slice</text>
      <rect x="${cloud.x}" y="${cloud.y}" width="${cloud.w}" height="${cloud.h}" rx="16" fill="#0B0B0B"/>
      <text x="${cloud.x + cloud.w / 2}" y="${cloud.y + 28}" text-anchor="middle" font-size="12" font-weight="700" fill="#fff">U-Lift cloud</text>
      <text x="${cloud.x + cloud.w / 2}" y="${cloud.y + 45}" text-anchor="middle" font-size="10.5" font-weight="600" fill="${O}">AI engine</text>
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
    const vals = ratios.filter((v) => v != null && isFinite(v));
    if (vals.length < 2) return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><line x1="0" y1="${h / 2}" x2="${w}" y2="${h / 2}" stroke="#DADADA" stroke-dasharray="3 3"/></svg>`;
    const lo = Math.min(0.8, ...vals), hi = Math.max(1.4, ...vals);
    const x = (k) => (k / (vals.length - 1)) * (w - 4) + 2;
    const y = (v) => h - 3 - ((v - lo) / (hi - lo)) * (h - 6);
    const last = vals[vals.length - 1];
    return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
      <line x1="0" y1="${y(1)}" x2="${w}" y2="${y(1)}" stroke="#C9C9C9" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>
      <polyline points="${vals.map((v, k) => `${x(k)},${y(v)}`).join(' ')}" fill="none" stroke="${O}" stroke-width="1.8" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>
      <circle cx="${x(vals.length - 1)}" cy="${y(last)}" r="2.6" fill="${last >= 1.3 ? ACT : O}"/>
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
      ln.setAttribute('stroke', on ? O : '#D0D0D0'); ln.setAttribute('stroke-width', on ? 2 : 1);
      tx.setAttribute('font-weight', on ? 800 : 500); tx.setAttribute('fill', on ? '#B84E00' : MUTED);
    });
  }

  return { building, pulse, elevator, partList, netmap, ping, spark, moveTo, short, statusOf, metric, STATUS_WORD };
})();
