/* U-Lift mobile.js — shared components for the Resident app and the public Lift Passport:
   language chips, the 1-Tap Emergency SOS modal (panic-proof), voice/text report modal,
   grade square, recent-ride tiles, QR sticker. EN / BM / 中文 only. */
window.UL = window.UL || {};

UL.mobile = (function () {
  const t = (k) => UL.i18n.t(k);
  const i = (n, c = 'ic') => UL.icon(n, c);
  const $ = (id) => document.getElementById(id);
  const REASONS = [
    { key: 'trapped', icon: 'elevator' },
    { key: 'stop_drop', icon: 'activity' },
    { key: 'power', icon: 'bolt' },
    { key: 'medical', icon: 'heart' }
  ];
  const SOS_LABEL = { trapped: 'Trapped inside', stop_drop: 'Sudden stop / drop', power: 'Power out', medical: 'Medical / wheelchair urgent' };
  const sos = { liftId: null, code: null, name: null, reason: null, people: 1, oku: false, id: null, start: null, timer: null, enroute: false };

  /* ---------- modals mounted inside a phone frame ---------- */
  function mountModals(phoneEl) {
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal-bg" id="sos-modal">
        <div class="modal">
          <div class="between mb8"><h3 style="color:var(--ul-crimson)">${i('sos')} <span data-t="sos_title"></span></h3>
            <button class="btn-ghost" onclick="UL.mobile.closeSos()">${i('chevron')}<span data-t="close"></span></button></div>
          <div class="tag ink mb8" id="sos-lift-tag">${i('qr', 'ic ic-sm')}</div>
          <p class="small muted mb8" data-t="sos_desc"></p>
          <div class="grid grid-2" id="sos-reasons" style="gap:8px"></div>
          <div class="between mt16">
            <div><div class="small" style="font-weight:700" data-t="sos_people"></div>
              <div class="counter mt8"><button onclick="UL.mobile.people(-1)">−</button><span id="sos-people" style="font-size:20px;font-weight:800;color:var(--ul-ink)">1</span><button onclick="UL.mobile.people(1)">+</button></div></div>
            <div style="text-align:right"><div class="small" style="font-weight:700" data-t="sos_oku"></div><button class="switch mt8" id="sos-oku" onclick="UL.mobile.oku()"></button></div>
          </div>
          <button class="sos-send" id="sos-send" onclick="UL.mobile.sendSOS()">${i('sos')}<span data-t="sos_send"></span></button>
          <a class="btn-secondary mt8" style="width:100%" href="tel:999">${i('phone', 'ic ic-sm')}<span data-t="call999"></span></a>
          <div class="sos-status" id="sos-status"></div>
          <p class="small muted mt8" data-t="stuck_alarm"></p>
        </div>
      </div>
      <div class="modal-bg" id="report-modal">
        <div class="modal">
          <div class="between mb8"><h3>${i('report')} <span data-t="report_title"></span></h3>
            <button class="btn-ghost" onclick="UL.mobile.closeModal('report-modal')">${i('chevron')}<span data-t="close"></span></button></div>
          <p class="small muted mb8" data-t="report_hint"></p>
          <textarea id="report-text" rows="3" data-ph="report_placeholder"></textarea>
          <button class="btn-primary mt8" style="width:100%" onclick="UL.mobile.sendReport()">${i('check', 'ic ic-sm')}<span data-t="report_send"></span></button>
          <div class="small mt8" id="report-status"></div>
        </div>
      </div>
      <div class="modal-bg" id="voice-modal">
        <div class="modal">
          <div class="between mb8"><h3>${i('mic')} <span data-t="voice_report"></span></h3>
            <button class="btn-ghost" onclick="UL.mobile.closeModal('voice-modal')">${i('chevron')}<span data-t="close"></span></button></div>
          <p class="small muted mb8" data-t="voice_hint"></p>
          <button class="btn-dark" style="width:100%" onclick="UL.mobile.listen()">${i('mic', 'ic ic-sm')}<span data-t="voice_start"></span></button>
          <textarea id="voice-text" rows="3" class="mt8" data-ph="report_placeholder"></textarea>
          <button class="btn-primary mt8" style="width:100%" onclick="UL.mobile.sendReport('voice-text','voice-status')">${i('check', 'ic ic-sm')}<span data-t="report_send"></span></button>
          <div class="small mt8" id="voice-status"></div>
        </div>
      </div>`;
    phoneEl.appendChild(wrap);
    document.querySelectorAll('[data-t]').forEach((el) => { const v = t(el.dataset.t); if (v && v !== el.dataset.t) el.textContent = v; });
    document.querySelectorAll('[data-ph]').forEach((el) => { el.placeholder = t(el.dataset.ph); });
  }

  function openModal(id) { $(id).classList.add('show'); }
  function closeModal(id) { $(id).classList.remove('show'); }

  /* ---------- SOS ---------- */
  function renderSos() {
    const rs = $('sos-reasons'); if (!rs) return;
    rs.innerHTML = REASONS.map((r) =>
      `<button class="sos-reason ${sos.reason === r.key ? 'on' : ''}" onclick="UL.mobile.reason('${r.key}')">${i(r.icon)}${t('sos_' + r.key)}</button>`).join('');
    $('sos-people').textContent = sos.people;
    $('sos-oku').className = 'switch mt8' + (sos.oku ? ' on' : '');
    $('sos-send').disabled = !sos.reason || !!sos.id;
  }
  function openSos(ctx) {
    Object.assign(sos, { liftId: ctx.liftId, code: ctx.code, name: ctx.name, reason: null, people: 1, oku: false, id: null, enroute: false });
    clearInterval(sos.timer);
    $('sos-lift-tag').innerHTML = `${i('qr', 'ic ic-sm')} ${ctx.block || ''} ${ctx.name || ''} · ${ctx.code || ''}`;
    $('sos-status').className = 'sos-status';
    renderSos();
    openModal('sos-modal');
  }
  function closeSos() { closeModal('sos-modal'); }
  function status(cls, html) { const el = $('sos-status'); el.className = `sos-status show ${cls}`; el.innerHTML = html; }
  function tick() {
    const s = Math.floor((Date.now() - sos.start) / 1000);
    status('sent', `${i('clock', 'ic ic-sm')} ${t('sos_sent')}<span class="mono" style="margin-left:auto">${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}</span>`);
  }

  async function sendSOS() {
    if (!sos.reason || sos.id) return;
    try {
      const out = await UL.api.post('/api/alerts/p0', {
        lift_id: sos.liftId, source: 'rider', reason: 'sos',
        sos_type: sos.reason, phones_in_car: sos.people, has_oku: sos.oku,
        msg_id: `qr-${sos.code || 'lift'}-${Date.now()}`
      });
      sos.id = out.id; sos.start = Date.now();
      tick(); sos.timer = setInterval(tick, 1000);
      renderSos();
    } catch { status('sent', 'Network error — press the lift alarm button.'); }
  }

  // Live sync: technician responds -> "on the way"; Clear P0 -> all clear.
  UL.live.on('p0_update', (d) => {
    if (sos.id && d.alert_id === sos.id && d.status === 'enroute') {
      sos.enroute = true; clearInterval(sos.timer);
      status('enroute', `${i('check', 'ic ic-sm')} ${t('sos_enroute')}`);
      document.dispatchEvent(new CustomEvent('sos-enroute', { detail: d }));
    }
  });
  UL.live.on('p0_resolved', (d) => {
    if (sos.id && d.alert_id === sos.id) {
      clearInterval(sos.timer);
      status('clear', `${i('check', 'ic ic-sm')} ${t('sos_clear')}`);
      sos.id = null; renderSos();
      document.dispatchEvent(new CustomEvent('sos-clear', { detail: d }));
    }
  });

  /* ---------- report / voice ---------- */
  function listen() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const ta = $('voice-text');
    if (!SR) { ta.focus(); return; }
    const rec = new SR();
    rec.lang = UL.i18n.lang === 'zh' ? 'zh-CN' : UL.i18n.lang === 'ms' ? 'ms-MY' : 'en-MY';
    rec.onresult = (e) => { ta.value = e.results[0][0].transcript; };
    rec.start();
  }
  async function sendReport(textId = 'report-text', statusId = 'report-status') {
    const text = $(textId).value.trim(); if (!text) return;
    try {
      await UL.api.post('/api/reports', { lift_id: sos.liftId || 'SAMPLE-B-L2', lang: UL.i18n.lang, text });
      $(statusId).innerHTML = `<span class="pill pill-good">${i('check', 'ic ic-sm')} ${t('report_thanks')}</span>`;
      $(textId).value = '';
      setTimeout(() => closeModal(textId === 'voice-text' ? 'voice-modal' : 'report-modal'), 1400);
    } catch { $(statusId).textContent = 'Network error.'; }
  }

  /* ---------- small visual pieces ---------- */
  function gradeSquare(grade, label) {
    return `<div class="flex" style="gap:14px"><span class="grade-big g-${grade}">${grade}</span>
      <div style="font-weight:700;color:var(--ul-ink);font-size:16px;line-height:1.4">${label}</div></div>`;
  }
  function tiles(items, cols = 3) {
    return `<div class="grid grid-${cols}" style="gap:8px">${items.map((it) => `<div class="tile"><div class="k">${it.k}</div><div class="v">${it.v}</div></div>`).join('')}</div>`;
  }
  function stickerHTML(code, name) {
    const base = (window.UL_BASE || '').replace(/\/$/, '');
    const url = `${location.origin}${base}/p/${code}`;
    const qr = `https://api.qrserver.com/v1/create-qr-code/?size=180x180&qzone=2&data=${encodeURIComponent(url)}`;
    return `<div class="sticker-frame"><img src="${base}/assets/ulift-mark.svg" style="height:36px" alt="U-Lift">
      <h2 style="margin:8px 0 4px;font-size:20px">${name}</h2>
      <p class="muted small mb8">${t('sticker_scan')}</p>
      <img src="${qr}" width="180" height="180" alt="QR" onerror="this.outerHTML='<b>${code}</b>'">
      <p class="small mt8" style="font-weight:700;color:var(--ul-orange-text)">${url}</p></div>
      <button class="btn-secondary mt8" style="width:100%" onclick="window.print()">${i('printer', 'ic ic-sm')} ${t('print_sticker')}</button>`;
  }
  function langChips(elId) { $(elId).innerHTML = UL.i18n.chips(); }

  return { mountModals, openModal, closeModal, openSos, closeSos, reason: (r) => { sos.reason = r; renderSos(); },
    people: (d) => { sos.people = Math.max(1, Math.min(20, sos.people + d)); renderSos(); },
    oku: () => { sos.oku = !sos.oku; renderSos(); }, sendSOS, listen, sendReport, gradeSquare, tiles, stickerHTML, langChips, sos, SOS_LABEL };
})();
