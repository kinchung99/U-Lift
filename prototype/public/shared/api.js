/* U-Lift api.js — fetch wrappers with offline cache.
   Every GET caches to localStorage; when the server is unreachable the last
   cached copy is returned with { offline: true } so pages can show the
   "OFFLINE — cached" banner instead of breaking. */
window.UL = window.UL || {};

UL.api = {
  async get(path) {
    try {
      const r = await fetch(path);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = await r.json();
      localStorage.setItem(`ul:${path}`, JSON.stringify({ data, t: Date.now() }));
      return { data, offline: false };
    } catch (e) {
      const cached = localStorage.getItem(`ul:${path}`);
      if (cached) return { data: JSON.parse(cached).data, offline: true };
      throw e;
    }
  },

  async post(path, body = {}) {
    const r = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  }
};
