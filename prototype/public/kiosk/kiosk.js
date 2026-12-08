/* U-Lift kiosk: one screen of lift performance for the Pi 5's 7-inch display (800×480), scaled to fit
   any screen. It only reads the server: /api/lifts, /api/lifts/{id}/full, /api/lifts/{id}/rides.
   Options: ?lift= the lift in focus (default SAMPLE-B-L2) · ?box= the lift whose Pi box is shown
   (default: the lift in focus) · ?rotate=20 moves the focus to the next lift every 20 s.
   An open P0 always takes the focus. */
(function () {
  const $ = (id) => document.getElementById(id);
  const q = new URLSearchParams(location.search);
  const HOME = q.get('lift') || 'SAMPLE-B-L2';
  const BOX = q.get('box') || HOME;
  const ROTATE = Math.max(0, Number(q.get('rotate') || 0));
  const state = { lifts: [], base: HOME, focus: HOME, full: null, boxFull: null, rides: [], offline: false };

  const STATUS = {
    good: ['pill-good', '✓ Good'], watch: ['pill-watch', '▲ Watch'], act_now: ['pill-act', '● Act now'],
    out_of_service: ['pill-out', '✕ Stopped'], sensor_offline: ['pill-neutral', '⚠ Sensor offline'], p0: ['pill-p0', '● P0']
  };
  const ICON = { good: '✓', watch: '▲', act_now: '●', out_of_service: '✕', sensor_offline: '⚠', p0: '●' };
  const WORD = { good: 'good', watch: 'watch', act_now: 'act now', out_of_service: 'stopped', sensor_offline: 'sensor offline', p0: 'P0' };
  const GRADE_BG = { A: 'var(--ul-good-text)', B: 'var(--ul-good-text)', C: 'var(--ul-watch)', D: 'var(--ul-act-text)', E: 'var(--ul-out)' };
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // "SAMPLE-B-L2" -> "B2"; the Pi box's own test lift (e.g. TEST-REPLAY-L1) -> "Pi lift"
  const short = (id) => {
    const m = /^[A-Za-z]+-([A-Za-z]+)-L(\d+)$/.exec(id || '');
    if (m && m[1].length === 1) return `${m[1].toUpperCase()}${m[2]}`;
    return id === BOX ? 'Pi lift' : (id || '?');
  };
  const pill = (s) => { const p = STATUS[s] || STATUS.good; return `<span class="pill ${p[0]}">${p[1]}</span>`; };
  const x2 = (v) => (v == null ? '—' : Number(v).toFixed(2));
  const ago = (iso) => {
    if (!iso) return '—';
    const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
    return s < 90 ? `${s} s ago` : s < 5400 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`;
  };
  const hms = (iso) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  const tag = (r) => (r.simulated ? '<span class="k-tag sim">SIM</span>' : '<span class="k-tag real">REAL</span>');

  function fit() {
    const s = Math.min(innerWidth / 800, innerHeight / 480), st = $('stage');
    st.style.transform = `scale(${s})`;
    st.style.left = `${(innerWidth - 800 * s) / 2}px`;
    st.style.top = `${(innerHeight - 480 * s) / 2}px`;
  }

  async function get(path) {   // UL.api keeps the last copy, so the board keeps showing data if the server drops
    try {
      const r = await UL.api.get(path);
      if (r.offline) state.offline = true;
      return r.data;
    } catch {
      return null;
    }
  }

  let busy = false;
  async function refresh() {
    if (busy) return;
    busy = true;
    state.offline = false;
    try {
      const lifts = await get('/api/lifts');
      if (lifts) state.lifts = lifts;
      const p0 = state.lifts.find((l) => l.status === 'p0');
      state.focus = p0 ? p0.id : state.base;
      state.full = await get(`/api/lifts/${encodeURIComponent(state.focus)}/full`);
      state.boxFull = BOX === state.focus ? state.full : await get(`/api/lifts/${encodeURIComponent(BOX)}/full`);
      const ids = [...new Set([BOX, state.focus])];
      const lists = await Promise.all(ids.map((id) => get(`/api/lifts/${encodeURIComponent(id)}/rides?days=1`)));
      state.rides = lists.filter(Array.isArray).flat().sort((a, b) => b.time.localeCompare(a.time)).slice(0, 6);
      render();
    } finally {
      busy = false;
    }
  }
  let soon = null;
  const refreshSoon = () => { clearTimeout(soon); soon = setTimeout(refresh, 300); };

  function render() {
    const L = state.lifts;
    $('k-off').classList.toggle('show', state.offline);
    if (L.length) $('k-building').textContent = `${L[0].building || 'Building'} · ${L.length} lifts`;

    const p0s = L.filter((l) => l.status === 'p0'), banner = $('k-p0');
    if (p0s.length) {
      const first = p0s[0];
      const full = first.id === state.focus ? state.full : first.id === BOX ? state.boxFull : null;
      const p = full && full.p0;
      let floors = '';
      try { const bf = p && p.between_floors ? JSON.parse(p.between_floors) : null; if (bf) floors = ` · between floors ${bf[0]} and ${bf[1]}`; } catch { /* keep it short */ }
      const what = !p ? 'Possible entrapment' : p.reason === 'test' ? 'TEST alert' : p.reason === 'sos' ? 'Resident SOS' : 'Possible entrapment';
      banner.innerHTML = `● P0 · ${what} · ${esc(short(first.id))}${floors}<small>${p ? 'since ' + hms(p.created_at) : ''}${p0s.length > 1 ? ` · ${p0s.length - 1} more` : ''}</small>`;
      banner.classList.add('show');
    } else {
      banner.classList.remove('show');
    }

    const c = {};
    L.forEach((l) => { c[l.status] = (c[l.status] || 0) + 1; });
    $('k-counts').innerHTML = ['p0', 'act_now', 'watch', 'sensor_offline', 'out_of_service', 'good']
      .filter((s) => c[s]).map((s) => `${ICON[s]} ${c[s]} ${WORD[s]}`).join(' · ');
    $('k-grid').innerHTML = L.map((l) => `
      <div class="lt ${l.id === state.focus ? 'focus' : ''} ${l.status === 'p0' ? 'p0' : ''}">
        <div class="g ${esc(l.grade)}" style="background:${GRADE_BG[l.grade] || 'var(--ul-muted)'}">${esc(l.grade)}</div>
        <div><div class="nm">${esc(short(l.id))}</div><div class="st">${ICON[l.status] || ''} ${x2(l.drift_ratio)}×</div></div>
        ${l.id === BOX && short(l.id) !== 'Pi lift' ? '<span class="pi">Pi</span>' : ''}
      </div>`).join('') || '<div class="k-wait">No lifts yet</div>';
    renderFocus();
    renderFeed();
  }

  function renderFocus() {
    const f = state.full, l = state.lifts.find((x) => x.id === state.focus);
    if (!f || !l) { $('k-focus').innerHTML = `<div class="k-wait">Waiting for ${esc(state.focus)}…</div>`; return; }
    const need = f.baseline_min_samples || 20;
    const simulated = (f.real_rides || 0) < need;   // its trend is (mostly) the simulated history
    const days = (l.days_left != null ? `~${Math.round(l.days_left)} days to fix-now` : 'Within normal: no forecast')
      + (simulated ? '<br>simulated history' : '');
    $('k-focus').innerHTML = `
      <div class="k-ft"><span class="nm">${short(l.id) === 'Pi lift' ? `Pi lift · ${esc(l.id)}` : `Block ${esc(l.block)} · ${esc(l.name)}`}</span>${pill(l.status)}
        <span class="gr">Grade ${esc(l.grade)} · ${x2(l.drift_ratio)}×</span><span class="dl">${days}</span></div>
      <div class="k-chart">${(f.trend || []).length >= 3
        ? UL.charts.trend(f.trend.slice(-30), { width: 480, height: 230, forecastDays: l.days_left, simulated: false, fontScale: 1.35 })
        : `<div class="k-wait">No trend yet: it needs a few days of rides.</div>`}</div>
      <div class="k-two">${boxCard()}${rideCard()}</div>`;
  }

  function boxCard() {
    const bf = state.boxFull, b = bf && bf.box;
    if (!b) return `<div class="k-card"><div class="k-h">Pi box</div><div class="k-s">Waiting for the Pi box on ${esc(short(BOX))}…</div></div>`;
    return `<div class="k-card"><div class="k-h">Pi box · ${esc(b.id)}</div>
      <div class="k-v">${b.sensor_online ? '<span class="k-on">● Online</span>' : '<span class="k-offline">✕ Sensor offline</span>'}
        <span class="k-s">heard ${ago(b.last_heartbeat)}</span></div>
      <div class="k-s">${esc(bf.lift.id)} · queue ${b.queue_count ?? 0} · fw ${esc(b.fw ?? '—')} · ${b.temp_c != null ? esc(b.temp_c) + ' °C' : '— °C'}</div></div>`;
  }

  function rideCard() {
    const r = state.rides[0];
    if (!r) return '<div class="k-card"><div class="k-h">Latest ride</div><div class="k-s">No rides in the last day</div></div>';
    const f = r.lift_id === BOX ? state.boxFull : state.full;
    const need = (f && f.baseline_min_samples) || 20;
    const learning = f && !r.simulated && !(f.baselines || []).some((b) => b.origin === 'real');
    return `<div class="k-card"><div class="k-h">Latest ride ${tag(r)}</div>
      <div class="k-v">${hms(r.time)} · ${esc(short(r.lift_id))} · floor ${r.from_floor ?? '?'} → ${r.to_floor ?? '?'}</div>
      <div class="k-s">${r.trip_s != null ? x2(r.trip_s) + ' s' : '—'} · top ${r.top_speed_mps != null ? x2(r.top_speed_mps) + ' m/s' : '—'} · ${r.source === 'box' ? 'Pi box' : 'rider phone'}</div>
      ${learning ? `<div class="k-s">Learning this box's own normal: ${Math.min(f.real_rides || 0, need)} of ${need}</div>` : ''}</div>`;
  }

  function renderFeed() {
    const rows = state.rides.slice(0, 4).map((r) =>
      `<span><b>${hms(r.time)}</b> ${esc(short(r.lift_id))} ${r.from_floor ?? '?'}→${r.to_floor ?? '?'}${tag(r)}</span>`).join('');
    $('k-feed').innerHTML = `<span class="k-h">Rides</span>${rows || '<span class="k-wait">No rides in the last day</span>'}`;
  }

  function clock() {
    $('k-clock').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  }

  window.addEventListener('resize', fit);
  fit();
  clock();
  setInterval(clock, 1000);
  UL.liveUI();
  ['ride', 'p0', 'p0_update', 'p0_resolved', 'grade', 'box_offline', 'workorder', 'proof'].forEach((t) => UL.live.on(t, refreshSoon));
  setInterval(refresh, 5000);   // also refreshes when the live link is down
  if (ROTATE) {
    setInterval(() => {
      const ids = state.lifts.map((l) => l.id);
      if (!ids.length) return;
      state.base = ids[(ids.indexOf(state.base) + 1) % ids.length];
      refresh();
    }, ROTATE * 1000);
  }
  refresh();
})();
