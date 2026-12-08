/* U-Lift JMB Ops — desktop app shell with dark sidebar and 6 sections. */
(function () {
  UL.navUI();
  const i = (n, c = 'ic') => UL.icon(n, c);
  const $ = (id) => document.getElementById(id);
  const fmt = (v, u = '') => (v == null ? '—' : `${Number(v).toFixed(2)}${u}`);
  const C = UL.charts;
  const state = { lifts: [], selected: 'SAMPLE-B-L2', full: null, sibling: null, wos: [], compact: false, sub: 'risk', rideFilter: 'all', pin: null, p0: null };

  const STATUS_PILL = {
    good: ['pill-good', '✓ Good'], watch: ['pill-watch', '▲ Watch'], act_now: ['pill-act', '● Act now'],
    out_of_service: ['pill-out', '✕ Stopped'], sensor_offline: ['pill-neutral', '⚠ Sensor offline'], p0: ['pill-p0', 'P0']
  };
  const pill = (s) => { const p = STATUS_PILL[s] || STATUS_PILL.good; return `<span class="pill ${p[0]}">${p[1]}</span>`; };
  const dot = (s) => `<span class="dot ${s === 'good' ? 'dot-good' : s === 'watch' ? 'dot-watch' : s === 'act_now' ? 'dot-act' : s === 'p0' ? 'dot-act' : 'dot-out'}"></span>`;
  const realSim = (sim) => sim ? '<span class="pill pill-sim">SIMULATED</span>' : '<span class="pill pill-real">REAL</span>';
  const woPill = (s) => ({ draft: 'pill-neutral', approved: 'pill-orange', fixed: 'pill-watch', verified: 'pill-good', held: 'pill-act' })[s] || 'pill-neutral';
  const riskPill = (s) => ({ high: 'pill-act', medium: 'pill-watch', low: 'pill-good', no_data: 'pill-neutral' })[s];
  const name = (l) => `Block ${l.block} · ${l.name}`;

  /* ---------- sidebar ---------- */
  const SECTIONS = [
    ['building', 'Building View', 'ops'], ['lift', 'Lift Hardware', 'chip'], ['repairs', 'Repairs & Proof', 'wrench'],
    ['reports', 'Reports', 'file'], ['residents', 'Residents', 'users'], ['fiveg', '5G & Safety', 'shield']
  ];
  let section = 'building';
  function renderSidebar() {
    const counts = { building: state.lifts.filter((l) => l.grade === 'D').length, repairs: state.wos.filter((w) => ['draft', 'held'].includes(w.status)).length };
    $('sidebar').innerHTML = `<div class="slabel">PPR Sample Heights</div>` + SECTIONS.map(([k, label, ic]) =>
      `<button class="sitem ${section === k ? 'active' : ''}" data-sec="${k}">${i(ic)}<span>${label}</span>${counts[k] ? `<span class="scount">${counts[k]}</span>` : ''}</button>`).join('') +
      `<div class="divider" style="background:#222"></div><button class="sitem" id="sb-chat">${i('chat')}<span>WorkBuddy Chat</span></button>`;
    $('sidebar').querySelectorAll('[data-sec]').forEach((b) => b.onclick = () => { section = b.dataset.sec; render(); });
    $('sb-chat').onclick = openChat;
  }

  function render() {
    renderSidebar();
    const heads = {
      building: ['Building View', '12 lifts · 6 blocks · live over 5G'], lift: ['Lift Hardware', 'Pi box heartbeat, ride fingerprint, risk rank, forecast'],
      repairs: ['Repairs & Proof', 'Pay only for repairs the readings prove'], reports: ['Reports', 'Resident reports + weekly WorkBuddy summary'],
      residents: ['Residents', 'Elderly / OKU priority and 3-language notices'], fiveg: ['5G & Safety', 'ULTRA5G priority, listen-only, PDPA']
    };
    const open = state.p0 ? `<div class="p0-banner show">${i('sos', 'ic ic-lg')}<div><div class="t">P0 · Possible entrapment — ${state.p0.lift_id}</div>
      <div class="small">between floors ${(state.p0.between_floors || []).join(' and ') || '—'} · <span class="mono" id="p0-t"></span></div></div></div>` : '';
    $('content').innerHTML = `${open}
      <div class="content-head"><div><h1>${heads[section][0]}</h1><div class="sub">${heads[section][1]}</div></div>
        <div id="head-actions"></div></div><div id="sec"></div>`;
    ({ building: secBuilding, lift: secLift, repairs: secRepairs, reports: secReports, residents: secResidents, fiveg: sec5g })[section]();
  }

  /* ---------- data ---------- */
  async function loadAll() {
    try {
      state.lifts = (await UL.api.get('/api/lifts')).data;
      state.wos = (await UL.api.get('/api/workorders')).data;
    } catch {}
    if (section === 'lift' || section === 'building') await loadFull();
    render();
  }
  async function loadFull() {
    try {
      state.full = (await UL.api.get(`/api/lifts/${state.selected}/full`)).data;
      const sib = state.full.lift.sibling_id;
      state.sibling = sib ? (await UL.api.get(`/api/lifts/${sib}/full`)).data : null;
      const open = state.full.p0;
      state.p0 = open ? { ...open, between_floors: open.between_floors ? JSON.parse(open.between_floors) : null } : null;
    } catch {}
  }
  // Like with like: a real ride is compared with the normal learned from real rides only.
  function baseMap(busy, origin = 'sim') {
    const m = {}, rows = (state.full?.baselines || []).filter((b) => (b.origin || 'sim') === origin);
    rows.forEach((b) => { if (b.busy === busy) m[b.metric] = b.normal; });
    rows.forEach((b) => { if (!(b.metric in m)) m[b.metric] = b.normal; });
    return m;
  }
  const originOfRide = (ride) => (ride && !ride.simulated ? 'real' : 'sim');
  // A real box with no normal yet: show its raw readings and how far the learning has got.
  function learningNote(ride, f) {
    const need = f.baseline_min_samples || 20, have = Math.min(f.real_rides || 0, need);
    return `<p class="small">Learning this box's own normal: <b>${have} of ${need}</b> real rides. The AI grades it after that.</p>
      <div class="muted small">Start jerk ${fmt(ride.start_jerk)} · stop jolt ${fmt(ride.stop_jolt)} · shake ${fmt(ride.shake_rms)} · door jolt ${fmt(ride.door_jolt)} · top speed ${fmt(ride.top_speed_mps, ' m/s')}</div>`;
  }
  const ratio = (v, b) => (v == null || !b ? null : v / b);
  const selectedLift = () => state.lifts.find((l) => l.id === state.selected);

  /* ---------- section 1: Building View ---------- */
  function secBuilding() {
    $('head-actions').innerHTML = `<button class="btn-ghost" id="compact">${i('ops', 'ic ic-sm')} ${state.compact ? 'Full badges' : 'Badges: compact'}</button>`;
    $('compact').onclick = () => { state.compact = !state.compact; render(); };
    const c = { good: 0, watch: 0, act_now: 0, out_of_service: 0, p0: 0 };
    state.lifts.forEach((l) => { c[l.status] = (c[l.status] || 0) + 1; });
    const KPI = [['check', 'Good', c.good, 'dot-good'], ['alert', 'Watch', c.watch, 'dot-watch'], ['sos', 'Act now', c.act_now + c.p0, 'dot-act'],
      ['elevator', 'Stopped', c.out_of_service, 'dot-out'], ['clock', 'Downtime / month', '2.6 h', 'dot-orange', 'Sample']];
    const blocks = {};
    state.lifts.forEach((l) => { (blocks[l.block] = blocks[l.block] || []).push(l); });
    const decisions = state.wos.filter((w) => ['draft', 'approved', 'fixed', 'held'].includes(w.status));
    $('sec').innerHTML = `
      <div class="grid grid-5 mb16">${KPI.map(([ic, lbl, v, d, s], k) => `
        <div class="kpi"><div class="ic-box ${k === 4 ? 'orange' : ''}">${i(ic)}</div><div><div class="num">${v}</div>
          <div class="lbl">${dot(d.replace('dot-', ''))}${lbl}${s ? ` <span class="tag">Sample</span>` : ''}</div></div></div>`).join('')}</div>
      <div class="between mb8"><h2>Elevator shaft skyline</h2><span class="muted small">Tap any lift car to open its Lift Hardware view</span></div>
      <div class="skyline mb16">${Object.entries(blocks).map(([b, ls]) => `
        <div class="shaft"><div class="roof">Block ${b} ${i('signal')}</div><div class="shaftbg"></div>
          <div class="cable l1"></div><div class="cable l2"></div>
          ${ls.map((l, k) => `<div class="car l${k + 1} ${state.selected === l.id ? 'selected' : ''}" style="animation-delay:-${(b.charCodeAt(0) + k * 4) % 9}s" onclick="window.__sel('${l.id}')">
            <span class="pibox" title="Pi box"></span><span class="grade-letter g-${l.grade}">${l.grade}</span><span class="cl">${state.compact ? '' : l.name.replace('Lift ', 'L')}</span></div>`).join('')}
        </div>`).join('')}</div>
      <div class="grid grid-2">
        <div class="card"><h3>${i('alert')} Priority decisions</h3><div class="grid grid-2" style="gap:10px" id="decisions"></div></div>
        <div class="card"><h3>${i('chart')} Monthly downtime <span class="tag">Sample</span></h3><div id="downtime"></div>
          <p class="muted small">Hours down per lift per month, before U-Lift (Jul–Nov). SIMULATED sample for the demo.</p></div>
      </div>`;
    $('decisions').innerHTML = decisions.length ? decisions.map((w) => `
        <div class="card flat" style="padding:14px">
          <div class="between mb8"><span class="grade-letter g-${w.lift.grade}" style="width:32px;height:32px;font-size:15px">${w.lift.grade}</span><span class="pill ${woPill(w.status)}">${w.status}</span></div>
          <div style="font-weight:700;color:var(--ul-ink);font-size:14px">${name(w.lift)}</div>
          <div class="small muted mb8">${w.part || '—'} · ${w.slot || ''}</div>
          ${w.status === 'draft' ? `<button class="btn-dark" style="width:100%;font-size:13px;padding:8px" onclick="window.__approve('${w.id}')">${i('check', 'ic ic-sm')} Approve</button>` : ''}
          ${w.status === 'approved' ? `<button class="btn-secondary" style="width:100%;font-size:13px;padding:8px" onclick="window.__fixed('${w.id}')">${i('wrench', 'ic ic-sm')} Mark fixed</button>` : ''}
          <button class="btn-ghost mt8" style="width:100%;justify-content:center" onclick="window.__why('${w.lift_id}')">${i('chat', 'ic ic-sm')} Ask why?</button>
        </div>`).join('') : '<p class="muted small">Nothing pending — every lift is within normal.</p>';
    UL.api.get('/api/overview').then(({ data }) => { $('downtime').innerHTML = C.bars(data.downtime_monthly); }).catch(() => {});
  }
  window.__sel = (id) => { state.selected = id; section = 'lift'; loadFull().then(render); };
  window.__approve = async (id) => { await UL.api.post(`/api/workorders/${id}/approve`, { approved_by: 'JMB' }); loadAll(); };
  window.__fixed = async (id) => { await UL.api.post(`/api/workorders/${id}/fixed`); loadAll(); };

  /* ---------- section 2: Lift Hardware ---------- */
  function secLift() {
    $('head-actions').innerHTML = `<div class="flex" style="flex-wrap:wrap">${state.lifts.map((l) =>
      `<button class="tab ${l.id === state.selected ? 'active' : ''}" data-lift="${l.id}"><span class="grade-letter g-${l.grade}" style="width:22px;height:22px;font-size:11px;border-radius:6px">${l.grade}</span>${l.block}${l.name.replace('Lift ', '')}</button>`).join('')}</div>`;
    $('head-actions').querySelectorAll('[data-lift]').forEach((b) => b.onclick = () => { state.selected = b.dataset.lift; loadFull().then(render); });
    const f = state.full; if (!f) { $('sec').innerHTML = '<div class="card">Loading…</div>'; return; }
    const l = f.lift, box = f.box, ride = f.latest_ride;
    const ago = box && box.last_heartbeat ? Math.round((Date.now() - Date.parse(box.last_heartbeat)) / 1000) : null;
    const base = baseMap(ride && ride.busy ? 1 : 0, originOfRide(ride));
    const learning = !!ride && originOfRide(ride) === 'real' && !Object.keys(base).length;
    const fp = ride ? [['Start jerk', 'start_jerk'], ['Stop jolt', 'stop_jolt'], ['Shake (RMS)', 'shake_rms'], ['Door jolt', 'door_jolt'], ['Top speed', 'top_speed_mps']]
      .map(([label, k]) => ({ label, ratio: ratio(ride[k], base[k]) })) : [];
    const SUBS = [['risk', 'Hardware & Risk Rank', 'layers'], ['forecast', 'AI Wear Forecast', 'chart'], ['signals', 'Signals & 3-Way Check', 'activity'], ['rides', 'Live Rides (Pi vs QR)', 'elevator']];
    $('sec').innerHTML = `
      <div class="grid grid-3 mb16">
        <div class="card" style="text-align:center"><h3 style="justify-content:center">${i('gauge')} Health gauge</h3>
          ${C.gaugeRing(l.grade, l.drift_ratio)}<div class="mt8">${pill(f.p0 ? 'p0' : box && !box.sensor_online ? 'sensor_offline' : l.status)}</div>
          <div class="muted small mt8">${l.days_left != null ? `~${Math.round(l.days_left)} days to fix-now` : 'No forecast — within normal'}</div></div>
        <div class="card"><h3>${i('chip')} Pi Box Heartbeat</h3>
          ${box ? `<div class="flex mb8"><span class="pill ${box.sensor_online ? 'pill-good' : 'pill-act'}">${box.sensor_online ? '● Online' : '✕ Sensor offline'}</span>
            <span class="small muted">last heard ${ago != null ? ago + ' s ago' : '—'}</span></div>
            <div class="grid grid-2" style="gap:8px">
              <div class="tile"><div class="k">Queue</div><div class="v">${box.queue_count ?? '—'} rides</div></div>
              <div class="tile"><div class="k">Firmware</div><div class="v">Pi 5 · ${box.fw ?? '—'}</div></div>
              <div class="tile"><div class="k">Temperature</div><div class="v">${box.temp_c != null ? box.temp_c + ' °C' : '—'}</div></div>
              <div class="tile"><div class="k">Power</div><div class="v">${box.power ?? '—'}</div></div></div>
            ${!box.sensor_online ? `<div class="card-highlight mt8" style="padding:10px"><div class="small" style="font-weight:700">${i('users', 'ic ic-sm')} Sensor offline — lift OK per ${f.rider_rides_24h} rider rides</div></div>` : ''}`
          : '<p class="muted small">No box fitted — rider phones only.</p>'}</div>
        <div class="card"><div class="between mb8"><h3>${i('activity')} Latest ride fingerprint</h3>${ride ? realSim(ride.simulated) : ''}</div>
          ${ride ? `${learning ? learningNote(ride, f) : C.fingerprintBars(fp)}<div class="muted small">${ride.source === 'box' ? 'Roof Pi box · 5G' : 'Rider QR phone'} · ${new Date(ride.time).toLocaleTimeString()}</div>` : '<p class="muted small">No rides yet.</p>'}</div>
      </div>
      <div class="subtabs">${SUBS.map(([k, label, ic]) => `<button class="subtab ${state.sub === k ? 'active' : ''}" data-sub="${k}">${i(ic, 'ic ic-sm')} ${label}</button>`).join('')}</div>
      <div id="sub-body"></div>`;
    $('sec').querySelectorAll('[data-sub]').forEach((b) => b.onclick = () => { state.sub = b.dataset.sub; render(); });
    ({ risk: subRisk, forecast: subForecast, signals: subSignals, rides: subRides })[state.sub]();
  }
  function leaderboard(risks) {
    return risks.map((r, k) => `<div class="row ${state.pin === r.part ? 'selected' : ''}" data-part="${r.part}" style="${state.pin && state.pin !== r.part ? 'opacity:.55' : ''}">
      <span class="tag ${r.status === 'high' ? 'orange' : ''}" style="min-width:26px;justify-content:center">#${k + 1}</span>
      <div><b style="color:var(--ul-ink)">${r.label}</b><div class="muted small">${r.detail.map((d) => `${d.metric} ${d.ratio != null ? d.ratio.toFixed(2) + '×' : '—'}`).join(' · ')}</div></div>
      <span class="pill ${riskPill(r.status)}" style="margin-left:auto">${r.status === 'no_data' ? '— no data' : r.score.toFixed(2) + '× ' + r.status}</span></div>`).join('');
  }
  function subRisk() {
    const f = state.full;
    $('sub-body').innerHTML = `<div class="grid grid-2"><div class="grid grid-2">
        <div class="card" style="text-align:center"><h3 style="justify-content:center">${i('layers')} Mechanical cutaway</h3>${C.liftDiagram(f.risk_leaderboard)}</div>
        <div class="card"><h3>${i('alert')} Inspection priority</h3><div class="small muted mb8">Highest mechanical risk first — check #1 before anything else.</div>${leaderboard(f.risk_leaderboard)}</div></div>
      <div class="card" id="pin-detail"></div></div>`;
    const show = (part) => {
      state.pin = part; const r = f.risk_leaderboard.find((x) => x.part === part); if (!r) return;
      $('pin-detail').innerHTML = `<h3>${i('wrench')} ${r.label}</h3>
        <div class="flex mb8"><span class="pill ${riskPill(r.status)}">${r.status === 'no_data' ? 'Not measured on this box' : r.score.toFixed(2) + '× normal · ' + r.status + ' risk'}</span></div>
        <table class="ul"><tr><th>Sensor signal</th><th>Ratio</th></tr>${r.detail.map((d) => `<tr><td>${d.metric}</td><td>${d.ratio != null ? d.ratio.toFixed(2) + '×' : '—'}</td></tr>`).join('')}</table>
        <p class="muted small mt8">${r.status === 'high' ? 'Inspect and replace first. Caught early this is a cheap part.' : r.status === 'no_data' ? 'The MVP box does not measure this yet; rider reports cover it.' : 'Routine check during the next visit.'}</p>`;
      $('sub-body').querySelectorAll('.pin').forEach((p) => p.classList.toggle('sel', p.dataset.part === part));
      $('sub-body').querySelectorAll('.row[data-part]').forEach((row) => { row.style.opacity = row.dataset.part === part ? '1' : '.55'; });
    };
    $('sub-body').querySelectorAll('.pin').forEach((p) => p.onclick = () => show(p.dataset.part));
    $('sub-body').querySelectorAll('.row[data-part]').forEach((r) => r.onclick = () => show(r.dataset.part));
    show(f.risk_leaderboard[0].part);
  }
  function subForecast() {
    const f = state.full;
    $('sub-body').innerHTML = `<div class="card"><h3>${i('chart')} Day-by-day drift & AI forecast</h3>
      ${C.trend(f.trend, { forecastDays: f.forecast_days_left })}
      <div class="grid grid-3" style="gap:10px">
        <div class="tile"><div class="k">Current drift</div><div class="v">${f.lift.drift_ratio.toFixed(2)}×</div></div>
        <div class="tile"><div class="k">Reaches fix-now (2.0×)</div><div class="v">${f.forecast_days_left != null ? `~${Math.round(f.forecast_days_left)} days` : '—'}</div></div>
        <div class="tile"><div class="k">Rides in window</div><div class="v">${f.trend.reduce((a, p) => a + p.rides, 0)}</div></div></div>
      <p class="muted small mt8">Worst metric per day vs this lift's own normal (1.0×). Bands: ✓ normal, ▲ watch, ● fix now. SIMULATED history for the demo.</p></div>`;
  }
  function subSignals() {
    const f = state.full, ride = f.latest_ride || {}, base = baseMap(ride.busy ? 1 : 0);
    const row = (label, k) => { const r = ratio(ride[k], base[k]); return `<div class="brow ${r == null ? 'na' : ''}"><span class="bl">${label}</span>
      <span class="bt">${r == null ? '' : `<span class="bf" style="width:${Math.min(r / 2, 1) * 100}%;background:${r >= 1.3 ? 'var(--ul-act)' : 'var(--ul-orange)'}"></span>`}</span><span class="bv">${r == null ? '—' : r.toFixed(2) + '×'}</span></div>`; };
    const sib = state.sibling;
    const card = (ic, title, body) => `<div class="card"><h3>${i(ic)} ${title}</h3>${body}</div>`;
    $('sub-body').innerHTML = `<div class="grid grid-2 mb16">
      <div class="card"><h3>${i('activity')} Sensor signals vs baseline</h3>
        <div class="bars">${row('Start jerk', 'start_jerk')}${row('Stop jolt', 'stop_jolt')}${row('Shake (RMS)', 'shake_rms')}${row('Door jolt', 'door_jolt')}${row('Door open', 'door_open_s')}${row('Door sound', 'door_sound_db')}</div>
        <p class="muted small">Line marks 1.0× = this lift's normal. — = not measured on the MVP box.</p></div>
      ${card('chip', 'Roof Pi Box', `<div class="flex mb8"><span class="pill ${f.box && f.box.sensor_online ? 'pill-good' : 'pill-act'}">${f.box && f.box.sensor_online ? '● Reporting' : '✕ Silent'}</span></div>
        <div class="small">Latest ride ${f.latest_ride ? fmt(f.latest_ride.shake_rms) + ' shake · ' + fmt(f.latest_ride.start_jerk) + ' start jerk' : '—'}</div>
        <div class="muted small mt8">Always on, runs the entrapment check offline.</div>`)}
      ${card('qr', 'Rider QR phones', `<div class="flex mb8"><span class="pill pill-orange">${f.rider_rides_24h} rides / 24 h</span></div>
        <div class="small">Crowd-sourced comfort readings confirm the box.</div><div class="muted small mt8">Opt-in under PDPA; motion summaries only.</div>`)}
      ${card('elevator', 'Sibling lift', sib ? `<div class="flex mb8"><span class="pill ${sib.lift.drift_ratio < 1.3 ? 'pill-good' : 'pill-watch'}">${sib.lift.block} ${sib.lift.name} · ${sib.lift.drift_ratio.toFixed(2)}×</span></div>
        <div class="small">${sib.lift.drift_ratio < 1.3 && f.lift.drift_ratio >= 1.3 ? 'Sibling is normal → the drift is lift-specific (rules out weather or power).' : 'Both lifts read within the same band.'}</div>` : '<p class="muted small">No sibling lift.</p>')}
    </div>`;
  }
  function subRides() {
    $('sub-body').innerHTML = `<div class="card"><div class="between mb8"><h3>${i('elevator')} Live rides</h3>
      <div class="tabs" style="margin:0">${['all', 'box', 'rider'].map((k) => `<button class="tab ${state.rideFilter === k ? 'active' : ''}" data-f="${k}">${k === 'all' ? 'All' : k === 'box' ? 'Pi Box' : 'Rider QR'}</button>`).join('')}</div></div>
      <div id="ride-list" class="grid grid-2" style="gap:10px"></div></div>`;
    $('sub-body').querySelectorAll('[data-f]').forEach((b) => b.onclick = () => { state.rideFilter = b.dataset.f; render(); });
    UL.api.get(`/api/lifts/${state.selected}/rides?days=2`).then(({ data }) => {
      const rows = data.filter((r) => state.rideFilter === 'all' || r.source === state.rideFilter).slice(-12).reverse();
      $('ride-list').innerHTML = rows.map((r) => `
        <div class="ride"><div class="rh"><span class="src ${r.source}">${i(r.source === 'box' ? 'chip' : 'qr', 'ic ic-sm')}${r.source === 'box' ? 'Pi Box · 5G' : 'Rider QR'}</span>
          ${r.simulated ? '<span class="pill pill-sim">SIM</span>' : '<span class="pill pill-real">REAL</span>'}<span class="muted small" style="margin-left:auto">${new Date(r.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></div>
          <div class="metrics">${r.source === 'box'
            ? [['Speed', fmt(r.top_speed_mps, 'm/s')], ['Door jolt', fmt(r.door_jolt)], ['Mic / sound', fmt(r.door_sound_db, 'dB')], ['Box temp', f.box && f.box.temp_c != null ? f.box.temp_c + ' °C' : '—']]
            : [['Comfort', r.shake_rms != null ? (r.shake_rms < 0.035 ? 'Smooth' : 'Bumpy') : '—'], ['Pocket shake', fmt(r.shake_rms)], ['Trip', fmt(r.trip_s, 's')], ['PDPA', 'Opt-in ✓']]
            .map(([k, v]) => `<div class="m"><div class="k">${k}</div><div class="v">${v}</div></div>`).join('')}</div></div>`).join('')
        || '<p class="muted small">No rides for this filter yet.</p>';
    }).catch(() => {});
  }

  /* ---------- section 3: Repairs & Proof ---------- */
  function secRepairs() {
    const wos = state.wos;
    $('sec').innerHTML = wos.length ? `<div class="grid grid-2">${wos.map((w) => {
      const p = w.proof;
      return `<div class="card"><div class="between mb8"><div class="flex"><span class="grade-letter g-${w.lift.grade}" style="width:34px;height:34px;font-size:15px">${w.lift.grade}</span>
          <div><b style="color:var(--ul-ink)">${w.id} · ${name(w.lift)}</b><div class="small muted">${w.part || '—'} · ${w.slot || ''}</div></div></div>
          <span class="pill ${woPill(w.status)}">${w.status}</span></div>
        ${p && p.before_ratio != null ? C.beforeAfter(p.before_ratio, p.after_ratio ?? p.before_ratio) : '<p class="muted small">No proof yet — approve, fix, then the AI watches ~40 rides.</p>'}
        <div class="flex mt8" style="flex-wrap:wrap">
          ${w.status === 'draft' ? `<button class="btn-dark" onclick="window.__approve('${w.id}')">${i('check', 'ic ic-sm')} Approve</button>` : ''}
          ${['approved', 'draft'].includes(w.status) ? `<button class="btn-ghost" onclick="window.__fakefix('${w.id}', 1)">${i('play', 'ic ic-sm')} Test Fake Fix</button>
            <button class="btn-ghost" onclick="window.__fakefix('${w.id}', 2)">${i('check', 'ic ic-sm')} Verify Real Fix</button>` : ''}
          ${w.status === 'fixed' ? `<span class="pill pill-watch">Checking ${p ? p.rides_checked : 0} / 40 rides</span>` : ''}
          ${w.status === 'verified' ? `<span class="pill pill-good">JMB payment: Released</span>` : ''}
          ${w.status === 'held' ? `<span class="pill pill-act">JMB payment: Held</span>` : ''}
        </div></div>`;
    }).join('')}</div>` : '<div class="card"><p class="muted">No work orders yet — run demo step 4 (wear) to draft one.</p></div>';
  }
  window.__fakefix = async (id, phase) => { await UL.api.post('/api/demo/fakefix', { phase }); loadAll(); };

  /* ---------- section 4: Reports ---------- */
  async function secReports() {
    $('sec').innerHTML = `<div class="grid grid-2"><div class="card"><h3>${i('file')} Resident problem reports</h3><div id="reports">Loading…</div></div>
      <div class="card-dark"><h3 style="color:#fff">${i('calendar', 'ic ic-lg')} Monday 8 AM · WorkBuddy weekly summary</h3>
        <p class="small" style="color:#cfcfcf">Every Monday the agent builds a spreadsheet + PDF for the JMB: each lift's grade, top mechanical risks, monthly downtime trend (marked Sample), verified repair rate and resident HELP requests — in English, Bahasa Melayu and 中文.</p>
        <div class="grid grid-3 mt16" style="gap:8px"><div class="tile" style="background:#1a1a1a;border-color:#333"><div class="k" style="color:#999">Lifts</div><div class="v" style="color:#fff">12</div></div>
          <div class="tile" style="background:#1a1a1a;border-color:#333"><div class="k" style="color:#999">Languages</div><div class="v" style="color:#fff">3</div></div>
          <div class="tile" style="background:#1a1a1a;border-color:#333"><div class="k" style="color:#999">Schedule</div><div class="v" style="color:#fff">Mon 08:00</div></div></div>
        <p class="small mt16" style="color:#FF9C40">${i('bolt', 'ic ic-sm')} Automation is active in WorkBuddy — reports land in prototype/reports/.</p></div></div>`;
    try {
      const { data } = await UL.api.get('/api/reports');
      $('reports').innerHTML = data.length ? data.map((r) => `<div class="row">${i(r.text.startsWith('HELP') ? 'heart' : 'report')}<div style="flex:1"><div class="small" style="color:var(--ul-ink)">${r.text}</div>
        <div class="muted small">${r.lift_id} · ${r.lang.toUpperCase()} · ${new Date(r.created_at).toLocaleString()}</div></div></div>`).join('')
        : '<p class="muted small">No reports yet. Residents can report from the app or the QR passport.</p>';
    } catch {}
  }

  /* ---------- section 5: Residents ---------- */
  async function secResidents() {
    const blocks = {};
    state.lifts.forEach((l) => { blocks[l.block] = (blocks[l.block] || 0) + l.serves_oku; });
    $('sec').innerHTML = `<div class="grid grid-6 mb16" style="grid-template-columns:repeat(6,1fr)">${Object.entries(blocks).map(([b, n]) => `
        <div class="kpi" style="flex-direction:column;text-align:center;gap:6px"><div class="ic-box ${n >= 20 ? 'orange' : ''}">${i('heart')}</div><div class="num" style="font-size:24px">${n}</div><div class="lbl">Block ${b} · elderly/OKU units</div></div>`).join('')}</div>
      <div class="grid grid-2"><div class="card"><h3>${i('chat')} 3-language notices</h3><div id="notices">Loading…</div></div>
        <div class="card"><h3>${i('heart')} HELP & report feed</h3><div id="help">Loading…</div></div></div>`;
    try {
      const n = (await UL.api.get('/api/notices')).data;
      $('notices').innerHTML = n.length ? n.map((x) => `<div class="row">${i('lang')}<div><div class="small" style="color:var(--ul-ink)">${x.body_en}</div>
        <div class="muted small">${x.body_ms}</div><div class="muted small">${x.body_zh}</div></div></div>`).join('') : '<p class="muted small">No notices yet — approve a work order to send one.</p>';
      const r = (await UL.api.get('/api/reports')).data;
      $('help').innerHTML = r.length ? r.map((x) => `<div class="row">${i(x.text.startsWith('HELP') ? 'heart' : 'report')}<div class="small" style="color:var(--ul-ink)">${x.text}</div>
        <span class="pill ${x.text.startsWith('HELP') ? 'pill-act' : 'pill-neutral'}" style="margin-left:auto">${x.text.startsWith('HELP') ? 'HELP' : 'Report'}</span></div>`).join('') : '<p class="muted small">No HELP requests. Residents reply HELP in the block chat for stair or wheelchair assistance.</p>';
    } catch {}
  }

  /* ---------- section 6: 5G & Safety ---------- */
  function sec5g() {
    const cards = [
      ['signal', 'ULTRA5G priority slice', 'Ride summaries (~1 KB each) stream up from the moving car; P0 entrapment alerts travel on a priority path so they arrive in seconds, every time. SIMULATED as a design in the demo.'],
      ['shield', 'Listen-only safety', 'The box never connects to the lift controller or safety circuit. If it fails, the lift works exactly as before. Only the licensed lift contractor fits it — magnets plus a steel tether.'],
      ['lock', 'PDPA privacy', 'No camera, no recordings. The microphone becomes loudness numbers on the Pi and the audio is deleted. Rider mode is opt-in and sends motion summaries only during rides.']
    ];
    $('sec').innerHTML = `<div class="grid grid-3">${cards.map(([ic, t, d], k) => `
      <div class="card" style="padding:22px"><div style="width:48px;height:48px;border-radius:14px;background:${k === 1 ? 'var(--ul-black)' : 'var(--ul-orange-tint)'};color:${k === 1 ? 'var(--ul-orange)' : 'var(--ul-orange-text)'};display:flex;align-items:center;justify-content:center;margin-bottom:14px">${i(ic, 'ic ic-lg')}</div>
        <h3>${t}</h3><p class="small mt8">${d}</p></div>`).join('')}</div>`;
  }

  /* ---------- WorkBuddy chat ---------- */
  function openChat() { $('chat').classList.add('open'); }
  $('chat-title').innerHTML = `${i('chat', 'ic ic-lg')} WorkBuddy · U-Lift Ops <span class="tag" style="background:var(--ul-orange);color:#000;border:none">Human approves</span>`;
  $('chat-close').onclick = () => $('chat').classList.remove('open');
  const CHIPS = ['Which lift needs attention this week, and why?', 'Why does SAMPLE-D-L1 need attention? Show evidence.', 'Approve the next work order'];
  $('chat-chips').innerHTML = CHIPS.map((c) => `<button data-q="${c}">${c}</button>`).join('');
  $('chat-chips').querySelectorAll('button').forEach((b) => b.onclick = () => { $('chat-text').value = b.dataset.q; sendChat(); });
  $('chat-send').onclick = sendChat;
  $('chat-text').onkeydown = (e) => { if (e.key === 'Enter') sendChat(); };
  addMsg('wb', 'WorkBuddy', 'Ask me which lift needs attention, why, or to draft a work order. I draft and explain — a person always approves.');
  function addMsg(cls, who, text, actions = []) {
    $('chat-body').insertAdjacentHTML('beforeend', `<div class="chat-msg ${cls}"><div class="who">${who}</div><div class="text">${text}</div>
      ${actions.length ? `<div class="chat-actions">${actions.map((a) =>
        a.type === 'approve_work_order' ? `<button class="btn-dark" style="font-size:13px;padding:7px 14px" onclick="window.__approve('${a.id}');">${i('check', 'ic ic-sm')} Approve ${a.id}</button>`
        : `<button class="btn-ghost" onclick="window.__show('${a.lift_id}')">${i('chip', 'ic ic-sm')} Show evidence</button>`).join('')}</div>` : ''}</div>`);
    $('chat-body').scrollTop = $('chat-body').scrollHeight;
  }
  async function sendChat() {
    const q = $('chat-text').value.trim(); if (!q) return;
    addMsg('me', 'You', q); $('chat-text').value = '';
    try { const r = await UL.api.post('/api/chat', { message: q }); addMsg('wb', 'WorkBuddy', r.reply, r.actions); }
    catch { addMsg('wb', 'WorkBuddy', 'Server unreachable — try again.'); }
  }
  window.__show = (id) => { state.selected = id; section = 'lift'; loadFull().then(render); };
  window.__why = (id) => { openChat(); $('chat-text').value = `Why does ${id} need attention? Show evidence.`; sendChat(); };

  /* ---------- live + P0 banner ---------- */
  let p0Timer = null;
  function tickP0() { const el = $('p0-t'); if (!el || !state.p0) return;
    const s = Math.floor((Date.now() - Date.parse(state.p0.created_at)) / 1000);
    el.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }
  setInterval(tickP0, 1000);
  UL.live.on('p0', (d) => { state.p0 = { ...d, created_at: d.started_at }; render(); });
  UL.live.on('p0_resolved', () => { state.p0 = null; loadAll(); });
  UL.live.on('ride', () => { if (section === 'lift' || section === 'building') loadAll(); });
  UL.live.on('grade', loadAll); UL.live.on('workorder', loadAll); UL.live.on('proof', loadAll);
  UL.live.on('box_offline', loadAll); UL.live.on('tick', loadAll);
  document.addEventListener('demo-step', loadAll);

  loadAll();
})();
