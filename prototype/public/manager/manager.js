/* U-Lift JMB Dashboard — skyline, KPIs, decisions, chat, hardware-centred lift detail. */
(function () {
  UL.liveUI(document);
  const STATUS_PILL = {
    good: ['pill-good', '✓ Good'], watch: ['pill-watch', '▲ Watch'],
    act_now: ['pill-act', '● Act now'], out_of_service: ['pill-out', '✕ Out'],
    sensor_offline: ['pill-neutral', '⚠ Sensor offline'], p0: ['pill-p0', 'P0']
  };
  const state = { lifts: [], selected: null, compact: false, full: null, p0: null, rideFilter: 'all' };

  const $ = (id) => document.getElementById(id);
  const fmt = (v, unit = '') => (v == null ? '—' : `${Number(v).toFixed(2)}${unit}`);
  const pillFor = (s) => { const p = STATUS_PILL[s] || STATUS_PILL.good; return `<span class="pill ${p[0]}">${p[1]}</span>`; };
  const realSim = (sim) => sim ? '<span class="pill pill-sim">SIMULATED</span>' : '<span class="pill pill-real">REAL</span>';

  /* ---------- KPIs + skyline ---------- */
  async function loadLifts() {
    try {
      const { data, offline } = await UL.api.get('/api/lifts');
      state.lifts = data;
      renderKpis(); renderSkyline();
      if (offline) document.querySelector('[data-offline-banner]').classList.add('show');
    } catch {}
  }

  function renderKpis() {
    const c = { good: 0, watch: 0, act_now: 0, out_of_service: 0 };
    state.lifts.forEach((l) => { c[l.status] = (c[l.status] || 0) + 1; });
    $('k-good').textContent = c.good; $('k-watch').textContent = c.watch;
    $('k-act').textContent = c.act_now; $('k-out').textContent = c.out_of_service;
  }

  function renderSkyline() {
    const blocks = {};
    state.lifts.forEach((l) => { (blocks[l.block] = blocks[l.block] || []).push(l); });
    $('skyline').innerHTML = Object.entries(blocks).map(([block, lifts]) => `
      <div class="card" style="padding:12px">
        <div class="between mb8"><h3 style="font-size:15px">Block ${block}</h3><span class="muted small">${lifts.length} lifts</span></div>
        <div class="grid grid-2" style="gap:8px">
          ${lifts.map((l) => `
            <div class="lift-car ${state.selected === l.id ? 'selected' : ''}" onclick="selectLift('${l.id}')">
              <div class="flex" style="justify-content:space-between">
                <span class="grade-letter g-${l.grade}">${l.grade}</span>
                ${state.compact ? '' : pillFor(l.status)}
              </div>
              <div class="small mt8" style="font-weight:600">${l.name}</div>
              ${state.compact ? '' : `<div class="muted small">drift ${fmt(l.drift_ratio, '×')}</div>`}
            </div>`).join('')}
        </div>
      </div>`).join('');
  }

  window.selectLift = (id) => { state.selected = id; renderSkyline(); loadDetail(); };
  $('compact-toggle').onclick = () => { state.compact = !state.compact; renderSkyline();
    $('compact-toggle').textContent = state.compact ? 'Full view' : 'Compact view'; };

  /* ---------- downtime + decisions ---------- */
  async function loadOverview() {
    try {
      const { data } = await UL.api.get('/api/overview');
      $('downtime').innerHTML = UL.charts.bars(data.downtime_monthly);
    } catch {}
  }

  async function loadDecisions() {
    try {
      const { data } = await UL.api.get('/api/decisions');
      $('decisions').innerHTML = data.length ? data.map((d) => `
        <div class="check-item" style="align-items:flex-start">
          <span class="grade-letter g-${d.grade}" style="width:36px;height:36px;font-size:18px">${d.grade}</span>
          <div>
            <div style="font-weight:700;color:var(--ul-ink)">${d.block} ${d.name}</div>
            <div class="small">${d.finding}${d.likely_part ? ` · ${d.likely_part}` : ''}</div>
            <div class="muted small">${d.days_left != null ? `~${Math.round(d.days_left)} days left · ` : ''}${d.serves_oku} elderly/OKU units</div>
          </div>
          <div class="risk" style="text-align:right">
            ${d.work_order ? `<span class="pill ${woPill(d.work_order.status)}">${d.work_order.status}</span>
              <div class="mt8"><button class="btn-ghost" onclick="approveWO('${d.work_order.id}')">Approve</button>
              <button class="btn-ghost" onclick="askWhy('${d.lift_id}')">why?</button></div>`
            : '<span class="pill pill-neutral">No WO yet</span>'}
          </div>
        </div>`).join('') : '<p class="muted">Nothing pending — all lifts within normal.</p>';
    } catch {}
  }
  const woPill = (s) => ({ draft: 'pill-neutral', approved: 'pill-watch', fixed: 'pill-watch', verified: 'pill-good', held: 'pill-act' })[s] || 'pill-neutral';

  window.approveWO = async (id) => {
    await UL.api.post(`/api/workorders/${id}/approve`, { approved_by: 'JMB (demo)' });
    loadDecisions(); if (state.selected) loadDetail();
  };

  /* ---------- lift detail (hardware-centred) ---------- */
  async function loadDetail() {
    if (!state.selected) return;
    try {
      const { data } = await UL.api.get(`/api/lifts/${state.selected}/full`);
      state.full = data;
      renderDetail();
    } catch {}
  }

  function baselineMap(busy) {
    const m = {};
    (state.full.baselines || []).forEach((b) => { if (b.busy === busy) m[b.metric] = b.normal; });
    // fall back to the other bucket when one is empty
    (state.full.baselines || []).forEach((b) => { if (!(b.metric in m)) m[b.metric] = b.normal; });
    return m;
  }

  function renderDetail() {
    const f = state.full; const l = f.lift;
    const ride = f.latest_ride;
    const base = baselineMap(ride && ride.busy ? 1 : 0);
    const fp = ride ? [
      { label: 'Start jerk', ratio: ratio(ride.start_jerk, base.start_jerk) },
      { label: 'Stop jolt', ratio: ratio(ride.stop_jolt, base.stop_jolt) },
      { label: 'Shake (RMS)', ratio: ratio(ride.shake_rms, base.shake_rms) },
      { label: 'Door jolt', ratio: ratio(ride.door_jolt, base.door_jolt) },
      { label: 'Top speed', ratio: ratio(ride.top_speed_mps, base.top_speed_mps) }
    ] : [];
    const boxAgo = f.box && f.box.last_heartbeat ? Math.round((Date.now() - Date.parse(f.box.last_heartbeat)) / 1000) : null;

    $('detail').innerHTML = `
      <div class="between mb8"><h2>${l.block} ${l.name} · <span class="grade-letter g-${l.grade}">${l.grade}</span></h2>
        ${pillFor(l.status)}</div>
      ${f.p0 ? `<div class="p0-banner show"><span class="pill pill-p0">P0</span>
        <span class="t">Possible entrapment — stopped ${floorsText(f.p0)} · started ${new Date(f.p0.created_at).toLocaleTimeString()}</span></div>` : ''}
      <div class="grid grid-3 mb16">
        <div class="card">
          <h3>Pi Box Heartbeat</h3>
          ${f.box ? `
            <div class="flex"><span class="pill ${f.box.sensor_online ? 'pill-good' : 'pill-act'}">${f.box.sensor_online ? '● Online' : '✕ Sensor offline'}</span></div>
            <div class="small mt8">Last heard ${boxAgo != null ? `${boxAgo} s ago` : '—'}</div>
            <div class="muted small">Queue ${f.box.queue_count ?? '—'} rides · Pi 5 fw ${f.box.fw ?? '—'} · ${f.box.temp_c != null ? f.box.temp_c + ' °C' : 'temp —'}</div>
            ${!f.box.sensor_online ? `<div class="muted small mt8">Lift OK per ${f.rider_rides_24h} rider rides (24 h)</div>` : ''}`
          : '<p class="muted">No box fitted — rider phones only.</p>'}
        </div>
        <div class="card">
          <div class="between mb8"><h3>Latest ride fingerprint</h3>${ride ? realSim(ride.simulated) : ''}</div>
          ${ride ? `${UL.charts.fingerprintBars(fp)}
            <div class="muted small">${ride.source === 'box' ? 'Roof Pi sensor box' : 'Resident phone / QR'} · ${new Date(ride.time).toLocaleTimeString()} · 1.0× = normal</div>`
          : '<p class="muted">No rides yet.</p>'}
        </div>
        <div class="card">
          <h3>Inspection priority</h3>
          <div class="flex" style="align-items:flex-start;gap:14px">
            ${UL.charts.liftDiagram(f.risk_leaderboard)}
            <div style="flex:1">${f.risk_leaderboard.map((r, i) => `
              <div class="small mb8"><b>${i + 1}. ${r.label}</b><br>
                <span class="pill ${riskPill(r.status)}" style="font-size:11px">${r.status === 'no_data' ? '— no data' : `${r.score.toFixed(2)}× ${r.status}`}</span></div>`).join('')}</div>
          </div>
        </div>
      </div>
      <div class="grid grid-2 mb16">
        <div class="card">
          <h3>Drift trend & AI forecast</h3>
          ${UL.charts.trend(f.trend, { forecastDays: f.forecast_days_left, simulated: true })}
          <div class="muted small">Daily worst-metric drift vs this lift's own normal. Forecast reaches the fix-now line in ${f.forecast_days_left != null ? `~${Math.round(f.forecast_days_left)} days` : '—'}.</div>
        </div>
        <div class="card">
          <div class="between mb8"><h3>Live rides</h3>
            <div class="tabs" style="margin:0">
              ${['all', 'box', 'rider'].map((k) => `<button class="tab ${state.rideFilter === k ? 'active' : ''}" onclick="setRideFilter('${k}')">${k === 'all' ? 'All' : k === 'box' ? 'Pi box' : 'Rider QR'}</button>`).join('')}
            </div>
          </div>
          <div id="rides-table"></div>
        </div>
      </div>`;
    loadRides();
  }

  const ratio = (v, base) => (v == null || !base ? null : v / base);
  const floorsText = (p0) => p0.between_floors ? `between floors ${JSON.parse(p0.between_floors).join(' and ')}` : 'between floors';
  const riskPill = (s) => ({ high: 'pill-act', medium: 'pill-watch', low: 'pill-good', no_data: 'pill-neutral' })[s];

  window.setRideFilter = (k) => { state.rideFilter = k; renderDetail(); };

  async function loadRides() {
    try {
      const { data } = await UL.api.get(`/api/lifts/${state.selected}/rides?days=2`);
      const rows = data
        .filter((r) => state.rideFilter === 'all' || r.source === state.rideFilter)
        .slice(-14).reverse();
      $('rides-table').innerHTML = `<table class="ul">
        <tr><th>Time</th><th>Src</th><th></th><th>Trip</th><th>Speed</th><th>Start</th><th>Stop</th><th>Shake</th><th>Dr open</th><th>Dr jolt</th><th>Sound</th></tr>
        ${rows.map((r) => `<tr>
          <td class="mono">${new Date(r.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</td>
          <td><span class="tag ${r.source === 'box' ? 'ink' : ''}">${r.source === 'box' ? 'Pi box' : 'Rider'}</span></td>
          <td>${r.simulated ? '<span class="tag">SIM</span>' : '<span class="tag orange">REAL</span>'}</td>
          <td>${fmt(r.trip_s, 's')}</td><td>${fmt(r.top_speed_mps, 'm/s')}</td>
          <td>${fmt(r.start_jerk)}</td><td>${fmt(r.stop_jolt)}</td><td>${fmt(r.shake_rms)}</td>
          <td>${fmt(r.door_open_s, 's')}</td><td>${fmt(r.door_jolt)}</td><td>${fmt(r.door_sound_db, 'dB')}</td>
        </tr>`).join('')}</table>
        <div class="muted small mt8">— = not measured (MVP box has no door timing / sound data)</div>`;
    } catch {}
  }

  /* ---------- P0 banner ---------- */
  let p0Timer = null;
  function showP0(d) {
    state.p0 = { ...d, started_at: d.started_at || new Date().toISOString() };
    $('p0-banner').classList.add('show');
    $('p0-text').textContent = `Possible entrapment — ${d.lift_id} ${d.between_floors ? `between floors ${d.between_floors.join(' and ')}` : ''}`;
    clearInterval(p0Timer);
    p0Timer = setInterval(() => {
      const s = Math.floor((Date.now() - Date.parse(state.p0.started_at)) / 1000);
      $('p0-timer').textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    }, 1000);
  }
  function hideP0() { $('p0-banner').classList.remove('show'); clearInterval(p0Timer); }

  /* ---------- WorkBuddy chat ---------- */
  const chatEl = $('chat');
  $('chat-toggle').onclick = () => chatEl.classList.add('open');
  $('chat-close').onclick = () => chatEl.classList.remove('open');
  window.askWhy = (liftId) => {
    chatEl.classList.add('open');
    $('chat-text').value = `Why does ${liftId} need attention? Show evidence.`;
    sendChat();
  };
  window.sendChat = async () => {
    const inp = $('chat-text'); const q = inp.value.trim(); if (!q) return;
    addMsg('me', 'You', q); inp.value = '';
    try {
      const r = await UL.api.post('/api/chat', { message: q });
      addMsg('wb', 'WorkBuddy (demo stub)', r.reply, r.actions);
    } catch (e) { addMsg('wb', 'WorkBuddy', 'Server unreachable — try again.'); }
  };
  function addMsg(cls, who, text, actions = []) {
    $('chat-body').insertAdjacentHTML('beforeend', `
      <div class="chat-msg ${cls}"><div class="who">${who}</div><div class="text">${text}</div>
      ${actions.length ? `<div class="chat-actions">${actions.map((a) =>
        a.type === 'approve_work_order'
          ? `<button class="btn-secondary" onclick="approveWO('${a.id}')">Approve ${a.id}</button>`
          : a.type === 'show_lift'
          ? `<button class="btn-ghost" onclick="selectLift('${a.lift_id}')">Show lift</button>`
          : `<button class="btn-ghost" onclick="selectLift('${a.lift_id}')">Draft for ${a.lift_id}</button>`).join('')}</div>` : ''}</div>`);
    $('chat-body').scrollTop = $('chat-body').scrollHeight;
  }

  /* ---------- live wiring ---------- */
  UL.live.on('ride', (d) => { if (d.lift_id === state.selected) { loadDetail(); } loadLifts(); });
  UL.live.on('grade', () => { loadLifts(); loadDecisions(); if (state.selected) loadDetail(); });
  UL.live.on('p0', showP0);
  UL.live.on('p0_resolved', hideP0);
  UL.live.on('box_offline', () => { loadLifts(); if (state.selected) loadDetail(); });
  UL.live.on('workorder', () => loadDecisions());
  UL.live.on('tick', () => { loadLifts(); loadDecisions(); if (state.selected) loadDetail(); });
  document.addEventListener('demo-step', () => { loadLifts(); loadDecisions(); if (state.selected) loadDetail(); });

  loadLifts(); loadOverview(); loadDecisions();
})();
