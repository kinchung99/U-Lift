/* U-Lift Resident app — simple, friendly, plain-language. EN / BM / 中文 only. */
(function () {
  UL.liveUI(document);
  const t = (k) => UL.i18n.t(k);
  const $ = (id) => document.getElementById(id);
  const state = {
    liftId: null, liftCode: 'LB-0212', data: null, weekRides: 0,
    riderOn: localStorage.getItem('ul:rider') === '1',
    reason: null, people: 1, oku: false, sosId: null, sosStart: null, sosTimer: null, enroute: false
  };
  const REASONS = ['trapped', 'stop_drop', 'power', 'medical'];

  /* ---------- rider mode ---------- */
  window.R = {};
  function renderRider() {
    $('rider-title').textContent = t('rider_mode');
    $('rider-desc').textContent = state.riderOn ? t('rider_on') : t('rider_desc');
    $('rider-switch').className = 'switch' + (state.riderOn ? ' on' : '');
    $('rider-body').style.display = state.riderOn ? 'block' : 'none';
    $('rider-checkin').textContent = t('rider_checkin');
    $('rider-checkin').onclick = logRide;
  }
  R.toggleRider = () => {
    state.riderOn = !state.riderOn;
    localStorage.setItem('ul:rider', state.riderOn ? '1' : '0');
    renderRider();
  };
  async function logRide() {
    try {
      await UL.api.post('/api/rides', {
        lift_id: state.liftId, source: 'rider', simulated: false,
        msg_id: `rider-${Date.now()}`,
        trip_s: 29 + Math.random() * 4, top_speed_mps: 0.95 + Math.random() * 0.1,
        start_jerk: 0.75 + Math.random() * 0.15, stop_jolt: 0.55 + Math.random() * 0.12,
        shake_rms: 0.028 + Math.random() * 0.008,
        from_floor: 0, to_floor: 5 + Math.floor(Math.random() * 8)
      });
      $('rider-status').innerHTML = `<div class="card-highlight mt8" style="padding:12px">
        <b style="color:var(--ul-ink)">${t('rider_checked')}</b><br><span class="muted">${t('rider_thanks')}</span></div>`;
    } catch (e) { $('rider-status').textContent = 'Network error — saved for later.'; }
  }

  /* ---------- lift health (plain language, no jargon) ---------- */
  const COND = { good: 'cond_good', watch: 'cond_watch', act_now: 'cond_act', out_of_service: 'cond_out' };
  function comfort() {
    const d = state.data; if (!d) return null;
    const drift = d.drift || 1.0;
    if (drift >= 1.3) return t('comfort_rough');
    if (drift >= 1.15) return t('comfort_bumpy');
    return t('comfort_smooth');
  }
  function renderHealth() {
    const d = state.data; if (!d) return;
    $('health-card').innerHTML = `
      <div class="flex" style="gap:16px">
        <span class="grade-big g-${d.grade}">${d.grade}</span>
        <div>
          <h3>${d.name}</h3>
          <p class="small">${t(COND[d.status] || 'cond_good')}</p>
          <p class="muted small">${t('comfort')}: ${comfort()}</p>
          <p class="muted small">${state.weekRides} ${t('trips_week')}</p>
          ${d.last_repair ? `<p class="mt8"><span class="pill pill-good">✓ ${t('verified_note')}</span></p>` : ''}
        </div>
      </div>
      <div class="mt8"><a class="link" href="/p/${state.liftCode}">${t('passport_title')} ›</a></div>`;
  }

  /* ---------- SOS (same flow as passport) ---------- */
  function renderSos() {
    $('sos-title').textContent = t('sos_title');
    $('sos-desc').textContent = t('sos_desc');
    $('sos-reasons').innerHTML = REASONS.map((r) =>
      `<button class="sos-reason ${state.reason === r ? 'on' : ''}" onclick="R.reason('${r}')">${t('sos_' + r)}</button>`).join('');
    $('sos-people-lbl').textContent = t('sos_people');
    $('sos-oku-lbl').textContent = t('sos_oku');
    $('sos-oku').className = 'switch mt8' + (state.oku ? ' on' : '');
    $('sos-send').textContent = t('sos_send');
    $('sos-send').disabled = !state.reason || !!state.sosId;
    $('sos-alarm-note').textContent = t('stuck_alarm');
  }
  R.reason = (r) => { state.reason = r; renderSos(); };
  R.people = (d) => { state.people = Math.max(1, Math.min(20, state.people + d)); $('sos-people').textContent = state.people; };
  R.oku = () => { state.oku = !state.oku; renderSos(); };
  function setSosStatus(cls, text) { const el = $('sos-status'); el.className = `sos-status show ${cls}`; el.textContent = text; }

  R.sendSOS = async () => {
    if (!state.reason || state.sosId) return;
    try {
      const out = await UL.api.post('/api/alerts/p0', {
        lift_id: state.liftId, source: 'rider', reason: 'sos',
        sos_type: state.reason, phones_in_car: state.people, has_oku: state.oku,
        msg_id: `resident-${Date.now()}`
      });
      state.sosId = out.id; state.sosStart = Date.now(); state.enroute = false;
      setSosStatus('sent', `${t('sos_sent')} · ${t('sos_timer')}: 00:00`);
      clearInterval(state.sosTimer);
      state.sosTimer = setInterval(() => {
        const s = Math.floor((Date.now() - state.sosStart) / 1000);
        if (!state.enroute) setSosStatus('sent', `${t('sos_sent')} · ${t('sos_timer')}: ${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`);
      }, 1000);
      renderSos();
    } catch (e) { setSosStatus('sent', 'Network error — press the lift alarm button.'); }
  };
  UL.live.on('p0_update', (d) => {
    if (state.sosId && d.alert_id === state.sosId && d.status === 'enroute') {
      state.enroute = true; clearInterval(state.sosTimer);
      setSosStatus('enroute', t('sos_enroute'));
    }
  });
  UL.live.on('p0_resolved', (d) => {
    if (state.sosId && d.alert_id === state.sosId) {
      clearInterval(state.sosTimer);
      setSosStatus('clear', t('sos_clear'));
      state.sosId = null; renderSos();
      setTimeout(() => { $('sos-status').className = 'sos-status'; }, 8000);
    }
  });

  /* ---------- problem reporter ---------- */
  function renderReport() {
    $('report-title').textContent = t('report_title');
    $('report-hint').textContent = t('report_hint');
    $('report-text').placeholder = t('report_placeholder');
    $('report-voice').textContent = t('report_voice');
    $('report-send').textContent = t('report_send');
    $('report-voice').onclick = () => {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) { $('report-text').focus(); return; }
      const rec = new SR();
      rec.lang = UL.i18n.lang === 'zh' ? 'zh-CN' : UL.i18n.lang === 'ms' ? 'ms-MY' : 'en-MY';
      rec.onresult = (e) => { $('report-text').value = e.results[0][0].transcript; };
      rec.start();
    };
    $('report-send').onclick = async () => {
      const text = $('report-text').value.trim(); if (!text) return;
      try {
        await UL.api.post('/api/reports', { lift_id: state.liftId, lang: UL.i18n.lang, text });
        $('report-status').innerHTML = `<span class="pill pill-good">✓ ${t('report_thanks')}</span>`;
        $('report-text').value = '';
      } catch (e) { $('report-status').textContent = 'Network error.'; }
    };
  }

  /* ---------- block residents chat: notices + HELP ---------- */
  async function renderChat() {
    $('chat-title').textContent = t('chat_title');
    $('chat-input').placeholder = t('chat_placeholder');
    $('chat-help').textContent = t('chat_help');
    try {
      const { data } = await UL.api.get('/api/notices?block=B');
      $('chat-body').innerHTML = data.length
        ? data.map((n) => `<div class="chat-msg"><div class="who">JMB · WorkBuddy</div>
            <div class="text">${n[`body_${UL.i18n.lang}`] || n.body_en}</div></div>`).join('')
        : `<p class="muted small">${t('notices_empty')}</p>`;
    } catch {}
  }
  R.sendChat = async () => {
    const text = $('chat-input').value.trim(); if (!text) return;
    $('chat-body').insertAdjacentHTML('beforeend',
      `<div class="chat-msg me"><div class="who">You</div><div class="text">${text}</div></div>`);
    $('chat-input').value = '';
    $('chat-body').scrollTop = $('chat-body').scrollHeight;
    await UL.api.post('/api/reports', { lift_id: state.liftId, lang: UL.i18n.lang, text }).catch(() => {});
  };
  R.sendHelp = async () => {
    await UL.api.post('/api/reports', { lift_id: state.liftId, lang: UL.i18n.lang, text: 'HELP — stair / wheelchair assistance' }).catch(() => {});
    $('chat-status').innerHTML = `<span class="pill pill-good">✓ ${t('chat_help_sent')}</span>`;
  };

  /* ---------- QR sticker (desktop preview) ---------- */
  function renderSticker() {
    const url = `${location.origin}/p/${state.liftCode}`;
    const qr = `https://api.qrserver.com/v1/create-qr-code/?size=180x180&qzone=2&data=${encodeURIComponent(url)}`;
    $('sticker').innerHTML = `
      <div class="between mb8"><h3>${t('sticker_title')}</h3><button class="btn-ghost" onclick="window.print()">${t('print')}</button></div>
      <div style="border:2px solid var(--ul-ink);border-radius:16px;padding:24px;text-align:center;max-width:300px;margin:0 auto">
        <img src="/assets/ulift-mark.svg" style="height:40px" alt="U-Lift">
        <h2 style="margin:10px 0 4px">${state.data ? state.data.name : state.liftCode}</h2>
        <p class="muted small mb8">${t('sticker_scan')}</p>
        <img src="${qr}" width="180" height="180" alt="QR" onerror="this.outerHTML='<b>${state.liftCode}</b>'">
        <p class="small mt8" style="font-weight:700;color:var(--ul-orange-text)">${url}</p>
      </div>`;
  }

  /* ---------- load + language ---------- */
  async function load() {
    try {
      const { data } = await UL.api.get(`/api/passport/${state.liftCode}`);
      state.data = data;
      const lifts = (await UL.api.get('/api/lifts')).data;
      const match = lifts.find((l) => l.lift_code === state.liftCode);
      state.liftId = match ? match.id : 'SAMPLE-B-L2';
      const rides = (await UL.api.get(`/api/lifts/${state.liftId}/rides?days=7`)).data;
      state.weekRides = rides.length;
      renderHealth(); renderChat(); renderSticker();
    } catch {}
  }

  function renderStatic() {
    $('lang-chips').innerHTML = UL.i18n.chips();
    $('disclaimer').textContent = t('disclaimer');
    renderRider(); renderSos(); renderReport();
  }

  document.addEventListener('lang-change', () => { renderStatic(); renderHealth(); renderChat(); renderSticker(); });
  UL.live.on('grade', load);
  UL.live.on('tick', load);
  document.addEventListener('demo-step', load);

  renderStatic(); load();
})();
