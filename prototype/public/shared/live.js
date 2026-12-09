/* U-Lift live.js — realtime connection with three-tier fallback:
   1. live      — WebSocket /ws pushing events in <2 s
   2. reconnect — WS dropped: pages keep working on a 5 s poll ("tick")
   3. offline   — server unreachable: pages render cached data with a banner */
window.UL = window.UL || {};

UL.live = (function () {
  const handlers = {};   // type -> [callbacks]
  const stateCbs = [];
  let state = 'connecting';
  let ws = null, retries = 0, pollTimer = null;

  function setState(s) { state = s; stateCbs.forEach((cb) => cb(s)); }
  function dispatch(type, data) { (handlers[type] || []).forEach((cb) => cb(data)); }

  function connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    try { ws = new WebSocket(`${proto}://${location.host}/ws`); } catch { return retry(); }
    ws.onopen = () => { retries = 0; setState('live'); };
    ws.onmessage = (m) => {
      try { const env = JSON.parse(m.data); dispatch(env.type, env.data); } catch {}
    };
    ws.onclose = () => retry();
    ws.onerror = () => { try { ws.close(); } catch {} };
  }

  function retry() {
    setState(retries > 4 ? 'offline' : 'reconnecting');
    retries++;
    setTimeout(connect, Math.min(2000 * retries, 10000));
  }

  // 5 s poll tick so pages can re-fetch when WS is not live.
  pollTimer = setInterval(() => { if (state !== 'live') dispatch('tick', { state }); }, 5000);
  connect();

  connect(); // open the WebSocket on page load (it was never started, so pages stayed "5G · Offline")

  return {
    on(type, cb) { (handlers[type] = handlers[type] || []).push(cb); },
    onState(cb) { stateCbs.push(cb); cb(state); },
    get state() { return state; }
  };
})();

/* Renders a live-dot element + offline banner into any element with
   [data-live] and [data-offline-banner] hooks. */
UL.liveUI = function (root = document) {
  const dot = root.querySelector('[data-live]');
  const banner = root.querySelector('[data-offline-banner]');
  UL.live.onState((s) => {
    if (dot) {
      dot.className = 'live-dot' + (s === 'reconnecting' || s === 'connecting' ? ' reconnecting' : s === 'offline' ? ' offline' : '');
      dot.textContent = s === 'live' ? 'Live' : s === 'reconnecting' ? 'Reconnecting…' : s === 'connecting' ? 'Connecting…' : 'Offline';
    }
    if (banner) banner.classList.toggle('show', s === 'offline');
  });
};
