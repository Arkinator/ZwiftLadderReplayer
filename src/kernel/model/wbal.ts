import type { PowerRace } from '../zwiftpower/history';
import type { ProfileRace, Rider, Stream } from './types';
import { batteryOptions, effortBattery, type EffortBattery } from './battery';

// W' balance: how much of a rider's anaerobic work capacity (W', J) above Critical Power (CP, W)
// is left at each second. Both are estimated, so this is a guess, not a measurement.

/** Durations the 2-parameter CP model is fitted over, s (the usual 2–20 min range). */
const FIT_DURATIONS = [120, 300, 600, 1200];
/** Profile races this long before the race still count towards the rider's best efforts. */
const HISTORY_DAYS = 90;
/** Plausible W' range; fitted values are clamped into it (J). */
const W_PRIME_MIN = 6000, W_PRIME_MAX = 30000;
/** How far above the fitted CP the race may push it. */
const CP_MAX_RAISE = 1.6;
const CP_SEARCH_ROUNDS = 30;

export interface Energy {
  cp: number; // W
  wPrime: number; // J
  /** CP was raised above the fit so the race doesn't overdraw W'. */
  cpRaised: boolean;
  /** Earlier races the fit drew on, oldest first. */
  history: { date: string; eventId: number | null }[];
  /** Of those, how many were the rider's ZwiftPower races (beside the profile's). */
  zpRaces: number;
  /** W' balance at each stream sample, J. */
  balance: Float64Array;
  /** The replay's effort battery (battery.ts), on the scouted CP / W′ without the raise. */
  battery: EffortBattery;
}

/** Best average power for each duration within the stream, W. */
export function meanMaxPower(s: Stream, durations: number[]): Record<number, number> {
  const n = s.power.length;
  const pre = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) pre[i + 1] = pre[i] + s.power[i];
  const out: Record<number, number> = {};
  for (const d of durations) {
    if (d > n) continue;
    let best = 0;
    for (let i = d; i <= n; i++) best = Math.max(best, pre[i] - pre[i - d]);
    out[d] = best / d;
  }
  return out;
}

/** Least-squares fit of work = CP·t + W' over (duration, best power) points. */
export function fitCriticalPower(points: { t: number; p: number }[]): { cp: number; wPrime: number } | null {
  if (points.length < 2) return null;
  const xs = points.map((q) => q.t), ys = points.map((q) => q.p * q.t);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < xs.length; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; }
  if (sxx === 0) return null;
  const cp = sxy / sxx, wPrime = my - cp * mx;
  return cp > 0 && wPrime > 0 ? { cp, wPrime: Math.min(W_PRIME_MAX, Math.max(W_PRIME_MIN, wPrime)) } : null;
}

/** Skiba's differential W' balance: drains by (P − CP) above CP, refills proportionally to what's missing below it. */
export function wPrimeBalance(s: Stream, cp: number, wPrime: number, until = Infinity): Float64Array {
  const out = new Float64Array(s.t.length);
  let bal = wPrime;
  for (let i = 0; i < s.t.length; i++) {
    const dt = i ? s.t[i] - s.t[i - 1] : 0;
    const p = s.t[i] <= until ? s.power[i] : 0;
    if (p > cp) bal -= (p - cp) * dt;
    else bal += ((cp - p) * dt * (wPrime - bal)) / wPrime;
    out[i] = Math.min(wPrime, bal);
  }
  return out;
}

/**
 * CP, W' and the W' balance through the race. Needs the rider's profile with recent races, or their
 * ZwiftPower races (`more`) of the 90 days before: from this race alone the estimate is too much of
 * a guess to show, so those riders get null.
 */
export function estimateEnergy(rider: Rider, raceDate: string, more: PowerRace[] = []): Energy | null {
  const s = rider.stream;
  const recent = (rider.profile?.races ?? []).filter((r) => inWindow(r, raceDate)).sort((a, b) => a.date.localeCompare(b.date));
  const zp = more.filter((r) => inWindow(r, raceDate)).sort((a, b) => a.date.localeCompare(b.date));
  if (!s || !(recent.length + zp.length)) return null;
  const kg = rider.weightKg ?? latestKg(rider);
  const fit = fitBests(meanMaxPower(s, FIT_DURATIONS), recent, zp, kg);
  if (!fit) return null;
  // The effort battery runs on CP / W′ as scouted before the race (the earlier races alone, as the
  // Ladder HUD's race.json), else on this fit.
  const scouted = fitBests({}, recent, zp, kg);

  // Race bests aren't all-out efforts, so the fitted CP is a lower bound: with it, riders sit
  // above CP for a third of a race and overdraw W' many times over. Raise CP until the hardest
  // moment of the race just empties W' (assumes every rider hit their limit once, typically the
  // finish). Checked against the one profile FTP we have: Matthias, FTP 244 W → CP 247 W.
  const until = rider.lineTime ?? Infinity;
  const minBalance = (cp: number) => Math.min(...wPrimeBalance(s, cp, fit.wPrime, until));
  let cp = fit.cp;
  if (minBalance(cp) < 0) {
    let lo = fit.cp, hi = fit.cp * CP_MAX_RAISE;
    for (let k = 0; k < CP_SEARCH_ROUNDS; k++) {
      const mid = (lo + hi) / 2;
      if (minBalance(mid) < 0) lo = mid; else hi = mid;
    }
    cp = hi;
  }
  const history = [...recent.map((r) => ({ date: r.date, eventId: r.eventId })), ...zp.map((r) => ({ date: r.date, eventId: null }))].sort((a, b) => a.date.localeCompare(b.date));
  const base = scouted ?? fit;
  const battery = { ...effortBattery(s, base.cp, base.wPrime, until), scoutedFrom: scouted ? 'history' as const : 'race' as const };
  return { cp, wPrime: fit.wPrime, cpRaised: cp > fit.cp, history, zpRaces: zp.length, balance: wPrimeBalance(s, cp, fit.wPrime, until), battery };
}

/** CP / W′ fitted on the best powers of `best` (this race's, or none) and the earlier races'. */
function fitBests(best: Record<number, number>, recent: ProfileRace[], zp: PowerRace[], kg: number | null): { cp: number; wPrime: number } | null {
  best = { ...best };
  for (const r of recent) for (const d of FIT_DURATIONS) if (r.curveW[d]) best[d] = Math.max(best[d] ?? 0, r.curveW[d]);
  for (const r of zp) {
    for (const d of FIT_DURATIONS) {
      const w = r.curveW[d] > 0 ? r.curveW[d] : r.curveWkg[d] > 0 && kg ? r.curveWkg[d] * kg : 0;
      if (w) best[d] = Math.max(best[d] ?? 0, w);
    }
  }
  // ZwiftPower has no 10 min best: one from the race or the ladder under their ZwiftPower 20 min
  // would bend the curve the wrong way (and fail the fit), so a best below a longer one's is left out.
  const pts = FIT_DURATIONS.filter((d, k) => best[d] && !(zp.length && FIT_DURATIONS.slice(k + 1).some((u) => best[u] > best[d])));
  return fitCriticalPower(pts.map((d) => ({ t: d, p: best[d] })));
}

const skibaFrac = new WeakMap<Energy, Float64Array>();

/** The battery the replay shows, 0–1 at each stream sample: the effort battery, or Skiba's W′ balance behind the switch (battery.ts). */
export function shownBattery(e: Energy): Float64Array {
  if (batteryOptions().display === 'effort') return e.battery.frac;
  let f = skibaFrac.get(e);
  if (!f) { f = Float64Array.from(e.balance, (b) => Math.max(0, Math.min(1, b / e.wPrime))); skibaFrac.set(e, f); }
  return f;
}

/** What power zones are measured against, and where it came from. */
export interface Threshold {
  w: number;
  /** ftp: the rider's profile FTP; cp: CP from their recent races; race: CP fitted from this race alone, a rough guess. */
  from: 'ftp' | 'cp' | 'race';
}

const raceCp = new WeakMap<Stream, number | null>();

/**
 * The power zones' 100%: profile FTP, else CP from recent races, else CP fitted from this race
 * alone (a zwift.com race before, or without, the riders' public rides). The last is raised until
 * the race just empties W' once, like estimateEnergy, so it isn't the low bound race bests give.
 */
export function zoneThreshold(rider: Rider): Threshold | null {
  if (rider.ftp) return { w: rider.ftp, from: 'ftp' };
  if (rider.energy) return { w: rider.energy.cp, from: 'cp' };
  const s = rider.stream;
  if (!s) return null;
  if (!raceCp.has(s)) {
    const best = meanMaxPower(s, FIT_DURATIONS);
    const fit = fitCriticalPower(FIT_DURATIONS.filter((d) => best[d]).map((d) => ({ t: d, p: best[d] })));
    let cp: number | null = null;
    if (fit) {
      const until = rider.lineTime ?? Infinity;
      const minBalance = (c: number) => Math.min(...wPrimeBalance(s, c, fit.wPrime, until));
      let lo = fit.cp, hi = fit.cp * CP_MAX_RAISE;
      if (minBalance(lo) < 0) {
        for (let k = 0; k < CP_SEARCH_ROUNDS; k++) { const mid = (lo + hi) / 2; if (minBalance(mid) < 0) lo = mid; else hi = mid; }
        cp = hi;
      } else cp = lo;
    } else if (best[600]) cp = best[600] * 0.9;
    raceCp.set(s, cp && cp > 50 ? cp : null);
  }
  const w = raceCp.get(s);
  return w ? { w, from: 'race' } : null;
}

/** Riders with their W' estimate attached; run after profiles are attached so their history counts. `zp`: their ZwiftPower races, by Zwift id. */
export function withEnergy(riders: Rider[], raceDate: string, zp?: Map<number, PowerRace[]>): Rider[] {
  return riders.map((r) => ({ ...r, energy: estimateEnergy(r, raceDate, zp?.get(r.id)) }));
}

/**
 * Races from the days before this one: the profile is fetched today and lists later races too,
 * which must not leak into an old race. Profile dates are bare days, so compare whole days and
 * leave out the race day itself (this race counts through its own stream).
 */
/** The rider's latest profile weight, kg. */
function latestKg(r: Rider): number | null {
  const h = r.profile?.weightKg;
  return h?.length ? h.reduce((a, b) => (a.date >= b.date ? a : b)).value : null;
}

function inWindow(r: Pick<ProfileRace, 'date'>, raceDate: string): boolean {
  const days = (Date.parse(raceDate.slice(0, 10)) - Date.parse(r.date)) / 86_400_000;
  return days >= 1 && days <= HISTORY_DAYS;
}
