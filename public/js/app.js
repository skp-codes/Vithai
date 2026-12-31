// Vithai front-end: a small single-page app with hash routes.
import { api, esc, inr, num, pct, signCls, today, thisMonth, monthLabel, toast, openModal, xirr, waitForXLSX, possessive, vrTrackerNote, VR_TRACKER_URL as VR_TRACKER, enableTableSort, breakdownModal, breakdownOn } from './util.js'; // eslint-disable-line no-unused-vars
import { METRICS, SLOTS, DEFAULT_CRITERIA, rankFunds } from './ranking.js';
import { renderStocks, usPriceLookup } from './stocks.js'; // eslint-disable-line no-unused-vars
import { renderPlan, recordModal } from './plan.js';
import { metricPicker, guessGroup } from './picker.js';
import { ACCENTS, MODES, applyTheme, themeNow } from './theme.js';
import { renderHistory, captureRankHistory, ttOverrides, syncFromArchives } from './rankhistory.js';
import { fundScope, stockScope, filtersFor, filterById, defaultIdFor, viewIdFor, setViewing, filterBarHTML, filterActionsHTML, wireFilterBar, nameModal, patchFilters, patchDefault, newFilterId, migrateLegacy, filterName } from './filters.js';
import { nameKey, cleanName } from './names.js';
import { renderSignals } from './signals.js';
import { fundIndexOptions, fundIndexLabel, fundInIndex, fundSubOk, normSym } from './indexes.js';
import { guessDir } from './stocks.js';
import { KINDS, readExport, mergeParts, toDataset, uploadDataset, loadDataset, clearDatasetCache, mfFactsRows, niftyPricesFrom, saveMfFacts, autoMap, keyFieldsFor, defaultLabel, getColumnMap, saveColumnMap, withObjects, uploadArchive } from './tickertape.js';

const S = { me: null, settings: null, funds: [], meta: {}, nifty: [], route: 'setup', fundsTab: 'largecap', loaded: false };
const app = document.getElementById('app');
const FUND_SLOTS = ['largecap', 'midsmall', 'index', 'etf', 'debt', 'international', 'gold'];
const INDEX_GROUPS = ['Nifty 50', 'Next 50', 'Nifty 100', 'Sensex & BSE', 'Broad market', 'Midcap', 'Smallcap', 'Factor & smart beta', 'Sector & theme', 'Other'];
const SUB_OPTIONS = { midsmall: ['Mid Cap', 'Small Cap'], debt: ['Corporate Bond', 'Banking and PSU'], index: INDEX_GROUPS, etf: INDEX_GROUPS };
const FACT_KEYS = ['expenseRatio', 'aum', 'exitLoad', 'alpha', 'peRatio', 'ytm'];

// Ready-made allocation mixes for the Setup page (percent of the monthly total)
const PRESETS = {
  steadier: { label: 'Steadier', note: 'Steadier: 65% equity, 25% debt, 10% gold. Smaller falls; suits a goal within about 5–7 years.',
    alloc: { largecap: 30, nifty50: 10, midsmall: 15, international: 10, debt: 25, gold: 10 } },
  balanced: { label: 'Balanced', note: 'Balanced: 70% equity with a large-cap core (large cap fund + Nifty 50 = 40%), 20% debt, 10% gold.',
    alloc: { largecap: 25, nifty50: 15, midsmall: 20, international: 10, debt: 20, gold: 10 } },
  growth: { label: 'Growth', note: 'Growth: 80% equity, more mid/small cap and international, 10% debt, 10% gold. Bigger swings; suits 10+ years.',
    alloc: { largecap: 25, nifty50: 15, midsmall: 25, international: 15, debt: 10, gold: 10 } },
};
function presetAlloc(key, usSlot) {
  const a = { ...PRESETS[key].alloc, usstocks: 0 };
  if (usSlot) { const half = Math.round(a.international / 2); a.usstocks = a.international - half; a.international = half; }
  return a;
}

const ICONS = {
  history: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/><circle cx="7" cy="15" r="1"/><circle cx="19" cy="8" r="1"/>',
  home: '<path d="M3 10.5L12 3l9 7.5V20a1 1 0 01-1 1h-5v-6h-6v6H4a1 1 0 01-1-1z"/>',
  setup: '<path d="M12 15a3 3 0 100-6 3 3 0 000 6z"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>',
  funds: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
  plan: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  portfolio: '<path d="M21 12a9 9 0 11-9-9v9h9z"/><path d="M21 12A9 9 0 0012 3"/>',
  'stocks-in': '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>',
  'stocks-us': '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 010 18M12 3a14 14 0 000 18"/>',
  signals: '<path d="M18 8a6 6 0 00-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 01-3.4 0"/>',
  data: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  household: '<path d="M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z"/>',
  site: '<path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z"/><path d="M9 12l2 2 4-4"/>',
};
const mine = () => esc(possessive(S.me.name));
// Side menu, in groups
const NAV = () => [
  ['Overview', [['home', 'Home']]],
  ['Plan', [['plan', 'Monthly plan'], ['portfolio', 'Portfolio']]],
  ['Trading', [['signals', 'Chartink signals']]],
  ['Research', [['funds', 'Fund dashboard'], ['stocks-in', 'Indian stocks'], ['stocks-us', 'US stocks'], ['history', 'Rank history']]],
  ['Settings', [['setup', 'Setup'], ['data', 'Data'], ['household', 'Household'], ...(S.me?.siteAdmin ? [['site', 'Site admin']] : [])]],
];
const routes = () => NAV().flatMap(([, items]) => items);

// ---------------------------------------------------------------- boot & routing
async function boot() {
  try {
    const { user } = await api('GET', '/api/me');
    S.me = user;
  } catch { S.me = null; }
  if (!S.me) return renderAuth();
  if (S.me.householdStatus !== 'active' || S.me.status !== 'active') return renderPending();
  await loadData();
  if (S.settings.ui) applyTheme(S.settings.ui);
  window.addEventListener('hashchange', route);
  route();
}

async function loadData() {
  const [s, f, n] = await Promise.all([api('GET', '/api/settings'), api('GET', '/api/funds'), api('GET', '/api/nifty')]);
  S.settings = s.settings;
  S.funds = f.funds.map(flattenFacts);
  S.meta = f.meta || {};
  S.nifty = n.stocks;
  S.indexMembers = f.indexMembers || { in: {}, us: {} };
  // NSE closing prices from the daily refresh: newer than an upload, so Nifty 50 prices use them when they have the stock
  S.stockPrices = f.stockPrices || null;
  if (S.stockPrices?.prices) S.nifty = S.nifty.map((n) => (S.stockPrices.prices[n.symbol] ? { ...n, ltp: S.stockPrices.prices[n.symbol], ltpAsOf: S.stockPrices.asOf } : n));
  await migrateLegacy(S, saveSettings);
  await attachTickertape();
  S.loaded = true;
}

// Every numeric column of the household's Tickertape mutual fund export becomes a metric you can rank on.
// Keys look like "tt:<column name>"; rows are matched to funds by name, as on the server.
let TT_METRICS = {};
async function attachTickertape(force = false) {
  TT_METRICS = {};
  let ds;
  try { ds = await loadDataset('mf', force); } catch { return; } // nothing loaded yet
  const nameCol = ds.keys?.name;
  if (!nameCol) return;
  const skip = new Set(Object.values(ds.keys || {}).filter((l) => l === nameCol));
  const numCols = ds.columns.filter((c) => c.type === 'num' && !skip.has(c.label)).map((c) => c.label);
  for (const c of numCols) TT_METRICS[`tt:${c}`] = { label: c, dir: guessDir(c), group: 'Tickertape', tt: true };
  const byName = new Map();
  for (const o of ds.objects) {
    const n = o[nameCol];
    if (!n || /\(/.test(String(n))) continue; // IDCW / payout variants
    byName.set(nameKey(n), o);
  }
  let matched = 0;
  for (const f of S.funds) {
    const o = byName.get(nameKey(cleanName(f.name)));
    f.tt = o || null;
    if (o) matched++;
    for (const c of numCols) {
      let v = o ? o[c] : null;
      v = typeof v === 'number' && isFinite(v) ? v : null;
      // Tickertape writes 0 for "no data"; where lower is better, a 0 would wrongly win, so treat it as missing
      if (v === 0 && TT_METRICS[`tt:${c}`].dir === 'asc') v = null;
      f[`tt:${c}`] = v;
    }
  }
  S.ttMatched = matched;
}
const metricOf = (k) => METRICS[k] || TT_METRICS[k];

function flattenFacts(f) {
  const out = { ...f };
  for (const k of FACT_KEYS) out[k] = typeof f.facts?.[k] === 'number' ? f.facts[k] : null;
  return out;
}

function route() {
  const r = (location.hash.replace('#/', '') || 'home').split('/')[0];
  S.route = routes().some(([k]) => k === r) ? r : 'home';
  renderShell();
}

const svg = (d, size = 18) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const I = {
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  logout: '<path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',
  chevron: '<path d="M15 18l-6-6 6-6"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/>',
};
const isDesktop = () => matchMedia('(min-width: 1024px)').matches;
const initial = () => esc((S.me.name || S.me.username || '?').trim().charAt(0).toUpperCase());
const pageLabel = () => routes().find(([k]) => k === S.route)?.[1] || '';

// The frame is built once; moving between pages only swaps the main area. force = rebuild (e.g. name changed).
function renderShell(force = false) {
  if (force || !document.getElementById('shell')) buildShell();
  document.querySelectorAll('#side .nav a').forEach((a) => a.classList.toggle('on', a.dataset.r === S.route));
  document.getElementById('toptitle').textContent = pageLabel();
  document.title = `${pageLabel()} · Vithai`;
  closeDrawers();
  const md = document.getElementById('modal'); if (md && !md.hidden) md.querySelector('[data-close]')?.click(); // leave no pop-up open across pages
  if (md && !md.hidden) md.hidden = true;
  sideMonth();
  renderPage();
  captureHistorySoon();
}

function buildShell() {
  let collapsed = false;
  try { collapsed = localStorage.getItem('vithai.nav') === 'collapsed'; } catch { /* ignore */ }
  const nav = NAV().map(([g, items]) => `<div class="nav-group">${esc(g)}</div>${items.map(([k, label]) => `<a href="#/${k}" data-r="${k}" title="${esc(label)}">${svg(ICONS[k])}<span>${esc(label)}</span>${['site', 'household', 'signals'].includes(k) ? `<b class="nbadge" data-badge="${k}" hidden></b>` : ''}</a>`).join('')}`).join('');
  app.innerHTML = `<div class="shell ${collapsed ? 'collapsed' : ''}" id="shell">
    <aside class="side" id="side" aria-label="Menu">
      <div class="side-head"><a href="#/home" class="brand"><div class="logo"><svg width="20" height="20" viewBox="0 0 32 32"><path d="M9 22c3-1 4-4 5-8s3-6 6-6c-1 3-1 5 1 7s2 5-1 7c-3 2-8 1-11 0z" fill="#fff"/></svg></div><div class="brand-t"><h1>Vithai</h1><p>Investment planner</p></div></a>
        <button class="iconbtn side-close" id="sideclose" aria-label="Close menu">${svg(I.close)}</button></div>
      <nav class="nav">${nav}</nav>
      <div class="side-card" id="sidemonth"></div>
      <button class="nav-out" id="logout" title="Sign out">${svg(I.logout)}<span>Sign out</span></button>
      <div class="side-user"><div class="avatar">${initial()}</div><div class="su-t"><b>${esc(S.me.name)}</b><span>${esc(S.me.email || `@${S.me.username}`)}</span><span>${esc(S.me.householdName)}</span></div></div>
    </aside>
    <div class="scrim" id="scrim"></div>
    <div class="content">
      <header class="topbar"><button class="menubtn" id="menubtn" aria-label="Menu">${svg(I.menu)}<span>Menu</span></button>
        <div class="top-t"><a class="top-brand" href="#/home" title="Home">Vithai</a><span id="toptitle"></span></div>
        <button class="btn toolsbtn" id="toolsbtn">${svg(I.bolt, 16)}<span>Quick actions</span></button>
        <button class="avatar small" id="avbtn" title="${esc(S.me.name)} · account" aria-label="Account">${initial()}</button></header>
      <main id="main"></main>
    </div>
    <aside class="tools" id="tools" aria-label="Quick actions"></aside>
  </div>`;
  const shell = document.getElementById('shell');
  document.getElementById('menubtn').onclick = () => {
    if (isDesktop()) { shell.classList.toggle('collapsed'); try { localStorage.setItem('vithai.nav', shell.classList.contains('collapsed') ? 'collapsed' : 'open'); } catch { /* ignore */ } }
    else shell.classList.add('nav-open');
  };
  document.getElementById('sideclose').onclick = closeDrawers;
  document.getElementById('scrim').onclick = closeDrawers;
  document.getElementById('toolsbtn').onclick = () => { drawTools(); shell.classList.add('tools-open'); };
  document.getElementById('avbtn').onclick = () => { location.hash = '#/household'; };
  document.querySelectorAll('#side .nav a').forEach((a) => (a.onclick = () => { if (a.dataset.r === S.route) closeDrawers(); }));
  document.getElementById('logout').onclick = async () => { await api('POST', '/api/auth/logout'); location.hash = ''; location.reload(); };
  if (!window.__vithaiKeys) { window.__vithaiKeys = true; document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawers(); }); }
  refreshBadges();
}
function closeDrawers() { document.getElementById('shell')?.classList.remove('nav-open', 'tools-open'); }

function renderPage() {
  const main = document.getElementById('main');
  main.scrollTop = 0; window.scrollTo(0, 0);
  const ctx = { S, saveSettings, chosenFund, rankedFor, isExcluded };
  const r = ({ home: renderHome, setup: renderSetup, funds: renderFunds, 'stocks-in': (m) => renderStocks(m, 'in', ctx), 'stocks-us': (m) => renderStocks(m, 'us', ctx), plan: (m) => renderPlan(m, ctx), history: (m) => renderHistory(m, histCtx()), portfolio: renderPortfolio, signals: (m) => renderSignals(m, { S, refreshBadges }), data: renderData, household: renderHousehold, site: renderSiteAdmin })[S.route](main);
  Promise.resolve(r).then(() => { if (S.after) { const sel = S.after; S.after = null; setTimeout(() => document.querySelector(sel)?.click(), 50); } });
  if (S.me.mustChangePassword) promptPasswordChange(true);
}

const prevMonthOf = (m) => { const [y, mo] = m.split('-').map(Number); return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}`; };
// For rank history snapshots (rankhistory.js)
const histCtx = () => ({ S, FUND_SLOTS, SLOTS, rankedFor, chosenFund, slotConfig, isExcluded, TT_METRICS: () => TT_METRICS, mine: possessive(S.me.name) });
let historyCaptured = false;
function captureHistorySoon() {
  if (historyCaptured) return;
  historyCaptured = true;
  setTimeout(() => captureRankHistory(histCtx()).catch(() => { historyCaptured = false; }), 4000); // quietly, after the page has loaded
}

// This month at a glance, in the side menu
async function monthSummary() {
  const m = thisMonth();
  const [{ plan, previous }, { transactions }] = await Promise.all([api('GET', `/api/plans/${m}`), api('GET', `/api/transactions?month=${m}`)]);
  const lines = plan?.lines || previous?.lines || [];
  const planned = lines.reduce((a, l) => a + (l.amount || 0), 0);
  const bought = transactions.reduce((a, t) => a + (t.amount || 0), 0);
  return { m, plan, lines, planned, bought, transactions, saved: !!plan };
}
async function sideMonth() {
  const el = document.getElementById('sidemonth');
  if (!el) return;
  try {
    const x = await monthSummary();
    const p = x.planned ? Math.min(100, Math.round(x.bought / x.planned * 100)) : 0;
    el.innerHTML = `<div class="sc-top"><span>📅 ${esc(monthLabel(x.m))}</span><span class="sc-pill">${p}%</span></div>
      <div class="sc-big">${inr(x.bought)} <small>of ${inr(x.planned)}</small></div>
      <div class="sc-bar"><i style="width:${p}%"></i></div>
      <div class="sc-note">${x.planned - x.bought > 0 ? `${inr(x.planned - x.bought)} still to invest` : x.planned ? 'All invested this month 🎉' : 'No plan yet this month'}</div>
      <a class="btn small sc-btn" href="#/plan">Open monthly plan</a>`;
  } catch { el.innerHTML = ''; }
}

// Right-hand panel: shortcuts and appearance
function drawTools() {
  const t = document.getElementById('tools');
  const ui = themeNow();
  const go = (hash, after) => () => { S.after = after || null; closeDrawers(); if (location.hash === hash) renderPage(); else location.hash = hash; };
  const acts = [
    ['📝', 'Record this month\'s purchases', '#/plan'],
    ['➕', 'Add a Nifty 50 stock to this month', '#/plan', '#naddstock'],
    ['⬇️', 'Export my portfolio', '#/portfolio', '#pexport'],
    ['📈', 'Compare funds', '#/funds'],
    ['📥', 'Load Tickertape data', '#/data'],
    ['⚙️', 'Change my allocation', '#/setup'],
    ...(S.me?.siteAdmin ? [['↻', 'Refresh fund data and prices now', '#/site']] : []),
  ];
  t.innerHTML = `<div class="tools-head"><b>${svg(I.bolt, 16)} Quick actions</b><button class="iconbtn" id="toolsclose" aria-label="Close">${svg(I.close)}</button></div>
    <div class="tools-list">${acts.map(([e, l], i) => `<button class="tool" data-t="${i}"><span class="te">${e}</span><span>${esc(l)}</span></button>`).join('')}
      <a class="tool" href="${VR_TRACKER}" target="_blank" rel="noopener"><span class="te">🌍</span><span>Which international funds are open? ↗</span></a></div>
    <div class="tools-sec">Appearance</div>
    <div class="seg full" id="modeseg">${Object.entries(MODES).map(([k, l]) => `<button data-mode="${k}" class="${ui.mode === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="swatches">${Object.entries(ACCENTS).filter(([k]) => k !== 'custom').map(([k, a]) => `<button class="swatch ${ui.accent === k ? 'on' : ''}" data-accent="${k}" title="${esc(a.label)}" style="--sw:${a.swatch}"><i></i><span>${esc(a.label)}</span></button>`).join('')}</div>
    <label class="swatch custom ${ui.accent === 'custom' ? 'on' : ''}" style="--sw:${ui.custom}" title="Pick any colour">
      <i class="rainbow"><input type="color" id="customcol" value="${ui.custom}" aria-label="Pick any colour"></i>
      <span><b>Custom colour</b><small>${ui.accent === 'custom' ? esc(ui.custom.toUpperCase()) : 'Pick any colour'}</small></span></label>
    <p class="note">Saved to your account, so it follows you to your other devices.</p>`;
  document.getElementById('toolsclose').onclick = closeDrawers;
  t.querySelectorAll('[data-t]').forEach((b) => { const a = acts[+b.dataset.t]; b.onclick = go(a[2], a[3]); });
  const setUi = async (patch) => {
    const ui2 = applyTheme({ ...themeNow(), ...patch }); drawTools();
    try { await api('PUT', '/api/settings', { ui: ui2 }); S.settings.ui = ui2; } catch { /* kept on this device */ }
  };
  t.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => setUi({ mode: b.dataset.mode })));
  t.querySelectorAll('[data-accent]').forEach((b) => (b.onclick = () => setUi({ accent: b.dataset.accent })));
  const cc = t.querySelector('#customcol');
  cc.oninput = () => applyTheme({ ...themeNow(), accent: 'custom', custom: cc.value }, { save: false }); // live preview while dragging
  cc.onchange = () => setUi({ accent: 'custom', custom: cc.value });
}

// ---------------------------------------------------------------- home
async function renderHome(main) {
  const first = (S.me.name || '').trim().split(/\s+/)[0] || S.me.username;
  const h = new Date().getHours();
  const hello = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  const set = S.settings.monthlyTotal > 0;
  main.innerHTML = `<div class="hello"><div class="hello-e">🌱</div><h2>${hello}, ${esc(first)} 👋</h2><p>Here's your money for ${esc(monthLabel(thisMonth()))}.</p></div><div class="boot" style="height:160px">Loading…</div>`;
  let x, pf = null;
  try {
    [x, pf] = await Promise.all([monthSummary(), exportRows([{ id: S.me.id, username: S.me.username, name: S.me.name }], S.me.id).catch(() => null)]);
  } catch (e) { main.querySelector('.boot').textContent = e.message; return; }
  const sum = pf?.summary?.[0];
  const p = x.planned ? Math.min(100, Math.round(x.bought / x.planned * 100)) : 0;
  const bySlot = Object.keys(SLOTS).map((k) => {
    const ls = x.lines.filter((l) => l.slot === k), tx = x.transactions.filter((t) => t.slot === k);
    return { k, planned: ls.reduce((a, l) => a + (l.amount || 0), 0), bought: tx.reduce((a, t) => a + t.amount, 0), n: ls.length };
  }).filter((r) => r.planned || r.bought);
  const slotOf = Object.fromEntries(Object.entries(SLOTS).map(([k, v]) => [v.label, k]));
  const val = {}; let totVal = 0;
  for (const hd of pf?.holdings || []) { const k = slotOf[hd.Section]; val[k] = (val[k] || 0) + (hd['Current value (₹)'] || 0); totVal += hd['Current value (₹)'] || 0; }
  const alloc = Object.keys(SLOTS).filter((k) => (S.settings.alloc?.[k] || 0) > 0 || val[k]).map((k) => ({ k, target: S.settings.alloc?.[k] || 0, actual: totVal ? val[k] / totVal * 100 || 0 : 0 }));
  const left = Math.max(0, x.planned - x.bought);
  const chips = [['📝', 'Record purchases', '#/plan'], ['📈', 'Fund dashboard', '#/funds'], ['🥧', 'Portfolio', '#/portfolio'], ['⬇️', 'Export', '#/portfolio', '#pexport'], ['🇮🇳', 'Nifty 50 stocks', '#/stocks-in']];
  main.innerHTML = `
    <div class="hello"><div class="hello-e">🌱</div><h2>${hello}, ${esc(first)} 👋</h2><p>Here's your money for ${esc(monthLabel(x.m))}.</p>
      <div class="chips center">${chips.map(([e, l], i) => `<button class="qchip" data-c="${i}">${e} ${esc(l)}</button>`).join('')}</div></div>
    <div class="card welcome" id="homealert" hidden></div>
    ${set ? '' : `<div class="card welcome"><h3>Start with Setup</h3><p class="sub">Tell Vithai how much you invest each month and how to split it. Your monthly plan and fund picks follow from that.</p><a class="btn primary" href="#/setup">Go to Setup</a></div>`}
    <div class="hstats">
      <a class="hstat hero" href="#/plan"><div class="k">📅 This month</div><div class="v">${inr(x.bought)}</div><div class="d">of ${inr(x.planned)} planned · ${p}%</div><div class="sc-bar light"><i style="width:${p}%"></i></div></a>
      <a class="hstat" href="#/plan"><div class="k">⏳ Still to invest</div><div class="v">${inr(left)}</div><div class="d">${x.saved ? (left ? 'this month' : 'all done 🎉') : 'plan not saved yet'}</div></a>
      <a class="hstat" href="#/portfolio"><div class="k">💼 Portfolio value</div><div class="v">${sum ? inr(sum['Current value (₹)']) : '–'}</div><div class="d">${sum ? `invested ${inr(sum['Total buy cost (₹)'])}` : 'nothing recorded yet'}</div></a>
      <a class="hstat" href="#/portfolio"><div class="k">📈 Gain</div><div class="v ${sum && sum['Profit (₹)'] < 0 ? 'neg' : 'pos'}">${sum ? `${sum['Profit (₹)'] >= 0 ? '+' : '−'}${inr(Math.abs(sum['Profit (₹)']))}` : '–'}</div><div class="d">${sum ? `${pct(sum['Profit %'] ?? 0)}${sum['XIRR %'] !== null && sum['XIRR %'] !== undefined ? ` · XIRR ${pct(sum['XIRR %'])}` : ''}` : ''}</div></a>
    </div>
    <div class="grid2">
      <div class="card"><div class="sechead"><div><h3 style="margin:0">${esc(monthLabel(x.m))} by section</h3><p class="note" style="margin:2px 0 0">${x.saved ? 'From your saved plan' : 'Draft from last month or your allocation; open the plan to save it'}</p></div><div class="row tight"><a class="btn small" href="#/plan">Open plan</a></div></div>
        ${bySlot.length ? bySlot.map((r) => { const q = r.planned ? Math.min(100, Math.round(r.bought / r.planned * 100)) : 100; return `<div class="secrow"><div class="sr-t"><b>${esc(SLOTS[r.k].label)}</b><span class="${q >= 100 ? 'pos' : 'muted'}">${q >= 100 ? '✓ bought' : `${inr(r.bought)} of ${inr(r.planned)}`}</span></div><div class="sc-bar"><i style="width:${q}%"></i></div></div>`; }).join('') : '<p class="note">No plan for this month yet.</p>'}
      </div>
      <div class="card"><div class="sechead"><div><h3 style="margin:0">Allocation</h3><p class="note" style="margin:2px 0 0">Target (line) vs what you hold now (bar)</p></div><div class="row tight"><a class="btn small" href="#/setup">Change</a></div></div>
        ${alloc.length ? alloc.map((a) => `<div class="alloc-row"><span>${esc(SLOTS[a.k].short)}</span><div class="bars"><div class="actual" style="width:${Math.min(100, a.actual)}%"></div><div class="target" style="left:calc(${Math.min(100, a.target)}% - 1px)"></div></div><span class="muted r">${Math.round(a.actual)}% / ${a.target}%</span></div>`).join('') : '<p class="note">Set your allocation in Setup.</p>'}
      </div>
    </div>`;
  refreshBadges();
  main.querySelectorAll('[data-c]').forEach((b) => { const c = chips[+b.dataset.c]; b.onclick = () => { S.after = c[3] || null; location.hash = c[2]; }; });
}

// ---------------------------------------------------------------- my ranking filters (Setup)
const FILTER_PAGES = () => [
  ...FUND_SLOTS.map((slot) => ({ scope: fundScope(slot), label: `${SLOTS[slot].label} funds`, go: () => { S.fundsTab = slot; location.hash = '#/funds'; }, base: () => slotConfig(slot, 'vithai') })),
  { scope: stockScope('in'), label: 'Indian stocks (Nifty 50)', go: () => { location.hash = '#/stocks-in'; }, base: () => ({}) },
  { scope: stockScope('us'), label: 'US stocks (international)', go: () => { location.hash = '#/stocks-us'; }, base: () => ({}) },
];
function drawMyFilters(card) {
  const pages = FILTER_PAGES();
  card.innerHTML = `<h3>My ranking filters</h3>
    <p class="sub">Name your own sets of filters and metrics, and choose which one each page uses by default (★). Filters belong to one page: a Nifty 50 filter is only offered on Indian stocks, an international one only on that page, and so on. Your plan picks funds using each section's default. Changes here save straight away.</p>
    <div class="tablewrap"><table class="t"><thead><tr><th>Page</th><th style="min-width:200px">Default filter</th><th>My filters</th><th></th></tr></thead><tbody>
    ${pages.map((p, i) => { const mine = filtersFor(S, p.scope), def = defaultIdFor(S, p.scope); return `<tr>
      <td><b>${esc(p.label)}</b></td>
      <td><select class="input" data-def="${i}"><option value="vithai" ${def === 'vithai' ? 'selected' : ''}>Vithai default</option>${mine.map((f) => `<option value="${esc(f.id)}" ${def === f.id ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></td>
      <td style="white-space:normal">${mine.length ? `<div class="flist">${mine.map((f) => `<div class="fitem">${def === f.id ? '<span title="Default" class="star">★</span>' : ''}<span class="fname">${esc(f.name)}</span>
        <button class="btn small ghost" data-fedit="${i}|${esc(f.id)}" title="Open it on its page to change filters and metrics">Edit</button><button class="btn small ghost" data-fren="${i}|${esc(f.id)}">Rename</button><button class="btn small ghost danger" data-fdel="${i}|${esc(f.id)}">Delete</button></div>`).join('')}</div>` : '<span class="muted">None yet</span>'}</td>
      <td><button class="btn small" data-fnew="${i}">+ New filter</button></td></tr>`; }).join('')}
    </tbody></table></div>`;
  const at = (v) => { const [i, id] = v.split('|'); return { p: pages[+i], id }; };
  const redraw = () => drawMyFilters(card);
  card.querySelectorAll('[data-def]').forEach((sel) => (sel.onchange = async () => { const p = pages[+sel.dataset.def]; await saveSettings(patchDefault(S, p.scope, sel.value), `${p.label}: default is now ${filterName(S, p.scope, sel.value)}`); redraw(); }));
  card.querySelectorAll('[data-fnew]').forEach((b) => (b.onclick = () => { const p = pages[+b.dataset.fnew]; nameModal(`New filter for ${p.label}`, '', async (name) => {
    const id = newFilterId();
    await saveSettings(patchFilters(S, p.scope, [...filtersFor(S, p.scope), { id, name, cfg: p.base() }]), `Created "${name}". Choose its filters and metrics, then Save changes.`);
    setViewing(p.scope, id); p.go();
  }, "It starts as a copy of Vithai's default. You'll pick its filters and metrics on the page next."); }));
  card.querySelectorAll('[data-fedit]').forEach((b) => (b.onclick = () => { const { p, id } = at(b.dataset.fedit); setViewing(p.scope, id); p.go(); }));
  card.querySelectorAll('[data-fren]').forEach((b) => (b.onclick = () => { const { p, id } = at(b.dataset.fren); nameModal('Rename filter', filterById(S, p.scope, id)?.name, async (name) => {
    await saveSettings(patchFilters(S, p.scope, filtersFor(S, p.scope).map((f) => (f.id === id ? { ...f, name } : f))), 'Renamed'); redraw();
  }); }));
  card.querySelectorAll('[data-fdel]').forEach((b) => (b.onclick = async () => { const { p, id } = at(b.dataset.fdel); const f = filterById(S, p.scope, id);
    const wasDef = defaultIdFor(S, p.scope) === id;
    if (!confirm(`Delete the filter "${f.name}" for ${p.label}?${wasDef ? ' It is the default there, so Vithai default takes over.' : ''}`)) return;
    await saveSettings({ ...patchFilters(S, p.scope, filtersFor(S, p.scope).filter((x) => x.id !== id)), ...(wasDef ? patchDefault(S, p.scope, 'vithai') : {}) }, `Deleted "${f.name}"`);
    redraw();
  }));
}

// ---------------------------------------------------------------- ranking helpers
function slotDefault(slot) {
  const d = DEFAULT_CRITERIA[slot];
  return { minAge: d.minAge, sub: d.sub, criteria: d.criteria, hideClosed: true, index: '' };
}
// The config for a fund section under a given filter id ('vithai' or one of yours); default = the page's default filter
function slotConfig(slot, id = defaultIdFor(S, fundScope(slot))) {
  const d = slotDefault(slot);
  const o = id === 'vithai' ? {} : filterById(S, fundScope(slot), id)?.cfg || {};
  return { minAge: o.minAge ?? d.minAge, sub: [...(o.sub ?? d.sub)], criteria: (o.criteria ?? d.criteria).map((c) => [...c]), hideClosed: o.hideClosed ?? d.hideClosed, index: o.index ?? d.index };
}
const isExcluded = (f) => (S.settings.excludedAmcs || []).some((a) => f.amc.toLowerCase() === a.toLowerCase());

function eligibleFunds(slot, cfg = slotConfig(slot)) {
  return S.funds.filter((f) => f.slot === slot
    && !isExcluded(f)
    && (f.ageYears ?? 0) >= cfg.minAge
    && fundSubOk(f, cfg)
    && fundInIndex(f, cfg.index)
    && !(cfg.hideClosed && /closed|paused|suspend/i.test(f.facts?.status || '')));
}

function rankedFor(slot) { const cfg = slotConfig(slot); return rankFunds(eligibleFunds(slot, cfg), cfg.criteria, TT_METRICS); }

function chosenFund(slot) {
  const pin = S.settings.picks?.[slot];
  if (pin) { const f = S.funds.find((x) => x.code === pin); if (f) return { fund: f, pinned: true }; }
  const top = rankedFor(slot)[0];
  return top ? { fund: top, pinned: false } : { fund: null, pinned: false };
}

async function saveSettings(patch, msg = 'Saved') {
  const { settings } = await api('PUT', '/api/settings', patch);
  S.settings = settings;
  if (msg) toast(msg);
}

// ---------------------------------------------------------------- SETUP
function renderSetup(main) {
  const s = S.settings;
  const amcs = [...new Set(S.funds.map((f) => f.amc))].sort();
  const rows = Object.keys(SLOTS).filter((k) => k !== 'usstocks' || s.usSlot).map((k) => {
    const c = k === 'nifty50' || k === 'usstocks' ? null : chosenFund(k);
    const pick = k === 'nifty50'
      ? `<span class="muted">${S.nifty.length} stocks by index weight</span>`
      : k === 'usstocks' ? `<span class="muted">${(s.usBasket || []).length} stocks in your US basket</span> <a href="#/stocks-us">edit</a>`
      : c.fund ? `${esc(c.fund.name)} ${c.pinned ? '<span class="badge">pinned</span>' : '<span class="badge good">top ranked</span>'}` : '<span class="warn">No data yet</span>';
    return `<tr><td><b>${SLOTS[k].label}</b></td>
      <td class="r"><input class="input num alloc" data-slot="${k}" type="number" min="0" max="100" step="1" value="${s.alloc[k] ?? 0}" style="width:80px"></td>
      <td class="r amt" data-slot="${k}"></td><td class="nm">${pick}</td></tr>`;
  }).join('');
  main.innerHTML = `
    <div class="page-head"><div><h2>${mine()} setup</h2><p>Your monthly amount, how it's split, and which fund houses to leave out.</p></div></div>
    <div class="card">
      <h3>Monthly investment</h3><p class="sub">The total you invest each month across all slots.</p>
      <div class="row" style="max-width:420px"><div><label class="f" for="total">Monthly total (₹)</label>
      <input class="input num" id="total" type="number" min="0" step="500" value="${s.monthlyTotal}"></div></div>
    </div>
    <div class="card">
      <h3>Allocation</h3><p class="sub">Pick a ready-made mix or set your own. Percentages must add up to 100. The fund shown is the top-ranked one on the Fund dashboard, unless you've pinned a different one there.</p>
      <div class="seg" id="presets" style="margin-bottom:6px">${Object.entries(PRESETS).map(([k, p]) => `<button type="button" data-p="${k}">${p.label}</button>`).join('')}<button type="button" data-p="custom">Custom</button></div>
      <p class="note" id="presetnote" style="margin:0 0 12px"></p>
      <div class="tablewrap"><table class="t"><thead><tr><th>Slot</th><th class="r">%</th><th class="r">Per month</th><th>Fund</th></tr></thead>
      <tbody>${rows}</tbody><tfoot><tr><td>Total</td><td class="r" id="pctsum"></td><td class="r" id="amtsum"></td><td id="sumnote"></td></tr></tfoot></table></div>
    </div>
    <div class="card">
      <h3>Fund houses to exclude</h3><p class="sub">Funds from these AMCs never appear in your rankings or plan.</p>
      <div id="exl"></div>
      <div class="row" style="max-width:520px;margin-top:8px"><div><select class="input" id="amcsel"><option value="">Add a fund house…</option>${amcs.map((a) => `<option>${esc(a)}</option>`).join('')}</select></div></div>
    </div>
    <div class="card" id="myfilters"></div>
    <div class="card">
      <h3>US stocks slot</h3><p class="sub">Optional. When on, a US stocks line joins the allocation above, invested across the basket you build on the US stocks dashboard.</p>
      <label class="toggle"><input type="checkbox" id="usslot" ${s.usSlot ? 'checked' : ''}>Include a US stocks slot in my allocation</label>
      <div class="row" style="max-width:420px;margin-top:12px"><div><label class="f" for="usdinr">Rupees per US dollar (₹)</label><input class="input num" id="usdinr" type="number" min="0" step="0.01" value="${s.usdInr ?? ''}" placeholder="e.g. today's rate"></div></div>
      <p class="note">Used to convert the slot's rupee amount into dollars and to value your US holdings. Update it when the rate moves.</p>
    </div>
    <div class="row" style="max-width:420px"><button class="btn primary" id="savesetup">Save setup</button></div>`;

  drawMyFilters(main.querySelector('#myfilters'));
  let excluded = [...(s.excludedAmcs || [])];
  const drawExcl = () => {
    document.getElementById('exl').innerHTML = excluded.length
      ? excluded.map((a, i) => `<span class="chip">${esc(a)}<button data-i="${i}" aria-label="Remove ${esc(a)}">×</button></span>`).join('')
      : '<span class="note">None excluded.</span>';
    document.querySelectorAll('#exl button').forEach((b) => (b.onclick = () => { excluded.splice(+b.dataset.i, 1); drawExcl(); }));
  };
  drawExcl();
  document.getElementById('amcsel').onchange = (e) => { if (e.target.value && !excluded.includes(e.target.value)) excluded.push(e.target.value); e.target.value = ''; drawExcl(); };

  const recalc = () => {
    const total = Number(document.getElementById('total').value) || 0;
    let sum = 0;
    document.querySelectorAll('.alloc').forEach((i) => {
      const p = Number(i.value) || 0; sum += p;
      main.querySelector(`.amt[data-slot="${i.dataset.slot}"]`).textContent = inr(total * p / 100);
    });
    document.getElementById('pctsum').textContent = `${sum}%`;
    document.getElementById('amtsum').textContent = inr(total * sum / 100);
    document.getElementById('sumnote').innerHTML = sum === 100 ? '<span class="pos">Adds up to 100%</span>' : `<span class="warn">${sum < 100 ? 100 - sum + '% unallocated' : sum - 100 + '% over'}</span>`;
    return sum;
  };
  const currentAlloc = () => Object.fromEntries([...document.querySelectorAll('.alloc')].map((i) => [i.dataset.slot, Number(i.value) || 0]));
  const markPreset = () => {
    const a = currentAlloc();
    const match = Object.keys(PRESETS).find((k) => { const t = presetAlloc(k, s.usSlot); return Object.keys(a).every((slot) => (t[slot] || 0) === a[slot]); });
    const key = match || 'custom';
    document.querySelectorAll('#presets button').forEach((b) => b.classList.toggle('on', b.dataset.p === key));
    document.getElementById('presetnote').textContent = key === 'custom' ? 'Custom: your own split. Edit the percentages below.' : PRESETS[key].note + (s.usSlot ? ' With the US stocks slot on, the international share is split equally between international funds and US stocks.' : '');
  };
  document.querySelectorAll('#presets button').forEach((b) => (b.onclick = () => {
    if (b.dataset.p !== 'custom') {
      const t = presetAlloc(b.dataset.p, s.usSlot);
      document.querySelectorAll('.alloc').forEach((i) => { i.value = t[i.dataset.slot] || 0; });
      recalc();
    }
    markPreset();
    if (b.dataset.p === 'custom') document.querySelector('.alloc')?.focus();
  }));
  main.querySelectorAll('input').forEach((i) => (i.oninput = () => { recalc(); markPreset(); }));
  recalc();
  markPreset();
  document.getElementById('usslot').onchange = async (e) => {
    try { await saveSettings({ usSlot: e.target.checked, usdInr: Number(document.getElementById('usdinr').value) || null }, e.target.checked ? 'US stocks slot added. Give it a percentage below.' : 'US stocks slot removed'); renderSetup(main); } catch (err) { toast(err.message); }
  };
  document.getElementById('savesetup').onclick = async () => {
    if (recalc() !== 100) return toast('Make the percentages add up to 100 first.');
    const alloc = {};
    document.querySelectorAll('.alloc').forEach((i) => (alloc[i.dataset.slot] = Number(i.value) || 0));
    try {
      await saveSettings({ monthlyTotal: Number(document.getElementById('total').value) || 0, alloc, excludedAmcs: excluded, usdInr: Number(document.getElementById('usdinr').value) || null }, 'Setup saved');
      renderSetup(main);
    } catch (e) { toast(e.message); }
  };
}

// ---------------------------------------------------------------- FUND DASHBOARD
let fundSort = { key: 'rank', dir: 1 };
let fundSearch = '';
function renderFunds(main) {
  const slot = S.fundsTab;
  const scope = fundScope(slot);
  const cfg = slotConfig(slot, viewIdFor(S, scope));
  const base = JSON.stringify(slotConfig(slot, viewIdFor(S, scope)));
  const ranked = rankFunds(eligibleFunds(slot, cfg), cfg.criteria, TT_METRICS);
  const chosen = chosenFund(slot);
  const lastRefresh = S.meta.lastRefresh ? new Date(S.meta.lastRefresh).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : 'never';
  const ttInfo = S.meta.tickertapeUploadedAt ? `Tickertape upload: ${new Date(S.meta.tickertapeUploadedAt).toLocaleDateString('en-GB', { dateStyle: 'medium' })} (${S.meta.tickertapeMatched || 0} funds matched)` : 'No Tickertape upload yet';
  const isAdmin = S.me.role === 'admin';

  main.innerHTML = `
    <div class="page-head"><div><h2>${mine()} fund dashboard</h2><p>NAV data refreshed ${esc(lastRefresh)} · ${esc(ttInfo)}</p></div><div class="grow"></div>
      ${isAdmin ? '<a class="btn" href="#/data">Load Tickertape data</a>' : ''}</div>
    <div class="seg" id="slottabs" style="margin-bottom:16px">${FUND_SLOTS.map((k) => `<button data-k="${k}" class="${k === slot ? 'on' : ''}">${SLOTS[k].label}</button>`).join('')}</div>
    ${!S.funds.length ? `<div class="card"><h3>No fund data yet</h3><p class="sub">Run the "Refresh fund data" GitHub Action once (see the README). Data then refreshes twice a day on its own.</p></div>` : ''}
    <div class="funds-layout">
      <div class="card criteria" id="critpanel"></div>
      <div>
        ${slot === 'international' ? vrTrackerNote(' Then confirm in Coin before investing.') : ''}
        <div class="pick-box">${chosen.fund
          ? `<div>Your ${slot === 'index' ? 'index fund' : slot === 'etf' ? 'ETF' : `${SLOTS[slot].label.toLowerCase()} fund`}: <b>${esc(chosen.fund.name)}</b> ${chosen.pinned ? '<span class="badge">pinned</span>' : `<span class="badge good">top ranked · ${esc(filterName(S, scope, defaultIdFor(S, scope)))}</span>`}</div>${chosen.pinned ? '<button class="btn small" id="unpin">Use top-ranked instead</button>' : ''}`
          : '<div>No eligible funds with the current filters.</div>'}</div>
        <div class="toolbar"><input class="input search" id="fsearch" placeholder="Search fund or AMC…" value="${esc(fundSearch)}">
          <span class="note" id="fcount"></span><span class="sortnote" id="fsort"></span></div>
        <div class="tablewrap" style="max-height:70vh"><table class="t" id="ftable"></table></div>
        <p class="note">Returns, risk and ratios are computed from each fund's daily NAV history (Direct-Growth plans). Expense ratio, AUM and exit load come from researched values, your Tickertape upload, or edits made here (click a fund). Past performance does not guarantee future returns.</p>
      </div>
    </div>`;

  main.querySelectorAll('#slottabs button').forEach((b) => (b.onclick = () => { S.fundsTab = b.dataset.k; fundSort = { key: 'rank', dir: 1 }; renderFunds(main); }));
  document.getElementById('unpin')?.addEventListener('click', async () => { const picks = { ...S.settings.picks }; delete picks[slot]; await saveSettings({ picks }, 'Now using the top-ranked fund'); renderFunds(main); });
  document.getElementById('fsearch').oninput = (e) => { fundSearch = e.target.value; drawTable(); };
  drawCriteria();
  drawTable();

  function drawCriteria() {
    const panel = document.getElementById('critpanel');
    const subs = SUB_OPTIONS[slot];
    const pool = () => eligibleFunds(slot, cfg);
    const cover = (k) => { const p = pool(); return p.length ? p.filter((f) => typeof f[k] === 'number').length / p.length : 0; };
    const gone = cfg.criteria.filter(([k]) => !metricOf(k)).map(([k]) => k);
    const ttKeys = Object.keys(TT_METRICS);
    const items = [
      ...Object.entries(METRICS).map(([k, m]) => ({ key: k, label: m.label, group: m.group })),
      ...ttKeys.map((k) => ({ key: k, label: TT_METRICS[k].label, group: `Tickertape: ${guessGroup(TT_METRICS[k].label)}` })),
    ];
    const dirty = () => JSON.stringify(cfg) !== base;
    delete panel.dataset.fstate;
    panel.innerHTML = `<h3>Ranking criteria</h3><div id="fbarwrap"></div>
      <p class="sub">Each fund's score is the weighted average of its percentile on each metric you add. Funds missing a metric are scored on the rest.</p>
      <div class="filterbox"><div class="fb-head"><span class="crit-group" style="margin:0">Filters</span><span class="row tight" style="flex:0 0 auto"><button type="button" class="btn small ghost" id="freset" style="display:none" title="Back to this filter's saved settings">↺ Reset</button><button type="button" class="btn small ghost" id="clearfilters" title="Show every fund: no minimum age, all sub-categories, include closed funds">Clear filters</button></span></div>
        <div class="row tight" style="align-items:flex-end;flex-wrap:wrap">
          <div style="flex:0 0 130px"><label class="f">Minimum age (yrs)</label><input class="input num" id="minage" type="number" min="0" step="1" value="${cfg.minAge}"></div>
          <label class="toggle" style="flex:1 1 200px;margin-bottom:8px"><input type="checkbox" id="hideclosed" ${cfg.hideClosed ? 'checked' : ''}>Hide funds closed to new SIPs</label></div>
        ${subs ? `<div class="chips">${subs.map((x) => `<label class="pill ${cfg.sub.includes(x) ? 'on' : ''}"><input type="checkbox" class="subchk" value="${x}" ${cfg.sub.includes(x) ? 'checked' : ''}>${x}</label>`).join('')}</div>` : ''}
        ${(() => {
          const opts = fundIndexOptions(S.funds, slot), lab = fundIndexLabel(slot);
          if (!opts.length && !cfg.index) return slot === 'index' || slot === 'etf' ? '' : `<p class="note" style="margin:10px 0 0">${lab} filter: load your Tickertape mutual fund export (with its Benchmark column) on the <a href="#/data">Data</a> page.</p>`;
          return `<div style="margin-top:10px"><label class="f">${lab}</label><select class="input" id="idxsel"><option value="">${slot === 'index' || slot === 'etf' ? 'Any index' : 'Any benchmark'}</option>${opts.map(([k, n]) => `<option value="${esc(k)}" ${cfg.index === k ? 'selected' : ''}>${esc(k)} (${n})</option>`).join('')}${cfg.index && !opts.some(([k]) => k === cfg.index) ? `<option value="${esc(cfg.index)}" selected>${esc(cfg.index)} (none now)</option>` : ''}</select>
            ${slot === 'index' || slot === 'etf' ? '<p class="note" style="margin:4px 0 0">Picking one index overrides the groups above.</p>' : `<p class="note" style="margin:4px 0 0">From your Tickertape upload; funds it didn't match have no benchmark and are left out when you pick one.</p>`}</div>`;
        })()}
      </div>
      <div class="crit-group">Scoring on</div>
      <div id="mpick"></div>
      ${ttKeys.length ? '' : `<p class="note">Load your Tickertape mutual fund export on the <a href="#/data">Data</a> page to rank on any of its columns too.</p>`}
      ${gone.length ? `<p class="note warn" style="margin-top:10px">${gone.length} saved metric${gone.length > 1 ? 's are' : ' is'} not in your current data (${gone.map((k) => esc(k.replace(/^tt:/, ''))).join(', ')}) and left out. <button class="btn small" id="dropgone">Remove</button></p>` : ''}
      <div id="factwrap"></div>`;
    const keepGone = () => cfg.criteria.filter(([k]) => gone.includes(k));
    const picker = metricPicker(panel.querySelector('#mpick'), {
      items,
      selected: cfg.criteria.filter(([k]) => metricOf(k)).map(([k, w, d]) => ({ key: k, w, d: d || metricOf(k).dir })),
      dirOf: (k) => metricOf(k).dir,
      cover,
      onChange: (sel) => { cfg.criteria = [...sel.map(({ key, w, d }) => (d !== metricOf(key).dir ? [key, w, d] : [key, w])), ...keepGone()]; drawTable(true); upd(); },
    });
    const upd = () => {
      const rb = panel.querySelector('#freset');
      rb.style.display = dirty() ? '' : 'none';
      rb.textContent = '↺ Reset'; rb.title = `Back to ${filterName(S, scope, viewIdFor(S, scope))}'s settings`;
      // only redraw when the state shown changes, so a click isn't lost to a redraw mid-click
      const bar = filterBarHTML(S, scope, dirty()), acts = filterActionsHTML(S, scope, dirty());
      if (panel.dataset.fstate === bar + acts) return;
      panel.dataset.fstate = bar + acts;
      panel.querySelector('#fbarwrap').innerHTML = bar;
      panel.querySelector('#factwrap').innerHTML = acts;
      wireFilterBar(panel, S, { scope, saveSettings, cfg: () => JSON.parse(JSON.stringify(cfg)), dirty, rerender: () => renderFunds(main), pageLabel: `${SLOTS[slot].label} funds` });
    };
    panel.querySelector('#freset').onclick = () => renderFunds(main);
    upd();
    document.getElementById('clearfilters').onclick = () => { cfg.minAge = 0; cfg.hideClosed = false; cfg.index = ''; if (subs) cfg.sub = [...subs]; drawCriteria(); drawTable(true); upd(); };
    const filters = () => {
      cfg.minAge = Number(document.getElementById('minage').value) || 0;
      cfg.hideClosed = document.getElementById('hideclosed').checked;
      if (subs) cfg.sub = [...panel.querySelectorAll('.subchk:checked')].map((c) => c.value);
      const ix = document.getElementById('idxsel'); if (ix) cfg.index = ix.value;
      panel.querySelectorAll('.pill').forEach((l) => l.classList.toggle('on', l.querySelector('input').checked));
      picker.refresh(); drawTable(true); upd();
    };
    panel.querySelectorAll('#minage, #hideclosed, .subchk, #idxsel').forEach((i) => (i.onchange = filters));
    document.getElementById('dropgone')?.addEventListener('click', () => { cfg.criteria = cfg.criteria.filter(([k]) => !gone.includes(k)); drawCriteria(); drawTable(true); });
  }

  function drawTable(fromCriteria) {
    const rows = fromCriteria ? rankFunds(eligibleFunds(slot, cfg), cfg.criteria, TT_METRICS) : ranked;
    // say why the rest of the section isn't listed
    const all = S.funds.filter((f) => f.slot === slot), why = [];
    const nEx = all.filter(isExcluded).length, rest = all.filter((f) => !isExcluded(f));
    const nYoung = rest.filter((f) => (f.ageYears ?? 0) < cfg.minAge).length;
    const nSub = rest.filter((f) => (f.ageYears ?? 0) >= cfg.minAge && !fundSubOk(f, cfg)).length;
    const nIdx = rest.filter((f) => (f.ageYears ?? 0) >= cfg.minAge && fundSubOk(f, cfg) && !fundInIndex(f, cfg.index)).length;
    const nClosed = all.length - nEx - nYoung - nSub - nIdx - rows.length;
    if (nYoung) why.push(`${nYoung} younger than ${cfg.minAge} year${cfg.minAge === 1 ? '' : 's'}`);
    if (nSub) why.push(`${nSub} outside ${cfg.sub.join(' / ')}`);
    if (nIdx) why.push(`${nIdx} ${slot === 'index' || slot === 'etf' ? 'tracking another index' : `without ${cfg.index} as benchmark`}`);
    if (nClosed > 0) why.push(`${nClosed} closed to new money`);
    if (nEx) why.push(`${nEx} from AMCs you excluded`);
    document.getElementById('fcount').innerHTML = `${rows.length} of ${all.length} funds ranked${why.length ? ` · not shown: ${why.join(', ')}${nYoung || nSub || nIdx || nClosed > 0 ? ' (change the filters, or Clear filters, to include them)' : ''}` : ''}`;
    const q = fundSearch.toLowerCase();
    let list = rows.filter((f) => !q || f.name.toLowerCase().includes(q) || f.amc.toLowerCase().includes(q));
    if (fundSort.key !== 'rank') list = [...list].sort((a, b) => ((a[fundSort.key] ?? -Infinity) > (b[fundSort.key] ?? -Infinity) ? 1 : -1) * fundSort.dir);
    else if (fundSort.dir < 0) list = [...list].reverse();
    // In score order, your pick sits at the top, then the ranked list (it's shown even when this filter leaves it out)
    const pickCode = chosen.fund?.code;
    if (pickCode && fundSort.key === 'rank' && fundSort.dir > 0 && !q) {
      const i = list.findIndex((f) => f.code === pickCode);
      const pickRow = i >= 0 ? list[i] : { ...S.funds.find((f) => f.code === pickCode), rank: null, score: null, outside: true };
      if (pickRow.code) list = [pickRow, ...list.filter((f) => f.code !== pickCode)];
    }
    const cols = [
      ['rank', '#', 'r'], ['name', 'Fund', ''], ['score', 'Score', 'r'],
      ...(['gold', 'index', 'etf'].includes(slot) ? [['trackingError', 'Track. err %', 'r']] : []),
      ['ret1y', '1Y %', 'r'], ['cagr3', '3Y %', 'r'], ['cagr5', '5Y %', 'r'], ['cagr10', '10Y %', 'r'], ['rolling3Avg', '3Y roll %', 'r'],
      ['sharpe', 'Sharpe', 'r'], ['sortino', 'Sortino', 'r'], ['maxDrawdown', 'Max DD %', 'r'], ['volatility', 'Vol %', 'r'],
      ['expenseRatio', 'Exp %', 'r'], ['aum', 'AUM ₹Cr', 'r'], ['ageYears', 'Age', 'r'], ['nav', 'NAV', 'r'],
      ...cfg.criteria.filter(([k]) => TT_METRICS[k]).map(([k]) => [k, TT_METRICS[k].label, 'r']),
    ];
    const cell = (f, k) => {
      if (k === 'rank') return `<span class="rank">${f.rank ?? '–'}</span>`;
      if (k === 'name') return `${esc(f.name)}${f.code === chosen.fund?.code ? ` <span class="badge good">your pick</span>${f.outside ? ' <span class="badge">not in this filter</span>' : ''}` : ''}${/closed|paused|suspend/i.test(f.facts?.status || '') ? ' <span class="badge bad">closed</span>' : ''}<span class="a">${esc(f.amc)}${f.index ? ` · tracks ${esc(f.index)}` : ''}</span>`;
      if (k === 'score') return f.score === null ? '–' : `${num(f.score, 1)}<span class="score-bar"><i style="width:${f.score}%"></i></span>${f.coverage < 0.75 ? ` <span class="badge" title="Has ${Math.round(f.coverage * 100)}% of the criteria data">${Math.round(f.coverage * 100)}%</span>` : ''}`;
      if (k === 'aum') return f[k] === null ? '–' : num(f[k], 0);
      if (k === 'ageYears') return num(f[k], 1);
      if (k === 'nav') return num(f[k], 2);
      return num(f[k], k === 'sharpe' || k === 'sortino' ? 2 : 2);
    };
    const t = document.getElementById('ftable');
    const sortEl = document.getElementById('fsort');
    if (fundSort.key === 'rank' && fundSort.dir > 0) sortEl.innerHTML = '';
    else {
      sortEl.innerHTML = `Sorted by <b>${esc(fundSort.key === 'rank' ? 'rank' : (cols.find(([k]) => k === fundSort.key) || [, fundSort.key])[1])}</b> ${fundSort.dir > 0 ? '▲' : '▼'} <button class="btn small" id="fsortreset">Sort by score</button>`;
      sortEl.querySelector('#fsortreset').onclick = () => { fundSort = { key: 'rank', dir: 1 }; drawTable(true); };
    }
    t.innerHTML = `<thead><tr>${cols.map(([k, l, c]) => `<th class="sortable ${c}" data-k="${k}">${l}${fundSort.key === k ? (fundSort.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('')}<th></th></tr></thead>
      <tbody>${list.map((f, i) => `<tr class="${f.rank === 1 ? 'top' : ''} ${f.code === chosen.fund?.code ? 'chosen' : ''} ${i === 0 && f.code === pickCode && list[1] && fundSort.key === 'rank' && fundSort.dir > 0 && !q ? 'pickrow' : ''}" data-code="${f.code}">
        ${cols.map(([k, , c]) => `<td class="${c} ${k === 'name' ? 'nm' : ''}">${cell(f, k)}</td>`).join('')}
        <td><button class="btn small" data-pick="${f.code}">${f.code === S.settings.picks?.[slot] ? 'Pinned' : 'Use'}</button></td></tr>`).join('') || `<tr><td colspan="${cols.length + 1}" class="muted">No funds match.</td></tr>`}</tbody>`;
    t.querySelectorAll('th.sortable').forEach((th) => (th.onclick = () => {
      const k = th.dataset.k;
      fundSort = fundSort.key === k ? { key: k, dir: -fundSort.dir } : { key: k, dir: k === 'rank' || k === 'name' || metricOf(k)?.dir === 'asc' ? 1 : -1 };
      drawTable(fromCriteria);
    }));
    t.querySelectorAll('[data-pick]').forEach((b) => (b.onclick = async (e) => {
      e.stopPropagation();
      await saveSettings({ picks: { ...S.settings.picks, [slot]: b.dataset.pick } }, 'Pinned as your fund for this slot');
      renderFunds(main);
    }));
    t.querySelectorAll('tbody tr[data-code]').forEach((tr) => (tr.onclick = () => fundDetail(tr.dataset.code, main)));
  }
}

function fundDetail(code, main) {
  const f = S.funds.find((x) => x.code === code);
  if (!f) return;
  const SRC = { seed: 'researched', tickertape: 'Tickertape', manual: 'edited' };
  const src = (k) => f.facts?.sources?.[k] ? ` <span class="badge">${SRC[f.facts.sources[k]] || f.facts.sources[k]}</span>` : '';
  const m = (label, v) => `<div>${label}</div><div>${v}</div>`;
  const extra = Object.entries(f.facts || {}).filter(([k]) => !['sources', ...FACT_KEYS, 'exitLoadText', 'status', 'notes', 'asOf', 'src'].includes(k));
  openModal(`
    <h3>${esc(f.name)}</h3><p class="note">${esc(f.amc)} · ${esc(f.category)} · AMFI code ${esc(f.code)}</p>
    <div class="grid2">
      <div class="kv">
        ${m('NAV', `${num(f.nav, 4)} <span class="muted">(${esc(f.navDate)})</span>`)}
        ${m('Since inception', `${esc(f.inception || '')} (${num(f.ageYears, 1)} y)`)}
        ${m('Return 3M / 6M / 1Y', `${pct(f.ret3m)} / ${pct(f.ret6m)} / ${pct(f.ret1y)}`)}
        ${m('CAGR 3Y / 5Y / 10Y', `${pct(f.cagr3)} / ${pct(f.cagr5)} / ${pct(f.cagr10)}`)}
        ${m('3Y rolling avg / worst', `${pct(f.rolling3Avg)} / ${pct(f.rolling3Min)}`)}
        ${m('Sharpe / Sortino (3Y)', `${num(f.sharpe, 2)} / ${num(f.sortino, 2)}`)}
        ${m('Volatility (3Y)', pct(f.volatility))}
        ${m('Max drawdown 5Y / all', `${pct(f.maxDrawdown)} / ${pct(f.maxDrawdownAll)}`)}
        ${m('Below all-time high', pct(f.fromAth))}
        ${f.trackingError !== undefined ? m('Tracking error (1Y)', pct(f.trackingError, 3)) : ''}
      </div>
      <div class="kv">
        ${m('Expense ratio' + src('expenseRatio'), pct(f.expenseRatio))}
        ${m('AUM' + src('aum'), f.aum ? `₹${num(f.aum, 0)} Cr` : '–')}
        ${m('Exit load' + src('exitLoad'), f.facts?.exitLoadText ? esc(f.facts.exitLoadText) : pct(f.exitLoad))}
        ${m('Subscription', esc(f.facts?.status || 'not recorded'))}
        ${m('Facts as of', esc(f.facts?.asOf || '–'))}
        ${extra.map(([k, v]) => m(esc(k), esc(typeof v === 'number' ? num(v, 2) : v))).join('')}
      </div>
    </div>
    ${f.tt ? `<details style="margin-top:16px"><summary style="cursor:pointer;font-weight:600">All Tickertape data for this fund (${Object.keys(f.tt).filter((k) => k !== '__key').length} fields)</summary>
      <div class="kv" style="margin-top:8px;max-height:300px;overflow:auto">${Object.entries(f.tt).filter(([k]) => k !== '__key').map(([k, v]) => m(esc(k), v === null || v === undefined || v === '' ? '–' : esc(typeof v === 'number' ? num(v, 2) : v))).join('')}</div></details>` : ''}
    ${S.me.role === 'admin' ? `<h3 style="margin-top:20px">Edit fund facts</h3><p class="note">Your values override the researched and Tickertape values.</p>
    <form id="factform" class="grid2" style="gap:10px">
      <div><label class="f">Expense ratio %</label><input class="input num" name="expenseRatio" type="number" step="0.01" value="${f.facts?.sources?.expenseRatio === 'manual' ? f.expenseRatio : ''}"></div>
      <div><label class="f">AUM (₹ Cr)</label><input class="input num" name="aum" type="number" step="1" value="${f.facts?.sources?.aum === 'manual' ? f.aum : ''}"></div>
      <div><label class="f">Exit load %</label><input class="input num" name="exitLoad" type="number" step="0.01" value="${f.facts?.sources?.exitLoad === 'manual' ? f.exitLoad : ''}"></div>
      <div><label class="f">Exit load details</label><input class="input" name="exitLoadText" value="${f.facts?.sources?.exitLoadText === 'manual' ? esc(f.facts.exitLoadText) : ''}"></div>
      <div><label class="f">Subscription status</label><select class="input" name="status"><option value="">Not recorded</option>${['open', 'capped', 'closed'].map((o) => `<option ${f.facts?.status === o && f.facts.sources.status === 'manual' ? 'selected' : ''}>${o}</option>`).join('')}</select></div>
      <div><label class="f">Notes</label><input class="input" name="notes" value="${f.facts?.sources?.notes === 'manual' ? esc(f.facts.notes) : ''}"></div>
    </form>` : ''}
    <div class="row" style="margin-top:18px;justify-content:flex-end">${S.me.role === 'admin' ? '<button class="btn primary" id="savefacts">Save facts</button>' : ''}<button class="btn" data-close>Close</button></div>`,
  (root, close) => {
    root.querySelector('#savefacts')?.addEventListener('click', async () => {
      const data = Object.fromEntries(new FormData(root.querySelector('#factform')).entries());
      try {
        await api('PUT', `/api/facts/${encodeURIComponent(code)}`, data);
        const f2 = await api('GET', '/api/funds');
        S.funds = f2.funds.map(flattenFacts);
        await attachTickertape();
        close(); toast('Fund facts saved'); renderFunds(main);
      } catch (e) { toast(e.message); }
    });
  });
}

// ---------------------------------------------------------------- PORTFOLIO
let portfolioMember = null;
// CAGR for money put in on different dates: (value ÷ paid) ^ (1 ÷ years) − 1, where years is the
// amount-weighted average time each rupee has been invested. Not shown under 3 months, where annualising misleads.
function cagrOf(txs, value) {
  const paid = txs.reduce((a, t) => a + t.amount, 0);
  if (!paid || !txs.length || value <= 0) return { cagr: null, years: 0 };
  const now = Date.parse(today());
  const years = txs.reduce((a, t) => a + t.amount * (now - Date.parse(t.tradeDate)) / (365.25 * 864e5), 0) / paid;
  return { cagr: years >= 0.25 ? ((value / paid) ** (1 / years) - 1) * 100 : null, years };
}
const yrs = (y) => (y >= 1 ? `${num(y, 1)} yr${y >= 1.05 ? 's' : ''}` : `${Math.round(y * 12)} mo`);

async function renderPortfolio(main) {
  main.innerHTML = '<div class="boot" style="height:200px">Loading portfolio…</div>';
  const hh = await api('GET', '/api/household');
  const viewable = hh.members.filter((m) => m.status === 'active' && (m.id === S.me.id || m.shareDashboard));
  const combined = portfolioMember === 'household' && viewable.length > 1;
  const hidden = hh.members.filter((m) => m.status === 'active' && !viewable.includes(m));
  if (!combined && (!portfolioMember || !viewable.some((m) => m.id === portfolioMember))) portfolioMember = S.me.id;
  let data, people = [];
  try {
    if (combined) {
      people = await Promise.all(viewable.map((m) => api('GET', `/api/members/${m.id}/portfolio`)));
      // Household targets: each member's allocation weighted by their monthly amount
      const total = people.reduce((a, p) => a + (p.settings.monthlyTotal || 0), 0);
      const alloc = {};
      for (const k of Object.keys(SLOTS)) alloc[k] = total ? Math.round(people.reduce((a, p) => a + (p.settings.monthlyTotal || 0) * (p.settings.alloc[k] || 0), 0) / total * 10) / 10 : 0;
      data = {
        member: { name: 'Household' },
        settings: { monthlyTotal: total, alloc, usSlot: people.some((p) => p.settings.usSlot), usdInr: people.find((p) => p.settings.usdInr)?.settings.usdInr },
        transactions: people.flatMap((p) => p.transactions.map((t) => ({ ...t, who: p.member.name }))),
        signals: people.flatMap((p) => (p.signals || []).map((s) => ({ ...s, who: p.member.name }))),
      };
    } else data = await api('GET', `/api/members/${portfolioMember}/portfolio`);
  } catch (e) { main.innerHTML = `<div class="card">${esc(e.message)}</div>`; return; }
  const tx = data.transactions, set = data.settings;
  let usPrice = () => null;
  if (tx.some((t) => t.slot === 'usstocks')) { try { usPrice = usPriceLookup(await loadDataset('us')); } catch { /* valued at cost */ } }
  const rate = set.usdInr || S.settings.usdInr;
  // Chartink trades: open ones count as holdings (at the latest Indian stock price); sold ones add their booked profit
  const sigs = data.signals || [];
  let inPrice = (sym) => S.stockPrices?.prices?.[sym] ?? S.nifty.find((n) => n.symbol === sym)?.ltp ?? null;
  if (sigs.some((x) => x.status === 'bought' && !S.stockPrices?.prices?.[x.symbol])) {
    try {
      const ds = await loadDataset('in'), tc = ds.keys?.ticker, pc = ds.keys?.price;
      if (tc && pc) { const m = new Map(ds.objects.map((o) => [normSym(o[tc]), o[pc]])), base = inPrice; inPrice = (sym) => base(sym) ?? m.get(normSym(sym)) ?? null; }
    } catch { /* Nifty 50 prices only; others at cost */ }
  }
  const ckTx = sigs.filter((x) => x.status === 'bought').map((x) => ({ slot: 'chartink', assetId: `ck:${x.symbol}`, assetName: x.symbol, tradeDate: x.buyDate, month: x.buyDate.slice(0, 7), units: x.qty, price: x.buyPrice, amount: x.qty * x.buyPrice, who: x.who, scan: x.scan }));
  const ckSold = sigs.filter((x) => x.status === 'sold' && x.sellPrice);
  const soldProfit = (x) => x.qty * (x.sellPrice - x.buyPrice) - (x.charge || 0);
  const booked = ckSold.reduce((a, x) => a + soldProfit(x), 0);
  const allTx = [...tx, ...ckTx];
  const priceOf = (h) => {
    const id = h.assetId ?? h.id;
    if (h.slot === 'chartink') return inPrice(id.slice(3));
    if (h.slot === 'nifty50') return S.nifty.find((n) => n.symbol === id)?.ltp ?? null;
    if (h.slot === 'usstocks') { const p = usPrice(id); return p && rate ? p * rate : null; }
    return S.funds.find((f) => f.code === id)?.nav ?? null;
  };
  const hold = new Map();
  for (const t of allTx) {
    const h = hold.get(t.assetId) || { slot: t.slot, id: t.assetId, name: t.assetName, units: 0, invested: 0, first: t.tradeDate };
    h.units += t.units; h.invested += t.amount; hold.set(t.assetId, h);
  }
  // When each price is from: fund NAV date, NSE close date, or the upload
  const asOfOf = (h) => {
    const id = h.id;
    if (h.slot === 'chartink' || h.slot === 'nifty50') { const sym = h.slot === 'chartink' ? id.slice(3) : id; return S.stockPrices?.prices?.[sym] ? `NSE close ${S.stockPrices.asOf}` : 'your last upload'; }
    if (h.slot === 'usstocks') return 'last Tickertape upload';
    const f = S.funds.find((x) => x.code === id); return f?.navDate ? `NAV ${f.navDate}` : '';
  };
  const holdings = [...hold.values()].map((h) => { const p = priceOf(h); return { ...h, price: p, value: p !== null ? h.units * p : h.invested, priced: p !== null, asOf: p !== null ? asOfOf(h) : '' }; });
  const invested = holdings.reduce((a, h) => a + h.invested, 0);
  const value = holdings.reduce((a, h) => a + h.value, 0);
  const openGain = value - invested, gain = openGain + booked;
  const flows = [...allTx.map((t) => ({ date: t.tradeDate, amount: -t.amount })),
    ...ckSold.flatMap((x) => [{ date: x.buyDate, amount: -x.qty * x.buyPrice }, { date: x.sellDate, amount: x.qty * x.sellPrice - (x.charge || 0) }])].sort((a, b) => a.date.localeCompare(b.date));
  if (flows.length) flows.push({ date: today(), amount: value });
  const irr = xirr(flows);
  const cg = cagrOf(allTx, value);
  for (const h of holdings) Object.assign(h, cagrOf(allTx.filter((t) => t.assetId === h.id), h.value));
  const planHold = holdings.filter((h) => h.slot !== 'chartink'), planValue = planHold.reduce((a, h) => a + h.value, 0);
  const ckHold = holdings.filter((h) => h.slot === 'chartink');
  const bySlot = Object.keys(SLOTS).filter((k) => k !== 'usstocks' || set.usSlot || holdings.some((h) => h.slot === k)).map((k) => {
    const v = planHold.filter((h) => h.slot === k).reduce((a, h) => a + h.value, 0);
    return { k, v, actual: planValue ? v / planValue * 100 : 0, target: set.alloc[k] || 0 };
  });
  const months = {};
  for (const t of tx) months[t.month] = (months[t.month] || 0) + t.amount;

  main.innerHTML = `
    <div class="page-head"><div><h2>${combined ? `${esc(S.me.householdName)} household portfolio` : portfolioMember === S.me.id ? `${mine()} portfolio` : `${esc(possessive(data.member.name))} portfolio`}</h2><p>${combined ? `Household total for ${viewable.map((m) => (m.id === S.me.id ? 'you' : esc(m.name))).join(', ')}` : portfolioMember === S.me.id ? 'Your holdings' : esc(data.member.name) + "'s holdings"}, valued at the latest NAVs and prices.</p></div><div class="grow"></div>
      ${viewable.length > 1 ? `<div><label class="f">Showing</label><select class="input" id="pmem">${viewable.map((m) => `<option value="${m.id}" ${m.id === portfolioMember ? 'selected' : ''}>${m.id === S.me.id ? 'Me' : esc(m.name)}</option>`).join('')}<option value="household" ${combined ? 'selected' : ''}>Household (everyone shown here)</option></select></div>` : ''}
      <button class="btn" id="pexport" style="flex:0 0 auto;align-self:flex-end">Export…</button></div>
    ${combined && hidden.length ? `<p class="note">Not included because they keep their portfolio private: ${hidden.map((m) => esc(m.name)).join(', ')}.</p>` : ''}
    <div class="stats">
      <div class="stat"><div class="k">Invested</div><div class="v">${inr(invested)}</div><div class="d">${tx.length} purchases${ckTx.length ? ` + ${ckTx.length} Chartink` : ''}</div></div>
      <div class="stat"><div class="k">Current value</div><div class="v">${inr(value)}</div>${ckHold.length ? `<div class="d">incl. ${inr(ckHold.reduce((a, h) => a + h.value, 0))} Chartink</div>` : ''}</div>
      <div class="stat"><div class="k">Gain</div><div class="v ${signCls(gain)}">${inr(gain)}</div><div class="d ${signCls(gain)}">${ckSold.length ? `incl. ${inr(booked)} booked from Chartink sales` : invested ? pct(gain / invested * 100) : '–'}</div></div>
      <div class="stat"><div class="k">XIRR</div><div class="v ${signCls(irr)}">${irr === null ? '–' : pct(irr, 1)}</div><div class="d">Annualised, money-weighted</div></div>
      <div class="stat"><div class="k">CAGR</div><div class="v ${signCls(cg.cagr)}">${cg.cagr === null ? '–' : pct(cg.cagr, 1)}</div><div class="d">${cg.cagr === null && tx.length ? 'under 3 months invested' : `money held ${yrs(cg.years)} on average`}</div></div>
    </div>
    <div class="grid2">
      <div class="card"><h3>Allocation</h3><p class="sub">Bar = current share of value; black line = target from Setup.${ckHold.length ? ' Chartink trades aren\'t part of the plan, so they\'re left out here.' : ''}</p>
        ${bySlot.map((b) => `<div class="alloc-row"><div>${SLOTS[b.k].short}</div><div class="bars"><div class="actual" style="width:${Math.min(100, b.actual)}%"></div><div class="target" style="left:${b.target}%"></div></div><div class="r" style="font-family:var(--mono);text-align:right">${pct(b.actual, 1)} <span class="muted">/ ${b.target}%</span></div></div>`).join('')}
      </div>
      <div class="card"><h3>Invested by month</h3>
        <div class="tablewrap" style="max-height:300px"><table class="t"><thead><tr><th>Month</th><th class="r">Invested</th><th class="r">vs plan</th></tr></thead>
        <tbody>${Object.entries(months).sort((a, b) => b[0].localeCompare(a[0])).map(([m, a]) => `<tr><td>${esc(monthLabel(m))}</td><td class="r">${inr(a)}</td><td class="r">${set.monthlyTotal ? pct(a / set.monthlyTotal * 100, 0) : '–'}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">No purchases yet.</td></tr>'}</tbody></table></div>
      </div>
    </div>
    ${combined ? `<div class="card"><h3>By member</h3><div class="tablewrap"><table class="t"><thead><tr><th>Member</th><th class="r">Monthly plan</th><th class="r">Invested</th><th class="r">Value</th><th class="r">Gain</th><th class="r">Share of household</th></tr></thead>
      <tbody>${people.map((p) => { const hs = holdings.map((h) => { const mine = allTx.filter((t) => t.who === p.member.name && t.assetId === h.id); const u = mine.reduce((a, t) => a + t.units, 0), inv = mine.reduce((a, t) => a + t.amount, 0); return { inv, val: h.priced ? u * h.price : inv }; }); const inv = hs.reduce((a, x) => a + x.inv, 0), val = hs.reduce((a, x) => a + x.val, 0); return `<tr><td>${p.member.id === S.me.id ? 'Me' : esc(p.member.name)}</td><td class="r">${inr(p.settings.monthlyTotal)}</td><td class="r">${inr(inv)}</td><td class="r">${inr(val)}</td><td class="r ${signCls(val - inv)}">${inr(val - inv)}</td><td class="r">${value ? pct(val / value * 100, 1) : '–'}</td></tr>`; }).join('')}</tbody></table></div>
      <p class="note">Pick a member under "Showing" to see their own allocation and holdings.</p></div>` : ''}
    <div class="card"><h3>Holdings</h3>
      <div class="tablewrap"><table class="t"><thead><tr><th>Slot</th><th>Holding</th><th class="r">Units</th><th class="r">Avg price paid</th><th class="r">Invested</th><th class="r">Latest price</th><th class="r">Value</th><th class="r">Gain</th><th class="r">Gain %</th><th class="r" title="Yearly growth rate, over the average time your money has been in it">CAGR</th></tr></thead>
      <tbody>${holdings.sort((a, b) => b.value - a.value).map((h) => `<tr><td>${SLOTS[h.slot]?.short || (h.slot === 'chartink' ? 'Chartink' : h.slot)}</td><td class="nm">${esc(h.name)}</td><td class="r">${num(h.units, 4)}</td><td class="r">${num(h.invested / h.units, 2)}</td><td class="r">${inr(h.invested)}</td><td class="r" data-sort="${h.priced ? h.price : ''}">${h.priced ? `${num(h.price, 2)}${h.asOf ? `<span class="asof">${esc(h.asOf)}</span>` : ''}` : '<span class="warn" title="No current price; valued at cost">–</span>'}</td><td class="r">${inr(h.value)}</td><td class="r ${signCls(h.value - h.invested)}">${inr(h.value - h.invested)}</td><td class="r ${signCls(h.value - h.invested)}">${pct((h.value - h.invested) / h.invested * 100)}</td><td class="r ${signCls(h.cagr)}" title="${h.cagr === null ? 'Under 3 months invested' : `Money held ${yrs(h.years)} on average`}">${h.cagr === null ? '–' : pct(h.cagr, 1)}</td></tr>`).join('') || '<tr><td colspan="10" class="muted">Record purchases on the Monthly plan page to see them here.</td></tr>'}</tbody>
      ${holdings.length ? `<tfoot><tr><td colspan="4">Total</td><td class="r">${inr(invested)}</td><td></td><td class="r">${inr(value)}</td><td class="r ${signCls(openGain)}">${inr(openGain)}</td><td class="r ${signCls(openGain)}">${invested ? pct(openGain / invested * 100) : '–'}</td><td class="r ${signCls(cg.cagr)}">${cg.cagr === null ? '–' : pct(cg.cagr, 1)}</td></tr></tfoot>` : ''}</table></div>
      <p class="note">What you paid is always the units and price you entered; new prices never change it. Gains are estimated at the latest prices, refreshed twice a day: mutual funds, ETFs and gold at the latest NAV from AMFI; Nifty 50 stocks and Chartink trades at NSE's latest closing price${S.stockPrices?.asOf ? ` (${esc(S.stockPrices.asOf)})` : ''}, or your latest Indian stocks upload if NSE's isn't available; US stocks at the last Tickertape price × your rupee–dollar rate. The date under each price says which.</p></div>
    ${ckTx.length || ckSold.length ? `<div class="card"><h3>Chartink trades</h3><p class="sub">From <a href="#/signals">Chartink signals</a>; record buys and sales there. Counted in the figures at the top.</p>
      <div class="stats" style="margin:0">
        <div class="stat"><div class="k">Held now</div><div class="v">${inr(ckHold.reduce((a, h) => a + h.value, 0))}</div><div class="d">${ckTx.length} purchase${ckTx.length === 1 ? '' : 's'}, ${inr(ckTx.reduce((a, t) => a + t.amount, 0))} paid</div></div>
        <div class="stat"><div class="k">Gain on held</div><div class="v ${signCls(ckHold.reduce((a, h) => a + h.value - h.invested, 0))}">${inr(ckHold.reduce((a, h) => a + h.value - h.invested, 0))}</div><div class="d">at the latest prices</div></div>
        <div class="stat"><div class="k">Booked from sales</div><div class="v ${signCls(booked)}">${inr(booked)}</div><div class="d">${ckSold.length} sale${ckSold.length === 1 ? '' : 's'}, after charges</div></div>
      </div></div>` : ''}
    ${tx.length ? purchasesCard(tx, !combined && portfolioMember === S.me.id, combined) : ''}`;
  document.getElementById('pmem')?.addEventListener('change', (e) => { portfolioMember = e.target.value; renderPortfolio(main); });
  wirePurchases(main, tx, () => renderPortfolio(main));
  wirePortfolioBreakdowns(main, { tx: allTx, holdings, invested, value, gain, openGain, booked, ckSold, soldProfit, irr, cg, combined });
  document.getElementById('pexport').onclick = () => exportModal(viewable, combined ? 'household' : portfolioMember);
}

// Breakdowns behind the four portfolio figures: by section, by member (household view) and by holding
function wirePortfolioBreakdowns(main, { tx, holdings, invested, value, gain, openGain, booked, ckSold, soldProfit, irr, cg, combined }) {
  const price = new Map(holdings.map((h) => [h.id, h]));
  const valueOf = (t) => { const h = price.get(t.assetId); return h?.priced ? t.units * h.price : t.amount; };
  const group = (keyOf) => {
    const g = new Map();
    for (const t of tx) {
      const k = keyOf(t), x = g.get(k) || { k, inv: 0, val: 0, n: 0, flows: [] };
      x.inv += t.amount; x.val += valueOf(t); x.n++; x.flows.push({ date: t.tradeDate, amount: -t.amount }); (x.tx ||= []).push(t); g.set(k, x);
    }
    return [...g.values()].map((x) => ({ ...x, gain: x.val - x.inv, irr: xirr([...x.flows.sort((a, b) => a.date.localeCompare(b.date)), { date: today(), amount: x.val }]), ...cagrOf(x.tx, x.val) }));
  };
  const slotName = (k) => SLOTS[k]?.label || (k === 'chartink' ? 'Chartink trades' : k);
  const bySlot = group((t) => t.slot).sort((a, b) => b.val - a.val);
  const byWho = combined ? group((t) => t.who).sort((a, b) => b.val - a.val) : null;
  const share = (x, total) => ({ html: total ? pct(x / total * 100, 1) : '–', sort: total ? x / total : 0 });
  const money = (x) => ({ html: inr(x), sort: x });
  const signed = (x) => ({ html: `<span class="${signCls(x)}">${inr(x)}</span>`, sort: x });
  const pctOf = (g, inv) => ({ html: `<span class="${signCls(g)}">${inv ? pct(g / inv * 100) : '–'}</span>`, sort: inv ? g / inv : 0 });
  const irrCell = (r) => ({ html: r === null ? '–' : `<span class="${signCls(r)}">${pct(r, 1)}</span>`, sort: r ?? '' });
  const stats = main.querySelectorAll('.stats .stat');
  const who = (label, rows) => rows && { title: 'By member', head: [['Member'], ...label], rows };
  breakdownOn(stats[0], () => breakdownModal('Invested', `${inr(invested)} paid in ${tx.length} purchase${tx.length === 1 ? '' : 's'}, at the prices you entered.`, [
    { title: 'By section', head: [['Section'], ['Invested', 1], ['Share', 1], ['Purchases', 1]], rows: bySlot.map((x) => [esc(slotName(x.k)), money(x.inv), share(x.inv, invested), x.n]), foot: ['Total', inr(invested), '100%', tx.length] },
    who([['Invested', 1], ['Share', 1], ['Purchases', 1]], byWho?.map((x) => [esc(x.k), money(x.inv), share(x.inv, invested), x.n])),
    { title: 'By year', head: [['Year'], ['Invested', 1], ['Purchases', 1]], rows: Object.entries(tx.reduce((a, t) => { const y = t.tradeDate.slice(0, 4); a[y] = a[y] || [0, 0]; a[y][0] += t.amount; a[y][1]++; return a; }, {})).sort((a, b) => b[0].localeCompare(a[0])).map(([y, [v, n]]) => [y, money(v), n]) },
  ]));
  breakdownOn(stats[1], () => breakdownModal('Current value', `${inr(value)} at the latest NAVs and prices. Holdings with no current price are counted at what you paid.`, [
    { title: 'By section', head: [['Section'], ['Value', 1], ['Share', 1], ['Holdings', 1]], rows: bySlot.map((x) => [esc(slotName(x.k)), money(x.val), share(x.val, value), holdings.filter((h) => h.slot === x.k).length]), foot: ['Total', inr(value), '100%', holdings.length] },
    who([['Value', 1], ['Share', 1]], byWho?.map((x) => [esc(x.k), money(x.val), share(x.val, value)])),
    { title: 'Biggest holdings', head: [['Holding'], ['Section'], ['Value', 1], ['Share', 1], ['Priced', 1]], rows: [...holdings].sort((a, b) => b.value - a.value).map((h) => [esc(h.name), esc(SLOTS[h.slot]?.short || (h.slot === 'chartink' ? 'Chartink' : h.slot)), money(h.value), share(h.value, value), h.priced ? 'latest price' : '<span class="warn">at cost</span>']) },
  ]));
  const gl = holdings.map((h) => ({ ...h, g: h.value - h.invested }));
  breakdownOn(stats[2], () => breakdownModal('Gain', ckSold.length
    ? `${inr(value)} now − ${inr(invested)} paid = ${inr(openGain)} on what you hold, + ${inr(booked)} booked from Chartink sales = <b class="${signCls(gain)}">${inr(gain)}</b>.`
    : `${inr(value)} now − ${inr(invested)} paid = <b class="${signCls(gain)}">${inr(gain)}</b> (${invested ? pct(gain / invested * 100) : '–'}).`, [
    { title: 'On what you hold, by section', head: [['Section'], ['Invested', 1], ['Value', 1], ['Gain', 1], ['Gain %', 1]], rows: bySlot.map((x) => [esc(slotName(x.k)), money(x.inv), money(x.val), signed(x.gain), pctOf(x.gain, x.inv)]), foot: ['Total', inr(invested), inr(value), `<span class="${signCls(openGain)}">${inr(openGain)}</span>`, invested ? pct(openGain / invested * 100) : '–'] },
    ckSold.length && { title: 'Booked from Chartink sales', head: [['Stock'], ...(combined ? [['Member']] : []), ['Bought'], ['Sold'], ['Invested', 1], ['Charges', 1], ['Profit', 1]], rows: ckSold.map((x) => [`<b>${esc(x.symbol)}</b>`, ...(combined ? [esc(x.who)] : []), esc(x.buyDate), esc(x.sellDate), money(x.qty * x.buyPrice), money(x.charge || 0), signed(soldProfit(x))]), foot: ['Total', ...(combined ? [''] : []), '', '', '', '', `<span class="${signCls(booked)}">${inr(booked)}</span>`] },
    who([['Invested', 1], ['Value', 1], ['Gain', 1], ['Gain %', 1]], byWho?.map((x) => [esc(x.k), money(x.inv), money(x.val), signed(x.gain), pctOf(x.gain, x.inv)])),
    { title: 'By holding', note: 'Biggest gains first; click a heading to sort another way.', head: [['Holding'], ['Section'], ['Invested', 1], ['Value', 1], ['Gain', 1], ['Gain %', 1]], rows: gl.sort((a, b) => b.g - a.g).map((h) => [esc(h.name), esc(SLOTS[h.slot]?.short || (h.slot === 'chartink' ? 'Chartink' : h.slot)), money(h.invested), money(h.value), signed(h.g), pctOf(h.g, h.invested)]) },
  ]));
  const first = tx.map((t) => t.tradeDate).sort()[0];
  breakdownOn(stats[3], () => breakdownModal('XIRR', `The yearly return that turns every purchase (on its own date) into today's value of ${inr(value)}${ckSold.length ? ', counting what Chartink sales paid back on their sale dates' : ''}. It allows for when the money went in, unlike Gain %. ${first ? `First purchase ${esc(first)}.` : ''} Under a year of history makes it jumpy.`, [
    { title: 'By section', head: [['Section'], ['Invested', 1], ['Value', 1], ['XIRR', 1]], rows: bySlot.map((x) => [esc(slotName(x.k)), money(x.inv), money(x.val), irrCell(x.irr)]), foot: ['Total', inr(invested), inr(value), irr === null ? '–' : pct(irr, 1)] },
    who([['Invested', 1], ['Value', 1], ['XIRR', 1]], byWho?.map((x) => [esc(x.k), money(x.inv), money(x.val), irrCell(x.irr)])),
  ]));
  const yrsCell = (y) => ({ html: yrs(y), sort: y });
  breakdownOn(stats[4], () => breakdownModal('CAGR', `Yearly growth rate: (value ÷ paid) ^ (1 ÷ years) − 1. With purchases on different dates, "years" is the average time each rupee has been invested${cg.years ? ` (${yrs(cg.years)} here)` : ''}. ${inr(value)} from ${inr(invested)} gives ${cg.cagr === null ? '– (under 3 months invested, too short to annualise)' : pct(cg.cagr, 1)}. XIRR does the same job more exactly, using each purchase's own date, so the two usually differ a little.`, [
    { title: 'By section', head: [['Section'], ['Invested', 1], ['Value', 1], ['Avg time held', 1], ['CAGR', 1]], rows: bySlot.map((x) => [esc(slotName(x.k)), money(x.inv), money(x.val), yrsCell(x.years), irrCell(x.cagr)]), foot: ['Total', inr(invested), inr(value), yrs(cg.years), cg.cagr === null ? '–' : pct(cg.cagr, 1)] },
    who([['Invested', 1], ['Value', 1], ['Avg time held', 1], ['CAGR', 1]], byWho?.map((x) => [esc(x.k), money(x.inv), money(x.val), yrsCell(x.years), irrCell(x.cagr)])),
    { title: 'By holding', head: [['Holding'], ['Section'], ['Invested', 1], ['Value', 1], ['Avg time held', 1], ['CAGR', 1]], rows: [...holdings].sort((a, b) => (b.cagr ?? -1e9) - (a.cagr ?? -1e9)).map((h) => [esc(h.name), esc(SLOTS[h.slot]?.short || (h.slot === 'chartink' ? 'Chartink' : h.slot)), money(h.invested), money(h.value), yrsCell(h.years), irrCell(h.cagr)]) },
  ]));
}

// ---------------------------------------------------------------- portfolio export
// One row per purchase (who, when, how much, what it cost, what it's worth now, profit), plus
// holdings and a summary. Purchase prices are as entered; current prices are the latest available.
async function exportRows(viewable, scope) {
  const members = scope === 'household' ? viewable : viewable.filter((m) => m.id === scope);
  const people = await Promise.all(members.map((m) => api('GET', `/api/members/${m.id}/portfolio`).then((d) => ({ ...d, member: { ...d.member, username: m.username } }))));
  let usPrice = () => null;
  if (people.some((p) => p.transactions.some((t) => t.slot === 'usstocks'))) { try { usPrice = usPriceLookup(await loadDataset('us')); } catch { /* valued at cost */ } }
  const niftyAsOf = (S.nifty[0]?.updated_at || '').slice(0, 10);
  const current = (t, rate) => {
    if (t.slot === 'nifty50') { const n = S.nifty.find((x) => x.symbol === t.assetId); return n?.ltp ? { price: n.ltp, asOf: niftyAsOf, source: 'Nifty 50 prices' } : null; }
    if (t.slot === 'usstocks') { const p = usPrice(t.assetId); return p && rate ? { price: p * rate, asOf: '', source: `US stocks upload × ₹${rate}/$` } : null; }
    const f = S.funds.find((x) => x.code === t.assetId);
    return f?.nav ? { price: f.nav, asOf: f.navDate || '', source: 'AMFI NAV' } : null;
  };
  const r2 = (x) => (x === null || x === undefined || !isFinite(x) ? null : Math.round(x * 100) / 100);
  const now = new Date(today());
  const purchases = [];
  for (const p of people) {
    const rate = p.settings.usdInr || S.settings.usdInr;
    for (const t of p.transactions) {
      const c = current(t, rate);
      const value = c ? t.units * c.price : null;
      const profit = value === null ? null : value - t.amount;
      const days = Math.max(0, Math.round((now - new Date(t.tradeDate)) / 86400000));
      purchases.push({
        Member: p.member.name, Username: p.member.username || '', 'Date bought': t.tradeDate, 'Plan month': t.month,
        Section: SLOTS[t.slot]?.label || t.slot, 'Fund / stock': t.slot === 'nifty50' ? (S.nifty.find((x) => x.symbol === t.assetId)?.name || t.assetName) : t.assetName, 'Code / symbol': t.assetId,
        Quantity: t.units, 'Buy price (NAV / per share)': t.price, 'Total buy cost (₹)': r2(t.amount),
        'Current price': c ? r2(c.price * 10000) / 10000 : null, 'Price as of': c?.asOf || '', 'Price source': c ? c.source : 'No current price (valued at cost)',
        'Current value (₹)': r2(value), 'Profit (₹)': r2(profit), 'Profit %': profit === null || !t.amount ? null : r2(profit / t.amount * 100),
        'Days held': days, 'Annualised return %': profit === null || days < 30 || !t.amount ? null : r2((Math.pow(value / t.amount, 365 / days) - 1) * 100),
        Note: t.note || '',
      });
    }
  }
  purchases.sort((a, b) => a.Member.localeCompare(b.Member) || a['Date bought'].localeCompare(b['Date bought']));
  const hold = new Map();
  for (const r of purchases) {
    const k = `${r.Member}|${r['Code / symbol']}`;
    const h = hold.get(k) || { Member: r.Member, Section: r.Section, 'Fund / stock': r['Fund / stock'], 'Code / symbol': r['Code / symbol'], Purchases: 0, 'First bought': r['Date bought'], 'Last bought': r['Date bought'], Quantity: 0, 'Total buy cost (₹)': 0, 'Current price': r['Current price'], 'Current value (₹)': 0, priced: r['Current price'] !== null };
    h.Purchases++; h.Quantity += r.Quantity; h['Total buy cost (₹)'] += r['Total buy cost (₹)']; h['Last bought'] = r['Date bought'];
    h['Current value (₹)'] += r['Current value (₹)'] ?? r['Total buy cost (₹)'];
    hold.set(k, h);
  }
  const holdings = [...hold.values()].map(({ priced, ...h }) => ({
    ...h, Quantity: r2(h.Quantity * 10000) / 10000, 'Avg buy price': r2(h['Total buy cost (₹)'] / h.Quantity), 'Total buy cost (₹)': r2(h['Total buy cost (₹)']),
    'Current value (₹)': r2(h['Current value (₹)']), 'Profit (₹)': priced ? r2(h['Current value (₹)'] - h['Total buy cost (₹)']) : null,
    'Profit %': priced && h['Total buy cost (₹)'] ? r2((h['Current value (₹)'] - h['Total buy cost (₹)']) / h['Total buy cost (₹)'] * 100) : null,
  }));
  const sumUp = (rows, label) => {
    const cost = rows.reduce((a, r) => a + r['Total buy cost (₹)'], 0), val = rows.reduce((a, r) => a + (r['Current value (₹)'] ?? r['Total buy cost (₹)']), 0);
    const flows = rows.map((r) => ({ date: r['Date bought'], amount: -r['Total buy cost (₹)'] })).sort((a, b) => a.date.localeCompare(b.date));
    if (flows.length) flows.push({ date: today(), amount: val });
    const irr = xirr(flows);
    return { Member: label, Purchases: rows.length, 'Total buy cost (₹)': r2(cost), 'Current value (₹)': r2(val), 'Profit (₹)': r2(val - cost), 'Profit %': cost ? r2((val - cost) / cost * 100) : null, 'XIRR %': irr === null ? null : r2(irr) };
  };
  const summary = people.map((p) => sumUp(purchases.filter((r) => r.Member === p.member.name), p.member.name));
  if (people.length > 1) summary.push(sumUp(purchases, 'Household total'));
  const label = scope === 'household' ? (/household$/i.test(S.me.householdName) ? S.me.householdName : `${S.me.householdName} household`) : people[0]?.member.name || 'portfolio';
  return { purchases, holdings, summary, label };
}

const FORMATS = {
  xlsx: { label: 'Excel workbook (.xlsx): purchases, holdings and summary sheets', ext: 'xlsx' },
  ods: { label: 'OpenDocument spreadsheet (.ods): LibreOffice, Google Sheets; same three sheets', ext: 'ods' },
  csv: { label: 'CSV (.csv): one row per purchase', ext: 'csv' },
  tsv: { label: 'Tab-separated (.tsv): one row per purchase, pastes cleanly into any spreadsheet', ext: 'tsv' },
  json: { label: 'JSON (.json): purchases, holdings and summary, for other apps', ext: 'json' },
};

function exportModal(viewable, current) {
  const opts = [...viewable.map((m) => [m.id, m.id === S.me.id ? `Me (${S.me.name})` : m.name]), ...(viewable.length > 1 ? [['household', `Whole household (${viewable.length} members who share)`]] : [])];
  openModal(`<h3>Export portfolio</h3>
    <p class="note">Every purchase with who bought it, the date, quantity, buy price, total cost, current price, current value and profit, plus holdings and a summary. Buy prices are what you entered; current prices are the latest available.</p>
    <div style="display:grid;gap:12px;margin-top:8px">
      <div><label class="f">Whose portfolio</label><select class="input" id="exs">${opts.map(([v, l]) => `<option value="${v}" ${v === current ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
      <div><label class="f">Format</label>${Object.entries(FORMATS).map(([k, f], i) => `<label class="toggle" style="display:flex;margin:4px 0"><input type="radio" name="exf" value="${k}" ${i === 0 ? 'checked' : ''}> ${esc(f.label)}</label>`).join('')}</div>
    </div>
    ${viewable.length < 2 ? '<p class="note">Household export appears here once other members share their portfolio with the household.</p>' : ''}
    <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" data-close style="flex:0 0 auto">Cancel</button><button class="btn primary" id="exgo" style="flex:0 0 auto">Download</button></div>`, (root, close) => {
    root.querySelector('#exgo').onclick = async () => {
      const btn = root.querySelector('#exgo'); btn.disabled = true; btn.textContent = 'Preparing…';
      try {
        const fmt = root.querySelector('input[name=exf]:checked').value;
        const d = await exportRows(viewable, root.querySelector('#exs').value);
        if (!d.purchases.length) { toast('No purchases to export yet.'); btn.disabled = false; btn.textContent = 'Download'; return; }
        const base = `vithai-${d.label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-portfolio-${today()}`;
        if (fmt === 'json') download(`${base}.json`, JSON.stringify({ exported: new Date().toISOString(), portfolio: d.label, summary: d.summary, holdings: d.holdings, purchases: d.purchases }, null, 2), 'application/json');
        else {
          const XLSX = await waitForXLSX();
          if (fmt === 'csv' || fmt === 'tsv') {
            const text = XLSX.utils.sheet_to_csv(XLSX.utils.json_to_sheet(d.purchases), fmt === 'tsv' ? { FS: '\t' } : {});
            download(`${base}.${fmt}`, '\ufeff' + text, fmt === 'csv' ? 'text/csv' : 'text/tab-separated-values'); // BOM so Excel reads ₹ correctly
          } else {
            const wb = XLSX.utils.book_new();
            const sheet = (rows, name) => { const ws = XLSX.utils.json_to_sheet(rows); ws['!cols'] = Object.keys(rows[0] || {}).map((k) => ({ wch: Math.min(40, Math.max(k.length, ...rows.map((r) => String(r[k] ?? '').length)) + 2) })); XLSX.utils.book_append_sheet(wb, ws, name); };
            sheet(d.summary, 'Summary'); sheet(d.holdings, 'Holdings'); sheet(d.purchases, 'Purchases');
            XLSX.writeFile(wb, `${base}.${fmt}`, { bookType: fmt });
          }
        }
        close(); toast(`Exported ${d.purchases.length} purchases`);
      } catch (e) { toast(e.message); btn.disabled = false; btn.textContent = 'Download'; }
    };
  });
}

function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

// Every purchase, newest first, filterable by month and section. Your own can be edited or deleted.
function purchasesCard(tx, editable, showWho) {
  const ms = [...new Set(tx.map((t) => t.month))].sort().reverse();
  const slots = [...new Set(tx.map((t) => t.slot))];
  return `<div class="card" id="pcard"><details><summary style="cursor:pointer"><h3 style="display:inline">All purchases</h3> <span class="muted">(${tx.length})${editable ? ' · edit or delete any of them here' : ''}</span></summary>
    <div class="row tight" style="margin:10px 0;flex-wrap:wrap"><div style="flex:0 0 180px"><label class="f">Month</label><select class="input" id="pfm"><option value="">All months</option>${ms.map((m) => `<option value="${m}">${esc(monthLabel(m))}</option>`).join('')}</select></div>
      <div style="flex:0 0 180px"><label class="f">Section</label><select class="input" id="pfs"><option value="">All sections</option>${slots.map((k) => `<option value="${k}">${SLOTS[k]?.short || esc(k)}</option>`).join('')}</select></div>
      <div style="flex:1 1 200px"><label class="f">Search</label><input class="input" id="pfq" placeholder="Fund or stock name"></div></div>
    <div class="tablewrap" style="max-height:60vh"><table class="t"><thead><tr><th>Date</th><th>Month</th>${showWho ? '<th>Member</th>' : ''}<th>Section</th><th>Bought</th><th class="r">Units</th><th class="r">Price</th><th class="r">Amount</th><th>Note</th>${editable ? '<th></th>' : ''}</tr></thead>
    <tbody>${[...tx].sort((a, b) => b.tradeDate.localeCompare(a.tradeDate)).map((t) => `<tr data-m="${t.month}" data-s="${t.slot}" data-q="${esc(String(t.assetName).toLowerCase())}">
      <td>${esc(t.tradeDate)}</td><td>${esc(shortMonthLabel(t.month))}</td>${showWho ? `<td>${esc(t.who || '')}</td>` : ''}<td>${SLOTS[t.slot]?.short || esc(t.slot)}</td><td class="nm">${esc(t.assetName)}</td>
      <td class="r">${num(t.units, 4)}</td><td class="r">${num(t.price, 4)}</td><td class="r">${inr(t.amount, 2)}</td><td class="nm">${esc(t.note || '')}</td>
      ${editable ? `<td style="white-space:nowrap"><button class="btn small" data-pedit="${t.id}">Edit</button> <button class="btn small danger" data-pdel="${t.id}">Delete</button></td>` : ''}</tr>`).join('')}</tbody></table></div></details></div>`;
}
const shortMonthLabel = (m) => `${monthLabel(m).slice(0, 3)} ${m.slice(0, 4)}`;

function wirePurchases(main, tx, done) {
  const card = main.querySelector('#pcard');
  if (!card) return;
  const filter = () => {
    const m = card.querySelector('#pfm').value, sl = card.querySelector('#pfs').value, q = card.querySelector('#pfq').value.trim().toLowerCase();
    card.querySelectorAll('tbody tr').forEach((tr) => { tr.hidden = (m && tr.dataset.m !== m) || (sl && tr.dataset.s !== sl) || (q && !tr.dataset.q.includes(q)); });
  };
  card.querySelector('#pfm').onchange = card.querySelector('#pfs').onchange = filter;
  card.querySelector('#pfq').oninput = filter;
  card.querySelectorAll('[data-pedit]').forEach((b) => (b.onclick = () => {
    const t = tx.find((x) => x.id === b.dataset.pedit);
    recordModal({ ...t, priceLabel: t.slot === 'usstocks' ? 'Purchase price per share (₹)' : null }, done, t.id);
  }));
  card.querySelectorAll('[data-pdel]').forEach((b) => (b.onclick = async () => {
    const t = tx.find((x) => x.id === b.dataset.pdel);
    if (!confirm(`Delete the purchase of ${num(t.units, 4)} ${t.assetName} on ${t.tradeDate}? This can't be undone.`)) return;
    try { await api('DELETE', `/api/transactions/${t.id}`); toast('Purchase deleted'); done(); } catch (e) { toast(e.message); }
  }));
}

// ---------------------------------------------------------------- DATA (Tickertape)
async function renderData(main) {
  const admin = S.me.role === 'admin';
  let ds = {};
  let dsError = '';
  try { ds = (await api('GET', '/api/datasets')).datasets; } catch (e) { dsError = e.message; }
  const when = (m) => (m?.uploadedAt ? new Date(m.uploadedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : null);
  const status = (k) => {
    const m = ds[k];
    const miss = m?.missing ? m.missing.split(',').filter(Boolean).map((id) => keyFieldsFor(k).find((f) => f.id === id)?.label || id) : [];
    return `<tr><td><b>${KINDS[k]}</b></td><td>${m ? esc(when(m)) + (m.by ? ` <span class="muted">by ${esc(m.by)}</span>` : '') : '<span class="warn">Not loaded</span>'}</td><td class="r">${m ? num(m.rows, 0) : '–'}</td><td class="r">${m ? num(m.cols, 0) : '–'}</td><td class="nm">${m ? esc(m.files || '') : ''}${miss.length ? `<span class="a warn">Missing key fields: ${esc(miss.join(', '))}</span>` : ''}</td></tr>`;
  };
  main.innerHTML = `
    <div class="page-head"><div><h2>${mine()} data</h2><p>Load your Tickertape screener exports for mutual funds, Indian stocks and US stocks. Shared with everyone in ${esc(S.me.householdName)}.</p></div></div>
    ${S.me.siteAdmin ? refreshCardHTML() : ''}
    <div class="card"><h3>What's loaded</h3>${dsError ? `<p class="err">${esc(dsError)}</p>` : ''}
      <div class="tablewrap"><table class="t"><thead><tr><th>Dataset</th><th>Loaded</th><th class="r">Rows</th><th class="r">Columns</th><th>Files</th></tr></thead>
      <tbody>${['mf', 'in', 'us'].map(status).join('')}</tbody></table></div>
      <p class="note">This is your household's own data: other households can't see it, and everyone in your household sees the latest import. Fund NAVs, returns and risk ratios refresh automatically twice a day; Tickertape data only changes when you load new exports.</p></div>
    <div class="card"><h3>1 · Export from Tickertape</h3>
      <p class="sub">Tickertape exports at most 45 columns at a time, so the <b>Vithai export</b> button splits every available column into parts and exports each one using Tickertape's own Export button, in your signed-in browser.</p>
      <ol style="padding-left:18px;margin:0 0 12px">
        <li>Show your bookmarks bar (<b>Ctrl+Shift+B</b>, or <b>Cmd+Shift+B</b> on a Mac) and <b>drag this button onto it</b>: <a class="btn primary" id="bm" href="#" onclick="return false" title="Drag me to your bookmarks bar">⬇ Vithai export</a>
          <span class="note" style="display:block;margin-top:4px">The shortcut and dragging work in desktop Chrome or Edge only, not on a phone or tablet. Can't drag it? Use <b>Copy script</b> below.</span></li>
        <li>Sign in to Tickertape, then open a screener: <a href="https://www.tickertape.in/screener/mutual-fund" target="_blank" rel="noopener">Mutual funds</a> · <a href="https://www.tickertape.in/screener/equity" target="_blank" rel="noopener">Indian stocks</a> · <a href="https://www.tickertape.in/screener/us-stocks" target="_blank" rel="noopener">US stocks</a></li>
        <li>Click <b>Vithai export</b> in your bookmarks bar and leave the tab alone until the box in the bottom-right says it's finished (about 1–3 minutes).</li>
        <li>The first time, Chrome asks to allow <b>multiple downloads</b> from Tickertape. Choose <b>Allow</b>.</li>
      </ol>
      <p class="note">If you're signed out of Tickertape the export stops and tells you. If Tickertape changes its page, the button may need updating.</p>
      <details style="margin-top:12px"><summary style="cursor:pointer;font-weight:600">Can't drag the button? Add it by hand with Copy script</summary>
        <div class="row tight" style="margin:10px 0;flex-wrap:wrap;align-items:center"><button class="btn" id="bmcopy">Copy script</button><span class="note" id="bmcopied"></span></div>
        <textarea class="input" id="bmcode" rows="3" readonly style="font-family:var(--mono);font-size:11px" placeholder="Loading script…"></textarea>
        <p style="margin:12px 0 4px"><b>Desktop Chrome or Edge</b></p>
        <ol style="padding-left:18px;margin:0">
          <li>Click <b>Copy script</b>.</li>
          <li>Right-click the bookmarks bar → <b>Add page…</b> (Edge: <b>Add favourite</b>). Name it <b>Vithai export</b>.</li>
          <li>Paste the script into the <b>URL</b> box and save. Then use it as in steps 2–4 above.</li></ol>
        <p style="margin:12px 0 4px"><b>Android (Chrome)</b></p>
        <ol style="padding-left:18px;margin:0">
          <li>Click <b>Copy script</b>. Bookmark any page (⋮ → ☆), then ⋮ → <b>Bookmarks</b>, find that bookmark, ⋮ → <b>Edit</b>.</li>
          <li>Change the name to <b>Vithai export</b>, replace the URL with the copied script, and save.</li>
          <li>On a Tickertape screener, tap the address bar, type <b>Vithai export</b> and tap the bookmark in the suggestions (opening it from the Bookmarks list doesn't run it).</li></ol>
        <p style="margin:12px 0 4px"><b>iPhone / iPad (Safari)</b></p>
        <ol style="padding-left:18px;margin:0">
          <li>Click <b>Copy script</b>. Bookmark any page (Share → <b>Add Bookmark</b>).</li>
          <li>Open Bookmarks, tap <b>Edit</b>, tap the new bookmark, rename it <b>Vithai export</b> and replace the address with the copied script.</li>
          <li>On a Tickertape screener, open Bookmarks and tap <b>Vithai export</b>.</li></ol>
        <p class="note" style="margin-top:10px"><b>On phones it's best-effort:</b> the script was built for Tickertape's desktop page. Tickertape's mobile layout is different, and phones often block or rename multiple downloads. If it doesn't work, export from a computer about once a month. Everyone in your household can still use Vithai on their phones, because the loaded data is stored for the household.</p>
      </details></div>
    <div class="card"><h3>2 · Load the files into Vithai</h3>
      ${admin ? `<p class="sub">Select all the CSV files at once: every part, for any of the three screeners. Vithai works out which is which and joins the parts back together. After you choose the files, the next step has the <b>older exports, for Rank history only</b> box (ticked by default) and the month they're from; untick it to load this month's data.</p>
      <label class="btn primary"><input type="file" id="ttfiles" accept=".csv,.xlsx,.xls" multiple hidden>Choose files…</label>
      <div id="ttprev" style="margin-top:14px"></div>` : '<p class="sub">Only a household admin can load data.</p>'}</div>`;
  if (S.me.siteAdmin) wireRefreshCard(main);

  // bookmarklet
  try {
    const code = await (await fetch('/tools/tickertape-export.js', { cache: 'no-store' })).text();
    const bmUrl = 'javascript:' + encodeURIComponent(code);
    document.getElementById('bm').href = bmUrl;
    const ta = document.getElementById('bmcode');
    ta.value = bmUrl;
    document.getElementById('bmcopy').onclick = async () => {
      let ok = false;
      try { await navigator.clipboard.writeText(bmUrl); ok = true; } catch { /* fall back below */ }
      if (!ok) { ta.focus(); ta.select(); try { ok = document.execCommand('copy'); } catch { ok = false; } }
      document.getElementById('bmcopied').textContent = ok ? '✓ Copied. Now paste it as a bookmark\'s URL.' : 'Couldn\'t copy automatically: select all the text in the box and copy it.';
    };
  } catch { /* leave as # */ }

  let files = [];
  let plans = {}; // kind -> { group, merged, mapping, saved }
  const drawPreview = () => {
    const box = document.getElementById('ttprev');
    if (!files.length) { box.innerHTML = ''; return; }
    box.innerHTML = `<div class="tablewrap"><table class="t"><thead><tr><th>File</th><th>Type</th><th class="r">Rows</th><th class="r">Columns</th></tr></thead>
      <tbody>${files.map((f, i) => `<tr><td class="nm">${esc(f.name)}</td><td><select class="input" data-i="${i}" style="width:auto;padding:4px 8px">${Object.entries(KINDS).map(([k, l]) => `<option value="${k}" ${f.guess === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td><td class="r">${num(f.rows.length, 0)}</td><td class="r">${f.header.length}</td></tr>`).join('')}</tbody></table></div>
      <div class="row" style="margin-top:12px"><button class="btn primary" id="ttnext" style="flex:0 0 auto">Next: check columns</button></div>
      <div id="ttmap"></div>`;
    box.querySelectorAll('select[data-i]').forEach((sel) => (sel.onchange = () => { files[+sel.dataset.i].guess = sel.value; document.getElementById('ttmap').innerHTML = ''; }));
    document.getElementById('ttnext').onclick = buildMapping;
  };
  document.getElementById('ttfiles')?.addEventListener('change', async (e) => {
    const msg = document.getElementById('ttprev');
    msg.innerHTML = '<p class="note">Reading files…</p>';
    try { files = await Promise.all([...e.target.files].map(readExport)); drawPreview(); } catch (err) { msg.innerHTML = `<p class="err">${esc(err.message)}</p>`; }
  });

  // Step 2: match key fields, rename or exclude columns, per export type
  async function buildMapping() {
    const box = document.getElementById('ttmap');
    box.innerHTML = '<p class="note">Checking columns…</p>';
    plans = {};
    for (const kind of ['mf', 'in', 'us']) {
      const group = files.filter((f) => f.guess === kind);
      if (!group.length) continue;
      const merged = mergeParts(group);
      let saved = {};
      try { saved = await getColumnMap(kind); } catch { /* first import */ }
      plans[kind] = { group, merged, mapping: autoMap(kind, merged.columns, saved || {}) };
    }
    box.innerHTML = Object.entries(plans).map(([kind, pl]) => mappingSection(kind, pl)).join('') +
      `<div class="filterbox" style="margin-top:14px"><label class="toggle"><input type="checkbox" id="ttold" checked> These are older exports, for <b>Rank history</b> only</label>
        <span id="ttoldm" style="margin-left:10px">Month they're from: <input class="input" type="month" id="ttmonth" value="${prevMonthOf(thisMonth())}" max="${prevMonthOf(thisMonth())}" style="width:auto;display:inline-block;padding:5px 8px"></span>
        <p class="note" id="ttoldnote" style="margin:6px 0 0"><b>Ticked:</b> nothing in your current data changes; files are ranked with your current default filter and saved as that month's top 10 in Rank history (a fund export supplies that month's costs and Tickertape columns). <b>Untick it to load this month's data into Vithai.</b></p></div>
      <div class="row" style="margin-top:14px"><button class="btn primary" id="ttload" style="flex:0 0 auto">Save to Rank history</button><span class="note" id="ttmsg"></span></div>`;
    for (const kind of Object.keys(plans)) wireSection(kind);
    document.getElementById('ttload').onclick = loadAll;
    document.getElementById('ttold').onchange = (e) => {
      document.getElementById('ttoldm').hidden = !e.target.checked;
      document.getElementById('ttoldnote').innerHTML = e.target.checked
        ? "<b>Ticked:</b> nothing in your current data changes; files are ranked with your current default filter and saved as that month's top 10 in Rank history (a fund export supplies that month's costs and Tickertape columns). <b>Untick it to load this month's data into Vithai.</b>"
        : '<b>Unticked:</b> these files replace your current data for each screener, as a normal monthly import.';
      document.getElementById('ttload').textContent = e.target.checked ? 'Save to Rank history' : 'Load into Vithai';
    };
  }

  function mappingSection(kind, pl) {
    const { merged, mapping } = pl;
    const fields = keyFieldsFor(kind);
    const sample = (c) => { const r = merged.rows.find((x) => x[c] !== null && x[c] !== '' && x[c] !== '-'); return r ? String(r[c]).slice(0, 40) : ''; };
    const opts = (sel) => `<option value="">— not in my file —</option>${merged.columns.map((c) => `<option value="${esc(c)}" ${c === sel ? 'selected' : ''}>${esc(mapping.renames[c] || c)}${mapping.renames[c] && mapping.renames[c] !== c ? ` (${esc(c)})` : ''}</option>`).join('')}`;
    return `<div class="card" style="margin-top:16px" data-kind="${kind}"><h3>${KINDS[kind]}: ${num(merged.rows.length, 0)} rows · ${merged.columns.length} columns</h3>
      ${mapping.notes.length ? `<p class="warn" style="font-size:13px">Changed since last import: ${mapping.notes.map(esc).join(' ')}</p>` : ''}
      <p class="sub">Key fields Vithai uses. Each is matched to a column automatically; change the match if a column was renamed, or choose "not in my file". Missing fields are simply skipped.</p>
      <div class="tablewrap"><table class="t"><thead><tr><th>Field</th><th>Used for</th><th>Column in your file</th><th>Status</th></tr></thead>
      <tbody>${fields.map((f) => `<tr><td><b>${esc(f.label)}</b>${f.required ? ' <span class="badge">required</span>' : ''}</td><td class="muted" style="white-space:normal">${esc(f.use)}</td>
        <td><select class="input keysel" data-id="${f.id}" style="width:auto;max-width:320px;padding:4px 8px">${opts(mapping.keys[f.id])}</select></td>
        <td class="st" data-id="${f.id}"></td></tr>`).join('')}</tbody></table></div>
      <p class="note missing-note" style="margin-top:8px"></p>
      <details style="margin-top:10px"><summary style="cursor:pointer;font-weight:600">All ${merged.columns.length} columns: rename or leave out</summary>
        <input class="input colq" placeholder="Find a column…" style="margin:10px 0;max-width:320px">
        <div class="tablewrap" style="max-height:50vh"><table class="t"><thead><tr><th>Include</th><th>Column in file</th><th>Name in Vithai</th><th>Example</th></tr></thead>
        <tbody>${merged.columns.map((c) => `<tr data-col="${esc(c.toLowerCase())}"><td><input type="checkbox" class="inc" data-c="${esc(c)}" ${mapping.excluded.includes(c) ? '' : 'checked'}></td>
          <td class="nm">${esc(c)}</td><td><input class="input ren" data-c="${esc(c)}" value="${esc(mapping.renames[c] || c)}" style="padding:4px 8px;min-width:220px"></td><td class="muted">${esc(sample(c))}</td></tr>`).join('')}</tbody></table></div>
      </details></div>`;
  }

  function wireSection(kind) {
    const card = document.querySelector(`[data-kind="${kind}"]`);
    const pl = plans[kind];
    const fields = keyFieldsFor(kind);
    const refresh = () => {
      const missing = [];
      for (const f of fields) {
        const sel = card.querySelector(`.keysel[data-id="${f.id}"]`).value;
        const excluded = sel && !card.querySelector(`.inc[data-c="${CSS.escape(sel)}"]`).checked;
        const cell = card.querySelector(`.st[data-id="${f.id}"]`);
        if (sel && !excluded) cell.innerHTML = '<span class="badge good">found</span>';
        else { cell.innerHTML = f.required ? '<span class="badge bad">needed</span>' : '<span class="badge gold">missing</span>'; missing.push(f); }
      }
      const ranking = missing.filter((f) => f.rank);
      card.querySelector('.missing-note').innerHTML = missing.length
        ? `<span class="warn">${missing.length} key field${missing.length > 1 ? 's' : ''} missing: ${missing.map((f) => esc(f.label)).join(', ')}.</span> ${ranking.length ? 'They will be left out of the default ranking; you can choose other metrics on the dashboard.' : 'Vithai will work without them.'}`
        : '<span class="pos">All key fields found.</span>';
    };
    card.querySelectorAll('.keysel, .inc').forEach((x) => (x.onchange = refresh));
    card.querySelectorAll('.ren').forEach((x) => (x.oninput = () => {
      const c = x.dataset.c;
      card.querySelectorAll(`.keysel option[value="${CSS.escape(c)}"]`).forEach((o) => { o.textContent = x.value + (x.value !== c ? ` (${c})` : ''); });
    }));
    card.querySelector('.colq').oninput = (e) => { const q = e.target.value.toLowerCase(); card.querySelectorAll('tr[data-col]').forEach((tr) => { tr.style.display = !q || tr.dataset.col.includes(q) ? '' : 'none'; }); };
    refresh();
    pl.read = () => {
      const keys = {}, renames = {}, excluded = [];
      card.querySelectorAll('.keysel').forEach((x) => { keys[x.dataset.id] = x.value || null; });
      card.querySelectorAll('.ren').forEach((x) => { if (x.value.trim() && x.value.trim() !== x.dataset.c) renames[x.dataset.c] = x.value.trim(); });
      card.querySelectorAll('.inc').forEach((x) => { if (!x.checked) excluded.push(x.dataset.c); });
      for (const [id, c] of Object.entries(keys)) if (c && excluded.includes(c)) keys[id] = null;
      return { keys, renames, excluded };
    };
  }

  async function loadAll() {
    const btn = document.getElementById('ttload'), msg = document.getElementById('ttmsg');
    const old = document.getElementById('ttold')?.checked, oldMonth = document.getElementById('ttmonth')?.value;
    if (old && (!/^\d{4}-\d{2}$/.test(oldMonth || '') || oldMonth >= thisMonth())) { msg.textContent = 'Choose the (past) month these exports are from.'; return; }
    btn.disabled = true;
    const done = [];
    if (old) {
      try {
        // kept for the whole household; everyone's Rank history is ranked from it with their own filter
        const sent = [];
        for (const [kind, pl] of Object.entries(plans)) {
          const mapping = pl.read();
          if (!mapping.keys.name) throw new Error(`${KINDS[kind]}: choose which column holds the name.`);
          mapping.renames = Object.fromEntries(pl.merged.columns.map((c) => [c, mapping.renames[c] || defaultLabel(kind, c)]));
          msg.textContent = `Saving ${KINDS[kind]} for ${monthLabel(oldMonth)}…`;
          const merged = mergeParts(pl.group, [mapping.keys.name, mapping.keys.ticker || mapping.keys.subCategory]);
          const ds = withObjects(toDataset(kind, merged, pl.group.map((f) => f.name), mapping)); ds.meta = {};
          if (kind === 'mf') {
            // fund returns/risk come from that month's NAV figures (refresh script); this export adds that month's costs and Tickertape columns
            const tt = ttOverrides(histCtx(), ds, merged, mapping);
            await uploadArchive('mf', oldMonth, tt, { old: true, rows: Object.keys(tt).length });
            sent.push(['mf', Object.keys(tt).length]);
          } else {
            await uploadArchive(kind, oldMonth, ds, { old: true, rows: ds.rows.length });
            sent.push([kind, ds.rows.length]);
          }
        }
        msg.textContent = 'Ranking…';
        const r = await syncFromArchives(histCtx(), { only: [oldMonth] });
        for (const [kind, n] of sent) {
          if (kind === 'mf') {
            const f = r.funds;
            done.push(f?.saved ? `${KINDS[kind]}: fund rankings for ${monthLabel(oldMonth)} rebuilt for ${f.saved} section${f.saved > 1 ? 's' : ''}, using this export's expense ratios, AUM and Tickertape columns (${n} funds matched).`
              : f?.available ? `${KINDS[kind]}: saved (${n} funds matched). ${monthLabel(oldMonth)} already has fund rankings saved at the time, or no month-end fund figures for it yet (the refresh script covers the last 12 months).`
                : `${KINDS[kind]}: saved (${n} funds matched). There are no month-end fund figures yet: run the refresh script once, then open Rank history.`);
          } else {
            const st = r.stocks.find((x) => x.mkt === kind);
            done.push(st?.rows ? `${KINDS[kind]}: ${num(n, 0)} rows saved for ${monthLabel(oldMonth)}; your top ${st.rows} ranked with ${st.filterName}.`
              : `${KINDS[kind]}: ${num(n, 0)} rows saved for ${monthLabel(oldMonth)}, but your filter (${st?.filterName || 'default'}) couldn't score any of them: this export doesn't have the columns it scores on. Others in your household are ranked with their own filters.`);
          }
        }
        done.push('Everyone in your household gets these months in their own Rank history, ranked with their own filter.');
        renderData(main);
        setTimeout(() => openModal(`<h3>Saved to Rank history</h3><ul>${done.map((d) => `<li>${esc(d)}</li>`).join('')}</ul><p class="note">Your current data hasn't changed.</p><div class="row" style="justify-content:flex-end"><button class="btn" data-close>Close</button><a class="btn primary" href="#/history" data-close>Open Rank history</a></div>`), 50);
      } catch (e) { msg.textContent = e.message; btn.disabled = false; }
      return;
    }
    let mfLive = null;
    try {
      for (const [kind, pl] of Object.entries(plans)) {
        const mapping = pl.read();
        if (!mapping.keys.name) throw new Error(`${KINDS[kind]}: choose which column holds the name.`);
        mapping.renames = Object.fromEntries(pl.merged.columns.map((c) => [c, mapping.renames[c] || defaultLabel(kind, c)]));
        msg.textContent = `Merging and uploading ${KINDS[kind]}…`;
        // re-merge on the chosen identity columns in case they aren't the first two
        const merged = mergeParts(pl.group, [mapping.keys.name, mapping.keys.ticker || mapping.keys.subCategory]);
        const dataset = toDataset(kind, merged, pl.group.map((f) => f.name), mapping);
        await uploadDataset(dataset);
        if (kind !== 'mf') uploadArchive(kind, thisMonth(), dataset, { rows: dataset.rows.length }).catch(() => {}); // kept for Rank history
        else mfLive = { dataset, merged, mapping };
        await saveColumnMap(kind, { keys: mapping.keys, renames: Object.fromEntries(Object.entries(mapping.renames).filter(([c, l]) => l !== defaultLabel(kind, c))), excluded: mapping.excluded });
        clearDatasetCache(kind);
        const missing = keyFieldsFor(kind).filter((f) => !mapping.keys[f.id]).map((f) => f.label);
        let extra = '';
        if (kind === 'mf') {
          const r = await saveMfFacts(mfFactsRows(merged, mapping));
          extra = `, ${r.matched} matched to Vithai's funds`;
        }
        if (kind === 'in') {
          const prices = niftyPricesFrom(merged, S.nifty, mapping);
          if (prices.length) { const r = await api('PUT', '/api/nifty', { rows: prices }); S.nifty = r.stocks; }
          extra = mapping.keys.price ? `, Nifty 50 prices updated for ${prices.length} of ${S.nifty.length} stocks` : ', no price column so Nifty 50 prices were not updated';
        }
        done.push(`${KINDS[kind]}: ${num(merged.rows.length, 0)} rows × ${dataset.columns.length} columns${extra}.${missing.length ? ` Missing: ${missing.join(', ')}.` : ''}`);
      }
      const f = await api('GET', '/api/funds');
      S.funds = f.funds.map(flattenFacts); S.meta = f.meta || {};
      if (mfLive) try { const tt = ttOverrides(histCtx(), withObjects(mfLive.dataset), mfLive.merged, mfLive.mapping); uploadArchive('mf', thisMonth(), tt, { rows: Object.keys(tt).length }).catch(() => {}); } catch { /* not needed for today's rankings */ }
      await attachTickertape(true);
      captureRankHistory(histCtx(), ['mf', ...Object.keys(plans)]).catch(() => {});
      toast('Tickertape data loaded');
      renderData(main);
      setTimeout(() => openModal(`<h3>Data loaded</h3><ul>${done.map((d) => `<li>${esc(d)}</li>`).join('')}</ul><div class="row" style="justify-content:flex-end"><button class="btn primary" data-close>Done</button></div>`), 50);
    } catch (e) { msg.textContent = e.message; btn.disabled = false; }
  }
}

// ---------------------------------------------------------------- HOUSEHOLD
async function renderHousehold(main) {
  const { household, members } = await api('GET', '/api/household');
  const admin = S.me.role === 'admin';
  main.innerHTML = `
    <div class="page-head"><div><h2>${mine()} household</h2><p>${esc(household.name)}</p></div></div>
    <div class="grid2">
      <div class="card"><h3>Your dashboard sharing</h3><p class="sub">When on, other approved members of your household can see your portfolio. Your setup and purchases stay yours either way.</p>
        <label class="toggle"><input type="checkbox" id="share" ${S.me.shareDashboard ? 'checked' : ''}>Share my portfolio with my household</label></div>
      ${admin ? `<div class="card"><h3>Invite someone</h3><p class="sub">They choose "Join a household" when signing up and enter this code or the household name, <b>${esc(household.name)}</b>. You then approve them below.</p>
        <div class="row"><div><input class="input" readonly value="${esc(household.inviteCode)}" style="font-family:var(--mono);font-size:18px;letter-spacing:.15em"></div><button class="btn" id="copycode" style="flex:0 0 auto">Copy</button></div></div>` : ''}
    </div>
    <div class="card"><h3>Members</h3>
      <div class="tablewrap"><table class="t"><thead><tr><th>Name</th><th>Username</th>${admin ? '<th>Email</th>' : ''}<th>Role</th><th>Status</th><th>Sharing</th>${admin ? '<th></th>' : ''}</tr></thead>
      <tbody>${members.map((m) => `<tr><td>${esc(m.name)}${m.id === S.me.id ? ' <span class="badge">you</span>' : ''}</td><td>${esc(m.username || '')}</td>${admin ? `<td>${esc(m.email || '–')}</td>` : ''}
        <td>${m.role}</td><td>${m.status === 'pending' ? '<span class="badge gold">waiting for approval</span>' : 'active'}</td>
        <td>${m.shareDashboard ? '<span class="badge good">shared</span>' : '<span class="muted">private</span>'}</td>
        ${admin ? `<td>${m.id === S.me.id ? '' : m.status === 'pending'
          ? `<button class="btn small" data-act="approve" data-id="${m.id}">Approve</button> <button class="btn small danger" data-act="reject" data-id="${m.id}">Reject</button>`
          : `<button class="btn small" data-act="${m.role === 'admin' ? 'make-member' : 'make-admin'}" data-id="${m.id}">${m.role === 'admin' ? 'Make member' : 'Make admin'}</button> <button class="btn small" data-act="reset-password" data-id="${m.id}">Reset password</button> <button class="btn small danger" data-act="reject" data-id="${m.id}">Remove</button>`}</td>` : ''}</tr>`).join('')}</tbody></table></div></div>
    <div class="card"><h3>Your account</h3><p class="sub">Sign in with your username or your email. Email is optional; it's used for backups${S.me.siteAdmin ? ' and new-household alerts' : ''}.</p>
      <form id="accf" class="row" style="align-items:flex-end">
        <div><label class="f">Name</label><input class="input" name="name" value="${esc(S.me.name)}" required></div>
        <div><label class="f">Username</label><input class="input" name="username" value="${esc(S.me.username)}" autocapitalize="none" spellcheck="false" required></div>
        <div><label class="f">Email <span class="muted">(optional)</span></label><input class="input" name="email" type="email" value="${esc(S.me.email || '')}"></div>
        <button class="btn primary" style="flex:0 0 auto">Save</button><button class="btn" type="button" id="chpw" style="flex:0 0 auto">Change password</button></form></div>
    <div class="card"><h3>Back up your data</h3><p class="sub">Download everything Vithai holds for you: setup, monthly plans and every purchase. The Excel file has your purchases and plans as tables; the backup file (.json) is the complete copy.</p>
      <div class="row"><button class="btn" id="bkme" style="flex:0 0 auto">Download my backup (.json)</button><button class="btn" id="bkxl" style="flex:0 0 auto">Download my purchases and plans (Excel)</button>
      ${admin ? '<button class="btn" id="bkhh" style="flex:0 0 auto">Download whole household backup (.json)</button>' : ''}</div>
      <div class="row" style="margin-top:10px">${S.me.email ? `<button class="btn" id="emme" style="flex:0 0 auto">Email my backup to ${esc(S.me.email)}</button>
      ${admin ? `<button class="btn" id="emhh" style="flex:0 0 auto">Email household backup to ${esc(S.me.email)}</button>` : ''}` : '<span class="note">Add an email under "Your account" to get backups by email.</span>'}</div>
      <p class="note">Your own backup always goes to your email. A household backup can only be requested by a household admin and goes to that admin's email.</p></div>
    <div class="card"><h3>Delete data</h3><p class="sub">Deleting can't be undone. Before anything is deleted, a backup is downloaded to this device and emailed to you (when email is set up for this site): your own data's backup when you delete your data, the whole household's backup to the admin when an admin deletes household data.</p>
      <div class="row"><button class="btn danger" id="delme" style="flex:0 0 auto">Delete all my data</button>${admin ? '<button class="btn danger" id="delhh" style="flex:0 0 auto">Delete all household data</button>' : ''}</div>
      <p class="note">"All my data" removes your setup, plans and purchases; your sign-in stays. "All household data" does that for every member and also removes the household's Tickertape imports, column choices, fund edits and Nifty 50 prices.</p></div>`;
  document.getElementById('share').onchange = async (e) => {
    try { await api('PUT', '/api/me/sharing', { share: e.target.checked }); S.me.shareDashboard = e.target.checked; toast(e.target.checked ? 'Your portfolio is now visible to your household' : 'Your portfolio is now private'); renderHousehold(main); }
    catch (err) { toast(err.message); }
  };
  document.getElementById('copycode')?.addEventListener('click', () => { navigator.clipboard?.writeText(household.inviteCode); toast('Invite code copied'); });
  document.getElementById('chpw').onclick = () => promptPasswordChange(false);
  document.getElementById('accf').onsubmit = async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target).entries());
    try { const r = await api('PUT', '/api/me/account', d); Object.assign(S.me, r.user); toast('Account updated'); renderShell(true); } catch (err) { toast(err.message); }
  };
  document.getElementById('bkme').onclick = () => downloadBackup('me').catch((e) => toast(e.message));
  document.getElementById('bkhh')?.addEventListener('click', () => downloadBackup('household').catch((e) => toast(e.message)));
  const emailBk = async (scope, btn) => { btn.disabled = true; try { const r = await api('POST', '/api/backup/email', { scope }); toast(`Backup emailed to ${r.to}`); } catch (e) { toast(e.message); } btn.disabled = false; };
  document.getElementById('emme')?.addEventListener('click', (e) => emailBk('me', e.target));
  document.getElementById('emhh')?.addEventListener('click', (e) => emailBk('household', e.target));
  document.getElementById('bkxl').onclick = () => downloadExcel().catch((e) => toast(e.message));
  document.getElementById('delme').onclick = () => deleteDataModal('me');
  document.getElementById('delhh')?.addEventListener('click', () => deleteDataModal('household'));
  main.querySelectorAll('[data-act]').forEach((b) => (b.onclick = async () => {
    const act = b.dataset.act;
    if ((act === 'reject' || act === 'reset-password') && !confirm(act === 'reject' ? 'Remove this member from the household?' : 'Reset this member\'s password?')) return;
    try {
      const r = await api('POST', `/api/household/members/${b.dataset.id}/${act}`);
      if (r.tempPassword) openModal(`<h3>Temporary password</h3><p>Give this to the member. They'll be asked to change it when they sign in.</p><p style="font-family:var(--mono);font-size:22px;letter-spacing:.1em">${esc(r.tempPassword)}</p><div class="row" style="justify-content:flex-end"><button class="btn primary" data-close>Done</button></div>`);
      else toast('Updated');
      renderHousehold(main); refreshBadges();
    } catch (e) { toast(e.message); }
  }));
}

// Red counts in the menu for things waiting on you (checked on every page change and every minute)
async function refreshBadges() {
  if (!S.me) return;
  try {
    const b = await api('GET', '/api/badges');
    document.querySelectorAll('[data-badge]').forEach((el) => {
      const n = b[el.dataset.badge] || 0;
      el.hidden = !n; el.textContent = n > 99 ? '99+' : n;
      el.title = el.dataset.badge === 'signals' ? `${b.signalsNew} to buy, ${b.signalsDue} to sell` : el.dataset.badge === 'site' ? `${n} household${n === 1 ? '' : 's'} waiting for approval` : `${n} member${n === 1 ? '' : 's'} waiting to join`;
    });
    const al = document.getElementById('homealert');
    if (al) {
      al.hidden = !b.signals;
      al.innerHTML = b.signals ? `<h3>Chartink signals</h3><p class="sub" style="margin:0 0 12px">${[b.signalsNew && `${b.signalsNew} to buy`, b.signalsDue && `${b.signalsDue} to sell`].filter(Boolean).join(' · ')}</p><a class="btn primary" href="#/signals">Open signals</a>` : '';
    }
  } catch { /* ignore */ }
}
navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data === 'open-signals') location.hash = '#/signals'; });
setInterval(() => { if (document.visibilityState === 'visible') refreshBadges(); }, 60000);

// ---------------------------------------------------------------- SITE ADMIN
// "Refresh data now": starts the GitHub refresh (NAVs, fund metrics, index lists, NSE closing prices)
function refreshCardHTML() {
  return `<div class="card" id="refreshcard"><h3>Data refresh</h3><p class="sub">Fund NAVs and metrics, index funds and ETFs, index member lists and NSE closing prices. Runs by itself twice a day (about 01:20 and 13:20 UK time).</p><div id="refreshbody" class="note">Checking…</div></div>`;
}
async function wireRefreshCard(main) {
  const box = main.querySelector('#refreshbody');
  if (!box) return;
  const when = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : 'never');
  let timer = null;
  const draw = async () => {
    let d;
    try { d = await api('GET', '/api/site/refresh'); } catch (e) { box.innerHTML = `<span class="warn">${esc(e.message)}</span>`; return; }
    if (!main.isConnected || !main.contains(box)) return;
    if (!d.configured) {
      box.innerHTML = `Last refreshed <b>${esc(when(d.lastRefresh))}</b>.<br><br><b>To add a "Refresh data now" button here</b>, give Vithai a GitHub token once:
        <ol style="margin:6px 0 0 18px;padding:0"><li>On GitHub: your picture → <b>Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token</b>.</li>
        <li>Repository access: <b>Only select repositories → ${esc(d.repo)}</b>. Permissions → Repository → <b>Actions: Read and write</b>. Generate, and copy the token.</li>
        <li>In <code>D:\OurApps\Vithai</code> run <code>npx.cmd wrangler secret put GITHUB_TOKEN</code> and paste it. Reload this page.</li></ol>`;
      return;
    }
    const r = d.run, running = r && r.status !== 'completed';
    const state = !r ? 'No runs yet.' : running ? `<span class="badge gold">${r.status === 'queued' ? 'Waiting to start' : 'Running'}</span> started ${esc(when(r.createdAt))} · usually 2–3 minutes`
      : `Last run <b>${esc(when(r.updatedAt))}</b> ${r.conclusion === 'success' ? '<span class="badge good">finished</span>' : `<span class="badge bad">${esc(r.conclusion || 'stopped')}</span>`}${r.event === 'schedule' ? ' (scheduled)' : ''}`;
    box.innerHTML = `<div class="row tight" style="align-items:center;flex-wrap:wrap;gap:10px"><button class="btn primary" id="refreshnow" ${running ? 'disabled' : ''}>${running ? 'Refreshing…' : '↻ Refresh data now'}</button>
      <span>${state}</span>${r?.url ? ` <a href="${esc(r.url)}" target="_blank" rel="noopener">See the log</a>` : ''}</div>
      <p class="note" style="margin:8px 0 0">Data last saved in Vithai: ${esc(when(d.lastRefresh))}.${running ? ' This updates by itself; reload the app when it finishes to see the new figures.' : ''}</p>`;
    box.querySelector('#refreshnow')?.addEventListener('click', async (e) => {
      e.target.disabled = true; e.target.textContent = 'Starting…';
      try { const x = await api('POST', '/api/site/refresh'); toast(x.started ? 'Refresh started' : x.message); } catch (err) { toast(err.message); }
      setTimeout(draw, 4000);
    });
    clearTimeout(timer);
    if (running) timer = setTimeout(draw, 15000);
  };
  draw();
}

async function renderSiteAdmin(main) {
  const { households } = await api('GET', '/api/site/households');
  const pending = households.filter((h) => h.status === 'pending');
  const row = (h) => `<tr><td><b>${esc(h.name)}</b>${h.mine ? ' <span class="badge">yours</span>' : ''}</td><td>${esc(h.owner_name || '–')} <span class="muted">@${esc(h.owner_username || '')}</span></td><td>${esc(h.owner_email || '–')}</td>
    <td class="r">${h.members}</td><td>${esc((h.created_at || '').slice(0, 10))}</td>
    <td>${{ pending: '<span class="badge gold">waiting</span>', active: '<span class="badge good">active</span>', rejected: '<span class="badge bad">rejected</span>', suspended: '<span class="badge bad">suspended</span>' }[h.status] || esc(h.status)}</td>
    <td style="white-space:nowrap">${h.mine ? '' : h.status === 'pending' ? `<button class="btn small primary" data-h="${h.id}" data-a="approve">Approve</button> <button class="btn small danger" data-h="${h.id}" data-a="reject">Reject</button>`
      : h.status === 'active' ? `<button class="btn small danger" data-h="${h.id}" data-a="suspend">Suspend</button>` : `<button class="btn small" data-h="${h.id}" data-a="reactivate">Reactivate</button>`}</td></tr>`;
  const head = '<thead><tr><th>Household</th><th>Started by</th><th>Email</th><th class="r">Members</th><th>Created</th><th>Status</th><th></th></tr></thead>';
  main.innerHTML = `
    <div class="page-head"><div><h2>${mine()} site admin</h2><p>Every new household waits here for your approval.</p></div></div>
    ${refreshCardHTML()}
    <div class="card"><h3>Waiting for approval (${pending.length})</h3>
      ${pending.length ? `<div class="tablewrap"><table class="t">${head}<tbody>${pending.map(row).join('')}</tbody></table></div>` : '<p class="note">Nothing waiting.</p>'}</div>
    <div class="card"><h3>All households (${households.length})</h3><div class="tablewrap"><table class="t">${head}<tbody>${households.filter((h) => h.status !== 'pending').map(row).join('')}</tbody></table></div>
      <p class="note">Suspending signs everyone in that household out and blocks them until you reactivate it. Their data is kept. Owners are emailed when email is set up and they have an email address.</p></div>`;
  wireRefreshCard(main);
  main.querySelectorAll('[data-a]').forEach((b) => (b.onclick = async () => {
    const h = households.find((x) => x.id === b.dataset.h);
    const verb = { approve: 'Approve', reject: 'Reject', suspend: 'Suspend', reactivate: 'Reactivate' }[b.dataset.a];
    if (b.dataset.a !== 'approve' && !confirm(`${verb} the household "${h.name}"?`)) return;
    try { const r = await api('POST', `/api/site/households/${h.id}/${b.dataset.a}`); toast(`${h.name}: ${r.status}${r.emailed ? ' · owner emailed' : ''}`); renderSiteAdmin(main); refreshBadges(); } catch (e) { toast(e.message); }
  }));
}

// ---------------------------------------------------------------- BACKUP & DELETE
function saveFile(name, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function downloadBackup(scope) {
  const b = await api('GET', `/api/backup?scope=${scope}`);
  saveFile(`vithai-backup-${scope === 'household' ? 'household' : S.me.name.replace(/\W+/g, '-').toLowerCase()}-${today()}.json`, new Blob([JSON.stringify(b, null, 1)], { type: 'application/json' }));
  toast('Backup downloaded');
  return b;
}
async function downloadExcel() {
  const [XLSX, b] = await Promise.all([waitForXLSX(), api('GET', '/api/backup?scope=me')]);
  const p = b.people[0];
  const wb = XLSX.utils.book_new();
  const tx = p.transactions.map((t) => ({ Date: t.trade_date, Month: t.month, Section: SLOTS[t.slot]?.label || t.slot, Asset: t.asset_name, 'Asset ID': t.asset_id, Units: t.units, Price: t.price, Amount: t.amount, Note: t.note || '' }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tx.length ? tx : [{ Date: 'No purchases recorded' }]), 'Purchases');
  const pl = p.plans.flatMap((m) => (m.lines || []).map((l) => ({ Month: m.month, Section: SLOTS[l.slot]?.label || l.slot, Asset: l.assetName, 'Asset ID': l.assetId, 'Planned ₹': l.amount })));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pl.length ? pl : [{ Month: 'No plans saved' }]), 'Monthly plans');
  const al = Object.entries(p.settings?.alloc || {}).map(([k, v]) => ({ Section: SLOTS[k]?.label || k, 'Percent': v, 'Monthly ₹': Math.round((p.settings.monthlyTotal || 0) * v / 100) }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(al.length ? al : [{ Section: 'No setup saved' }]), 'Allocation');
  XLSX.writeFile(wb, `vithai-${S.me.name.replace(/\W+/g, '-').toLowerCase()}-${today()}.xlsx`);
  toast('Excel file downloaded');
}
function deleteDataModal(scope) {
  const hh = scope === 'household';
  openModal(`<h3>${hh ? 'Delete all household data' : 'Delete all my data'}</h3>
    <p>${hh ? 'This deletes every member\'s setup, plans and purchases, plus the household\'s imported data, column choices, fund edits and Nifty 50 prices. Members keep their sign-ins.' : 'This deletes your setup, monthly plans and every purchase you have recorded. You stay signed in and in your household.'}</p>
    <p class="note">Step 1: download a backup${hh ? ' of the whole household' : ' of your data'} to this device. Vithai also emails it to <b>${esc(S.me.email || 'you')}</b>${hh ? ' (the admin deleting it)' : ''} if email is set up for this site.</p>
    <button class="btn" id="dlbk">Download backup</button> <span id="dlok" class="note"></span>
    <p class="note" style="margin-top:14px">Step 2: type <b>DELETE</b> to confirm.</p>
    <input class="input" id="dconf" autocomplete="off" placeholder="DELETE">
    <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" data-close>Cancel</button><button class="btn danger" id="dgo" disabled>Delete permanently</button></div>`, (root, close) => {
    let downloaded = false;
    const upd = () => { root.querySelector('#dgo').disabled = !(downloaded && root.querySelector('#dconf').value.trim() === 'DELETE'); };
    root.querySelector('#dlbk').onclick = async () => {
      try { await downloadBackup(scope); downloaded = true; root.querySelector('#dlok').textContent = '✓ Saved. Check your Downloads folder before going on.'; upd(); } catch (e) { toast(e.message); }
    };
    root.querySelector('#dconf').oninput = upd;
    root.querySelector('#dgo').onclick = async () => {
      if (!confirm(`Last check: permanently delete ${hh ? 'all household data' : 'all your data'}?`)) return;
      try {
        const r = await api('POST', '/api/delete-data', { scope, confirm: 'DELETE', backupDownloaded: downloaded });
        close();
        openModal(`<h3>Deleted</h3><p>${hh ? 'All household data' : 'All your data'} has been deleted.</p><p class="note">${esc(r.emailNote || '')}</p><div class="row" style="justify-content:flex-end"><button class="btn primary" data-close>OK</button></div>`);
        await loadData(); if (location.hash === '#/setup') route(); else location.hash = '#/setup';
      } catch (e) { toast(e.message); }
    };
  });
}

function promptPasswordChange(forced) {
  openModal(`<h3>${forced ? 'Choose a new password' : 'Change password'}</h3>${forced ? '<p class="note">Your password was reset by the household admin.</p>' : ''}
    <form id="pwf" style="display:grid;gap:12px">
      <div><label class="f">Current password</label><input class="input" type="password" name="current" autocomplete="current-password" required></div>
      <div><label class="f">New password (8+ characters)</label><input class="input" type="password" name="next" minlength="8" autocomplete="new-password" required></div>
      <div class="row" style="justify-content:flex-end">${forced ? '' : '<button class="btn" type="button" data-close>Cancel</button>'}<button class="btn primary">Save</button></div>
    </form>`, (root, close) => {
    root.querySelector('#pwf').onsubmit = async (e) => {
      e.preventDefault();
      try { await api('POST', '/api/me/password', Object.fromEntries(new FormData(e.target).entries())); S.me.mustChangePassword = false; close(); toast('Password changed'); }
      catch (err) { toast(err.message); }
    };
  });
}

// ---------------------------------------------------------------- AUTH
function renderAuth() {
  let mode = 'login';
  const draw = () => {
    app.innerHTML = `<div class="auth">
      <div class="hero"><h1>VITHAI</h1><p>Plant a little every month. Vithai ranks India's mutual funds on the metrics you choose, turns your monthly amount into a buying plan, and tracks what it's worth today.</p>
        <ul><li>Fund rankings from daily NAV data</li><li>Monthly plan across funds, gold and Nifty 50</li><li>Portfolio value and XIRR, shared with your household if you choose</li></ul></div>
      <div class="panel"><form id="af">
        <div class="seg">${[['login', 'Sign in'], ['create', 'Start a household'], ['join', 'Join a household']].map(([k, l]) => `<button type="button" data-m="${k}" class="${mode === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        ${mode === 'login' ? '<div><label class="f">Username or email</label><input class="input" name="login" autocomplete="username" autocapitalize="none" spellcheck="false" required></div>' : `
        <div><label class="f">Your name</label><input class="input" name="name" autocomplete="name" required></div>
        <div><label class="f">Username</label><input class="input" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required minlength="3" maxlength="30" pattern="[A-Za-z0-9][A-Za-z0-9._\\-]{2,29}" title="3–30 letters, numbers, dot, dash or underscore"></div>
        <div><label class="f">Email <span class="muted">(optional)</span></label><input class="input" name="email" type="email" autocomplete="email"><p class="note" style="margin:4px 0 0">You can sign in with it too, and it's where backups are emailed. You can add it later.</p></div>`}
        <div><label class="f">Password${mode !== 'login' ? ' (8+ characters)' : ''}</label><input class="input" name="password" type="password" minlength="${mode === 'login' ? 1 : 8}" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" required></div>
        ${mode === 'create' ? '<div><label class="f">Household name</label><input class="input" name="householdName" placeholder="e.g. The Kumar family"><p class="note" style="margin:4px 0 0">New households are approved by the site admin before you can start.</p></div>' : ''}
        ${mode === 'join' ? '<div><label class="f">Household name or invite code</label><input class="input" name="join" required autocapitalize="none" placeholder="e.g. SKP-Home or K7Q2XM"><p class="note" style="margin:4px 0 0">Ask your household admin for either. They approve your request before you can start.</p></div>' : ''}
        <button class="btn primary">${mode === 'login' ? 'Sign in' : mode === 'create' ? 'Request a new household' : 'Request to join'}</button>
        <div id="aerr" class="err" role="alert"></div>
      </form></div></div>`;
    app.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => { mode = b.dataset.m; draw(); }));
    document.getElementById('af').onsubmit = async (e) => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(e.target).entries());
      try { await api('POST', mode === 'login' ? '/api/auth/login' : '/api/auth/register', d); location.reload(); }
      catch (err) { document.getElementById('aerr').textContent = err.message; }
    };
  };
  draw();
}

function renderPending() {
  app.innerHTML = `<div class="auth"><div class="hero"><h1>VITHAI</h1></div><div class="panel"><div style="max-width:380px">
    <h2>Hi ${esc(S.me.name)}, you're waiting for approval</h2>${S.me.householdStatus === 'pending'
    ? `<p>Your new household <b>${esc(S.me.householdName)}</b> has been sent to the site admin. You can start as soon as it's approved${S.me.email ? `; we'll email ${esc(S.me.email)}` : ''}.</p>`
    : S.me.householdStatus !== 'active' ? `<p>The household <b>${esc(S.me.householdName)}</b> is ${esc(S.me.householdStatus)}. Contact the site admin.</p>`
    : `<p>Your request to join <b>${esc(S.me.householdName)}</b> has been sent. The household admin needs to approve it before you can start.</p>`}
    <p class="note">Signed in as <b>${esc(S.me.username)}</b>.</p>
    <button class="btn" id="lo">Sign out</button></div></div></div>`;
  document.getElementById('lo').onclick = async () => { await api('POST', '/api/auth/logout'); location.reload(); };
}

enableTableSort();
boot().catch((e) => { app.innerHTML = `<div class="boot">Couldn't load Vithai: ${esc(e.message)}</div>`; });
