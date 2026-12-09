/* U-Lift demo-bar.js — guided 6-step pitch demo bar, toggleable from the top nav.
   Steps 1/3/6 are REAL (arrive via hardware endpoints; with a labelled SIM fallback button
   for rehearsal), steps 2/4/5 are SIMULATED triggers on the server. */
window.UL = window.UL || {};

UL.demoBar = (function () {
  const i = (n) => UL.icon(n, 'ic ic-sm');
  const STEPS = [
    { n: 1, mode: 'REAL', title: 'Live ride', script: 'Ride the lift with the Pi on the roof. The ride shows up in about 2 s.',
      action: 'Simulate ride', run: () => UL.api.post('/api/demo/ride'),
      listen: 'ride', verify: (d) => `Ride received, grade ${d.grade} (${d.simulated ? 'simulated' : 'real'})` },
    { n: 2, mode: 'SIM', title: '8 AM rush replay', script: '50 crowded morning rides. The grade stays Good.',
      action: 'Play rush replay', run: () => UL.api.post('/api/demo/rush'),
      verify: (d) => d.stayed_good ? '✓ Stayed Good, no false alarm' : `Grade ${d.grade}` },
    { n: 3, mode: 'REAL', title: 'Pi goes silent', script: 'Unplug the Pi. Rider phones keep checking the lift.',
      action: 'Simulate box offline', run: () => UL.api.post('/api/demo/boxoffline'),
      listen: 'box_offline', verify: (d) => `Sensor offline. ${d.rider_rides_24h} rider checks say the lift is fine` },
    { n: 4, mode: 'SIM', title: '10 days of wear', script: 'Door rollers wear out. Watch, then Act now, and a work order is drafted.',
      action: 'Play wear replay', run: () => UL.api.post('/api/demo/wear'),
      verify: (d) => `Grades ${d.grades.join(' → ')}${d.work_order ? `, ${d.work_order.id} drafted` : ''}` },
    { n: 5, mode: 'SIM', title: 'Fake fix', script: 'Marked fixed, but the rides still read high. Payment is held.',
      action: 'Run fake fix (5a)', run: () => UL.api.post('/api/demo/fakefix', { phase: 1 }),
      verify: (d) => d.result === 'held' ? 'Held, payment withheld' : JSON.stringify(d) },
    { n: 5, mode: 'SIM', title: 'Real fix', script: 'After the real repair, the rides read normal again.',
      action: 'Run real fix (5b)', run: () => UL.api.post('/api/demo/fakefix', { phase: 2 }),
      verify: (d) => d.result === 'verified' ? '✓ Verified, payment released' : JSON.stringify(d) },
    { n: 6, mode: 'REAL', title: 'P0 entrapment', script: 'Hold TEST for 3 s on the Pi, or stop the car between floors.',
      action: 'Simulate P0', run: () => UL.api.post('/api/demo/p0'),
      listen: 'p0', verify: (d) => `P0 on ${d.lift_id}, between floors ${(d.between_floors || []).join(' and ')}. On every screen in under 2 s` }
  ];

  let idx = 0, bar, stepEl, statusEl, statusTimer;

  function render() {
    const s = STEPS[idx];
    stepEl.innerHTML = `
      <span class="step-n">${s.n}</span>
      <span class="step-title">${s.title}</span>
      <span class="pill ${s.mode === 'REAL' ? 'pill-real' : 'pill-sim'}">${s.mode === 'REAL' ? 'Real' : 'Simulated'}</span>
      <span class="step-script">${s.script}</span>
      <button class="btn-step" id="db-run">${i('play')} ${s.action}</button>
      <span class="step-nav">
        <button class="btn-nav prev" id="db-prev" aria-label="Previous step" ${idx === 0 ? 'disabled' : ''}>${i('chevron')}</button>
        <span class="dots">${STEPS.map((_, k) => `<span class="dotd${k === idx ? ' on' : ''}"></span>`).join('')}</span>
        <button class="btn-nav" id="db-next" aria-label="Next step" ${idx === STEPS.length - 1 ? 'disabled' : ''}>${i('chevron')}</button>
      </span>
      <button class="btn-reset" id="db-reset">${i('refresh')} Reset</button>`;
    statusEl.innerHTML = '<span class="status">Ready</span>';
    stepEl.querySelector('#db-run').onclick = run;
    stepEl.querySelector('#db-prev').onclick = () => { idx = Math.max(0, idx - 1); render(); };
    stepEl.querySelector('#db-next').onclick = () => { idx = Math.min(STEPS.length - 1, idx + 1); render(); };
    stepEl.querySelector('#db-reset').onclick = async () => {
      await UL.api.post('/api/demo/reset');
      setStatus('Demo reset to the starting state', true);
    };
  }

  function setStatus(html, ok) {
    statusEl.innerHTML = `<span class="status">${ok ? `<span class="ok">${html}</span>` : html}</span>`;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => { statusEl.innerHTML = '<span class="status">Ready</span>'; }, 12000);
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
