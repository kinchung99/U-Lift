/* U-Lift kiosk v2 — live building view for the Pi 5's 7-inch 800×480 touch screen.
   Shows every lift's live data, not just the Pi lift. Auto-rotates through lifts
   by urgency. Tap a tile to focus it (pauses auto for 45 s). An open P0 takes over.
   Reloads itself when the server restarts (version mismatch on WS reconnect).

   Reads: /api/kiosk/summary, /api/kiosk/events, /api/lifts, /api/lifts/:id/full
   Options: ?lift= (focus, default SAMPLE-B-L2) · ?box= (Pi box, default TEST-REPLAY-L1)
            ?rotate=12 (auto every 12 s; 0 = off) · ?theme=dark
*/
(function () {
  const $ = (id) => document.getElementById(id);
  const q = new URLSearchParams(location.search);
  const HOME = q.get('lift') || 'SAMPLE-B-L2';
  const BOX = q.get('box') || 'TEST-REPLAY-L1';
  const ROTATE_MS = (Math.max(0, Number(q.get('rotate') ?? 12))) * 1000;
  const DARK = q.get('theme') === 'dark';

  const state = {
    lifts: [], summary: null, events: [],
    focus: HOME, full: null,
    touchMode: false, touchUntil: 0,
    offline: false, offlineSince: null, serverVersion: null,
    rotateIdx: 0, ridePulseLift: null,
    trends: {}                  // liftId -> daily drift series (cached for sparklines)
  };

  const STATUS_LABEL = {
    good: '✓ Good', watch: '▲ Watch', act_now: '● Act now',
    out_of_service: '✕ Stopped', sensor_offline: '⚠ Offline', p0: '● P0'
  };
  const STATUS_ICON = { good: '✓', watch: '▲', act_now: '●', out_of_service: '✕', sensor_offline: '⚠', p0: '●' };
  const URGENCY = { p0: 0, act_now: 1, watch: 2, sensor_offline: 3, out_of_service: 4, good: 5 };
  const GRADE_BG = { A: '#087F1C', B: '#087F1C', C: '#FBB315', D: '#C62F30', E: '#2B2B2B' };
  const GRADE_DARK_BG = { A: '#2BD14A', B: '#2BD14A', C: '#FBB315', D: '#FF4B4C', E: '#555' };

  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const short = (id) => {
    const m = /^SAMPLE-([A-Z])-L(\d+)$/.exec(id || '');
    return m ? `${m[1]}${m[2]}` : (id || '?');
  };
  const x2 = (v) => (v == null ? '—' : Number(v).toFixed(2));
  const ago = (iso) => {
    if (!iso) return '—';
    const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
    return s < 90 ? `${s}s` : s < 5400 ? `${Math.round(s / 60)}m` : `${Math.round(s / 3600)}h`;
  };
  const hms = (iso) => {
    if (!iso) return '--:--';
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  };
  const tag = (simulated) => simulated
    ? '<span class="k-tag sim">SIM</span>'
    : '<span class="k-tag real">REAL</span>';

  /** Compact drift bar: fills from 1.0× to drift_ratio (capped at 2.0×) so a
   *  tile without cached trend data still shows a visual drift indicator. */
  const driftBar = (drift) => {
    if (drift == null) return '';
    const pct = Math.min(100, Math.max(0, (drift - 1) / 1.0 * 100));
    const color = drift >= 2.0 ? 'var(--ks-act)' : drift >= 1.3 ? 'var(--ks-watch)' : 'var(--ks-good)';
    return `<div class="drift-bar"><div class="drift-fill" style="width:${pct}%;background:${color}"></div></div>`;
  };
  const pillCls = { good: 'pill-good', watch: 'pill-watch', act_now: 'pill-act', out_of_service: 'pill-out', sensor_offline: 'pill-neutral', p0: 'pill-p0' };
  const pill = (s) => `<span class="pill ${pillCls[s] || 'pill-good'}">${STATUS_LABEL[s] || s}</span>`;
  const gradeBg = (g) => DARK ? (GRADE_DARK_BG[g] || '#555') : (GRADE_BG[g] || '#757575');

  if (DARK) document.body.classList.add('dark');

  function fit() {
    const s = Math.min(innerWidth / 800, innerHeight / 480), st = $('stage');
    st.style.transform = `scale(${s})`;
    st.style.left = `${(innerWidth - 800 * s) / 2}px`;
    st.style.top = `${(innerHeight - 480 * s) / 2}px`;
  }

  async function apiGet(path) {
    try {
      const r = await UL.api.get(path);
      if (r.offline) markOffline();
      return r.data;
    } catch {
      markOffline();
      return null;
    }
  }

  /** Remember when the server first went away, so the badge can say "Offline since hh:mm". */
  function markOffline() {
    if (!state.offline) state.offlineSince = new Date();
    state.offline = true;
  }

  /** Tap a lift tile: switch focus, fetch its data, and render immediately —
   *  even if a refresh() cycle is already in flight. */
  async function focusLift(liftId) {
    state.focus = liftId;
    state.touchMode = true;
    state.touchUntil = Date.now() + 45000;
    // Try the normal refresh path first (it re-fetches everything).
    if (!busy) { refresh(); return; }
    // A refresh is already running — fetch just the tapped lift's full data
    // so the chart and details update without waiting for the cycle to finish.
    const full = await apiGet(`/api/lifts/${encodeURIComponent(liftId)}/full`);
    if (full) {
      state.full = full;
      if (full.trend) state.trends[liftId] = full.trend;
      render();
    }
  }

  let busy = false;
  async function refresh() {
    if (busy) return;
    busy = true;
    const wasOffline = state.offline;
    state.offline = false;
    state.offlineSince = null;
    try {
      // Summary + events + lifts list in parallel.
      const [summary, events, lifts] = await Promise.all([
        apiGet('/api/kiosk/summary'),
        apiGet('/api/kiosk/events?limit=20'),
        apiGet('/api/lifts')
      ]);
      if (summary) { state.summary = summary; state.serverVersion = summary.server_version; }
      if (events) state.events = events;
      if (lifts) state.lifts = lifts;

      // Determine focus: P0 > touch > auto > home.
      const p0Lift = state.lifts.find((l) => l.status === 'p0');
      if (p0Lift) {
        state.focus = p0Lift.id;
      } else if (state.touchMode && Date.now() < state.touchUntil) {
        // keep current focus
      } else if (ROTATE_MS > 0) {
        state.focus = autoRotateFocus();
      } else {
        state.focus = HOME;
      }

      // Fetch focus lift's full data.
      state.full = await apiGet(`/api/lifts/${encodeURIComponent(state.focus)}/full`);
      if (state.full && state.full.trend) state.trends[state.focus] = state.full.trend;

      render();
    } finally {
      busy = false;
    }
  }

  /** Get the next lift to auto-rotate to, urgency-sorted. */
  function autoRotateFocus() {
    const building = state.lifts.filter((l) => l.id !== BOX);
    if (!building.length) return HOME;
    const sorted = [...building].sort((a, b) => (URGENCY[a.status] ?? 9) - (URGENCY[b.status] ?? 9));
    const idx = state.rotateIdx % sorted.length;
    return sorted[idx].id;
  }

  function advanceRotate() {
    if (state.touchMode && Date.now() < state.touchUntil) return;
    state.touchMode = false;
    const building = state.lifts.filter((l) => l.id !== BOX);
    if (!building.length) return;
    const sorted = [...building].sort((a, b) => (URGENCY[a.status] ?? 9) - (URGENCY[b.status] ?? 9));
    state.rotateIdx = (state.rotateIdx + 1) % sorted.length;
    refresh();
  }

  let refreshTimer = null;
  const refreshSoon = () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(refresh, 300); };

  /* ---- rendering ---- */

  function render() {
    const L = state.lifts, S = state.summary;
    const offEl = $('k-off');
    offEl.classList.toggle('show', state.offline);
    if (state.offline) {
      offEl.textContent = state.offlineSince
        ? `Offline since ${hms(state.offlineSince.toISOString())} · cached`
        : 'Offline · cached data';
    }

    // Header.
    if (S) {
      $('k-building').textContent = `${S.building || 'Building'}`;
      $('k-nums').innerHTML =
        `<span class="k-num"><b>${S.lifts_in_service}</b>/${S.lifts_total} in service</span>` +
        `<span class="k-num"><b>${S.rides_today}</b> rides</span>` +
        `<span class="k-num"><b>${S.open_alerts}</b> alerts</span>` +
        (S.next_fix_days != null ? `<span class="k-num">fix in <b>${S.next_fix_days}d</b></span>` : '');
    }

    // P0 banner.
    const p0s = L.filter((l) => l.status === 'p0');
    const banner = $('k-p0');
    if (p0s.length) {
      const first = p0s[0];
      const full = first.id === state.focus ? state.full : null;
      const p = full && full.p0;
      let floors = '';
      try {
        const bf = p && p.between_floors ? (typeof p.between_floors === 'string' ? JSON.parse(p.between_floors) : p.between_floors) : null;
        if (bf) floors = ` · floors ${bf[0]}–${bf[1]}`;
      } catch {}
      const reason = p ? (p.reason === 'test' ? 'TEST' : p.reason === 'sos' ? 'SOS' : 'Entrapment') : 'P0';
      banner.innerHTML = `● P0 · ${reason} · ${esc(short(first.id))}${floors}<small>since ${hms(p ? p.created_at : null)}${p0s.length > 1 ? ` · +${p0s.length - 1}` : ''}</small>`;
      banner.classList.add('show');
    } else {
      banner.classList.remove('show');
    }

    renderTiles();
    renderPiCard();
    renderFocus();
    renderFeed();
    renderMode();
  }

  function renderTiles() {
    const L = state.lifts.filter((l) => l.id !== BOX);
    if (!L.length) { $('k-grid').innerHTML = '<div class="k-wait">No lifts</div>'; return; }
    const sorted = [...L].sort((a, b) => (URGENCY[a.status] ?? 9) - (URGENCY[b.status] ?? 9));
    $('k-grid').innerHTML = sorted.map((l) => {
      const isFocus = l.id === state.focus;
      const isP0 = l.status === 'p0';
      const isPulse = state.ridePulseLift === l.id;
      // Sparkline: drift trend from cached trend data, or a drift-ratio bar.
      const trend = state.trends[l.id];
      const spk = trend && trend.length >= 2
        ? UL.charts.sparkline(trend.map((p) => ({ ratio: p.ratio })), { width: 56, height: 16 })
        : driftBar(l.drift_ratio);
      return `<div class="lt ${isFocus ? 'focus' : ''} ${isP0 ? 'p0' : ''} ${isPulse ? 'pulse-ride' : ''}"
                   data-lift="${esc(l.id)}">
        <div class="lt-top">
          <div class="g" style="background:${gradeBg(l.grade)}">${esc(l.grade)}</div>
          <div><div class="nm">${esc(short(l.id))}</div><div class="dr">${x2(l.drift_ratio)}×</div></div>
        </div>
        <div class="ago">${STATUS_ICON[l.status] || ''} ${ago(l.last_ride_at)}</div>
        <div class="spk">${spk}</div>
      </div>`;
    }).join('');

    // Attach tap handlers.
    $('k-grid').querySelectorAll('.lt').forEach((el) => {
      el.addEventListener('click', () => {
        const liftId = el.getAttribute('data-lift');
        if (liftId) focusLift(liftId);
      });
    });
  }

  function renderPiCard() {
    const S = state.summary;
    if (!S || !S.pi_lift) {
      $('k-pi-card').innerHTML = '<div class="k-h">Pi box</div><div class="k-wait">Waiting…</div>';
      return;
    }
    const pi = S.pi_lift;
    const online = pi.online;
    $('k-pi-card').innerHTML = `
      <div class="k-h">Pi box</div>
      <div class="pi-id">${esc(pi.id)} · ${esc(pi.box_id || '—')}</div>
      <div class="pi-status">${online ? '<span class="pi-online">● Online</span>' : '<span class="pi-offline">✕ Offline</span>'}
        · heard ${ago(pi.last_heartbeat)}</div>
      <div class="pi-status">queue ${pi.queue_count ?? 0}${pi.temp_c != null ? ' · ' + Number(pi.temp_c).toFixed(0) + '°C' : ''}</div>
      <div class="pi-label">SIMULATED rides · real heartbeat</div>`;
  }

  function renderFocus() {
    const f = state.full, l = state.lifts.find((x) => x.id === state.focus);
    if (!f || !l) {
      $('k-focus').innerHTML = `<div class="k-wait">Loading ${esc(short(state.focus))}…</div>`;
      return;
    }

    const need = f.baseline_min_samples || 20;
    const simulated = (f.real_rides || 0) < need;
    // When the forecast is over a year away or there is no rising trend,
    // the lift is stable — don't show a scary number or a fix marker.
    const stable = l.days_left == null || l.days_left > 365;
    const daysTxt = stable
      ? 'Stable · no fix forecast'
      : `~${Math.round(l.days_left)}d to fix`;
    const simTxt = simulated ? ' · sim history' : '';

    // Risk recommendation.
    let riskHtml = '<div class="s">No action needed</div>';
    if (f.risk_leaderboard && f.risk_leaderboard.length) {
      const top = f.risk_leaderboard[0];
      const partLabel = UL.charts.PART_META[top.part]?.label || top.part || '—';
      const action = !stable && l.days_left < 30
        ? `Schedule ${partLabel.toLowerCase()} service within ~${Math.round(l.days_left)} days`
        : `Monitor ${partLabel.toLowerCase()}`;
      riskHtml = `<div class="risk">${partLabel}${top.score != null ? ` (${x2(top.score)}×)` : ''}</div>
                  <div class="action">${action}</div>`;
    }

    // Box status.
    const b = f.box;
    const boxTag = state.focus === BOX ? '' : ' <span class="k-tag sim">SIM</span>';
    const boxHtml = b
      ? `<div class="v">${b.sensor_online ? '<span style="color:var(--ks-good)">● Online</span>' : '<span style="color:var(--ks-act)">✕ Offline</span>'}${boxTag}</div>
         <div class="s">heard ${ago(b.last_heartbeat)} · q${b.queue_count ?? 0}${b.temp_c != null ? ' · ' + Number(b.temp_c).toFixed(0) + '°C' : ''}</div>`
      : '<div class="s">No box</div>';

    // Latest ride.
    const lr = f.latest_ride;
    let rideSource;
    if (lr) {
      if (state.focus === BOX) rideSource = 'Pi';           // the Pi box's own rides
      else if (lr.simulated) rideSource = 'simulated';      // live simulator
      else rideSource = lr.source === 'box' ? 'box' : 'rider';
    }
    const rideHtml = lr
      ? `<div class="v">${hms(lr.time)} ${tag(!!lr.simulated)}</div>
         <div class="s">${lr.from_floor ?? '?'}→${lr.to_floor ?? '?'} · ${lr.trip_s != null ? x2(lr.trip_s) + 's' : ''} · ${rideSource}</div>`
      : '<div class="s">No rides</div>';

    const trendSimLabel = simulated ? true : false;
    $('k-focus').innerHTML = `
      <div class="k-ft">
        <span class="nm">Block ${esc(l.block)} · ${esc(l.name)}</span>
        ${pill(l.status)}
        <span class="gr">Grade ${esc(l.grade)} · ${x2(l.drift_ratio)}×</span>
        <span class="k-ai" title="Grade, forecast and risk call come from the U-Lift AI engine"><span class="dot"></span>AI</span>
        <span class="dl">${daysTxt}${simTxt}</span>
      </div>
      <div class="k-chart">${(f.trend || []).length >= 3
        ? UL.charts.trend(f.trend.slice(-30), { width: 620, height: 158, forecastDays: stable ? null : l.days_left, simulated: trendSimLabel, fontScale: 0.78 })
        : '<div class="k-wait">No trend yet</div>'}</div>
      <div class="k-bottom-row">
        <div class="k-mini"><div class="k-h">Top risk</div>${riskHtml}<div class="k-ai-src">called by <b>AI</b></div></div>
        <div class="k-mini"><div class="k-h">Box</div>${boxHtml}</div>
        <div class="k-mini"><div class="k-h">Latest ride</div>${rideHtml}</div>
      </div>`;
  }

  function renderFeed() {
    const rows = state.events.slice(0, 5).map((e) => {
      const icon = e.type === 'p0' ? '●' : e.type === 'ride' ? '↻' : e.type === 'workorder' ? 'W' : e.type === 'box_offline' ? '⚠' : '·';
      return `<div class="k-feed-row"><b>${hms(e.time)}</b> ${icon} ${esc(short(e.lift_id))} ${esc(e.detail || '')}${tag(e.simulated)}</div>`;
    });
    $('k-feed-list').innerHTML = rows.join('') || '<span class="k-wait">No events</span>';
  }

  function renderMode() {
    const el = $('k-mode');
    if (state.touchMode && Date.now() < state.touchUntil) {
      const left = Math.ceil((state.touchUntil - Date.now()) / 1000);
      el.textContent = `· touch ${left}s`;
    } else if (ROTATE_MS > 0) {
      el.textContent = '· auto';
    } else {
      el.textContent = '';
    }
  }

  function clock() {
    $('k-clock').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    renderMode();
    // Check touch timeout.
    if (state.touchMode && Date.now() >= state.touchUntil) {
      state.touchMode = false;
      refresh();
    }
  }

  /* ---- auto-reload on server restart ---- */
  let wsDropTime = 0;
  let lastVersion = null;

  // Check version on reconnect.
  UL.live.onState((s) => {
    if (s === 'reconnecting' || s === 'offline') {
      wsDropTime = Date.now();
    } else if (s === 'live') {
      if (wsDropTime && Date.now() - wsDropTime > 2000) {
        // WS was down > 2 s — check version.
        fetch('/api/version').then((r) => r.json()).then((v) => {
          if (lastVersion && v.server_version !== lastVersion) {
            location.reload();
          }
          lastVersion = v.server_version;
        }).catch(() => {});
      }
      wsDropTime = 0;
    }
  });

  /* ---- ride pulse animation ---- */
  UL.live.on('ride', (data) => {
    if (data && data.lift_id) {
      state.ridePulseLift = data.lift_id;
      setTimeout(() => { state.ridePulseLift = null; }, 700);
      // Only re-render tiles, not full refresh.
      renderTiles();
    }
  });

  /* ---- init ---- */
  window.addEventListener('resize', fit);
  fit();
  clock();
  setInterval(clock, 1000);
  UL.liveUI();

  // WS events trigger a refresh.
  ['ride', 'p0', 'p0_update', 'p0_resolved', 'grade', 'box_offline', 'box_back', 'workorder', 'proof', 'tick'].forEach((t) => UL.live.on(t, refreshSoon));

  // Auto-rotate.
  if (ROTATE_MS > 0) setInterval(advanceRotate, ROTATE_MS);

  // Periodic refresh (also covers WS downtime).
  setInterval(refresh, 5000);

  // Initial fetch + version stamp.
  fetch('/api/version').then((r) => r.json()).then((v) => { lastVersion = v.server_version; }).catch(() => {});
  refresh();
})();
