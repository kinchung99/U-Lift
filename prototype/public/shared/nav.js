/* U-Lift nav.js — one top navigation bar on every page:
   Dashboard · JMB · Technician · Resident · Studio · How it works, plus the live status pill and demo toggle. */
window.UL = window.UL || {};

UL.navUI = function () {
  const i = UL.icon;
  const path = location.pathname;
  const links = [
    { href: '/', label: 'Dashboard', icon: 'gauge', match: () => path === '/' || path === '/index.html' },
    { href: '/manager/', label: 'JMB', icon: 'ops', match: () => path.startsWith('/manager') },
    { href: '/tech/', label: 'Technician', icon: 'wrench', match: () => path.startsWith('/tech') },
    { href: '/resident/', label: 'Resident', icon: 'users', match: () => path.startsWith('/resident') || path.startsWith('/p/') },
    { href: '/simulator/', label: 'Studio', icon: 'sliders', match: () => path.startsWith('/simulator') },
    { href: '/about/', label: 'How it works', icon: 'layers', match: () => path.startsWith('/about') }
  ];
  const bar = document.createElement('nav');
  bar.className = 'topnav';
  bar.setAttribute('aria-label', 'Main');
  bar.innerHTML = `
    <a class="brand" href="/" aria-label="U-Lift dashboard"><img src="/assets/ulift-mark.svg" alt=""><span class="wm">U<b>-</b>Lift</span></a>
    ${links.map((l) => `<a class="nl ${l.match() ? 'active' : ''}" href="${l.href}" ${l.match() ? 'aria-current="page"' : ''}>${i(l.icon)}<span class="txt">${l.label}</span></a>`).join('')}
    <span class="spacer"></span>
    <span class="pill-5g" id="ul-5g" title="Live link to the U-Lift backend"><span id="ul-5g-txt">Live</span></span>
    <button class="btn-dark nav-demo" id="ul-demo-toggle">${i('play', 'ic ic-sm')} Demo</button>`;
  document.body.prepend(bar);

  const set5g = (s) => {
    const el = document.getElementById('ul-5g'), tx = document.getElementById('ul-5g-txt');
    if (!el) return;
    el.className = 'pill-5g' + (s === 'reconnecting' || s === 'connecting' ? ' reconnecting' : s === 'offline' ? ' offline' : '');
    tx.textContent = s === 'live' ? 'Live' : s === 'offline' ? 'Offline' : 'Connecting';
  };
  if (UL.live) { set5g(UL.live.state); UL.live.onState(set5g); }
  document.getElementById('ul-demo-toggle').onclick = () => UL.demoBar.toggle();
};
