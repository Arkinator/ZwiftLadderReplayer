// The group yardstick (TASK-24, doc-5 step 2): does the sim break races up as real races do?
// Real against sim, from the start, at every 5 % of the race (the first second the leader is past
// it) and at the line. Both sides are read the same way: riders closer than GROUP_GAP_S (2 s at the
// group's speed) are one group (live.ts startAt reads the real streams; the sim's own groups are
// joined by the same rule).
//
// Per mark: the number of groups, of groups of 2 or more, the front group's share of the riders
// still racing, the gap from the front group to the next (s). Between marks: of the pairs of riders
// 10 s or more apart, how many are in one group at the next mark (regroup) and at the line; of the
// pairs in one group, how many are 10 s or more apart at the next mark (split).
//
//   node_modules/.bin/rolldown scripts/group-yardstick.ts --platform node --format esm --file /tmp/x/groups.mjs
//   RACES=held.txt SHARES=…/shares-crawled OUT=out.jsonl RUNS=40 SLICE=0/3 [W2=1] [OPTS='{…}'] node /tmp/x/groups.mjs
// Outputs hold race ids and group counts only; keep them out of git all the same.

import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { parseReplay } from '../src/kernel/ladder/replay';
import { unpackShare } from '../src/kernel/share/gist';
import { simOfRace, startAt } from '../src/kernel/plan/live';
import { behaviours, withRaces, type Behaviour } from '../src/kernel/plan/behaviour';
import { drawRun, GROUP_GAP_S, raceRun } from '../src/kernel/plan/racing';
import { masterOf } from '../src/kernel/plan/baseline';
import { RACE_SPREAD } from '../src/kernel/plan/hardtest';
import { simOptions, setSimOptions, W3 } from '../src/kernel/plan/options';

// HISTORY: a folder of <race id>.json digests (as DIGESTS) for the riders' CP and effort from their earlier races only (TASK-32/33), behaviour as it is.
const historyOf = (id: string, bs: Behaviour[]): Behaviour[] =>
  process.env.HISTORY && existsSync(`${process.env.HISTORY}/${id}.json`) ? withRaces(bs, JSON.parse(readFileSync(`${process.env.HISTORY}/${id}.json`, 'utf8'))) : bs;

const env = process.env;
const RACES = readFileSync(env.RACES!, 'utf8').split('\n').map((x) => x.trim()).filter(Boolean);
const SHARES = env.SHARES!, OUT = env.OUT!;
const RUNS = Number(env.RUNS ?? 40);
const [SL, SN] = (env.SLICE ?? '0/1').split('/').map(Number);
if (env.OPTS) setSimOptions({ ...W3, ...JSON.parse(env.OPTS) });
// W2=1: W2 (W3 without R1 and with W2's vELO weight; the vELO runs don't change groups).
if (env.W2) setSimOptions({ ...simOptions(), react: undefined, veloWeight: undefined });
// No runs in vELO's order: they reorder the line by rating, not by racing.
setSimOptions({ ...simOptions(), w2Velo: false });
const SPREAD = simOptions().raceSpread ?? RACE_SPREAD;
const MARKS = Array.from({ length: 19 }, (_, k) => (k + 1) / 20);
const SPLIT_S = 10;

type G = { pos: number; v: number; members: number[] };

/** Groups as the planner reads them: sorted from the front, joined while closer than GROUP_GAP_S. */
function join(gs: G[]): G[] {
  const s = gs.filter((g) => g.members.length).sort((a, b) => b.pos - a.pos), out: G[] = [];
  for (const g of s) {
    const last = out[out.length - 1];
    if (last && last.pos - g.pos <= GROUP_GAP_S * Math.max(5, (last.v + g.v) / 2)) {
      const m = last.members.length + g.members.length;
      last.pos = (last.pos * last.members.length + g.pos * g.members.length) / m;
      last.v = (last.v * last.members.length + g.v * g.members.length) / m;
      last.members.push(...g.members);
    } else out.push({ pos: g.pos, v: g.v, members: [...g.members] });
  }
  return out;
}

/** One reading: per rider their group (−1: not racing) and position, and the stats. */
function read(gs: G[], n: number) {
  const j = join(gs), gi = new Int32Array(n).fill(-1), pos = new Float64Array(n).fill(NaN), v = new Float64Array(n).fill(NaN);
  j.forEach((g, k) => g.members.forEach((i) => { gi[i] = k; pos[i] = g.pos; v[i] = g.v; }));
  const racing = j.reduce((s, g) => s + g.members.length, 0);
  return {
    gi, pos, v,
    ng: j.length, ng2: j.filter((g) => g.members.length >= 2).length,
    front: racing ? j[0].members.length / racing : null,
    gap12: j.length > 1 ? Math.min(300, (j[0].pos - j[1].pos) / Math.max(5, j[1].v)) : null,
  };
}
type Reading = ReturnType<typeof read>;

/** Groups at the line from finish times (chain of gaps under GROUP_GAP_S): per rider their group. */
function lineGroups(finish: ArrayLike<number>): { gi: Int32Array; ng: number } {
  const n = finish.length, gi = new Int32Array(n).fill(-1);
  const ids = [...Array(n).keys()].filter((i) => Number.isFinite(finish[i])).sort((a, b) => finish[a] - finish[b]);
  let g = -1;
  ids.forEach((i, k) => { if (k === 0 || finish[i] - finish[ids[k - 1]] >= GROUP_GAP_S) g++; gi[i] = g; });
  return { gi, ng: g + 1 };
}

/** Gap buckets for pairs in groups next to each other, s (from GROUP_GAP_S). */
export const BUCKETS = [5, 10, 20, 40, Infinity];

/**
 * Pair counts between readings: split ≥ 10 s at a → together at b (regroup); together at a → split
 * at b; and per gap bucket, pairs in groups next to each other at a → together at b.
 */
function pairs(a: Reading, b: { gi: Int32Array; pos?: Float64Array; v?: Float64Array }, n: number) {
  let apart = 0, regroup = 0, together = 0, split = 0;
  const near = BUCKETS.map(() => [0, 0]);
  for (let i = 0; i < n; i++) for (let k = i + 1; k < n; k++) {
    if (a.gi[i] < 0 || a.gi[k] < 0 || b.gi[i] < 0 || b.gi[k] < 0) continue;
    const gapA = Math.abs(a.pos[i] - a.pos[k]) / Math.max(5, Math.min(a.v[i], a.v[k]));
    const sameB = b.gi[i] === b.gi[k];
    if (Math.abs(a.gi[i] - a.gi[k]) === 1) { const q = near[BUCKETS.findIndex((x) => gapA < x)]; q[0]++; if (sameB) q[1]++; }
    if (a.gi[i] !== a.gi[k] && gapA >= SPLIT_S) { apart++; if (sameB) regroup++; }
    if (a.gi[i] === a.gi[k]) {
      together++;
      if (b.pos && b.v && !sameB && Math.abs(b.pos[i] - b.pos[k]) / Math.max(5, Math.min(b.v[i], b.v[k])) >= SPLIT_S) split++;
    }
  }
  return [apart, regroup, together, split, ...near.flat()];
}

function summary(rs: Reading[], line: { gi: Int32Array; ng: number }, n: number) {
  const marks = rs.map((r) => ({ ng: r.ng, ng2: r.ng2, front: r.front, gap12: r.gap12 }));
  const next = rs.map((r, c) => (c + 1 < rs.length ? pairs(r, rs[c + 1], n) : null));
  const toLine = rs.map((r) => pairs(r, line, n).slice(0, 2));
  return { marks, next, toLine, lineNg: line.ng };
}

async function one(id: string) {
  const f = `${SHARES}/${id}.zra`;
  if (!existsSync(f)) return { race: id, error: 'no share' };
  const shared = await unpackShare(readFileSync(f, 'utf8'));
  const race = parseReplay(shared.replay);
  for (const r of race.riders) r.profile = shared.profiles.find((p) => p.id === r.id) ?? null;
  const sim = simOfRace(race);
  if (!sim) return { race: id, error: 'no course' };
  const { course, riders } = sim, n = riders.length, bs = historyOf(id, behaviours(riders, []));
  const L = race.course.total || course.lengthM;

  // Real: the first second any rider is past each mark.
  const ts = MARKS.map((m) => {
    let best = Infinity;
    for (const r of race.riders) {
      const s = r.stream;
      if (!s) continue;
      for (let k = 0; k < s.t.length; k++) if (s.d[k] >= m * L) { best = Math.min(best, s.t[k]); break; }
    }
    return Number.isFinite(best) ? Math.ceil(best) : null;
  });
  if (ts.some((t) => t === null)) return { race: id, error: 'marks' };
  const real = ts.map((t) => read(startAt(race, riders, course.lengthM, t!).groups, n));
  const realFinish = riders.map((sr) => { const r = race.riders.find((x) => x.id === sr.id); return r && r.lineTime !== null && !r.dq ? r.lineTime : NaN; });
  const realS = summary(real, lineGroups(realFinish), n);

  // Sim: RUNS runs from the start, read when the sim's leader is first past each mark.
  const master = masterOf(riders, 1);
  const runs = [];
  for (let k = 0; k < RUNS; k++) {
    const rs: Reading[] = [];
    let c = 0;
    const run = raceRun(course, drawRun(course, riders, bs, SPREAD, master), bs, null, null, null, (rc) => {
      if (c >= MARKS.length) return;
      const lead = Math.max(...rc.groups.filter((g) => g.members.length).map((g) => g.pos));
      while (c < MARKS.length && lead >= MARKS[c] * course.lengthM) { rs.push(read(rc.groups.map((g) => ({ pos: g.pos, v: g.v, members: [...g.members] })), n)); c++; }
    });
    if (rs.length < MARKS.length) continue;
    runs.push(summary(rs, lineGroups(run.finish), n));
  }
  return { race: id, n, real: realS, sim: runs, opts: simOptions() };
}

const t0 = Date.now();
const mine = RACES.filter((_, k) => k % SN === SL);
for (const id of mine) {
  let out: object;
  try { out = await one(id); } catch (e) { out = { race: id, error: String((e as Error).stack ?? e).slice(0, 400) }; }
  appendFileSync(OUT, JSON.stringify(out) + '\n');
}
console.log(`${mine.length} races in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
