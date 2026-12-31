#!/usr/bin/env node
// Daily data refresh for Vithai.
//  1. Pulls the latest NAV for every scheme from mfapi.in (which mirrors AMFI).
//  2. Picks the Direct-Growth schemes in Vithai's five fund slots (plus all gold ETFs).
//  3. Downloads each scheme's full NAV history and computes returns, risk and ratio metrics.
//  4. Sends the results to the Vithai API (or writes them to a file with --out).
//
// Usage:
//   VITHAI_URL=https://your-site INGEST_TOKEN=... node scripts/refresh.mjs
//   node scripts/refresh.mjs --out data/snapshot.json      (no upload; for local dev)
//   node scripts/refresh.mjs --limit 5                      (quick test: 5 schemes per slot)
//   node scripts/refresh.mjs --history 24                   (month-end figures for the last 24 months; default 12, 0 = off)
//
//  5. Also works out the same figures as of each of the last N month-ends (from the same NAV history),
//     so Rank history can rebuild past months' fund rankings.

import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { inflateRawSync } from 'node:zlib';
import { parseHistory, computeMetrics, medianDaily, trackingError } from '../public/js/metrics.js';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const OUT = opt('--out');
const LIMIT = opt('--limit') ? Number(opt('--limit')) : Infinity;
const HISTORY = opt('--history') !== undefined ? Math.max(0, Math.min(60, Number(opt('--history')) || 0)) : 12;
const API = 'https://api.mfapi.in/mf';

// Which AMFI categories feed each slot (mfapi uses two naming styles, so match both)
export const SLOT_RULES = {
  largecap: /- Large Cap Fund$/i,
  midsmall: /- (Mid|Small) Cap Fund$/i,
  debt: /(Corporate Bond Fund|Banking and PSU( Debt)? Fund)$/i,
  international: /(FoF Overseas|Fund of Funds investing overseas|ETFs investing overseas)$/i,
  gold: /Gold ETF$/i,
  index: /Index Funds?$/i,
  etf: /Other\s+ETFs?$/i,
};
// Index funds and ETFs: Indian equity indices only (debt, silver/gold and overseas trackers have their own sections or aren't covered)
const NOT_EQUITY_INDEX = /gilt|g-?sec|\bsdl\b|bond|crisil|liquid|money market|overnight|target maturity|t-?bill|treasury|\bibx\b|debt|constant maturity|\brate\b|silver|gold|nasdaq|s&p ?500|hang seng|nyse|fang|global|msci|\bus\b|u\.s\.|taiwan|japan|china|developed|world|international|overseas|arbitrage|fof|fund of fund/i;

// Which index a tracker follows, from its name: "UTI Nifty 50 Index Fund - Direct Plan - Growth" → "Nifty 50"
export function indexName(name, amc = '') {
  let s = String(name).replace(/\s*[-–]\s*(direct|regular)\b.*$/i, '').replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  const brand = String(amc).replace(/\s*mutual\s*fund.*$/i, '').trim().split(/\s+/).filter(Boolean);
  for (const w of brand) { const m = s.match(/^(\S+)\s+/); if (m && m[1].toLowerCase().replace(/[^a-z0-9]/g, '') === w.toLowerCase().replace(/[^a-z0-9]/g, '')) s = s.slice(m[0].length); else break; }
  s = s.replace(/\b(index funds?|index|funds?|etfs?|exchange traded|bees|scheme|option|growth|plan|direct|[-–])\b/gi, ' ').replace(/[-–]/g, ' ').replace(/\s+/g, ' ').trim();
  s = s.replace(/^s&p\s+/i, '');
  return s.replace(/\b([a-z])([a-z]*)/gi, (w, a, b) => (w.length <= 4 && w === w.toUpperCase() && /[A-Z]/.test(w) && !/^NIFTY$/i.test(w) ? w : a.toUpperCase() + b.toLowerCase()));
}
const indexKey = (label) => label.toLowerCase().replace(/[^a-z0-9]/g, '');
// A broad family for the section's filter chips
export function indexGroup(label) {
  const n = ` ${label.toLowerCase()} `;
  if (/equal weight|value|quality|momentum|low vol|volatility|alpha|dividend|shariah|enhanced|factor|growth sectors|esg/.test(n)) return 'Factor & smart beta';
  if (/bank|financial|\bit\b|tech|pharma|health|auto|fmcg|consum|infra|psu|cpse|energy|oil|metal|realty|manufactur|defen|tourism|\bev\b|digital|commodit|mnc|services|housing|capital market|innovation|rail|media|chemical|pse|bharat 22|sector|thematic|internet|insurance/.test(n)) return 'Sector & theme';
  if (/next ?50/.test(n)) return 'Next 50';
  if (/nifty ?50(?!\d)/.test(n) && !/nifty ?50 ?0/.test(n)) return 'Nifty 50';
  if (/sensex|bse ?100|bse ?200|bse ?500/.test(n)) return 'Sensex & BSE';
  if (/nifty ?100(?!\d)/.test(n)) return 'Nifty 100';
  if (/nifty ?200|nifty ?500|total market|large ?mid|largemid|multicap|nifty india/.test(n)) return 'Broad market';
  if (/mid ?cap|mid ?small|midsmall/.test(n)) return 'Midcap';
  if (/small ?cap|micro ?cap/.test(n)) return 'Smallcap';
  return 'Other';
}
const isDirectGrowth = (name) => /direct/i.test(name) && /growth/i.test(name) && !/idcw|dividend|bonus|payout/i.test(name);

// Index member lists for the stock pages' "Index" filter
const NSE_INDICES = {
  'Nifty 50': 'ind_nifty50list.csv', 'Nifty Next 50': 'ind_niftynext50list.csv', 'Nifty 100': 'ind_nifty100list.csv',
  'Nifty 200': 'ind_nifty200list.csv', 'Nifty 500': 'ind_nifty500list.csv', 'Nifty Midcap 150': 'ind_niftymidcap150list.csv',
  'Nifty Smallcap 250': 'ind_niftysmallcap250list.csv', 'Nifty LargeMidcap 250': 'ind_niftylargemidcap250list.csv',
  'Nifty Bank': 'ind_niftybanklist.csv', 'Nifty IT': 'ind_niftyitlist.csv',
};
const US_INDICES = { 'S&P 500': 'List_of_S%26P_500_companies', 'Nasdaq-100': 'Nasdaq-100', 'Dow Jones 30': 'Dow_Jones_Industrial_Average' };
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

// The "Symbol" column of an NSE constituents CSV
export function symbolsFromCsv(text) {
  const lines = String(text).trim().split(/\r?\n/);
  const head = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, '').toLowerCase());
  const i = head.indexOf('symbol');
  if (i < 0) return [];
  return lines.slice(1).map((l) => (l.split(',')[i] || '').trim().replace(/^"|"$/g, '')).filter(Boolean);
}
// The ticker column of a Wikipedia constituents table: the one with id="constituents", else the biggest
// table with a Symbol/Ticker column. Cells like "NYSE: MMM" or "MMM (NYSE)" give MMM.
export function symbolsFromWikiTable(html, min = 20) {
  const text = (c) => c.replace(/<sup[\s\S]*?<\/sup>/gi, '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#160;|&nbsp;/g, ' ').trim();
  const tick = (c) => { const m = c.match(/(?:^|[:\s])([A-Z][A-Z0-9]{0,5}(?:[.\-][A-Z])?)(?:\s*\(|\s*$)/); return m ? m[1] : null; };
  const tables = [...String(html).matchAll(/<table([^>]*)>([\s\S]*?)<\/table>/gi)].map(([, attrs, body]) => ({ main: /id="constituents"/i.test(attrs), body }));
  const read = ({ body }) => {
    const rows = body.split(/<tr[^>]*>/i).slice(1).map((r) => r.split(/<t[hd][^>]*>/i).slice(1).map(text));
    const head = rows.find((r) => r.some((c) => /^(symbol|ticker)/i.test(c)));
    if (!head) return [];
    const i = head.findIndex((c) => /^(symbol|ticker)/i.test(c));
    return [...new Set(rows.filter((r) => r !== head && r[i]).map((r) => tick(r[i])).filter(Boolean))];
  };
  const main = tables.filter((t) => t.main).map(read).find((x) => x.length >= min);
  if (main) return main;
  return tables.map(read).sort((a, b) => b.length - a.length).find((x) => x.length >= min) || [];
}
// ---- NSE closing prices (the daily "bhavcopy"), for stock holdings: Nifty 50 and Chartink trades
// Reads the first file of a zip (stored or deflated), using the central directory for sizes.
export function unzipFirst(buf) {
  const b = Buffer.from(buf);
  let e = b.length - 22;
  while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a zip');
  const cd = b.readUInt32LE(e + 16);
  if (b.readUInt32LE(cd) !== 0x02014b50) throw new Error('bad zip directory');
  const method = b.readUInt16LE(cd + 10), size = b.readUInt32LE(cd + 20), local = b.readUInt32LE(cd + 42);
  const start = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
  const data = b.subarray(start, start + size);
  return (method === 8 ? inflateRawSync(data) : data).toString('utf8');
}
// { SYMBOL: close } from a bhavcopy CSV (new UDiFF format, or the old one); EQ series preferred
export function pricesFromBhav(csv) {
  const lines = String(csv).trim().split(/\r?\n/);
  const head = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const col = (...names) => names.map((n) => head.indexOf(n)).find((i) => i >= 0);
  const iSym = col('tckrsymb', 'symbol'), iSer = col('sctysrs', 'series'), iCls = col('clspric', 'close'), iDate = col('traddt', 'timestamp');
  if (iSym === undefined || iCls === undefined) return { prices: {}, date: null };
  const prices = {}, rank = {}, pref = { EQ: 3, BE: 2, BZ: 1 };
  let date = null;
  for (const l of lines.slice(1)) {
    const c = l.split(','), sym = (c[iSym] || '').trim(), px = Number(c[iCls]), ser = (c[iSer] || '').trim();
    if (!sym || !(px > 0)) continue;
    const r = pref[ser] ?? 0;
    if (rank[sym] === undefined || r > rank[sym]) { prices[sym] = px; rank[sym] = r; }
    if (!date && iDate !== undefined) date = (c[iDate] || '').trim();
  }
  return { prices, date };
}
async function nseClosingPrices() {
  const d = new Date(Date.now() + 5.5 * 3600e3); // India time
  for (let back = 0; back < 8; back++) {
    const day = new Date(d.getTime() - back * 864e5);
    if (day.getUTCDay() === 0 || day.getUTCDay() === 6) continue;
    const ymd = day.toISOString().slice(0, 10).replace(/-/g, '');
    try {
      const res = await fetch(`https://nsearchives.nseindia.com/content/cm/BhavCopy_NSE_CM_0_0_0_${ymd}_F_0000.csv.zip`, { headers: { 'User-Agent': UA, Accept: '*/*', Referer: 'https://www.nseindia.com/' } });
      if (!res.ok) continue;
      const { prices, date } = pricesFromBhav(unzipFirst(await res.arrayBuffer()));
      if (Object.keys(prices).length > 500) return { asOf: date || `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6)}`, prices };
    } catch (e) { console.warn(`  bhavcopy ${ymd}: ${e.message}`); }
  }
  return null;
}

async function getText(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: '*/*' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}
async function indexMembers() {
  const out = { in: {}, us: {} };
  for (const [name, file] of Object.entries(NSE_INDICES)) {
    for (const host of ['https://www.niftyindices.com', 'https://niftyindices.com']) {
      try { const syms = symbolsFromCsv(await getText(`${host}/IndexConstituent/${file}`)); if (syms.length) { out.in[name] = syms; break; } } catch { /* try the next host */ }
    }
    await sleep(300);
  }
  for (const [name, page] of Object.entries(US_INDICES)) {
    try {
      const syms = symbolsFromWikiTable(await getText(`https://en.wikipedia.org/wiki/${page}`), name.startsWith('Dow') ? 25 : 80);
      if (syms.length) out.us[name] = syms;
      else console.warn(`  ${name}: no ticker table on its Wikipedia page (it lists company names only), so no list this time`);
    } catch (e) { console.warn(`  ${name}: ${e.message}`); }
  }
  if (!out.us['S&P 500']) {
    try { const syms = symbolsFromCsv(await getText('https://raw.githubusercontent.com/datasets/s-and-p-500-companies/main/data/constituents.csv')); if (syms.length) out.us['S&P 500'] = syms; } catch { /* none */ }
  }
  return out;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJSON(url, tries = 5) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'vithai-refresh/1.0' } });
      if (res.ok) return await res.json();
      if (res.status !== 429 && res.status < 500) throw new Error(`HTTP ${res.status} for ${url}`);
    } catch (e) {
      if (i === tries - 1) throw e;
    }
    await sleep(1500 * 2 ** i); // back off: 1.5s, 3s, 6s, 12s
  }
  throw new Error(`Gave up on ${url}`);
}

// Run tasks with limited concurrency and a small gap between requests (mfapi rate-limits bursts)
async function pool(items, worker, concurrency = 3, gapMs = 250) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (next < items.length) {
      const i = next++;
      try { out[i] = await worker(items[i], i); } catch (e) { out[i] = { error: e.message }; }
      await sleep(gapMs);
    }
  }));
  return out;
}

const parseDMY = (s) => { const [d, m, y] = String(s).split('-').map(Number); return Date.UTC(y, m - 1, d); };

async function main() {
  console.log('Fetching latest NAV list…');
  const latest = await getJSON(`${API}/latest`);
  const cutoff = Date.now() - 10 * 86400000; // active = NAV published in the last 10 days
  const universe = [];
  for (const [slot, re] of Object.entries(SLOT_RULES)) {
    let list = latest.filter((s) => s.date && parseDMY(s.date) >= cutoff && re.test(s.schemeCategory || ''));
    if (slot === 'gold') list = list.filter((s) => !/fof|fund of fund/i.test(s.schemeName));
    else if (slot === 'etf') list = list.filter((s) => !NOT_EQUITY_INDEX.test(s.schemeName) && !/idcw|dividend payout|bonus|regular/i.test(s.schemeName));
    else if (slot === 'index') list = list.filter((s) => isDirectGrowth(s.schemeName) && !NOT_EQUITY_INDEX.test(s.schemeName));
    else list = list.filter((s) => isDirectGrowth(s.schemeName));
    const seen = new Set();
    list = list.filter((s) => !seen.has(s.schemeCode) && seen.add(s.schemeCode)).slice(0, LIMIT);
    for (const s of list) {
      const u = { slot, code: String(s.schemeCode), name: s.schemeName, amc: s.fundHouse || '', category: s.schemeCategory };
      if (slot === 'index' || slot === 'etf') { u.index = indexName(s.schemeName, s.fundHouse); u.category = `${slot === 'etf' ? 'ETF' : 'Index fund'} · ${indexGroup(u.index)}`; }
      universe.push(u);
    }
    console.log(`  ${slot}: ${list.length} schemes`);
  }

  console.log(`Downloading ${universe.length} NAV histories…`);
  const histories = new Map();
  let done = 0;
  await pool(universe, async (u) => {
    const j = await getJSON(`${API}/${u.code}`);
    histories.set(u.code, parseHistory(j.data));
    if (++done % 25 === 0) console.log(`  ${done}/${universe.length}`);
  });

  const rows = [];
  for (const u of universe) {
    const series = histories.get(u.code);
    const m = series ? computeMetrics(series) : null;
    if (!m) { console.warn(`  skipped ${u.name} (no usable history)`); continue; }
    if (u.index) m.index = u.index;
    rows.push({ ...u, nav: m.nav, navDate: m.navDate, metrics: m });
  }

  // Tracking error: gold ETFs vs the median daily move of all gold ETFs (a clean proxy for gold); index funds
  // and ETFs vs the median of every fund tracking the same index (needs at least 3 of them)
  const trackGroups = (list) => {
    const g = new Map();
    for (const r of list) {
      const k = r.slot === 'gold' ? 'gold' : (r.slot === 'index' || r.slot === 'etf') ? indexKey(r.index || '') : null;
      if (k) g.set(k, [...(g.get(k) || []), r]);
    }
    return [...g.values()].filter((x) => x.length >= 3);
  };
  for (const grp of trackGroups(rows)) {
    const bench = medianDaily(grp.map((r) => histories.get(r.code)));
    for (const r of grp) r.metrics.trackingError = trackingError(histories.get(r.code), bench);
  }

  // Seed facts (expense ratio, AUM, exit load) researched by hand; the app's own edits take priority
  const seed = JSON.parse(await readFile(new URL('../data/seed-facts.json', import.meta.url), 'utf8'));
  const facts = [];
  for (const r of rows) {
    const clean = r.name.replace(/\s*-?\s*(Direct|Regular).*$/i, '');
    const hit = seed.find(([re]) => new RegExp(re, 'i').test(clean) || new RegExp(re, 'i').test(r.name));
    if (hit) facts.push({ code: r.code, data: hit[1] });
  }

  // Month-end figures for past months: cut each history at the month's last day and recompute
  const HIST_KEYS = ['ret3m', 'ret6m', 'ret1y', 'cagr3', 'cagr5', 'cagr10', 'rolling3Avg', 'rolling3Min', 'sharpe', 'sortino', 'volatility', 'maxDrawdown', 'fromAth', 'ageYears', 'navDate'];
  const history = [];
  const now = new Date();
  for (let k = 1; k <= HISTORY; k++) {
    const y = now.getUTCFullYear(), mo = now.getUTCMonth() - k; // completed months only
    const endMs = Date.UTC(y, mo + 1, 0, 23, 59, 59);
    const month = new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 7);
    const cut = (series) => { if (!series) return null; let i = series.length; while (i > 0 && series[i - 1][0] > endMs) i--; return series.slice(0, i); };
    const funds = {};
    let asOf = '';
    for (const r of rows) {
      const m = computeMetrics(cut(histories.get(r.code)));
      if (!m) continue; // fund didn't exist yet (or too little history)
      funds[r.code] = Object.fromEntries(HIST_KEYS.map((key) => [key, m[key] ?? null]));
      if (m.navDate > asOf) asOf = m.navDate;
    }
    for (const grp of trackGroups(rows.filter((r) => funds[r.code]))) {
      const bench = medianDaily(grp.map((r) => cut(histories.get(r.code))));
      for (const r of grp) funds[r.code].trackingError = trackingError(cut(histories.get(r.code)), bench);
    }
    history.push({ month, asOf, funds });
  }
  if (HISTORY) console.log(`Worked out month-end figures for ${history.length} past months (${history.map((h) => h.month).at(-1)} to ${history[0]?.month}).`);

  console.log('Fetching index member lists…');
  const indexes = await indexMembers();
  console.log(`  India: ${Object.entries(indexes.in).map(([k, v]) => `${k} ${v.length}`).join(', ') || 'none'}`);
  console.log(`  US: ${Object.entries(indexes.us).map(([k, v]) => `${k} ${v.length}`).join(', ') || 'none'}`);

  console.log('Fetching NSE closing prices…');
  const closes = await nseClosingPrices();
  console.log(closes ? `  ${Object.keys(closes.prices).length} stocks, closing prices for ${closes.asOf}` : '  not available this time (kept the last ones)');

  const payload = { generatedAt: new Date().toISOString(), schemes: rows, seedFacts: facts, history, indexes };
  console.log(`Computed metrics for ${rows.length} schemes (${facts.length} with seed facts).`);

  if (OUT) {
    await writeFile(OUT, JSON.stringify(payload));
    console.log(`Wrote ${OUT}`);
    return;
  }
  const base = process.env.VITHAI_URL, token = process.env.INGEST_TOKEN;
  if (!base || !token) throw new Error('Set VITHAI_URL and INGEST_TOKEN (or use --out file.json).');
  // Send in chunks to keep each request small
  for (let i = 0; i < rows.length; i += 60) {
    const body = { generatedAt: payload.generatedAt, schemes: rows.slice(i, i + 60), seedFacts: i === 0 ? facts : [], final: i + 60 >= rows.length };
    const res = await fetch(`${base.replace(/\/$/, '')}/api/admin/ingest`, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`Ingest failed: HTTP ${res.status} ${await res.text()}`);
    console.log(`  uploaded ${Math.min(i + 60, rows.length)}/${rows.length}`);
  }
  for (const h of history) {
    const res = await fetch(`${base.replace(/\/$/, '')}/api/admin/ingest-history`, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(h),
    });
    if (!res.ok) { console.warn(`  month-end figures for ${h.month} not saved: HTTP ${res.status} ${await res.text()} (run the database update?)`); break; }
  }
  if (history.length) console.log(`  month-end figures uploaded for ${history.length} months`);
  if (closes) {
    const res = await fetch(`${base.replace(/\/$/, '')}/api/admin/ingest-prices`, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(closes),
    });
    console.log(res.ok ? '  closing prices uploaded' : `  closing prices not saved: HTTP ${res.status}`);
  }
  if (Object.keys(indexes.in).length || Object.keys(indexes.us).length) {
    const res = await fetch(`${base.replace(/\/$/, '')}/api/admin/ingest-indexes`, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ asOf: payload.generatedAt, ...indexes }),
    });
    console.log(res.ok ? '  index member lists uploaded' : `  index member lists not saved: HTTP ${res.status}`);
  }
  console.log('Done.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => { console.error(e); process.exit(1); });
