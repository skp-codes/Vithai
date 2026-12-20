// "Index" filters: which index a fund tracks (index funds, ETFs), a fund's benchmark (from the Tickertape fund
// export) and which index a stock belongs to (member lists from the daily refresh).
import { companyKey } from './tickertape.js';

export const normSym = (s) => String(s ?? '').toUpperCase().replace(/\.(NS|BO|NSE|BSE)$/, '').replace(/[^A-Z0-9]/g, '');

// ---- funds
const tidyBench = (b) => String(b || '').replace(/\s+/g, ' ').replace(/\s*\b(total return index|tri)\b\.?/i, ' TRI').trim();
export const fundIndexOf = (f) => (f.slot === 'index' || f.slot === 'etf' ? f.index || '' : tidyBench(f.facts?.benchmark));
export const fundIndexLabel = (slot) => (slot === 'index' || slot === 'etf' ? 'Index tracked' : 'Benchmark');
// [name, count] for one section, most common first
export function fundIndexOptions(funds, slot) {
  const n = new Map();
  for (const f of funds) if (f.slot === slot) { const k = fundIndexOf(f); if (k) n.set(k, (n.get(k) || 0) + 1); }
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
export const fundInIndex = (f, index) => !index || fundIndexOf(f) === index;

// ---- stocks
// { name: Set(normalised symbols) } for a market; Nifty 50 also comes from the household's Nifty 50 list
export function stockIndexes(S, mkt) {
  const out = {};
  for (const [name, syms] of Object.entries(S.indexMembers?.[mkt] || {})) out[name] = new Set(syms.map(normSym));
  if (mkt === 'in' && !out['Nifty 50'] && S.nifty?.length) out['Nifty 50'] = new Set(S.nifty.map((n) => normSym(n.symbol)));
  return out;
}
// A test for rows of a stock dataset; null when no index is chosen (or it's unknown)
export function stockIndexTest(S, mkt, index, tickerCol, nameCol) {
  if (!index) return null;
  const set = stockIndexes(S, mkt)[index];
  if (!set) return null;
  const niftyNames = mkt === 'in' && index === 'Nifty 50' ? new Set((S.nifty || []).map((n) => companyKey(n.name))) : null;
  return (o) => (tickerCol && set.has(normSym(o[tickerCol]))) || (niftyNames && niftyNames.has(companyKey(o[nameCol])));
}
// [name, matches in this dataset] for the drop-down; indices with no matching rows are left out
export function stockIndexOptions(S, mkt, rows, tickerCol, nameCol) {
  return Object.keys(stockIndexes(S, mkt)).map((name) => { const t = stockIndexTest(S, mkt, name, tickerCol, nameCol); return [name, rows.filter(t).length]; }).filter(([, n]) => n > 0);
}

// The section's chips (sub-categories) apply unless an exact index is picked on the Index funds / ETFs tabs
export const fundSubOk = (f, cfg) => (cfg.index && (f.slot === 'index' || f.slot === 'etf'))
  || !cfg.sub.length || cfg.sub.some((x) => f.category.toLowerCase().includes(x.toLowerCase()));
