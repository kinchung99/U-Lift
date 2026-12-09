/* U-Lift Technician field app: light sidebar (bottom tabs on phones), lift switcher, 5 views, full-screen P0 rescue. */
UL.tech = (function () {
  UL.navUI();
  UL.liveUI();
  const i = (n, c = 'ic') => UL.icon(n, c);
  const $ = (id) => document.getElementById(id);
  const fmt = (v, u = '') => (v == null ? '—' : `${Number(v).toFixed(2)}${u}`);
  const C = UL.charts, T = UL.twin;
  const state = { wos: [], lifts: [], full: null, sibling: null, lift: 'SAMPLE-B-L2', view: ['jobs', 'signals', 'plan', 'proof', 'rescue'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'jobs', checked: {}, p0: null, part: null, why: null };

  const WO = { draft: ['pill-orange', 'Awaiting approval'], approved: ['pill-neutral', 'Booked'], fixed: ['pill-watch', 'Checking repair'], verified: ['pill-good', '✓ Verified'], held: ['pill-act', 'Held'] };
  const woPill = (s) => { const w = WO[s] || ['pill-neutral', 'Monitoring']; return `<span class="pill ${w[0]}">${w[1]}</span>`; };
  const riskPill = (s) => ({ high: 'pill-act', medium: 'pill-watch', low: 'pill-good', no_data: 'pill-neutral' })[s];
  const SPARE = { door_rollers_track: 'Door hanger rollers (2) and track cleaner', brake: 'Brake pads and brake switch kit', door_locks: 'Door contact set and safety edge', guide_shoes: 'Guide shoe liners', levelling_drive: 'Drive belt inspection kit' };
  const VIEWS = [['jobs', 'Jobs', 'wrench'], ['signals', 'Signals', 'activity'], ['plan', 'Repair plan', 'sparkle'], ['proof', 'Repair proof', 'check'], ['rescue', 'P0 rescue', 'sos']];
  const name = (l) => `Block ${l.block} ${l.name}`;

  /* ---------- shell ---------- */
  function sidebar() {
    const open = state.wos.filter((w) => ['draft', 'approved', 'fixed'].includes(w.status)).length;
    $('sidebar').innerHTML = `<div class="slabel"><b>Technician</b>Field app</div>` + VIEWS.map(([k, l, ic]) =>
      `<button class="sitem ${state.view === k ? 'active' : ''}" data-v="${k}">${i(ic)}<span>${l}</span>${k === 'jobs' && open ? `<span class="scount">${open}</span>` : ''}${k === 'rescue' && state.p0 ? '<span class="scount">!</span>' : ''}</button>`).join('');
    $('sidebar').querySelectorAll('[data-v]').forEach((b) => b.onclick = () => { state.view = b.dataset.v; history.replaceState(null, '', '#' + state.view); render(); });
  }
  function render() {
    sidebar();
    if (!state.full) { $('content').innerHTML = '<div class="card">Loading…</div>'; return; }
    const heads = { jobs: 'Your open jobs and the lift they are on', signals: 'What the Pi feels on every ride', plan: 'What to fix, what to bring and when', proof: 'The rides decide if the repair worked', rescue: 'What to do when a P0 fires' };
    $('content').innerHTML = `
      <div class="content-head"><div><h1>${VIEWS.find((v) => v[0] === state.view)[1]}</h1><div class="sub">${heads[state.view]}</div></div>
        <div class="flex wrap" style="gap:6px" id="switcher"></div></div><div id="view"></div>`;
    const lifts = state.wos.length ? [...new Set(state.wos.map((w) => w.lift_id))].map((id) => state.lifts.find((l) => l.id === id)).filter(Boolean) : state.lifts.filter((l) => ['C', 'D'].includes(l.grade));
    const list = lifts.length ? lifts : state.lifts.slice(0, 4);
    $('switcher').innerHTML = list.map((l) => `<button class="tab ${l.id === state.lift ? 'active' : ''}" data-l="${l.id}"><span class="grade-letter sm g-${l.grade}">${l.grade}</span>${T.short(l.id)}</button>`).join('');
    $('switcher').querySelectorAll('[data-l]').forEach((b) => b.onclick = () => { state.lift = b.dataset.l; state.part = null; state.why = null; load().then(render); });
    ({ jobs: vJobs, signals: vSignals, plan: vPlan, proof: vProof, rescue: vRescue })[state.view]();
  }
  async function load() {
    try {
      const [w, l] = await Promise.all([UL.api.get('/api/workorders'), UL.api.get('/api/lifts')]);
      state.wos = w.data; state.lifts = l.data;
      if (state.wos.length && !state.wos.some((x) => x.lift_id === state.lift)) state.lift = state.wos[0].lift_id;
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

  function nodeCard() {
    const b = state.full.box, ago = b && b.last_heartbeat ? Math.round((Date.now() - Date.parse(b.last_heartbeat)) / 1000) : null;
    return `<div class="card"><div class="card-head"><h3>${i('chip')} Pi node</h3>${b ? `<span class="pill ${b.sensor_online ? 'pill-good' : 'pill-act'}">${b.sensor_online ? '● Online' : 'Offline'}</span>` : ''}</div>
      ${b ? `<div class="hw-banner compact ${b.sensor_online ? '' : 'off'}">
          <img src="/assets/visuals/ulift-box-studio.jpg" alt="U-Lift Raspberry Pi 5 edge node">
          <div class="hw-meta"><div><div class="hw-id">${b.id}</div><div class="hw-sub">Raspberry Pi 5 · Car roof mount</div></div></div>
        </div>
        <div class="kv"><span>Last check-in</span><b>${ago != null ? ago + ' s ago' : '—'}</b></div>
        <div class="kv"><span>Firmware</span><b>${b.fw ?? '—'}</b></div><div class="kv"><span>Board temperature</span><b>${b.temp_c != null ? b.temp_c + ' °C' : '—'}</b></div>
        <div class="kv"><span>Rides waiting to send</span><b>${b.queue_count ?? 0}</b></div><div class="kv"><span>State</span><b>${b.state ?? '—'}</b></div>` : '<p class="muted small">No Pi fitted.</p>'}</div>`;
  }
  function modelCard() {
    const f = state.full, risks = f.risk_leaderboard;
    if (!state.part || !risks.some((r) => r.part === state.part)) state.part = risks[0].part;
    const floor = f.latest_ride && f.latest_ride.to_floor != null ? f.latest_ride.to_floor : 0;
    return `<div class="card" id="model-card"><div class="card-head"><div><h3>Check in this order</h3><div class="sub">Parts ranked by AI wear risk</div></div></div>
      <div class="elev-wrap"><div class="elev">${T.elevator(f, { part: state.part, floor })}</div><div class="part-list">${T.partList(f, state.part)}</div></div></div>`;
  }

  /* ---------- Jobs ---------- */
  function vJobs() {
    const f = state.full, w = wo(), l = f.lift;
    $('view').innerHTML = `
      <div class="card mb24"><div class="card-head"><div class="flex"><span class="grade-letter g-${l.grade}">${l.grade}</span>
          <div><b class="ink" style="font-size:16px">${name(l)}</b><div class="small muted">${w ? `${w.id}, ${w.part || ''}` : 'No open job. The AI is watching.'}</div></div></div>
          ${w ? woPill(w.status) : '<span class="pill pill-neutral">Monitoring</span>'}</div>
        <div class="grid grid-4" style="gap:10px">
          <div class="tile"><div class="k">Drift</div><div class="v">${l.drift_ratio.toFixed(2)}×</div></div>
          <div class="tile"><div class="k">Days to fix-now</div><div class="v">${l.days_left == null ? '—' : l.days_left < 1 ? 'Now' : `~${Math.round(l.days_left)}`}</div></div>
          <div class="tile"><div class="k">Elderly or OKU homes</div><div class="v">${l.serves_oku}</div></div>
          <div class="tile"><div class="k">Rides this week</div><div class="v">${f.trend.slice(-7).reduce((a, p) => a + p.rides, 0)}</div></div></div>
        <div class="between mt16"><span class="small muted">Drift over 14 days</span>${C.sparkline(f.trend)}</div>
        <div class="flex wrap mt16" style="gap:8px">
          ${w && w.status === 'draft' ? `<button class="btn-primary" onclick="UL.tech.approve('${w.id}')">${i('check')} Approve ${w.id}</button>` : ''}
          ${w && w.status === 'approved' ? `<button class="btn-primary" onclick="UL.tech.fixed('${w.id}')">${i('wrench')} Mark fixed</button>` : ''}
          ${w ? `<button class="btn-secondary" onclick="UL.tech.askWhy(this)">${i('sparkle', 'ic ic-sm')} Ask the AI why</button>` : ''}</div>
        <div id="why">${state.why ? `<div class="card-highlight mt16 small"><b class="ink">WorkBuddy AI:</b> ${state.why}</div>` : ''}</div></div>
      <div class="grid grid-2">${modelCard()}${nodeCard()}</div>`;
    bindModel();
  }
  function bindModel() {
    const card = $('model-card'); if (!card) return;
    card.onclick = (e) => { const p = e.target.closest('[data-part]'); if (!p) return; state.part = p.dataset.part; card.querySelectorAll('[data-part]').forEach((x) => x.classList.toggle('sel', x.dataset.part === state.part)); };
  }

  /* ---------- Signals ---------- */
  function vSignals() {
    const f = state.full, ride = f.latest_ride || {}, base = baseMap(ride.busy ? 1 : 0, originOfRide(f.latest_ride));
    const learning = !!ride.id && originOfRide(ride) === 'real' && !Object.keys(base).length;
    const m = (k, u = '') => ({ v: fmt(ride[k], u), r: ratio(ride[k], base[k]) });
    const line = (label, x) => `<div class="kv"><span>${label}</span><span class="flex" style="gap:8px"><b>${x.v}</b>${x.r != null ? `<span class="pill ${x.r < 1.15 ? 'pill-good' : x.r < 1.3 ? 'pill-watch' : 'pill-act'}">${x.r.toFixed(2)}×</span>` : '<span class="pill pill-neutral">—</span>'}</span></div>`;
    $('view').innerHTML = `
      <div class="grid grid-3 mb24">
        <div class="card"><div class="card-head"><div><h3>${i('activity')} Motion</h3><div class="sub">MPU-6050</div></div></div>
          ${line('Door jolt', m('door_jolt'))}${line('Start jerk', m('start_jerk'))}${line('Stop jolt', m('stop_jolt'))}${line('Shaft shake', m('shake_rms'))}</div>
        <div class="card"><div class="card-head"><div><h3>${i('gauge')} Pressure</h3><div class="sub">BMP390 barometer</div></div></div>
          ${line('Top speed', m('top_speed_mps', ' m/s'))}${line('Trip time', m('trip_s', ' s'))}
          <div class="kv"><span>Floors</span><b>${ride.from_floor ?? 0} to ${ride.to_floor ?? '—'}</b></div>
          <div class="card-highlight mt8 small">${i('lock', 'ic ic-sm')} <b class="ink">Entrapment check runs on the Pi.</b> Car stopped between floors with no door movement for 60 s raises a P0, even with no signal.</div></div>
        <div class="card"><div class="card-head"><div><h3>${i('mic')} Sound and doors</h3><div class="sub">USB mic</div></div></div>
          ${line('Door open', m('door_open_s', ' s'))}${line('Door close', m('door_close_s', ' s'))}${line('Door sound', m('door_sound_db', ' dB'))}
          <p class="muted small mt8">A dash means this Pi does not measure it yet.</p></div>
      </div>
      <div class="grid grid-2 mb24">
        <div class="card"><div class="card-head"><h3>${i('activity')} Latest ride</h3>${ride.id ? (ride.simulated ? '<span class="pill pill-sim">Simulated</span>' : '<span class="pill pill-real">Real</span>') : ''}</div>
          ${ride.id ? (learning ? learningNote(ride, f) : C.fingerprintBars([['Start jerk', 'start_jerk'], ['Stop jolt', 'stop_jolt'], ['Shake', 'shake_rms'], ['Door jolt', 'door_jolt'], ['Top speed', 'top_speed_mps']].map(([label, k]) => ({ label, ratio: ratio(ride[k], base[k]) })))) : '<p class="muted small">No rides yet.</p>'}</div>
        <div class="card"><div class="card-head"><h3>${i('check')} Cross-checks</h3></div>
          ${state.sibling ? `<div class="kv"><span>Sibling ${T.short(state.sibling.lift.id)}</span><b>${state.sibling.lift.drift_ratio.toFixed(2)}×</b></div>` : ''}
          <div class="kv"><span>Rider phones in 24 h</span><b>${f.rider_rides_24h}</b></div>
          <p class="small mt16">${state.sibling && state.sibling.lift.drift_ratio < 1.3 && f.lift.drift_ratio >= 1.3 ? 'The sibling lift is normal, so the drift is this lift, not weather or building power.' : 'Both lifts read in the same band.'} Rider phones agree with the Pi.</p></div>
      </div>
      <div class="card"><div class="card-head"><h3>${i('signal')} Ride stream</h3><span class="muted small">Pi node and rider phones</span></div><div id="ride-stream" class="grid grid-2" style="gap:10px"></div></div>`;
    rideStream('ride-stream');
  }
  async function rideStream(elId) {
    try {
      const rows = (await UL.api.get(`/api/lifts/${state.lift}/rides?days=2`)).data.slice(-6).reverse();
      $(elId).innerHTML = rows.map((r) => `<div class="ride"><div class="rh"><span class="src ${r.source}">${i(r.source === 'box' ? 'chip' : 'qr', 'ic ic-sm')}${r.source === 'box' ? 'Pi node' : 'Rider phone'}</span>
        ${r.simulated ? '<span class="pill pill-sim">Sim</span>' : '<span class="pill pill-real">Real</span>'}<span class="muted small" style="margin-left:auto">${new Date(r.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></div>
        <div class="metrics">${[['Trip', fmt(r.trip_s, ' s')], ['Shake', fmt(r.shake_rms)], ['Start', fmt(r.start_jerk)], ['Stop', fmt(r.stop_jolt)]].map(([k, v]) => `<div class="m"><div class="k">${k}</div><div class="v">${v}</div></div>`).join('')}</div></div>`).join('');
    } catch {}
  }

  /* ---------- Repair plan ---------- */
  function vPlan() {
    const f = state.full, w = wo(), top = f.risk_leaderboard[0];
    $('view').innerHTML = `
      <div class="card-dark mb24"><div class="grid grid-3" style="gap:24px">
        <div><div class="small" style="color:#A8A8A8">Bring</div><div style="font-weight:700;font-size:16px;color:#fff;margin-top:4px">${SPARE[top.part] || top.label}</div></div>
        <div><div class="small" style="color:#A8A8A8">Quietest slot</div><div style="font-weight:700;font-size:16px;color:#fff;margin-top:4px">${w && w.slot ? w.slot.replace(/\s*\(quietest\)/i, '') : 'Thu 2–4 AM'}</div>
          <div class="small mt8" style="color:#FF9C40">${f.lift.serves_oku} elderly or OKU homes get a notice first</div></div>
        <div><div class="small" style="color:#A8A8A8">Demo the repair check</div><div class="flex wrap mt8" style="gap:8px">
          <button class="btn-secondary btn-sm" style="background:transparent;color:#fff;border-color:#555" onclick="UL.tech.fix(1)">Fake fix (5a)</button>
          <button class="btn-secondary btn-sm" style="background:transparent;color:#fff;border-color:#555" onclick="UL.tech.fix(2)">Real fix (5b)</button></div></div></div></div>
      <div class="grid grid-2">
        <div class="card"><div class="card-head"><div><h3>Wear forecast</h3><div class="sub">${f.forecast_days_left == null ? 'Within normal' : f.forecast_days_left < 1 ? 'Already at fix-now' : `Reaches fix-now in about ${Math.round(f.forecast_days_left)} days`}</div></div></div>${C.trend(f.trend, { forecastDays: f.forecast_days_left, width: 620, height: 300 })}</div>
        <div class="card"><div class="card-head"><div><h3>Checklist</h3><div class="sub">Highest risk first</div></div></div>
          ${f.risk_leaderboard.filter((r) => r.status !== 'no_data').map((r, k) => `<label class="check-item"><input type="checkbox" ${state.checked[r.part] ? 'checked' : ''} onchange="UL.tech.check('${r.part}')">
            <div><b class="ink">${k + 1}. ${r.label}</b><div class="muted small">${r.detail.map((d) => `${T.metric(d.metric).toLowerCase()} ${d.ratio != null ? d.ratio.toFixed(2) + '×' : '—'}`).join(', ')}</div></div>
            <span class="pill ${riskPill(r.status)} risk">${r.score.toFixed(2)}×</span></label>`).join('')}</div></div>`;
  }

  /* ---------- Repair proof ---------- */
  function vProof() {
    const w = wo(), p = w && w.proof;
    const verdict = !p ? 'none' : p.result;
    const banner = verdict === 'verified' ? `<div id="proof-banner" class="card-highlight mb24" style="background:var(--ul-good-soft);border-color:#BFE6C6"><div class="flex">${i('check', 'ic ic-lg')}<div><b class="ink">Verified. Safe to release payment.</b><div class="small">Readings back under 1.15× after ${p.rides_checked} rides.</div></div></div></div>`
      : verdict === 'held' ? `<div id="proof-banner" class="card-highlight mb24" style="background:var(--ul-act-soft);border-color:#F4C7C7"><div class="flex" style="color:var(--ul-act-text)">${i('alert', 'ic ic-lg')}<div><b>Held. Payment withheld.</b><div class="small" style="color:var(--ul-body)">Readings still ${p.after_ratio.toFixed(2)}× after ${p.rides_checked} rides. The contractor must re-check.</div></div></div></div>`
      : `<div id="proof-banner" class="card-highlight mb24"><div class="flex">${i('clock', 'ic ic-lg')}<div><b class="ink">${verdict === 'pending' ? `Checking: ${p.rides_checked} of 40 rides` : 'No proof yet'}</b><div class="small">Mark the job fixed, then the AI checks the next 40 rides.</div></div></div></div>`;
    $('view').innerHTML = `${banner}
      <div class="grid grid-2"><div class="card" id="proof-chart"><div class="card-head"><h3>Before and after</h3>${w ? `<span class="tag">${w.id}</span>` : ''}</div>
        ${p && p.before_ratio != null ? C.beforeAfter(p.before_ratio, p.after_ratio ?? p.before_ratio) : '<p class="muted small">The chart appears once the job is marked fixed and rides come in.</p>'}</div>
      <div class="card" id="proof-pay"><div class="card-head"><h3>JMB payment</h3>${w ? woPill(w.status) : ''}</div>
        <div style="font-size:32px;font-weight:800;color:var(--ul-ink)">${verdict === 'verified' ? 'Released' : verdict === 'held' ? 'Held' : 'Pending'}</div>
        <p class="small mt8">The JMB pays only for repairs the rides prove.</p>
        <div class="flex wrap mt16" style="gap:8px">
          <button class="btn-ghost" onclick="UL.tech.fix(1)">${i('play', 'ic ic-sm')} Demo: fake fix</button>
          <button class="btn-ghost" onclick="UL.tech.fix(2)">${i('check', 'ic ic-sm')} Demo: real fix</button></div></div></div>`;
  }

  /* ---------- P0 rescue ---------- */
  function vRescue() {
    $('view').innerHTML = `<div class="grid grid-2">
      <div class="card"><div class="card-head"><h3 style="color:var(--ul-crimson)">${i('sos')} When a P0 fires</h3></div>
        <ol class="steps">
          <li>This screen turns red within 2 s of the Pi or a resident's SOS.</li>
          <li>Check the floors, car power, people inside and any elderly or OKU.</li>
          <li>Tap "I'm on my way". The resident's phone updates live.</li>
          <li>Call Bomba (999) if someone is trapped. Only the licensed contractor enters the shaft.</li>
          <li>Tap "Clear P0" when everyone is out — the Pi screen and ESP32 room light return to the grade colour.</li></ol>
        <button class="btn-danger mt24" onclick="UL.tech.drill()">${i('play', 'ic ic-sm')} Run a P0 drill (simulated)</button></div>
      <div class="card"><div class="card-head"><h3>${i('shield')} Safety rules</h3></div>
        <p class="small">U-Lift supports decisions. It is not a certified safety device and never connects to the lift controller or safety circuit. The lift's own alarm and intercom stay the main channel.</p>
        <div class="divider"></div><div class="small muted mb8">Alert path</div>
        <div class="flex wrap" style="gap:6px"><span class="tag orange-text">Pi check</span>${i('chevron', 'ic ic-sm')}<span class="tag orange-text">U-Lift cloud</span>${i('chevron', 'ic ic-sm')}<span class="tag ink">Technician</span><span class="tag" style="color:var(--ul-muted)">Planned: 5G priority slice &lt; 2 s</span></div></div></div>`;
  }

  /* ---------- P0 overlay ---------- */
  let timer = null;
  function showP0(d) {
    state.p0 = { ...d, started_at: d.started_at || new Date().toISOString() };
    $('p0-overlay').classList.add('show');
    const l = state.lifts.find((x) => x.id === d.lift_id);
    $('p0-lift').textContent = l ? name(l) : d.lift_id;
    $('p0-floors').textContent = Array.isArray(d.between_floors) ? `Between floors ${d.between_floors.join(' and ')}` : 'Between floors';
    $('p0-power').textContent = d.car_power ? d.car_power[0].toUpperCase() + d.car_power.slice(1) : 'Unknown';
    $('p0-people').textContent = d.phones_in_car != null ? `${d.phones_in_car} phone${d.phones_in_car === 1 ? '' : 's'} in the car` : 'Unknown';
    $('p0-oku').textContent = d.has_oku ? 'Yes, prioritise' : 'None reported';
    $('p0-alarm').textContent = d.own_alarm ? 'Pressed' : 'Not pressed';
    const SOS = { trapped: 'trapped inside', stop_drop: 'sudden stop or drop', power: 'power out', medical: 'medical or wheelchair' };
    $('p0-note').textContent = d.reason === 'sos' ? `Resident SOS: ${SOS[d.sos_type] || 'emergency'}` : d.reason === 'test' ? 'TEST button (demo)' : 'Pi check, no one pressed the alarm';
    clearInterval(timer);
    timer = setInterval(() => { const s = Math.floor((Date.now() - Date.parse(state.p0.started_at)) / 1000);
      $('p0-timer').textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }, 1000);
    sidebar();
  }
  function hideP0() { $('p0-overlay').classList.remove('show'); state.p0 = null; clearInterval(timer); sidebar(); }

  const api = {
    approve: async (id) => { await UL.api.post(`/api/workorders/${id}/approve`, { approved_by: 'Technician' }); load().then(render); },
    fixed: async (id) => { await UL.api.post(`/api/workorders/${id}/fixed`); load().then(render); },
    fix: async (phase) => { await UL.api.post('/api/demo/fakefix', { phase, lift_id: state.lift }); load().then(render); },
    check: (part) => { state.checked[part] = !state.checked[part]; },
    askWhy: async (btn) => {
      btn.disabled = true;
      $('why').innerHTML = '<div class="card-highlight mt16 small muted">Checking the latest rides…</div>';
      try { const r = await UL.api.post('/api/chat', { message: `Why is ${state.lift} flagged? Show evidence.` }); state.why = r.reply; }
      catch { state.why = 'Could not reach the U-Lift cloud. Check the link and try again.'; }
      $('why').innerHTML = `<div class="card-highlight mt16 small"><b class="ink">WorkBuddy AI:</b> ${state.why}</div>`;
      btn.disabled = false;
    },
    drill: () => UL.api.post('/api/demo/p0', { lift_id: state.lift }),
    talk: () => { $('p0-note').textContent = 'Pilot feature: two-way voice to the car. The car hears "Help is on the way. Please stay calm."'; },
    enroute: async () => { if (state.p0) { await UL.api.post(`/api/alerts/p0/${state.p0.alert_id}/enroute`); $('p0-note').textContent = 'On your way. The resident\'s phone shows it live.'; } },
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
  let t = null;
  const schedule = () => { clearTimeout(t); t = setTimeout(() => load().then(render), 400); };
  UL.live.on('ride', () => { if (['signals', 'jobs'].includes(state.view)) schedule(); });
  UL.live.on('grade', schedule); UL.live.on('workorder', schedule); UL.live.on('proof', schedule);
  UL.live.on('heartbeat', schedule); // box back online shows at once
  document.addEventListener('demo-step', schedule);
  UL.live.on('reset', () => { hideP0(); schedule(); });
  window.addEventListener('hashchange', () => {
    const v = location.hash.slice(1);
    if (VIEWS.some((x) => x[0] === v) && v !== state.view) { state.view = v; render(); }
  });

  load().then(render);
  return api;
})();
