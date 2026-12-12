// Normalise fund names so a Tickertape export row ("Invesco India Midcap Fund") matches the
// AMFI scheme ("Invesco India Mid Cap Fund - Direct Plan - Growth").

const SYNONYMS = [
  [/\bpru\b/g, 'prudential'],
  [/\bcorp\b/g, 'corporate'],
  [/\babsl\b/g, 'aditya birla sun life'],
  [/\bfof\b/g, 'fund of funds'],
  [/\bpsu debt\b/g, 'psu'],
  [/\boppor?\b/g, 'opportunities'],
];
const DROP = /\b(direct|regular|plan|growth|option|fund|scheme|the|and|a|an|series)\b/g;

export function nameKey(name) {
  let s = String(name || '').toLowerCase();
  s = s.replace(/\(.*?\)/g, ' ');           // drop "(IDCW)" style suffixes
  s = s.replace(/&/g, ' and ');
  for (const [re, to] of SYNONYMS) s = s.replace(re, to);
  s = s.replace(DROP, ' ');
  return s.replace(/[^a-z0-9]/g, '');
}

// Strip plan/option suffixes for display
export function cleanName(name) {
  return String(name || '')
    .replace(/\s*-\s*(Direct|Regular)\b.*$/i, '')
    .replace(/\s+Direct Plan.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Tidy a fund name for display: drop the plan suffix and "(erstwhile …)" notes, and turn ALL-CAPS names
// (as some AMCs publish them, e.g. "BANDHAN LARGE CAP FUND") into normal capitalisation.
const ACRONYMS = Object.fromEntries(['HDFC', 'ICICI', 'SBI', 'UTI', 'DSP', 'IDFC', 'IDBI', 'LIC', 'PGIM', 'HSBC', 'JM', 'ITI', 'ETF', 'ETFs', 'FoF', 'FoFs', 'PSU', 'AMC',
  'US', 'USA', 'NASDAQ', 'S&P', 'ESG', 'MNC', 'IT', 'BSE', 'NSE', 'CPSE', 'NV20', 'TRI', 'BNP', 'UK', 'MSCI', 'REIT', 'InvIT', 'FTSE', 'NYSE', 'SDL', 'AI', 'EV', 'II', 'III', 'NJ', 'WOC', 'LIC']
  .map((a) => [a.toUpperCase(), a]));
const SMALL = new Set(['of', 'and', 'the', 'in', 'on', 'for', 'to', 'a', 'an']);
const titleWord = (w, first) => w.split(/([-/&])/).map((p) => {
  if (!/[a-z]/i.test(p)) return p;
  const up = p.toUpperCase();
  if (ACRONYMS[up]) return ACRONYMS[up];
  const lo = p.toLowerCase();
  return !first && SMALL.has(lo) ? lo : lo.charAt(0).toUpperCase() + lo.slice(1);
}).join('');
export function tidyFundName(name) {
  let s = cleanName(name)
    .replace(/\s*\(\s*(erstwhile|formerly|earlier|previously)\b[^)]*\)?/gi, '')
    .replace(/\s*[-–]\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  const letters = s.replace(/[^a-z]/gi, '');
  if (letters.length > 6 && letters.replace(/[^A-Z]/g, '').length / letters.length > 0.8) s = s.split(' ').map((w, i) => titleWord(w, i === 0)).join(' ');
  return s;
}
