import test from 'node:test';
import assert from 'node:assert/strict';
import { sellDue, signalDateFor, parseAlert } from '../src/signals.js';
import { validEndpoint, vapidHeader, vapidPublicKey } from '../src/push.js';

test('sell date is the first weekday more than a year after buying', () => {
  assert.equal(sellDue('2026-12-28'), '2027-12-29');
  assert.equal(sellDue('2026-01-01'), '2027-01-04'); // 2 Jan 2027 is a Saturday
  assert.equal(sellDue('2028-02-29'), '2029-03-02');
});
test('signal date is the Indian weekday', () => {
  assert.equal(signalDateFor(Date.parse('2026-12-28T10:05:00Z')), '2026-12-28'); // 15:35 in India
  assert.equal(signalDateFor(Date.parse('2026-12-28T19:00:00Z')), '2026-12-28'); // 00:30 next day in India
  assert.equal(signalDateFor(Date.parse('2026-12-27T06:00:00Z')), '2026-12-25'); // Sunday
});
test('reads Chartink alerts, as JSON or a form', () => {
  const a = parseAlert(JSON.stringify({ stocks: 'TRENT,M&M,TRENT,<b>', trigger_prices: '5,700.5,5,1', scan_name: 'Sw-B-OneYear-Nifty15' }));
  assert.deepEqual(a, { scan: 'Sw-B-OneYear-Nifty15', stocks: [{ symbol: 'TRENT', price: 5 }, { symbol: 'M&M', price: 700.5 }] });
  assert.equal(parseAlert('stocks=BSE%2CITC&trigger_prices=1%2C2&scan_name=A').stocks.length, 2);
  assert.equal(parseAlert('{}').stocks.length, 0);
});
test('push only goes to known services, with a valid signature', async () => {
  assert.ok(validEndpoint('https://web.push.apple.com/abc') && validEndpoint('https://fcm.googleapis.com/fcm/send/x'));
  assert.ok(!validEndpoint('https://evil.com/push.apple.com') && !validEndpoint('http://fcm.googleapis.com/x') && !validEndpoint('https://xpush.apple.com.evil.com/'));
  let v; const env = { DB: { prepare: (q) => ({ bind(x) { this.x = x; return this; }, async first() { return v ? { value: v } : null; }, async run() { if (q.startsWith('INSERT')) v = this.x; } }) } };
  const h = await vapidHeader(env, 'https://web.push.apple.com/abc'), [, t, k] = h.match(/^vapid t=(.+), k=(.+)$/);
  assert.equal(k, await vapidPublicKey(env));
  const un = (s) => Buffer.from(s, 'base64url'), [a, b, sig] = t.split('.');
  const key = await crypto.subtle.importKey('raw', un(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, un(sig), Buffer.from(`${a}.${b}`)));
  assert.equal(JSON.parse(un(b)).aud, 'https://web.push.apple.com');
});
