/* U-Lift JMB view: light sidebar shell with 6 sections and the WorkBuddy AI drawer. */
(function () {
  UL.navUI();
  UL.liveUI();
  const i = (n, c = 'ic') => UL.icon(n, c);
  const $ = (id) => document.getElementById(id);
  const fmt = (v, u = '') => (v == null ? '—' : `${Number(v).toFixed(2)}${u}`);
  const C = UL.charts, T = UL.twin;
  const state = { lifts: [], selected: sessionStorage.getItem('ul:sel') || 'SAMPLE-B-L2', full: null, sibling: null, wos: [], sub: 'risk', rideFilter: 'all', part: null, p0: null, twinSig: '' };

  const STATUS_PILL = {
    good: ['pill-good', '✓ Good'], watch: ['pill-watch', '▲ Watch'], act_now: ['pill-act', '● Act now'],
    out_of_service: ['pill-out', '✕ Stopped'], sensor_offline: ['pill-neutral', 'Sensor offline'], p0: ['pill-p0', 'P0 entrapment']
  };
  const pill = (s) => { const p = STATUS_PILL[s] || STATUS_PILL.good; return `<span class="pill ${p[0]}">${p[1]}</span>`; };
  const realSim = (sim) => sim ? '<span class="pill pill-sim">Simulated</span>' : '<span class="pill pill-real">Real</span>';
  const WO = { draft: ['pill-orange', 'Awaiting approval'], approved: ['pill-neutral', 'Booked'], fixed: ['pill-watch', 'Checking repair'], verified: ['pill-good', '✓ Verified'], held: ['pill-act', 'Held'] };
  const woPill = (s) => { const w = WO[s] || ['pill-neutral', s]; return `<span class="pill ${w[0]}">${w[1]}</span>`; };
  const riskPill = (s) => ({ high: 'pill-act', medium: 'pill-watch', low: 'pill-good', no_data: 'pill-neutral' })[s];
  const name = (l) => `Block ${l.block} ${l.name}`;
  const gradeStatus = (l) => (l.open_p0 > 0 ? 'p0' : l.stopped || l.grade === 'E' ? 'out_of_service' : ({ A: 'good', B: 'good', C: 'watch', D: 'act_now' })[l.grade] || 'good');

  /* ---------- sidebar ---------- */
  const SECTIONS = [
    ['building', 'Building', 'building'], ['lift', 'Lift detail', 'chip'], ['repairs', 'Repairs', 'wrench'],
    ['reports', 'Reports', 'file'], ['residents', 'Residents', 'users'], ['fiveg', 'Safety & 5G', 'shield']
  ];
  let section = 'building';
  function renderSidebar() {
    const counts = { building: state.lifts.filter((l) => ['C', 'D'].includes(l.grade)).length, repairs: state.wos.filter((w) => ['draft', 'held'].includes(w.status)).length };
    $('sidebar').innerHTML = `<div class="slabel"><b>PPR Sample Heights</b>JMB view</div>` + SECTIONS.map(([k, label, ic]) =>
      `<button class="sitem ${section === k ? 'active' : ''}" data-sec="${k}">${i(ic)}<span>${label}</span>${counts[k] ? `<span class="scount">${counts[k]}</span>` : ''}</button>`).join('') +
      `<div class="divider"></div><button class="sitem ai" id="sb-chat">${i('sparkle')}<span>Ask WorkBuddy AI</span></button>`;
    $('sidebar').querySelectorAll('[data-sec]').forEach((b) => b.onclick = () => { section = b.dataset.sec; if (section === 'lift') loadFull().then(render); else render(); });
    $('sb-chat').onclick = openChat;
  }

  function render() {
    renderSidebar();
    const heads = {
      building: ['Building', 'Every lift in the estate, live'], lift: ['Lift detail', 'Pi node, sensors, wear risk and forecast'],
      repairs: ['Repairs', 'Pay only for repairs the rides prove'], reports: ['Reports', 'What residents reported, and the weekly summary'],
      residents: ['Residents', 'Elderly and OKU priority, notices in 3 languages'], fiveg: ['Safety & 5G', 'How U-Lift keeps lifts and data safe']
    };
    const p0 = state.lifts.filter((l) => l.open_p0 > 0);
    const banner = p0.length ? `<div class="p0-banner show">${i('sos', 'ic ic-lg')}<div><div class="t">Possible entrapment in ${p0.map(name).join(', ')}</div>
      <div class="small">The technician has been alerted. <span class="mono" id="p0-t"></span></div></div><a href="/tech/">Open rescue ›</a></div>` : '';
    $('content').innerHTML = `${banner}
      <div class="content-head"><div><h1>${heads[section][0]}</h1><div class="sub">${heads[section][1]}</div></div>
        <div id="head-actions"></div></div><div id="sec"></div>`;
    ({ building: secBuilding, lift: secLift, repairs: secRepairs, reports: secReports, residents: secResidents, fiveg: sec5g })[section]();
  }

  /* ---------- data ---------- */
  async function loadAll() {
    try {
      const [l, w] = await Promise.all([UL.api.get('/api/lifts'), UL.api.get('/api/workorders')]);
      state.lifts = l.data; state.wos = w.data;
    } catch {}
    if (section === 'lift') await loadFull();
    const open = state.lifts.find((l) => l.open_p0 > 0);
    if (!open) state.p0 = null;
    render();
  }
  async function loadFull() {
    try {
      state.full = (await UL.api.get(`/api/lifts/${state.selected}/full`)).data;
      const sib = state.full.lift.sibling_id;
      state.sibling = sib ? (await UL.api.get(`/api/lifts/${sib}/full`)).data : null;
      const open = state.full.p0;
      if (open) state.p0 = { ...open, between_floors: open.between_floors ? JSON.parse(open.between_floors) : null };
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

  /* ---------- section 1: Building ---------- */
  function secBuilding() {
    const c = { good: 0, watch: 0, act_now: 0, out_of_service: 0, p0: 0 };
    state.lifts.forEach((l) => { c[gradeStatus(l)]++; });
    const decisions = state.wos.filter((w) => ['draft', 'approved', 'fixed', 'held'].includes(w.status));
    $('sec').innerHTML = `
      <section class="stat-strip mb24">${[
        ['check', 'good', c.good, 'Running well'], ['alert', '', c.watch, 'Watch'],
        ['sos', c.act_now + c.p0 ? 'warn' : '', c.act_now + c.p0, 'Act now'], ['elevator', '', c.out_of_service, 'Stopped']
      ].map(([ic, tone, v, k]) => `<div class="stat"><span class="ic-box ${tone}">${i(ic)}</span><div><div class="v">${v}</div><div class="k">${k}</div></div></div>`).join('')}</section>
      <section class="twin mb24">
        <div class="twin-head"><div><h2>Digital twin</h2><div class="sub">Tap a lift car to open its detail</div></div>
          <div class="legend"><span><i class="dot dot-good"></i>Good</span><span><i class="dot dot-watch"></i>Watch</span><span><i class="dot dot-act"></i>Act now</span><span><i class="dot" style="background:#5A5A5A"></i>Stopped</span><span><i class="dot dot-orange"></i>Pi node</span></div></div>
        <div id="twin-svg">${T.building(state.lifts, { selected: state.selected })}</div>
      </section>
      <div class="grid grid-2">
        <div class="card"><div class="card-head"><div><h3>Waiting for you</h3><div class="sub">Repairs the AI has drafted or is checking</div></div></div><div id="decisions"></div></div>
        <div class="card"><div class="card-head"><div><h3>Monthly downtime</h3><div class="sub">Hours down per lift, per month</div></div></div><div id="downtime"></div></div>
      </div>`;
    $('twin-svg').onclick = (e) => { const car = e.target.closest('.car'); if (car) window.__sel(car.dataset.lift); };
    $('twin-svg').onkeydown = (e) => { const car = e.target.closest('.car'); if (car && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); window.__sel(car.dataset.lift); } };
    $('decisions').innerHTML = decisions.length ? decisions.map((w) => `
        <div class="decision">
          <div class="flex"><span class="grade-letter md g-${w.lift.grade}">${w.lift.grade}</span>
            <div style="min-width:0"><b class="ink">${name(w.lift)}</b><div class="small muted">${w.part || '—'}${w.slot ? `, ${w.slot}` : ''}</div></div>
            <span style="margin-left:auto">${woPill(w.status)}</span></div>
          <div class="flex wrap mt16" style="gap:8px">
            ${w.status === 'draft' ? `<button class="btn-dark btn-sm" onclick="window.__approve('${w.id}')">${i('check', 'ic ic-sm')} Approve ${w.id}</button>` : ''}
            ${w.status === 'approved' ? `<button class="btn-secondary btn-sm" onclick="window.__fixed('${w.id}')">${i('wrench', 'ic ic-sm')} Mark fixed</button>` : ''}
            <button class="btn-ghost btn-sm" onclick="window.__why('${w.lift_id}')">${i('sparkle', 'ic ic-sm')} Why?</button>
          </div>
        </div>`).join('') : `<div class="well small">Nothing to decide. Every lift is within its normal.</div>`;
    UL.api.get('/api/overview').then(({ data }) => { $('downtime').innerHTML = C.bars(data.downtime_monthly); }).catch(() => {});
  }
  window.__sel = (id) => { state.selected = id; sessionStorage.setItem('ul:sel', id); state.part = null; section = 'lift'; loadFull().then(render); };
  window.__approve = async (id) => { await UL.api.post(`/api/workorders/${id}/approve`, { approved_by: 'JMB' }); loadAll(); };
  window.__fixed = async (id) => { await UL.api.post(`/api/workorders/${id}/fixed`); loadAll(); };

  /* ---------- section 2: Lift detail ---------- */
  function secLift() {
    $('head-actions').innerHTML = `<label class="sr-only" for="lift-pick">Lift</label><select class="select" id="lift-pick" style="min-width:220px">${state.lifts.map((l) =>
      `<option value="${l.id}" ${l.id === state.selected ? 'selected' : ''}>${name(l)}, grade ${l.grade}</option>`).join('')}</select>`;
    $('lift-pick').onchange = (e) => { state.selected = e.target.value; sessionStorage.setItem('ul:sel', state.selected); state.part = null; loadFull().then(render); };
    const f = state.full; if (!f) { $('sec').innerHTML = '<div class="card">Loading…</div>'; return; }
    const l = f.lift, box = f.box, ride = f.latest_ride;
    const ago = box && box.last_heartbeat ? Math.round((Date.now() - Date.parse(box.last_heartbeat)) / 1000) : null;
    const base = baseMap(ride && ride.busy ? 1 : 0, originOfRide(ride));
    const learning = !!ride && originOfRide(ride) === 'real' && !Object.keys(base).length;
    const fp = ride ? [['Start jerk', 'start_jerk'], ['Stop jolt', 'stop_jolt'], ['Shake', 'shake_rms'], ['Door jolt', 'door_jolt'], ['Top speed', 'top_speed_mps']]
      .map(([label, k]) => ({ label, ratio: ratio(ride[k], base[k]) })) : [];
    const SUBS = [['risk', 'Wear risk', 'layers'], ['forecast', 'Forecast', 'chart'], ['signals', 'Three-way check', 'activity'], ['rides', 'Ride log', 'elevator']];
    $('sec').innerHTML = `
      <div class="grid grid-3 mb24">
        <div class="card" style="text-align:center"><h3 style="justify-content:center">Health</h3>
          ${C.gaugeRing(l.grade, l.drift_ratio)}<div class="mt16">${pill(f.p0 ? 'p0' : box && !box.sensor_online ? 'sensor_offline' : gradeStatus(l))}</div>
          <div class="muted small mt8">${l.days_left != null ? `About ${Math.round(l.days_left)} days to the fix-now line` : 'Within normal, no forecast needed'}</div></div>
        <div class="card"><div class="card-head"><h3>${i('chip')} Pi node</h3>${box ? `<span class="pill ${box.sensor_online ? 'pill-good' : 'pill-act'}">${box.sensor_online ? '● Online' : 'Offline'}</span>` : ''}</div>
          ${box ? `<div class="hw-banner compact ${box.sensor_online ? '' : 'off'}">
              <img src="/assets/visuals/ulift-box-studio.jpg" alt="U-Lift Raspberry Pi 5 edge node">
              <div class="hw-meta"><div><div class="hw-id">${box.id}</div><div class="hw-sub">Raspberry Pi 5 · I²C IMU + Barometer</div></div></div>
            </div>
            <div class="kv"><span>Last check-in</span><b>${ago != null ? `${ago} s ago` : '—'}</b></div>
            <div class="kv"><span>Firmware</span><b>${box.fw ?? '—'}</b></div>
            <div class="kv"><span>Board temperature</span><b>${box.temp_c != null ? box.temp_c + ' °C' : '—'}</b></div>
            <div class="kv"><span>Rides waiting to send</span><b>${box.queue_count ?? 0}</b></div>
            ${!box.sensor_online ? `<div class="card-highlight mt8 small"><b class="ink">${f.rider_rides_24h} rider phones</b> still report, so the lift reads OK.</div>` : ''}`
          : '<p class="muted small">No Pi fitted. Rider phones check this lift.</p>'}</div>
        <div class="card"><div class="card-head"><h3>${i('activity')} Latest ride</h3>${ride ? realSim(ride.simulated) : ''}</div>
          ${ride ? `${learning ? learningNote(ride, f) : C.fingerprintBars(fp)}<div class="muted small">${ride.source === 'box' ? 'From the Pi node' : 'From a rider phone'} at ${new Date(ride.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>` : '<p class="muted small">No rides yet.</p>'}</div>
      </div>
      <div class="subtabs" role="tablist">${SUBS.map(([k, label, ic]) => `<button class="subtab ${state.sub === k ? 'active' : ''}" data-sub="${k}">${i(ic, 'ic ic-sm')} ${label}</button>`).join('')}</div>
      <div id="sub-body"></div>`;
    $('sec').querySelectorAll('[data-sub]').forEach((b) => b.onclick = () => { state.sub = b.dataset.sub; render(); });
    ({ risk: subRisk, forecast: subForecast, signals: subSignals, rides: subRides })[state.sub]();
  }
  function partDetail(r) {
    if (!r) return '';
    return `<div class="card-head"><h3>${i('wrench')} ${r.label}</h3><span class="pill ${riskPill(r.status)}">${r.status === 'no_data' ? 'Not measured' : `${r.score.toFixed(2)}× normal`}</span></div>
      <table class="ul"><tr><th>Signal</th><th style="text-align:right">Against normal</th></tr>${r.detail.map((d) => `<tr><td>${T.metric(d.metric)}</td><td style="text-align:right">${d.ratio != null ? d.ratio.toFixed(2) + '×' : '—'}</td></tr>`).join('')}</table>
      <p class="small mt16">${r.status === 'high' ? 'Inspect and replace this first. Caught now, it is a cheap part.' : r.status === 'no_data' ? 'This Pi does not measure it yet. Rider reports cover it.' : r.status === 'medium' ? 'Check it on the next visit.' : 'Normal. Routine check only.'}</p>`;
  }
  function subRisk() {
    const f = state.full, risks = f.risk_leaderboard;
    if (!state.part || !risks.some((r) => r.part === state.part)) state.part = risks[0].part;
    const floor = f.latest_ride && f.latest_ride.to_floor != null ? f.latest_ride.to_floor : 0;
    $('sub-body').innerHTML = `<div class="grid grid-2">
        <div class="card"><div class="card-head"><div><h3>Wear risk by part</h3><div class="sub">Tap a part to see its signals</div></div></div>
          <div class="elev-wrap"><div class="elev">${T.elevator(f, { part: state.part, floor })}</div><div class="part-list">${T.partList(f, state.part)}</div></div></div>
        <div class="card" id="pin-detail">${partDetail(risks.find((r) => r.part === state.part))}</div></div>`;
    $('sub-body').onclick = (e) => {
      const p = e.target.closest('[data-part]'); if (!p) return;
      state.part = p.dataset.part;
      $('sub-body').querySelectorAll('[data-part]').forEach((x) => x.classList.toggle('sel', x.dataset.part === state.part));
      $('pin-detail').innerHTML = partDetail(risks.find((r) => r.part === state.part));
    };
  }
  function subForecast() {
    const f = state.full;
    $('sub-body').innerHTML = `<div class="card"><div class="card-head"><div><h3>Drift and AI forecast</h3><div class="sub">The worst signal each day, against this lift's own normal</div></div>
        <div class="flex wrap" style="gap:6px"><span class="tag">Drift ${f.lift.drift_ratio.toFixed(2)}×</span>${f.forecast_days_left != null ? `<span class="pill pill-orange">Fix-now in ~${Math.round(f.forecast_days_left)} days</span>` : '<span class="pill pill-good">Within normal</span>'}<span class="tag">${f.trend.reduce((a, p) => a + p.rides, 0)} rides</span></div></div>
      ${C.trend(f.trend, { forecastDays: f.forecast_days_left, width: 920, height: 260 })}</div>`;
  }
  function subSignals() {
    const f = state.full, ride = f.latest_ride || {}, base = baseMap(ride.busy ? 1 : 0, originOfRide(f.latest_ride));
    const row = (label, k) => { const r = ratio(ride[k], base[k]); return `<div class="brow ${r == null ? 'na' : ''}"><span class="bl">${label}</span>
      <span class="bt">${r == null ? '' : `<span class="bf" style="width:${Math.min(r / 2, 1) * 100}%;background:${r >= 1.3 ? 'var(--ul-act)' : 'var(--ul-orange)'}"></span>`}</span><span class="bv">${r == null ? '—' : r.toFixed(2) + '×'}</span></div>`; };
    const sib = state.sibling;
    const src = (ic, title, tone, status, body) => `<div class="card"><div class="card-head"><h3>${i(ic)} ${title}</h3><span class="pill ${tone}">${status}</span></div><p class="small">${body}</p></div>`;
    $('sub-body').innerHTML = `<div class="grid grid-2">
      <div class="card"><div class="card-head"><div><h3>Signals against normal</h3><div class="sub">The line marks 1.0×, this lift's normal</div></div></div>
        <div class="bars">${row('Start jerk', 'start_jerk')}${row('Stop jolt', 'stop_jolt')}${row('Shake', 'shake_rms')}${row('Door jolt', 'door_jolt')}${row('Door open', 'door_open_s')}${row('Door sound', 'door_sound_db')}</div></div>
      <div class="grid" style="gap:20px">
        ${src('chip', 'Pi node', f.box && f.box.sensor_online ? 'pill-good' : 'pill-act', f.box && f.box.sensor_online ? 'Reporting' : 'Silent', 'Always on. Runs the entrapment check even with no signal.')}
        ${src('qr', 'Rider phones', 'pill-orange', `${f.rider_rides_24h} rides in 24 h`, 'Opt-in phones confirm what the Pi feels. Motion summaries only.')}
        ${sib ? src('elevator', `Sibling: ${name(sib.lift)}`, sib.lift.drift_ratio < 1.3 ? 'pill-good' : 'pill-watch', `${sib.lift.drift_ratio.toFixed(2)}×`,
          sib.lift.drift_ratio < 1.3 && f.lift.drift_ratio >= 1.3 ? 'The sibling is normal, so the drift is this lift, not weather or building power.' : 'Both lifts read in the same band.') : ''}
      </div></div>`;
  }
  function subRides() {
    const f = state.full;
    $('sub-body').innerHTML = `<div class="card"><div class="card-head"><h3>Ride log</h3>
      <div class="subtabs" style="margin:0">${['all', 'box', 'rider'].map((k) => `<button class="subtab ${state.rideFilter === k ? 'active' : ''}" data-f="${k}">${k === 'all' ? 'All' : k === 'box' ? 'Pi node' : 'Rider phones'}</button>`).join('')}</div></div>
      <div id="ride-list" class="grid grid-2" style="gap:10px"></div></div>`;
    $('sub-body').querySelectorAll('[data-f]').forEach((b) => b.onclick = () => { state.rideFilter = b.dataset.f; render(); });
    UL.api.get(`/api/lifts/${state.selected}/rides?days=2`).then(({ data }) => {
      const rows = data.filter((r) => state.rideFilter === 'all' || r.source === state.rideFilter).slice(-12).reverse();
      $('ride-list').innerHTML = rows.map((r) => `
        <div class="ride"><div class="rh"><span class="src ${r.source}">${i(r.source === 'box' ? 'chip' : 'qr', 'ic ic-sm')}${r.source === 'box' ? 'Pi node' : 'Rider phone'}</span>
          ${realSim(r.simulated)}<span class="muted small" style="margin-left:auto">${new Date(r.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></div>
          <div class="metrics">${(r.source === 'box'
            ? [['Speed', fmt(r.top_speed_mps, ' m/s')], ['Door jolt', fmt(r.door_jolt)], ['Sound', fmt(r.door_sound_db, ' dB')], ['Board', f.box && f.box.temp_c != null ? f.box.temp_c + ' °C' : '—']]
            : [['Comfort', r.shake_rms != null ? (r.shake_rms < 0.035 ? 'Smooth' : 'Bumpy') : '—'], ['Shake', fmt(r.shake_rms)], ['Trip', fmt(r.trip_s, ' s')], ['Consent', 'Opt-in']])
            .map(([k, v]) => `<div class="m"><div class="k">${k}</div><div class="v">${v}</div></div>`).join('')}</div></div>`).join('')
        || '<p class="muted small">No rides for this filter yet.</p>';
    }).catch(() => {});
  }

  /* ---------- section 3: Repairs ---------- */
  function secRepairs() {
    const wos = state.wos;
    $('sec').innerHTML = wos.length ? `<div class="grid grid-2">${wos.map((w) => {
      const p = w.proof;
      return `<div class="card"><div class="card-head"><div class="flex"><span class="grade-letter md g-${w.lift.grade}">${w.lift.grade}</span>
          <div><b class="ink">${name(w.lift)}</b><div class="small muted">${w.id}, ${w.part || '—'}</div></div></div>${woPill(w.status)}</div>
        ${p && p.before_ratio != null ? C.beforeAfter(p.before_ratio, p.after_ratio ?? p.before_ratio) : '<div class="well small">No proof yet. After the fix, the AI checks the next 40 rides.</div>'}
        <div class="flex wrap mt16" style="gap:8px">
          ${w.status === 'draft' ? `<button class="btn-dark btn-sm" onclick="window.__approve('${w.id}')">${i('check', 'ic ic-sm')} Approve</button>` : ''}
          ${['approved', 'draft'].includes(w.status) ? `<button class="btn-ghost btn-sm" onclick="window.__fakefix('${w.id}', 1)">Demo: fake fix</button>
            <button class="btn-ghost btn-sm" onclick="window.__fakefix('${w.id}', 2)">Demo: real fix</button>` : ''}
          ${w.status === 'fixed' ? `<span class="pill pill-watch">Checked ${p ? p.rides_checked : 0} of 40 rides</span>` : ''}
          ${w.status === 'verified' ? '<span class="pill pill-good">Payment released</span>' : ''}
          ${w.status === 'held' ? '<span class="pill pill-act">Payment held</span>' : ''}
        </div></div>`;
    }).join('')}</div>` : '<div class="card"><p class="muted">No repairs yet. Run demo step 4 to let the AI draft one.</p></div>';
  }
  window.__fakefix = async (id, phase) => { const w = state.wos.find((x) => x.id === id); await UL.api.post('/api/demo/fakefix', { phase, lift_id: w ? w.lift_id : undefined }); loadAll(); };

  /* ---------- section 4: Reports ---------- */
  async function secReports() {
    $('sec').innerHTML = `<div class="grid grid-2"><div class="card"><div class="card-head"><h3>${i('report')} Resident reports</h3></div><div id="reports">Loading…</div></div>
      <div class="card-dark"><h3>${i('calendar')} Weekly summary</h3>
        <p class="small mt8" style="color:#BDBDBD;max-width:46ch">Every Monday at 8 AM, WorkBuddy sends the JMB a spreadsheet and PDF: grades, top risks, downtime, verified repairs and HELP requests.</p>
        <div class="grid grid-3 mt24" style="gap:10px">${[['Lifts', '12'], ['Languages', '3'], ['Sent', 'Mon 08:00']].map(([k, v]) => `<div class="tile" style="background:#1a1a1a"><div class="k" style="color:#999">${k}</div><div class="v" style="color:#fff">${v}</div></div>`).join('')}</div>
        <p class="small mt16" style="color:#FF9C40">${i('bolt', 'ic ic-sm')} Automation on in WorkBuddy</p></div></div>`;
    try {
      const { data } = await UL.api.get('/api/reports');
      $('reports').innerHTML = data.length ? data.map((r) => `<div class="row">${i(r.text.startsWith('HELP') ? 'heart' : 'report')}<div style="flex:1"><div class="small ink">${r.text}</div>
        <div class="muted small">${T.short(r.lift_id)}, ${r.lang.toUpperCase()}, ${new Date(r.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</div></div></div>`).join('')
        : '<p class="muted small">No reports yet. Residents report from the app or the QR passport.</p>';
    } catch {}
  }

  /* ---------- section 5: Residents ---------- */
  async function secResidents() {
    const blocks = {};
    state.lifts.forEach((l) => { blocks[l.block] = (blocks[l.block] || 0) + l.serves_oku; });
    $('sec').innerHTML = `<div class="grid mb24" style="grid-template-columns:repeat(auto-fit,minmax(140px,1fr))">${Object.entries(blocks).map(([b, n]) => `
        <div class="kpi" style="flex-direction:column;align-items:flex-start;gap:4px"><div class="num">${n}</div><div class="lbl">${i('heart', 'ic ic-sm')} Block ${b} elderly/OKU</div></div>`).join('')}</div>
      <div class="grid grid-2"><div class="card"><div class="card-head"><div><h3>${i('lang')} Notices</h3><div class="sub">Sent in English, BM and 中文</div></div></div><div id="notices">Loading…</div></div>
        <div class="card"><div class="card-head"><h3>${i('heart')} HELP requests and reports</h3></div><div id="help">Loading…</div></div></div>`;
    try {
      const n = (await UL.api.get('/api/notices')).data;
      $('notices').innerHTML = n.length ? n.map((x) => `<div class="row" style="align-items:flex-start"><div><div class="small ink">${x.body_en}</div>
        <div class="muted small mt8">${x.body_ms}</div><div class="muted small">${x.body_zh}</div></div></div>`).join('') : '<p class="muted small">No notices yet. Approving a repair sends one.</p>';
      const r = (await UL.api.get('/api/reports')).data;
      $('help').innerHTML = r.length ? r.map((x) => `<div class="row"><div class="small ink" style="flex:1">${x.text}</div>
        <span class="pill ${x.text.startsWith('HELP') ? 'pill-act' : 'pill-neutral'}">${x.text.startsWith('HELP') ? 'HELP' : 'Report'}</span></div>`).join('') : '<p class="muted small">No HELP requests. Residents reply HELP in the block chat for stair or wheelchair help.</p>';
    } catch {}
  }

  /* ---------- section 6: Safety & 5G ---------- */
  function sec5g() {
    const cards = [
      ['/assets/visuals/system-ecosystem.jpg', false, 'Priority over U Mobile 5G', 'Ride summaries of about 1 KB stream from the moving car. Entrapment alerts take a priority slice, so they arrive in seconds.'],
      ['/assets/visuals/elevator-roof-install.jpg', false, 'Listen-only', 'The box never connects to the lift controller or safety circuit. If it fails, the lift works as before. Only the licensed contractor fits it.'],
      ['/assets/visuals/ulift-box-studio.jpg', true, 'Private by design', 'No camera and no recordings. Sound becomes loudness numbers on the Pi. Rider mode is opt-in and sends motion summaries only.']
    ];
    $('sec').innerHTML = `<div class="grid grid-3">${cards.map(([img, dark, t, d]) => `
      <div class="card safety-card">
        <div class="sc-media${dark ? ' dark' : ''}"><img src="${img}" alt="${t}"></div>
        <div class="sc-body"><h3>${t}</h3><p class="small">${d}</p></div>
      </div>`).join('')}</div>`;
  }

  /* ---------- WorkBuddy AI chat ---------- */
  function openChat() { $('chat').classList.add('open'); setTimeout(() => $('chat-text').focus(), 250); }
  $('chat-title').innerHTML = `${i('sparkle', 'ic')} WorkBuddy AI <span class="pill pill-orange">You approve</span>`;
  $('chat-close').onclick = () => $('chat').classList.remove('open');
  $('chat-send').innerHTML = i('send', 'ic ic-sm');
  const CHIPS = [['Which lift needs attention?', 'Which lift needs attention this week, and why?'], ['Why is D1 flagged?', 'Why is SAMPLE-D-L1 flagged? Show evidence.'], ['Approve the next repair', 'Approve the next work order']];
  $('chat-chips').innerHTML = CHIPS.map(([label, q]) => `<button data-q="${q}">${label}</button>`).join('');
  $('chat-chips').querySelectorAll('button').forEach((b) => b.onclick = () => sendChat(b.dataset.q, b.textContent));
  $('chat-form').onsubmit = (e) => { e.preventDefault(); sendChat($('chat-text').value); };
  addMsg('wb', 'Ask which lift needs attention, why, or to book a repair. I draft and explain. A person always approves.');
  function addMsg(cls, text, actions = []) {
    $('chat-body').insertAdjacentHTML('beforeend', `<div class="chat-msg ${cls}"><div class="text">${text}
      ${actions.length ? `<div class="chat-actions">${actions.map((a) =>
        a.type === 'approve_work_order' ? `<button class="btn-dark btn-sm" onclick="window.__approve('${a.id}');">${i('check', 'ic ic-sm')} Approve ${a.id}</button>`
        : `<button class="btn-ghost btn-sm" onclick="window.__show('${a.lift_id}')">${i('chip', 'ic ic-sm')} Show evidence</button>`).join('')}</div>` : ''}</div></div>`);
    $('chat-body').scrollTop = $('chat-body').scrollHeight;
  }
  async function sendChat(q, shown) {
    q = (q || '').trim(); if (!q) return;
    addMsg('me', shown || q); $('chat-text').value = '';
    try { const r = await UL.api.post('/api/chat', { message: q }); addMsg('wb', r.reply, r.actions); }
    catch { addMsg('wb', 'I could not reach the U-Lift cloud. Check the 5G link and ask again.'); }
  }
  window.__show = (id) => { $('chat').classList.remove('open'); window.__sel(id); };
  window.__why = (id) => { openChat(); sendChat(`Why is ${id} flagged? Show evidence.`, `Why is ${T.short(id)} flagged?`); };

  /* ---------- live + P0 timer ---------- */
  function tickP0() { const el = $('p0-t'); if (!el || !state.p0) return;
    const s = Math.floor((Date.now() - Date.parse(state.p0.created_at)) / 1000);
    el.textContent = `Open for ${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }
  setInterval(tickP0, 1000);
  let timer = null;
  const schedule = () => { clearTimeout(timer); timer = setTimeout(loadAll, 400); };
  UL.live.on('p0', (d) => { state.p0 = { ...d, created_at: d.started_at }; schedule(); });
  UL.live.on('p0_resolved', () => { state.p0 = null; schedule(); });
  UL.live.on('ride', (d) => { if (section === 'building') T.pulse($('twin-svg'), d.lift_id); if (section === 'lift' || section === 'building') schedule(); });
  UL.live.on('grade', schedule); UL.live.on('workorder', schedule); UL.live.on('proof', schedule);
  UL.live.on('box_offline', schedule); UL.live.on('tick', schedule);
  UL.live.on('heartbeat', schedule); // a box coming back online shows at once
  document.addEventListener('demo-step', schedule);

  loadAll();
})();
