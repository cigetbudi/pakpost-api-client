import { useEffect, useLayoutEffect, useState } from 'react';
import { applyAppearance, normalizeAppearance, readAppearance } from '../services/appearance.js';

/** Keep the preferred theme in sync without binding UI layout to storage. */
export function useWorkbenchTheme() {
  const [theme, setTheme] = useState(() => readAppearance(localStorage));
  useLayoutEffect(() => {
    applyAppearance(document.documentElement, theme);
  }, [theme]);
  useEffect(() => {
    try { localStorage.setItem('pakpost_theme', normalizeAppearance(theme)); } catch {}
  }, [theme]);
  // No animation loop or timer. CSS pauses ambient decoration in hidden tabs.
  useEffect(() => {
    const sync = () => { document.documentElement.toggleAttribute('data-pp-hidden', document.hidden); };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);
  return {theme, setTheme};
}
