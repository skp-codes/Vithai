// Appearance: light / dark / auto, and an accent colour. Applied before sign-in from this device's
// last choice, then synced with the account (settings.ui) so it follows you across devices.
export const ACCENTS = {
  emerald: { label: 'Vithai green', swatch: '#13b38c' },
  violet: { label: 'Violet', swatch: '#8b5cf6' },
  ocean: { label: 'Ocean blue', swatch: '#0ea5e9' },
  saffron: { label: 'Saffron', swatch: '#f97316' },
  rose: { label: 'Rose', swatch: '#e11d48' },
  graphite: { label: 'Graphite', swatch: '#64748b' },
};
export const MODES = { auto: 'Auto', light: 'Light', dark: 'Dark' };

const KEY = 'vithai.ui';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
let current = { mode: 'auto', accent: 'emerald', ...read() };

const dark = () => current.mode === 'dark' || (current.mode === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
export function applyTheme(ui = current) {
  current = { mode: MODES[ui.mode] ? ui.mode : 'auto', accent: ACCENTS[ui.accent] ? ui.accent : 'emerald' };
  const root = document.documentElement;
  root.dataset.theme = dark() ? 'dark' : 'light';
  root.dataset.accent = current.accent;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--rail').trim() || '#0c2620');
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* private mode */ }
  return current;
}
export const themeNow = () => ({ ...current });
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { if (current.mode === 'auto') applyTheme(); });
applyTheme();
