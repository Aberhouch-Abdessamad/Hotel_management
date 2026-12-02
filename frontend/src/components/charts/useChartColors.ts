import { useEffect, useState } from 'react';
import { useTheme } from '../../app/providers/ThemeProvider';

function readColors() {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return {
    series: [v('--lx-series-1', '#257de0'), v('--lx-series-2', '#f47230'), v('--lx-series-3', '#00b894'), v('--lx-series-4', '#6a4ce2')],
    grid: v('--lx-grid', '#ebe9e3'),
    text: v('--lx-muted', '#5b6472'),
    surface: v('--lx-surface', '#ffffff'),
    line: v('--lx-line', '#e5e3dc'),
    ink: v('--lx-ink', '#14202f'),
  };
}

/** Resolved series/surface colors; re-read after the theme class flips on <html>. */
export function useChartColors() {
  const { theme } = useTheme();
  const [colors, setColors] = useState(readColors);
  useEffect(() => {
    const id = requestAnimationFrame(() => setColors(readColors()));
    return () => cancelAnimationFrame(id);
  }, [theme]);
  return colors;
}
