/* U-Lift api.js — fetch wrappers with offline cache, plus static GitHub Pages
   demo routing (window.UL_STATIC) and optional ?api=https://... live backend override.
   Every GET caches to localStorage; when the server is unreachable the last
   cached copy is returned with { offline: true } so pages can show the
   "OFFLINE — cached" banner instead of breaking. */
window.UL = window.UL || {};

(function () {
  const BASE = (window.UL_BASE || '').replace(/\/$/, '');
  const API_KEY = 'ul:api-origin';
  let apiOrigin = '';
  try {
    const q = new URLSearchParams(location.search).get('api');
    if (q !== null) {
      if (!q || q === 'off' || q === 'demo') { sessionStorage.removeItem(API_KEY); }
      else { sessionStorage.setItem(API_KEY, q.replace(/\/$/, '')); }
    }
    apiOrigin = sessionStorage.getItem(API_KEY) || '';
  } catch {}

  const useStatic = () => !!(window.UL_STATIC && !apiOrigin && window.UL && window.UL.staticDemo);

  UL.base = BASE;
  UL.apiOrigin = apiOrigin;
  UL.url = (p) => (BASE && p.startsWith('/') && !p.startsWith(BASE + '/') ? `${BASE}${p}` : p);

  UL.api = {
    async get(path) {
      if (useStatic()) {
        const data = await window.UL.staticDemo.get(path);
        return { data, offline: false };
      }
      try {
        const r = await fetch(apiOrigin + path);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const data = await r.json();
        try { localStorage.setItem(`ul:${path}`, JSON.stringify({ data, t: Date.now() })); } catch {}
        return { data, offline: false };
      } catch (e) {
        try {
          const cached = localStorage.getItem(`ul:${path}`);
          if (cached) return { data: JSON.parse(cached).data, offline: true };
        } catch {}
        throw e;
      }
    },

    async post(path, body = {}) {
      if (useStatic()) return window.UL.staticDemo.post(path, body);
      const r = await fetch(apiOrigin + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    }
  };
})();
