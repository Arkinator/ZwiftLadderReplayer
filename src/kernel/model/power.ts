import type { Stream } from './types';

/** Rolling window for Normalized Power, s (Coggan). */
export const NP_ROLLING_S = 30;

/** Indices of samples with from < t <= to. */
function range(s: Stream, from: number, to: number): [number, number] {
  let a = 0;
  while (a < s.t.length && s.t[a] <= from) a++;
  let b = a;
  while (b < s.t.length && s.t[b] <= to) b++;
  return [a, b];
}

/** Mean power over (from, to], W; 0 if no samples. */
export function averagePower(s: Stream, from: number, to: number): number {
  const [a, b] = range(s, from, to);
  let sum = 0;
  for (let i = a; i < b; i++) sum += s.power[i];
  return b > a ? sum / (b - a) : 0;
}

/**
 * Normalized Power over (from, to], W: 30 s rolling average, raised to the 4th power, averaged,
 * 4th root. The rolling average reaches back before `from` where data exists, so a short window
 * isn't skewed by a ramp-up at its start.
 */
export function normalizedPower(s: Stream, from: number, to: number): number {
  const [a, b] = range(s, from, to);
  if (b <= a) return 0;
  let acc = 0;
  for (let i = a; i < b; i++) {
    const lo = Math.max(0, i - NP_ROLLING_S + 1);
    let sum = 0;
    for (let k = lo; k <= i; k++) sum += s.power[k];
    acc += (sum / (i - lo + 1)) ** 4;
  }
  return (acc / (b - a)) ** 0.25;
}

/**
 * Smoothness over (from, to]: average power ÷ Normalized Power, the inverse of the Variability
 * Index (VI = NP / AP; 1.00 is perfectly even). The rolling average stays inside the window, a
 * third of its length within 5–30 s, so short windows aren't skewed by riding before them.
 */
export function smoothness(s: Stream, from: number, to: number): { avg: number; np: number; pct: number } | null {
  const [a, b] = range(s, from, to);
  if (b - a < 3) return null;
  const w = Math.max(5, Math.min(NP_ROLLING_S, Math.floor((b - a) / 3)));
  let sum = 0, acc = 0;
  for (let i = a; i < b; i++) {
    sum += s.power[i];
    const lo = Math.max(a, i - w + 1);
    let r = 0;
    for (let k = lo; k <= i; k++) r += s.power[k];
    acc += (r / (i - lo + 1)) ** 4;
  }
  const avg = sum / (b - a), np = (acc / (b - a)) ** 0.25;
  return np > 0 ? { avg, np, pct: smoothPct(avg, np) } : null;
}

/**
 * Average power and NP as a smoothness %, mirrored around 1: AP/NP = 0.5 and 2 both give 50 %.
 * NP below average only happens in short windows (the rolling average lags a fresh kick), and is
 * just as uneven as the other way round.
 */
export function smoothPct(avg: number, np: number): number {
  if (avg <= 0 || np <= 0) return 0;
  const r = avg / np;
  return Math.min(r, 1 / r) * 100;
}
