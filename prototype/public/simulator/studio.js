/* U-Lift Hardware Studio: virtual lift + Pi controls, the 5G pipe, and the three apps reacting live.
   Every control hits the real backend; WebSocket events (from the studio OR a real Pi 5 /
   ESP32-S3) light the pipe and refresh the three app previews. */
(function () {
  UL.navUI();
  UL.liveUI();
  const i = (n, c = 'ic') => UL.icon(n, c);
  const $ = (id) => document.getElementById(id);
  const T = UL.twin;
  const BLOCKS = ['A', 'B', 'C', 'D', 'E', 'F'];
  const S = { block: 'B', no: 2, liftId: 'SAMPLE-B-L2', full: null, lift: null, wos: [], piOn: true, rush: false,
    sliders: { door_jolt: 1.0, start_jerk: 1.0, shake_rms: 1.0, top_speed_mps: 1.0 }, riders: 4, floor: 2, p0: null, hbTimer: null, floorTimer: null, modelSig: '' };
  const SLIDERS = [
    ['door_jolt', 'Door jolt', 0.8, 2.3], ['start_jerk', 'Start-up jerk', 0.8, 2.3],
    ['shake_rms', 'Shaft shake', 0.8, 2.2], ['top_speed_mps', 'Top speed', 0.7, 1.1]
  ];
  const STATUS = { good: ['pill-good', '✓ Good'], watch: ['pill-watch', '▲ Watch'], act_now: ['pill-act', '● Act now'], out_of_service: ['pill-out', '✕ Stopped'], sensor_offline: ['pill-neutral', 'Sensor offline'], p0: ['pill-p0', 'P0'] };
  const pill = (s) => { const p = STATUS[s] || STATUS.good; return `<span class="pill ${p[0]}">${p[1]}</span>`; };
  const COND = { good: 'cond_good', watch: 'cond_watch', act_now: 'cond_act', out_of_service: 'cond_out', sensor_offline: 'cond_good', p0: 'cond_act' };
  const WO = { draft: ['pill-orange', 'Awaiting approval'], approved: ['pill-neutral', 'Booked'], fixed: ['pill-watch', 'Checking repair'], verified: ['pill-good', '✓ Verified'], held: ['pill-act', 'Held'] };
  const woPill = (w) => { const p = WO[w.status] || ['pill-neutral', w.status]; return `<span class="pill ${p[0]}">${w.id}, ${p[1]}</span>`; };

  /* ---------- 5G pipe ---------- */
  const lightTimers = {};
  function light(id, ms = 1600) {
    const el = $(id); if (!el) return;
    el.classList.add('on'); clearTimeout(lightTimers[id]);
    lightTimers[id] = setTimeout(() => el.classList.remove('on'), ms);
  }
  function packet(method, path, body, status, real) {
    $('pkt-badge').className = `pill ${real ? 'pill-real' : 'pill-sim'}`;
    $('pkt-badge').textContent = real ? 'Real' : 'Simulated';
    const json = JSON.stringify(body, null, 1).replace(/"([^"]+)":/g, '<span class="k">"$1"</span>:').replace(/\n\s*/g, ' ').replace(/^{|}$/g, '');
    $('pkt').innerHTML = `<span class="k">${method}</span> ${path}\n{ ${json} }\n→ <span class="k">${status}</span>, about ${Math.round(JSON.stringify(body).length / 10) * 10} bytes`;
  }

  /* ---------- controls ---------- */
  $('block').innerHTML = BLOCKS.map((b) => `<option value="${b}" ${b === S.block ? 'selected' : ''}>Block ${b}</option>`).join('');
  $('liftNo').innerHTML = [1, 2].map((n) => `<option value="${n}" ${n === S.no ? 'selected' : ''}>Lift ${n}</option>`).join('');
  $('block').onchange = (e) => { S.block = e.target.value; pick(); };
  $('liftNo').onchange = (e) => { S.no = Number(e.target.value); pick(); };
  function pick() {
    const prev = S.liftId;
    S.liftId = `SAMPLE-${S.block}-L${S.no}`;
    // The virtual Pi moves to the new lift; the previous lift's box goes back to running normally.
    if (S.piOn && prev !== S.liftId) post('/api/demo/boxonline', { lift_id: prev });
    refresh(); heartbeat();
  }

  $('sliders').innerHTML = SLIDERS.map(([k, label, min, max]) => `
    <div class="slider"><div class="sl"><span>${label}</span><span class="mono" id="v-${k}">${S.sliders[k].toFixed(2)}×</span></div>
      <input type="range" min="${min}" max="${max}" step="0.05" value="${S.sliders[k]}" data-k="${k}" aria-label="${label}"></div>`).join('') + `
    <div class="slider"><div class="sl"><span>Rider phones checking in</span><span class="mono" id="v-riders">${S.riders}</span></div>
      <input type="range" min="0" max="40" step="1" value="${S.riders}" data-k="riders" aria-label="Rider phones checking in"></div>`;
  $('sliders').querySelectorAll('input').forEach((r) => r.oninput = () => {
    const k = r.dataset.k;
    if (k === 'riders') { S.riders = Number(r.value); $('v-riders').textContent = S.riders; }
    else { S.sliders[k] = Number(r.value); $(`v-${k}`).textContent = S.sliders[k].toFixed(2) + '×'; }
  });
  const setSwitch = (id, on) => { const el = $(id.replace('#', '')); el.className = 'switch' + (on ? ' on' : ''); el.setAttribute('aria-pressed', on); };
  setSwitch('#sw-pi', true); setSwitch('#sw-rush', false);
  $('sw-pi').onclick = async () => { S.piOn = !S.piOn; setSwitch('#sw-pi', S.piOn); heartbeat(); };
  $('sw-rush').onclick = () => { S.rush = !S.rush; setSwitch('#sw-rush', S.rush); };
  $('send-ride').innerHTML = `${i('send')} Send a ride over 5G`;
  $('send-ride').onclick = () => sendRide();

  /* ---------- actions (all real endpoints) ---------- */
  async function post(path, body = {}) {
    try { const r = await UL.api.post(path, body); return { ok: true, status: 200, body: r }; }
    catch (e) { return { ok: false, status: (e.message.match(/\d+/) || [0])[0], body: { error: e.message } }; }
  }
  const studioBoxId = () => (S.full && S.full.box && S.full.box.id) || `box-studio-${S.liftId.toLowerCase()}`;
  async function heartbeat() {
    clearInterval(S.hbTimer);
    if (!S.piOn) {
      await post('/api/demo/boxoffline', { lift_id: S.liftId });
      light('m-hb', 3000);
      packet('POST', '/api/heartbeat', { lift_id: S.liftId }, 'silent for 30 s, so sensor_offline. Riders still check the lift', false);
      note(`${T.short(S.liftId)}: Pi unplugged, heartbeats stopped.`);
      return refresh();
    }
    // Hand the box back from "unplugged" before the virtual Pi starts beating again.
    await post('/api/demo/boxonline', { lift_id: S.liftId });
    const beat = async () => {
      // The real hardware-contract call, flagged SIMULATED so it is never mistaken for a Pi.
      const body = { box_id: studioBoxId(), lift_id: S.liftId, fw: '0.3.0', temp_c: 41, queue_count: 0, state: 'riding', simulated: true };
      const r = await post('/api/heartbeat', body);
      light('m-hb');
      packet('POST', '/api/heartbeat', { box_id: body.box_id, lift_id: body.lift_id, fw: body.fw, temp_c: body.temp_c, queue_count: body.queue_count }, r.ok ? '200 online' : r.status, false);
    };
    await beat(); S.hbTimer = setInterval(beat, 10_000);
  }
  // Healthy ride fingerprint, used to turn the slider multipliers into real sensor values.
  const NORMAL = { trip_s: 30, top_speed_mps: 1.0, start_jerk: 0.8, stop_jolt: 0.6, shake_rms: 0.03, door_open_s: 3.1, door_close_s: 3.3, door_jolt: 0.4, door_sound_db: 4.0 };
  const r3 = (v) => Math.round(v * 1000) / 1000;
  async function sendRide() {
    const m = S.sliders;
    // The real hardware-contract call: POST /api/rides carrying the slider values, flagged SIMULATED.
    const ride = { lift_id: S.liftId, source: 'box', simulated: true, msg_id: `studio-${S.liftId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      from_floor: 0, to_floor: S.floor, busy: S.rush,
      trip_s: r3(NORMAL.trip_s / m.top_speed_mps), top_speed_mps: r3(NORMAL.top_speed_mps * m.top_speed_mps),
      start_jerk: r3(NORMAL.start_jerk * m.start_jerk), stop_jolt: NORMAL.stop_jolt, shake_rms: r3(NORMAL.shake_rms * m.shake_rms),
      door_open_s: NORMAL.door_open_s, door_close_s: NORMAL.door_close_s, door_jolt: r3(NORMAL.door_jolt * m.door_jolt), door_sound_db: r3(NORMAL.door_sound_db * m.door_jolt) };
    let r = await post('/api/rides', ride);
    let path = '/api/rides', status = r.ok ? '201 created' : r.status;
    if (!r.ok && r.status == 401) {
      // Older server build (box rides still needed the device key): same handler via the simulator route.
      r = await post('/api/demo/ride', { lift_id: S.liftId, mult: { ...m }, busy: S.rush });
      path = '/api/demo/ride'; status = r.ok ? '200, restart the server to use /api/rides directly' : r.status;
    }
    light('m-rides');
    packet('POST', path, { lift_id: ride.lift_id, source: 'box', simulated: true, busy: ride.busy, door_jolt: ride.door_jolt, start_jerk: ride.start_jerk, shake_rms: ride.shake_rms, top_speed_mps: ride.top_speed_mps }, status, false);
    note(r.ok ? `Ride sent from ${T.short(S.liftId)}${S.rush ? ' with a full car' : ''}. The AI re-grades it now.` : `Ride failed: ${r.body.error || status}`);
    // Active rider phones send their own summaries through the real public rides endpoint.
    for (let k = 0; k < S.riders; k++) {
      setTimeout(async () => {
        await post('/api/rides', { lift_id: S.liftId, source: 'rider', simulated: true, msg_id: `studio-rider-${Date.now()}-${k}`,
          trip_s: 30, top_speed_mps: 1.0, start_jerk: r3(0.8 * m.start_jerk), stop_jolt: 0.6, shake_rms: r3(0.03 * m.shake_rms), busy: S.rush });
        light('m-rides');
      }, k * 70);
    }
    refresh();
  }
  function note(text) { const el = $('studio-note'); if (el) el.textContent = text; }
  const PRESETS = [
    ['play', 'Normal ride', async () => { Object.keys(S.sliders).forEach((k) => S.sliders[k] = 1); syncSliders(); S.rush = false; setSwitch('#sw-rush', false); sendRide(); }],
    ['users', '8 AM rush', async () => { S.rush = true; S.sliders.shake_rms = 1.15; syncSliders(); setSwitch('#sw-rush', true); note('8 busy rides with 15% more shake. The grade stays Good because the car is full.'); for (let k = 0; k < 8; k++) setTimeout(sendRide, k * 220); }],
    ['chip', 'Unplug the Pi', async () => { S.piOn = false; setSwitch('#sw-pi', false); heartbeat(); }],
    ['door', 'Door roller wear', async () => { const r = await post('/api/demo/wear', { lift_id: S.liftId }); light('m-rides', 3000); packet('POST', '/api/rides', { lift_id: S.liftId, source: 'box', simulated: true, door_jolt: '1.25× → 2.2× over 10 days' }, r.ok ? '201 ×100, grades ' + (r.body.grades || []).join('→') : r.status, false); note(r.ok ? `10 days of door wear on ${T.short(S.liftId)}: ${(r.body.grades || []).join(' → ')}${r.body.work_order ? `. ${r.body.work_order.id} drafted.` : ''}` : `Wear failed: ${r.body.error || r.status}`); refresh(); }],
    ['disc', 'Brake wear', async () => { note('12 rides with a rising start-up jerk. Watch the brake climb the risk list.'); for (let k = 0; k < 12; k++) { setTimeout(() => { S.sliders.start_jerk = 1.1 + k * 0.1; syncSliders(); sendRide(); }, k * 260); } }],
    ['alert', 'Fake fix', async () => { const r = await post('/api/demo/fakefix', { phase: 1, lift_id: S.liftId }); if (r.body.error) return note(`${r.body.error}. Run Door roller wear first.`); light('m-rides', 3000); packet('POST', '/api/workorders/{id}/fixed', { lift_id: S.liftId, result: r.body.result }, r.ok ? '200' : r.status, false); note(`Marked fixed, but readings stayed high on ${T.short(S.liftId)}. Proof held, payment withheld.`); refresh(); }],
    ['check', 'Real fix', async () => { const r = await post('/api/demo/fakefix', { phase: 2, lift_id: S.liftId }); if (r.body.error) return note(`${r.body.error}. Run Door roller wear, then Fake fix.`); light('m-rides', 3000); packet('POST', '/api/rides', { lift_id: S.liftId, source: 'box', simulated: true, result: r.body.result, payment: r.body.payment }, r.ok ? '200' : r.status, false); note(`Real repair on ${T.short(S.liftId)}. Readings back to normal, verified, payment released.`); refresh(); }],
    ['sos', 'P0 entrapment', async () => { const r = await post('/api/demo/p0', { lift_id: S.liftId }); light('m-p0', 4000); packet('POST', '/api/alerts/p0', { lift_id: S.liftId, reason: 'test', between_floors: [11, 12], car_power: 'on', phones_in_car: 1 }, r.ok ? '201, pushed to 3 apps' : r.status, false); note(`P0 on ${T.short(S.liftId)}. The technician screen turns red. Clear it when done.`); }],
    ['refresh', 'Reset the demo', async () => { await post('/api/demo/reset'); S.piOn = true; setSwitch('#sw-pi', true); packet('POST', '/api/demo/reset', { reseed: true }, '200', false); note('Demo data is back to the starting state.'); heartbeat(); refresh(); }, 'reset']
  ];
  $('presets').innerHTML = PRESETS.map(([ic, label, , cls], k) => `<button class="${cls || ''}" data-p="${k}">${i(ic)}<span>${label}</span></button>`).join('');
  $('presets').querySelectorAll('[data-p]').forEach((b) => b.onclick = () => PRESETS[Number(b.dataset.p)][2]());
  function syncSliders() {
    SLIDERS.forEach(([k]) => { const el = $('sliders').querySelector(`[data-k="${k}"]`); el.value = S.sliders[k]; $(`v-${k}`).textContent = S.sliders[k].toFixed(2) + '×'; });
  }

  /* ---------- data + render ---------- */
  async function refresh() {
    try {
      const [full, wos] = await Promise.all([UL.api.get(`/api/lifts/${S.liftId}/full`), UL.api.get('/api/workorders')]);
      S.full = full.data; S.lift = S.full.lift; S.wos = wos.data;
      S.p0 = S.full.p0 ? { ...S.full.p0, between_floors: S.full.p0.between_floors ? JSON.parse(S.full.p0.between_floors) : null } : null;
    } catch { return; }
    render();
  }
  function statusOf() {
    const box = S.full.box;
    return S.p0 ? 'p0' : box && !box.sensor_online ? 'sensor_offline' : S.lift.stopped ? 'out_of_service' : ({ A: 'good', B: 'good', C: 'watch', D: 'act_now', E: 'out_of_service' })[S.lift.grade] || 'good';
  }
  function renderLift(st) {
    const f = S.full, l = S.lift, box = f.box;
    const sig = [l.id, l.grade, box && box.sensor_online, ...f.risk_leaderboard.map((r) => r.status)].join('|');
    if (sig !== S.modelSig) {
      S.modelSig = sig;
      S.floor = Math.min(S.floor, l.floors || 12);
      $('model').innerHTML = T.elevator(f, { floor: S.floor });
    }
    $('lift-status').innerHTML = pill(st);
    $('lift-grade').innerHTML = `<span class="grade-letter sm g-${l.grade}">${l.grade}</span>`;
    $('lift-floor').textContent = S.floor === 0 ? 'Ground' : `Floor ${S.floor}`;
    $('lift-node').innerHTML = box ? (box.sensor_online ? '<span class="good-text">● Online</span>' : '<span class="muted">Offline</span>') : '—';
    $('esp').className = 'esp mt8 ' + (st === 'p0' ? 'p0' : st === 'act_now' || st === 'out_of_service' ? 'act' : st === 'watch' ? 'watch' : st === 'sensor_offline' ? 'off' : '');
    $('esp-txt').textContent = st === 'sensor_offline' ? 'Room light: grey, sensor offline' : `Room light: ${T.STATUS_WORD[st]}`;
  }
  function render() {
    const f = S.full, l = S.lift, st = statusOf(), box = f.box, top = f.risk_leaderboard[0];
    renderLift(st);
    const ride = f.latest_ride, base = {}; (f.baselines || []).forEach((b) => { if (b.busy === 0) base[b.metric] = b.normal; });
    const SIG = [['Start', 'start_jerk'], ['Stop', 'stop_jolt'], ['Shake', 'shake_rms'], ['Door', 'door_jolt'], ['Speed', 'top_speed_mps']];
    const ratios = SIG.map(([, m]) => (ride && ride[m] != null && base[m] ? ride[m] / base[m] : null));
    const wo = S.wos.find((w) => w.lift_id === l.id && ['draft', 'approved', 'fixed', 'held', 'verified'].includes(w.status));
    const proof = wo && wo.proof ? wo.proof.result : 'none';
    const booked = f.work_orders.find((w) => ['approved', 'fixed'].includes(w.status));
    const row = (k, v) => `<div class="kv"><span>${k}</span><b>${v}</b></div>`;

    $('apps').innerHTML = `
      <div class="pv"><div class="ph">${i('ops')}<h3>JMB</h3><a class="link" href="/manager/">Open ›</a></div>
        <div class="flex mb8"><span class="grade-letter md g-${l.grade}">${l.grade}</span>${pill(st)}<span class="small muted">Drift ${l.drift_ratio.toFixed(2)}×</span></div>
        ${row('Top risk', `${top.label}${top.score != null ? `, ${top.score.toFixed(2)}×` : ''}`)}
        ${row('Fix-now in', l.days_left == null ? '—' : l.days_left < 1 ? 'Now' : `~${Math.round(l.days_left)} days`)}
        ${row('Work order', wo ? woPill(wo) : '<span class="pill pill-neutral">None</span>')}
        ${st === 'sensor_offline' ? `<div class="card-highlight mt8 small">${i('users', 'ic ic-sm')} <b class="ink">Sensor offline.</b> ${f.rider_rides_24h} rider checks say the lift is fine.</div>` : ''}</div>

      <div class="pv ${S.p0 ? 'p0' : ''}"><div class="ph">${i('wrench')}<h3>Technician</h3><a class="link" href="/tech/">Open ›</a></div>
        ${S.p0 ? `<div class="pill" style="background:#fff;color:var(--ul-crimson)">P0, possible entrapment</div>
          <div class="timer" id="pv-timer">00:00</div>
          <div class="small">Between floors ${(S.p0.between_floors || []).join(' and ') || '—'}, car power on</div>
          <div class="flex wrap mt16" style="gap:8px"><button class="btn-light" style="font-size:14px;padding:10px 16px" onclick="UL.studio.enroute()">${i('check', 'ic ic-sm')} I'm on my way</button>
            <button class="btn-outline" style="font-size:14px;padding:10px 16px" onclick="UL.studio.clear()">Clear P0</button></div>`
        : `${row('Job', wo ? woPill(wo) : '<span class="pill pill-neutral">No open job</span>')}
          ${row('Check first', top.label)}
          <div class="between mt8"><span class="small muted">Latest ride, 1.0× is normal</span>${proof === 'verified' ? '<span class="pill pill-good">✓ Verified</span>' : proof === 'held' ? '<span class="pill pill-act">Held</span>' : ''}</div>
          <div class="spark5">${ratios.map((r, k) => `<span class="${r == null ? 'na' : r >= 1.3 ? 'hot' : ''}" style="height:${r == null ? 4 : Math.min(r / 2, 1) * 100}%" title="${SIG[k][0]} ${r == null ? '—' : r.toFixed(2) + '×'}"></span>`).join('')}</div>
          <div class="spark5-x">${SIG.map(([k]) => `<span>${k}</span>`).join('')}</div>`}</div>

      <div class="pv"><div class="ph">${i('qr')}<h3>Residents</h3><a class="link" href="/resident/">Open ›</a></div>
        <div class="lang3">${(() => { const prev = UL.i18n.lang; const html = ['en', 'ms', 'zh'].map((lg) => { UL.i18n.set(lg); return `<div><span class="tag">${lg.toUpperCase()}</span><span>${UL.i18n.t(COND[st])}</span></div>`; }).join(''); UL.i18n.set(prev); return html; })()}</div>
        <div class="divider"></div>
        ${row('Repair booked', booked ? booked.slot : 'Not yet')}
        ${row('Ride comfort', ride && ride.shake_rms != null ? (ride.shake_rms < 0.035 ? 'Smooth' : ride.shake_rms < 0.045 ? 'A bit bumpy' : 'Rough') : '—')}
        <button class="btn-danger mt16" style="width:100%;justify-content:center;font-size:14px" onclick="UL.studio.sos()">${i('sos', 'ic ic-sm')} Send a trapped SOS</button></div>`;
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
      light('m-p0', 4000); packet('POST', '/api/alerts/p0', body, r.ok ? '201, sent to technician, JMB and room light' : r.status, false);
      refresh();
    },
    async enroute() { if (S.p0) { await post(`/api/alerts/p0/${S.p0.id}/enroute`); refresh(); } },
    async clear() { if (S.p0) { await post(`/api/alerts/p0/${S.p0.id}/resolve`); refresh(); } }
  };

  /* ---------- live sync: studio actions AND real Pi 5 / ESP32-S3 ---------- */
  UL.live.on('ride', (d) => { if (d.lift_id !== S.liftId) return; light('m-rides'); if (!d.simulated) packet('POST', '/api/rides', { lift_id: d.lift_id, source: d.source, grade: d.grade, drift_ratio: Number(d.drift_ratio).toFixed(2) }, '201', true); refresh(); });
  UL.live.on('box_offline', (d) => { if (d.lift_id !== S.liftId) return; light('m-hb', 3000); refresh(); });
  // A REAL Raspberry Pi heartbeat (or screen poll) for the selected lift lights the pipe as REAL.
  UL.live.on('heartbeat', (d) => { if (d.lift_id !== S.liftId || d.simulated) return; light('m-hb'); packet('POST', '/api/heartbeat', { box_id: d.box_id, lift_id: d.lift_id }, '200 online', true); refresh(); });
  UL.live.on('p0', (d) => { if (d.lift_id !== S.liftId) return; light('m-p0', 4000); refresh(); });
  UL.live.on('p0_resolved', () => refresh());
  UL.live.on('device_poll', (d) => { if (d.lift_id !== S.liftId) return; light('m-get'); packet('GET', `/api/lifts/${d.lift_id}`, { status: 'p0 | sensor_offline | good | watch | act_now', grade: S.lift ? S.lift.grade : '—', open_p0: !!S.p0, sensor_online: true }, '200, under 300 bytes', true); });
  UL.live.on('grade', () => refresh()); UL.live.on('workorder', () => refresh()); UL.live.on('proof', () => refresh());
  UL.live.on('reset', () => { S.piOn = true; setSwitch('#sw-pi', true); heartbeat(); refresh(); });
  UL.live.on('tick', refresh);

  // The car rides between floors so the shaft feels alive.
  S.floorTimer = setInterval(() => {
    if (!S.full) return;
    const floors = S.lift.floors || 12;
    let next = Math.floor(Math.random() * (floors + 1));
    if (next === S.floor) next = (next + 3) % (floors + 1);
    S.floor = next;
    T.moveTo($('model'), S.full, S.floor);
    $('lift-floor').textContent = S.floor === 0 ? 'Ground' : `Floor ${S.floor}`;
  }, 5000);

  refresh(); heartbeat();
})();
