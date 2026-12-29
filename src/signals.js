// Chartink signals: receives scan alerts, records buys and sells, and sends buy and sell alerts.
import { randomId } from './auth.js';
import { sendPush, vapidPublicKey, validEndpoint } from './push.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const SYMBOL = /^[A-Z0-9][A-Z0-9&_.-]{0,29}$/;
const MAX_STOCKS = 200; // per alert
const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (date, n) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const isWeekend = (date) => [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay());
const validDate = (s) => typeof s === 'string' && DATE.test(s) && !isNaN(new Date(`${s}T00:00:00Z`)) && iso(new Date(`${s}T00:00:00Z`)) === s;
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const pos = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };
const fail = (status, message) => { throw Object.assign(new Error(message), { httpStatus: status }); };

export const istDate = (now = Date.now()) => iso(new Date(now + 5.5 * 3600000));

// Chartink sends a time but no date. An alert that arrives before the market opens, or at a weekend, belongs to the last weekday.
export function signalDateFor(now = Date.now()) {
  let d = istDate(now);
  if (new Date(now + 5.5 * 3600000).getUTCHours() < 9) d = addDays(d, -1);
  while (isWeekend(d)) d = addDays(d, -1);
  return d;
}

// The day after one full year (so it has been held for more than 12 months), moved on from a weekend
export function sellDue(buyDate) {
  const [y, m, d] = buyDate.split('-').map(Number);
  let due = addDays(iso(new Date(Date.UTC(y + 1, m - 1, d))), 1);
  while (isWeekend(due)) due = addDays(due, 1);
  return due;
}

export function parseAlert(raw) {
  let b;
  try { b = JSON.parse(raw); } catch { b = Object.fromEntries(new URLSearchParams(raw)); }
  if (!b || typeof b !== 'object') return null;
  const list = (v) => (Array.isArray(v) ? v : String(v ?? '').split(',')).map((x) => String(x).trim());
  const prices = list(b.trigger_prices);
  const seen = new Set(), stocks = [];
  list(b.stocks).forEach((s, i) => {
    const symbol = s.toUpperCase().replace(/^NSE:/, '');
    if (!SYMBOL.test(symbol) || seen.has(symbol)) return;
    seen.add(symbol); stocks.push({ symbol, price: pos(prices[i]) });
  });
  return { scan: text(b.scan_name, 80) || text(b.alert_name, 80) || 'Chartink scan', stocks: stocks.slice(0, MAX_STOCKS) };
}

async function config(env, userId) {
  const get = () => env.DB.prepare('SELECT * FROM signal_settings WHERE user_id = ?').bind(userId).first();
  const row = await get();
  if (row) return row;
  await env.DB.prepare('INSERT OR IGNORE INTO signal_settings (user_id, token) VALUES (?, ?)').bind(userId, randomId(24)).run();
  return get();
}

// The amount per signal for a scan: its own amount if set, else the default
const amountsOf = (cfg) => { try { const o = JSON.parse(cfg.amounts || '{}'); return o && typeof o === 'object' ? o : {}; } catch { return {}; } };
export const amountFor = (cfg, scan) => pos(amountsOf(cfg)[scanKey(scan)]) || cfg.amount;

const rupees = (n) => `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const names = (list) => (list.length > 6 ? `${list.slice(0, 6).join(', ')} and ${list.length - 6} more` : list.join(', '));

async function alertUser(env, notify, userId, title, body, details) {
  const [cfg, user, subs] = await Promise.all([
    config(env, userId),
    env.DB.prepare('SELECT email FROM users WHERE id = ?').bind(userId).first(),
    env.DB.prepare('SELECT endpoint FROM push_subs WHERE user_id = ?').bind(userId).all(),
  ]);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM signal_alerts WHERE user_id = ? AND at < ?').bind(userId, Date.now() - 7 * 864e5),
    env.DB.prepare('INSERT INTO signal_alerts (id, user_id, title, body, at) VALUES (?, ?, ?, ?, ?)').bind(randomId(), userId, title, body, Date.now()),
  ]);
  const email = user?.email && !user.email.startsWith('nomail:') ? user.email : null;
  const emailed = cfg.email_on && email ? await notify(env, email, `Vithai: ${title}`, details) : false;
  let pushed = 0;
  for (const { endpoint } of subs.results) {
    const r = await sendPush(env, endpoint);
    if (r === 'gone') await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ?').bind(endpoint).run();
    else if (r === 'sent') pushed++;
  }
  return { emailed: !!emailed, pushed };
}

const addSignal = (env, userId, scan, s, date) => env.DB.prepare(
  'INSERT OR IGNORE INTO signals (id, user_id, scan, symbol, signal_date, signal_price) VALUES (?, ?, ?, ?, ?, ?)',
).bind(randomId(), userId, scan, s.symbol, date, s.price);

// When scans A and B pick the same stock on the same day it is bought once, under B.
export const SCAN_A = 'sw-a-fewlosers-nifty15', SCAN_B = 'sw-b-oneyear-nifty15';
export const scanKey = (s) => String(s).trim().toLowerCase().replace(/[\s_]+/g, '-');
const isPair = (scan) => [SCAN_A, SCAN_B].includes(scanKey(scan));

// Run after adding signals, so whichever scan arrives second settles it. Returns the symbols that are on both,
// with the two scans' names as Chartink sent them.
async function settlePairs(env, userId, date, symbols) {
  const { results } = await env.DB.prepare('SELECT * FROM signals WHERE user_id = ? AND signal_date = ?').bind(userId, date).all();
  const both = new Map(), stmts = [];
  for (const symbol of symbols) {
    const row = (key) => results.find((r) => r.symbol === symbol && scanKey(r.scan) === key);
    const a = row(SCAN_A), b = row(SCAN_B);
    if (!a || !b) continue;
    both.set(symbol, { a: a.scan, b: b.scan });
    if (a.status === 'covered') continue;
    // Already bought from A's alert before B arrived: the purchase moves to B
    if (['bought', 'sold'].includes(a.status)) {
      if (b.status !== 'new') continue; // both were recorded as real purchases, so leave them alone
      stmts.push(env.DB.prepare('UPDATE signals SET status = ?, buy_date = ?, buy_price = ?, qty = ?, charge = ?, sell_due = ?, sell_alerted = ?, sell_date = ?, sell_price = ? WHERE id = ?')
        .bind(a.status, a.buy_date, a.buy_price, a.qty, a.charge, a.sell_due, a.sell_alerted, a.sell_date, a.sell_price, b.id));
    }
    stmts.push(env.DB.prepare("UPDATE signals SET status = 'covered', buy_date = NULL, buy_price = NULL, qty = NULL, charge = 0, sell_due = NULL, sell_alerted = NULL, sell_date = NULL, sell_price = NULL WHERE id = ?").bind(a.id));
  }
  if (stmts.length) await env.DB.batch(stmts);
  return both;
}

// Called by Chartink. The secret in the address is the only sign-in, so it can add signals and nothing else.
export async function chartinkHook(request, env, ctx, notify, token) {
  if (!/^[0-9a-f]{48}$/.test(token)) fail(404, 'Not found');
  const cfg = await env.DB.prepare(
    `SELECT s.* FROM signal_settings s JOIN users u ON u.id = s.user_id JOIN households h ON h.id = u.household_id
     WHERE s.token = ? AND u.status = 'active' AND h.status = 'active'`).bind(token).first();
  if (!cfg) fail(404, 'Not found');
  const raw = await request.text();
  if (raw.length > 50000) fail(413, 'Too large');
  const a = parseAlert(raw);
  if (!a || !a.stocks.length) fail(400, 'No stocks in this alert.');
  const date = signalDateFor();
  const r = await receive(env, ctx, notify, cfg, a, date);
  // Household members who chose to get this person's alerts too: each gets them in their own list, with their own amount
  const { results: followers } = await env.DB.prepare(
    `SELECT s.* FROM signal_settings s JOIN users u ON u.id = s.user_id JOIN users l ON l.id = ?
     WHERE u.household_id = l.household_id AND u.status = 'active' AND s.user_id != l.id AND s.follows LIKE ?`).bind(cfg.user_id, `%"${cfg.user_id}"%`).all();
  const from = await env.DB.prepare('SELECT name FROM users WHERE id = ?').bind(cfg.user_id).first();
  for (const f of followers) {
    if (!followsOf(f).includes(cfg.user_id)) continue;
    try { await receive(env, ctx, notify, f, a, date, from?.name); } catch (e) { console.error('shared signal', f.user_id, e); }
  }
  return { ok: true, added: r.added, shared: followers.length };
}

export const followsOf = (cfg) => { try { const v = JSON.parse(cfg.follows || '[]'); return Array.isArray(v) ? v.map(String) : []; } catch { return []; } };

// Adds one alert's stocks to one person's list and sends their buy alert
async function receive(env, ctx, notify, cfg, a, date, via = '') {
  const res = await env.DB.batch(a.stocks.map((s) => addSignal(env, cfg.user_id, a.scan, s, date)));
  await env.DB.prepare('UPDATE signal_settings SET last_received = ? WHERE user_id = ?').bind(new Date().toISOString(), cfg.user_id).run();
  const added = a.stocks.filter((_, i) => res[i].meta.changes);
  const both = isPair(a.scan) && added.length ? await settlePairs(env, cfg.user_id, date, added.map((s) => s.symbol)) : new Map();
  const amount = amountFor(cfg, a.scan);
  const onA = scanKey(a.scan) === SCAN_A;
  const fresh = onA ? added.filter((s) => !both.has(s.symbol)) : added; // on A but already on B: nothing more to buy
  const shared = added.filter((s) => both.has(s.symbol)).map((s) => s.symbol);
  const other = shared.length ? both.get(shared[0])[onA ? 'b' : 'a'] : '';
  const pairNote = !shared.length ? '' : onA ? ` Already on ${other}: ${names(shared)}.` : ` Also on ${other}, buy once: ${names(shared)}.`;
  const viaNote = via ? ` (from ${via}${/s$/i.test(via) ? "'" : "'s"} Chartink alert)` : '';
  if (fresh.length) {
    const lines = fresh.map((s) => {
      const q = s.price ? Math.floor(amount / s.price) : null;
      return `${s.symbol}${s.price ? ` at ${rupees(s.price)}: ${q ? `about ${q} share${q === 1 ? '' : 's'}` : `one share costs more than ${rupees(amount)}`}` : ''}`;
    });
    const job = alertUser(env, notify, cfg.user_id, `Buy signal: ${names(fresh.map((s) => s.symbol))}`, `${a.scan}${viaNote}. ${rupees(amount)} each, to buy the next trading day.${pairNote}`,
      `${a.scan} picked these on ${date}${viaNote}:\n\n${lines.join('\n')}${pairNote && `\n\n${pairNote.trim()}`}\n\nTo buy the next trading day, about ${rupees(amount)} each. Then record it in Vithai under Chartink signals, so it can remind you to sell after a year.`)
      .catch((e) => console.error('signal alert', e));
    if (ctx?.waitUntil) ctx.waitUntil(job); else await job;
  }
  return { added: added.length };
}

// Runs every weekday morning (see [triggers] in wrangler.toml). Reminds again each week until the sale is recorded.
export async function sellCheck(env, notify, now = Date.now()) {
  const today = istDate(now);
  const { results } = await env.DB.prepare(
    `SELECT s.* FROM signals s JOIN users u ON u.id = s.user_id JOIN households h ON h.id = u.household_id
     WHERE s.status = 'bought' AND s.sell_due <= ? AND (s.sell_alerted IS NULL OR s.sell_alerted <= ?)
       AND u.status = 'active' AND h.status = 'active' ORDER BY s.sell_due`).bind(today, addDays(today, -7)).all();
  const byUser = new Map();
  for (const r of results) byUser.set(r.user_id, [...(byUser.get(r.user_id) || []), r]);
  for (const [userId, rows] of byUser) {
    try {
      await alertUser(env, notify, userId, `Time to sell: ${names([...new Set(rows.map((r) => r.symbol))])}`, `Held for a year. ${rows.length} purchase${rows.length === 1 ? '' : 's'} due.`,
        `These have been held for a year:\n\n${rows.map((r) => `${r.symbol}: ${r.qty} share${r.qty === 1 ? '' : 's'} bought ${r.buy_date} at ${rupees(r.buy_price)} (${r.scan})`).join('\n')}\n\nAfter selling, record the sale in Vithai under Chartink signals. You'll be reminded weekly until you do.`);
      for (let i = 0; i < rows.length; i += 40) await env.DB.batch(rows.slice(i, i + 40).map((r) => env.DB.prepare('UPDATE signals SET sell_alerted = ? WHERE id = ?').bind(today, r.id)));
    } catch (e) { console.error('sell alert', userId, e); }
  }
  return results.length;
}

export async function signalBadge(env, userId) {
  try {
    const r = await env.DB.prepare("SELECT SUM(status = 'new') AS fresh, SUM(status = 'bought' AND sell_due <= ?) AS due FROM signals WHERE user_id = ?").bind(istDate(), userId).first();
    return { fresh: r?.fresh || 0, due: r?.due || 0 };
  } catch { return { fresh: 0, due: 0 }; } // database update not applied yet
}

const shape = (r) => ({
  id: r.id, scan: r.scan, symbol: r.symbol, signalDate: r.signal_date, signalPrice: r.signal_price, status: r.status,
  buyDate: r.buy_date, buyPrice: r.buy_price, qty: r.qty, charge: r.charge, sellDue: r.sell_due, sellDate: r.sell_date, sellPrice: r.sell_price,
});

export async function signalsRoute(request, env, me, rest, method, notify) {
  const body = async () => { try { const b = await request.json(); return b && typeof b === 'object' ? b : {}; } catch { return fail(400, 'Invalid JSON body'); } };
  const cfg = await config(env, me.id);
  const today = istDate();

  if (rest === '' && method === 'GET') {
    const [{ results }, subs, members] = await Promise.all([
      env.DB.prepare('SELECT * FROM signals WHERE user_id = ? ORDER BY signal_date DESC, symbol').bind(me.id).all(),
      env.DB.prepare('SELECT COUNT(*) AS n FROM push_subs WHERE user_id = ?').bind(me.id).first(),
      env.DB.prepare(`SELECT u.id, u.name, s.last_received FROM users u LEFT JOIN signal_settings s ON s.user_id = u.id
        WHERE u.household_id = ? AND u.id != ? AND u.status = 'active' ORDER BY u.name`).bind(me.household_id, me.id).all(),
    ]);
    return {
      today, signals: results.map(shape),
      members: members.results.map((m) => ({ id: m.id, name: m.name, lastReceived: m.last_received })),
      settings: { follows: followsOf(cfg), amount: cfg.amount, amounts: amountsOf(cfg), charge: cfg.charge, emailOn: !!cfg.email_on, hookPath: `/api/hooks/chartink/${cfg.token}`, lastReceived: cfg.last_received, emailReady: !!env.RESEND_API_KEY, hasEmail: !!me.email, phones: subs.n },
    };
  }
  if (rest === '' && method === 'POST') { // add one by hand, e.g. if an alert was missed
    const b = await body();
    const symbol = text(b.symbol, 30).toUpperCase();
    if (!SYMBOL.test(symbol)) fail(400, 'Enter the NSE symbol, for example TRENT.');
    const date = text(b.signalDate, 10);
    if (!validDate(date) || date > today) fail(400, 'Enter the date of the signal.');
    const scan = text(b.scan, 80) || 'Added by hand';
    const r = await addSignal(env, me.id, scan, { symbol, price: pos(b.price) }, date).run();
    if (!r.meta.changes) fail(409, 'That signal is already in your list.');
    if (isPair(scan)) await settlePairs(env, me.id, date, [symbol]);
    return { ok: true };
  }
  if (rest === 'settings' && method === 'PUT') {
    const b = await body();
    const amount = b.amount === undefined ? cfg.amount : pos(b.amount);
    const charge = b.charge === undefined ? cfg.charge : Number(b.charge);
    if (!amount) fail(400, 'Enter how much to put in each signal.');
    if (!Number.isFinite(charge) || charge < 0) fail(400, 'Charges must be zero or more.');
    // { scan name: rupees }; a blank or zero amount means "use the default"
    let amounts = amountsOf(cfg);
    if (b.amounts && typeof b.amounts === 'object') {
      amounts = {};
      for (const [name, v] of Object.entries(b.amounts).slice(0, 40)) { const k = scanKey(text(name, 80)), n = pos(v); if (k && n) amounts[k] = n; }
    }
    // Whose alerts to get too: household members only. Newly followed: copy their last two weeks' signals.
    let follows = followsOf(cfg), copied = 0;
    if (Array.isArray(b.follows)) {
      const want = [...new Set(b.follows.map(String))].filter((id) => id !== me.id).slice(0, 10);
      const ok = want.length ? (await env.DB.prepare(`SELECT id FROM users WHERE household_id = ? AND id IN (${want.map(() => '?').join(',')})`).bind(me.household_id, ...want).all()).results.map((r) => r.id) : [];
      for (const id of ok.filter((x) => !follows.includes(x))) {
        const { results: theirs } = await env.DB.prepare('SELECT scan, symbol, signal_date, signal_price FROM signals WHERE user_id = ? AND signal_date >= ?').bind(id, addDays(today, -14)).all();
        if (!theirs.length) continue;
        const res = await env.DB.batch(theirs.map((t) => addSignal(env, me.id, t.scan, { symbol: t.symbol, price: t.signal_price }, t.signal_date)));
        copied += res.filter((x) => x.meta.changes).length;
        for (const day of [...new Set(theirs.map((t) => t.signal_date))]) await settlePairs(env, me.id, day, theirs.filter((t) => t.signal_date === day && isPair(t.scan)).map((t) => t.symbol));
      }
      follows = ok;
    }
    await env.DB.prepare('UPDATE signal_settings SET amount = ?, amounts = ?, charge = ?, email_on = ?, follows = ? WHERE user_id = ?')
      .bind(amount, JSON.stringify(amounts), charge, (b.emailOn === undefined ? cfg.email_on : b.emailOn) ? 1 : 0, JSON.stringify(follows), me.id).run();
    return { ok: true, copied };
  }
  if (rest === 'new-link' && method === 'POST') {
    await env.DB.prepare('UPDATE signal_settings SET token = ? WHERE user_id = ?').bind(randomId(24), me.id).run();
    return { ok: true };
  }
  // For the service worker: everything from the last 10 minutes (two scans often alert together), or else the latest one
  if (rest === 'alert' && method === 'GET') {
    const { results } = await env.DB.prepare('SELECT id, title, body, at FROM signal_alerts WHERE user_id = ? ORDER BY at DESC LIMIT 5').bind(me.id).all();
    return { alerts: results.filter((r, i) => i === 0 || r.at > Date.now() - 600000).map(({ id, title, body: b }) => ({ id, title, body: b })) };
  }
  if (rest === 'test' && method === 'POST') {
    return alertUser(env, notify, me.id, 'Test alert', 'Alerts from Vithai are working on this device.', 'This is a test. Buy and sell alerts for your Chartink signals will arrive like this.');
  }
  if (rest === 'push' && method === 'GET') return { key: await vapidPublicKey(env) };
  if (rest === 'push' && method === 'POST') {
    const { endpoint } = await body();
    if (!validEndpoint(endpoint)) fail(400, 'This browser\'s notification service isn\'t supported.');
    await env.DB.prepare('INSERT INTO push_subs (endpoint, user_id) VALUES (?, ?) ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id').bind(endpoint, me.id).run();
    return { ok: true };
  }
  if (rest === 'push' && method === 'DELETE') {
    const { endpoint } = await body();
    await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ? AND user_id = ?').bind(String(endpoint || ''), me.id).run();
    return { ok: true };
  }

  const row = /^[0-9a-f]{32}$/.test(rest) ? await env.DB.prepare('SELECT * FROM signals WHERE id = ? AND user_id = ?').bind(rest, me.id).first() : null;
  if (!row) fail(404, 'Signal not found.');
  if (method === 'DELETE') { await env.DB.prepare('DELETE FROM signals WHERE id = ?').bind(row.id).run(); return { ok: true }; }
  if (method !== 'PUT') fail(405, 'Method not allowed');
  const b = await body();
  const wants = (...ok) => { if (!ok.includes(row.status)) fail(409, 'This signal has already moved on. Refresh the page.'); };
  if (b.action === 'buy') {
    wants('new', 'skipped', 'bought'); // 'bought' = correcting it
    const qty = pos(b.qty), price = pos(b.price), date = text(b.date, 10);
    if (!qty) fail(400, 'Enter how many shares you bought.');
    if (!price) fail(400, 'Enter the price you paid.');
    if (!validDate(date) || date > today) fail(400, 'Enter the date you bought it.');
    if (date < row.signal_date) fail(400, 'The buy date can\'t be before the signal.');
    const due = sellDue(date);
    await env.DB.prepare("UPDATE signals SET status = 'bought', buy_date = ?, buy_price = ?, qty = ?, charge = ?, sell_due = ?, sell_alerted = CASE WHEN sell_due = ? THEN sell_alerted END WHERE id = ?")
      .bind(date, price, qty, row.status === 'bought' ? row.charge : cfg.charge, due, due, row.id).run();
    return { ok: true, sellDue: due };
  }
  if (b.action === 'sell') {
    wants('bought', 'sold');
    const price = pos(b.price), date = text(b.date, 10);
    if (!price) fail(400, 'Enter the price you sold at.');
    if (!validDate(date) || date > today || date < row.buy_date) fail(400, 'Enter the date you sold it.');
    await env.DB.prepare("UPDATE signals SET status = 'sold', sell_date = ?, sell_price = ? WHERE id = ?").bind(date, price, row.id).run();
    return { ok: true };
  }
  if (b.action === 'skip') { wants('new'); await env.DB.prepare("UPDATE signals SET status = 'skipped' WHERE id = ?").bind(row.id).run(); return { ok: true }; }
  if (b.action === 'undo') { // one step back
    wants('sold', 'bought', 'skipped');
    if (row.status === 'sold') await env.DB.prepare("UPDATE signals SET status = 'bought', sell_date = NULL, sell_price = NULL WHERE id = ?").bind(row.id).run();
    else await env.DB.prepare("UPDATE signals SET status = 'new', buy_date = NULL, buy_price = NULL, qty = NULL, charge = 0, sell_due = NULL, sell_alerted = NULL WHERE id = ?").bind(row.id).run();
    return { ok: true };
  }
  return fail(400, 'Unknown action');
}
