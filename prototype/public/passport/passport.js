/* U-Lift public Lift Passport — /p/:liftCode, no login. Same phone shell + SOS modal as the Resident app. */
(function () {
  UL.navUI();
  const i = (n, c = 'ic') => UL.icon(n, c);
  const t = (k) => UL.i18n.t(k);
  const $ = (id) => document.getElementById(id);
  const code = decodeURIComponent(location.pathname.split('/')[2] || 'LB-0212');
  const state = { data: null, lift: null };
  UL.mobile.mountModals($('phone'));
  const COND = { good: 'cond_good', watch: 'cond_watch', act_now: 'cond_act', out_of_service: 'cond_out' };

  async function load() {
    try {
      state.data = (await UL.api.get(`/api/passport/${code}`)).data;
      state.lift = ((await UL.api.get('/api/lifts')).data || []).find((l) => l.lift_code === code) || null;
      UL.mobile.sos.liftId = state.lift ? state.lift.id : 'SAMPLE-B-L2';
      UL.mobile.sos.code = code;
    } catch {}
    render();
  }

  function render() {
    const d = state.data;
    $('title').textContent = t('passport_title');
    $('lang-chips').innerHTML = UL.i18n.chips();
    $('p5g').innerHTML = `${i('signal', 'ic ic-sm')} Live`;
    if (!d) { $('view').innerHTML = '<div class="card">Loading…</div>'; return; }
    const ctx = `{liftId:'${state.lift ? state.lift.id : 'SAMPLE-B-L2'}',code:'${code}',name:'${d.name}',block:'${d.block}'}`;
    $('view').innerHTML = `
      <button class="sos-bar" onclick="UL.mobile.openSos(${ctx})">${i('sos')}<span><div class="tt">${t('sos_bar_title')}</div><div class="ss">${t('sos_bar_sub')}</div></span><span class="chev">${i('chevron')}</span></button>
      <div class="card mt16"><div class="between mb8"><h3>${i('qr')} ${d.name} · ${code}</h3><span class="pill ${d.open_p0 ? 'pill-p0' : 'pill-orange'}">${d.open_p0 ? 'P0 ACTIVE' : 'EN · BM · 中文'}</span></div>
        ${UL.mobile.gradeSquare(d.grade, t(COND[d.status] || 'cond_good'))}
        <div class="mt16">${UL.mobile.tiles([{ k: t('rides_checked').split(' ')[0] === 'rides' ? 'Rides (24 h)' : t('rides_checked'), v: d.rider_rides_24h },
          { k: t('checked_tile'), v: d.rider_rides_24h > 0 ? '✓' : '—' }, { k: t('last_repair_tile'), v: d.last_repair ? '✓' : '—' }])}</div>
        <div class="muted small mt8">${d.rider_rides_24h} ${t('rides_checked')}${d.last_repair ? ` · ${t('verified_note')}` : ''}</div></div>
      ${d.fix_booked ? `<div class="card-highlight mt16"><h3>${i('calendar', 'ic ic-sm')} ${t('fix_booked')}</h3><div style="font-weight:800;color:var(--ul-ink)">${d.fix_booked.slot}</div>
        <div class="small">${d.fix_booked.part} · ${t('fix_desc')}</div></div>` : ''}
      <div class="grid grid-2 mt16" style="gap:8px"><button class="btn-secondary" onclick="UL.mobile.openModal('voice-modal')">${i('mic', 'ic ic-sm')} ${t('voice_report')}</button>
        <button class="btn-ghost" onclick="UL.mobile.openModal('report-modal')">${i('report', 'ic ic-sm')} ${t('report_title')}</button></div>
      <div class="card mt16"><h3>${i('bell')} ${t('notices_title')}</h3><div id="notices"></div></div>
      <div class="card-highlight mt16"><div class="small" style="font-weight:700">${i('sos', 'ic ic-sm')} ${t('stuck_alarm')}</div></div>
      <p class="muted small mt16" style="text-align:center">${t('disclaimer')}</p>`;
    $('sticker').innerHTML = UL.mobile.stickerHTML(code, d.name);
    UL.api.get(`/api/notices?block=${d.block}`).then(({ data }) => {
      $('notices').innerHTML = data.length ? data.map((n) => `<div class="bubble"><div class="who">JMB · WorkBuddy</div>${n[`body_${UL.i18n.lang}`] || n.body_en}</div>`).join('') : `<p class="muted small">${t('notices_empty')}</p>`;
    }).catch(() => {});
  }

  document.addEventListener('lang-change', render);
  UL.live.on('grade', load); UL.live.on('workorder', load); UL.live.on('tick', load);
  UL.live.onState((s) => { $('p5g').className = 'pill-5g' + (s === 'offline' ? ' offline' : s === 'reconnecting' ? ' reconnecting' : ''); });
  load();
})();
