// All network calls use relative /api paths so the app works locally, in
// Cloud Shell Web Preview and on Cloud Run without changes.
const API = {
  async get(path, fallback = null) {
    try {
      const r = await fetch(path, { headers: { Accept: 'application/json' } });
      if (!r.ok) throw new Error(r.status);
      return await r.json();
    } catch (e) {
      console.warn('API GET failed', path, e);
      return fallback;
    }
  },
  async post(path, body, fallback = null) {
    try {
      const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!r.ok) throw new Error(r.status);
      return await r.json();
    } catch (e) {
      console.warn('API POST failed', path, e);
      return fallback;
    }
  },
};
