// POST /api/waitlist: stores one NCLEX-RN waitlist signup in Cloudflare D1 (Pages binding WAITLIST_DB, free tier).
// One row per email: signing up again replaces the earlier answer, so price counts are per person.
const PRICES = ['0', '10', '20', '30'];
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export async function onRequestPost({ request, env }) {
  const b = (await request.json().catch(() => null)) || {};
  const email = String(b.email ?? '').trim().toLowerCase();
  const price = String(b.price ?? ''); // compare as text: Number('') would pass as 0
  const source = String(b.utm_source ?? '').trim().slice(0, 100) || null;
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(400, { error: 'email' });
  if (!PRICES.includes(price)) return json(400, { error: 'price' });
  if (!env.WAITLIST_DB) return json(503, { error: 'storage not configured' });
  const db = env.WAITLIST_DB;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS waitlist (email TEXT PRIMARY KEY, price INTEGER NOT NULL, utm_source TEXT, created_at TEXT NOT NULL)'),
    db.prepare('INSERT OR REPLACE INTO waitlist (email, price, utm_source, created_at) VALUES (?, ?, ?, ?)').bind(email, Number(price), source, new Date().toISOString()),
  ]);
  return json(200, { ok: true });
}
