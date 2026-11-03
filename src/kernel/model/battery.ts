import { B_ST, type BatteryConstants } from './battery-constants';
import type { Stream } from './types';

// The replay's battery (display only; the planner and simulator keep their own W′ model).
//
// Opt-in since 3 Nov: an *effort battery* ("Bst", from the Ladder HUD repo's battery2 work): a fast
// tank on the rider's scouted CP and W′ that drains with the work done above CP and refills fast below
// it (kf ≈ 6 × Skiba's rate: half a drain back in a median 26 s). It reads high and tracks recent hard
// efforts; it is not a drop or blow-up prediction. Exploratory (not pre-registered), so the default
// stays Skiba's W′ balance (wbal.ts) until the user picks it or a confirmatory run passes:
// setBatteryOptions({ display: 'effort' }) turns it on.

/** Samples further apart than this are not integrated over (the power in between is unknown), as the HUD's wbal.js. */
export const MAX_DT_S = 5;

export interface EffortBattery {
  /** Battery shown at each stream sample, 0–1. */
  frac: Float64Array;
  /** The tank F at each sample, J (may go below 0 in an overdraw). */
  fuel: Float64Array;
  /** Drain threshold, W: c1 × cpScale × scouted CP. */
  thresholdW: number;
  /** Tank size, J: wpScale × scouted W′. */
  capacityJ: number;
  /** The scouted CP / W′ it runs on, and where they came from: the rider's earlier races, or this race too (no history fit). */
  cp0: number;
  w0: number;
  scoutedFrom: 'history' | 'race';
}

/**
 * B-scouted.json's "transfer" equations, per stream sample i (dt = t[i] − t[i−1]; the first sample
 * and gaps over MAX_DT_S are not integrated; power after `until` counts as 0):
 * CP = cpScale·cp0, W = wpScale·w0, thr = c1·CP, F starts at W;
 * p > thr: F −= (p − thr)·dt; else F += kf·(thr − p)·dt·(W − F)/W.
 * x = F/W; battery = x − τ·ln(½(1 + e^(−(1 − x)/τ))) (B's soft-min against its slow tank, held full:
 * up to τ·ln 2 above x when low, x at full); shown clamp(battery, 0, 1).
 * Sample i holds the state after it, as wPrimeBalance (the HUD's Python value at second i + 1).
 */
export function effortBattery(s: Stream, cp0: number, w0: number, until = Infinity, k: BatteryConstants = B_ST): Omit<EffortBattery, 'scoutedFrom'> {
  const n = s.t.length;
  const frac = new Float64Array(n), fuel = new Float64Array(n);
  const thr = k.c1 * k.cpScale * cp0, cap = k.wpScale * w0;
  let f = cap;
  for (let i = 0; i < n; i++) {
    const dt = i ? s.t[i] - s.t[i - 1] : 0;
    if (dt > 0 && dt <= MAX_DT_S) {
      const p = s.t[i] <= until ? s.power[i] : 0;
      if (p > thr) f -= (p - thr) * dt;
      else f += (k.kf * (thr - p) * dt * (cap - f)) / cap;
    }
    fuel[i] = f;
    frac[i] = Math.min(1, Math.max(0, softMin(f / cap, k.tau)));
  }
  return { frac, fuel, thresholdW: thr, capacityJ: cap, cp0, w0 };
}

/** B's soft-min of x and a full slow tank (1): min(x, 1) − τ·ln(½(e^(−(x − m)/τ) + e^(−(1 − m)/τ))). */
export function softMin(x: number, tau: number): number {
  const m = Math.min(x, 1);
  return m - tau * Math.log(0.5 * (Math.exp(-(x - m) / tau) + Math.exp(-(1 - m) / tau)));
}

// The display switch, set once before a replay is read (as plan/options.ts for the sim).
export interface BatteryOptions {
  /** wprime: Skiba's W′ balance (the default); effort: the effort battery (Bst, opt-in). */
  display: 'effort' | 'wprime';
}

let opts: BatteryOptions = { display: 'wprime' };

export const batteryOptions = (): BatteryOptions => opts;
export function setBatteryOptions(o: Partial<BatteryOptions>): void { opts = { ...opts, ...o }; }
