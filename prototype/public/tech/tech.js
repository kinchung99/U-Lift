/* U-Lift Technician field app — dark sidebar (bottom tabs on phones), job/lift switcher, 5 views. */
UL.tech = (function () {
  UL.navUI();
  const i = (n, c = 'ic') => UL.icon(n, c);
  const $ = (id) => document.getElementById(id);
  const fmt = (v, u = '') => (v == null ? '—' : `${Number(v).toFixed(2)}${u}`);
  const C = UL.charts;
  const state = { wos: [], lifts: [], full: null, sibling: null, lift: 'SAMPLE-B-L2', view: 'jobs', checked: {}, p0: null };

  const woPill = (s) => ({ draft: 'pill-neutral', approved: 'pill-orange', fixed: 'pill-watch', verified: 'pill-good', held: 'pill-act' })[s] || 'pill-neutral';
  const riskPill = (s) => ({ high: 'pill-act', medium: 'pill-watch', low: 'pill-good', no_data: 'pill-neutral' })[s];
  const SPARE = { door_rollers_track: 'Door hanger rollers (2×) + track cleaner', brake: 'Brake pads / brake switch kit', door_locks: 'Door contact set + safety edge', guide_shoes: 'Guide shoe liners', levelling_drive: 'Drive belt inspection kit' };
  const VIEWS = [['jobs', 'Jobs & Hardware', 'wrench'], ['signals', 'Sensor Signals', 'activity'], ['plan', 'AI Repair Plan', 'chart'], ['proof', 'Repair Proof', 'check'], ['rescue', 'P0 Rescue', 'sos']];

  /* ---------- shell ---------- */
  function sidebar() {
    const open = state.wos.filter((w) => ['draft', 'approved', 'fixed'].includes(w.status)).length;
    $('sidebar').innerHTML = `<div class="slabel">Technician</div>` + VIEWS.map(([k, l, ic]) =>
      `<button class="sitem ${state.view === k ? 'active' : ''}" data-v="${k}">${i(ic)}<span>${l}</span>${k === 'jobs' && open ? `<span class="scount">${open}</span>` : ''}${k === 'rescue' && state.p0 ? '<span class="scount">!</span>' : ''}</button>`).join('');
    $('sidebar').querySelectorAll('[data-v]').forEach((b) => b.onclick = () => { state.view = b.dataset.v; render(); });
  }
  function render() {
    sidebar();
    const heads = { jobs: 'Field job cards with live hardware', signals: 'What the box feels on every ride', plan: 'What to fix first, with what, and when', proof: 'Proof before payment', rescue: 'Emergency rescue protocol' };
    $('content').innerHTML = `
      <div class="content-head"><div><h1>${VIEWS.find((v) => v[0] === state.view)[1]}</h1><div class="sub">${heads[state.view]}</div></div>
        <div class="flex" style="flex-wrap:wrap" id="switcher"></div></div><div id="view"></div>`;
    const lifts = state.wos.length ? [...new Set(state.wos.map((w) => w.lift_id))].map((id) => state.lifts.find((l) => l.id === id)).filter(Boolean) : state.lifts.filter((l) => ['C', 'D'].includes(l.grade));
    const list = lifts.length ? lifts : state.lifts.slice(0, 4);
    $('switcher').innerHTML = list.map((l) => `<button class="tab ${l.id === state.lift ? 'active' : ''}" data-l="${l.id}"><span class="grade-letter g-${l.grade}" style="width:22px;height:22px;font-size:11px;border-radius:6px">${l.grade}</span>${l.block}${l.name.replace('Lift ', '')}</button>`).join('');
    $('switcher').querySelectorAll('[data-l]').forEach((b) => b.onclick = () => { state.lift = b.dataset.l; load().then(render); });
    ({ jobs: vJobs, signals: vSignals, plan: vPlan, proof: vProof, rescue: vRescue })[state.view]();
  }
  async function load() {
    try {
      state.wos = (await UL.api.get('/api/workorders')).data;
      state.lifts = (await UL.api.get('/api/lifts')).data;
      if (state.wos.length && !state.wos.some((w) => w.lift_id === state.lift)) state.lift = state.wos[0].lift_id;
      state.full = (await UL.api.get(`/api/lifts/${state.lift}/full`)).data;
      const sib = state.full.lift.sibling_id;
      state.sibling = sib ? (await UL.api.get(`/api/lifts/${sib}/full`)).data : null;
      // If a P0 is open but we missed the WebSocket event (page opened after
      // the alert, or the socket dropped), restore it from the API so the
      // "Clear P0" button works. Look for it on the focused lift first, then
      // on every other lift — an open P0 may belong to any lift in the block.
      if (!state.p0) {
        let p0 = state.full.p0;
        if (!p0) {
          const others = state.lifts.filter((l) => l.id !== state.lift);
          for (const l of others) {
            const f = (await UL.api.get(`/api/lifts/${l.id}/full`)).data;
            if (f.p0) { p0 = f.p0; break; }
          }
        }
        if (p0) showP0({
          alert_id: p0.id,
          lift_id: p0.lift_id,
          reason: p0.reason,
          between_floors: p0.between_floors ? JSON.parse(p0.between_floors) : null,
          car_power: p0.car_power,
          phones_in_car: p0.phones_in_car,
          own_alarm: !!p0.own_alarm,
          sos_type: p0.sos_type,
          has_oku: !!p0.has_oku,
          started_at: p0.created_at
        });
      }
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
  const wo = () => state.wos.find((w) => w.lift_id === state.lift && ['draft', 'approved', 'fixed', 'held'].includes(w.status)) || state.wos.find((w) => w.lift_id === state.lift);

  function heartbeatCard() {
    const b = state.full.box, ago = b && b.last_heartbeat ? Math.round((Date.now() - Date.parse(b.last_heartbeat)) / 1000) : null;
    return `<div class="card"><h3>${i('chip')} Pi Box Heartbeat</h3>
      ${b ? `<div class="flex mb8"><span class="pill ${b.sensor_online ? 'pill-good' : 'pill-act'}">${b.sensor_online ? '● Online' : '✕ Sensor offline'}</span><span class="small muted">last heard ${ago != null ? ago + ' s ago' : '—'}</span></div>
        <div class="grid grid-2" style="gap:8px"><div class="tile"><div class="k">Queue</div><div class="v">${b.queue_count ?? '—'}</div></div>
        <div class="tile"><div class="k">Firmware</div><div class="v">${b.fw ?? '—'}</div></div>
        <div class="tile"><div class="k">Temp</div><div class="v">${b.temp_c != null ? b.temp_c + ' °C' : '—'}</div></div>
        <div class="tile"><div class="k">State</div><div class="v">${b.state ?? '—'}</div></div></div>` : '<p class="muted small">No box fitted.</p>'}</div>`;
  }
  function diagramCard() {
    const f = state.full;
    return `<div class="card"><h3>${i('layers')} Mechanical cutaway & inspection priority</h3>
      <div class="flex" style="align-items:flex-start;gap:14px">${C.liftDiagram(f.risk_leaderboard)}
        <div style="flex:1">${f.risk_leaderboard.map((r, k) => `<div class="row" style="padding:8px 10px"><span class="tag ${r.status === 'high' ? 'orange' : ''}" style="min-width:26px;justify-content:center">#${k + 1}</span>
          <div><b style="color:var(--ul-ink);font-size:13px">${r.label}</b></div><span class="pill ${riskPill(r.status)}" style="margin-left:auto">${r.status === 'no_data' ? '—' : r.score.toFixed(2) + '×'}</span></div>`).join('')}</div></div></div>`;
  }
  function fingerprintCard() {
    const f = state.full, ride = f.latest_ride; if (!ride) return '<div class="card"><h3>Latest ride fingerprint</h3><p class="muted small">No rides yet.</p></div>';
    const base = baseMap(ride.busy ? 1 : 0, originOfRide(ride));
    const learning = originOfRide(ride) === 'real' && !Object.keys(base).length;
    const fp = [['Start jerk', 'start_jerk'], ['Stop jolt', 'stop_jolt'], ['Shake (RMS)', 'shake_rms'], ['Door jolt', 'door_jolt'], ['Top speed', 'top_speed_mps']].map(([label, k]) => ({ label, ratio: ratio(ride[k], base[k]) }));
    return `<div class="card"><div class="between mb8"><h3>${i('activity')} Latest ride fingerprint</h3>${ride.simulated ? '<span class="pill pill-sim">SIMULATED</span>' : '<span class="pill pill-real">REAL</span>'}</div>
      ${learning ? learningNote(ride, f) : C.fingerprintBars(fp)}<div class="muted small">${ride.source === 'box' ? 'Pi box' : 'Rider QR phone'} · ${new Date(ride.time).toLocaleTimeString()}</div></div>`;
  }
  async function rideStream(elId) {
    try {
      const rows = (await UL.api.get(`/api/lifts/${state.lift}/rides?days=2`)).data.slice(-10).reverse();
      $(elId).innerHTML = rows.map((r) => `<div class="ride"><div class="rh"><span class="src ${r.source}">${i(r.source === 'box' ? 'chip' : 'qr', 'ic ic-sm')}${r.source === 'box' ? 'Pi box' : 'Rider QR'}</span>
        ${r.simulated ? '<span class="pill pill-sim">SIM</span>' : '<span class="pill pill-real">REAL</span>'}<span class="muted small" style="margin-left:auto">${new Date(r.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></div>
        <div class="metrics">${[['Trip', fmt(r.trip_s, 's')], ['Shake', fmt(r.shake_rms)], ['Start', fmt(r.start_jerk)], ['Stop', fmt(r.stop_jolt)]].map(([k, v]) => `<div class="m"><div class="k">${k}</div><div class="v">${v}</div></div>`).join('')}</div></div>`).join('');
    } catch {}
  }

  /* ---------- view 1: Jobs & Hardware ---------- */
  function vJobs() {
    const f = state.full, w = wo(), l = f.lift;
    $('view').innerHTML = `
      <div class="card mb16"><div class="between mb8"><div class="flex"><span class="grade-letter g-${l.grade}">${l.grade}</span>
          <div><b style="color:var(--ul-ink);font-size:16px">Block ${l.block} · ${l.name}</b><div class="small muted">${w ? `${w.id} · ${w.part || ''}` : 'No open work order'}</div></div></div>
          <span class="pill ${w ? woPill(w.status) : 'pill-neutral'}">${w ? w.status : 'monitoring'}</span></div>
        <div class="grid grid-4" style="gap:10px">
          <div class="tile"><div class="k">Drift</div><div class="v">${l.drift_ratio.toFixed(2)}×</div></div>
          <div class="tile"><div class="k">Time left</div><div class="v">${l.days_left != null ? `~${Math.round(l.days_left)} d` : '—'}</div></div>
          <div class="tile"><div class="k">Elderly / OKU units</div><div class="v">${l.serves_oku}</div></div>
          <div class="tile"><div class="k">Rides (7 d)</div><div class="v">${f.trend.slice(-7).reduce((a, p) => a + p.rides, 0)}</div></div></div>
        <div class="between mt16"><div class="flex">${i('chart')}<span class="small" style="font-weight:700">14-day drift</span></div>${C.sparkline(f.trend)}</div>
        <div class="flex mt16" style="flex-wrap:wrap">
          ${w && w.status === 'draft' ? `<button class="btn-primary" onclick="UL.tech.approve('${w.id}')">${i('check')} Approve work order</button><button class="btn-secondary" onclick="UL.tech.askWhy()">${i('chat', 'ic ic-sm')} Ask WorkBuddy "why?"</button>` : ''}
          ${w && w.status === 'approved' ? `<button class="btn-primary" onclick="UL.tech.fixed('${w.id}')">${i('wrench')} Mark fixed</button>` : ''}
          ${!w ? `<span class="pill pill-neutral">Nothing to approve — the AI is watching</span>` : ''}</div></div>
      <div class="grid grid-2">${diagramCard()}${heartbeatCard()}</div>`;
  }

  /* ---------- view 2: Sensor Signals ---------- */
  function vSignals() {
    const f = state.full, ride = f.latest_ride || {}, base = baseMap(ride.busy ? 1 : 0, originOfRide(f.latest_ride));
    const m = (k, u = '') => ({ v: fmt(ride[k], u), b: base[k] != null ? fmt(base[k], u) : '—', r: ratio(ride[k], base[k]) });
    const tile = (label, x) => `<div class="tile"><div class="k">${label}</div><div class="v">${x.v}</div><div class="muted small">normal ${x.b}${x.r != null ? ` · ${x.r.toFixed(2)}×` : ''}</div></div>`;
    $('view').innerHTML = `
      <div class="grid grid-3 mb16">
        <div class="card"><h3>${i('activity')} MPU-6050 IMU</h3>
          ${tile('Door jolt', m('door_jolt'))}${tile('Start jerk', m('start_jerk'))}${tile('Stop jolt', m('stop_jolt'))}${tile('Mid-shaft shake RMS', m('shake_rms'))}</div>
        <div class="card"><h3>${i('gauge')} BMP390 Barometer</h3>
          ${tile('Floor height (to)', { v: ride.to_floor ?? '—', b: `${ride.from_floor ?? 0}→`, r: null })}${tile('Top speed', m('top_speed_mps', 'm/s'))}${tile('Trip time', m('trip_s', 's'))}
          <div class="card-highlight" style="padding:10px;margin-top:8px"><div class="small" style="font-weight:700">${i('lock', 'ic ic-sm')} Edge entrapment lock</div><div class="muted small">Runs on the Pi with no signal: car stopped between floors + no door movement 60 s → P0.</div></div></div>
        <div class="card"><h3>${i('mic')} Acoustic / Door</h3>
          ${tile('Door open', m('door_open_s', 's'))}${tile('Door close', m('door_close_s', 's'))}${tile('Door jolt', m('door_jolt'))}${tile('Sound level', m('door_sound_db', 'dB'))}
          <div class="muted small mt8">— = not measured on the MVP box (no mic / door timing yet).</div></div>
      </div>
      <div class="grid grid-2 mb16">${fingerprintCard()}
        <div class="card"><h3>${i('elevator')} Sibling cross-check</h3>
          ${state.sibling ? `<div class="flex mb8"><span class="pill pill-neutral">${state.sibling.lift.block} ${state.sibling.lift.name}</span><b style="color:var(--ul-ink)">${state.sibling.lift.drift_ratio.toFixed(2)}×</b></div>
            <p class="small">${state.sibling.lift.drift_ratio < 1.3 && f.lift.drift_ratio >= 1.3 ? 'Sibling is normal, so the drift is specific to this lift — not weather, not building power.' : 'Both lifts sit in the same band.'}</p>` : '<p class="muted small">No sibling lift.</p>'}
          <div class="divider"></div><h3>${i('qr')} Rider QR agreement</h3><p class="small"><b style="color:var(--ul-ink)">${f.rider_rides_24h}</b> rider rides in 24 h — phones confirm the roof box.</p></div></div>
      <div class="card"><h3>${i('signal')} Live ride stream · Pi Box vs Rider QR</h3><div id="ride-stream"></div></div>`;
    rideStream('ride-stream');
  }

  /* ---------- view 3: AI Repair Plan ---------- */
  function vPlan() {
    const f = state.full, w = wo(), top = f.risk_leaderboard[0];
    $('view').innerHTML = `
      <div class="grid grid-2 mb16"><div class="card"><h3>${i('chart')} AI wear forecast</h3>${C.trend(f.trend, { forecastDays: f.forecast_days_left })}
          <p class="muted small">Reaches fix-now (2.0×) in ${f.forecast_days_left != null ? `~${Math.round(f.forecast_days_left)} days` : '—'}.</p></div>
        <div class="card"><h3>${i('check')} AI Check & Repair Checklist <span class="muted small">by subsystem risk</span></h3>
          ${f.risk_leaderboard.filter((r) => r.status !== 'no_data').map((r, k) => `<label class="check-item"><input type="checkbox" ${state.checked[r.part] ? 'checked' : ''} onchange="UL.tech.check('${r.part}')">
            <div><b>${k + 1}. ${r.label}</b><div class="muted small">${r.detail.map((d) => `${d.metric} ${d.ratio != null ? d.ratio.toFixed(2) + '×' : '—'}`).join(' · ')}</div></div>
            <span class="pill ${riskPill(r.status)} risk">${r.score.toFixed(2)}×</span></label>`).join('')}</div></div>
      <div class="card-dark"><div class="grid grid-3" style="gap:14px">
        <div><div class="small" style="color:#999;font-weight:700">SPARE PART TO BRING</div><div style="font-weight:800;font-size:16px;margin-top:4px">${SPARE[top.part] || top.label}</div></div>
        <div><div class="small" style="color:#999;font-weight:700">QUIETEST REPAIR SLOT</div><div style="font-weight:800;font-size:16px;margin-top:4px">${w && w.slot ? w.slot : 'Thu 2–4 AM'}</div><div class="small" style="color:#FF9C40">${i('users', 'ic ic-sm')} ${f.lift.serves_oku} elderly/OKU units — notify residents</div></div>
        <div><div class="small" style="color:#999;font-weight:700">VERIFY REPAIR (DEMO)</div><div class="flex mt8" style="flex-wrap:wrap">
          <button class="btn-secondary" style="background:#fff" onclick="UL.tech.fix(1)">${i('play', 'ic ic-sm')} Step 5a · Fake fix</button>
          <button class="btn-secondary" style="background:#fff" onclick="UL.tech.fix(2)">${i('check', 'ic ic-sm')} Step 5b · Real fix</button></div></div></div></div>`;
  }

  /* ---------- view 4: Repair Proof ---------- */
  function vProof() {
    const w = wo(), p = w && w.proof, f = state.full;
    const verdict = !p ? 'none' : p.result;
    const banner = verdict === 'verified' ? `<div class="card-highlight mb16" style="border-color:var(--ul-good)"><div class="flex">${i('check', 'ic ic-lg')}<div><b style="color:var(--ul-ink)">✓ Verified — safe to release payment</b><div class="small">Readings back under 1.15× after ${p.rides_checked} rides.</div></div></div></div>`
      : verdict === 'held' ? `<div class="card mb16" style="border-color:var(--ul-act);background:var(--ul-act-soft)"><div class="flex">${i('alert', 'ic ic-lg')}<div><b style="color:var(--ul-act-text)">Held — payment withheld</b><div class="small">Readings still ${p.after_ratio.toFixed(2)}× after ${p.rides_checked} rides. Contractor must re-check.</div></div></div></div>`
      : `<div class="card mb16"><div class="flex">${i('clock', 'ic ic-lg')}<div><b style="color:var(--ul-ink)">${verdict === 'pending' ? `Checking — ${p.rides_checked} / 40 rides` : 'No proof yet'}</b><div class="small">Mark the job fixed, then the AI watches the next ~40 rides.</div></div></div></div>`;
    $('view').innerHTML = `${banner}
      <div class="grid grid-2"><div class="card"><h3>${i('chart')} Before vs after ${w ? `· ${w.id}` : ''}</h3>
        ${p && p.before_ratio != null ? C.beforeAfter(p.before_ratio, p.after_ratio ?? p.before_ratio) : '<p class="muted small">No readings yet.</p>'}</div>
      <div class="card"><h3>${i('file')} JMB payment status</h3>
        <div style="font-size:34px;font-weight:800;color:var(--ul-ink)">${verdict === 'verified' ? 'Released' : verdict === 'held' ? 'Held' : 'Pending'}</div>
        <p class="small mt8">The JMB pays only for repairs the readings prove. Work order status: ${w ? `<span class="pill ${woPill(w.status)}">${w.status}</span>` : '—'}</p>
        <div class="flex mt16" style="flex-wrap:wrap">
          <button class="btn-secondary" onclick="UL.tech.fix(1)">${i('play', 'ic ic-sm')} Step 5a · Fake fix</button>
          <button class="btn-secondary" onclick="UL.tech.fix(2)">${i('check', 'ic ic-sm')} Step 5b · Real fix</button></div></div></div>`;
  }

  /* ---------- view 5: P0 Rescue ---------- */
  function vRescue() {
    $('view').innerHTML = `<div class="grid grid-2">
      <div class="card" style="border-color:var(--ul-crimson)"><h3 style="color:var(--ul-crimson)">${i('sos')} When a P0 fires</h3>
        <ol style="padding-left:18px;font-size:14px" class="small">
          <li>The Pi's edge check or a resident QR SOS raises P0 — this screen goes full-screen crimson in under 2 s.</li>
          <li>Confirm floors, car power, people inside, and whether elderly / OKU residents are involved.</li>
          <li><b>I'm on my way</b> notifies the resident's phone live. <b>Talk to the car</b> (pilot) calms passengers.</li>
          <li>Call Bomba (999) if someone is trapped. Only the licensed contractor enters the shaft.</li>
          <li><b>Clear P0</b> resolves the alert — the Pi screen and ESP32 room light return to the grade colour.</li></ol>
        <button class="btn-danger mt16" onclick="UL.tech.drill()">${i('play')} Run P0 drill (SIMULATED)</button></div>
      <div class="card"><h3>${i('shield')} Safety rules</h3>
        <p class="small">U-Lift is monitoring and decision support — never a certified safety device. It never connects to the lift controller or safety circuit. The lift's own alarm button and intercom remain the primary channel.</p>
        <div class="divider"></div><h3>${i('signal')} Alert path</h3>
        <div class="flex" style="flex-wrap:wrap"><span class="tag orange-text">Pi edge check</span>${i('arrow')}<span class="tag orange-text">U-Lift cloud</span>${i('arrow')}<span class="tag ink">Technician</span> <span class="tag" style="border-color:var(--ul-line);color:var(--ul-muted)">Planned: priority path &lt; 2 s (not measured)</span></div></div></div>`;
  }

  /* ---------- P0 overlay actions ---------- */
  let timer = null;
  function showP0(d) {
    state.p0 = { ...d, started_at: d.started_at || new Date().toISOString() };
    $('p0-overlay').classList.add('show');
    $('p0-lift').textContent = `${d.lift_id}`;
    $('p0-lift2').textContent = d.lift_id;
    $('p0-floors').textContent = Array.isArray(d.between_floors) ? `between floors ${d.between_floors.join(' and ')}` : 'between floors (unknown)';
    $('p0-power').textContent = d.car_power || 'unknown';
    $('p0-people').textContent = d.phones_in_car != null ? `${d.phones_in_car} phone(s)` : 'unknown';
    $('p0-oku').textContent = d.has_oku ? 'YES — elderly / OKU on board' : 'none reported';
    $('p0-alarm').textContent = d.own_alarm ? 'pressed' : 'not pressed';
    const SOS = { trapped: 'Trapped inside', stop_drop: 'Sudden stop / drop', power: 'Power out', medical: 'Medical / wheelchair urgent' };
    $('p0-note').textContent = d.reason === 'sos' ? `Resident QR SOS — ${SOS[d.sos_type] || 'emergency'}` : d.reason === 'test' ? 'TEST button (demo)' : 'Edge check — nobody pressed the alarm';
    clearInterval(timer);
    timer = setInterval(() => { const s = Math.floor((Date.now() - Date.parse(state.p0.started_at)) / 1000);
      $('p0-timer').textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }, 1000);
    sidebar();
  }
  function hideP0() { $('p0-overlay').classList.remove('show'); state.p0 = null; clearInterval(timer); sidebar(); }

  UL.tech = {
    approve: async (id) => { await UL.api.post(`/api/workorders/${id}/approve`, { approved_by: 'Technician' }); load().then(render); },
    fixed: async (id) => { await UL.api.post(`/api/workorders/${id}/fixed`); load().then(render); },
    fix: async (phase) => { await UL.api.post('/api/demo/fakefix', { phase }); load().then(render); },
    check: (part) => { state.checked[part] = !state.checked[part]; },
    askWhy: () => { alert('WorkBuddy: ' + state.full.lift.id + ' drifts ' + state.full.lift.drift_ratio.toFixed(2) + '× — top risk ' + state.full.risk_leaderboard[0].label + '. A draft work order is ready on JMB Ops.'); },
    drill: () => UL.api.post('/api/demo/p0'),
    talk: () => alert('Pilot: two-way voice to the car. The car hears: "Help is on the way. Please stay calm."'),
    enroute: async () => { if (state.p0) { await UL.api.post(`/api/alerts/p0/${state.p0.alert_id}/enroute`); $('p0-note').textContent = 'En route — residents watching the SOS were notified live.'; } },
    clear: async () => {
      // state.p0 may be null if we missed the WS event; fall back to the API data.
      const p0 = state.p0 || (state.full?.p0 ? { alert_id: state.full.p0.id, ...state.full.p0 } : null);
      if (p0) await UL.api.post(`/api/alerts/p0/${p0.alert_id}/resolve`);
      hideP0(); load().then(render);
    }
  };
  UL.live.on('p0', showP0);
  document.addEventListener('p0-open', (e) => showP0(e.detail));
  UL.live.on('p0_resolved', hideP0);
  UL.live.on('ride', () => { if (['signals', 'jobs'].includes(state.view)) load().then(render); });
  UL.live.on('grade', () => load().then(render)); UL.live.on('workorder', () => load().then(render)); UL.live.on('proof', () => load().then(render));
  document.addEventListener('demo-step', () => load().then(render));

  load().then(render);
  return UL.tech;
})();
