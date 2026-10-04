import type { RiderChannels } from './channels';
import type { AnalysisConfig } from './config';
import { round } from './events';
import type { RiderState } from './states';

// Two separate things:
// 1. Measured: how far behind the wheel ahead a rider sat while in a group.
// 2. Estimated: how much power that saved, from a road-physics model whose drag area (CdA) is
//    fitted on the rider's own seconds without a wheel to follow. The fit error says how far to
//    trust it; Zwift's own draft model isn't public.

const G = 9.81;
/** Drag areas outside this range mean the fit didn't work (bad weight, odd data), m². */
const CDA_PLAUSIBLE: [number, number] = [0.15, 0.6];

export interface DraftStats {
  rider: number;
  measured: {
    seconds: number;
    /** Share of in-group seconds per bin; bin i covers (edge[i-1], edge[i]] m, the last is open-ended. */
    bins: { toM: number | null; seconds: number; share: number }[];
    medianM: number | null;
    p25M: number | null;
    p75M: number | null;
  };
  estimate: {
    label: 'estimate';
    massKg: number;
    cda: number;
    plausible: boolean;
    fitOn: RiderState[];
    fitWindows: number;
    /** RMS error of modelled vs measured power on the fit windows, W and % of their mean power. */
    fitRmseW: number;
    fitRmsePct: number;
    followingWindows: number;
    /** Modelled power without a wheel minus measured power, averaged over following windows. */
    savedW: number;
    savedPct: number;
  } | null;
}

interface Win { p: number; aero: number; rest: number }

export function draftStats(c: RiderChannels, states: (RiderState | null)[], config: AnalysisConfig): DraftStats {
  const gaps: number[] = [];
  states.forEach((s, t) => { if (s && c.groupSize[t] > 1 && c.groupRank[t] > 1 && Number.isFinite(c.wheelGapM[t])) gaps.push(c.wheelGapM[t]); });
  gaps.sort((a, b) => a - b);
  const edges = config.draft.binsM;
  const bins = [...edges, null].map((toM, i) => {
    const lo = i ? edges[i - 1] : -Infinity, hi = toM ?? Infinity;
    const seconds = gaps.filter((g) => g > lo && g <= hi).length;
    return { toM, seconds, share: gaps.length ? round(seconds / gaps.length, 3)! : 0 };
  });
  const q = (f: number) => (gaps.length ? round(gaps[Math.min(gaps.length - 1, Math.floor(f * gaps.length))], 1) : null);
  return {
    rider: c.rider.id,
    measured: { seconds: gaps.length, bins, medianM: q(0.5), p25M: q(0.25), p75M: q(0.75) },
    estimate: estimate(c, states, config),
  };
}

function estimate(c: RiderChannels, states: (RiderState | null)[], config: AnalysisConfig): DraftStats['estimate'] {
  const w = c.rider.weightKg;
  if (!w) return null;
  const m = w + config.draft.bikeKg;
  const { rho, crr, drivetrainEff: eta, windowS } = config.draft;

  /** Non-overlapping windows lying entirely in one of `want`. */
  const windows = (want: RiderState[]): Win[] => {
    const out: Win[] = [];
    let t = 0;
    while (t + windowS <= states.length) {
      const s = states[t];
      let ok = !!s && want.includes(s);
      for (let k = t; ok && k < t + windowS; k++) ok = states[k] === s && c.speed[k] > 2;
      if (!ok) { t++; continue; }
      let p = 0, aero = 0, rest = 0;
      for (let k = t; k < t + windowS; k++) {
        const v = c.speed[k], g = c.grade[k] / 100, cos = 1 / Math.sqrt(1 + g * g);
        p += c.power[k];
        aero += 0.5 * rho * v ** 3;
        rest += crr * m * G * v * cos + m * G * v * g * cos;
      }
      const v0 = c.speed[t], v1 = c.speed[t + windowS - 1];
      rest += 0.5 * m * (v1 * v1 - v0 * v0); // kinetic energy change over the window, J
      out.push({ p: p / windowS, aero: aero / windowS, rest: rest / windowS });
      t += windowS;
    }
    return out;
  };

  let fitOn: RiderState[] = ['solo'];
  let fit = windows(fitOn);
  if (fit.length * windowS < config.draft.minSoloFitS) { fitOn = ['solo', 'front']; fit = windows(fitOn); }
  if (fit.length < 3) return null;
  // P·η = CdA·aero + rest  →  least squares for CdA through the origin.
  let sxy = 0, sxx = 0;
  for (const x of fit) { sxy += x.aero * (x.p * eta - x.rest); sxx += x.aero * x.aero; }
  const cda = sxy / sxx;
  const model = (x: Win) => (cda * x.aero + x.rest) / eta;
  const rmse = Math.sqrt(fit.reduce((s, x) => s + (model(x) - x.p) ** 2, 0) / fit.length);
  const meanP = fit.reduce((s, x) => s + x.p, 0) / fit.length;

  const fol = windows(['following']);
  const saved = fol.length ? fol.reduce((s, x) => s + (model(x) - x.p), 0) / fol.length : 0;
  const modelled = fol.length ? fol.reduce((s, x) => s + model(x), 0) / fol.length : 0;
  return {
    label: 'estimate',
    massKg: round(m, 1)!,
    cda: round(cda, 3)!,
    plausible: cda >= CDA_PLAUSIBLE[0] && cda <= CDA_PLAUSIBLE[1],
    fitOn,
    fitWindows: fit.length,
    fitRmseW: Math.round(rmse),
    fitRmsePct: round((rmse / meanP) * 100, 1)!,
    followingWindows: fol.length,
    savedW: Math.round(saved),
    savedPct: modelled > 0 ? round((saved / modelled) * 100, 1)! : 0,
  };
}
