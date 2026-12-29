// Rank history: each month, keep each screener's top 10 (fund sections, Indian stocks, US stocks) as ranked by
// your default filter for that page (or Vithai's default), so you can see how rankings move between data imports.
// Snapshots for the current month are refreshed as you use the app; once a month ends its snapshot stays as it was.
// Older months can be added from old Tickertape exports on the Data page.
import { api, esc, num, monthLabel, thisMonth, toast } from './util.js';
import { loadDataset, loadArchive, companyKey, mfFactsRows } from './tickertape.js';
import { fundInIndex, fundSubOk } from './indexes.js';
import { rankFunds } from './ranking.js';
import { nameKey, cleanName, tidyFundName } from './names.js';
import { stockRanking } from './stocks.js';
import { defaultIdFor, filterName, fundScope, stockScope } from './filters.js';

export const shortFund = (n) => tidyFundName(String(n || '').replace(/\s*\((direct|regular)[^)]*\)/i, '').replace(/\s+(plan|option)\s*[-–]?\s*growth$/i, ''));
const shortMonth = (m) => `${monthLabel(m).slice(0, 3)} ${m.slice(0, 4)}`;

export const STOCK_TOP = 50; // stocks keep their top 50 each month; funds their top 10
export function stockSnapshot(S, ds, mkt, month, extra = {}) {
  const scope = stockScope(mkt), id = defaultIdFor(S, scope);
  const r = stockRanking(S, ds, mkt, id);
  const rows = r.ranked.filter((o) => o.score !== null).slice(0, STOCK_TOP).map((o) => ({
    id: String((r.tickerCol && o[r.tickerCol]) || o[r.nameCol]), name: String(o[r.nameCol] ?? ''), ticker: r.tickerCol ? String(o[r.tickerCol] ?? '') : '', key: o.__key, score: o.score,
  }));
  return { month, scope, filterId: id, filterName: filterName(S, scope, id), dataAsOf: String(ds.meta?.uploadedAt || ds.builtAt || '').slice(0, 10), universe: r.universe,
    pick: mkt === 'us' ? (S.settings.usBasket || []).map((x) => x.key).join('||').slice(0, 300) : '', rows, ...extra };
}

export function fundSnapshot(ctx, slot, month) {
  const { S } = ctx;
  const scope = fundScope(slot), id = defaultIdFor(S, scope);
  const ranked = ctx.rankedFor(slot);
  return { month, scope, filterId: id, filterName: filterName(S, scope, id), dataAsOf: String(S.meta?.lastRefresh || '').slice(0, 10), universe: ranked.length,
    pick: ctx.chosenFund(slot).fund?.code || '', rows: ranked.filter((f) => f.score !== null).slice(0, 10).map((f) => ({ id: String(f.code), name: shortFund(f.name), score: f.score })) };
}

const same = (a, b) => a && b && a.filterId === b.filterId && a.pick === b.pick && a.dataAsOf === b.dataAsOf && JSON.stringify(a.rows.map((r) => [r.id, r.score])) === JSON.stringify(b.rows.map((r) => [r.id, r.score]));

// Save this month's top 10s (only the ones that changed). kinds: any of 'mf', 'in', 'us'.
let running = null;
export function captureRankHistory(ctx, kinds = ['mf', 'in', 'us']) {
  if (running) return running;
  running = (async () => {
    const { S } = ctx, month = thisMonth();
    const snaps = [];
    if (kinds.includes('mf') && S.funds?.length) for (const slot of ctx.FUND_SLOTS) snaps.push(fundSnapshot(ctx, slot, month));
    for (const mkt of ['in', 'us']) {
      if (!kinds.includes(mkt)) continue;
      try { snaps.push(stockSnapshot(S, await loadDataset(mkt), mkt, month)); } catch { /* no data loaded for this market */ }
    }
    const keep = snaps.filter((x) => x.rows.length);
    if (!keep.length) return 0;
    const { snapshots } = await api('GET', '/api/rank-history');
    const old = new Map(snapshots.filter((x) => x.month === month).map((x) => [x.scope, x]));
    const changed = keep.filter((x) => !same(x, old.get(x.scope)));
    if (changed.length) await api('PUT', '/api/rank-history', { snapshots: changed });
    return changed.length;
  })().finally(() => { running = null; });
  return running;
}

// ---------------------------------------------------------------- past fund rankings, rebuilt
// The refresh script stores each past month's fund figures (returns, risk, age) worked out from NAV history.
// Costs and Tickertape columns come from that month's old Tickertape export when you load one; otherwise
// today's costs are used and Tickertape columns are left out.
const NAV_KEYS = ['ret3m', 'ret6m', 'ret1y', 'cagr3', 'cagr5', 'cagr10', 'rolling3Avg', 'rolling3Min', 'sharpe', 'sortino', 'volatility', 'maxDrawdown', 'trackingError', 'fromAth', 'ageYears'];
const FACT_KEYS = ['expenseRatio', 'aum', 'exitLoad', 'alpha', 'peRatio', 'ytm'];

// From an old Tickertape fund export: { code: { expenseRatio, aum, ..., 'tt:<col>': value } } for Vithai's funds
export function ttOverrides(ctx, ds, merged, mapping) {
  const facts = new Map(mfFactsRows(merged, mapping).map((r) => [nameKey(r.name), r.facts]));
  const nameCol = ds.keys?.name;
  const numCols = ds.columns.filter((c) => c.type === 'num' && c.label !== nameCol).map((c) => c.label);
  const byName = new Map();
  for (const o of ds.objects) { const n = o[nameCol]; if (n && !/\(/.test(String(n))) byName.set(nameKey(n), o); }
  const out = {};
  for (const f of ctx.S.funds) {
    const k = nameKey(cleanName(f.name)), o = byName.get(k), fa = facts.get(k);
    if (!o && !fa) continue;
    const x = {};
    if (fa) for (const key of FACT_KEYS) if (fa[key] !== null && fa[key] !== undefined) x[key] = fa[key];
    for (const c of numCols) { let v = o ? o[c] : null; v = typeof v === 'number' && isFinite(v) ? v : null; if (v === 0 && ctx.TT_METRICS()[`tt:${c}`]?.dir === 'asc') v = null; x[`tt:${c}`] = v; }
    out[f.code] = x;
  }
  return out;
}

export function fundSnapshotAsOf(ctx, slot, month, hist, tt = null, src = '') {
  const { S } = ctx, scope = fundScope(slot), id = defaultIdFor(S, scope);
  const cfg = ctx.slotConfig(slot, id);
  const rows = S.funds.filter((f) => f.slot === slot && hist.funds[f.code]).map((f) => {
    const o = { ...f };
    for (const k of NAV_KEYS) o[k] = hist.funds[f.code][k] ?? null;
    for (const k of Object.keys(o)) if (k.startsWith('tt:')) o[k] = null; // today's Tickertape columns don't apply to a past month
    if (tt?.[f.code]) Object.assign(o, tt[f.code]);
    return o;
  });
  const eligible = rows.filter((f) => !ctx.isExcluded(f) && (f.ageYears ?? 0) >= cfg.minAge
    && fundSubOk(f, cfg) && fundInIndex(f, cfg.index));
  const ranked = rankFunds(eligible, cfg.criteria, ctx.TT_METRICS());
  return { month, scope, filterId: id, filterName: filterName(S, scope, id), dataAsOf: hist.asOf || '', universe: eligible.length, backfilled: true, rebuilt: tt ? 'export' : 'nav', pick: '', src,
    rows: ranked.filter((f) => f.score !== null).slice(0, 10).map((f) => ({ id: String(f.code), name: shortFund(f.name), score: f.score })) };
}

// Rebuild fund rankings for past months that have no snapshot taken at the time.
// only = [months] to limit; tt = { month: overrides } from old exports (always used, even over an earlier rebuild).
export async function rebuildFundHistory(ctx, { only = null, tt = {}, src = {} } = {}) {
  const [{ months }, { snapshots }] = await Promise.all([api('GET', '/api/fund-history'), api('GET', '/api/rank-history')]);
  const live = new Set(snapshots.filter((x) => x.scope.startsWith('fund:') && !x.backfilled).map((x) => `${x.month}|${x.scope}`));
  const todo = months.map((m) => m.month).filter((m) => m < thisMonth() && (!only || only.includes(m)));
  const out = [];
  for (const month of todo) {
    const hist = await api('GET', `/api/fund-history/${month}`);
    for (const slot of ctx.FUND_SLOTS) {
      if (live.has(`${month}|${fundScope(slot)}`)) continue; // keep what was saved at the time
      const snap = fundSnapshotAsOf(ctx, slot, month, hist, tt[month] || null, src[month] || '');
      if (snap.rows.length) out.push(snap);
    }
  }
  for (let i = 0; i < out.length; i += 20) await api('PUT', '/api/rank-history', { snapshots: out.slice(i, i + 20) });
  return { months: [...new Set(out.map((x) => x.month))], saved: out.length, available: months.length };
}

// ---------------------------------------------------------------- household archives
// The household admin's uploads are kept per month (old exports, and each month's live import). Every member's
// Rank history is filled from them with that member's own filter: missing months are added, and months made
// from an earlier upload are redone. Months saved live at the time are kept as they were.
const tried = new Set(); // don't retry the same archive twice in a session if it ranks nothing
let syncing = null;
export function syncFromArchives(ctx, { only = null } = {}) {
  if (syncing && !only) return syncing;
  const job = (async () => {
    const { S } = ctx, now = thisMonth(), out = { stocks: [], funds: null };
    let archives;
    try { ({ archives } = await api('GET', '/api/archives')); } catch { archives = { mf: {}, in: {}, us: {} }; }
    const [{ snapshots }, fh] = await Promise.all([api('GET', '/api/rank-history'), api('GET', '/api/fund-history').catch(() => ({ months: [] }))]);
    const snap = new Map(snapshots.map((x) => [`${x.month}|${x.scope}`, x]));
    const want = (m) => m < now && (!only || only.includes(m));
    // stocks
    const save = [];
    for (const mkt of ['in', 'us']) {
      for (const [month, meta] of Object.entries(archives[mkt] || {})) {
        if (!want(month)) continue;
        const have = snap.get(`${month}|${stockScope(mkt)}`), id = `${mkt}|${month}|${meta.uploadedAt}`;
        if (have && !(have.backfilled && have.src !== meta.uploadedAt)) continue;
        if (tried.has(id) && !only) continue;
        tried.add(id);
        try {
          const ds = await loadArchive(mkt, month);
          const x = stockSnapshot(S, ds, mkt, month, { backfilled: true, src: meta.uploadedAt, pick: '', dataAsOf: meta.old ? '' : String(meta.uploadedAt).slice(0, 10) });
          if (x.rows.length) save.push(x);
          out.stocks.push({ mkt, month, rows: x.rows.length, filterName: x.filterName });
        } catch { /* skip this month */ }
      }
    }
    if (save.length) await api('PUT', '/api/rank-history', { snapshots: save });
    // funds: months with month-end figures and no snapshot yet, or with a (newer) Tickertape export for that month
    const fundMonths = (fh.months || []).map((m) => m.month).filter(want);
    const todo = [], tt = {}, src = {};
    for (const month of fundMonths) {
      const mine = snapshots.filter((x) => x.month === month && x.scope.startsWith('fund:'));
      const meta = archives.mf?.[month];
      const stale = meta && mine.some((x) => x.backfilled && x.src !== meta.uploadedAt);
      if (mine.length && !stale && !only) continue;
      if (meta) { try { tt[month] = await loadArchive('mf', month); src[month] = meta.uploadedAt; } catch { /* use NAV figures only */ } }
      todo.push(month);
    }
    if (todo.length) out.funds = await rebuildFundHistory(ctx, { only: todo, tt, src });
    out.archives = archives;
    return out;
  })();
  if (!only) syncing = job.finally(() => { syncing = null; });
  return job;
}

// ---------------------------------------------------------------- the page
let state = { scope: null, months: 6, top: 50 };

export async function renderHistory(main, ctx) {
  const { S } = ctx;
  const scopes = [...ctx.FUND_SLOTS.map((k) => [fundScope(k), `${ctx.SLOTS[k].short || ctx.SLOTS[k].label}`, 'fund']), [stockScope('in'), 'Indian stocks', 'in'], [stockScope('us'), 'US stocks', 'us']];
  main.innerHTML = '<div class="boot" style="height:200px">Loading rank history…</div>';
  try { await captureRankHistory(ctx); } catch { /* show what we have */ }
  let archives = { mf: {}, in: {}, us: {} };
  try { archives = (await syncFromArchives(ctx)).archives || archives; } catch (e) { console.warn('Rank history: could not fill from household data', e); }
  const [{ snapshots }, { transactions }, fh] = await Promise.all([api('GET', '/api/rank-history'), api('GET', '/api/transactions'), api('GET', '/api/fund-history').catch(() => ({ months: [] }))]);
  const fundMonths = (fh.months || []).filter((m) => m.month < thisMonth());
  const byScope = (sc) => snapshots.filter((x) => x.scope === sc).sort((a, b) => b.month.localeCompare(a.month));
  if (!state.scope || !scopes.some(([sc]) => sc === state.scope)) state.scope = (scopes.find(([sc]) => byScope(sc).length) || scopes[0])[0];
  const [, label, kind] = scopes.find(([sc]) => sc === state.scope);
  const N = kind === 'fund' ? 10 : state.top;
  const list = byScope(state.scope).slice(0, state.months).map((x) => ({ ...x, rows: x.rows.slice(0, N), allRows: x.rows }));
  const months = list.map((x) => x.month);
  // what you actually chose / bought each month
  const plans = Object.fromEntries(await Promise.all((kind === 'fund' ? months : []).map(async (m) => [m, (await api('GET', `/api/plans/${m}`).catch(() => ({}))).plan])));
  const niftyName = Object.fromEntries((S.nifty || []).map((n) => [n.symbol, n.name]));
  const pickSet = (snap) => {
    const m = snap.month, txm = transactions.filter((t) => t.month === m);
    if (kind === 'fund') {
      const slot = state.scope.slice(5);
      const line = plans[m]?.lines?.find((l) => l.slot === slot);
      const bought = txm.filter((t) => t.slot === slot).map((t) => String(t.assetId));
      return { ids: new Set([...(line ? [String(line.assetId)] : [snap.pick]), ...bought].filter(Boolean)), from: line || bought.length ? 'plan' : 'top pick' };
    }
    if (kind === 'in') {
      const syms = txm.filter((t) => t.slot === 'nifty50').map((t) => t.assetId);
      return { ids: new Set(syms), names: new Set(syms.map((s) => companyKey(niftyName[s] || s))), from: 'bought' };
    }
    return { keys: new Set([...txm.filter((t) => t.slot === 'usstocks').map((t) => t.assetId), ...String(snap.pick || '').split('||').filter(Boolean)]), from: 'basket' };
  };
  const isPick = (p, r) => (p.ids && (p.ids.has(r.id) || p.ids.has(r.ticker))) || (p.names && p.names.has(companyKey(r.name))) || (p.keys && p.keys.has(r.key));
  const picks = list.map(pickSet);
  const rankIn = (snap, id) => { const i = snap?.allRows.findIndex((r) => r.id === id); return i >= 0 ? i + 1 : null; }; // vs last month's full list

  // summary
  const latest = list[0], prev = list[1];
  const inAll = list.length > 1 ? latest.rows.filter((r) => list.every((s) => s.rows.some((x) => x.id === r.id))) : [];
  // compare only as deep as both months go (older months may have kept fewer entries)
  const depth = prev ? Math.min(N, prev.allRows.length, latest.allRows.length) : 0;
  const newIn = prev ? latest.rows.slice(0, depth).filter((r) => !prev.allRows.some((x) => x.id === r.id)) : [];
  const dropped = prev ? prev.rows.slice(0, depth).filter((r) => !latest.allRows.some((x) => x.id === r.id)) : [];
  const filters = [...new Set(list.map((s) => s.filterName))];
  const chips = (rows, link = true) => `${rows.slice(0, 16).map((r) => `<span class="chip" ${link ? `data-hl="${esc(r.id)}"` : ''}>${esc(r.name)}</span>`).join('')}${rows.length > 16 ? `<span class="muted"> +${rows.length - 16} more</span>` : ''}`;
  const short10 = kind !== 'fund' && N > 10 && list.some((x) => x.allRows.length > 0 && x.allRows.length <= 10);
  const shared = (s) => kind !== 'fund' && archives[kind]?.[s.month];
  const removable = (s) => s.backfilled && kind !== 'fund' && (!shared(s) || S.me.role === 'admin');
  const pickOutside = (snap, p) => {
    if (kind !== 'fund') return '';
    const id = [...p.ids][0];
    if (!id || snap.rows.some((r) => r.id === id)) return '';
    const f = S.funds.find((x) => String(x.code) === id);
    return `<div class="rh-out">★ ${esc(shortFund(f?.name || id))}<small>your ${p.from === 'plan' ? 'plan' : 'pick'} · not in top 10</small></div>`;
  };

  main.innerHTML = `
    <div class="page-head"><div><h2>${esc(ctx.mine)} rank history</h2><p>Each screener's top picks month by month (top 10 funds, top 50 stocks), ranked by your default filter for that page (or Vithai's default when you haven't set one). ★ marks what you picked or bought that month.</p></div></div>
    <div class="toolbar"><div class="seg" id="rhscope">${scopes.map(([sc, l]) => `<button data-sc="${sc}" class="${sc === state.scope ? 'on' : ''}">${esc(l)}${byScope(sc).length ? '' : ' <span class="muted">·</span>'}</button>`).join('')}</div>
      <div class="grow"></div>
      ${kind === 'fund' ? '' : `<label class="note">Top <select class="input" id="rhtop" style="width:auto;display:inline-block;padding:5px 8px">${[10, 25, 50].map((n) => `<option ${state.top === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`}
      <label class="note">Show <select class="input" id="rhmonths" style="width:auto;display:inline-block;padding:5px 8px">${[3, 6, 12, 24].map((n) => `<option ${state.months === n ? 'selected' : ''}>${n}</option>`).join('')}</select> months</label></div>
    ${list.length ? `
      ${list.length > 1 ? `<div class="hstats rh-sum">
        <div class="hstat"><div class="k">🏅 Top ${N} every month</div><div class="rh-names">${inAll.length ? chips(inAll) : '<span class="muted">None stayed in all ' + list.length + ' months</span>'}</div></div>
        <div class="hstat"><div class="k">🆕 New since ${esc(shortMonth(prev.month))}</div><div class="rh-names">${newIn.length ? chips(newIn) : '<span class="muted">No changes</span>'}</div></div>
        <div class="hstat"><div class="k">⬇️ Dropped out</div><div class="rh-names">${dropped.length ? chips(dropped, false) : '<span class="muted">None</span>'}</div></div>
      </div>` : ''}
      ${short10 ? '<p class="note">Some earlier months only kept their top 10 (saved before stocks kept 50). Reload those months\' old exports on the Data page to fill in the top 50.</p>' : ''}
      ${filters.length > 1 ? `<p class="note warn">Different filters were used across these months (${filters.map(esc).join(', ')}), so the rankings aren't exactly like for like.</p>` : ''}
      <div class="card" style="padding:0;overflow:hidden"><div class="tablewrap rh-wrap" style="border:0;border-radius:0"><table data-nosort class="t rh ${N > 10 ? 'compact' : ''}">
        <thead><tr><th class="rh-rank">#</th>${list.map((s) => `<th><div class="rh-mh"><b>${esc(shortMonth(s.month))}</b>${s.month === thisMonth() ? ' <span class="badge good">now</span>' : ''}${s.rebuilt === 'nav' ? ' <span class="badge gold" title="Rebuilt from NAV history with today\'s filter; costs (expense ratio, AUM) are today\'s and Tickertape columns are left out">rebuilt</span>' : s.rebuilt === 'export' ? ' <span class="badge gold" title="Rebuilt from NAV history plus that month\'s Tickertape export, with today\'s filter">rebuilt + export</span>' : s.backfilled ? ` <span class="badge gold" title="Ranked with your filter from ${s.dataAsOf ? 'that month\'s import' : 'an old export'}">${s.dataAsOf ? 'from import' : 'old export'}</span>` : ''}</div>
          <div class="rh-sub">${s.filterId === 'vithai' ? 'Vithai default' : `★ ${esc(s.filterName)}`}${s.dataAsOf ? ` · data ${esc(new Date(s.dataAsOf).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))}` : ''}</div>
          ${removable(s) ? `<button class="linkbtn rh-del" data-del="${esc(s.month)}">remove</button>` : ''}</th>`).join('')}</tr></thead>
        <tbody>${Array.from({ length: Math.max(1, ...list.map((x) => x.rows.length)) }, (_, i) => `<tr><td class="rh-rank">${i + 1}</td>${list.map((s, j) => {
          const r = s.rows[i];
          if (!r) return '<td></td>';
          const was = rankIn(list[j + 1], r.id);
          const mv = !list[j + 1] ? '' : was === null && i + 1 > list[j + 1].allRows.length ? '' : was === null ? '<span class="mv new">new</span>' : was > i + 1 ? `<span class="mv up">▲${was - i - 1}</span>` : was < i + 1 ? `<span class="mv down">▼${i + 1 - was}</span>` : '<span class="mv same">=</span>';
          const pk = isPick(picks[j], r);
          return `<td><div class="rh-cell ${pk ? 'pick' : ''}" data-id="${esc(r.id)}" title="${esc(r.name)}${r.ticker ? ` (${esc(r.ticker)})` : ''}">${pk ? '<span class="star">★</span>' : ''}<span class="rh-n">${esc(r.name)}</span><span class="rh-m">${r.score !== null ? num(r.score, 1) : '–'} ${mv}</span></div></td>`;
        }).join('')}</tr>`).join('')}
        ${kind === 'fund' ? `<tr class="rh-foot"><td class="rh-rank"></td>${list.map((s, j) => `<td>${pickOutside(s, picks[j])}</td>`).join('')}</tr>` : ''}</tbody></table></div></div>
      <p class="note">Score out of 100 · ▲▼ places moved since the month before · <b>new</b> entered the top 10 · click a name to follow it across months.
        ${kind === 'fund' ? '★ is the fund in your plan or bought that month (or the top pick then if you had no plan).' : kind === 'in' ? '★ is a stock you bought that month in your Nifty 50 plan.' : '★ is a stock in your US basket or bought that month.'}</p>`
    : `<div class="card"><h3>No history for ${esc(label)} yet</h3><p class="sub">Vithai saves this month's top 10 for every screener whenever you use the app${kind === 'fund' ? '' : ' after your data is loaded'}, and keeps each month once it ends. Come back after your next monthly import to compare.</p></div>`}
    <div class="card"><h3>Earlier months</h3>
      <p class="sub"><b>Funds:</b> ${fundMonths.length ? `month-end fund figures are available for ${fundMonths.length} past months (${esc(shortMonth(fundMonths.at(-1).month))} to ${esc(shortMonth(fundMonths[0].month))}). <b>Rebuild fund history</b> ranks each of those months with your current filter for every fund section. Returns and risk are worked out from each fund's NAV history up to that month's end; costs (expense ratio, AUM) are today's unless you load that month's Tickertape fund export as below. Funds that have since closed or merged can't appear. Months saved at the time are never overwritten; months with no snapshot are filled in automatically when you open this page.` : 'past months appear here after the refresh script next runs (it now also works out month-end figures for the last 12 months) and the database update is in place.'}</p>
      <p class="sub"><b>Stocks, and fund costs:</b> ${S.me.role === 'admin' ? `if you kept older Tickertape exports, on the <a href="#/data">Data</a> page choose the files; the next step has <b>"These are older exports, for Rank history only"</b> (ticked) and the month they're from.` : 'your household admin can add older Tickertape exports on the Data page.'} Each month's data is shared with everyone in your household, the same way as the fund figures, and each person's history is ranked with their own default filter, with their own picks. Every monthly import is kept too, so a month you didn't open Vithai still shows up. Your current data isn't changed.</p>
      <div class="row tight" style="flex-wrap:wrap">${fundMonths.length ? '<button class="btn primary" id="rhrebuild">Rebuild fund history</button>' : ''}${S.me.role === 'admin' ? '<a class="btn" href="#/data">Add an older month</a>' : ''}<button class="btn ghost" id="rhnow">Update this month now</button></div></div>`;

  main.querySelectorAll('[data-sc]').forEach((b) => (b.onclick = () => { state.scope = b.dataset.sc; renderHistory(main, ctx); }));
  main.querySelector('#rhtop')?.addEventListener('change', (e) => { state.top = +e.target.value; renderHistory(main, ctx); });
  main.querySelector('#rhmonths').onchange = (e) => { state.months = +e.target.value; renderHistory(main, ctx); };
  const hl = (id) => { const on = !main.querySelector(`.rh-cell.hl[data-id="${CSS.escape(id)}"]`); main.querySelectorAll('.rh-cell.hl').forEach((c) => c.classList.remove('hl')); if (on) main.querySelectorAll(`.rh-cell[data-id="${CSS.escape(id)}"]`).forEach((c) => c.classList.add('hl')); };
  main.querySelectorAll('.rh-cell').forEach((c) => (c.onclick = () => hl(c.dataset.id)));
  main.querySelectorAll('[data-hl]').forEach((c) => (c.onclick = () => hl(c.dataset.hl)));
  main.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
    const m = b.dataset.del, sh = archives[kind]?.[m];
    if (!confirm(sh ? `Remove the ${monthLabel(m)} ${label} export for everyone in your household? Their ${monthLabel(m)} ${label} rankings made from it go too.` : `Remove the ${monthLabel(m)} snapshot for ${label}?`)) return;
    if (sh) await api('DELETE', `/api/archives/${kind}/${m}`);
    else await api('DELETE', '/api/rank-history', { month: m, scope: state.scope });
    toast('Removed'); renderHistory(main, ctx);
  }));
  main.querySelector('#rhrebuild')?.addEventListener('click', async (e) => {
    e.target.disabled = true; e.target.textContent = 'Rebuilding…';
    try {
      const r = (await syncFromArchives(ctx, { only: fundMonths.map((m) => m.month) })).funds || { saved: 0, months: [] };
      toast(r.saved ? `Rebuilt ${r.months.length} month${r.months.length > 1 ? 's' : ''} of fund rankings` : 'Nothing to rebuild: every month already has a snapshot from the time');
      if (r.saved && !state.scope.startsWith('fund:')) state.scope = `fund:${ctx.FUND_SLOTS[0]}`;
    } catch (err) { toast(err.message); }
    renderHistory(main, ctx);
  });
  main.querySelector('#rhnow').onclick = async () => { const n = await captureRankHistory(ctx); toast(n ? `Updated ${n} screener${n > 1 ? 's' : ''}` : 'Already up to date'); renderHistory(main, ctx); };
}
