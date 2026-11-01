import type { Analysis } from '../analysis';
import { interp } from '../model/course';
import type { Dated, RaceData, Rider } from '../model/types';
import type { PowerRace } from '../zwiftpower/history';
import type { MoveInput } from './physics';

// What the move model reads of a Wattson race, the way Ladder Buddy reads a share for it
// (src/fit/races.js loadShare, scripts/sim-spike-export.mjs): only riders with a CP fitted on their
// ladder races of the 90 days before (2 or more of the 2, 5, 10, 20 min bests), a weight on their
// profile (to 0.1 kg) and data from the start; the distance along the course by whole second (gaps up to 5 s held),
// speed as the distance gained over the second before, the grade over ±20 m of the course.
// The model was trained on these riders only ('scouted'). Wattson reads every rider ('all', the
// default): one without recent ladder bests gets a CP as Ladder Buddy's scouting falls back to it
// (profile FTP, Zwift's estimate, 3.4 W/kg), and a weight from the race; otherwise they would get
// no moves, and the others' groups and draft would be worked out without them.
// Wattson also fits the CP on the rider's other races in those 90 days, from ZwiftPower where this
// browser has them ('zp'): most riders race far more than the ladder, and their ladder bests alone
// often miss what they can do.

const FIT_S = [120, 300, 600, 1200];
const BEST_DAYS = 90;
const FILL_S = 5;
const DAY_MS = 86_400_000;

/** Ladder Buddy's scouting defaults (src/scout/race.js). */
const DEFAULT_CP_WKG = 3.4, DEFAULT_WEIGHT_KG = 75;

/** Where a rider's CP came from: their ladder bests of the 90 days before, with their ZwiftPower races ('zp'), else a fallback. */
export type CpFrom = 'd90' | 'zp' | 'ftp' | 'zftp' | 'default';

const latest = (h: Dated[] | undefined) => (h?.length ? h.reduce((a, b) => (a.date >= b.date ? a : b)).value : null);

/**
 * CP from the 90-day bests before the race: work against duration, least squares (Ladder Buddy's
 * fitCriticalPower); `more`: their other races (ZwiftPower's), beside the ladder's.
 */
export function scoutCp(r: Rider, raceDate: string, kg: number, more: PowerRace[] = []): number | null {
  const day = Date.parse(raceDate.slice(0, 10));
  const best: Record<number, number> = {};
  for (const x of [...(r.profile?.races ?? []), ...more]) {
    const age = (day - Date.parse(x.date)) / DAY_MS;
    if (!(age >= 1 && age <= BEST_DAYS)) continue;
    for (const t of FIT_S) {
      const w = x.curveW?.[t] > 0 ? x.curveW[t] : x.curveWkg?.[t] > 0 ? x.curveWkg[t] * kg : null;
      if (w) best[t] = Math.max(best[t] ?? 0, w);
    }
  }
  // ZwiftPower has no 10 min best: a ladder one under their ZwiftPower 20 min would bend the curve
  // the wrong way (and fail the fit), so a best below a longer one's is left out.
  const pts = FIT_S.filter((t, k) => best[t] > 0 && !(more.length && FIT_S.slice(k + 1).some((u) => best[u] > best[t])));
  if (pts.length < 2) return null;
  const mx = pts.reduce((a, t) => a + t, 0) / pts.length;
  const my = pts.reduce((a, t) => a + best[t] * t, 0) / pts.length;
  let sxy = 0, sxx = 0;
  for (const t of pts) { sxy += (t - mx) * (best[t] * t - my); sxx += (t - mx) ** 2; }
  if (!sxx) return null;
  const cp = sxy / sxx, wPrime = my - cp * mx;
  return cp > 0 && wPrime > 0 ? Math.round(cp) : null;
}

/** Samples by whole second, gaps up to FILL_S held; NaN where there's none. */
function bySecond(t: Float64Array, v: Float64Array, T: number): Float64Array {
  const out = new Float64Array(T).fill(NaN);
  for (let i = 0; i < t.length; i++) {
    const s = Math.round(t[i]);
    if (s >= 0 && s < T) out[s] = v[i];
  }
  let last = NaN, gap = 0;
  for (let s = 0; s < T; s++) {
    if (!Number.isNaN(out[s])) { last = out[s]; gap = 0; } else if (!Number.isNaN(last) && ++gap <= FILL_S) out[s] = last;
  }
  return out;
}

/**
 * The move model's input for a race Wattson has read, with its surges and sprints; `zp`: the riders'
 * ZwiftPower races, by Zwift id (not for 'scouted', which reads as Ladder Buddy does).
 */
export function moveInput(race: RaceData, analysis: Pick<Analysis, 'events'> | null, riders: 'all' | 'scouted' = 'all', zp?: Map<number, PowerRace[]>): MoveInput & { cpFrom: CpFrom[] } {
  const c = race.course;
  let end = 0;
  for (const r of race.riders) if (r.stream?.t.length) end = Math.max(end, r.stream.t[r.stream.t.length - 1]);
  const T = Math.ceil(end) + 1;
  const ele = (m: number) => interp(c.d, c.ele, m);
  const grade0 = (m: number) => Math.max(-0.2, Math.min(0.2, (ele(m + 20) - ele(Math.max(0, m - 20))) / 40));
  const inp: MoveInput & { cpFrom: CpFrom[] } = { event: race.eventId, date: race.date || null, ids: [], cp: [], kg: [], T, d: [], v: [], power: [], grade: [], surges: [], cpFrom: [] };
  // In id order, as Ladder Buddy reads them (a share's riders by key): ties fall the same way.
  for (const r of [...race.riders].sort((a, b) => a.id - b.id)) {
    const s = r.stream, w = latest(r.profile?.weightKg) ?? (riders === 'all' ? r.weightKg ?? DEFAULT_WEIGHT_KG : null);
    if (!s?.t.length || !w || (riders === 'scouted' && s.t[0] > 1)) continue;
    const kg = Math.round(w * 10) / 10;
    const more = riders === 'all' ? zp?.get(r.id) ?? [] : [];
    const ladder = race.date ? scoutCp(r, race.date, kg) : null;
    let cp = race.date && more.length ? scoutCp(r, race.date, kg, more) : ladder, from: CpFrom = cp !== ladder ? 'zp' : 'd90';
    if (!cp && riders === 'scouted') continue;
    if (!cp) {
      const ftp = latest(r.profile?.ftp), zftp = latest(r.profile?.zftp);
      [cp, from] = ftp ? [ftp, 'ftp'] : zftp ? [zftp, 'zftp'] : [Math.round(DEFAULT_CP_WKG * kg), 'default'];
    }
    const d = bySecond(s.t, s.d, T), p = bySecond(s.t, s.power, T);
    const v = new Float64Array(T).fill(NaN), power = new Float64Array(T).fill(NaN), grade = new Float64Array(T).fill(NaN);
    for (let t = 0; t < T; t++) {
      // Off the road: not started, or over the line.
      if (Number.isNaN(d[t]) || d[t] >= c.total) { d[t] = NaN; continue; }
      v[t] = t > 0 && !Number.isNaN(d[t - 1]) ? d[t] - d[t - 1] : 0;
      power[t] = Number.isNaN(p[t]) ? 0 : p[t];
      grade[t] = grade0(d[t]);
    }
    inp.ids.push(r.id); inp.cp.push(cp); inp.kg.push(kg); inp.cpFrom.push(from);
    inp.d.push(d); inp.v.push(v); inp.power.push(power); inp.grade.push(grade);
  }
  const ids = new Set(inp.ids);
  inp.surges = (analysis?.events ?? [])
    .filter((e) => (e.type === 'surge' || e.type === 'sprint') && ids.has(e.rider))
    .map((e) => ({ rider: e.rider, t0: e.t0, t1: e.t1 }));
  return inp;
}
