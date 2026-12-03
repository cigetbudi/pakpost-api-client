import { useEffect, useLayoutEffect, useState } from 'react';
import { normalizeAppearance, readAppearance } from '../services/appearance.js';

/** Keep the preferred theme in sync without binding UI layout to storage. */
export function useWorkbenchTheme() {
  const [theme, setTheme] = useState(() => readAppearance(localStorage));
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = normalizeAppearance(theme);
  }, [theme]);
  useEffect(() => {
    try { localStorage.setItem('pakpost_theme', normalizeAppearance(theme)); } catch {}
  }, [theme]);
  return {theme, setTheme};
}
