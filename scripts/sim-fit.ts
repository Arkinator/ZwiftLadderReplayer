// Fits for the sim's W1 switches (src/kernel/plan/options.ts) on the Ladder HUD's TRAINING races
// (never a held one): from the real streams, read as the sim reads a race (simOfRace, startAt).
//
//   pace     mean power ÷ scouted CP of riders in a group, by grade × race progress × group size
//   aero     the drag share riders in a group pay, from power, speed and grade (median, by size × grade)
//   form     within-rider sd of log(race 20-min best ÷ scouted CP), riders with 3+ races
//   cpScale  per CP/W′ scale: W′ share left where riders are lost (lost-v1) against where they hold on
//   typical  the field's behaviour (behaviour.ts TYPICAL) pooled from Wattson's digests of the races
//
// RACES=train.txt SHARES=… OUT=fit.json SLICE=0/3 node bundle.mjs   (merged by sim-fit-merge)

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseReplay } from '../src/kernel/ladder/replay';
import { unpackShare } from '../src/kernel/share/gist';
import { attachProfiles } from '../src/kernel/ladder/profile';
import { withEnergy } from '../src/kernel/model/wbal';
import { analyzeRace } from '../src/kernel/analysis/index';
import { digestRace } from '../src/kernel/scout/digest';
import { simOfRace, startAt } from '../src/kernel/plan/live';
import { gradeAt } from '../src/kernel/plan/course';
// @ts-expect-error plain JS, the Ladder HUD's one lost rule
import { lostAt } from '../../zwiftLadderBuddy/src/fit/lost-rule.js';

const env = process.env;
const RACES = readFileSync(env.RACES!, 'utf8').split('\n').map((x) => x.trim()).filter(Boolean);
const [SL, SN] = (env.SLICE ?? '0/1').split('/').map(Number);
const SHARES = env.SHARES!;
const G = 9.81, CRR = 0.004, RHO = 1.225, BIKE = 8;

export const GRADE_EDGES = [-0.04, -0.02, -0.005, 0.005, 0.02, 0.04, 0.06];
export const PROG_EDGES = [0.25, 0.5, 0.75, 0.9];
export const SIZE_EDGES = [2, 4, 7];
const bin = (x: number, e: number[]) => { let k = 0; while (k < e.length && x >= e[k]) k++; return k; };
const SCALES = [0.85, 0.9, 0.95, 1.0, 1.05, 1.1, 1.15, 1.2, 1.3];

const pace: Record<string, { s: number; n: number; xs: number[] }> = {};
const aero: Record<string, number[]> = {};
const form: Record<number, number[]> = {};
const cps = SCALES.map(() => ({ lostLow: 0, lost: 0, heldLow: 0, held: 0 }));
const digests: unknown[] = [];

function bySecond(t: Float64Array, v: Float64Array, end: number): (number | null)[] {
  const out: (number | null)[] = new Array(end + 1).fill(null);
  let k = 0;
  for (let u = 0; u <= end; u++) {
    while (k + 1 < t.length && t[k + 1] <= u) k++;
    if (!t.length || u < t[0] || u > t[t.length - 1]) continue;
    out[u] = k + 1 < t.length && t[k] < u ? v[k] + ((v[k + 1] - v[k]) * (u - t[k])) / Math.max(1e-9, t[k + 1] - t[k]) : v[k];
  }
  return out;
}
const meanOf = (a: (number | null)[], u0: number, u1: number) => { let s = 0, n = 0; for (let u = Math.max(0, u0); u <= u1 && u < a.length; u++) if (a[u] !== null) { s += a[u]!; n++; } return n ? s / n : NaN; };

async function one(id: string) {
  const f = `${SHARES}/${id}.zra`;
  if (!existsSync(f)) return;
  const shared = await unpackShare(readFileSync(f, 'utf8'));
  const parsed = parseReplay(shared.replay);
  const race0 = { ...parsed, riders: withEnergy(attachProfiles(parsed.riders, shared.profiles, parsed.date), parsed.date) };
  for (const r of race0.riders) r.profile = shared.profiles.find((p) => p.id === r.id) ?? null;
  // Behaviour: Wattson's digests.
  try { digests.push(...digestRace(race0, analyzeRace(race0), race0.riders.map((r) => r.id)).map((d) => ({ ...d, curve: undefined }))); } catch { /* skip */ }
  const sim = simOfRace(race0);
  if (!sim) return;
  const { course, riders } = sim, n = riders.length;
  const L = race0.course.total || course.lengthM, scale = course.lengthM / L;
  const strm = riders.map((r) => race0.riders.find((x) => x.id === r.id)?.stream);
  const end = Math.ceil(Math.max(...strm.map((s) => (s?.t.length ? s.t[s.t.length - 1] : 0))));
  const D = strm.map((s) => (s ? bySecond(s.t, s.d, end) : [])), P = strm.map((s) => (s ? bySecond(s.t, s.power, end) : []));
  const V = strm.map((s) => (s ? bySecond(s.t, s.speed, end) : []));
  const firstLine = Math.min(...race0.riders.map((r) => r.lineTime ?? Infinity));
  const stopT = Math.min(end, Number.isFinite(firstLine) ? firstLine - 30 : end);

  // Form: race 20-min best against the scouted CP.
  riders.forEach((r, i) => {
    const p = P[i]; if (!p.length || r.from !== 'bests') return;
    let best = 0, s = 0, k = 0;
    for (let u = 0; u < p.length; u++) { s += p[u] ?? 0; k++; if (k > 1200) s -= p[u - 1200] ?? 0; if (k >= 1200) best = Math.max(best, s / 1200); }
    if (best > 0) (form[r.id] ??= []).push(Math.log(best / r.cp));
  });

  // Pace and aero from groups every 10 s.
  for (let t = 60; t < stopT; t += 10) {
    const st = startAt(race0, riders, course.lengthM, t);
    for (const g of st.groups) {
      const prog = g.pos / course.lengthM, grade = gradeAt(course, g.pos), m = g.members.length;
      const key = `${bin(grade, GRADE_EDGES)}|${bin(prog, PROG_EDGES)}|${bin(m, SIZE_EDGES)}`;
      let sum = 0, cnt = 0;
      for (const i of g.members) {
        if (riders[i].from !== 'bests') continue;
        const pm = meanOf(P[i], t - 5, t + 4);
        if (!Number.isFinite(pm)) continue;
        sum += pm / riders[i].cp; cnt++;
        const v0 = meanOf(V[i], t - 6, t - 4), v1 = meanOf(V[i], t + 4, t + 6), v = meanOf(V[i], t - 5, t + 4);
        const d0 = D[i][t - 5], d1 = D[i][t + 5];
        if (!(v > 4) || d0 === null || d1 === null || !(d1 - d0 > 20)) continue;
        // Grade over those 10 s, on the sim's course.
        let gs = 0; for (let x = 0; x <= 4; x++) gs += gradeAt(course, (d0 + ((d1 - d0) * x) / 4) * scale) / 5;
        const th = Math.atan(gs), mass = riders[i].weightKg + BIKE, a = (v1 - v0) / 10;
        const implied = (pm / v - mass * G * (Math.sin(th) + CRR * Math.cos(th)) - mass * a) / (0.5 * RHO * riders[i].cda * v * v);
        (aero[`${Math.min(m, 12)}|${bin(gs, [-0.02, 0.02])}`] ??= []).push(implied);
      }
      if (cnt) { const b = (pace[key] ??= { s: 0, n: 0, xs: [] }); b.s += sum / cnt; b.n++; if (b.xs.length < 4000) b.xs.push(sum / cnt); }
    }
  }

  // CP scale: W′ share at the first loss (lost-v1, the 2 s group every 5 s) against the lowest of those who hold on.
  const lostT = new Float64Array(n).fill(NaN);
  const finaleT = Math.min(stopT, ...D.map((d) => { for (let u = 0; u < d.length; u++) if (d[u] !== null && d[u]! >= L - 2000) return u; return Infinity; }));
  for (let t = 30; t < finaleT - 130; t += 5) {
    const st = startAt(race0, riders, course.lengthM, t);
    for (const g of st.groups) for (const i of g.members) {
      if (!Number.isNaN(lostT[i]) || g.members.length < 2) continue;
      const k = lostAt(D[i], g.members.filter((j) => j !== i).map((j) => D[j]), t, 60);
      if (Number.isFinite(k)) lostT[i] = t + k;
    }
  }
  riders.forEach((r, i) => {
    if (r.from !== 'bests' || !P[i].length) return;
    SCALES.forEach((sc, si) => {
      const cp = r.cp * sc, wp = r.wPrime * sc;
      let bal = wp, minBal = wp, atLoss = NaN;
      const until = Number.isNaN(lostT[i]) ? finaleT : lostT[i];
      for (let u = 0; u <= until && u < P[i].length; u++) {
        const p = P[i][u] ?? 0;
        bal = p > cp ? Math.max(0, bal - (p - cp)) : bal + ((cp - p) * (wp - bal)) / wp;
        if (u > 60) minBal = Math.min(minBal, bal);
        if (u >= until - 30) atLoss = Number.isNaN(atLoss) ? bal : Math.min(atLoss, bal);
      }
      const c = cps[si];
      if (!Number.isNaN(lostT[i])) { c.lost++; if (atLoss < 0.1 * wp) c.lostLow++; }
      else { c.held++; if (minBal < 0.1 * wp) c.heldLow++; }
    });
  });
}

const mine = RACES.filter((_, k) => k % SN === SL);
let done = 0;
for (const id of mine) { try { await one(id); } catch (e) { console.error(id, String(e).slice(0, 200)); } if (++done % 50 === 0) console.log(done); }
writeFileSync(env.OUT!, JSON.stringify({ races: mine.length, pace, aero, form, cps, scales: SCALES, digests }));
