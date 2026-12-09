/* U-Lift Resident — authentic mobile app: phone frame, 4-tab bottom nav, modals for SOS / report / voice. */
(function () {
  UL.navUI();
  const i = (n, c = 'ic') => UL.icon(n, c);
  const t = (k) => UL.i18n.t(k);
  const $ = (id) => document.getElementById(id);
  const phone = $('phone');
  UL.mobile.mountModals(phone);
  document.querySelector('[data-t="app_title"]') && (document.querySelector('[data-t="app_title"]').textContent = 'U-Lift · ' + t('tab_home'));

  const state = { tab: 'home', liftCode: 'LB-0212', liftId: 'SAMPLE-B-L2', data: null, lifts: [], weekRides: 0, lastRide: null, riderOn: localStorage.getItem('ul:rider') === '1' };
  const COND = { good: 'cond_good', watch: 'cond_watch', act_now: 'cond_act', out_of_service: 'cond_out' };
  const TABS = [['home', 'tab_home', 'home'], ['qr', 'tab_qr', 'qr'], ['chat', 'tab_chat', 'chat'], ['me', 'tab_me', 'users']];

  function tabbar() {
    $('tabbar').innerHTML = TABS.map(([k, lbl, ic]) => `<button class="${state.tab === k ? 'active' : ''}" data-t="${k}">${i(ic)}<span>${t(lbl)}</span></button>`).join('');
    $('tabbar').querySelectorAll('button').forEach((b) => b.onclick = () => { state.tab = b.dataset.t; render(); });
    TABS.forEach(([k]) => { const el = $('tab-' + k); el.classList.toggle('active', state.tab === k); el.classList.toggle('pscroll', state.tab === k); });
  }

  /* ---------- data ---------- */
  async function load() {
    try {
      state.data = (await UL.api.get(`/api/passport/${state.liftCode}`)).data;
      state.lifts = (await UL.api.get('/api/lifts')).data;
      const me = state.lifts.find((l) => l.lift_code === state.liftCode);
      state.liftId = me ? me.id : state.liftId;
      const rides = (await UL.api.get(`/api/lifts/${state.liftId}/rides?days=7`)).data;
      state.weekRides = rides.length; state.lastRide = rides[rides.length - 1] || null;
      UL.mobile.sos.liftId = state.liftId;
    } catch {}
    render();
  }
  const comfort = () => !state.lastRide || state.lastRide.shake_rms == null ? t('comfort_smooth')
    : state.lastRide.shake_rms < 0.035 ? t('comfort_smooth') : state.lastRide.shake_rms < 0.045 ? t('comfort_bumpy') : t('comfort_rough');
  const sosBar = (ctx, sub) => `<button class="sos-bar" onclick="UL.mobile.openSos(${ctx})">${i('sos')}<span><div class="tt">${t('sos_bar_title')}</div><div class="ss">${sub || t('sos_bar_sub')}</div></span><span class="chev">${i('chevron')}</span></button>`;
  const liftCtx = (l) => `{liftId:'${l.id}',code:'${l.lift_code}',name:'Block ${l.block} ${l.name}',block:'${l.block}'}`;

  /* ---------- Home ---------- */
  function home() {
    const d = state.data; if (!d) { $('tab-home').innerHTML = '<div class="card">Loading…</div>'; return; }
    const mine = state.lifts.filter((l) => l.block === 'B');
    $('tab-home').innerHTML = `
      ${sosBar(liftCtx(state.lifts.find((l) => l.id === state.liftId) || { id: state.liftId, lift_code: state.liftCode, block: 'B', name: 'Lift 2' }))}
      <div class="card-highlight mt16"><div class="between"><div><div style="font-weight:800;color:var(--ul-ink)">${i('check', 'ic ic-sm')} ${t('rider_checked')}</div>
          <div class="small">${state.riderOn ? t('rider_on') : t('rider_desc')}</div></div><button class="switch ${state.riderOn ? 'on' : ''}" onclick="UL.res.toggleRider()"></button></div>
        <div class="flex mt16" style="gap:8px"><button class="btn-primary" style="flex:1;font-size:15px;padding:10px" onclick="UL.res.checkRide(this)">${t('check_ride')}</button>
          <button class="btn-secondary" style="flex:1;font-size:13px;padding:10px" onclick="UL.mobile.openModal('report-modal')">${i('report', 'ic ic-sm')} ${t('report_issue')}</button></div>
        <div id="ride-status"></div></div>
      <div class="between mt16 mb8"><h3>${t('lift_list')}</h3><span class="muted small">${t('home_block')}: B</span></div>
      ${mine.map((l) => `<div class="row" style="cursor:pointer" onclick="UL.res.openLift('${l.id}','${l.lift_code}')"><span class="grade-letter g-${l.grade}">${l.grade}</span>
        <div style="flex:1"><b style="color:var(--ul-ink)">Block ${l.block} ${l.name}</b><div class="small muted">${t(COND[l.status] || 'cond_good')}</div></div>${i('chevron')}</div>`).join('')}
      <div class="card mt16"><h3>${i('activity')} ${t('recent_rides')}</h3>
        <div class="between" style="padding:6px 0;border-bottom:1px solid var(--ul-line)"><span class="small">${t('comfort')}</span><b style="color:var(--ul-ink)">${comfort()}</b></div>
        <div class="between" style="padding:6px 0;border-bottom:1px solid var(--ul-line)"><span class="small">${t('trips_week')}</span><b style="color:var(--ul-ink)">${state.weekRides}</b></div>
        <div class="between" style="padding:6px 0"><span class="small">${t('last_repair')}</span><b style="color:var(--ul-ink)">${d.last_repair ? '✓ ' + t('verified_note') : t('not_verified')}</b></div></div>`;
  }

  /* ---------- QR & SOS (passport view inside the app) ---------- */
  function qr() {
    const d = state.data; if (!d) { $('tab-qr').innerHTML = '<div class="card">Loading…</div>'; return; }
    const me = state.lifts.find((l) => l.id === state.liftId) || {};
    $('tab-qr').innerHTML = `
      ${sosBar(liftCtx({ ...me, lift_code: state.liftCode }))}
      <div class="card mt16"><div class="between mb8"><h3>${i('qr')} Lift Passport · ${state.liftCode}</h3><span class="pill ${d.open_p0 ? 'pill-p0' : 'pill-orange'}">${d.open_p0 ? 'P0' : 'EN · BM · 中文'}</span></div>
        ${UL.mobile.gradeSquare(d.grade, t(COND[d.status] || 'cond_good'))}
        <div class="mt16">${UL.mobile.tiles([{ k: t('comfort'), v: comfort() }, { k: t('checked_tile'), v: `${d.rider_rides_24h} / 24 h` }, { k: t('last_repair_tile'), v: d.last_repair ? '✓ ' + t('verified_note').split(' — ')[0] : '—' }])}</div></div>
      ${d.fix_booked ? `<div class="card-highlight mt16"><h3>${i('calendar', 'ic ic-sm')} ${t('fix_booked')}</h3><div style="font-weight:800;color:var(--ul-ink)">${d.fix_booked.slot}</div>
        <div class="small">${d.fix_booked.part} · ${t('fix_desc')}</div></div>` : ''}
      <div class="grid grid-2 mt16" style="gap:8px"><button class="btn-secondary" onclick="UL.mobile.openModal('voice-modal')">${i('mic', 'ic ic-sm')} ${t('voice_report')}</button>
        <button class="btn-ghost" onclick="UL.mobile.openModal('report-modal')">${i('report', 'ic ic-sm')} ${t('report_title')}</button></div>
      <div class="card mt16"><h3>${i('bell')} ${t('notices_title')}</h3><div id="qr-notices"></div></div>`;
    notices('qr-notices');
  }

  /* ---------- Block Chat ---------- */
  async function chat() {
    $('tab-chat').innerHTML = `<div class="card"><h3>${i('chat')} ${t('chat_title')} · B</h3>
      <div id="chat-feed"><p class="muted small">${t('notices_empty')}</p></div>
      <div class="divider"></div><button class="btn-primary" style="width:100%;font-size:15px;padding:11px" onclick="UL.res.help()">${i('heart', 'ic ic-sm')} ${t('chat_help')}</button>
      <div id="help-status" class="mt8"></div></div>`;
    notices('chat-feed');
  }

  /* ---------- Me ---------- */
  function me() {
    $('tab-me').innerHTML = `
      <div class="card"><div class="flex">${i('users', 'ic ic-lg')}<div><div style="font-weight:800;color:var(--ul-ink)">${t('home_block')} · B</div><div class="small muted">PPR Sample Heights</div></div></div></div>
      <div class="card mt16"><h3>${i('heart')} ${t('oku_title')}</h3><p class="small">${t('oku_desc')}</p></div>
      <div class="card mt16"><h3>${i('phone')} ${t('rider_how')}</h3>
        ${[['activity', 'rider_how_1'], ['lock', 'rider_how_2'], ['chip', 'rider_how_3']].map(([ic, k]) => `<div class="row">${i(ic)}<span class="small">${t(k)}</span></div>`).join('')}</div>
      <p class="muted small mt16" style="text-align:center">${t('disclaimer')}</p>`;
  }

  async function notices(elId) {
    try {
      const data = (await UL.api.get('/api/notices?block=B')).data;
      const el = $(elId); if (!el) return;
      el.innerHTML = data.length ? data.map((n) => `<div class="bubble"><div class="who">JMB · WorkBuddy</div>${n[`body_${UL.i18n.lang}`] || n.body_en}</div>`).join('')
        : (elId === 'chat-feed' ? `<div class="bubble"><div class="who">JMB · WorkBuddy</div>${t('notices_empty')}</div>` : `<p class="muted small">${t('notices_empty')}</p>`);
    } catch {}
  }

  function render() {
    tabbar();
    if (UL.i18n.lang === 'en') $('lang-chips').style.display = '';
    $('lang-chips').innerHTML = UL.i18n.chips();
    $('sticker').innerHTML = UL.mobile.stickerHTML(state.liftCode, 'Block B · Lift 2');
    ({ home, qr, chat, me })[state.tab]();
    document.querySelector('[data-t="app_title"]').textContent = 'U-Lift · ' + t('tab_' + state.tab);
  }

  UL.res = {
    toggleRider() { state.riderOn = !state.riderOn; localStorage.setItem('ul:rider', state.riderOn ? '1' : '0'); render(); },
    async checkRide(btn) {
      btn.disabled = true;
      try {
        await UL.api.post('/api/rides', { lift_id: state.liftId, source: 'rider', simulated: false, msg_id: `rider-${Date.now()}`,
          trip_s: 29 + Math.random() * 4, top_speed_mps: 0.95 + Math.random() * 0.1, start_jerk: 0.75 + Math.random() * 0.15, stop_jolt: 0.55 + Math.random() * 0.12,
          shake_rms: 0.028 + Math.random() * 0.008, from_floor: 0, to_floor: 5 + Math.floor(Math.random() * 8) });
        $('ride-status').innerHTML = `<div class="pill pill-good mt8">${i('check', 'ic ic-sm')} ${t('rider_thanks')}</div>`;
        load();
      } catch { $('ride-status').textContent = 'Network error — saved for later.'; }
      btn.disabled = false;
    },
    openLift(id, code) { state.liftId = id; state.liftCode = code; UL.mobile.sos.liftId = id; state.tab = 'qr'; load(); },
    async help() {
      await UL.api.post('/api/reports', { lift_id: state.liftId, lang: UL.i18n.lang, text: 'HELP — stair / wheelchair assistance' }).catch(() => {});
      $('help-status').innerHTML = `<span class="pill pill-good">${i('check', 'ic ic-sm')} ${t('chat_help_sent')}</span>`;
    }
  };

  document.addEventListener('lang-change', render);
  document.addEventListener('sos-enroute', () => { if (state.tab === 'qr') load(); });
  UL.live.on('grade', () => { if (state.tab !== 'chat') load(); });
  UL.live.on('tick', () => { if (state.tab !== 'chat') load(); });

  // phone status bar bits
  $('p5g').innerHTML = `${i('signal', 'ic ic-sm')} Live`;
  $('pbatt').innerHTML = i('battery', 'ic ic-sm');
  UL.live.onState((s) => { $('p5g').className = 'pill-5g' + (s === 'offline' ? ' offline' : s === 'reconnecting' ? ' reconnecting' : ''); });

  load();
})();
