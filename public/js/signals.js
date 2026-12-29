// Chartink signals page: what to buy, what is held, and what is due to sell.
import { api, esc, inr, num, pct, signCls, toast, openModal, possessive, breakdownModal, breakdownOn } from './util.js';

const day = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '–');
const daysTo = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
// The two paired scans (a stock on both the same day is bought once, under B). Every scan shows its own name.
const scanKey = (s) => String(s).trim().toLowerCase().replace(/[\s_]+/g, '-');
const PAIR = { 'sw-a-fewlosers-nifty15': 'A', 'sw-b-oneyear-nifty15': 'B' };
const PAIR_NAMES = { A: 'Sw-A-FewLosers-Nifty15', B: 'Sw-B-OneYear-Nifty15' };
const labelOf = (s) => PAIR[scanKey(s)];
const scanTag = (s) => `<span class="badge ${labelOf(s) ? 'good' : ''}">${esc(s)}</span>`;
const chart = (s) => `<a href="https://chartink.com/stocks/${encodeURIComponent(s.toLowerCase())}.html" target="_blank" rel="noopener"><b>${esc(s)}</b></a>`;
const cost = (s) => s.qty * s.buyPrice;
const profit = (s) => s.qty * (s.sellPrice - s.buyPrice) - s.charge;
const pushable = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
let scanView = 'all';

const table = (head, rows, empty) => `<div class="tablewrap"><table class="t sg"><thead><tr>${head.map(([h, r]) => `<th class="${r ? 'r' : ''}">${h}</th>`).join('')}</tr></thead><tbody>${rows.join('') || `<tr><td class="empty" colspan="${head.length}">${empty}</td></tr>`}</tbody></table></div>`;

export async function renderSignals(main, { S, refreshBadges }) {
  main.innerHTML = '<div class="boot" style="height:200px">Loading signals…</div>';
  let d;
  try { d = await api('GET', '/api/signals'); } catch (e) { main.innerHTML = `<div class="card">${esc(e.message)}</div>`; return; }
  const set = d.settings, scans = [...new Set(d.signals.map((s) => s.scan))].sort();
  const amountFor = (scan) => set.amounts?.[scanKey(scan)] || set.amount;
  // Scans for the amount boxes: every scan seen (by key, newest spelling), the paired two, and any with an amount
  const scanNames = new Map();
  for (const sc of Object.values(PAIR_NAMES)) scanNames.set(scanKey(sc), sc);
  for (const k of Object.keys(set.amounts || {})) if (!scanNames.has(k)) scanNames.set(k, k);
  for (const x of d.signals) if (x.scan !== 'Added by hand') scanNames.set(scanKey(x.scan), x.scan);
  const perScan = Object.values(set.amounts || {}).some((v) => v !== set.amount);
  const nameOf = (l) => d.signals.find((x) => labelOf(x.scan) === l)?.scan || PAIR_NAMES[l];
  if (scanView !== 'all' && !scans.includes(scanView)) scanView = 'all';
  const list = d.signals.filter((s) => scanView === 'all' || s.scan === scanView);
  const by = (st) => list.filter((s) => s.status === st);
  const fresh = by('new'), held = by('bought').sort((a, b) => a.sellDue.localeCompare(b.sellDue)), sold = by('sold').sort((a, b) => b.sellDate.localeCompare(a.sellDate)), skipped = by('skipped');
  const due = held.filter((s) => s.sellDue <= d.today), later = held.filter((s) => s.sellDue > d.today);
  const heldOn = (sym) => { const h = d.signals.filter((s) => s.status === 'bought' && s.symbol === sym); return h.length ? `holding ${h.length} on ${[...new Set(h.map((s) => s.scan))].sort().reverse().join(' and ')}` : ''; };
  // Same stock, same day on both scans: bought once under B, and the A entry only points to it
  const partner = (s, l) => d.signals.find((x) => x.symbol === s.symbol && x.signalDate === s.signalDate && labelOf(x.scan) === l);
  const covered = by('covered'), coveredOpen = covered.filter((s) => partner(s, 'B')?.status === 'new'), coveredDone = covered.filter((s) => !coveredOpen.includes(s));
  const toBuy = [...fresh, ...coveredOpen].sort((a, b) => b.signalDate.localeCompare(a.signalDate) || a.symbol.localeCompare(b.symbol) || (a.status === 'covered') - (b.status === 'covered'));
  const invested = held.reduce((a, s) => a + cost(s), 0), booked = sold.reduce((a, s) => a + profit(s), 0), soldCost = sold.reduce((a, s) => a + cost(s), 0);
  const wins = sold.filter((s) => profit(s) > 0).length;
  const again = () => { refreshBadges(); return renderSignals(main, { S, refreshBadges }); };

  const heldRow = (s) => { const n = daysTo(d.today, s.sellDue); return `<tr><td>${chart(s.symbol)}</td><td>${scanTag(s.scan)}</td><td>${day(s.buyDate)}</td><td class="r">${num(s.qty, s.qty % 1 ? 2 : 0)}</td><td class="r">${inr(s.buyPrice, 2)}</td><td class="r">${inr(cost(s))}</td><td>${day(s.sellDue)} ${n <= 0 ? '<span class="badge bad">sell now</span>' : `<span class="muted">in ${n} day${n === 1 ? '' : 's'}</span>`}</td>
    <td style="white-space:nowrap"><button class="btn small ${n <= 0 ? 'primary' : ''}" data-sell="${s.id}">Record sale</button> <button class="btn small ghost" data-buy="${s.id}">Edit</button> <button class="btn small ghost" data-undo="${s.id}">Undo</button></td></tr>`; };
  const heldHead = [['Stock'], ['Scan'], ['Bought'], ['Shares', 1], ['Price', 1], ['Invested', 1], ['Sell on'], ['']];

  main.innerHTML = `
    <div class="page-head"><div><h2>${esc(possessive(S.me.name))} Chartink signals</h2><p>Buy the next trading day, ${perScan ? 'with the amount set for each scan' : `${inr(set.amount)} each`}, and sell after a year.</p></div><div class="grow"></div>
      <button class="btn" id="sgadd">Add a signal</button></div>
    ${scans.length > 1 ? `<div class="seg" id="sgscan" style="margin-bottom:16px"><button data-s="all" class="${scanView === 'all' ? 'on' : ''}">All</button>${scans.map((s) => `<button data-s="${esc(s)}" class="${scanView === s ? 'on' : ''}">${esc(s)}</button>`).join('')}</div>` : ''}
    <div class="stats">
      <div class="stat"><div class="k">To buy</div><div class="v">${fresh.length}</div><div class="d">about ${inr(fresh.reduce((a, s) => a + amountFor(s.scan), 0))}</div></div>
      <div class="stat"><div class="k">Due to sell</div><div class="v ${due.length ? 'neg' : ''}">${due.length}</div><div class="d">${later.length ? `next: ${day(later[0].sellDue)}` : 'nothing coming up'}</div></div>
      <div class="stat"><div class="k">Invested now</div><div class="v">${inr(invested)}</div><div class="d">${held.length} purchase${held.length === 1 ? '' : 's'}</div></div>
      <div class="stat"><div class="k">Profit from sales</div><div class="v ${signCls(booked)}">${inr(booked)}</div><div class="d">${sold.length ? `${pct(booked / soldCost * 100, 1)} · ${wins} of ${sold.length} made money` : 'no sales yet'}</div></div>
    </div>
    ${due.length ? `<div class="card" style="border-color:var(--bad)"><h3>Time to sell</h3><p class="sub">Held for a year. Sell in Kite, then record it here.</p>${table(heldHead, due.map(heldRow), '')}</div>` : ''}
    <div class="card"><h3>To buy</h3><p class="sub">New from Chartink. Shares are whole shares for ${perScan ? 'that scan\'s amount' : inr(set.amount)} at the signal price.</p>
      ${table([['Stock'], ['Scan'], ['Signal'], ['Price', 1], ['Shares', 1], ['']], toBuy.map((s) => {
        if (s.status === 'covered') return `<tr class="muted"><td>${chart(s.symbol)}</td><td>${scanTag(s.scan)}</td><td>${day(s.signalDate)}</td><td class="r">${inr(s.signalPrice, 2)}</td><td class="r">–</td><td><span class="badge gold">Already on ${esc(partner(s, 'B')?.scan || nameOf('B'))}</span></td></tr>`;
        const q = s.signalPrice ? Math.floor(amountFor(s.scan) / s.signalPrice) : null, n = heldOn(s.symbol), alsoA = labelOf(s.scan) === 'B' && partner(s, 'A')?.status === 'covered';
        return `<tr><td>${chart(s.symbol)}${alsoA ? ` <span class="badge">also on ${esc(partner(s, 'A').scan)}</span>` : ''}${n ? ` <span class="badge">${esc(n)}</span>` : ''}</td><td>${scanTag(s.scan)}</td><td>${day(s.signalDate)}</td><td class="r">${inr(s.signalPrice, 2)}</td><td class="r">${q === null ? '–' : q || '<span class="warn">over budget</span>'}</td>
        <td style="white-space:nowrap"><button class="btn small primary" data-buy="${s.id}">I bought it</button> <button class="btn small ghost" data-skip="${s.id}">Skip</button></td></tr>`; }), 'Nothing to buy. New signals appear here when Chartink sends them.')}</div>
    <div class="card"><h3>Holding</h3><p class="sub">Soonest to sell first.</p>${table(heldHead, later.map(heldRow), 'Nothing held yet.')}</div>
    <div class="card"><h3>Sold</h3><p class="sub">Profit is after charges.</p>${table([['Stock'], ['Scan'], ['Bought'], ['Sold'], ['Invested', 1], ['Profit', 1], ['Profit %', 1], ['']], sold.map((s) => `<tr><td>${chart(s.symbol)}</td><td>${scanTag(s.scan)}</td><td>${day(s.buyDate)}</td><td>${day(s.sellDate)}</td><td class="r">${inr(cost(s))}</td><td class="r ${signCls(profit(s))}">${inr(profit(s))}</td><td class="r ${signCls(profit(s))}">${pct(profit(s) / cost(s) * 100, 1)}</td><td><button class="btn small ghost" data-undo="${s.id}">Undo</button></td></tr>`), 'No sales yet.')}
      ${skipped.length ? `<details style="margin-top:14px"><summary>Skipped (${skipped.length})</summary>${table([['Stock'], ['Scan'], ['Signal'], ['']], skipped.map((s) => `<tr><td>${chart(s.symbol)}</td><td>${scanTag(s.scan)}</td><td>${day(s.signalDate)}</td><td><button class="btn small ghost" data-undo="${s.id}">Put back</button> <button class="btn small ghost danger" data-del="${s.id}">Delete</button></td></tr>`), '')}</details>` : ''}
      ${coveredDone.length ? `<details style="margin-top:14px"><summary>On ${esc(nameOf('A'))} but already on ${esc(nameOf('B'))} (${coveredDone.length})</summary>${table([['Stock'], ['Scan'], ['Signal'], [`${esc(nameOf('B'))} entry`]], coveredDone.map((s) => `<tr><td>${chart(s.symbol)}</td><td>${scanTag(s.scan)}</td><td>${day(s.signalDate)}</td><td>${esc(partner(s, 'B')?.status || 'removed')}</td></tr>`), '')}</details>` : ''}</div>
    <div class="grid2">
      <div class="card"><h3>Alerts</h3><p class="sub">Sent when Chartink finds a stock, and when a purchase reaches a year.</p>
        <p id="sgpush"></p>
        <label class="toggle"><input type="checkbox" id="sgemail" ${set.emailOn ? 'checked' : ''}>Email me too</label>
        ${set.emailReady && set.hasEmail ? '' : `<p class="note warn">${set.emailReady ? 'Add your email on the Household page to get these.' : 'Email isn\'t set up on this site yet, so use notifications.'}</p>`}
        <h4 style="margin:18px 0 4px">Amount per signal (₹)</h4><p class="note" style="margin:0 0 8px">For each scan. Leave one blank to use the default.</p>
        <div class="sg-amts">${[...scanNames].map(([k, name]) => `<label class="f" for="sga-${esc(k)}">${esc(name)}</label><input class="input num" id="sga-${esc(k)}" data-scan="${esc(name)}" type="number" min="1" step="any" placeholder="${set.amount}" value="${set.amounts?.[k] ?? ''}">`).join('')}
          <label class="f" for="sgamt">Default, for any other scan</label><input class="input num" id="sgamt" type="number" min="1" value="${set.amount}"></div>
        <div style="margin-top:12px"><label class="f" for="sgchg">Charges per trade (₹)</label><input class="input num" id="sgchg" type="number" min="0" value="${set.charge}" style="max-width:160px"><p class="note" style="margin:4px 0 0">The same for every scan.</p></div>
        <div class="row tight" style="margin-top:12px"><button class="btn primary" id="sgsave">Save</button><button class="btn" id="sgtest">Send a test alert</button></div></div>
      <div class="card"><h3>Connect Chartink</h3><p class="sub">${set.lastReceived ? `Last alert received ${esc(new Date(set.lastReceived).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }))}.` : 'Nothing received from Chartink yet.'}</p>
        <label class="f" for="sglink">Your webhook address</label><div class="row tight"><input class="input" id="sglink" readonly value="${esc(location.origin + set.hookPath)}" style="flex:1 1 auto;min-width:0"><button class="btn" id="sgcopy">Copy</button></div>
        <ol class="note" style="padding-left:18px"><li>In Chartink, open the scan and choose Create alert.</li><li>Set it to run at Market Close, to continue after a trigger, and to alert once per stock per day.</li><li>Paste this address in the Webhook box and save. Use the same address for every scan.</li></ol>
        <p class="note">Keep this address private: anyone who has it can add signals to your list. <button class="linkbtn" id="sgnew">Make a new one</button></p>
        ${d.members?.length ? `<h4 style="margin:18px 0 4px">Shared alerts</h4><p class="note" style="margin:0 0 8px">Chartink allows one webhook address per alert. Tick someone to get the signals sent to their address as well, in your own list with your own amounts and purchases. Ticking copies their last two weeks of signals too.</p>
          ${d.members.map((m) => `<label class="toggle"><input type="checkbox" class="sgfollow" value="${esc(m.id)}" ${set.follows?.includes(m.id) ? 'checked' : ''}>Also get ${esc(possessive(m.name))} Chartink alerts${m.lastReceived ? ` <span class="muted">(last one ${esc(new Date(m.lastReceived).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))})</span>` : ' <span class="muted">(nothing received yet)</span>'}</label>`).join('')}
          <div class="row tight" style="margin-top:10px"><button class="btn" id="sgfsave">Save shared alerts</button></div>` : ''}</div>
    </div>`;

  // On phones each row becomes a card, with the column names as labels (see app.css)
  main.querySelectorAll('table.sg').forEach((t) => { const h = [...t.tHead.rows[0].cells].map((c) => c.textContent); t.querySelectorAll('tbody tr').forEach((r) => [...r.cells].forEach((c, i) => { if (h[i] && !c.classList.contains('empty')) c.dataset.l = h[i]; })); });
  const $ = (q) => main.querySelector(q);
  const act = (attr, fn) => main.querySelectorAll(`[data-${attr}]`).forEach((b) => { b.onclick = async () => { b.disabled = true; try { await fn(b.dataset[attr]); } catch (e) { toast(e.message); } b.disabled = false; }; });
  const find = (id) => d.signals.find((s) => s.id === id);
  main.querySelectorAll('#sgscan button').forEach((b) => (b.onclick = () => { scanView = b.dataset.s; again(); }));
  act('skip', async (id) => { await api('PUT', `/api/signals/${id}`, { action: 'skip' }); toast('Skipped'); again(); });
  act('undo', async (id) => {
    const s = find(id);
    if (s.status === 'bought' && !confirm(`Remove the recorded purchase of ${s.symbol} and move it back to To buy?`)) return;
    await api('PUT', `/api/signals/${id}`, { action: 'undo' }); again();
  });
  act('del', async (id) => { if (!confirm(`Delete the ${find(id).symbol} signal?`)) return; await api('DELETE', `/api/signals/${id}`); again(); });
  act('buy', async (id) => {
    const s = find(id), q = s.qty ?? (s.signalPrice ? Math.floor(amountFor(s.scan) / s.signalPrice) || '' : '');
    form(`${s.status === 'bought' ? 'Edit' : 'Record'} purchase: ${s.symbol}`, [['qty', 'Shares', 'number', q], ['price', 'Price paid (₹)', 'number', s.buyPrice ?? ''], ['date', 'Date bought', 'date', s.buyDate ?? d.today]], async (v) => {
      const r = await api('PUT', `/api/signals/${id}`, { action: 'buy', ...v }); toast(`Saved. Sell alert on ${day(r.sellDue)}.`);
    });
  });
  act('sell', async (id) => {
    const s = find(id);
    form(`Record sale: ${s.symbol}`, [['price', 'Price sold at (₹)', 'number', ''], ['date', 'Date sold', 'date', d.today]], async (v) => { await api('PUT', `/api/signals/${id}`, { action: 'sell', ...v }); toast('Sale saved'); }, `All ${s.qty} shares, bought at ${inr(s.buyPrice, 2)}.`);
  });
  $('#sgadd').onclick = () => form('Add a signal', [['symbol', 'NSE symbol', 'text', ''], ['signalDate', 'Signal date', 'date', d.today], ['price', 'Price (₹, optional)', 'number', ''], ['scan', 'Scan', 'text', scanView !== 'all' ? scanView : '']], async (v) => { await api('POST', '/api/signals', v); toast('Signal added'); }, 'For a signal that Chartink didn\'t send.');
  $('#sgsave').onclick = async () => { try { await api('PUT', '/api/signals/settings', { amount: $('#sgamt').value, amounts: Object.fromEntries([...main.querySelectorAll('[data-scan]')].map((i) => [i.dataset.scan, i.value])), charge: $('#sgchg').value, emailOn: $('#sgemail').checked }); toast('Saved'); again(); } catch (e) { toast(e.message); } };
  $('#sgtest').onclick = async () => { try { const r = await api('POST', '/api/signals/test'); const to = [r.pushed && `${r.pushed} device${r.pushed === 1 ? '' : 's'}`, r.emailed && 'your email'].filter(Boolean); toast(to.length ? `Test sent to ${to.join(' and ')}` : 'Not sent: turn on notifications or email first'); } catch (e) { toast(e.message); } };
  main.querySelector('#sgfsave')?.addEventListener('click', async () => {
    try {
      const r = await api('PUT', '/api/signals/settings', { follows: [...main.querySelectorAll('.sgfollow:checked')].map((i) => i.value) });
      toast(r.copied ? `Saved. ${r.copied} recent signal${r.copied === 1 ? '' : 's'} added to your list.` : 'Saved'); again();
    } catch (e) { toast(e.message); }
  });
  $('#sgcopy').onclick = async () => { try { await navigator.clipboard.writeText($('#sglink').value); toast('Copied'); } catch { $('#sglink').select(); toast('Press and hold to copy'); } };
  $('#sgnew').onclick = async () => { if (!confirm('Make a new address? The old one stops working, so you\'ll need to paste the new one into each Chartink alert.')) return; try { await api('POST', '/api/signals/new-link'); again(); } catch (e) { toast(e.message); } };
  drawPush($('#sgpush'));

  // Breakdowns behind the four figures, by scan
  const byScan = (rows, f) => [...new Set(rows.map((s) => s.scan))].sort().map((sc) => f(sc, rows.filter((s) => s.scan === sc)));
  const money = (x) => ({ html: inr(x), sort: x });
  const signed = (x) => ({ html: `<span class="${signCls(x)}">${inr(x)}</span>`, sort: x });
  const st = main.querySelectorAll('.stats .stat');
  breakdownOn(st[0], () => breakdownModal('To buy', `${fresh.length} signal${fresh.length === 1 ? '' : 's'}, about ${inr(fresh.reduce((a, s) => a + amountFor(s.scan), 0))} at each scan's amount.`, [
    { title: 'By scan', head: [['Scan'], ['Signals', 1], ['Amount each', 1], ['Total', 1]], rows: byScan(fresh, (sc, r) => [scanTag(sc), r.length, money(amountFor(sc)), money(r.length * amountFor(sc))]) },
    { title: 'Each signal', head: [['Stock'], ['Scan'], ['Signal'], ['Price', 1], ['Shares', 1], ['Cost', 1]], rows: fresh.map((s) => { const q = s.signalPrice ? Math.floor(amountFor(s.scan) / s.signalPrice) : null; return [chart(s.symbol), scanTag(s.scan), day(s.signalDate), num(s.signalPrice, 2), q ?? '–', q ? money(q * s.signalPrice) : '–']; }) },
  ]));
  breakdownOn(st[1], () => breakdownModal('Due to sell', `${due.length} held for a year${later.length ? `; next one after that is due ${day(later[0].sellDue)}` : ''}.`, [
    { title: 'Due now', head: [['Stock'], ['Scan'], ['Bought'], ['Sell on'], ['Invested', 1]], rows: due.map((s) => [chart(s.symbol), scanTag(s.scan), day(s.buyDate), day(s.sellDue), money(cost(s))]) },
    { title: 'Coming up', head: [['Stock'], ['Scan'], ['Sell on'], ['In', 1], ['Invested', 1]], rows: later.slice(0, 50).map((s) => [chart(s.symbol), scanTag(s.scan), day(s.sellDue), { html: `${daysTo(d.today, s.sellDue)} days`, sort: daysTo(d.today, s.sellDue) }, money(cost(s))]) },
  ]));
  breakdownOn(st[2], () => breakdownModal('Invested now', `${inr(invested)} in ${held.length} purchase${held.length === 1 ? '' : 's'} not yet sold, at the prices you paid.`, [
    { title: 'By scan', head: [['Scan'], ['Purchases', 1], ['Invested', 1], ['Share', 1]], rows: byScan(held, (sc, r) => { const v = r.reduce((a, s) => a + cost(s), 0); return [scanTag(sc), r.length, money(v), { html: invested ? pct(v / invested * 100, 1) : '–', sort: v }]; }), foot: ['Total', held.length, inr(invested), '100%'] },
    { title: 'By stock', head: [['Stock'], ['Purchases', 1], ['Shares', 1], ['Invested', 1]], rows: [...new Set(held.map((s) => s.symbol))].map((sym) => { const r = held.filter((s) => s.symbol === sym); return [chart(sym), r.length, num(r.reduce((a, s) => a + s.qty, 0), 0), money(r.reduce((a, s) => a + cost(s), 0))]; }) },
  ]));
  breakdownOn(st[3], () => breakdownModal('Profit from sales', sold.length ? `${inr(booked)} after charges on ${inr(soldCost)} invested (${pct(booked / soldCost * 100, 1)}). ${wins} of ${sold.length} made money.` : 'No sales recorded yet.', [
    { title: 'By scan', head: [['Scan'], ['Sales', 1], ['Made money', 1], ['Invested', 1], ['Profit', 1], ['Profit %', 1]], rows: byScan(sold, (sc, r) => { const p = r.reduce((a, s) => a + profit(s), 0), c = r.reduce((a, s) => a + cost(s), 0); return [scanTag(sc), r.length, r.filter((s) => profit(s) > 0).length, money(c), signed(p), { html: `<span class="${signCls(p)}">${pct(p / c * 100, 1)}</span>`, sort: p / c }]; }) },
    { title: 'Each sale', head: [['Stock'], ['Scan'], ['Sold'], ['Invested', 1], ['Charges', 1], ['Profit', 1]], rows: sold.map((s) => [chart(s.symbol), scanTag(s.scan), day(s.sellDate), money(cost(s)), money(s.charge), signed(profit(s))]) },
  ]));

  function form(title, fields, save, note = '') {
    openModal(`<h3>${esc(title)}</h3>${note ? `<p class="note">${esc(note)}</p>` : ''}<form id="sgform">${fields.map(([k, l, t, v]) => `<label class="f" for="sf-${k}" style="margin-top:10px">${esc(l)}</label><input class="input" id="sf-${k}" name="${k}" type="${t}" ${t === 'number' ? 'step="any" min="0" inputmode="decimal"' : ''} ${t === 'date' ? `max="${d.today}"` : ''} value="${esc(v)}">`).join('')}
      <p class="err" id="sferr"></p><div class="row" style="justify-content:flex-end;margin-top:14px"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Save</button></div></form>`, (m, close) => {
      m.querySelector('#sgform').onsubmit = async (e) => {
        e.preventDefault();
        try { await save(Object.fromEntries(new FormData(e.target))); close(); again(); } catch (err) { m.querySelector('#sferr').textContent = err.message; }
      };
    });
  }
}

async function drawPush(el) {
  if (!pushable()) { el.innerHTML = '<span class="note">To get notifications on an iPhone, add Vithai to your Home Screen and open it from there.</span>'; return; }
  const reg = await navigator.serviceWorker.register('/sw.js');
  const sub = await reg.pushManager.getSubscription();
  if (!el.isConnected) return;
  if (Notification.permission === 'denied') { el.innerHTML = '<span class="note warn">Notifications are blocked for Vithai in this device\'s settings.</span>'; return; }
  el.innerHTML = sub ? '<span class="badge good">Notifications are on for this device</span> <button class="linkbtn">Turn off</button>' : '<button class="btn primary">Turn on notifications on this device</button>';
  if (sub) api('POST', '/api/signals/push', { endpoint: sub.endpoint }).catch(() => {}); // keeps the server in step after a sign-in change
  el.querySelector('button').onclick = async () => {
    try {
      if (sub) { await api('DELETE', '/api/signals/push', { endpoint: sub.endpoint }); await sub.unsubscribe(); } else {
        if (await Notification.requestPermission() !== 'granted') return drawPush(el);
        const { key } = await api('GET', '/api/signals/push');
        const raw = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
        await navigator.serviceWorker.ready;
        const s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
        await api('POST', '/api/signals/push', { endpoint: s.endpoint });
      }
    } catch (e) { toast(e.message); }
    return drawPush(el);
  };
}
