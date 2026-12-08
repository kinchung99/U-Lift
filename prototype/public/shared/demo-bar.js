/* U-Lift demo-bar.js — guided 6-step pitch demo bar, toggleable from the top nav.
   Steps 1/3/6 are REAL (arrive via hardware endpoints; with a labelled SIM fallback button
   for rehearsal), steps 2/4/5 are SIMULATED triggers on the server. */
window.UL = window.UL || {};

UL.demoBar = (function () {
  const i = (n) => UL.icon(n, 'ic ic-sm');
  const STEPS = [
    { n: 1, mode: 'REAL', title: 'Live ride', script: 'Ride the lift with the U-Lift Box — the fingerprint appears in ~2 s.',
      action: 'Simulate ride', run: () => UL.api.post('/api/demo/ride'),
      listen: 'ride', verify: (d) => `Ride received · grade ${d.grade} · ${d.simulated ? 'SIMULATED' : 'REAL'}` },
    { n: 2, mode: 'SIM', title: '8 AM rush replay', script: '50 crowded morning rides — stays ✓ Good (load-adjusted).',
      action: 'Play rush replay', run: () => UL.api.post('/api/demo/rush'),
      verify: (d) => d.stayed_good ? '✓ Stayed Good — no false alarm' : `grade ${d.grade}` },
    { n: 3, mode: 'REAL', title: 'Box goes silent', script: 'Unplug the box — "Sensor offline — lift OK per rider rides".',
      action: 'Simulate box offline', run: () => UL.api.post('/api/demo/boxoffline'),
      listen: 'box_offline', verify: (d) => `Sensor offline — lift OK per ${d.rider_rides_24h} rider rides` },
    { n: 4, mode: 'SIM', title: '10 days of wear', script: 'Door-roller wear replay: ▲ Watch → ● Act now, WO drafted.',
      action: 'Play wear replay', run: () => UL.api.post('/api/demo/wear'),
      verify: (d) => `Grade path: ${d.grades.join(' → ')} · ${d.work_order ? d.work_order.id + ' drafted' : 'no WO'}` },
    { n: 5, mode: 'SIM', title: 'Fake fix vs real fix', script: '“Fixed” but readings stay high → Held. Real fix → Verified.',
      action: 'Run fake fix (5a)', run: () => UL.api.post('/api/demo/fakefix', { phase: 1 }),
      verify: (d) => d.result === 'held' ? 'Held — sign-off withheld' : JSON.stringify(d) },
    { n: 5, mode: 'SIM', title: 'Real fix', script: 'After the real repair, readings return to normal.',
      action: 'Run real fix (5b)', run: () => UL.api.post('/api/demo/fakefix', { phase: 2 }),
      verify: (d) => d.result === 'verified' ? '✓ Verified — payment released' : JSON.stringify(d) },
    { n: 6, mode: 'REAL', title: 'P0 entrapment', script: 'Hold TEST 3 s on the box (or hold it still between floors).',
      action: 'Simulate P0', run: () => UL.api.post('/api/demo/p0'),
      listen: 'p0', verify: (d) => `P0 on ${d.lift_id} · between floors ${(d.between_floors || []).join(' and ')} · <2 s to screens` }
  ];

  let idx = 0, bar, stepEl, statusEl, statusTimer;

  function render() {
    const s = STEPS[idx];
    stepEl.innerHTML = `
      <span class="tag orange">Step ${Math.ceil(s.n)} / 6</span>
      <span class="pill ${s.mode === 'REAL' ? 'pill-real' : 'pill-sim'}">${s.mode === 'REAL' ? 'REAL' : 'SIMULATED'}</span>
      <span class="step-title">${s.title}</span>
      <span style="color:#aaa;font-size:13px">${s.script}</span>
      <button class="btn-step" id="db-run">${s.action}</button>
      <button class="btn-nav" id="db-prev" ${idx === 0 ? 'disabled' : ''}>◀</button>
      <button class="btn-nav" id="db-next" ${idx === STEPS.length - 1 ? 'disabled' : ''}>▶</button>
      <span class="dots">${STEPS.map((_, k) => `<span class="dotd${k === idx ? ' on' : ''}"></span>`).join('')}</span>
      <button class="btn-reset" id="db-reset">${i('refresh')} Reset demo</button>`;
    statusEl.innerHTML = '<span class="status">Waiting…</span>';
    stepEl.querySelector('#db-run').onclick = run;
    stepEl.querySelector('#db-prev').onclick = () => { idx = Math.max(0, idx - 1); render(); };
    stepEl.querySelector('#db-next').onclick = () => { idx = Math.min(STEPS.length - 1, idx + 1); render(); };
    stepEl.querySelector('#db-reset').onclick = async () => {
      await UL.api.post('/api/demo/reset');
      setStatus('Demo reset — clean slate', true);
    };
  }

  function setStatus(html, ok) {
    statusEl.innerHTML = `<span class="status">${ok ? `<span class="ok">${html}</span>` : html}</span>`;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => { statusEl.innerHTML = '<span class="status">Waiting…</span>'; }, 12000);
  }

  async function run() {
    const s = STEPS[idx];
    setStatus('Running…');
    try {
      const out = await s.run();
      setStatus(s.verify(out), true);
      document.dispatchEvent(new CustomEvent('demo-step', { detail: { step: s.n, out } }));
    } catch (e) { setStatus(`Error: ${e.message}`); }
  }

  function mount() {
    const nav = document.querySelector('.topnav');
    bar = document.createElement('div');
    bar.className = 'demo-bar';
    bar.innerHTML = `<div class="step-line" id="db-steps"></div><div class="step-line" id="db-status" style="margin-top:4px"></div>`;
    if (nav) nav.insertAdjacentElement('afterend', bar); else document.body.prepend(bar);
    stepEl = bar.querySelector('#db-steps');
    statusEl = bar.querySelector('#db-status');
    UL.live.on('ride', (d) => { const s = STEPS[idx]; if (s.listen === 'ride' && !d.simulated) setStatus(s.verify(d), true); });
    UL.live.on('box_offline', (d) => { const s = STEPS[idx]; if (s.listen === 'box_offline') setStatus(s.verify(d), true); });
    UL.live.on('p0', (d) => {
      const s = STEPS[idx]; if (s.listen === 'p0') setStatus(s.verify(d), true);
      document.dispatchEvent(new CustomEvent('p0-open', { detail: d }));
    });
    render();
  }

  document.addEventListener('DOMContentLoaded', mount);
  return {
    STEPS,
    toggle() { bar.classList.toggle('show'); },
    open() { bar.classList.add('show'); },
    close() { bar.classList.remove('show'); }
  };
})();
