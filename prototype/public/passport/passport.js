/* U-Lift Lift Passport — public, no login. /p/{lift_code}. EN / BM / 中文 only. */
(function () {
  UL.liveUI(document);
  const t = (k) => UL.i18n.t(k);
  const liftCode = decodeURIComponent(location.pathname.split('/')[2] || 'LB-0212');
  const state = { data: null, reason: null, people: 1, oku: false, sosId: null, sosStart: null, sosTimer: null };

  const $ = (id) => document.getElementById(id);
  const REASONS = ['trapped', 'stop_drop', 'power', 'medical'];

  /* ---------- SOS flow ---------- */
  function renderSos() {
    $('sos-title').textContent = t('sos_title');
    $('sos-desc').textContent = t('sos_desc');
    $('sos-reasons').innerHTML = REASONS.map((r) =>
      `<button class="sos-reason ${state.reason === r ? 'on' : ''}" onclick="P.reason('${r}')">${t('sos_' + (r === 'stop_drop' ? 'stop_drop' : r))}</button>`).join('');
    $('sos-people-lbl').textContent = t('sos_people');
    $('sos-oku-lbl').textContent = t('sos_oku');
    $('sos-oku').className = 'switch mt8' + (state.oku ? ' on' : '');
    $('sos-send').textContent = t('sos_send');
    $('sos-send').disabled = !state.reason || !!state.sosId;
    $('sos-alarm-note').textContent = t('stuck_alarm');
  }

  window.P = window.P || {};
  P.reason = (r) => { state.reason = r; renderSos(); };
  P.people = (d) => { state.people = Math.max(1, Math.min(20, state.people + d)); $('sos-people').textContent = state.people; };
  P.oku = () => { state.oku = !state.oku; renderSos(); };

  P.sendSOS = async () => {
    if (!state.reason || state.sosId) return;
    try {
      const out = await UL.api.post('/api/alerts/p0', {
        lift_id: state.liftId, source: 'rider', reason: 'sos',
        sos_type: state.reason, phones_in_car: state.people, has_oku: state.oku,
        msg_id: `qr-${liftCode}-${Date.now()}`
      });
      state.sosId = out.id; state.sosStart = Date.now();
      setSosStatus('sent', `${t('sos_sent')} · ${t('sos_timer')}: 00:00`);
      clearInterval(state.sosTimer);
      state.sosTimer = setInterval(() => {
        const s = Math.floor((Date.now() - state.sosStart) / 1000);
        if (!state.enroute) setSosStatus('sent', `${t('sos_sent')} · ${t('sos_timer')}: ${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`);
      }, 1000);
      renderSos();
    } catch (e) { setSosStatus('sent', 'Network error — press the lift alarm button.'); }
  };

  function setSosStatus(cls, text) {
    const el = $('sos-status');
    el.className = `sos-status show ${cls}`;
    el.textContent = text;
  }

  // Live updates: technician "I'm on my way" -> enroute; Clear P0 -> all clear.
  UL.live.on('p0_update', (d) => {
    if (state.sosId && d.alert_id === state.sosId && d.status === 'enroute') {
      state.enroute = true;
      clearInterval(state.sosTimer);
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

  /* ---------- health + repair + notices ---------- */
  const COND = { good: 'cond_good', watch: 'cond_watch', act_now: 'cond_act', out_of_service: 'cond_out' };
  function renderHealth() {
    const d = state.data; if (!d) return;
    $('health-card').innerHTML = `
      <div class="flex" style="gap:16px">
        <span class="grade-big g-${d.grade}">${d.grade}</span>
        <div>
          <h3>${d.name}</h3>
          <p class="small">${t(COND[d.status] || 'cond_good')}</p>
          <p class="muted small">${d.rider_rides_24h} ${t('rides_checked')}</p>
        </div>
      </div>`;
    const cards = [];
    if (d.fix_booked) cards.push(`<div class="card-highlight mb16"><h3>${t('fix_booked')}</h3>
      <p style="font-weight:700;color:var(--ul-ink)">${d.fix_booked.slot}</p>
      <p class="muted small">${d.fix_booked.part} · ${t('fix_booked_desc')}</p></div>`);
    if (d.last_repair) cards.push(`<div class="card mb16"><h3>${t('last_repair')}</h3>
      <p class="flex"><span class="pill pill-good">✓ ${t('verified_note')}</span></p>
      <p class="muted small">${d.last_repair.rides_checked} rides back to normal</p></div>`);
    $('repair-cards').innerHTML = cards.join('');
  }

  async function renderNotices() {
    const block = state.data ? state.data.block : 'B';
    try {
      const { data } = await UL.api.get(`/api/notices?block=${block}`);
      $('notices-card').innerHTML = `<h3>${t('notices_title')}</h3>` +
        (data.length ? data.map((n) => `<p class="small mb8" style="border-left:3px solid var(--ul-orange);padding-left:10px">${n[`body_${UL.i18n.lang}`] || n.body_en}</p>`).join('')
          : `<p class="muted small">${t('notices_empty')}</p>`);
    } catch {}
  }

  /* ---------- report ---------- */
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

  /* ---------- sticker (desktop, printable) ---------- */
  function renderSticker() {
    const url = `${location.origin}/p/${liftCode}`;
    const qr = `https://api.qrserver.com/v1/create-qr-code/?size=180x180&qzone=2&data=${encodeURIComponent(url)}`;
    $('sticker').innerHTML = `
      <div class="between mb8"><h3>${t('sticker_title')}</h3><button class="btn-ghost" onclick="window.print()">${t('print')}</button></div>
      <div style="border:2px solid var(--ul-ink);border-radius:16px;padding:24px;text-align:center;max-width:300px;margin:0 auto">
        <img src="/assets/ulift-mark.svg" style="height:40px" alt="U-Lift">
        <h2 style="margin:10px 0 4px">${state.data ? state.data.name : liftCode}</h2>
        <p class="muted small mb8">${t('sticker_scan')}</p>
        <img src="${qr}" width="180" height="180" alt="QR" onerror="this.outerHTML='<b>${liftCode}</b>'">
        <p class="small mt8" style="font-weight:700;color:var(--ul-orange-text)">${url}</p>
      </div>`;
  }

  /* ---------- load + language ---------- */
  async function load() {
    try {
      const { data } = await UL.api.get(`/api/passport/${liftCode}`);
      state.data = data;
      // Resolve the internal lift id from the passport bundle (needed for SOS/report).
      const lifts = (await UL.api.get('/api/lifts')).data;
      const match = lifts.find((l) => l.lift_code === liftCode);
      state.liftId = match ? match.id : null;
      renderHealth(); renderNotices(); renderSticker();
    } catch {}
  }

  function renderStatic() {
    $('title').textContent = t('passport_title');
    $('lang-chips').innerHTML = UL.i18n.chips();
    $('disclaimer').textContent = t('disclaimer');
    renderSos(); renderReport();
  }

  document.addEventListener('lang-change', () => { renderStatic(); renderHealth(); renderNotices(); renderSticker(); });
  UL.live.on('grade', load);
  UL.live.on('workorder', load);
  UL.live.on('tick', load);

  renderStatic(); load();
})();
