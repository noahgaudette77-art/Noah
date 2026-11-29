// TEMPO cloud backup. Each phone gets a random backup id and secret (its recovery code). The app sends its whole
// saved state here after changes; this keeps the latest copy plus one copy per day for 90 days.
//   PUT /backup/:id            body = the app's state (JSON), header X-Tempo-Secret
//   GET /backup/:id            -> { savedAt, state }               (latest)
//   GET /backup/:id/days       -> { days: ["2026-12-01", ...] }
//   GET /backup/:id/day/:date  -> { savedAt, state }               (that day's copy)
// The secret is never stored: only its SHA-256, set by the first write. Writes are limited to one a minute per id.
const MAX = 2_000_000;
const DAY_TTL = 90 * 86400;

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

function cors(req, env) {
  const o = req.headers.get('Origin') || '';
  const ok = (env.ALLOWED_ORIGINS || '').split(',').includes(o);
  return { 'Access-Control-Allow-Origin': ok ? o : 'null', 'Access-Control-Allow-Methods': 'GET,PUT,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type,X-Tempo-Secret', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
}
const json = (body, status, h) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...h } });

export default {
  async fetch(req, env) {
    const h = cors(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    const m = new URL(req.url).pathname.match(/^\/backup\/([A-Za-z0-9]{16,40})(?:\/(days|day\/(\d{4}-\d{2}-\d{2})))?$/);
    if (!m) return json({ error: 'not found' }, 404, h);
    const [, id, sub, day] = m;
    const secret = req.headers.get('X-Tempo-Secret') || '';
    if (secret.length < 24) return json({ error: 'missing secret' }, 401, h);
    const owner = await env.BACKUPS.get(`${id}:owner`);
    const hash = await sha(secret);
    if (owner && owner !== hash) return json({ error: 'wrong code' }, 403, h);

    if (req.method === 'PUT' && !sub) {
      const last = Number((await env.BACKUPS.get(`${id}:last`)) || 0);
      if (Date.now() - last < 60_000) return json({ ok: true, throttled: true }, 200, h);
      const text = await req.text();
      if (text.length > MAX) return json({ error: 'too large' }, 413, h);
      let state; try { state = JSON.parse(text); } catch { return json({ error: 'not json' }, 400, h); }
      if (!state || state.version !== 1 || !Array.isArray(state.sessions)) return json({ error: 'not a tempo backup' }, 400, h);
      const savedAt = new Date().toISOString();
      const doc = JSON.stringify({ savedAt, state });
      if (!owner) await env.BACKUPS.put(`${id}:owner`, hash);
      await env.BACKUPS.put(`${id}:latest`, doc);
      await env.BACKUPS.put(`${id}:day:${savedAt.slice(0, 10)}`, doc, { expirationTtl: DAY_TTL });
      await env.BACKUPS.put(`${id}:last`, String(Date.now()));
      return json({ ok: true, savedAt }, 200, h);
    }
    if (req.method === 'GET') {
      if (!owner) return json({ error: 'no backup yet' }, 404, h);
      if (sub === 'days') {
        const list = await env.BACKUPS.list({ prefix: `${id}:day:` });
        return json({ days: list.keys.map((k) => k.name.slice(-10)).sort().reverse() }, 200, h);
      }
      const doc = await env.BACKUPS.get(day ? `${id}:day:${day}` : `${id}:latest`);
      return doc ? new Response(doc, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...h } }) : json({ error: 'no backup for that day' }, 404, h);
    }
    return json({ error: 'method not allowed' }, 405, h);
  },
};
