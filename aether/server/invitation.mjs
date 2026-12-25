/**
 * Invitation endpoint, framework agnostic: (Request) => Promise<Response>.
 * Runs on Node 20+, Cloudflare Workers, Deno, Bun, Netlify and Vercel functions.
 *
 *   INVITATION_WEBHOOK_URL   where validated requests are forwarded (server only, never VITE_)
 *   INVITATION_WEBHOOK_TOKEN optional bearer token for that target
 *   ALLOWED_ORIGIN           the exact origin of the website
 */
const FINISHES = ['Liquid Titanium', 'Obsidian Black', 'Ceramic White', 'Midnight Blue', 'Champagne Silver'];
const WHEELS = ['Machined Titanium', 'Satin Black', 'Champagne'];
const MAX_BYTES = 8192, WINDOW = 10 * 60_000, LIMIT = 5;

const text = (v, max) => (typeof v === 'string' ? v.normalize('NFC').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max + 1) : '');

export function check(body) {
  const b = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const v = { name: text(b.name, 80), email: text(b.email, 160), country: text(b.country, 80), message: text(b.message, 600), finish: text(b.finish, 40), wheel: text(b.wheel, 40) };
  const errors = {};
  if (v.name.length < 2 || v.name.length > 80 || /[\r\n]/.test(v.name)) errors.name = 'invalid';
  if (v.email.length > 160 || !/^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(v.email)) errors.email = 'invalid';
  if (v.country.length < 2 || v.country.length > 80 || /[\r\n]/.test(v.country)) errors.country = 'invalid';
  if (v.message.length > 600) errors.message = 'invalid';
  if (!FINISHES.includes(v.finish)) errors.finish = 'invalid';
  if (!WHEELS.includes(v.wheel)) errors.wheel = 'invalid';
  if (b.consent !== true) errors.consent = 'required';
  return { value: v, errors, ok: Object.keys(errors).length === 0, bot: typeof b.website === 'string' && b.website !== '' };
}

/** Per instance limit. Put a shared store or the platform's rate limiter in front for several instances. */
const hits = new Map();
export function limited(key, now = Date.now()) {
  if (hits.size > 5000) for (const [k, l] of hits) if (now - l.at(-1) > WINDOW) hits.delete(k);
  const list = (hits.get(key) ?? []).filter((t) => now - t < WINDOW);
  if (list.length >= LIMIT) { hits.set(key, list); return true; }
  list.push(now); hits.set(key, list);
  return false;
}

export async function handle(req, env = globalThis.process?.env ?? {}, { ip = 'unknown', fetcher = fetch } = {}) {
  const origin = req.headers.get('origin');
  const head = { 'content-type': 'application/json', 'cache-control': 'no-store', vary: 'origin' };
  if (env.ALLOWED_ORIGIN) head['access-control-allow-origin'] = env.ALLOWED_ORIGIN;
  const out = (status, body) => new Response(body ? JSON.stringify(body) : null, { status, headers: head });

  if (!env.ALLOWED_ORIGIN || origin !== env.ALLOWED_ORIGIN) return out(403, { error: 'origin' });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...head, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type' } });
  if (req.method !== 'POST') return out(405, { error: 'method' });
  if (!(req.headers.get('content-type') ?? '').startsWith('application/json')) return out(415, { error: 'type' });
  if (limited(ip)) return out(429, { error: 'rate' });

  const raw = await req.text();
  if (raw.length > MAX_BYTES) return out(413, { error: 'size' });
  let body;
  try { body = JSON.parse(raw); } catch { return out(400, { error: 'json' }); }
  const r = check(body);
  if (r.bot) return out(202, { ok: true }); // tell the bot nothing
  if (!r.ok) return out(422, { errors: r.errors });

  if (!env.INVITATION_WEBHOOK_URL) return out(503, { error: 'not configured' });
  try {
    const up = await fetcher(env.INVITATION_WEBHOOK_URL, {
      method: 'POST', body: JSON.stringify({ ...r.value, receivedAt: new Date().toISOString() }), signal: AbortSignal.timeout(8000),
      headers: { 'content-type': 'application/json', ...(env.INVITATION_WEBHOOK_TOKEN ? { authorization: `Bearer ${env.INVITATION_WEBHOOK_TOKEN}` } : {}) },
    });
    if (!up.ok) return out(502, { error: 'upstream' });
  } catch { return out(502, { error: 'upstream' }); }
  return out(202, { ok: true });
}
export default handle;
