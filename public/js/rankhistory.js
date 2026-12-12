// Rank history: each month, keep each screener's top 10 (fund sections, Indian stocks, US stocks) as ranked by
// your default filter for that page (or Vithai's default), so you can see how rankings move between data imports.
// Snapshots for the current month are refreshed as you use the app; once a month ends its snapshot stays as it was.
// Older months can be added from old Tickertape exports on the Data page.
import { api, esc, num, monthLabel, thisMonth, toast } from './util.js';
import { loadDataset, companyKey } from './tickertape.js';
import { stockRanking } from './stocks.js';
import { defaultIdFor, filterName, fundScope, stockScope } from './filters.js';

export const shortFund = (n) => String(n || '').replace(/\s*[-–]\s*(direct|regular)\b.*$/i, '').replace(/\s*\((direct|regular)[^)]*\)/i, '').replace(/\s+(plan|option)\s*[-–]?\s*growth$/i, '').trim();
const shortMonth = (m) => `${monthLabel(m).slice(0, 3)} ${m.slice(0, 4)}`;

export function stockSnapshot(S, ds, mkt, month, extra = {}) {
  const scope = stockScope(mkt), id = defaultIdFor(S, scope);
  const r = stockRanking(S, ds, mkt, id);
  const rows = r.ranked.filter((o) => o.score !== null).slice(0, 10).map((o) => ({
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

// ---------------------------------------------------------------- the page
let state = { scope: null, months: 6 };

export async function renderHistory(main, ctx) {
  const { S } = ctx;
  const scopes = [...ctx.FUND_SLOTS.map((k) => [fundScope(k), `${ctx.SLOTS[k].short || ctx.SLOTS[k].label}`, 'fund']), [stockScope('in'), 'Indian stocks', 'in'], [stockScope('us'), 'US stocks', 'us']];
  main.innerHTML = '<div class="boot" style="height:200px">Loading rank history…</div>';
  try { await captureRankHistory(ctx); } catch { /* show what we have */ }
  const [{ snapshots }, { transactions }] = await Promise.all([api('GET', '/api/rank-history'), api('GET', '/api/transactions')]);
  const byScope = (sc) => snapshots.filter((x) => x.scope === sc).sort((a, b) => b.month.localeCompare(a.month));
  if (!state.scope || !scopes.some(([sc]) => sc === state.scope)) state.scope = (scopes.find(([sc]) => byScope(sc).length) || scopes[0])[0];
  const [, label, kind] = scopes.find(([sc]) => sc === state.scope);
  const list = byScope(state.scope).slice(0, state.months);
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
  const rankIn = (snap, id) => { const i = snap?.rows.findIndex((r) => r.id === id); return i >= 0 ? i + 1 : null; };

  // summary
  const latest = list[0], prev = list[1];
  const inAll = list.length > 1 ? latest.rows.filter((r) => list.every((s) => s.rows.some((x) => x.id === r.id))) : [];
  const newIn = prev ? latest.rows.filter((r) => !prev.rows.some((x) => x.id === r.id)) : [];
  const dropped = prev ? prev.rows.filter((r) => !latest.rows.some((x) => x.id === r.id)) : [];
  const filters = [...new Set(list.map((s) => s.filterName))];
  const pickOutside = (snap, p) => {
    if (kind !== 'fund') return '';
    const id = [...p.ids][0];
    if (!id || snap.rows.some((r) => r.id === id)) return '';
    const f = S.funds.find((x) => String(x.code) === id);
    return `<div class="rh-out">★ ${esc(shortFund(f?.name || id))}<small>your ${p.from === 'plan' ? 'plan' : 'pick'} · not in top 10</small></div>`;
  };

  main.innerHTML = `
    <div class="page-head"><div><h2>${esc(ctx.mine)} rank history</h2><p>Each screener's top 10, month by month, ranked by your default filter for that page (or Vithai's default when you haven't set one). ★ marks what you picked or bought that month.</p></div></div>
    <div class="toolbar"><div class="seg" id="rhscope">${scopes.map(([sc, l]) => `<button data-sc="${sc}" class="${sc === state.scope ? 'on' : ''}">${esc(l)}${byScope(sc).length ? '' : ' <span class="muted">·</span>'}</button>`).join('')}</div>
      <div class="grow"></div>
      <label class="note">Show <select class="input" id="rhmonths" style="width:auto;display:inline-block;padding:5px 8px">${[3, 6, 12, 24].map((n) => `<option ${state.months === n ? 'selected' : ''}>${n}</option>`).join('')}</select> months</label></div>
    ${list.length ? `
      ${list.length > 1 ? `<div class="hstats rh-sum">
        <div class="hstat"><div class="k">🏅 Top 10 every month</div><div class="rh-names">${inAll.length ? inAll.map((r) => `<span class="chip" data-hl="${esc(r.id)}">${esc(r.name)}</span>`).join('') : '<span class="muted">None stayed in all ' + list.length + ' months</span>'}</div></div>
        <div class="hstat"><div class="k">🆕 New since ${esc(shortMonth(prev.month))}</div><div class="rh-names">${newIn.length ? newIn.map((r) => `<span class="chip" data-hl="${esc(r.id)}">${esc(r.name)}</span>`).join('') : '<span class="muted">No changes</span>'}</div></div>
        <div class="hstat"><div class="k">⬇️ Dropped out</div><div class="rh-names">${dropped.length ? dropped.map((r) => `<span class="chip">${esc(r.name)}</span>`).join('') : '<span class="muted">None</span>'}</div></div>
      </div>` : ''}
      ${filters.length > 1 ? `<p class="note warn">Different filters were used across these months (${filters.map(esc).join(', ')}), so the rankings aren't exactly like for like.</p>` : ''}
      <div class="card" style="padding:0;overflow:hidden"><div class="tablewrap rh-wrap" style="border:0;border-radius:0"><table class="t rh">
        <thead><tr><th class="rh-rank">#</th>${list.map((s) => `<th><div class="rh-mh"><b>${esc(shortMonth(s.month))}</b>${s.month === thisMonth() ? ' <span class="badge good">now</span>' : ''}${s.backfilled ? ' <span class="badge gold" title="Added from an old export, ranked with today\'s filter">old export</span>' : ''}</div>
          <div class="rh-sub">${s.filterId === 'vithai' ? 'Vithai default' : `★ ${esc(s.filterName)}`}${s.dataAsOf ? ` · data ${esc(new Date(s.dataAsOf).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))}` : ''}</div>
          ${s.backfilled ? `<button class="linkbtn rh-del" data-del="${esc(s.month)}">remove</button>` : ''}</th>`).join('')}</tr></thead>
        <tbody>${Array.from({ length: 10 }, (_, i) => `<tr><td class="rh-rank">${i + 1}</td>${list.map((s, j) => {
          const r = s.rows[i];
          if (!r) return '<td></td>';
          const was = rankIn(list[j + 1], r.id);
          const mv = !list[j + 1] ? '' : was === null ? '<span class="mv new">new</span>' : was > i + 1 ? `<span class="mv up">▲${was - i - 1}</span>` : was < i + 1 ? `<span class="mv down">▼${i + 1 - was}</span>` : '<span class="mv same">=</span>';
          const pk = isPick(picks[j], r);
          return `<td><div class="rh-cell ${pk ? 'pick' : ''}" data-id="${esc(r.id)}" title="${esc(r.name)}${r.ticker ? ` (${esc(r.ticker)})` : ''}">${pk ? '<span class="star">★</span>' : ''}<span class="rh-n">${esc(r.name)}</span><span class="rh-m">${r.score !== null ? num(r.score, 1) : '–'} ${mv}</span></div></td>`;
        }).join('')}</tr>`).join('')}
        ${kind === 'fund' ? `<tr class="rh-foot"><td class="rh-rank"></td>${list.map((s, j) => `<td>${pickOutside(s, picks[j])}</td>`).join('')}</tr>` : ''}</tbody></table></div></div>
      <p class="note">Score out of 100 · ▲▼ places moved since the month before · <b>new</b> entered the top 10 · click a name to follow it across months.
        ${kind === 'fund' ? '★ is the fund in your plan or bought that month (or the top pick then if you had no plan).' : kind === 'in' ? '★ is a stock you bought that month in your Nifty 50 plan.' : '★ is a stock in your US basket or bought that month.'}</p>`
    : `<div class="card"><h3>No history for ${esc(label)} yet</h3><p class="sub">Vithai saves this month's top 10 for every screener whenever you use the app${kind === 'fund' ? '' : ' after your data is loaded'}, and keeps each month once it ends. Come back after your next monthly import to compare.</p></div>`}
    <div class="card"><h3>Earlier months</h3><p class="sub">History starts from when this feature was added. If you kept older Tickertape exports for Indian or US stocks, you can add those months: on the <a href="#/data">Data</a> page tick <b>"These are older exports, for rank history only"</b>, choose the month, and load the files as usual. They're ranked with your current filter and don't replace your current data. Fund rankings can't be rebuilt for past months, because they use that month's NAV history.</p>
      <div class="row tight"><a class="btn" href="#/data">Add an older month</a><button class="btn ghost" id="rhnow">Update this month now</button></div></div>`;

  main.querySelectorAll('[data-sc]').forEach((b) => (b.onclick = () => { state.scope = b.dataset.sc; renderHistory(main, ctx); }));
  main.querySelector('#rhmonths').onchange = (e) => { state.months = +e.target.value; renderHistory(main, ctx); };
  const hl = (id) => { const on = !main.querySelector(`.rh-cell.hl[data-id="${CSS.escape(id)}"]`); main.querySelectorAll('.rh-cell.hl').forEach((c) => c.classList.remove('hl')); if (on) main.querySelectorAll(`.rh-cell[data-id="${CSS.escape(id)}"]`).forEach((c) => c.classList.add('hl')); };
  main.querySelectorAll('.rh-cell').forEach((c) => (c.onclick = () => hl(c.dataset.id)));
  main.querySelectorAll('[data-hl]').forEach((c) => (c.onclick = () => hl(c.dataset.hl)));
  main.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
    if (!confirm(`Remove the ${monthLabel(b.dataset.del)} snapshot for ${label}?`)) return;
    await api('DELETE', '/api/rank-history', { month: b.dataset.del, scope: state.scope }); toast('Removed'); renderHistory(main, ctx);
  }));
  main.querySelector('#rhnow').onclick = async () => { const n = await captureRankHistory(ctx); toast(n ? `Updated ${n} screener${n > 1 ? 's' : ''}` : 'Already up to date'); renderHistory(main, ctx); };
}
