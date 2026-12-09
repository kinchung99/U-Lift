/* U-Lift nav.js — one consistent top navigation bar injected on EVERY page:
   Home · JMB Ops · Technician · Resident + live 5G status pill + guided-demo toggle. */
window.UL = window.UL || {};

UL.navUI = function () {
  const i = UL.icon;
  const path = location.pathname;
  const links = [
    { href: '/', label: 'Home', icon: 'home', match: () => path === '/' || path === '/index.html' },
    { href: '/manager/', label: 'JMB Ops', icon: 'ops', match: () => path.startsWith('/manager') },
    { href: '/tech/', label: 'Technician', icon: 'wrench', match: () => path.startsWith('/tech') },
    { href: '/resident/', label: 'Resident', icon: 'users', match: () => path.startsWith('/resident') || path.startsWith('/p/') }
  ];
  const bar = document.createElement('div');
  bar.className = 'topnav';
  bar.innerHTML = `
    <img class="mark" src="/assets/ulift-mark.svg" alt="U-Lift">
    <span class="brand">U<span>-</span>Lift</span>
    ${links.map((l, idx) => `<a class="nl ${l.match() ? 'active' : ''}" href="${l.href}">${i(l.icon)}<span class="txt">${l.label}</span></a>`).join('')}
    <span class="spacer"></span>
    <span class="pill-ai" title="The U-Lift AI engine (grades, forecasts, risk) was built with CodeBuddy">AI by CodeBuddy</span>
    <span class="pill-5g" id="ul-5g" title="Live link to the U-Lift backend">${i('signal')}<span id="ul-5g-txt">Live</span></span>
    <button class="btn-dark" id="ul-demo-toggle" style="padding:8px 16px;font-size:13px">${i('play', 'ic ic-sm')} 6-Step Demo</button>`;
  document.body.prepend(bar);

  // 5G pill mirrors the realtime connection state.
  const set5g = (s) => {
    const el = document.getElementById('ul-5g'), tx = document.getElementById('ul-5g-txt');
    if (!el) return;
    el.className = 'pill-5g' + (s === 'reconnecting' ? ' reconnecting' : s === 'offline' ? ' offline' : '');
    tx.textContent = s === 'live' ? 'Live' : s === 'reconnecting' ? 'Reconnecting' : 'Offline';
  };
  if (UL.live) { set5g(UL.live.state); UL.live.onState(set5g); }
  document.getElementById('ul-demo-toggle').onclick = () => UL.demoBar.toggle();
};
