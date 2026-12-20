// Indian and US stock dashboards, built from the Tickertape stock screener exports.
import { esc, num, toast, openModal, possessive } from './util.js';
import { stockIndexTest, stockIndexOptions } from './indexes.js';
import { metricPicker, guessGroup } from './picker.js';
import { stockScope, viewIdFor, filterById, defaultIdFor, filterBarHTML, filterActionsHTML, wireFilterBar, filterName } from './filters.js';
import { rankRows } from './ranking.js';
import { loadDataset, companyKey, keyFieldsFor } from './tickertape.js';

const LABEL = { in: 'Indian stocks', us: 'US stocks' };

// Lower-is-better guess for a metric from its name; you can flip it in the criteria panel
export function guessDir(label) {
  return /\b(pe|pb|ps|peg|ev|debt|volatility|beta|premium|pledge|days|away from|price ?\/|payout|cost of goods|drawdown)\b/i.test(label) ? 'asc' : 'desc';
}

// Default criteria come from the "ranking" key fields matched at import (ROE, ROCE, growth, margin,
// debt, PE, 1Y return). Fields your data doesn't have are listed so you know what's left out.
function defaultCriteria(ds, numCols) {
  const out = [], missing = [];
  for (const f of keyFieldsFor(ds.kind).filter((x) => x.rank)) {
    const label = ds.keys?.[f.id];
    if (label && numCols.includes(label)) out.push([label, f.rank[0], f.rank[1]]);
    else missing.push(f.label);
  }
  return { criteria: out, missing };
}

// The ranking a stock page shows under a given filter ('vithai', one of yours, or the page default),
// without drawing the page. Used for rank history snapshots.
export function stockRanking(S, ds, mkt, filterId = defaultIdFor(S, stockScope(mkt))) {
  const numCols = ds.columns.filter((c) => c.type === 'num').map((c) => c.label);
  const K = ds.keys || {};
  const saved = filterId === 'vithai' ? {} : filterById(S, stockScope(mkt), filterId)?.cfg || {};
  const criteria = (saved.criteria || defaultCriteria(ds, numCols).criteria).filter(([l]) => numCols.includes(l));
  const topN = saved.topN ?? 500, sectors = saved.sectors || [];
  const mcapCol = K.marketCap && numCols.includes(K.marketCap) ? K.marketCap : null;
  let rows = ds.objects;
  const inIdx = stockIndexTest(S, mkt, saved.index || '', K.ticker, K.name || ds.columns[0].label);
  if (inIdx) rows = rows.filter(inIdx);
  if (K.sector && sectors.length) rows = rows.filter((o) => sectors.includes(o[K.sector]));
  if (mcapCol && topN > 0) rows = [...rows].sort((a, b) => (b[mcapCol] ?? -1) - (a[mcapCol] ?? -1)).slice(0, topN);
  return { ranked: rankRows(rows, criteria), nameCol: K.name || ds.columns[0].label, tickerCol: K.ticker || null, universe: rows.length };
}

export async function renderStocks(main, mkt, ctx) {
  const { S, saveSettings } = ctx;
  main.innerHTML = `<div class="boot" style="height:200px">Loading ${LABEL[mkt]}…</div>`;
  let ds;
  try { ds = await loadDataset(mkt); } catch (e) {
    main.innerHTML = `<div class="page-head"><div><h2>${esc(possessive(ctx.S.me.name))} ${LABEL[mkt]}</h2></div></div>
      <div class="card"><h3>No ${LABEL[mkt]} data yet</h3><p class="sub">${esc(e.message)}</p>
      <a class="btn primary" href="#/data">Go to Data</a></div>`;
    return;
  }
  const cols = ds.columns.map((c) => c.label);
  const numCols = ds.columns.filter((c) => c.type === 'num').map((c) => c.label);
  const K = ds.keys || {};
  const nameCol = K.name || cols[0];
  const sectorCol = K.sector || null;
  const tickerCol = K.ticker || null;
  const mcapCol = K.marketCap && numCols.includes(K.marketCap) ? K.marketCap : null;
  const priceCol = K.price && numCols.includes(K.price) ? K.price : null;
  const defaults = defaultCriteria(ds, numCols);
  const niftyKeys = new Set((S.nifty || []).map((n) => companyKey(n.name)));
  const niftySymbols = new Set((S.nifty || []).map((n) => n.symbol));

  const scope = stockScope(mkt);
  const viewId = viewIdFor(S, scope);
  const saved = viewId === 'vithai' ? {} : filterById(S, scope, viewId)?.cfg || {};
  const cfg = {
    criteria: (saved.criteria || defaultCriteria(ds, numCols).criteria).map((c) => [...c]),
    topN: saved.topN ?? 500,
    sectors: [...(saved.sectors || [])],
    index: saved.index || '',
  };
  const base = JSON.stringify(cfg);
  const dirty = () => JSON.stringify(cfg) !== base;
  const sectors = sectorCol ? [...new Set(ds.objects.map((o) => o[sectorCol]).filter(Boolean))].sort() : [];
  const usable = () => cfg.criteria.filter(([l]) => numCols.includes(l));
  const unavailable = () => cfg.criteria.filter(([l]) => !numCols.includes(l));
  let search = '', showAll = false, sort = { key: 'rank', dir: 1 };

  const idxOpts = stockIndexOptions(S, mkt, ds.objects, tickerCol, nameCol);
  const universe = () => {
    let rows = ds.objects;
    const inIdx = stockIndexTest(S, mkt, cfg.index, tickerCol, nameCol);
    if (inIdx) rows = rows.filter(inIdx);
    if (sectorCol && cfg.sectors.length) rows = rows.filter((o) => cfg.sectors.includes(o[sectorCol]));
    if (mcapCol && cfg.topN > 0) rows = [...rows].sort((a, b) => (b[mcapCol] ?? -1) - (a[mcapCol] ?? -1)).slice(0, cfg.topN);
    return rows;
  };

  main.innerHTML = `
    <div class="page-head"><div><h2>${esc(possessive(ctx.S.me.name))} ${LABEL[mkt]}</h2><p>${num(ds.rows.length, 0)} stocks · ${ds.columns.length} columns · Tickertape data loaded ${esc(new Date(ds.meta.uploadedAt || ds.builtAt).toLocaleDateString('en-GB', { dateStyle: 'medium' }))}</p></div>
      <div class="grow"></div><a class="btn" href="#/data">Load newer data</a></div>
    ${mkt === 'us' ? basketBox() : ''}
    <div class="funds-layout">
      <div class="card criteria" id="scrit"></div>
      <div>
        <div class="toolbar"><input class="input search" id="ssearch" placeholder="Search company…">
          <label class="toggle"><input type="checkbox" id="sall">Show all rows</label><span class="note" id="scount"></span><span class="sortnote" id="ssort"></span></div>
        <div class="tablewrap" style="max-height:72vh"><table class="t" id="stable"></table></div>
        <p class="note">Data from your Tickertape export. Scores compare each stock's percentile on the ticked metrics within the universe you set. Not investment advice.</p>
      </div>
    </div>`;

  function basketBox() {
    const b = S.settings.usBasket || [];
    return `<div class="pick-box" id="basketbox"><div><b>Your US basket</b> ${b.length ? b.map((x) => `<span class="chip">${esc(x.name)}<button data-rm="${esc(x.key)}" aria-label="Remove">×</button></span>`).join('') : '<span>Empty. Use "Add" on a stock to include it in your monthly US stocks slot.</span>'}</div>
      ${S.settings.usSlot ? '' : '<span class="note">Turn on the US stocks slot in Setup to invest in this basket each month.</span>'}</div>`;
  }
  function wireBasket() {
    document.querySelectorAll('#basketbox [data-rm]').forEach((b) => (b.onclick = async () => {
      await saveSettings({ usBasket: (S.settings.usBasket || []).filter((x) => x.key !== b.dataset.rm) }, 'Removed from basket');
      document.getElementById('basketbox').outerHTML = basketBox(); wireBasket(); drawTable();
    }));
  }
  if (mkt === 'us') wireBasket();

  function drawCriteria() {
    const panel = document.getElementById('scrit');
    const cover = (c) => { const uni = universe(); return uni.length ? uni.filter((o) => typeof o[c] === 'number').length / uni.length : 0; };
    const gone = unavailable();
    delete panel.dataset.fstate;
    panel.innerHTML = `<h3>Ranking criteria</h3><div id="fbarwrap"></div><p class="sub">Each stock's score is the weighted average of its percentile on the metrics you add, within the universe you set.</p>
      ${gone.length ? `<div class="card" style="background:var(--gold-soft);border-color:transparent;padding:12px 14px"><b>Not in your current data</b><p class="note" style="margin:4px 0 8px">These saved metrics aren't in the latest import (renamed or missing), so they're left out of the score.</p>
        ${gone.map(([l], i) => `<div class="row" style="align-items:center;margin-bottom:6px"><span style="flex:1 1 100%;font-size:12.5px">${esc(l)}</span>
          <select class="input" data-swap="${i}" style="padding:3px 6px;font-size:12px"><option value="">Use another column instead…</option>${numCols.map((c) => `<option>${esc(c)}</option>`).join('')}</select>
          <button class="btn small" data-drop="${i}" style="flex:0 0 auto">Remove</button></div>`).join('')}</div>` : ''}
      ${defaults.missing.length ? `<p class="note warn">Default metrics not in your data (left out): ${esc(defaults.missing.join(', '))}. Match them on the Data page if the column was renamed.</p>` : ''}
      <div class="filterbox"><div class="fb-head"><span class="crit-group" style="margin:0">Filters</span><span class="row tight" style="flex:0 0 auto"><button type="button" class="btn small ghost" id="freset" style="display:none" title="Back to this filter's saved settings">↺ Reset</button><button type="button" class="btn small ghost" id="clearfilters" title="All stocks, all sectors">Clear filters</button></span></div>
        ${idxOpts.length || cfg.index ? `<div style="margin-bottom:10px"><label class="f">Index</label><select class="input" id="idxsel"><option value="">All stocks</option>${idxOpts.map(([k, n]) => `<option value="${esc(k)}" ${cfg.index === k ? 'selected' : ''}>${esc(k)} (${n})</option>`).join('')}${cfg.index && !idxOpts.some(([k]) => k === cfg.index) ? `<option value="${esc(cfg.index)}" selected>${esc(cfg.index)} (none in this data)</option>` : ''}</select>
          ${tickerCol ? '' : '<p class="note warn" style="margin:4px 0 0">No ticker column mapped, so only Nifty 50 can be matched (by name). Map the Ticker column on the Data page.</p>'}</div>`
        : `<p class="note" style="margin:0 0 10px">Index filter: the member lists arrive with the next daily data refresh${tickerCol ? '' : ', and need the Ticker column mapped on the Data page'}.</p>`}
        ${mcapCol ? `<div><label class="f">Universe: top N by market cap <span class="muted">(0 = all)</span></label><input class="input num" id="topn" type="number" min="0" step="50" value="${cfg.topN}"></div>` : '<p class="note warn">No market cap column mapped, so the universe is all stocks.</p>'}
        ${sectors.length ? `<div style="margin-top:10px"><label class="f">Sectors</label><select class="input" id="secsel"><option value="">${cfg.sectors.length ? '+ Add another sector…' : 'All sectors · pick one to filter…'}</option>${sectors.filter((x) => !cfg.sectors.includes(x)).map((x) => `<option>${esc(x)}</option>`).join('')}</select>
          ${cfg.sectors.length ? `<div class="chips" style="margin-top:6px">${cfg.sectors.map((x, i) => `<span class="chip">${esc(x)}<button data-sec="${i}" aria-label="Remove">×</button></span>`).join('')}</div>` : ''}</div>` : ''}
      </div>
      <div class="crit-group">Scoring on</div>
      <div id="mpick"></div>
      <div id="factwrap"></div>`;
    const picker = metricPicker(panel.querySelector('#mpick'), {
      items: numCols.map((c) => ({ key: c, label: c, group: guessGroup(c) })),
      selected: usable().map(([l, w, d]) => ({ key: l, w, d: d || guessDir(l) })),
      dirOf: guessDir,
      cover,
      onChange: (sel) => { const g = unavailable(); cfg.criteria = [...sel.map((x) => [x.key, x.w, x.d]), ...g]; drawTable(); upd(); },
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
      wireFilterBar(panel, S, { scope, saveSettings, cfg: () => JSON.parse(JSON.stringify(cfg)), dirty, rerender: () => renderStocks(main, mkt, ctx), pageLabel: LABEL[mkt] });
    };
    panel.querySelector('#freset').onclick = () => renderStocks(main, mkt, ctx);
    upd();
    document.getElementById('clearfilters').onclick = () => { cfg.topN = 0; cfg.sectors = []; cfg.index = ''; drawCriteria(); drawTable(); };
    panel.querySelector('#idxsel')?.addEventListener('change', (e) => { cfg.index = e.target.value; picker.refresh(); drawTable(); upd(); });
    panel.querySelector('#topn')?.addEventListener('change', (e) => { cfg.topN = Number(e.target.value) || 0; picker.refresh(); drawTable(); upd(); });
    panel.querySelectorAll('[data-drop]').forEach((b) => (b.onclick = () => { const l = gone[+b.dataset.drop][0]; cfg.criteria = cfg.criteria.filter(([x]) => x !== l); drawCriteria(); drawTable(); }));
    panel.querySelectorAll('[data-swap]').forEach((sel) => (sel.onchange = () => {
      if (!sel.value) return;
      const [l, w] = gone[+sel.dataset.swap];
      cfg.criteria = cfg.criteria.filter(([x]) => x !== l && x !== sel.value).concat([[sel.value, w, guessDir(sel.value)]]);
      drawCriteria(); drawTable();
    }));
    panel.querySelector('#secsel')?.addEventListener('change', (e) => { if (e.target.value && !cfg.sectors.includes(e.target.value)) cfg.sectors.push(e.target.value); drawCriteria(); drawTable(); });
    panel.querySelectorAll('[data-sec]').forEach((b) => (b.onclick = () => { cfg.sectors.splice(+b.dataset.sec, 1); drawCriteria(); drawTable(); }));
  }


  function drawTable() {
    const ranked = rankRows(universe(), usable());
    const q = search.toLowerCase();
    let list = ranked.filter((o) => !q || String(o[nameCol]).toLowerCase().includes(q) || (sectorCol && String(o[sectorCol] || '').toLowerCase().includes(q)) || (tickerCol && String(o[tickerCol] || '').toLowerCase().includes(q)));
    if (sort.key !== 'rank') list = [...list].sort((a, b) => ((a[sort.key] ?? -Infinity) > (b[sort.key] ?? -Infinity) ? 1 : -1) * sort.dir);
    else if (sort.dir < 0) list = [...list].reverse();
    document.getElementById('scount').textContent = `${num(ranked.length, 0)} stocks ranked`;
    const shown = showAll ? list : list.slice(0, 200);
    const extra = [mcapCol, priceCol, ...usable().map(([l]) => l)].filter((c, i, a) => c && a.indexOf(c) === i).slice(0, 12);
    const basketKeys = new Set((S.settings.usBasket || []).map((x) => x.key));
    const t = document.getElementById('stable');
    const sortEl = document.getElementById('ssort');
    if (sort.key === 'rank' && sort.dir > 0) sortEl.innerHTML = '';
    else {
      sortEl.innerHTML = `Sorted by <b>${esc(sort.key === 'rank' ? 'rank' : sort.key)}</b> ${sort.dir > 0 ? '▲' : '▼'} <button class="btn small" id="ssortreset">Sort by score</button>`;
      sortEl.querySelector('#ssortreset').onclick = () => { sort = { key: 'rank', dir: 1 }; drawTable(); };
    }
    t.innerHTML = `<thead><tr><th class="sortable r" data-k="rank">#</th><th class="sortable" data-k="${esc(nameCol)}">${esc(nameCol)}</th><th class="sortable r" data-k="score">Score</th>
      ${extra.map((c) => `<th class="sortable r" data-k="${esc(c)}" title="${esc(c)}">${esc(c.length > 18 ? c.slice(0, 17) + '…' : c)}${sort.key === c ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('')}${mkt === 'us' ? '<th></th>' : ''}</tr></thead>
      <tbody>${shown.map((o) => `<tr class="${o.rank === 1 ? 'top' : ''}" data-key="${esc(o.__key)}">
        <td class="r"><span class="rank">${o.rank}</span></td>
        <td class="nm">${esc(o[nameCol])}${mkt === 'in' && ((tickerCol && niftySymbols.has(String(o[tickerCol]))) || niftyKeys.has(companyKey(o[nameCol]))) ? ' <span class="badge good">Nifty 50</span>' : ''}${basketKeys.has(o.__key) ? ' <span class="badge good">in basket</span>' : ''}<span class="a">${[tickerCol && o[tickerCol], sectorCol && o[sectorCol]].filter(Boolean).map(esc).join(' · ')}</span></td>
        <td class="r">${o.score === null ? '–' : num(o.score, 1)}<span class="score-bar"><i style="width:${o.score || 0}%"></i></span></td>
        ${extra.map((c) => `<td class="r">${num(o[c], Math.abs(o[c]) >= 1000 ? 0 : 2)}</td>`).join('')}
        ${mkt === 'us' ? `<td>${basketKeys.has(o.__key) ? '' : `<button class="btn small" data-add="${esc(o.__key)}">Add</button>`}</td>` : ''}</tr>`).join('') || '<tr><td colspan="20" class="muted">No stocks match.</td></tr>'}</tbody>`;
    t.querySelectorAll('th.sortable').forEach((th) => (th.onclick = () => {
      const k = th.dataset.k;
      sort = sort.key === k ? { key: k, dir: -sort.dir } : { key: k, dir: k === 'rank' || k === nameCol || guessDir(k) === 'asc' ? 1 : -1 };
      drawTable();
    }));
    t.querySelectorAll('tbody tr[data-key]').forEach((tr) => (tr.onclick = () => detail(ranked.find((o) => o.__key === tr.dataset.key))));
    t.querySelectorAll('[data-add]').forEach((b) => (b.onclick = async (e) => {
      e.stopPropagation();
      const o = ds.objects.find((x) => x.__key === b.dataset.add);
      await saveSettings({ usBasket: [...(S.settings.usBasket || []), { key: o.__key, name: String(o[nameCol]), weight: 1 }] }, `${o[nameCol]} added to your US basket`);
      document.getElementById('basketbox').outerHTML = basketBox(); wireBasket(); drawTable();
    }));
  }

  function detail(o) {
    if (!o) return;
    openModal(`<h3>${esc(o[nameCol])}</h3><p class="note">${esc((sectorCol && o[sectorCol]) || '')}${o.score !== undefined ? ` · score ${num(o.score, 1)} · rank ${o.rank}` : ''}</p>
      <input class="input" id="dq" placeholder="Filter fields…" style="margin-bottom:10px">
      <div class="kv" id="dkv">${cols.filter((c) => c !== nameCol).map((c) => `<div data-f="${esc(c.toLowerCase())}">${esc(c)}</div><div data-f="${esc(c.toLowerCase())}">${typeof o[c] === 'number' ? num(o[c], 2) : esc(o[c] ?? '–')}</div>`).join('')}</div>
      <div class="row" style="margin-top:16px;justify-content:flex-end"><button class="btn" data-close>Close</button></div>`, (root) => {
      root.querySelector('#dq').oninput = (e) => { const q = e.target.value.toLowerCase(); root.querySelectorAll('#dkv [data-f]').forEach((d) => { d.style.display = !q || d.dataset.f.includes(q) ? '' : 'none'; }); };
    });
  }

  document.getElementById('ssearch').oninput = (e) => { search = e.target.value; drawTable(); };
  document.getElementById('sall').onchange = (e) => { showAll = e.target.checked; drawTable(); };
  drawCriteria();
  drawTable();
}

// Latest US price for a basket key (used by the plan and portfolio)
export function usPriceLookup(ds) {
  if (!ds) return () => null;
  const priceCol = ds.keys?.price || null;
  const map = new Map(ds.objects.map((o) => [o.__key, priceCol ? o[priceCol] : null]));
  return (key) => map.get(key) ?? null;
}
