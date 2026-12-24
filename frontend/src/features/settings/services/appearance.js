/** Pakpost appearance presets. Theme choice is kept in browser storage. */
export const APPEARANCE_KEY = 'pakpost_theme';

export const APPEARANCE_THEMES = Object.freeze([
  { id: 'light', name: 'Light', description: 'Clean light · royal blue', mode: 'light', swatches: ['#f6f8fc', '#ffffff', '#cbd3e1', '#2b4ad6'] },
  { id: 'dark', name: 'Dark', description: 'Dark navy · blue accents', mode: 'dark', swatches: ['#0e1119', '#141925', '#303749', '#83a5ff'] },
  { id: 'oled', name: 'AMOLED', description: 'True black · crisp accents', mode: 'dark', swatches: ['#000000', '#080a10', '#303443', '#8ab1ff'] },
]);

// Keep the legacy CSS mode separate from the selected appearance ID. This lets
// existing light/dark selectors, logos and native OAuth callbacks keep working.
export const PASTEL_IDS = Object.freeze(['sakura','mint-mochi','peach-soda','dreamy','ocean-candy','rose-twilight','midnight-mochi','sakura-night','blueberry-milk','matcha-latte','peach-eclipse','sleepy-ocean']);
const LIGHT_PASTELS = ['sakura','mint-mochi','peach-soda','ocean-candy'];

export function normalizeAppearance(value) {
  // Existing Dark Pink / Dark Green users migrate to Dark without losing any data.
  if (value === 'dark-pink' || value === 'dark-green') return 'dark';
  return (APPEARANCE_THEMES.some(t => t.id === value) || PASTEL_IDS.includes(value)) ? value : 'dark';
}

export function isDarkAppearance(value) {
  const id = normalizeAppearance(value);
  return id !== 'light' && !LIGHT_PASTELS.includes(id);
}

export function nextAppearance(value) {
  return isDarkAppearance(value) ? 'light' : 'dark';
}

export function readAppearance(storage) {
  try { return normalizeAppearance(storage?.getItem(APPEARANCE_KEY)); }
  catch { return 'dark'; }
}

export function applyAppearance(root, value) {
  const id = normalizeAppearance(value);
  root.dataset.theme = id === 'oled' ? 'oled' : isDarkAppearance(id) ? 'dark' : 'light';
  if (PASTEL_IDS.includes(id)) root.dataset.ppPastel = id;
  else delete root.dataset.ppPastel;
}

export const PASTEL_OPTIONS_KEY = 'pakpost_pastel_options_v1';
export function normalizePastelOptions(value) {
  return { decoration: value?.decoration !== false, ambient: value?.ambient === true,
    speed: ['slow','normal','fast'].includes(value?.speed) ? value.speed : 'slow' };
}
export function readPastelOptions(storage) {
  try { return normalizePastelOptions(JSON.parse(storage?.getItem(PASTEL_OPTIONS_KEY) || 'null')); }
  catch { return normalizePastelOptions(); }
}
export function applyPastelOptions(root, options) {
  const {decoration,ambient,speed} = normalizePastelOptions(options);
  root.dataset.ppDecor = decoration ? 'on' : 'off';
  root.dataset.ppAmbient = ambient && decoration ? speed : 'off';
  // Retire the legacy gradient toggle. All pastel surfaces use solid fills.
  delete root.dataset.ppGradient;
}
