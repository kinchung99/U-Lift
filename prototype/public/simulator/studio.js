/* U-Lift Hardware Studio — Hardware Input »» 5G Data Pipe »» 3 Apps Reacting Live.
   Every control hits the real backend; WebSocket events (from the studio OR a real Pi 5 /
   ESP32-S3) light the pipe and refresh the three app previews. */
(function () {
  UL.navUI();
  const i = (n, c = 'ic') => UL.icon(n, c);
  const $ = (id) => document.getElementById(id);
  const fmt = (v, u = '') => (v == null ? '—' : `${Number(v).toFixed(2)}${u}`);
  const BLOCKS = ['A', 'B', 'C', 'D', 'E', 'F'];
  const S = { block: 'B', no: 2, liftId: 'SAMPLE-B-L2', full: null, lift: null, wos: [], piOn: true, rush: false,
    sliders: { door_jolt: 1.0, start_jerk: 1.0, shake_rms: 1.0, top_speed_mps: 1.0 }, riders: 4, floor: 2, p0: null, hbTimer: null, floorTimer: null };
  const SLIDERS = [
    ['door_jolt', 'Door jolt', 0.8, 2.3, 1.0], ['start_jerk', 'Start-up jerk', 0.8, 2.3, 1.0],
    ['shake_rms', 'Shaft shake', 0.8, 2.2, 1.0], ['top_speed_mps', 'Top speed', 0.7, 1.1, 1.0]
  ];
  const STATUS = { good: ['pill-good', '✓ Good'], watch: ['pill-watch', '▲ Watch'], act_now: ['pill-act', '● Act now'], out_of_service: ['pill-out', '✕ Stopped'], sensor_offline: ['pill-neutral', '⚠ Sensor offline'], p0: ['pill-p0', 'P0'] };
  const pill = (s) => { const p = STATUS[s] || STATUS.good; return `<span class="pill ${p[0]}">${p[1]}</span>`; };
  const COND = { good: 'cond_good', watch: 'cond_watch', act_now: 'cond_act', out_of_service: 'cond_out', sensor_offline: 'cond_good', p0: 'cond_act' };

  /* ---------- 5G pipe ---------- */
  const lightTimers = {};
  function light(id, ms = 1600) {
    const el = $(id); if (!el) return;
    el.classList.add('on'); clearTimeout(lightTimers[id]);
    lightTimers[id] = setTimeout(() => el.classList.remove('on'), ms);
  }
  function packet(method, path, body, status, real) {
    $('pkt-badge').className = `pill ${real ? 'pill-real' : 'pill-sim'}`;
    $('pkt-badge').textContent = real ? 'REAL' : 'SIMULATED';
    const json = JSON.stringify(body, null, 1).replace(/"([^"]+)":/g, '<span class="k">"$1"</span>:').replace(/\n\s*/g, ' ').replace(/^{|}$/g, '');
    $('pkt').innerHTML = `<span class="k">${method}</span> ${path}\n{ ${json} }\n→ <span class="k">${status}</span> · ~${Math.round(JSON.stringify(body).length / 10) * 10} bytes`;
  }

  /* ---------- controls ---------- */
  $('block').innerHTML = BLOCKS.map((b) => `<option ${b === S.block ? 'selected' : ''}>${b}</option>`).join('');
  $('liftNo').innerHTML = [1, 2].map((n) => `<option value="${n}" ${n === S.no ? 'selected' : ''}>Lift ${n}</option>`).join('');
  $('block').onchange = (e) => { S.block = e.target.value; pick(); };
  $('liftNo').onchange = (e) => { S.no = Number(e.target.value); pick(); };
  function pick() { S.liftId = `SAMPLE-${S.block}-L${S.no}`; refresh(); heartbeat(); }

  $('sliders').innerHTML = SLIDERS.map(([k, label, min, max, step]) => `
    <div class="slider"><div class="sl"><span>${label}</span><span class="mono" id="v-${k}">${S.sliders[k].toFixed(2)}×</span></div>
      <input type="range" min="${min}" max="${max}" step="0.05" value="${S.sliders[k]}" data-k="${k}"></div>`).join('') + `
    <div class="slider"><div class="sl"><span>Active rider phones / QR check-ins</span><span class="mono" id="v-riders">${S.riders}</span></div>
      <input type="range" min="0" max="40" step="1" value="${S.riders}" data-k="riders"></div>`;
  $('sliders').querySelectorAll('input').forEach((r) => r.oninput = () => {
    const k = r.dataset.k;
    if (k === 'riders') { S.riders = Number(r.value); $('v-riders').textContent = S.riders; }
    else { S.sliders[k] = Number(r.value); $(`v-${k}`).textContent = S.sliders[k].toFixed(2) + '×'; }
  });
  const setSwitch = (id, on) => { document.getElementById(id.replace('#', '')).className = 'switch' + (on ? ' on' : ''); };
  setSwitch('#sw-pi', true);
  $('sw-pi').onclick = async () => { S.piOn = !S.piOn; setSwitch('#sw-pi', S.piOn); heartbeat(); };
  $('sw-rush').onclick = () => { S.rush = !S.rush; setSwitch('#sw-rush', S.rush); };
  $('send-ride').innerHTML = `${i('signal')} Send Ride over 5G`;
  $('send-ride').onclick = () => sendRide();
  $('send-note').textContent = 'Sends a real ride to the AI: grades, risk leaderboard and forecasts update on every open screen.';

  /* ---------- actions (all real endpoints) ---------- */
  async function post(path, body = {}) {
    try { const r = await UL.api.post(path, body); return { ok: true, status: 200, body: r }; }
    catch (e) { return { ok: false, status: (e.message.match(/\d+/) || [0])[0], body: { error: e.message } }; }
  }
  async function heartbeat() {
    clearInterval(S.hbTimer);
    if (!S.piOn) {
      const r = await post('/api/demo/boxoffline', { lift_id: S.liftId });
      light('m-hb', 3000); packet('POST', '/api/heartbeat', { box: 'pi5', lift: S.liftId, state: 'offline_buffer — no heartbeat 30 s' }, 'sensor_offline', false);
      return refresh();
    }
    const beat = async () => {
      const r = await post('/api/demo/hb', { lift_id: S.liftId, fw: '0.3.0', temp_c: 41, queue_count: 0, state: 'riding' });
      light('m-hb'); packet('POST', '/api/heartbeat', { box_id: 'box-b-l2', lift_id: S.liftId, fw: '0.3.0', temp_c: 41, queue_count: 0 }, r.ok ? '200 online' : r.status, false);
    };
    await beat(); S.hbTimer = setInterval(beat, 10_000);
  }
  async function sendRide() {
    const body = { lift_id: S.liftId, mult: { ...S.sliders }, busy: S.rush };
    const r = await post('/api/demo/ride', body);
    light('m-rides');
    packet('POST', '/api/rides', { lift_id: S.liftId, source: 'box', busy: S.rush, door_jolt: `${S.sliders.door_jolt.toFixed(2)}×`, start_jerk: `${S.sliders.start_jerk.toFixed(2)}×`, shake_rms: `${S.sliders.shake_rms.toFixed(2)}×`, top_speed_mps: `${S.sliders.top_speed_mps.toFixed(2)}×`, door_open_s: null, door_sound_db: null }, r.ok ? '201 created' : r.status, false);
    // Active rider phones send their own summaries through the real public rides endpoint.
    for (let k = 0; k < S.riders; k++) {
      setTimeout(async () => {
        const rr = await post('/api/rides', { lift_id: S.liftId, source: 'rider', simulated: true, msg_id: `studio-rider-${Date.now()}-${k}`,
          trip_s: 30, top_speed_mps: 1.0, start_jerk: 0.8 * S.sliders.start_jerk, stop_jolt: 0.6, shake_rms: 0.03 * S.sliders.shake_rms, busy: S.rush });
        light('m-rides');
      }, k * 70);
    }
    refresh();
  }
  const PRESETS = [
    ['Normal Ride', async () => { Object.keys(S.sliders).forEach((k) => S.sliders[k] = 1); syncSliders(); S.rush = false; setSwitch('#sw-rush', false); sendRide(); }],
    ['8 AM Rush', async () => { S.rush = true; S.sliders.shake_rms = 1.15; syncSliders(); setSwitch('#sw-rush', true); for (let k = 0; k < 8; k++) setTimeout(sendRide, k * 220); }],
    ['Unplug Box', async () => { S.piOn = false; setSwitch('#sw-pi', false); heartbeat(); }],
    ['Door Roller Wear', async () => { const r = await post('/api/demo/wear', { lift_id: S.liftId }); light('m-rides', 3000); packet('POST', '/api/rides', { lift_id: S.liftId, source: 'box', door_jolt: '1.5× → 2.3× over 10 days', busy: false }, r.ok ? '201 ×40 · grades ' + (r.body.grades || []).join('→') : r.status, false); refresh(); }],
    ['Brake Wear', async () => { for (let k = 0; k < 12; k++) { setTimeout(() => { S.sliders.start_jerk = 1.1 + k * 0.1; syncSliders(); sendRide(); }, k * 260); } }],
    ['Fake Fix (Held)', async () => { const r = await post('/api/demo/fakefix', { phase: 1, lift_id: S.liftId }); light('m-rides', 3000); packet('POST', '/api/workorders/{id}/fixed', { lift_id: S.liftId, result: r.body.result || r.body.error }, r.ok ? '200' : r.status, false); refresh(); }],
    ['Real Fix (Verified)', async () => { const r = await post('/api/demo/fakefix', { phase: 2, lift_id: S.liftId }); light('m-rides', 3000); packet('POST', '/api/rides', { lift_id: S.liftId, source: 'box', result: r.body.result, payment: r.body.payment }, r.ok ? '200' : r.status, false); refresh(); }],
    ['Trigger P0 Entrapment', async () => { const r = await post('/api/demo/p0', { lift_id: S.liftId }); light('m-p0', 4000); packet('POST', '/api/alerts/p0', { lift_id: S.liftId, reason: 'test', between_floors: [11, 12], car_power: 'on', phones_in_car: 1 }, r.ok ? '201 · pushed to 3 apps' : r.status, false); }],
    ['Reset All', async () => { await post('/api/demo/reset'); S.piOn = true; setSwitch('#sw-pi', true); packet('POST', '/api/demo/reset', { reseed: true }, '200', false); heartbeat(); refresh(); }]
  ];
  $('presets').innerHTML = PRESETS.map(([label], k) => `<button class="tab" data-p="${k}">${label}</button>`).join('');
  $('presets').querySelectorAll('[data-p]').forEach((b) => b.onclick = () => PRESETS[Number(b.dataset.p)][1]());
  function syncSliders() {
    SLIDERS.forEach(([k]) => { const el = $('sliders').querySelector(`[data-k="${k}"]`); el.value = S.sliders[k]; $(`v-${k}`).textContent = S.sliders[k].toFixed(2) + '×'; });
  }

  /* ---------- data + render ---------- */
  async function refresh() {
    try {
      S.full = (await UL.api.get(`/api/lifts/${S.liftId}/full`)).data;
      S.lift = S.full.lift;
      S.wos = (await UL.api.get('/api/workorders')).data;
      S.p0 = S.full.p0 ? { ...S.full.p0, between_floors: S.full.p0.between_floors ? JSON.parse(S.full.p0.between_floors) : null } : null;
    } catch { return; }
    render();
  }
  function statusOf() {
    const box = S.full.box;
    return S.p0 ? 'p0' : box && !box.sensor_online ? 'sensor_offline' : S.lift.stopped ? 'out_of_service' : ({ A: 'good', B: 'good', C: 'watch', D: 'act_now', E: 'out_of_service' })[S.lift.grade] || 'good';
  }
  function render() {
    const f = S.full, l = S.lift, st = statusOf(), box = f.box, top = f.risk_leaderboard[0];
    $('ctl-title').innerHTML = `${i('elevator')} Virtual Lift · Pi 5 Controller`;
    $('lift-grade').innerHTML = `<span class="grade-letter g-${l.grade}">${l.grade}</span>`;
    $('car-grade').className = `grade-letter g-${l.grade}`; $('car-grade').style.cssText = 'width:26px;height:26px;font-size:13px'; $('car-grade').textContent = l.grade;
    $('lift-status').innerHTML = pill(st);
    const esp = $('esp'); esp.className = 'esp ' + (st === 'p0' ? 'p0' : st === 'act_now' || st === 'out_of_service' ? 'act' : st === 'watch' ? 'watch' : st === 'sensor_offline' ? 'off' : '');
    $('esp-txt').textContent = st === 'sensor_offline' ? 'ESP32-S3 room light · sensor offline (grey)' : `ESP32-S3 room light · ${st.replace('_', ' ')}`;
    const ride = f.latest_ride, base = {}; (f.baselines || []).forEach((b) => { if (b.busy === 0) base[b.metric] = b.normal; });
    const ratios = ride ? [['Start', 'start_jerk'], ['Stop', 'stop_jolt'], ['Shake', 'shake_rms'], ['Door', 'door_jolt'], ['Speed', 'top_speed_mps']].map(([k, m]) => ride[m] != null && base[m] ? ride[m] / base[m] : null) : [null, null, null, null, null];
    const wo = S.wos.find((w) => w.lift_id === l.id && ['draft', 'approved', 'fixed', 'held', 'verified'].includes(w.status));
    const needsApproval = wo && wo.status === 'draft';
    const proof = wo && wo.proof ? wo.proof.result : 'none';
    const booked = f.work_orders.find((w) => ['approved', 'fixed'].includes(w.status));
    const lang = (k) => UL.i18n.t(k);

    $('apps').innerHTML = `
      <div class="pv"><div class="ph">${i('ops')}<h3>JMB Manager</h3><a class="link" href="/manager/">Open JMB ›</a></div>
        <div class="flex mb8"><span class="grade-letter g-${l.grade}" style="width:34px;height:34px;font-size:15px">${l.grade}</span>${pill(st)}<span class="small muted">drift ${l.drift_ratio.toFixed(2)}×</span></div>
        <div class="between" style="padding:6px 0;border-bottom:1px solid var(--ul-line)"><span class="small">#1 mechanical risk</span><b style="color:var(--ul-ink)">${top.label}${top.score != null ? ` · ${top.score.toFixed(2)}×` : ''}</b></div>
        <div class="between" style="padding:6px 0;border-bottom:1px solid var(--ul-line)"><span class="small">Days left to fix-now</span><b style="color:var(--ul-ink)">${l.days_left != null ? `~${Math.round(l.days_left)} days` : '—'}</b></div>
        <div class="between" style="padding:6px 0;border-bottom:1px solid var(--ul-line)"><span class="small">Pi box</span><b style="color:var(--ul-ink)">${box && box.sensor_online ? '● Online' : '✕ Sensor offline'}</b></div>
        <div class="between" style="padding:6px 0"><span class="small">Work order</span>${needsApproval ? '<span class="pill pill-orange">Awaiting approval</span>' : wo ? `<span class="pill pill-neutral">${wo.id} · ${wo.status}</span>` : '<span class="pill pill-neutral">None</span>'}</div>
        ${st === 'sensor_offline' ? `<div class="card-highlight mt8" style="padding:10px"><div class="small" style="font-weight:700">${i('users', 'ic ic-sm')} Sensor offline — lift OK per ${f.rider_rides_24h} rider rides</div></div>` : ''}</div>

      <div class="pv ${S.p0 ? 'p0' : ''}"><div class="ph">${i('wrench')}<h3>Technician</h3><a class="link" href="/tech/">Open Tech ›</a></div>
        ${S.p0 ? `<div class="pill" style="background:#fff;color:var(--ul-crimson)">P0 · POSSIBLE ENTRAPMENT</div>
          <div class="timer" id="pv-timer">00:00</div>
          <div class="small">between floors ${(S.p0.between_floors || []).join(' and ') || '—'} · car power on · 1 phone in car</div>
          <div class="flex mt16" style="gap:8px;flex-wrap:wrap"><button class="btn-light" style="width:auto;margin:0;font-size:14px;padding:10px 16px" onclick="UL.studio.enroute()">${i('check', 'ic ic-sm')} I'm on my way</button>
            <button class="btn-outline" style="width:auto;margin:0;font-size:14px;padding:10px 16px" onclick="UL.studio.clear()">${i('check', 'ic ic-sm')} Clear P0</button></div>`
        : `<div class="flex mb8"><span class="pill ${wo ? 'pill-orange' : 'pill-neutral'}">${wo ? `${wo.id} · ${wo.status}` : 'Monitoring — no open job'}</span></div>
          <div class="between" style="padding:6px 0;border-bottom:1px solid var(--ul-line)"><span class="small">#1 part to check</span><b style="color:var(--ul-ink)">${top.label}</b></div>
          <div class="small mt8" style="font-weight:700">Latest ride signals <span class="muted">(1.0× = normal)</span></div>
          <div class="spark5">${ratios.map((r, k) => `<span class="${r == null ? 'na' : r >= 1.3 ? 'hot' : ''}" style="height:${r == null ? 4 : Math.min(r / 2, 1) * 100}%" title="${['Start', 'Stop', 'Shake', 'Door', 'Speed'][k]} ${r == null ? '—' : r.toFixed(2) + '×'}"></span>`).join('')}</div>
          <div class="between mt8"><span class="small">Repair proof</span>${proof === 'verified' ? '<span class="pill pill-good">✓ Verified · payment Released</span>' : proof === 'held' ? '<span class="pill pill-act">Held · payment withheld</span>' : '<span class="pill pill-neutral">—</span>'}</div>`}</div>

      <div class="pv"><div class="ph">${i('qr')}<h3>Resident · QR Passport</h3><a class="link" href="/resident/">Open Resident ›</a></div>
        <div class="lang3">${(() => { const prev = UL.i18n.lang; const html = ['en', 'ms', 'zh'].map((lg) => { UL.i18n.set(lg); return `<div><span class="tag">${lg.toUpperCase()}</span><span>${UL.i18n.t(COND[st])}</span></div>`; }).join(''); UL.i18n.set(prev); return html; })()}</div>
        <div class="card-highlight mt8" style="padding:10px"><div class="small" style="font-weight:700">${i('calendar', 'ic ic-sm')} ${booked ? `Fix booked — ${booked.slot}. Use the other lift.` : 'No fix booked yet'}</div></div>
        <div class="between mt8"><span class="small">Recent ride comfort</span><b style="color:var(--ul-ink)">${ride && ride.shake_rms != null ? (ride.shake_rms < 0.035 ? 'Smooth' : ride.shake_rms < 0.045 ? 'A bit bumpy' : 'Rough') : '—'}</b></div>
        <button class="btn-danger mt8" style="width:100%;font-size:14px" onclick="UL.studio.sos()">${i('sos', 'ic ic-sm')} Simulate Trapped QR SOS</button></div>`;
    tickP0();
  }
  let p0Timer = null;
  function tickP0() {
    clearInterval(p0Timer);
    if (!S.p0) return;
    p0Timer = setInterval(() => { const el = $('pv-timer'); if (!el) return;
      const s = Math.floor((Date.now() - Date.parse(S.p0.created_at)) / 1000);
      el.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }, 1000);
  }

  UL.studio = {
    async sos() {
      const body = { lift_id: S.liftId, source: 'rider', reason: 'sos', sos_type: 'trapped', phones_in_car: 2, has_oku: true, msg_id: `studio-sos-${Date.now()}` };
      const r = await post('/api/alerts/p0', body);
      light('m-p0', 4000); packet('POST', '/api/alerts/p0', body, r.ok ? '201 · Resident → Technician + JMB + ESP32' : r.status, false);
      refresh();
    },
    async enroute() { if (S.p0) { await post(`/api/alerts/p0/${S.p0.id}/enroute`); refresh(); } },
    async clear() { if (S.p0) { await post(`/api/alerts/p0/${S.p0.id}/resolve`); refresh(); } }
  };

  /* ---------- live sync: studio actions AND real Pi 5 / ESP32-S3 ---------- */
  UL.live.on('ride', (d) => { if (d.lift_id !== S.liftId) return; light('m-rides'); if (!d.simulated) packet('POST', '/api/rides', { lift_id: d.lift_id, source: d.source, grade: d.grade, drift_ratio: Number(d.drift_ratio).toFixed(2) }, '201', true); refresh(); });
  UL.live.on('box_offline', (d) => { if (d.lift_id !== S.liftId) return; light('m-hb', 3000); refresh(); });
  UL.live.on('p0', (d) => { if (d.lift_id !== S.liftId) return; light('m-p0', 4000); refresh(); });
  UL.live.on('p0_resolved', () => refresh());
  UL.live.on('device_poll', (d) => { if (d.lift_id !== S.liftId) return; light('m-get'); packet('GET', `/api/lifts/${d.lift_id}`, { status: 'p0 | sensor_offline | good | watch | act_now', grade: S.lift ? S.lift.grade : '—', open_p0: !!S.p0, sensor_online: true }, '200 · <300 bytes', true); });
  UL.live.on('grade', () => refresh()); UL.live.on('workorder', () => refresh()); UL.live.on('proof', () => refresh());
  UL.live.on('reset', () => { S.piOn = true; setSwitch('#sw-pi', true); heartbeat(); refresh(); });
  UL.live.on('tick', refresh);

  // the car rides up and down so the shaft feels alive
  const floors = 14;
  S.floorTimer = setInterval(() => { S.floor = 1 + Math.floor(Math.random() * floors);
    $('car').style.top = `${26 + (floors - S.floor) * 9}px`; $('lift-floor').textContent = `Floor ${S.floor}`; }, 5000);

  refresh(); heartbeat();
})();
