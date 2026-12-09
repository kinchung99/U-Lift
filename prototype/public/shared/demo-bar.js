/* U-Lift demo-bar.js — guided 6-step pitch demo, toggled from the top nav.
   Each step has a home page. Next / Prev take you there and point at what is about to change;
   Run fires the step (navigating first if needed) and then annotates what changed with
   numbered rings and callouts (UL.guide). The bar stays open across pages (sessionStorage).
   Steps 1/3/6 are REAL (they arrive from the hardware; the button is a labelled SIM fallback),
   steps 2/4/5 are SIMULATED replays on the server. */
window.UL = window.UL || {};

/* ================= UL.guide: rings + callouts that track their targets ================= */
UL.guide = (function () {
  let layer = null, recs = [], raf = 0, timers = [];
  const reduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const resolve = (t) => { try { return typeof t === 'function' ? t() : document.querySelector(t); } catch { return null; } };
  const announce = (on) => document.dispatchEvent(new CustomEvent('guide-change', { detail: on }));

  function clear() {
    timers.forEach(clearTimeout); timers = []; cancelAnimationFrame(raf);
    if (layer) { const old = layer; old.classList.add('out'); setTimeout(() => old.remove(), 320); }
    layer = null; recs = [];
    announce(false);
  }
  function headerBottom() {
    let b = 0;
    document.querySelectorAll('.topnav, .demo-bar.show').forEach((el) => { b = Math.max(b, el.getBoundingClientRect().bottom); });
    return b;
  }
  function reveal(el) {
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) return;
    if (r.top < headerBottom() + 8 || r.bottom > innerHeight - 16) el.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'center' });
  }
  /** items: [{ t: selector | () => Element, label, light }]; kind: 'watch' (before) | 'change' (after). */
  function show(items, { kind = 'change', stagger = 1300 } = {}) {
    clear();
    if (!items || !items.length) return;
    layer = document.createElement('div');
    layer.className = 'guide-layer';
    layer.setAttribute('aria-live', 'polite');
    document.body.appendChild(layer);
    items.forEach((it, k) => timers.push(setTimeout(() => add(it, k, kind), k * (reduced() ? 300 : stagger))));
    loop();
    announce(true);
  }
  function add(it, k, kind) {
    if (!layer) return;
    const ring = document.createElement('div');
    ring.className = `g-ring ${kind}${it.light ? ' light' : ''}`;
    const tip = document.createElement('div');
    tip.className = `g-tip ${kind}${it.light ? ' light' : ''}`;
    tip.innerHTML = `${kind === 'watch' ? '<span class="g-dot"></span>' : `<span class="g-n">${k + 1}</span>`}<span>${it.label}</span>`;
    layer.append(ring, tip);
    recs.push({ it, ring, tip });
    const el = resolve(it.t);
    if (el) reveal(el);
  }
  function place(rec) {
    const el = resolve(rec.it.t);
    const r = el && el.getBoundingClientRect();
    const hidden = !r || (!r.width && !r.height);
    rec.ring.style.visibility = rec.tip.style.visibility = hidden ? 'hidden' : 'visible';
    if (hidden) return;
    const pad = 6;
    rec.ring.style.transform = `translate(${r.left - pad}px, ${r.top - pad}px)`;
    rec.ring.style.width = `${r.width + pad * 2}px`;
    rec.ring.style.height = `${r.height + pad * 2}px`;
    const tw = rec.tip.offsetWidth, th = rec.tip.offsetHeight;
    let y = r.bottom + pad + 10, side = 'below';
    if (y + th > innerHeight - 8) { y = r.top - pad - 10 - th; side = 'above'; }
    let x = Math.max(8, Math.min(r.left, innerWidth - tw - 8));
    // Wide banners: sit inside, on their empty right side, instead of covering what is below.
    if (y < 8 || (rec.it.inside && r.width > tw + 120)) {
      x = Math.min(innerWidth - tw - 8, r.right - tw - 16);
      y = Math.max(8, r.top + (r.height - th) / 2); side = 'inside';
    } else if (rec.it.right && r.right + 18 + tw < innerWidth - 8) {
      x = r.right + 18; y = r.top + (r.height - th) / 2; side = 'right';
    }
    rec.tip.style.transform = `translate(${x}px, ${y}px)`;
    rec.tip.dataset.side = side;
    rec.tip.style.setProperty('--ax', `${Math.max(14, Math.min(tw - 14, r.left + Math.min(r.width / 2, 30) - x))}px`);
  }
  // Notes slide under the sticky nav and demo bar instead of covering them.
  function loop() {
    if (layer) layer.style.clipPath = `inset(${headerBottom()}px 0 0 0)`;
    recs.forEach(place); raf = requestAnimationFrame(loop);
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && layer) clear(); });

  return { show, clear, get active() { return !!layer; } };
})();

/* ================= the 6-step demo ================= */
UL.demoBar = (function () {
  const i = (n) => UL.icon(n, 'ic ic-sm');
  const B2 = 'SAMPLE-B-L2', A1 = 'SAMPLE-A-L1';
  const short = (id) => id.replace('SAMPLE-', '').replace('-L', '');
  const car = (id) => `#twin-svg .car[data-lift="${id}"]`;
  const node = (id) => `#netmap .node[data-lift="${id}"]`;
  const post = (path, body) => UL.api.post(path, body || {});
  const gradeOf = async (id) => { try { const l = (await UL.api.get('/api/lifts')).data.find((x) => x.id === id); return l ? l.grade : null; } catch { return null; } };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const STEPS = [
    { n: '1', mode: 'REAL', title: 'Live ride', where: 'Dashboard', page: '/', lift: B2,
      script: 'Ride the lift with the Pi on the roof. The ride shows up in about 2 s.',
      action: 'Simulate ride', run: () => post('/api/demo/ride', { lift_id: B2 }),
      listen: 'ride', verify: (d) => `Ride received, grade ${d.grade} (${d.simulated === false || d.simulated === 0 ? 'real' : 'simulated'})`,
      watch: [{ t: car(B2), label: 'Block B Lift 2. Its Pi node rides on the car roof.' }],
      changes: () => [
        { t: car(B2), label: 'The ride flies to the U Mobile 5G cell' },
        { t: '#sensors-card .sensor-grid', label: 'Every reading is compared with this lift’s own normal' },
        { t: '#feed .ev', label: 'Logged in the cloud in under 2 s' }
      ] },
    { n: '2', mode: 'SIM', title: '8 AM rush replay', where: 'Dashboard', page: '/', lift: A1,
      script: '50 crowded morning rides. The grade stays Good.',
      action: 'Play rush replay',
      run: async () => ({ ...(await post('/api/demo/rush')), before: await gradeOf(A1) }),
      verify: (d) => (d.stayed_good ? '✓ Stayed Good, no false alarm' : `Grade ${d.grade}`),
      watch: [{ t: car(A1), label: 'Block A Lift 1 at 8 AM: a full car on every trip' }],
      changes: (d) => [
        { t: '#stats .stat', label: 'Running-well count stays the same' },
        { t: car(A1), label: `Grade ${d.grade} after 50 crowded rides. No false alarm.` },
        { t: '#sensors-card .sensor-grid', label: 'More shake, judged against the rush-hour normal' }
      ] },
    { n: '3', mode: 'REAL', title: 'Pi goes silent', where: 'Dashboard', page: '/', lift: B2,
      script: 'Unplug the Pi. Rider phones keep checking the lift.',
      action: 'Simulate Pi offline', run: () => post('/api/demo/boxoffline', { lift_id: B2 }),
      listen: 'box_offline', verify: (d) => `Sensor offline. ${d.rider_rides_24h} rider checks say the lift is fine`,
      watch: [{ t: node(B2), label: 'The Pi node on Block B Lift 2' }],
      changes: (d) => [
        { t: node(B2), label: 'No heartbeat for 30 s, so the node turns grey' },
        { t: '#nodes-count', label: 'One node down' },
        { t: '#node-detail .card-highlight', label: `${d.rider_rides_24h} rider checks still vouch for the lift: a sensor fault, not a breakdown` }
      ] },
    { n: '4', mode: 'SIM', title: '10 days of wear', where: 'Dashboard', page: '/', lift: B2,
      script: 'Door rollers wear out. Watch, then Act now, and a work order is drafted.',
      action: 'Play wear replay',
      run: async () => { const before = await gradeOf(B2); return { ...(await post('/api/demo/wear', { lift_id: B2 })), before }; },
      verify: (d) => `Grade ${[d.before, ...d.grades].filter((g, k, a) => g && g !== a[k - 1]).join(' → ')}${d.work_order ? `, ${d.work_order.id} drafted` : ''}`,
      watch: [{ t: car(B2), label: 'Block B Lift 2 before the wear replay' }],
      changes: (d) => [
        { t: car(B2), label: `Grade ${d.before || d.grades[0]} → ${d.final_grade} over 10 compressed days` },
        d.work_order && { t: `#insights [data-approve="${d.work_order.id}"]`, label: `${d.work_order.id} drafted. A person approves it.` },
        { t: '#elevator-card .part-row[data-part="door_rollers_track"]', label: 'The AI names the part: door rollers' },
        { t: '#forecast-card svg', label: 'The forecast crosses the fix-now line' }
      ].filter(Boolean) },
    { n: '5a', mode: 'SIM', title: 'Fake fix', where: 'Technician, repair proof', page: '/tech/#proof',
      script: 'Marked fixed, but the rides still read high. Payment is held.',
      action: 'Run fake fix', run: () => post('/api/demo/fakefix', { phase: 1, lift_id: B2 }),
      verify: (d) => (d.result === 'held' ? 'Held, payment withheld' : d.error || 'Done'),
      watch: [{ t: '#proof-banner', label: 'Repair proof for the Block B Lift 2 job', inside: true }],
      changes: () => [
        { t: '#proof-banner', label: '“Fixed”, but the next rides still read high', inside: true },
        { t: '#proof-chart', label: 'Before and after: no improvement' },
        { t: '#proof-pay', label: 'Payment held automatically' }
      ] },
    { n: '5b', mode: 'SIM', title: 'Real fix', where: 'Technician, repair proof', page: '/tech/#proof',
      script: 'After the real repair, the rides read normal again.',
      action: 'Run real fix', run: () => post('/api/demo/fakefix', { phase: 2, lift_id: B2 }),
      verify: (d) => (d.result === 'verified' ? '✓ Verified, payment released' : d.error || 'Done'),
      watch: [{ t: '#proof-banner', label: 'The same job, after a real repair', inside: true }],
      changes: () => [
        { t: '#proof-banner', label: 'Verified: the next rides read normal', inside: true },
        { t: '#proof-chart', label: 'Readings back near 1.0×, this lift’s normal' },
        { t: '#proof-pay', label: 'Payment released' }
      ] },
    { n: '6', mode: 'REAL', title: 'P0 entrapment', where: 'Technician', page: '/tech/#jobs',
      script: 'Hold TEST for 3 s on the Pi, or stop the car between floors.',
      action: 'Simulate P0', run: () => post('/api/demo/p0', { lift_id: B2 }),
      listen: 'p0',
      verify: (d) => {
        const a = d.alert || d, bf = d.between_floors || (a.between_floors ? JSON.parse(a.between_floors) : []);
        return `P0 on ${short(a.lift_id || B2)}, between floors ${(bf || []).join(' and ')}. On screen in under 2 s`;
      },
      watch: [{ t: '.sitem[data-v="rescue"]', label: 'A P0 takes over the technician’s screen' }],
      changes: () => [
        { t: '#p0-timer', label: 'On screen in under 2 s', light: true, right: true },
        { t: '#p0-floors', label: 'Where the car stopped, from the barometer', light: true, right: true },
        { t: '#p0-note', label: 'Raised by the Pi, even if no one presses the alarm', light: true, right: true },
        { t: '.p0-overlay .actions .btn-light', label: 'Tells the resident’s phone that help is coming', light: true }
      ] }
  ];

  const KEY = 'ul:demo', PENDING = 'ul:demo-pending';
  const saved = (() => { try { return JSON.parse(sessionStorage.getItem(KEY)) || {}; } catch { return {}; } })();
  let idx = Math.min(Math.max(0, saved.idx || 0), STEPS.length - 1);
  let bar, stepEl, statusEl, statusTimer, busy = false;

  const base = (window.UL_BASE || '').replace(/\/$/, '');
  const persist = () => sessionStorage.setItem(KEY, JSON.stringify({ open: bar ? bar.classList.contains('show') : !!saved.open, idx }));
  const pathOf = (s) => s.page.split('#')[0];
  const hashOf = (s) => s.page.split('#')[1] || '';
  const relPath = () => {
    const p = location.pathname;
    return base && p.startsWith(base) ? (p.slice(base.length) || '/') : p;
  };
  const onPath = (s) => {
    const cur = relPath();
    const tgt = pathOf(s);
    return cur === tgt || cur === tgt.replace(/\/$/, '') || (tgt === '/' && (cur === '/' || cur === '/index.html'));
  };

  async function waitFor(t, ms = 6000) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const el = typeof t === 'function' ? t() : document.querySelector(t);
      if (el) return el;
      await sleep(120);
    }
    return null;
  }
  /** Get the current page ready for a step: right view, right lift, first target rendered. */
  async function prepare(s) {
    const h = hashOf(s);
    if (h && location.hash.slice(1) !== h) { location.hash = h; await sleep(300); }
    if (s.lift && UL.dash && UL.dash.select) { try { await UL.dash.select(s.lift); } catch {} }
    if (s.watch && s.watch[0]) await waitFor(s.watch[0].t);
  }
  function goTo(s, run) {
    sessionStorage.setItem(PENDING, JSON.stringify({ idx, run: !!run, t: Date.now() }));
    persist();
    location.href = `${base}${s.page}`;
  }

  /** Next / Prev: move to the step's page and point at what is about to change. */
  async function focusStep() {
    const s = STEPS[idx];
    render();
    if (!onPath(s)) return goTo(s, false);
    await prepare(s);
    UL.guide.show(s.watch, { kind: 'watch' });
  }

  async function run() {
    const s = STEPS[idx];
    if (busy) return;
    if (!onPath(s)) return goTo(s, true);
    busy = true;
    setStatus('Getting the page ready…');
    await prepare(s);
    if (!UL.guide.active) UL.guide.show(s.watch, { kind: 'watch' });
    await sleep(900);
    setStatus('Running…');
    try {
      const out = await s.run();
      if (out && out.error) {
        UL.guide.clear();
        setStatus(s.n.startsWith('5') ? 'Run step 4 first. It drafts the work order this step repairs.' : `Error: ${out.error}`);
      } else {
        setStatus(s.verify(out), true);
        document.dispatchEvent(new CustomEvent('demo-step', { detail: { step: s.n, out } }));
        await sleep(1100);
        UL.guide.show(s.changes(out));
      }
    } catch (e) { UL.guide.clear(); setStatus(`Error: ${e.message}`); }
    busy = false;
  }

  /** A REAL event from the hardware (or the Studio) for the current step: annotate it too. */
  function onReal(type, d, isReal) {
    const s = STEPS[idx];
    if (s.listen !== type || !isReal) return;
    setStatus(s.verify(d), true);
    if (busy || !onPath(s)) return;
    setTimeout(() => UL.guide.show(s.changes(d)), 1100);
  }

  function render() {
    const s = STEPS[idx];
    stepEl.innerHTML = `
      <span class="step-n">${s.n}</span>
      <span class="step-title">${s.title}</span>
      <span class="pill ${s.mode === 'REAL' ? 'pill-real' : 'pill-sim'}">${s.mode === 'REAL' ? 'Real' : 'Simulated'}</span>
      <span class="step-script">${s.script}</span>
      <button class="btn-where" id="db-where" title="Show where this step plays" aria-label="Go to ${s.where}">${i('layers')} <span class="lbl">${s.where}</span></button>
      <button class="btn-step" id="db-run">${i('play')} ${s.action}</button>
      <span class="step-nav">
        <button class="btn-nav prev" id="db-prev" aria-label="Previous step" ${idx === 0 ? 'disabled' : ''}>${i('chevron')}</button>
        <span class="dots">${STEPS.map((_, k) => `<span class="dotd${k === idx ? ' on' : ''}"></span>`).join('')}</span>
        <button class="btn-nav" id="db-next" aria-label="Next step" ${idx === STEPS.length - 1 ? 'disabled' : ''}>${i('chevron')}</button>
      </span>
      <button class="btn-reset" id="db-reset" aria-label="Reset demo">${i('refresh')} <span class="lbl">Reset</span></button>`;
    stepEl.querySelector('#db-run').onclick = run;
    stepEl.querySelector('#db-where').onclick = () => focusStep();
    stepEl.querySelector('#db-prev').onclick = () => { if (idx > 0) { idx--; persist(); focusStep(); } };
    stepEl.querySelector('#db-next').onclick = () => { if (idx < STEPS.length - 1) { idx++; persist(); focusStep(); } };
    stepEl.querySelector('#db-reset').onclick = async () => {
      UL.guide.clear();
      await UL.api.post('/api/demo/reset');
      idx = 0; persist(); render();
      setStatus('Demo reset to the starting state', true);
    };
    if (!statusEl.textContent) setStatus('');
  }

  function setStatus(html, ok) {
    const msg = html ? (ok ? `<span class="ok">${html}</span>` : html) : 'Ready';
    statusEl.innerHTML = `<span class="status">${msg}</span><button class="btn-hide" id="db-hide" ${UL.guide.active ? '' : 'hidden'}>Hide notes</button>`;
    statusEl.querySelector('#db-hide').onclick = () => UL.guide.clear();
    clearTimeout(statusTimer);
    if (html) statusTimer = setTimeout(() => setStatus(''), 15000);
  }

  function setOpen(on) {
    bar.classList.toggle('show', on);
    document.body.classList.toggle('demo-on', on);
    if (!on) UL.guide.clear();
    persist();
  }

  function mount() {
    const nav = document.querySelector('.topnav');
    bar = document.createElement('div');
    bar.className = 'demo-bar';
    bar.setAttribute('aria-label', 'Guided demo');
    bar.innerHTML = '<div class="step-line" id="db-steps"></div><div class="step-line" id="db-status"></div>';
    if (nav) nav.insertAdjacentElement('afterend', bar); else document.body.prepend(bar);
    stepEl = bar.querySelector('#db-steps');
    statusEl = bar.querySelector('#db-status');
    UL.live.on('ride', (d) => onReal('ride', d, !d.simulated));
    UL.live.on('box_offline', (d) => onReal('box_offline', d, true));
    UL.live.on('p0', (d) => {
      onReal('p0', d, true); // a Run click is already busy, so only outside alerts land here
      document.dispatchEvent(new CustomEvent('p0-open', { detail: d }));
    });
    document.addEventListener('guide-change', (e) => { const b = statusEl.querySelector('#db-hide'); if (b) b.hidden = !e.detail; });
    render();
    if (saved.open) setOpen(true);

    // Arrived here from another page: point at the step, then run it if that was the ask.
    let p = null;
    try { p = JSON.parse(sessionStorage.getItem(PENDING)); } catch {}
    sessionStorage.removeItem(PENDING);
    if (p && Date.now() - p.t < 20000 && STEPS[p.idx] && onPath(STEPS[p.idx])) {
      idx = p.idx; persist(); render(); setOpen(true);
      if (p.run) run(); else focusStep();
    }
  }

  document.addEventListener('DOMContentLoaded', mount);
  return {
    STEPS,
    toggle() { setOpen(!bar.classList.contains('show')); },
    open() { setOpen(true); },
    close() { setOpen(false); }
  };
})();
