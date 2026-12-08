/* U-Lift Technician Workbench — jobs, sensor signals, AI plan, repair proof, P0 overlay. */
(function () {
  UL.liveUI(document);
  const $ = (id) => document.getElementById(id);
  const fmt = (v, u = '') => (v == null ? '—' : `${Number(v).toFixed(2)}${u}`);
  const state = { tab: 'jobs', wos: [], selectedWo: null, full: null, sibling: null, checked: {}, p0: null };

  const woPill = (s) => ({ draft: 'pill-neutral', approved: 'pill-watch', fixed: 'pill-watch', verified: 'pill-good', held: 'pill-act' })[s] || 'pill-neutral';
  const riskPill = (s) => ({ high: 'pill-act', medium: 'pill-watch', low: 'pill-good', no_data: 'pill-neutral' })[s];
  const realSim = (sim) => sim ? '<span class="pill pill-sim">SIMULATED</span>' : '<span class="pill pill-real">REAL</span>';
  const floorsText = (b) => Array.isArray(b) ? `between floors ${b.join(' and ')}` : 'between floors';

  /* ---------- tabs ---------- */
  $('tabs').addEventListener('click', (e) => {
    const b = e.target.closest('.tab'); if (!b) return;
    state.tab = b.dataset.tab;
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t === b));
    render();
  });

  /* ---------- data ---------- */
  async function loadWos() {
    try {
      const { data } = await UL.api.get('/api/workorders');
      state.wos = data.filter((w) => ['draft', 'approved', 'fixed', 'held'].includes(w.status));
      if (!state.selectedWo && state.wos.length) state.selectedWo = state.wos[0].id;
    } catch {}
  }

  async function loadFull(liftId) {
    try {
      const { data } = await UL.api.get(`/api/lifts/${liftId}/full`);
      state.full = data;
      const sib = data.lift.sibling_id;
      if (sib) {
        try { state.sibling = (await UL.api.get(`/api/lifts/${sib}/full`)).data; } catch { state.sibling = null; }
      }
    } catch {}
  }

  const activeLiftId = () => {
    const wo = state.wos.find((w) => w.id === state.selectedWo) || state.wos[0];
    return wo ? wo.lift_id : 'SAMPLE-B-L2';
  };

  /* ---------- render dispatch ---------- */
  async function render() {
    await loadWos();
    await loadFull(activeLiftId());
    ({ jobs: renderJobs, signals: renderSignals, plan: renderPlan, proof: renderProof })[state.tab]();
  }

  function baselineMap(busy) {
    const m = {};
    (state.full.baselines || []).forEach((b) => { if (b.busy === busy) m[b.metric] = b.normal; });
    (state.full.baselines || []).forEach((b) => { if (!(b.metric in m)) m[b.metric] = b.normal; });
    return m;
  }
  const ratio = (v, base) => (v == null || !base ? null : v / base);

  function boxCard() {
    const f = state.full; if (!f) return '';
    const ago = f.box && f.box.last_heartbeat ? Math.round((Date.now() - Date.parse(f.box.last_heartbeat)) / 1000) : null;
    return `<div class="card">
      <h3>Pi Box Heartbeat</h3>
      ${f.box ? `<div class="flex"><span class="pill ${f.box.sensor_online ? 'pill-good' : 'pill-act'}">${f.box.sensor_online ? '● Online' : '✕ Sensor offline'}</span>
        <span class="muted small">last heard ${ago != null ? ago + ' s ago' : '—'}</span></div>
        <div class="muted small mt8">Queue ${f.box.queue_count ?? '—'} · fw ${f.box.fw ?? '—'} · ${f.box.temp_c != null ? f.box.temp_c + ' °C' : 'temp —'}</div>`
      : '<p class="muted">No box fitted.</p>'}</div>`;
  }

  function diagramCard() {
    const f = state.full;
    return `<div class="card">
      <h3>Mechanical inspection priority</h3>
      <div class="flex" style="align-items:flex-start;gap:14px">
        ${UL.charts.liftDiagram(f.risk_leaderboard)}
        <div style="flex:1">${f.risk_leaderboard.map((r, i) => `
          <div class="small mb8"><b>${i + 1}. ${r.label}</b><br>
            <span class="pill ${riskPill(r.status)}" style="font-size:11px">${r.status === 'no_data' ? '— no data' : `${r.score.toFixed(2)}× ${r.status}`}</span>
            ${r.detail.filter((d) => d.ratio == null).length ? '<span class="muted" style="font-size:11px"> (some sensors —)</span>' : ''}</div>`).join('')}</div>
      </div></div>`;
  }

  function fingerprintCard() {
    const f = state.full; const ride = f.latest_ride;
    if (!ride) return '<div class="card"><h3>Latest ride fingerprint</h3><p class="muted">No rides yet.</p></div>';
    const base = baselineMap(ride.busy ? 1 : 0);
    const fp = [
      { label: 'Start jerk', ratio: ratio(ride.start_jerk, base.start_jerk) },
      { label: 'Stop jolt', ratio: ratio(ride.stop_jolt, base.stop_jolt) },
      { label: 'Shake (RMS)', ratio: ratio(ride.shake_rms, base.shake_rms) },
      { label: 'Door jolt', ratio: ratio(ride.door_jolt, base.door_jolt) },
      { label: 'Top speed', ratio: ratio(ride.top_speed_mps, base.top_speed_mps) }
    ];
    return `<div class="card">
      <div class="between mb8"><h3>Latest ride fingerprint</h3>${realSim(ride.simulated)}</div>
      ${UL.charts.fingerprintBars(fp)}
      <div class="muted small">${ride.source === 'box' ? 'Roof Pi sensor box' : 'Resident phone / QR'} · ${new Date(ride.time).toLocaleTimeString()} · grey line = 1.0× normal</div></div>`;
  }

  /* ---------- tab 1: jobs ---------- */
  function renderJobs() {
    $('tab-body').innerHTML = `
      ${state.wos.length ? state.wos.map((w) => `
        <div class="check-item ${state.selectedWo === w.id ? 'selected' : ''}" style="cursor:pointer" onclick="pickWo('${w.id}')">
          <span class="pill ${woPill(w.status)}">${w.status}</span>
          <div><div style="font-weight:700;color:var(--ul-ink)">${w.id} · ${w.lift.block} ${w.lift.name}</div>
            <div class="small">${w.part || 'TBD'} · ${w.slot || ''}</div></div>
          <div class="risk">
            ${w.status === 'draft' ? `<button class="btn-secondary" onclick="event.stopPropagation();approveWo('${w.id}')">Approve work order</button>` : ''}
            ${w.status === 'approved' || w.status === 'fixed' ? `<button class="btn-ghost" onclick="event.stopPropagation();markFixed('${w.id}')">Mark fixed</button>` : ''}
          </div>
        </div>`).join('') : '<div class="card"><p class="muted">No open jobs. Run demo step 4 (wear) to draft one.</p></div>'}
      <div class="grid grid-2 mt16">
        ${diagramCard()}
        ${boxCard()}
      </div>`;
  }
  window.pickWo = (id) => { state.selectedWo = id; render(); };
  window.approveWo = async (id) => { await UL.api.post(`/api/workorders/${id}/approve`, { approved_by: 'Technician (demo)' }); render(); };
  window.markFixed = async (id) => { await UL.api.post(`/api/workorders/${id}/fixed`); render(); };

  /* ---------- tab 2: sensor signals ---------- */
  function renderSignals() {
    const f = state.full; const ride = f.latest_ride || {};
    const sibDrift = state.sibling ? state.sibling.lift.drift_ratio : null;
    $('tab-body').innerHTML = `
      <div class="grid grid-2 mb16">
        ${fingerprintCard()}
        <div class="card">
          <h3>Signal breakdown</h3>
          <table class="ul">
            <tr><th>Group</th><th>Metric</th><th>Latest</th><th>Normal</th></tr>
            ${rows('Motion', [['Start jerk', 'start_jerk'], ['Stop jolt', 'stop_jolt'], ['Shake (RMS)', 'shake_rms']], ride)}
            ${rows('Barometer', [['Trip time', 'trip_s', 's'], ['Top speed', 'top_speed_mps', 'm/s']], ride)}
            ${rows('Door', [['Open time', 'door_open_s', 's'], ['Close time', 'door_close_s', 's'], ['Door jolt', 'door_jolt'], ['Sound', 'door_sound_db', 'dB']], ride)}
          </table>
          <div class="muted small mt8">— = not measured on the MVP box (door timing, sound).</div>
          <div class="divider"></div>
          <h3>Sibling cross-check</h3>
          ${sibDrift != null ? `<p class="small">Sibling ${state.sibling.lift.block} ${state.sibling.lift.name}: <b>${sibDrift.toFixed(2)}×</b>
            ${sibDrift < 1.3 && f.lift.drift_ratio >= 1.3 ? ' — drift is lift-specific ✓ (rules out weather/power)' : ' — both within normal'}</p>`
          : '<p class="muted small">No sibling lift.</p>'}
        </div>
      </div>
      <div class="card">
        <div class="between mb8"><h3>Live rides — Pi box vs rider QR</h3>
          <span class="muted small">${f.rider_rides_24h} rider rides in 24 h</span></div>
        <div id="tech-rides"></div>
      </div>`;
    loadRidesPanel();

    function rows(group, defs, ride) {
      const base = baselineMap(ride.busy ? 1 : 0);
      return defs.map(([label, key, u]) => `
        <tr><td><span class="tag">${group}</span></td><td>${label}</td>
          <td>${fmt(ride[key], u || '')}</td><td class="muted">${base[key] != null ? fmt(base[key], u || '') : '—'}</td></tr>`).join('');
    }
  }

  async function loadRidesPanel() {
    try {
      const { data } = await UL.api.get(`/api/lifts/${activeLiftId()}/rides?days=2`);
      const rows = data.slice(-12).reverse();
      $('tech-rides').innerHTML = `<table class="ul">
        <tr><th>Time</th><th>Source</th><th></th><th>Trip</th><th>Shake</th><th>Start</th><th>Stop</th><th>Door jolt</th><th>Sound</th></tr>
        ${rows.map((r) => `<tr>
          <td class="mono">${new Date(r.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</td>
          <td><span class="tag ${r.source === 'box' ? 'ink' : ''}">${r.source === 'box' ? 'Pi box' : 'Rider QR'}</span></td>
          <td>${r.simulated ? '<span class="tag">SIM</span>' : '<span class="tag orange">REAL</span>'}</td>
          <td>${fmt(r.trip_s, 's')}</td><td>${fmt(r.shake_rms)}</td><td>${fmt(r.start_jerk)}</td><td>${fmt(r.stop_jolt)}</td>
          <td>${fmt(r.door_jolt)}</td><td>${fmt(r.door_sound_db, 'dB')}</td></tr>`).join('')}</table>`;
    } catch {}
  }

  /* ---------- tab 3: AI plan ---------- */
  function renderPlan() {
    const f = state.full;
    const wo = state.wos.find((w) => w.id === state.selectedWo);
    const topPart = f.risk_leaderboard[0];
    const spareMap = {
      door_rollers_track: 'Door hanger rollers (2×) + track cleaner',
      brake: 'Brake pads / brake switch kit',
      door_locks: 'Door contact set + safety edge',
      guide_shoes: 'Guide shoe liners',
      levelling_drive: 'Drive belt inspection kit'
    };
    $('tab-body').innerHTML = `
      <div class="grid grid-2 mb16">
        <div class="card">
          <h3>Wear forecast</h3>
          ${UL.charts.trend(f.trend, { forecastDays: f.forecast_days_left, simulated: true })}
          <div class="muted small">Fix-now line reached in ${f.forecast_days_left != null ? `~${Math.round(f.forecast_days_left)} days` : '—'}.</div>
        </div>
        <div class="card">
          <h3>Check & repair checklist <span class="muted small">(ranked by risk)</span></h3>
          ${f.risk_leaderboard.map((r, i) => r.status === 'no_data' ? '' : `
            <label class="check-item">
              <input type="checkbox" ${state.checked[r.part] ? 'checked' : ''} onchange="toggleCheck('${r.part}')">
              <div><b>${i + 1}. ${r.label}</b><div class="muted small">signals: ${r.detail.map((d) => `${d.metric} ${d.ratio != null ? d.ratio.toFixed(2) + '×' : '—'}`).join(', ')}</div></div>
              <span class="pill ${riskPill(r.status)} risk">${r.score != null ? r.score.toFixed(2) + '×' : '—'}</span>
            </label>`).join('')}
        </div>
      </div>
      <div class="grid grid-2">
        <div class="card-highlight">
          <h3>Recommended spare part</h3>
          <p style="font-size:17px;font-weight:700;color:var(--ul-ink)">${spareMap[topPart.part] || topPart.label}</p>
          <p class="muted small">Top risk: ${topPart.label} at ${topPart.score != null ? topPart.score.toFixed(2) + '× normal' : '—'}. Caught early it's a cheap part.</p>
        </div>
        <div class="card">
          <h3>Best repair slot</h3>
          <p style="font-size:17px;font-weight:700;color:var(--ul-ink)">${wo && wo.slot ? wo.slot : 'Thu 2–4 AM (quietest)'}</p>
          <p class="muted small">Rides dip lowest overnight — least disruption to residents.</p>
          <div class="divider"></div>
          <h3>Test repair verification (demo)</h3>
          <div class="flex" style="flex-wrap:wrap">
            <button class="btn-secondary" onclick="demoFix(1)">Fake fix → should be Held</button>
            <button class="btn-secondary" onclick="demoFix(2)">Real fix → should verify</button>
          </div>
          <div class="small mt8" id="demo-fix-status"></div>
        </div>
      </div>`;
  }
  window.toggleCheck = (part) => { state.checked[part] = !state.checked[part]; };
  window.demoFix = async (phase) => {
    const el = $('demo-fix-status');
    try {
      const r = await UL.api.post('/api/demo/fakefix', { phase });
      el.innerHTML = phase === 1 ? `<span class="pill pill-act">Held — readings still high</span>` : `<span class="pill pill-good">✓ Verified — payment released</span>`;
    } catch (e) { el.textContent = 'Error: ' + e.message; }
  };

  /* ---------- tab 4: repair proof ---------- */
  async function renderProof() {
    const wo = state.wos.find((w) => w.id === state.selectedWo) || state.wos[0];
    let proof = null;
    if (wo) { try { proof = (await UL.api.get(`/api/workorders/${wo.id}/proof`)).data; } catch {} }
    const verifiedProof = (state.full.proofs || []).find((p) => p.result === 'verified');
    const p = proof || verifiedProof;
    $('tab-body').innerHTML = `
      <div class="grid grid-2">
        <div class="card">
          <h3>Repair proof ${wo ? `· ${wo.id}` : ''}</h3>
          ${p && p.before_ratio != null ? `${UL.charts.beforeAfter(p.before_ratio, p.after_ratio ?? p.before_ratio)}
            <div class="flex mt8">
              ${p.result === 'verified' ? '<span class="pill pill-good">✓ Verified — back to normal</span>'
                : p.result === 'held' ? '<span class="pill pill-act">Held — readings still high</span>'
                : '<span class="pill pill-watch">Checking… collecting post-fix rides</span>'}
            </div>
            <div class="muted small mt8">${p.rides_checked} rides checked${p.result === 'held' ? ' — sign-off withheld until readings return below 1.15×' : ''}</div>`
          : '<p class="muted">No proof yet. Mark a job fixed, then the AI watches the next ~40 rides.</p>'}
        </div>
        <div class="card">
          <h3>JMB payment</h3>
          <p style="font-size:20px;font-weight:800;color:${p && p.result === 'verified' ? 'var(--ul-good-text)' : p && p.result === 'held' ? 'var(--ul-act-text)' : 'var(--ul-ink)'}">
            ${p ? (p.result === 'verified' ? 'Released' : p.result === 'held' ? 'Held' : 'Pending') : '—'}</p>
          <p class="muted small">Payment releases only when readings prove the repair worked. That is the whole point of U-Lift.</p>
          <div class="divider"></div>
          <div class="small">Work order status: ${wo ? `<span class="pill ${woPill(wo.status)}">${wo.status}</span>` : '—'}</div>
        </div>
      </div>`;
  }

  /* ---------- P0 overlay ---------- */
  let p0Timer = null;
  function showP0(d) {
    state.p0 = { ...d, started_at: d.started_at || new Date().toISOString() };
    $('p0-overlay').classList.add('show');
    $('p0-lift').textContent = d.lift_id;
    $('p0-floors').textContent = floorsText(d.between_floors);
    $('p0-power').textContent = d.car_power || 'unknown';
    $('p0-phones').textContent = d.phones_in_car != null ? `${d.phones_in_car}${d.has_oku ? ' (elderly/OKU present)' : ''}` : 'unknown';
    $('p0-alarm').textContent = d.own_alarm ? 'pressed' : 'not pressed';
    const SOS_LABELS = { trapped: 'Trapped inside', stop_drop: 'Sudden stop / drop', power: 'Power out', medical: 'Medical / wheelchair urgent' };
    $('p0-note').textContent = d.reason === 'sos'
      ? `Resident SOS via Lift Passport QR — ${SOS_LABELS[d.sos_type] || 'emergency'}`
      : d.reason === 'test' ? 'TEST button (demo)' : 'Box edge check — no one pressed the alarm';
    $('p0-chip').innerHTML = '<span class="pill pill-p0">P0 ACTIVE</span>';
    clearInterval(p0Timer);
    p0Timer = setInterval(() => {
      const s = Math.floor((Date.now() - Date.parse(state.p0.started_at)) / 1000);
      $('p0-timer').textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    }, 1000);
  }
  function hideP0() {
    $('p0-overlay').classList.remove('show');
    $('p0-chip').innerHTML = '';
    clearInterval(p0Timer);
  }
  window.talkToCar = () => alert('Pilot feature — two-way voice over 5G. The car hears: "Help is on the way. Please stay calm."');
  window.onMyWay = async () => {
    if (state.p0 && state.p0.alert_id) {
      await UL.api.post(`/api/alerts/p0/${state.p0.alert_id}/enroute`).catch(() => {});
      $('p0-note').textContent = 'En route — residents watching the SOS have been notified live.';
    } else alert('Status shared with JMB dashboard: technician en route.');
  };
  window.clearP0 = async () => {
    if (state.p0 && state.p0.alert_id) await UL.api.post(`/api/alerts/p0/${state.p0.alert_id}/resolve`);
    hideP0();
    render(); // Pi screen + ESP32 light turn green again (grade-based status returns)
  };

  /* ---------- live wiring ---------- */
  UL.live.on('p0', showP0);
  document.addEventListener('p0-open', (e) => showP0(e.detail));
  UL.live.on('p0_resolved', hideP0);
  UL.live.on('ride', () => { if (state.tab === 'signals') render(); });
  UL.live.on('grade', render);
  UL.live.on('workorder', render);
  UL.live.on('proof', () => { if (state.tab === 'proof') render(); });
  UL.live.on('box_offline', () => { if (state.tab === 'jobs') render(); });
  UL.live.on('tick', () => { if (state.tab === 'jobs' || state.tab === 'signals') render(); });
  document.addEventListener('demo-step', render);

  render();
})();
