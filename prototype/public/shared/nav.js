/* U-Lift nav.js — one top navigation bar on every page:
   Dashboard · JMB · Technician · Resident · Studio · How it works, plus the live status pill and demo toggle. */
window.UL = window.UL || {};

UL.navUI = function () {
  const i = UL.icon;
  const base = (window.UL_BASE || '').replace(/\/$/, '');
  const u = (p) => `${base}${p}`;
  const raw = location.pathname;
  const path = base && raw.startsWith(base) ? (raw.slice(base.length) || '/') : raw;
  const staticMode = !!(window.UL_STATIC && !UL.apiOrigin);
  const links = [
    { href: '/', label: 'Dashboard', icon: 'gauge', match: () => path === '/' || path === '/index.html' },
    { href: '/manager/', label: 'JMB', icon: 'ops', match: () => path.startsWith('/manager') },
    { href: '/tech/', label: 'Technician', icon: 'wrench', match: () => path.startsWith('/tech') },
    { href: '/resident/', label: 'Resident', icon: 'users', match: () => path.startsWith('/resident') || path.startsWith('/p/') || path.startsWith('/passport') },
    { href: '/simulator/', label: 'Studio', icon: 'sliders', match: () => path.startsWith('/simulator') },
    { href: '/about/', label: 'How it works', icon: 'layers', match: () => path.startsWith('/about') }
  ];
  const bar = document.createElement('nav');
  bar.className = 'topnav';
  bar.setAttribute('aria-label', 'Main');
  const pillTitle = staticMode
    ? 'Interactive browser demo on GitHub Pages (data simulated in-browser). Run the Node.js server for live Pi 5 / ESP32-S3 hardware.'
    : 'Live link to the U-Lift backend';
  bar.innerHTML = `
    <a class="brand" href="${u('/')}" aria-label="U-Lift dashboard"><img src="${u('/assets/ulift-mark.svg')}" alt=""><span class="wm">U<b>-</b>Lift</span></a>
    ${links.map((l) => `<a class="nl ${l.match() ? 'active' : ''}" href="${u(l.href)}" ${l.match() ? 'aria-current="page"' : ''}>${i(l.icon)}<span class="txt">${l.label}</span></a>`).join('')}
    <span class="spacer"></span>
    <span class="pill-5g" id="ul-5g" title="${pillTitle}"><span id="ul-5g-txt">${staticMode ? 'Demo' : 'Live'}</span></span>
    <button class="btn-dark nav-demo" id="ul-demo-toggle">${i('play', 'ic ic-sm')} Demo</button>`;
  document.body.prepend(bar);

  const set5g = (s) => {
    const el = document.getElementById('ul-5g'), tx = document.getElementById('ul-5g-txt');
    if (!el) return;
    el.className = 'pill-5g' + (s === 'reconnecting' || s === 'connecting' ? ' reconnecting' : s === 'offline' ? ' offline' : '');
    tx.textContent = s === 'live' ? (staticMode ? 'Demo' : 'Live') : s === 'offline' ? 'Offline' : 'Connecting';
  };
  if (UL.live) { set5g(UL.live.state); UL.live.onState(set5g); }
  document.getElementById('ul-demo-toggle').onclick = () => UL.demoBar.toggle();
};
