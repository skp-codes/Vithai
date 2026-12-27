// Phone and desktop notifications (Web Push). The push itself carries no content: it wakes the service worker,
// which then asks Vithai, signed in, what to show. Keys are made on first use and kept in the database.
const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const HOSTS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/];

export function validEndpoint(e) {
  try { const u = new URL(e); return String(e).length < 1000 && u.protocol === 'https:' && !u.port && HOSTS.some((h) => h.test(u.hostname)); } catch { return false; }
}

async function keys(env) {
  const get = () => env.DB.prepare("SELECT value FROM app_keys WHERE key = 'vapid'").first();
  let row = await get();
  if (!row) {
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const value = JSON.stringify({ pub: b64u(await crypto.subtle.exportKey('raw', pair.publicKey)), jwk: await crypto.subtle.exportKey('jwk', pair.privateKey) });
    await env.DB.prepare("INSERT OR IGNORE INTO app_keys (key, value) VALUES ('vapid', ?)").bind(value).run();
    row = await get();
  }
  return JSON.parse(row.value);
}
export const vapidPublicKey = async (env) => (await keys(env)).pub;

export async function vapidHeader(env, endpoint, now = Date.now()) {
  const { pub, jwk } = await keys(env);
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const part = (o) => b64u(enc.encode(JSON.stringify(o)));
  const head = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: env.PUSH_CONTACT || 'https://github.com/skp-codes/Vithai' })}`;
  return `vapid t=${head}.${b64u(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(head)))}, k=${pub}`;
}

export async function sendPush(env, endpoint) {
  try {
    const r = await fetch(endpoint, { method: 'POST', headers: { authorization: await vapidHeader(env, endpoint), ttl: '86400', urgency: 'high', 'content-length': '0' } });
    if (r.status === 404 || r.status === 410) return 'gone';
    if (!r.ok) console.error('push', r.status, (await r.text()).slice(0, 200));
    return r.ok ? 'sent' : 'failed';
  } catch (e) { console.error('push', e); return 'failed'; }
}
