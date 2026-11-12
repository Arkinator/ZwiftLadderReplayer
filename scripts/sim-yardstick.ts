// The sim's yardstick (W0, 2 Nov): Wattson's baseline (the whole race, from before the start) and
// live mode (from the 25 / 50 / 75 / 90 % checkpoints and 1.5 km out) ridden on the Ladder HUD's
// held races, engine unchanged; one JSON line per race for the scorer
// (zwiftLadderBuddy ml/exp_wattson_score.py).
//
// The checkpoints are the HUD's (scripts/ml-outcome.mjs there): the first second any rider is past
// that share of the course. Lost timing is the HUD's one lost rule (lost-v1, src/fit/lost-rule.js
// there), on the real streams and on the sim's positions alike, the group fixed as Wattson's
// startAt reads it.
//
// Run (bundled with rolldown, as the Ladder HUD bundles Wattson):
//   node_modules/.bin/rolldown scripts/sim-yardstick.ts --platform node --format esm --file /tmp/x/yardstick.mjs
//   RACES=held.txt SHARES=…/shares-crawled OUT=out.jsonl RUNS=200 LIVE_RUNS=100 SLICE=0/3 OPTS='{"…"}' node /tmp/x/yardstick.mjs
// OPTS: the sim's switches (src/kernel/plan/options.ts); none: the engine as it ships (W2).
// DIGESTS: a folder of <race id>.json, that race's riders' digests (scripts/winchance-bench.py prep): each rider races with
// the behaviour of those digests, as the planner does from the scouting; none: typical behaviour.
// ZP_DIRS: folders of the riders' ZwiftPower histories (scripts/zp-histories.ts): bests from those races before the race
// day too; none: from the ladder races in the share only.
// Each line also has `velo`: the scouting page's forecast (kernel/scout/forecast.ts) from vELO
// dated before the race day.

import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { parseReplay } from '../src/kernel/ladder/replay';
import { unpackShare } from '../src/kernel/share/gist';
import { gunStart, simOfRace, startAt } from '../src/kernel/plan/live';
import { zpOfRace } from './zp-histories';
import { shuffleRiders } from './shuffle-riders';
import { behaviours } from '../src/kernel/plan/behaviour';
import { drawRun, GROUP_GAP_S, raceRun, shareOf } from '../src/kernel/plan/racing';
import { masterOf, result } from '../src/kernel/plan/baseline';
import { RACE_SPREAD } from '../src/kernel/plan/hardtest';
import { simOptions, setSimOptions, winChance } from '../src/kernel/plan/options';
import { W1 } from '../src/kernel/plan/w1';
import { forecast } from '../src/kernel/scout/forecast';
import type { RaceDigest } from '../src/kernel/scout/digest';
import type { RaceData } from '../src/kernel/model/types';
import type { SimRider } from '../src/kernel/plan/rider';
// @ts-expect-error plain JS, the Ladder HUD's one lost rule
import { lostAt, defined } from '../../zwiftLadderBuddy/src/fit/lost-rule.js';

const env = process.env;
const RACES = readFileSync(env.RACES!, 'utf8').split('\n').map((x) => x.trim()).filter(Boolean);
const SHARES = env.SHARES!, OUT = env.OUT!;
const RUNS = Number(env.RUNS ?? 200), LIVE_RUNS = Number(env.LIVE_RUNS ?? 100), LOST_RUNS = Number(env.LOST_RUNS ?? 40);
const [SL, SN] = (env.SLICE ?? '0/1').split('/').map(Number);
const SEED = Number(env.SEED ?? 1);
if (env.OPTS) setSimOptions(JSON.parse(env.OPTS));
// W2 is the default (w2.ts). W1=1: the engine before it; W2=1 with W2OPTS: W2's switches.
if (env.W1) setSimOptions({ ...W1 });
if (env.W2) setSimOptions({ ...simOptions(), w2: true, ...(env.W2OPTS ? JSON.parse(env.W2OPTS) : {}) });
const digestsOf = (id: string): RaceDigest[] => (env.DIGESTS && existsSync(`${env.DIGESTS}/${id}.json`) ? JSON.parse(readFileSync(`${env.DIGESTS}/${id}.json`, 'utf8')) : []);
const SPREAD = simOptions().raceSpread ?? RACE_SPREAD;
const MARKS = [0.25, 0.5, 0.75, 0.9], LAST_M = 1500;
const HS = [30, 60, 180], STAY = 60, MAXH = Math.max(...HS);

/** Real place order of the race: by line time, DQ and DNF out. */
function realResult(race: RaceData, riders: SimRider[]) {
  const fin = race.riders.filter((r) => r.lineTime !== null && !r.dq).sort((a, b) => a.lineTime! - b.lineTime!);
  const pts = { home: 0, away: 0 }, place: Record<number, number> = {};
  fin.forEach((r, i) => { pts[r.side] += Math.max(0, 10 - i); place[r.id] = i + 1; });
  let inFront = fin.length ? 1 : 0, groups = fin.length ? 1 : 0;
  for (let i = 1; i < fin.length; i++) if (fin[i].lineTime! - fin[i - 1].lineTime! >= GROUP_GAP_S) groups++; else if (groups === 1) inFront++;
  return { pts, place: riders.map((r) => place[r.id] ?? null), inFront, groups, finishers: fin.length };
}

/** A stream's distance at whole seconds 0..end (linear between samples; null outside them). */
function bySecond(t: Float64Array, d: Float64Array, end: number): (number | null)[] {
  const out: (number | null)[] = new Array(end + 1).fill(null);
  let k = 0;
  for (let u = 0; u <= end; u++) {
    while (k + 1 < t.length && t[k + 1] <= u) k++;
    if (!t.length || u < t[0] || u > t[t.length - 1]) continue;
    if (k + 1 < t.length && t[k] < u) out[u] = d[k] + ((d[k + 1] - d[k]) * (u - t[k])) / Math.max(1e-9, t[k + 1] - t[k]);
    else out[u] = d[k];
  }
  return out;
}

function groupsAtLine(finish: Float64Array) {
  const ts = [...finish].filter((x) => !Number.isNaN(x)).sort((a, b) => a - b);
  let g = ts.length ? 1 : 0;
  for (let i = 1; i < ts.length; i++) if (ts[i] - ts[i - 1] >= GROUP_GAP_S) g++;
  return g;
}

async function one(id: string) {
  const f = `${SHARES}/${id}.zra`;
  if (!existsSync(f)) return { race: id, error: 'no share' };
  const shared = await unpackShare(readFileSync(f, 'utf8'));
  const race = parseReplay(shared.replay);
  for (const r of race.riders) r.profile = shared.profiles.find((p) => p.id === r.id) ?? null;
  shuffleRiders(race, id);
  const sim = simOfRace(race, zpOfRace(race));
  if (!sim) return { race: id, error: 'no course' };
  const { course, riders } = sim, n = riders.length, bs = behaviours(riders, digestsOf(id));
  const real = realResult(race, riders);
  // vELO as it stood before the race day (the latest value dated before it; none: the team's average).
  const day = Date.parse(race.date.slice(0, 10));
  const veloOf = (id: number) => {
    const xs = (race.riders.find((r) => r.id === id)?.profile?.velo1 ?? []).filter((e) => Date.parse(e.date) < day);
    return xs.length ? xs.reduce((a, b) => (Date.parse(b.date) > Date.parse(a.date) ? b : a)).value || null : null;
  };
  const fc = forecast(riders.map((r) => ({ id: r.id, side: r.side === 'home' ? 0 : 1, rating: veloOf(r.id) })));
  const velo = fc ? { pWin: fc.win, pDraw: fc.draw, rated: fc.riders.filter((r) => !r.guessed).length } : null;
  const L = race.course.total || course.lengthM, scale = course.lengthM / L;

  // The whole race from the start, for the riders who start (TASK-55: those with no data are out, as from 25 % on).
  const gun = gunStart(race, riders, course);
  const master = masterOf(riders, SEED);
  let win = 0, draw = 0, home = 0;
  const place = new Float64Array(n), front: number[] = [], groups: number[] = [], winT: number[] = [];
  for (let k = 0; k < RUNS; k++) {
    const run = raceRun(course, drawRun(course, riders, bs, SPREAD, master), bs, null, null, gun);
    const { order, team, inFront } = result(riders, run.finish);
    order.forEach((i, at) => { place[i] += (at + 1) / RUNS; });
    if (team.home > team.away) win++; else if (team.home === team.away) draw++;
    home += team.home / RUNS; front.push(inFront); groups.push(groupsAtLine(run.finish)); winT.push(run.finish[order[0]]);
  }
  // The chance as shown (options.ts winChance, TASK-48); raw: as counted.
  const shown = winChance({ win: win / RUNS, draw: draw / RUNS, loss: 1 - (win + draw) / RUNS }, 0);
  const base = { pWin: shown.win, pDraw: draw / RUNS, raw: win / RUNS, home, place: [...place], front, groups, winT: winT.sort((a, b) => a - b)[RUNS >> 1] };

  // Live mode: from each checkpoint.
  const streams = new Map(race.riders.map((r) => [r.id, r.stream]));
  const lineEnd = Math.max(...race.riders.map((r) => (r.stream?.t.length ? r.stream.t[r.stream.t.length - 1] : 0)));
  const ds = riders.map((r) => { const s = streams.get(r.id); return s ? bySecond(s.t, s.d, Math.ceil(lineEnd) + 1) : []; });
  const marks = [...MARKS.map((m) => m * L), L - LAST_M];
  // Every stream's seconds, not the first rider's: a first rider without a stream left a race without checkpoints.
  const secs = Math.max(0, ...ds.map((d) => d.length));
  // LIVE_RUNS=0: the start only.
  const live = (LIVE_RUNS ? marks : []).map((m, ci) => {
    let t = -1;
    for (let u = 1; u < secs && t < 0; u++) if (ds.some((d) => d[u] !== null && d[u]! >= m)) t = u;
    if (t < 0) return { cp: ci + 1, t: null };
    const st = startAt(race, riders, course.lengthM, t, course);
    const ms = masterOf(riders, SEED);
    let w = 0, dr = 0, hp = 0;
    // The riders' expected places and the front group at the line from this checkpoint (TASK-62/69: the riders' order with every gate).
    const lplace = new Float64Array(n), lfront: number[] = [];
    const lostN = HS.map(() => new Float64Array(n)), kSum = new Float64Array(n), kN = new Float64Array(n);
    // Mates: the rider's group at t, without them.
    const groupOfI = new Int32Array(n).fill(-1);
    st.groups.forEach((g, gi) => g.members.forEach((i) => { groupOfI[i] = gi; }));
    const mates = riders.map((_, i) => (groupOfI[i] < 0 ? [] : st.groups[groupOfI[i]].members.filter((j) => j !== i)));
    for (let k = 0; k < LIVE_RUNS; k++) {
      const track = k < LOST_RUNS;
      const pos: Float64Array[] = [];
      const run = raceRun(course, drawRun(course, riders, bs, SPREAD, ms), bs, null, null, st, track ? (rc) => {
        if (rc.t > t + MAXH + STAY + 1) return;
        const p = new Float64Array(n).fill(NaN);
        for (const g of rc.groups) for (const i of g.members) p[i] = g.pos;
        for (let i = 0; i < n; i++) if (!Number.isNaN(rc.finish[i])) p[i] = course.lengthM + (rc.t - rc.finish[i]) * 10;
        pos.push(p);
      } : undefined);
      const { team, order: lorder, inFront: lin } = result(riders, run.finish);
      lorder.forEach((i, at) => { lplace[i] += (at + 1) / LIVE_RUNS; });
      lfront.push(lin);
      if (team.home > team.away) w++; else if (team.home === team.away) dr++;
      hp += team.home / LIVE_RUNS;
      if (track) {
        // pos[j] is the second t + 1 + j; the lost rule wants d[u] by second from t.
        for (let i = 0; i < n; i++) {
          if (!mates[i].length) continue;
          const d = [st.groups[groupOfI[i]].pos, ...pos.map((p) => (Number.isNaN(p[i]) ? null : p[i]))];
          const md = mates[i].map((j) => [st.groups[groupOfI[j]].pos, ...pos.map((p) => (Number.isNaN(p[j]) ? null : p[j]))]);
          const kk = lostAt(d, md, 0, MAXH);
          HS.forEach((h, hi) => { if (kk <= h) lostN[hi][i]++; });
          if (Number.isFinite(kk)) { kSum[i] += kk; kN[i]++; }
        }
      }
    }
    const lost = riders.map((_, i) => {
      if (!mates[i].length) return null;
      const d = ds[i], md = mates[i].map((j) => ds[j]);
      const kk = lostAt(d, md, t, MAXH);
      return {
        i, real: HS.map((h) => (defined(d, t, h) ? (kk <= h ? 1 : 0) : null)), realK: Number.isFinite(kk) ? kk : null,
        sim: HS.map((_, hi) => lostN[hi][i] / LOST_RUNS), simK: kN[i] ? kSum[i] / kN[i] : null,
        front: groupOfI[i] === 0,
      };
    }).filter(Boolean);
    const share = shareOf(st, course.lengthM), sh = winChance({ win: w / LIVE_RUNS, draw: dr / LIVE_RUNS, loss: 1 - (w + dr) / LIVE_RUNS }, share);
    return { cp: ci + 1, t, pWin: sh.win, pDraw: dr / LIVE_RUNS, raw: w / LIVE_RUNS, share, home: hp, nGroups: st.groups.length, lost, place: [...lplace], front: lfront };
  });
  return {
    race: id, n, lengthM: course.lengthM, scaleD: scale, from: riders.map((r) => r.from[0]).join(''),
    digests: bs.map((b) => b.races), real, base, live, velo, opts: simOptions(),
  };
}

const t0 = Date.now();
const mine = RACES.filter((_, k) => k % SN === SL);
for (const id of mine) {
  const s = Date.now();
  let out: object;
  try { out = await one(id); } catch (e) { out = { race: id, error: String((e as Error).stack ?? e).slice(0, 400) }; }
  appendFileSync(OUT, JSON.stringify({ ...out, secs: (Date.now() - s) / 1000 }) + '\n');
}
console.log(`${mine.length} races in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
