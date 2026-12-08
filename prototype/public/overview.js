/* U-Lift Overview — split ULTRA hero, launchers, storyboard, categorized diagram tabs. */
(function () {
  UL.navUI();
  const i = (n, c = 'ic') => UL.icon(n, c);
  const $ = (id) => document.getElementById(id);

  /* ---------- hero hardware visual + live floating status bar ---------- */
  $('hw-visual').innerHTML = `
    <svg viewBox="0 0 260 150" style="width:100%;max-width:260px" aria-label="U-Lift Box hardware">
      <rect x="30" y="30" width="200" height="100" rx="14" fill="#1f1f1f" stroke="#FF7300" stroke-width="2"/>
      <rect x="48" y="48" width="84" height="64" rx="6" fill="#0B0B0B" stroke="#444"/>
      <text x="90" y="84" text-anchor="middle" font-size="11" font-weight="800" fill="#fff">Pi 5</text>
      <circle cx="170" cy="62" r="11" fill="none" stroke="#FF7300" stroke-width="2"/><path d="M170 56v6l4 2" stroke="#FF7300" stroke-width="2" fill="none"/>
      <circle cx="200" cy="62" r="11" fill="none" stroke="#FF7300" stroke-width="2"/><path d="M195 62h10M200 57v10" stroke="#FF7300" stroke-width="2"/>
      <rect x="156" y="88" width="56" height="18" rx="4" fill="#0B0B0B" stroke="#444"/><text x="184" y="101" text-anchor="middle" font-size="8" fill="#FF7300" font-weight="700">5G</text>
      <path d="M115 30V14M150 30V14M185 30V14" stroke="#666" stroke-dasharray="3 3"/>
      <text x="60" y="22" font-size="9" fill="#aaa">motion</text><text x="138" y="22" font-size="9" fill="#aaa">baro</text><text x="186" y="22" font-size="9" fill="#aaa">mic</text>
    </svg>`;
  $('hw-parts').innerHTML = [
    ['chip', 'Raspberry Pi 5 — edge AI, works offline'], ['activity', 'MPU-6050 motion · shake, jerks, door jolts'],
    ['gauge', 'BMP390 barometer — floors, speed, entrapment'], ['mic', 'USB mic — loudness numbers only, no recordings'],
    ['signal', 'U Mobile ULTRA5G link — rides up, P0 alerts first']
  ].map(([ic, txt]) => `<div class="part">${i(ic)}<span>${txt}</span></div>`).join('');

  async function floats() {
    try {
      const { data } = await UL.api.get('/api/overview');
      const c = data.counts;
      $('float-bar').innerHTML = `
        <span class="flex"><span class="dot dot-orange"></span> PPR Sample Heights · 12 lifts</span>
        <span class="flex" style="gap:10px">
          <span class="flex"><span class="dot dot-good"></span>${c.good || 0}</span>
          <span class="flex"><span class="dot dot-watch"></span>${c.watch || 0}</span>
          <span class="flex"><span class="dot dot-act"></span>${c.act_now || 0}</span>
          <span class="flex"><span class="dot dot-out"></span>${c.out_of_service || 0}</span>
        </span>`;
    } catch {}
  }
  floats();
  UL.live.on('grade', floats); UL.live.on('tick', floats);
  $('start-demo').onclick = () => { UL.demoBar.open(); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  /* ---------- launchers ---------- */
  const LAUNCHERS = [
    { href: '/manager/', title: 'JMB Manager', desc: 'Building skyline, lift hardware, repairs & proof, WorkBuddy chat.', art: 'dark', icon: 'ops', who: 'Building manager' },
    { href: '/tech/', title: 'Technician', desc: 'Field workbench: jobs, sensor signals, AI repair plan, P0 rescue.', art: 'orange', icon: 'wrench', who: 'Lift technician' },
    { href: '/resident/', title: 'Resident & QR', desc: 'Rider mode, Lift Passport in 3 languages, 1-tap Emergency SOS.', art: 'crimson', icon: 'qr', who: 'Residents & riders' }
  ];
  $('launchers').innerHTML = LAUNCHERS.map((l) => `
    <a class="launcher" href="${l.href}">
      <div class="art ${l.art}"><svg viewBox="0 0 300 120" aria-hidden="true">
        <rect x="112" y="22" width="76" height="76" rx="18" fill="rgba(255,255,255,.14)"/>
        <g transform="translate(126 36) scale(2)" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${UL.icon(l.icon).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g>
        <circle cx="60" cy="40" r="5" fill="rgba(255,255,255,.5)"/><circle cx="240" cy="80" r="7" fill="rgba(255,255,255,.35)"/><circle cx="250" cy="30" r="4" fill="rgba(255,255,255,.5)"/>
      </svg></div>
      <div class="lb"><div><div class="tag mb8" style="background:var(--ul-page)">${l.who}</div><h3>${l.title}</h3><p>${l.desc}</p></div>
        <span class="arrow">${i('arrow')}</span></div>
    </a>`).join('');

  /* ---------- storyboard ---------- */
  const STORY = [
    ['REAL', 'Live ride', 'Ride the venue lift with the box — the fingerprint appears in ~2 s.', 'elevator'],
    ['SIM', '8 AM rush', '50 crowded rides stay ✓ Good — load-adjusted, no false alarm.', 'users'],
    ['REAL', 'Box goes silent', 'Sensor offline — lift OK per rider phones. Never "lift down".', 'chip'],
    ['SIM', '10 days of wear', '▲ Watch → ● Act now. WorkBuddy drafts the work order + notice.', 'chart'],
    ['SIM', 'Fake fix vs real fix', 'Readings stay high → Held. Real fix → ✓ Verified, payment released.', 'check'],
    ['REAL', 'P0 entrapment', 'TEST button or a still car between floors → technician alert in <2 s.', 'sos']
  ];
  $('story').innerHTML = STORY.map(([mode, title, desc, ic], k) => `
    <div class="story"><div class="num">${k + 1}</div>
      <div class="flex mb8" style="justify-content:space-between"><span style="color:var(--ul-orange)">${i(ic, 'ic ic-lg')}</span>
        <span class="pill ${mode === 'REAL' ? 'pill-real' : 'pill-sim'}">${mode === 'REAL' ? 'REAL' : 'SIMULATED'}</span></div>
      <h4>${title}</h4><p>${desc}</p></div>`).join('');

  /* ---------- category tabs + sub-toggles ---------- */
  $('tabs').addEventListener('click', (e) => {
    const b = e.target.closest('.tab'); if (!b) return;
    document.querySelectorAll('#tabs .tab').forEach((x) => x.classList.toggle('active', x === b));
    ['apps', 'how', 'hardware'].forEach((k) => { $('tab-' + k).style.display = b.dataset.tab === k ? '' : 'none'; });
  });
  const HOW = { arch: '/assets/system-architecture.svg', compare: '/assets/today-vs-ulift.svg' };
  const HW = { box: '/assets/ulift-box.svg', placement: '/assets/placement.svg', wiring: '/assets/wiring.svg' };
  $('tab-how').addEventListener('click', (e) => {
    const b = e.target.closest('.subtab'); if (!b) return;
    document.querySelectorAll('#tab-how .subtab').forEach((x) => x.classList.toggle('active', x === b));
    $('how-img').src = HOW[b.dataset.v];
  });
  $('tab-hardware').addEventListener('click', (e) => {
    const b = e.target.closest('.subtab'); if (!b) return;
    document.querySelectorAll('#tab-hardware .subtab').forEach((x) => x.classList.toggle('active', x === b));
    $('hw-img').src = HW[b.dataset.v];
  });
})();
