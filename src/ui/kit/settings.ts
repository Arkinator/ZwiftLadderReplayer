import { options } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { lightValue } from './tone';

// This browser's settings, from the logo's menu (About.tsx): light or dark colours, and how many
// runs the simulations ride, and whether the scouting page's ZwiftPower button explains itself first. The page frame (shell/Page.tsx) draws itself again when one changes.
// Light colours: the stylesheet has its light rules from the build (vite.config.ts lightTheme), and
// the colours the pages set inline (SVG fills and strokes, styles) are turned light here as they're drawn.

export type Theme = 'dark' | 'light';

/** How many runs the simulations ride, as a share of each one's usual count (the planner's 1,000 per plan, the judge's 200 per moment). */
export const RUN_SCALES = [0.25, 0.5, 1, 2, 4] as const;
export type RunScale = (typeof RUN_SCALES)[number];

const THEME_KEY = 'zra-theme', RUNS_KEY = 'zra-sim-runs', ZP_EXPLAIN_KEY = 'zra-zp-explain';

function read<T>(key: string, ok: (v: string) => T | null, fallback: T): T {
  try { const v = localStorage.getItem(key); return (v === null ? null : ok(v)) ?? fallback; } catch { return fallback; }
}
function write(key: string, v: string) {
  try { localStorage.setItem(key, v); } catch { /* private window: for this visit only */ }
}

const readTheme = () => read<Theme>(THEME_KEY, (v) => (v === 'light' || v === 'dark' ? v : null), 'dark');
const readRunScale = () => read<RunScale>(RUNS_KEY, (v) => RUN_SCALES.find((s) => String(s) === v) ?? null, 1);
const readZpExplain = () => read<boolean>(ZP_EXPLAIN_KEY, (v) => v !== 'off', true);
let theme = readTheme(), runScale = readRunScale(), zpExplain = readZpExplain();
const listeners = new Set<() => void>();

export const getTheme = () => theme;
export const getRunScale = () => runScale;
/** The scouting page's ZwiftPower button shows what it does before it opens ZwiftPower. */
export const getZpExplain = () => zpExplain;
/** A simulation's usual run count, scaled. */
export const scaledRuns = (usual: number) => Math.max(10, Math.round(usual * runScale));

function apply() {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}
apply();

export function setTheme(t: Theme) { theme = t; write(THEME_KEY, t); apply(); changed(); }
export function setRunScale(s: RunScale) { runScale = s; write(RUNS_KEY, String(s)); changed(); }
export function setZpExplain(on: boolean) { zpExplain = on; write(ZP_EXPLAIN_KEY, on ? 'on' : 'off'); changed(); }
/** Something else this browser keeps changed (the GitHub login): what shows it is drawn again. */
export function changed() { for (const f of [...listeners]) f(); }

// Changed in another tab of this site: this one follows.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === THEME_KEY || e.key === RUNS_KEY || e.key === ZP_EXPLAIN_KEY) {
      theme = readTheme(); runScale = readRunScale(); zpExplain = readZpExplain();
      apply(); changed();
    } else if (e.key === null || e.key === 'zra-github') changed(); // the GitHub login (kernel/share/gist.ts)
  });
}

/** Draws the component again when a setting changes. */
export function useSettings() {
  const [, bump] = useState(0);
  useEffect(() => { const f = () => bump((n) => n + 1); listeners.add(f); return () => { listeners.delete(f); }; }, []);
  return { theme, runScale, zpExplain };
}

// Inline colours, light: on elements only, as they're made, unless marked data-tone="keep" (a mask's
// black and white). A style object may be shared, so it's copied.
const PAINT = ['fill', 'stroke', 'color', 'stop-color', 'stopColor', 'flood-color', 'floodColor', 'lighting-color'];
const SHADOWS = /^(boxShadow|box-shadow|filter)$/;
const before = options.vnode;
options.vnode = (v) => {
  if (theme === 'light' && typeof v.type === 'string' && v.props && (v.props as Record<string, unknown>)['data-tone'] !== 'keep') {
    const p = v.props as Record<string, unknown>;
    for (const k of PAINT) if (typeof p[k] === 'string') p[k] = lightValue(p[k] as string);
    const s = p.style;
    if (typeof s === 'string') p.style = lightValue(s);
    else if (s && typeof s === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(s)) out[k] = typeof x === 'string' ? lightValue(x, SHADOWS.test(k)) : x;
      p.style = out;
    }
  }
  before?.(v);
};
