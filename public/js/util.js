// Small helpers shared by the Vithai front-end.

import { tidyFundName } from './names.js';

// Fund names arrive as AMCs publish them (some in capitals, some with "(erstwhile …)"); tidy them once, here,
// so every screen shows the same clean name. Stocks are left alone.
const FUND_SLOT_SET = new Set(['largecap', 'midsmall', 'debt', 'international', 'gold', 'index', 'etf']);
function tidyNames(d) {
  if (!d || typeof d !== 'object') return d;
  const fix = (x) => { if (x && FUND_SLOT_SET.has(x.slot) && x.assetName) x.assetName = tidyFundName(x.assetName); };
  if (Array.isArray(d.transactions)) d.transactions.forEach(fix);
  for (const p of [d.plan, d.previous]) p?.lines?.forEach(fix);
  if (Array.isArray(d.plans)) d.plans.forEach((p) => p?.lines?.forEach(fix));
  if (Array.isArray(d.funds)) d.funds.forEach((f) => { if (f?.name) f.name = tidyFundName(f.name); });
  if (Array.isArray(d.snapshots)) d.snapshots.forEach((x) => { if (String(x.scope).startsWith('fund:')) x.rows?.forEach((r) => { r.name = tidyFundName(r.name); }); });
  if (d.transaction) fix(d.transaction);
  return d;
}

export async function api(method, path, body) {
  const res = await fetch(path, {
    method,
    headers: body !== undefined ? { 'content-type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) {
    const err = new Error((data && data.error) || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return tidyNames(data);
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

const inrFmt0 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const inrFmt2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const inr = (n, dp = 0) => (n === null || n === undefined || !isFinite(n)) ? '–' : '₹' + (dp ? inrFmt2 : inrFmt0).format(n);
export const num = (n, dp = 2) => (n === null || n === undefined || !isFinite(n)) ? '–' : Number(n).toLocaleString('en-IN', { minimumFractionDigits: dp, maximumFractionDigits: dp });
export const pct = (n, dp = 2) => (n === null || n === undefined || !isFinite(n)) ? '–' : `${Number(n).toFixed(dp)}%`;
export const signCls = (n) => (n > 0 ? 'pos' : n < 0 ? 'neg' : '');

export const today = () => new Date().toISOString().slice(0, 10);
export const thisMonth = () => new Date().toISOString().slice(0, 7);
export const monthLabel = (m) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

let toastTimer;
export function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

export function openModal(html, onMount) {
  const m = document.getElementById('modal');
  const card = document.getElementById('modal-card');
  card.innerHTML = html; card.classList.remove('wide');
  m.hidden = false;
  const close = () => { m.hidden = true; document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  m.onclick = (e) => { if (e.target === m) close(); };
  m.querySelectorAll('[data-close]').forEach((b) => (b.onclick = close));
  onMount?.(m, close);
  return close;
}

// XIRR via bisection on NPV; flows = [{date: 'YYYY-MM-DD', amount}] (outflows negative)
export function xirr(flows) {
  if (flows.length < 2 || !flows.some((f) => f.amount > 0) || !flows.some((f) => f.amount < 0)) return null;
  const t0 = new Date(flows[0].date).getTime();
  const span = new Date(flows[flows.length - 1].date).getTime() - t0;
  if (span < 30 * 864e5) return null; // too early to annualise meaningfully
  const npv = (r) => flows.reduce((s, f) => s + f.amount / Math.pow(1 + r, (new Date(f.date).getTime() - t0) / (365.25 * 864e5)), 0);
  let lo = -0.99, hi = 10;
  if (npv(lo) * npv(hi) > 0) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (npv(lo) * npv(mid) <= 0) hi = mid; else lo = mid;
  }
  return ((lo + hi) / 2) * 100;
}

export function waitForXLSX() {
  return new Promise((resolve, reject) => {
    let n = 0;
    const t = setInterval(() => {
      if (window.XLSX) { clearInterval(t); resolve(window.XLSX); }
      else if (++n > 100) { clearInterval(t); reject(new Error('The spreadsheet reader did not load. Check your connection and try again.')); }
    }, 100);
  });
}

// "Sharath" -> "Sharath's", "James" -> "James'"; used for page titles like "Sharath's portfolio"
export const possessive = (name) => { const n = String(name || 'My').trim(); return /s$/i.test(n) ? `${n}'` : `${n}'s`; };

// Value Research publishes a weekly list of the international funds open for lump sums and SIPs.
// The article's address changes every week, so this searches for the latest one.
export const VR_TRACKER_URL = 'https://www.google.com/search?q=' + encodeURIComponent('site:valueresearchonline.com international funds open') + '&tbs=qdr:m';
export const vrTrackerNote = (extra = '') => `<div class="infonote">🌍 Most international funds are closed to new money because of India's overseas investment limits. <a href="${VR_TRACKER_URL}" target="_blank" rel="noopener">See which are open this week (Value Research tracker) ↗</a>${extra}</div>`;

// ---------------------------------------------------------------- sortable tables, everywhere
// Click any column heading of a table.t to sort by it; click again to reverse, a third time for the original
// order. Tables with their own sorting (th.sortable) or marked data-nosort are left alone, and so are tables
// with grouped rows (cells spanning columns), where a sort would break the groups.
const MONTHS = /^(\d{1,2} )?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* \d{4}$/i;
function sortValue(td) {
  if (!td) return null;
  if (td.dataset.sort !== undefined) { const n = Number(td.dataset.sort); return td.dataset.sort === '' ? null : Number.isFinite(n) ? n : td.dataset.sort.toLowerCase(); }
  const input = td.querySelector('input, select');
  let t = (input ? input.value : td.innerText).trim();
  if (!t || t === '–' || t === '-') return null;
  const n = t.replace(/[₹$,%+\s]/g, '').replace(/^−/, '-').replace(/[A-Za-z]+$/, '');
  if (/^-?\d+(\.\d+)?$/.test(n)) return Number(n);
  if (MONTHS.test(t)) { const d = Date.parse(/^\d/.test(t) ? t : `1 ${t}`); if (!isNaN(d)) return d; }
  return t.toLowerCase();
}
export function sortTableBy(th) {
  const table = th.closest('table'), body = table?.tBodies[0];
  if (!body) return;
  const rows = [...body.rows];
  if (rows.length < 2 || rows.some((r) => [...r.cells].some((c) => c.colSpan > 1))) return;
  const col = [...th.parentElement.cells].indexOf(th);
  rows.forEach((r, i) => { if (r.dataset.oi === undefined) r.dataset.oi = i; });
  const state = table.dataset.sortCol == col ? (table.dataset.sortDir === 'asc' ? 'desc' : table.dataset.sortDir === 'desc' ? '' : 'asc') : 'asc';
  table.dataset.sortCol = state ? col : ''; table.dataset.sortDir = state;
  const dir = state === 'desc' ? -1 : 1;
  const sorted = state ? rows.map((r) => [r, sortValue(r.cells[col])]).sort(([, a], [, b]) => {
    if (a === null) return b === null ? 0 : 1; if (b === null) return -1; // blanks last
    if (typeof a === typeof b) return (a > b ? 1 : a < b ? -1 : 0) * dir;
    return (typeof a === 'number' ? -1 : 1) * dir;
  }).map(([r]) => r) : rows.sort((a, b) => a.dataset.oi - b.dataset.oi);
  body.append(...sorted);
  th.parentElement.querySelectorAll('.sort-ind').forEach((x) => x.remove());
  if (state) th.insertAdjacentHTML('beforeend', `<span class="sort-ind">${state === 'asc' ? ' ▲' : ' ▼'}</span>`);
}
export function enableTableSort(root = document) {
  root.addEventListener('click', (e) => {
    const th = e.target.closest('table.t thead th');
    if (!th || th.classList.contains('sortable') || th.closest('table').hasAttribute('data-nosort') || !th.textContent.trim() || e.target.closest('input, button, select, a')) return;
    sortTableBy(th);
  });
}

// ---------------------------------------------------------------- breakdowns
// A pop-up table behind a summary figure. head: [[label, right-aligned?]]; rows: arrays of cell HTML
// (a cell can be { html, sort } to sort by a number other than what's shown); foot: optional totals row.
export function breakdownModal(title, intro, sections) {
  const cell = (c, r) => (c && typeof c === 'object' ? `<td class="${r ? 'r' : ''}" data-sort="${c.sort ?? ''}">${c.html}</td>` : `<td class="${r ? 'r' : ''}">${c ?? '–'}</td>`);
  openModal(`<h3>${esc(title)}</h3>${intro ? `<p class="note">${intro}</p>` : ''}
    ${sections.filter(Boolean).map((s) => `${s.title ? `<h4 style="margin:16px 0 6px">${esc(s.title)}</h4>` : ''}${s.note ? `<p class="note" style="margin:0 0 6px">${s.note}</p>` : ''}
      <div class="tablewrap" style="max-height:46vh"><table class="t"><thead><tr>${s.head.map(([h, r]) => `<th class="${r ? 'r' : ''}">${h}</th>`).join('')}</tr></thead>
      <tbody>${s.rows.map((row) => `<tr>${row.map((c, i) => cell(c, s.head[i]?.[1])).join('')}</tr>`).join('') || `<tr><td colspan="${s.head.length}" class="muted">Nothing here yet.</td></tr>`}</tbody>
      ${s.foot ? `<tfoot><tr>${s.foot.map((c, i) => cell(c, s.head[i]?.[1])).join('')}</tr></tfoot>` : ''}</table></div>`).join('')}
    <p class="note" style="margin-top:8px">Click a column heading to sort.</p>
    <div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn" data-close>Close</button></div>`);
  document.getElementById('modal-card').classList.add('wide');
}
// Makes a .stat (or any element) open a breakdown when clicked or tapped
export function breakdownOn(el, open) {
  if (!el) return;
  el.classList.add('has-bd'); el.tabIndex = 0; el.setAttribute('role', 'button'); el.title = 'Show the breakdown';
  el.onclick = open; el.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } };
}
