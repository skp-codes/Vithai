// Appearance: light / dark / auto, and an accent colour (six presets, or any colour you pick).
// Applied before sign-in from this device's last choice, then synced with the account (settings.ui)
// so it follows you across devices.
export const ACCENTS = {
  emerald: { label: 'Vithai green', swatch: '#13b38c' },
  violet: { label: 'Violet', swatch: '#8b5cf6' },
  ocean: { label: 'Ocean blue', swatch: '#0ea5e9' },
  saffron: { label: 'Saffron', swatch: '#f97316' },
  rose: { label: 'Rose', swatch: '#e11d48' },
  graphite: { label: 'Graphite', swatch: '#64748b' },
  custom: { label: 'Custom', swatch: null },
};
export const MODES = { auto: 'Auto', light: 'Light', dark: 'Dark' };

const KEY = 'vithai.ui';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
let current = { mode: 'auto', accent: 'emerald', custom: '#13b38c', ...read() };

// ---- colour maths for a custom colour
const hex2rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgb2hex = (c) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
const mix = (a, b, t) => rgb2hex(hex2rgb(a).map((v, i) => v + (hex2rgb(b)[i] - v) * t)); // t = share of b
const lum = (h) => { const [r, g, b] = hex2rgb(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// darken (towards black) or lighten (towards white) until the colour reads well against `bg`
const fit = (c, bg, ratio, towards) => { let out = c; for (let t = 0; t <= 1 && contrast(out, bg) < ratio; t += 0.04) out = mix(c, towards, t); return out; };

const CUSTOM_VARS = ['--accent', '--accent-2', '--rail', '--tint', '--canvas', '--card', '--head', '--line', '--line-2'];
function customVars(base, isDark) {
  const v = {};
  v['--accent-2'] = fit(base, '#ffffff', 3, '#000000'); // gradient fills behind white text
  v['--rail'] = mix(base, '#07080c', 0.86);
  v['--tint'] = mix(base, v['--rail'], 0.55);
  if (isDark) {
    v['--canvas'] = mix(base, '#0b0c10', 0.94);
    v['--card'] = mix(base, '#14151b', 0.9);
    v['--head'] = mix(base, '#1a1b22', 0.87);
    v['--line'] = mix(base, '#262833', 0.82);
    v['--line-2'] = mix(base, '#1f2029', 0.86);
    v['--accent'] = fit(base, v['--card'], 4.5, '#ffffff'); // text and links on dark cards
  } else {
    v['--accent'] = fit(base, '#ffffff', 4.5, '#000000'); // text and links on white
  }
  return v;
}

const dark = () => current.mode === 'dark' || (current.mode === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
export function applyTheme(ui = current, { save = true } = {}) {
  current = { mode: MODES[ui.mode] ? ui.mode : 'auto', accent: ACCENTS[ui.accent] ? ui.accent : 'emerald', custom: /^#[0-9a-f]{6}$/i.test(ui.custom || '') ? ui.custom : current.custom || '#13b38c' };
  const root = document.documentElement;
  const isDark = dark();
  root.dataset.theme = isDark ? 'dark' : 'light';
  root.dataset.accent = current.accent;
  for (const k of CUSTOM_VARS) root.style.removeProperty(k);
  if (current.accent === 'custom') for (const [k, val] of Object.entries(customVars(current.custom, isDark))) root.style.setProperty(k, val);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--rail').trim() || '#0c2620');
  if (save) { try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* private mode */ } }
  return current;
}
export const themeNow = () => ({ ...current });
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { if (current.mode === 'auto') applyTheme(); });
applyTheme();
