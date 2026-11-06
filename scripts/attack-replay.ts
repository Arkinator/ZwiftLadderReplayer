// Real attacks ridden again in the sim (W2, 4 Nov): does the sim let a move go the way real races do?
// For each first move in a real race (a surge by a rider answering no one's, not the whole group going,
// from a group of three or more with opponents in it, before the last 1.5 km; picked by power and
// timing only, not by how it ended), the sim starts from the race as it stood that second (live.ts
// startAt) and the rider rides the same move: the same watts for as long. Then, real and sim alike:
// is the rider still clear (GROUP_GAP_S or more) of every opponent from that group 60, 180 and 300 s
// after it started, and at the line? One JSON line per race; outputs hold other riders' data.
//
//   node_modules/.bin/rolldown scripts/attack-replay.ts --platform node --format esm --file /tmp/x/attack-replay.mjs
//   RACES=ids.txt SHARES=…/shares-crawled DIGESTS=…/digests OUT=out.jsonl RUNS=20 SLICE=0/8 OPTS='{…}' node /tmp/x/attack-replay.mjs

import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { unpackShare } from '../src/kernel/share/gist';
import { analyseReplay } from '../src/kernel/scout/digest';
import { parseReplay } from '../src/kernel/ladder/replay';
import { simOfRace, startAt } from '../src/kernel/plan/live';
import { behaviours, withRaces, type Behaviour } from '../src/kernel/plan/behaviour';
import { compile, type Plan } from '../src/kernel/plan/plan';
import { drawRun, GROUP_GAP_S, raceRun } from '../src/kernel/plan/racing';
import { masterOf, result } from '../src/kernel/plan/baseline';
import { mulberry32 } from '../src/kernel/plan/random';
import { RACE_SPREAD } from '../src/kernel/plan/hardtest';
import { setSimOptions, simOptions } from '../src/kernel/plan/options';
import type { RaceDigest } from '../src/kernel/scout/digest';
import { wPrimeBalance } from '../src/kernel/model/wbal';
import type { SimRider } from '../src/kernel/plan/rider';

// HISTORY: a folder of <race id>.json digests (as DIGESTS) for the riders' CP and effort from their earlier races only (TASK-32/33), behaviour as it is.
const historyOf = (id: string, bs: Behaviour[]): Behaviour[] =>
  process.env.HISTORY && existsSync(`${process.env.HISTORY}/${id}.json`) ? withRaces(bs, JSON.parse(readFileSync(`${process.env.HISTORY}/${id}.json`, 'utf8'))) : bs;

const env = process.env;
const RACES = readFileSync(env.RACES!, 'utf8').split('\n').map((x) => x.trim()).filter(Boolean);
const [SL, SN] = (env.SLICE ?? '0/1').split('/').map(Number);
const RUNS = Number(env.RUNS ?? 20);
if (env.OPTS) setSimOptions({ ...simOptions(), ...JSON.parse(env.OPTS) });
const digestsOf = (id: string): RaceDigest[] => (env.DIGESTS && existsSync(`${env.DIGESTS}/${id}.json`) ? JSON.parse(readFileSync(`${env.DIGESTS}/${id}.json`, 'utf8')) : []);
const HS = [60, 180, 300], LAST_M = 1500, MIN_S = 8, MIN_PCT = 115;
/** What the attack cost (TASK-26): the attacker's W′ this long after it, s, and their place at the line; the sim also without the move. */
const AFTER_S = 120;
/** MAX_MOVES: ride at most this many moves per race, drawn at random (seeded by the race), for the many-race runs of doc-5 step 5. */
const MAX_MOVES = Number(env.MAX_MOVES ?? Infinity);

/** The attacker's team at the line (TASK-27): its share of the race's points, and 1 / ½ / 0 for a win / draw / loss. */
function teamOf(riders: SimRider[], finish: Float64Array, side: SimRider['side']) {
  const { team } = result(riders, finish), mine = team[side], theirs = team[side === 'home' ? 'away' : 'home'];
  return { share: mine + theirs > 0 ? mine / (mine + theirs) : 0.5, win: mine > theirs ? 1 : mine === theirs ? 0.5 : 0 };
}

/** Place at the line among those who finished, 0 (first) to 1 (last); null: not finished. */
function placeOf(finish: ArrayLike<number>, i: number): number | null {
  const me = finish[i];
  if (!Number.isFinite(me)) return null;
  let ahead = 0, n = 0;
  for (let j = 0; j < finish.length; j++) if (Number.isFinite(finish[j])) { n++; if (j !== i && finish[j] < me) ahead++; }
  return n > 1 ? ahead / (n - 1) : 0;
}

/** When a series of (second → distance) first reaches x, s (interpolated); Infinity: never. */
function timeAt(pos: ArrayLike<number>, t0: number, x: number): number {
  for (let k = 1; k < pos.length; k++) {
    if (pos[k] >= x) { const a = pos[k - 1], b = pos[k]; return t0 + k - 1 + (b > a ? (x - a) / (b - a) : 1); }
  }
  return pos.length && pos[0] >= x ? t0 : Infinity;
}

/** Clear of every opponent at horizon h: each reaches where the rider was then GROUP_GAP_S or more later. */
function clearAt(me: ArrayLike<number>, them: ArrayLike<number>[], t0: number, T: number): boolean | null {
  const k = Math.round(T - t0);
  if (k >= me.length) return null;
  const x = me[k];
  return them.every((p) => timeAt(p, t0, x) - T >= GROUP_GAP_S);
}

/** The lead at T, s: the least time any of them takes to reach where `me` is (null: no data at T). */
function leadAt(me: ArrayLike<number>, them: ArrayLike<number>[], t0: number, T: number): number | null {
  const k = Math.round(T - t0);
  if (k >= me.length) return null;
  const x = me[k];
  return Math.min(...them.map((p) => timeAt(p, t0, x) - T));
}
/** Leads the sim's shares are kept for, s. */
const LEADS = [2, 5, 10];

async function one(id: string) {
  const f = `${env.SHARES}/${id}.zra`;
  if (!existsSync(f)) return { race: id, error: 'no share' };
  const shared = await unpackShare(readFileSync(f, 'utf8'));
  const { race: real, analysis } = analyseReplay(shared.replay, shared.profiles);
  const race = parseReplay(shared.replay);
  for (const r of race.riders) r.profile = shared.profiles.find((p) => p.id === r.id) ?? null;
  const sim = simOfRace(race);
  if (!sim) return { race: id, error: 'no course' };
  const { course, riders } = sim, bs = historyOf(id, behaviours(riders, digestsOf(id)));
  const idx = new Map(riders.map((r, i) => [r.id, i])), side = new Map(real.riders.map((r) => [r.id, r.side]));
  const L = real.course.total, scale = course.lengthM / L;
  const reading = new Map(analysis.interpretations.map((i) => [i.events[0], i.type]));
  const streams = new Map(real.riders.map((r) => [r.id, r.stream]));
  const lineOf = new Map(real.riders.map((r) => [r.id, r.lineTime]));
  /** A real rider's distance by the second from t0 on (sim metres). */
  const realPos = (rid: number, t0: number) => {
    const s = streams.get(rid);
    if (!s || !s.t.length) return new Float64Array(0);
    const end = Math.floor(s.t[s.t.length - 1]), out = new Float64Array(Math.max(0, end - t0 + 1));
    let k = 0;
    for (let u = t0; u <= end; u++) {
      while (k + 1 < s.t.length && s.t[k + 1] <= u) k++;
      out[u - t0] = (k + 1 < s.t.length && s.t[k] < u ? s.d[k] + ((s.d[k + 1] - s.d[k]) * (u - s.t[k])) / Math.max(1e-9, s.t[k + 1] - s.t[k]) : s.d[k]) * scale;
    }
    return out;
  };
  const moves = analysis.events.filter((e) => {
    if (e.type !== 'surge' || !e.groupBefore || e.groupBefore.size < 3) return false;
    const r = reading.get(e.id);
    if (r !== 'attack' && r !== 'hold') return false;
    if (e.t1 - e.t0 + 1 < MIN_S || e.power.avgPctRef < MIN_PCT || e.routeKm * 1000 > L - LAST_M) return false;
    return idx.has(e.rider) && e.groupBefore.riders.some((x) => side.get(x) !== side.get(e.rider) && idx.has(x));
  });
  // A random draw of MAX_MOVES, in race order.
  const rnd = mulberry32(Number(id) || 1), pick = moves.map((e) => ({ e, u: rnd() })).sort((a, b) => a.u - b.u).slice(0, MAX_MOVES).map((x) => x.e);
  const out = [];
  for (const e of moves.filter((x) => pick.includes(x))) {
    const me = e.rider, opp = e.groupBefore!.riders.filter((x) => side.get(x) !== side.get(me) && idx.has(x));
    const t0 = e.t0, dur = e.t1 - e.t0 + 1;
    // Real.
    const rp = realPos(me, t0), op = opp.map((x) => realPos(x, t0));
    const realClear = HS.map((h) => clearAt(rp, op, t0, t0 + h));
    // Real: W′ left AFTER_S after the move (the scouted CP and W′, as the sim starts from), place at the line.
    const mi = idx.get(me)!, tW = t0 + dur + AFTER_S, ms = streams.get(me);
    let realW: number | null = null;
    if (ms && ms.t.length && ms.t[ms.t.length - 1] >= tW) {
      const wb = wPrimeBalance(ms, riders[mi].cp, riders[mi].wPrime, tW);
      let k = 0;
      while (k + 1 < ms.t.length && ms.t[k + 1] <= tW) k++;
      realW = +(wb[k] / riders[mi].wPrime).toFixed(3);
    }
    const realFinish = riders.map((sr) => { const r = real.riders.find((x) => x.id === sr.id); return r && r.lineTime != null && !r.dq ? r.lineTime : NaN; });
    const realPlace = placeOf(realFinish, mi);
    const mySide = side.get(me)!, realTeam = teamOf(riders, Float64Array.from(realFinish), mySide);
    const realLead = HS.map((h) => { const x = leadAt(rp, op, t0, t0 + h); return x === null ? null : +Math.min(999, x).toFixed(1); });
    const myLine = lineOf.get(me);
    const realLine = myLine == null ? null : opp.every((x) => { const l = lineOf.get(x); return l == null || l - myLine >= GROUP_GAP_S; });
    // Sim: from the race as it stood, the same move.
    const st = startAt(race, riders, course.lengthM, t0, course);
    const g = st.groups.find((x) => x.members.includes(idx.get(me)!));
    if (!g) continue;
    const plan: Plan = { side: side.get(me)!, moves: [{ type: 'attack', riders: [me], fromM: g.pos, intensity: { wkg: e.power.avg / riders[idx.get(me)!].weightKg }, shape: 'steady', until: { s: dur } }] };
    const rplan = compile(plan, riders, course.lengthM), master = masterOf(riders, 1 + t0);
    const simClear = HS.map(() => 0), simN = HS.map(() => 0), simLead = HS.map(() => LEADS.map(() => 0));
    let simLine = 0, launched = 0;
    const cost = { w: [] as number[], place: [] as number[], w0: [] as number[], place0: [] as number[] };
    const team = { share: [] as number[], win: [] as number[], share0: [] as number[], win0: [] as number[] };
    // The control: the others in the attacker's group, without the move (their real place against the sim's).
    const mates = g.members.filter((i) => i !== mi), mates0 = mates.map(() => [] as number[]);
    const wAt = (into: number[]) => (rc: { t: number; wbal: Float64Array }) => { if (Math.round(rc.t) === tW) into.push(rc.wbal[mi] / riders[mi].wPrime); };
    for (let k = 0; k < RUNS; k++) {
      const pos: number[][] = riders.map(() => []);
      const d = drawRun(course, riders, bs, simOptions().raceSpread ?? RACE_SPREAD, master);
      const wMe = wAt(cost.w);
      const run = raceRun(course, d, bs, rplan, null, st, (rc) => {
        wMe(rc);
        if (rc.t - t0 > Math.max(...HS) + 1) return;
        for (const gg of rc.groups) for (const i of gg.members) pos[i][Math.round(rc.t - t0) - 1] = gg.pos;
        for (let i = 0; i < riders.length; i++) if (!Number.isNaN(rc.finish[i]) && pos[i][Math.round(rc.t - t0) - 1] === undefined) pos[i][Math.round(rc.t - t0) - 1] = course.lengthM + (rc.t - rc.finish[i]) * 12;
      });
      if (run.rec.startGroup) launched++;
      const pl = placeOf(run.finish, mi);
      if (pl !== null) cost.place.push(pl);
      const tm = teamOf(riders, run.finish, mySide);
      team.share.push(tm.share); team.win.push(tm.win);
      const P = (i: number) => [g.pos, ...pos[i].map((x) => x ?? NaN)];
      const mp = P(idx.get(me)!), ops = opp.map((x) => P(idx.get(x)!));
      HS.forEach((h, j) => {
        const c = clearAt(mp, ops, t0, t0 + h);
        if (c !== null) { simN[j]++; if (c) simClear[j]++; }
        const x = leadAt(mp, ops, t0, t0 + h);
        if (x !== null) LEADS.forEach((l, q) => { if (x >= l) simLead[j][q]++; });
      });
      const ml = run.finish[idx.get(me)!];
      if (opp.every((x) => { const l = run.finish[idx.get(x)!]; return Number.isNaN(l) || l - ml >= GROUP_GAP_S; }) && !Number.isNaN(ml)) simLine++;
    }
    // The sim without the move, on the same draws.
    if (!env.NO_BASE) {
      const m0 = masterOf(riders, 1 + t0);
      for (let k = 0; k < RUNS; k++) {
        const d = drawRun(course, riders, bs, simOptions().raceSpread ?? RACE_SPREAD, m0);
        const run = raceRun(course, d, bs, null, null, st, wAt(cost.w0));
        const pl = placeOf(run.finish, mi);
        if (pl !== null) cost.place0.push(pl);
        const tm = teamOf(riders, run.finish, mySide);
        team.share0.push(tm.share); team.win0.push(tm.win);
        mates.forEach((i, q) => { const x = placeOf(run.finish, i); if (x !== null) mates0[q].push(x); });
      }
    }
    const half = (x: Record<string, number[]>) => Object.fromEntries(Object.entries(x).map(([k, v]) => [`${k}A`, mean(v.slice(0, v.length >> 1))]));
    const mean = (xs: number[]) => (xs.length ? +(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(3) : null);
    const ctrl = mates.map((i, q) => { const r = placeOf(realFinish, i), b = mean(mates0[q]); return r === null || b === null ? null : r - b; }).filter((x): x is number => x !== null);
    out.push({
      t0, dur, km: +(e.routeKm).toFixed(2), frac: +(e.routeKm * 1000 / L).toFixed(3), grade: e.gradePct, pct: e.power.avgPctRef, wkg: +(e.power.avg / riders[idx.get(me)!].weightKg).toFixed(2),
      group: e.groupBefore!.size, opp: opp.length, reading: reading.get(e.id),
      real: realClear, realLine, sim: simClear.map((c, j) => (simN[j] ? c / simN[j] : null)), simLine: simLine / RUNS,
      w0: +st.wbal[mi].toFixed(3), realW, realPlace: realPlace === null ? null : +realPlace.toFixed(3),
      simW: mean(cost.w), simPlace: mean(cost.place), baseW: mean(cost.w0), basePlace: mean(cost.place0),
      ctrl: mean(ctrl), ctrlN: ctrl.length,
      // TASK-27: the team, real and sim with and without the move; teammates with the attacker (real, from the group before).
      mates: e.groupBefore!.riders.filter((x) => x !== me && side.get(x) === mySide).length,
      // The first half of the runs alone too: the halves' predictions measure the noise in them (for an unbiased slope).
      team: { real: realTeam, share: mean(team.share), win: mean(team.win), share0: mean(team.share0), win0: mean(team.win0), ...half(team) },
      realLead, simLead: simLead.map((xs, j) => xs.map((c) => (simN[j] ? +(c / simN[j]).toFixed(3) : null))),
    });
  }
  return { race: id, n: riders.length, moves: out };
}

const mine = RACES.filter((_, k) => k % SN === SL);
for (const id of mine) {
  let row: unknown;
  try { row = await one(id); } catch (e) { row = { race: id, error: String(e instanceof Error ? e.stack : e) }; }
  appendFileSync(env.OUT!, `${JSON.stringify(row)}\n`);
}
