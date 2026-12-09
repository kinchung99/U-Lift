/* U-Lift live dashboard: digital twin, AI copilot, elevator model, sensors, edge nodes,
   forecast and live activity, all driven by the real API + WebSocket events. */
(function () {
  UL.navUI();
  UL.liveUI();
  const i = (n, c = 'ic') => UL.icon(n, c);
  const $ = (id) => document.getElementById(id);
  const T = UL.twin, C = UL.charts;
  const state = {
    lifts: [], decisions: [], wos: [], full: null, rides: [],
    selected: sessionStorage.getItem('ul:sel') || 'SAMPLE-B-L2',
    part: null, shownLift: null, shownFloor: null, twinSig: '', netSig: '', events: [], seeded: false
  };

  const nameOf = (l) => (l ? `Block ${l.block} ${l.name}` : '');
  const liftById = (id) => state.lifts.find((l) => l.id === id);
  const short = T.short;
  const STATUS = { good: ['pill-good', '✓ Good'], watch: ['pill-watch', '▲ Watch'], act_now: ['pill-act', '● Act now'], out_of_service: ['pill-out', '✕ Stopped'], sensor_offline: ['pill-neutral', 'Sensor offline'], p0: ['pill-p0', 'P0 entrapment'] };
  const pill = (s) => { const p = STATUS[s] || STATUS.good; return `<span class="pill ${p[0]}">${p[1]}</span>`; };
  const gradeStatus = (l) => (l.open_p0 > 0 ? 'p0' : l.stopped || l.grade === 'E' ? 'out_of_service' : ({ A: 'good', B: 'good', C: 'watch', D: 'act_now' })[l.grade] || 'good');
  const clock = (d) => new Date(d).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const ago = (iso) => { if (!iso) return '—'; const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000)); return s < 60 ? `${s} s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`; };
  const ratioPill = (r) => (r == null ? '<span class="pill pill-neutral">Not fitted</span>' : `<span class="pill ${r < 1.15 ? 'pill-good' : r < 1.3 ? 'pill-watch' : 'pill-act'}">${r.toFixed(2)}×</span>`);

  /* ---------------- data ---------------- */
  async function loadEstate() {
    try {
      const [l, d, w] = await Promise.all([UL.api.get('/api/lifts'), UL.api.get('/api/decisions'), UL.api.get('/api/workorders')]);
      state.lifts = l.data; state.decisions = d.data; state.wos = w.data;
      if (!liftById(state.selected) && state.lifts.length) state.selected = state.lifts[0].id;
    } catch {}
  }
  async function loadLift() {
    try {
      const [f, r] = await Promise.all([UL.api.get(`/api/lifts/${state.selected}/full`), UL.api.get(`/api/lifts/${state.selected}/rides?days=2`)]);
      state.full = f.data; state.rides = r.data;
    } catch {}
  }
  function baseFor(busy, origin = 'sim') {
    const m = {}, rows = (state.full?.baselines || []).filter((b) => (b.origin || 'sim') === origin);
    rows.forEach((b) => { if (b.busy === busy) m[b.metric] = b.normal; });
    rows.forEach((b) => { if (!(b.metric in m)) m[b.metric] = b.normal; });
    return m;
  }

  /* ---------------- header + stats ---------------- */
  function renderStats() {
    const L = state.lifts, total = L.length;
    const healthy = L.filter((l) => gradeStatus(l) === 'good').length;
    const attention = L.filter((l) => ['watch', 'act_now', 'p0'].includes(gradeStatus(l))).length;
    const boxed = L.filter((l) => l.box_id), online = boxed.filter((l) => l.sensor_online).length;
    const riders = L.reduce((a, l) => a + (l.rider_rides_24h || 0), 0);
    $('stats').innerHTML = [
      ['check', 'good', `${healthy}<small>/${total}</small>`, 'Lifts running well'],
      ['alert', attention ? 'warn' : '', attention, 'Need attention'],
      ['node', 'orange', `${online}<small>/${boxed.length}</small>`, 'Pi nodes online'],
      ['users', '', riders.toLocaleString(), 'Rider checks in 24 h']
    ].map(([ic, tone, v, k]) => `<div class="stat"><span class="ic-box ${tone}">${i(ic)}</span><div><div class="v">${v}</div><div class="k">${k}</div></div></div>`).join('');
    $('updated').textContent = `Updated ${clock(Date.now())}`;
    const p0 = L.filter((l) => l.open_p0 > 0);
    $('p0').className = 'p0-banner' + (p0.length ? ' show' : '');
    $('p0').innerHTML = p0.length ? `${i('sos', 'ic ic-lg')}<div><div class="t">Possible entrapment in ${p0.map(nameOf).join(', ')}</div><div class="small">The technician has been alerted.</div></div><a href="/tech/">Open rescue ›</a>` : '';
  }

  /* ---------------- digital twin ---------------- */
  function renderTwin() {
    const sig = state.lifts.map((l) => `${l.id}:${l.grade}:${l.status}:${l.sensor_online}:${l.open_p0}`).join('|');
    if (!$('twin-svg')) {
      $('twin').innerHTML = `
        <div class="twin-head"><div><h2>Digital twin</h2><div class="sub">Tap a lift car to inspect it</div></div>
          <div class="legend"><span><i class="dot dot-good"></i>Good</span><span><i class="dot dot-watch"></i>Watch</span><span><i class="dot dot-act"></i>Act now</span><span><i class="dot" style="background:#5A5A5A"></i>Stopped</span><span><i class="dot dot-orange"></i>Pi node</span></div></div>
        <div id="twin-svg"></div>
        <div class="twin-foot"><span id="twin-sel"></span><span>A packet flies to the 5G cell for every ride</span></div>`;
      $('twin-svg').addEventListener('click', (e) => { const c = e.target.closest('.car'); if (c) select(c.dataset.lift); });
      $('twin-svg').addEventListener('keydown', (e) => { const c = e.target.closest('.car'); if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); select(c.dataset.lift); } });
    }
    if (sig !== state.twinSig) { state.twinSig = sig; $('twin-svg').innerHTML = T.building(state.lifts, { selected: state.selected }); }
    markTwinSelection();
  }
  function markTwinSelection() {
    const root = $('twin-svg'); if (!root) return;
    root.querySelectorAll('.car').forEach((c) => {
      const on = c.dataset.lift === state.selected;
      c.classList.toggle('selected', on);
      c.querySelector('.car-body').setAttribute('stroke', on ? '#fff' : 'none');
      const shaft = c.previousElementSibling && c.previousElementSibling.previousElementSibling;
      if (shaft && shaft.classList.contains('shaft')) { shaft.setAttribute('stroke', on ? '#FF7300' : '#2a2a2a'); shaft.setAttribute('stroke-width', on ? 1.5 : 1); }
    });
    const l = liftById(state.selected);
    $('twin-sel').textContent = l ? `${nameOf(l)} selected` : '';
  }

  /* ---------------- AI copilot: insights ---------------- */
  function renderInsights() {
    const out = [];
    state.lifts.filter((l) => l.open_p0 > 0).forEach((l) => out.push({ tone: 'p0', l,
      text: 'Possible entrapment. The car stopped between floors. The technician has the rescue screen open.',
      facts: [`${l.serves_oku} elderly or OKU homes`], actions: `<a class="btn-danger btn-sm" href="/tech/">Open rescue</a>` }));
    state.decisions.forEach((d) => {
      const l = liftById(d.lift_id); if (!l) return;
      const sib = l.sibling_id && liftById(l.sibling_id);
      const when = d.days_left == null ? 'is drifting from its normal' : d.days_left <= 0.5 ? 'has reached the fix-now line' : `reaches the fix-now line in about ${Math.round(d.days_left)} days`;
      const wo = d.work_order;
      out.push({ tone: d.grade === 'D' ? 'act' : 'watch', l,
        text: `${d.likely_part || 'A part'} ${when}.${sib && ['A', 'B'].includes(sib.grade) ? ' Its sibling lift is normal, so it is this lift, not the building.' : ''}`,
        facts: [`Drift ${l.drift_ratio.toFixed(2)}×`, `${d.serves_oku} elderly or OKU homes`, `${l.rider_rides_24h} rider checks agree`],
        actions: `${wo && wo.status === 'draft' ? `<button class="btn-dark btn-sm" data-approve="${wo.id}">${i('check', 'ic ic-sm')} Approve ${wo.id}</button>` : wo ? `<span class="pill pill-orange">${wo.id} ${wo.status}</span>` : ''}
          <button class="btn-ghost btn-sm" data-why="${l.id}">Why?</button><button class="btn-ghost btn-sm" data-view="${l.id}">Inspect</button>` });
    });
    state.lifts.filter((l) => l.box_id && !l.sensor_online && !(l.open_p0 > 0)).forEach((l) => out.push({ tone: 'info', l,
      text: `Pi node is silent. ${l.rider_rides_24h} rider phones say the lift itself is fine, so this is a sensor fault, not a breakdown.`,
      facts: [], actions: `<button class="btn-ghost btn-sm" data-view="${l.id}">Inspect node</button>` }));

    const list = out.slice(0, 3);
    $('ai-badge').innerHTML = `${i('sparkle', 'ic ic-sm')} ${list.length ? `${list.length} to review` : 'All clear'}`;
    $('insights').innerHTML = list.length ? list.map((x, k) => `
      <div class="insight ${k === 0 ? 'top' : ''}" data-tone="${x.tone}" data-lift="${x.l.id}">
        <div class="i-head"><span class="grade-letter md g-${x.l.grade}">${x.tone === 'p0' ? '!' : x.l.grade}</span>
          <div><b>${nameOf(x.l)}</b><div class="muted">${x.tone === 'p0' ? 'Emergency' : x.tone === 'info' ? 'Sensor check' : x.tone === 'act' ? 'Act now' : 'Watch'}</div></div></div>
        <p>${x.text}</p>
        ${x.facts.length ? `<div class="facts">${x.facts.map((f) => `<span class="tag">${f}</span>`).join('')}</div>` : ''}
        <div class="flex wrap" style="gap:6px">${x.actions}</div>
      </div>`).join('')
      : `<div class="insight"><div class="i-head">${i('check', 'ic')}<b>All ${state.lifts.length} lifts are within their normal</b></div><p>The AI keeps learning each lift's rush-hour and quiet-hour normal.</p></div>`;
    renderSuggestions();
  }

  /* ---------------- AI copilot: chat ---------------- */
  const thread = $('thread');
  function addMsg(who, html, actions = []) {
    const el = document.createElement('div');
    el.className = `msg ${who}`;
    el.innerHTML = html + (actions.length ? `<div class="msg-actions">${actions.map((a) =>
      a.type === 'approve_work_order' ? `<button class="btn-dark btn-sm" data-approve="${a.id}">${i('check', 'ic ic-sm')} Approve ${a.id}</button>`
        : `<button class="btn-ghost btn-sm" data-view="${a.lift_id}">Inspect ${short(a.lift_id)}</button>`).join('')}</div>` : '');
    thread.appendChild(el);
    thread.scrollTop = thread.scrollHeight;
    return el;
  }
  // The WorkBuddy stub routes on keywords, so a why-question is sent in its canonical form.
  function normalise(q) {
    if (/which lift/i.test(q) || !/why|evidence|explain|flag/i.test(q)) return q;
    const full = /SAMPLE-[A-F]-L[12]/i.exec(q);
    const m = /block\s*([a-f])\s*(?:lift\s*)?([12])/i.exec(q) || /\b([a-f])\s?-?([12])\b/i.exec(q);
    const id = full ? full[0].toUpperCase() : m ? `SAMPLE-${m[1].toUpperCase()}-L${m[2]}` : state.selected;
    return `Why is ${id} flagged? Show evidence.`;
  }
  async function ask(q, shown = q) {
    if (!q.trim()) return;
    addMsg('me', shown);
    const wait = addMsg('ai typing', 'Checking the latest rides…');
    try {
      const r = await UL.api.post('/api/chat', { message: normalise(q) });
      wait.remove();
      addMsg('ai', r.reply, r.actions || []);
    } catch { wait.remove(); addMsg('ai', 'I could not reach the U-Lift cloud. Check the 5G link and ask again.'); }
  }
  function renderSuggestions() {
    const top = state.decisions[0];
    const items = [['Which lift needs attention this week?', 'Which lift needs attention this week?']];
    if (top) items.push([`Why is ${short(top.lift_id)} flagged?`, `Why is ${top.lift_id} flagged? Show evidence.`]);
    if (state.wos.some((w) => w.status === 'draft')) items.push(['Approve the next work order', 'Approve the next work order']);
    $('suggest').innerHTML = items.map(([label, q]) => `<button type="button" data-q="${q}">${label}</button>`).join('');
  }
  $('ask-btn').innerHTML = i('send', 'ic ic-sm');
  $('ask').addEventListener('submit', (e) => { e.preventDefault(); const v = $('ask-in').value; $('ask-in').value = ''; ask(v); });
  $('suggest').addEventListener('click', (e) => { const b = e.target.closest('[data-q]'); if (b) ask(b.dataset.q, b.textContent); });
  addMsg('ai', 'I check every ride against each lift\'s own normal. Ask me which lift needs work, why, or to book a repair. A person always approves.');

  // Shared actions across insights + chat
  $('copilot').addEventListener('click', async (e) => {
    const ap = e.target.closest('[data-approve]'), why = e.target.closest('[data-why]'), view = e.target.closest('[data-view]');
    if (ap) {
      ap.disabled = true;
      try {
        await UL.api.post(`/api/workorders/${ap.dataset.approve}/approve`, { approved_by: 'JMB (dashboard)' });
        addMsg('ai', `Booked. ${ap.dataset.approve} is approved and residents get a notice in English, BM and 中文.`);
      } catch { addMsg('ai', `Could not approve ${ap.dataset.approve}. Try again from the JMB view.`); }
      schedule();
    }
    if (why) ask(`Why is ${why.dataset.why} flagged? Show evidence.`, `Why is ${short(why.dataset.why)} flagged?`);
    if (view) select(view.dataset.view, true);
  });

  /* ---------------- elevator model ---------------- */
  function partNote(r) {
    if (!r) return '';
    const s = r.score != null ? `${r.score.toFixed(2)}×` : '';
    return r.status === 'high' ? `<b>${r.label}</b> reads ${s} its normal. Inspect and replace it first; caught now it is a cheap part.`
      : r.status === 'medium' ? `<b>${r.label}</b> is at ${s} normal. Check it on the next visit.`
      : r.status === 'no_data' ? `<b>${r.label}</b> is not measured by this Pi yet. Rider reports cover it.`
      : `<b>${r.label}</b> is normal at ${s}.`;
  }
  function renderElevator() {
    const f = state.full; if (!f) return;
    const l = f.lift, risks = f.risk_leaderboard || [];
    if (!state.part || !risks.some((r) => r.part === state.part)) state.part = risks[0] && risks[0].part;
    const floor = f.latest_ride && f.latest_ride.to_floor != null ? f.latest_ride.to_floor : 0;
    const same = state.shownLift === l.id;
    const st = f.p0 ? 'p0' : f.box && !f.box.sensor_online ? 'sensor_offline' : gradeStatus(l);
    $('elevator-card').innerHTML = `
      <div class="card-head"><div><h3>${nameOf(l)}</h3><div class="sub">Last stop: ${floor === 0 ? 'ground floor' : `floor ${floor}`}</div></div>${pill(st)}</div>
      <div class="elev-wrap">
        <div class="elev" id="elev">${T.elevator(f, { part: state.part, floor: same && state.shownFloor != null ? state.shownFloor : floor })}</div>
        <div><div class="small muted mb8">Parts by AI wear risk</div><div class="part-list" id="parts">${T.partList(f, state.part)}</div>
          <div class="part-note" id="part-note">${partNote(risks.find((r) => r.part === state.part))}</div></div>
      </div>`;
    if (same && state.shownFloor !== floor) requestAnimationFrame(() => requestAnimationFrame(() => T.moveTo($('elev'), f, floor)));
    state.shownLift = l.id; state.shownFloor = floor;
  }
  $('elevator-card').addEventListener('click', (e) => {
    const p = e.target.closest('[data-part]'); if (!p || !state.full) return;
    state.part = p.dataset.part;
    $('elevator-card').querySelectorAll('[data-part]').forEach((x) => x.classList.toggle('sel', x.dataset.part === state.part));
    $('part-note').innerHTML = partNote(state.full.risk_leaderboard.find((r) => r.part === state.part));
  });

  /* ---------------- sensors ---------------- */
  const SENSORS = [
    ['start_jerk', 'Start jerk', 'activity', '', 2], ['stop_jolt', 'Stop jolt', 'activity', '', 2],
    ['shake_rms', 'Shaft shake', 'wave', 'g', 3], ['door_jolt', 'Door jolt', 'door', '', 2],
    ['top_speed_mps', 'Top speed', 'gauge', 'm/s', 2], ['door_sound_db', 'Door sound', 'mic', 'dB', 1]
  ];
  function renderSensors() {
    const f = state.full; if (!f) return;
    const ride = f.latest_ride;
    const rides = state.rides.slice(-30);
    // Each tile shows the newest ride that measured it (rider phones carry no door readings).
    const latest = (k) => { for (let n = state.rides.length - 1; n >= 0; n--) if (state.rides[n][k] != null) return state.rides[n]; return ride && ride[k] != null ? ride : null; };
    $('sensors-card').innerHTML = `
      <div class="card-head"><div><h3>Sensors</h3><div class="sub">${ride ? 'Newest reading of each signal, against this lift\'s normal' : 'Waiting for the first ride'}</div></div>
        ${ride ? (ride.simulated ? '<span class="pill pill-sim">Simulated</span>' : '<span class="pill pill-real">Real</span>') : ''}</div>
      <div class="sensor-grid">${SENSORS.map(([k, label, ic, unit, dp]) => {
        const src = latest(k), v = src ? src[k] : null, b = src ? baseFor(src.busy ? 1 : 0, src.simulated ? 'sim' : 'real')[k] : null;
        const r = v != null && b ? v / b : null;
        const series = rides.map((x) => { const bb = baseFor(x.busy ? 1 : 0, x.simulated ? 'sim' : 'real')[k]; return x[k] != null && bb ? x[k] / bb : null; });
        return `<div class="sensor ${v == null ? 'na' : ''}">
          <div class="s-top"><span class="flex" style="gap:6px">${i(ic)}${label}</span>${ratioPill(r)}</div>
          <div class="s-val">${v == null ? 'Not on this box' : Number(v).toFixed(dp)}${v != null && unit ? `<small>${unit}</small>` : ''}</div>
          ${T.spark(series)}
        </div>`;
      }).join('')}</div>
      <div class="muted small mt16">Motion from the MPU-6050, speed from the BMP390 barometer, sound levels from the USB mic. No audio is kept.</div>`;
  }

  /* ---------------- edge nodes ---------------- */
  function renderNodes() {
    const sig = state.lifts.map((l) => `${l.id}:${l.grade}:${l.sensor_online}:${l.open_p0}`).join('|') + state.selected;
    if (sig !== state.netSig) { state.netSig = sig; $('netmap').innerHTML = T.netmap(state.lifts, { selected: state.selected }); }
    const boxed = state.lifts.filter((l) => l.box_id);
    $('nodes-count').textContent = `${boxed.filter((l) => l.sensor_online).length} of ${boxed.length} online`;
    renderNodeDetail();
  }
  function renderNodeDetail() {
    const f = state.full; if (!f) return;
    const b = f.box, l = f.lift, on = b && b.sensor_online;
    $('node-detail').innerHTML = b ? `
      <div class="hw-banner ${on ? '' : 'off'}">
        <img src="/assets/visuals/ulift-box-studio.jpg" alt="U-Lift Raspberry Pi 5 edge node">
        <div class="hw-meta">
          <div><div class="hw-id">${b.id}</div><div class="hw-sub">Pi 5 node on ${nameOf(l)}</div></div>
          ${on ? '<span class="pill pill-good">● Online</span>' : '<span class="pill pill-act">Offline</span>'}
        </div>
      </div>
      <div class="kv"><span>Last check-in</span><b id="nd-ago" data-t="${b.last_heartbeat || ''}">${ago(b.last_heartbeat)}</b></div>
      <div class="kv"><span>Firmware</span><b>${b.fw || '—'}</b></div>
      <div class="kv"><span>Board temperature</span><b>${b.temp_c != null ? `${b.temp_c} °C` : '—'}</b></div>
      <div class="kv"><span>Rides waiting to send</span><b>${b.queue_count ?? 0}</b></div>
      ${on ? '' : `<div class="card-highlight mt8 small"><b class="ink">${f.rider_rides_24h} rider phones</b> still report rides, so the lift reads OK while the node is checked.</div>`}`
      : `<div class="nd-head"><span class="nd-ic off">${i('chip', 'ic ic-lg')}</span><div><b class="ink">No Pi fitted</b><div class="small muted">${nameOf(l)} is checked by rider phones only</div></div></div>`;
  }
  $('netmap').addEventListener('click', (e) => { const n = e.target.closest('.node'); if (n) select(n.dataset.lift); });
  $('netmap').addEventListener('keydown', (e) => { const n = e.target.closest('.node'); if (n && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); select(n.dataset.lift); } });
  setInterval(() => { const el = $('nd-ago'); if (el && el.dataset.t) el.textContent = ago(el.dataset.t); }, 1000);

  /* ---------------- forecast ---------------- */
  function renderForecast() {
    const f = state.full; if (!f) return;
    const dl = f.forecast_days_left;
    $('forecast-card').innerHTML = `
      <div class="card-head"><div><h3>Wear forecast</h3><div class="sub">${nameOf(f.lift)}: the worst signal each day, against its own normal</div></div>
        <div class="flex wrap" style="gap:6px"><span class="tag">Drift ${f.lift.drift_ratio.toFixed(2)}×</span>${dl == null ? '<span class="pill pill-good">Within normal</span>' : dl < 1 ? '<span class="pill pill-act">At the fix-now line</span>' : `<span class="pill pill-orange">Fix-now in ~${Math.round(dl)} days</span>`}</div></div>
      ${C.trend(f.trend, { forecastDays: dl, width: 920, height: 250 })}`;
  }

  /* ---------------- live activity ---------------- */
  function addEvent(key, tone, icon, html) {
    const top = state.events[0];
    if (top && top.key === key && Date.now() - top.t < 5000) { top.n++; top.t = Date.now(); }
    else state.events.unshift({ key, tone, icon, html, t: Date.now(), n: 1, fresh: true });
    state.events = state.events.slice(0, 8);
    renderFeed();
  }
  function renderFeed() {
    $('feed').innerHTML = state.events.length ? state.events.map((e) => `
      <div class="ev ${e.fresh ? 'new' : ''}"><span class="ev-ic ${e.tone}">${i(e.icon)}</span>
        <span>${e.html}${e.n > 1 ? ` <span class="muted">×${e.n}</span>` : ''}</span><time>${clock(e.t)}</time></div>`).join('')
      : '<p class="muted small">Waiting for the next ride. Run the demo or open the Studio to send one.</p>';
    state.events.forEach((e) => { e.fresh = false; });
  }
  function seedFeed() {
    if (state.seeded) return; state.seeded = true;
    state.rides.slice(-4).forEach((r) => state.events.unshift({ key: `seed${r.id}`, tone: '', icon: 'elevator', t: Date.parse(r.time), n: 1,
      html: `<b>${short(r.lift_id)}</b> ride checked by ${r.source === 'box' ? 'its Pi node' : 'a rider phone'}` }));
    renderFeed();
  }

  /* ---------------- orchestration ---------------- */
  function renderAll() {
    renderStats(); renderTwin(); renderInsights(); renderNodes();
    renderElevator(); renderSensors(); renderForecast(); seedFeed();
  }
  async function refresh() { await loadEstate(); await loadLift(); renderAll(); }
  let timer = null;
  function schedule() { clearTimeout(timer); timer = setTimeout(refresh, 450); }
  async function select(id, scroll) {
    if (!id || id === state.selected) { if (scroll) $('elevator-card').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    state.selected = id; state.part = null; sessionStorage.setItem('ul:sel', id);
    markTwinSelection(); renderNodes();
    await loadLift(); renderElevator(); renderSensors(); renderForecast(); renderNodeDetail();
    if (scroll) $('elevator-card').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  UL.live.on('ride', (d) => {
    T.pulse($('twin-svg'), d.lift_id); T.ping($('netmap'), d.lift_id);
    if (d.rides > 1) addEvent(`rush${d.lift_id}${Date.now()}`, 'orange', 'users', `<b>${d.rides}</b> rush-hour rides from <b>${short(d.lift_id)}</b>, still grade ${d.grade} <span class="muted">(sim)</span>`);
    else addEvent(`ride${d.lift_id}${d.source}`, d.source === 'box' ? 'orange' : '', 'elevator',
      `<b>${short(d.lift_id)}</b> ride checked by ${d.source === 'box' ? 'its Pi node' : 'a rider phone'}, grade ${d.grade}${d.simulated ? ' <span class="muted">(sim)</span>' : ''}`);
    schedule();
  });
  UL.live.on('heartbeat', (d) => {
    T.ping($('netmap'), d.lift_id);
    const l = liftById(d.lift_id);
    if (l && !l.sensor_online) { addEvent(`hb${d.lift_id}`, 'green', 'chip', `<b>Pi ${short(d.lift_id)}</b> is back online`); schedule(); }
  });
  UL.live.on('box_offline', (d) => { addEvent(`off${d.lift_id}`, 'red', 'chip', `<b>Pi ${short(d.lift_id)}</b> went silent. Lift OK per ${d.rider_rides_24h} rider rides`); schedule(); });
  UL.live.on('grade', (d) => { addEvent(`g${d.lift_id}${d.grade}`, ['C', 'D', 'E'].includes(d.grade) ? 'orange' : 'green', 'sparkle', `AI regraded <b>${short(d.lift_id)}</b> to ${d.grade}`); schedule(); });
  UL.live.on('workorder', (d) => { addEvent(`wo${d.id}${d.status}`, 'orange', 'wrench', `<b>${d.id}</b> ${d.status === 'draft' ? 'drafted by the AI' : d.status}`); schedule(); });
  UL.live.on('proof', (d) => { if (d.result === 'pending') return schedule(); addEvent(`pf${d.work_order_id}${d.result}`, d.result === 'verified' ? 'green' : 'red', 'check', `Repair <b>${d.work_order_id}</b> ${d.result === 'verified' ? 'verified, payment released' : 'held, readings still high'}`); schedule(); });
  UL.live.on('p0', (d) => { addEvent(`p0${d.alert_id}`, 'red', 'sos', `<b>P0</b> possible entrapment in ${short(d.lift_id)}`); schedule(); });
  UL.live.on('p0_update', () => addEvent(`p0u${Date.now()}`, 'orange', 'wrench', 'Technician is on the way'));
  UL.live.on('p0_resolved', () => { addEvent(`p0r${Date.now()}`, 'green', 'check', 'P0 cleared, everyone is out'); schedule(); });
  UL.live.on('reset', () => { addEvent(`reset${Date.now()}`, '', 'refresh', 'Demo data reset'); state.twinSig = ''; schedule(); });
  UL.live.on('tick', schedule);
  document.addEventListener('demo-step', schedule);

  // Hook for the guided demo: focus a lift before pointing at what changed.
  UL.dash = { select, refresh };
  refresh();
})();
