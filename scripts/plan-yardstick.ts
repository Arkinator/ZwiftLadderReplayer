// The plan yardstick (TASK-38, doc-6): does the sim answer "what if this climb is ridden hard?" as real
// races do? Real races ride the same climb at different intensities; that is a natural experiment. For
// each race's decisive climb (the real side, doc-6 "TASK-38": its front group, the intensity really
// ridden I and the one its context implies), the sim starts from the race as it stood just before the
// front group reached the climb's foot (live.ts startAt) and rides on to the line with the climb set to
// an intensity for every group on it (options.ts climbPace, power ÷ CP), on paired draws:
//   ctx   the intensity its context implies (the levers' table × the route's habit)
//   real  the intensity really ridden
//   hard  the context's + 0.1 × CP (the sim's lever, per race)
//   own   the sim's own pace (no setting)
// Per condition: each rider's mean place (among finishers), the home team's points and win share, and
// for the front group's riders the intensity they rode on the climb (median of their mean power ÷ CP),
// who was dropped on it (behind the first cluster of 2+ at the top) and their W′ left at its top. One
// JSON line per race; the output holds other riders' data (scratch only). The real side and the
// score: scripts/plan-yardstick.py.
//
//   node_modules/.bin/rolldown scripts/plan-yardstick.ts --platform node --format esm --file $T/py.mjs
//   CLIMBS=climbs.jsonl SHARES=…/shares-crawled OUT=out.jsonl RUNS=60 SLICE=0/8 [BASE=X4] [OPTS='{…}'] [ZP_DIRS=a:b] [HELD=1] node $T/py.mjs
// CLIMBS: one JSON line per race {race, fromM, toM, t0, I, ctx, riders: [{id}]} (the real side's
// climbs.jsonl, scripts/plan-yardstick.py climbs). BASE: the options set (X5, the default, or X4);
// OPTS on top (e.g. {"w2Velo":false}, the sim alone, as the yardstick is meant). HELD=1: only races with md5(id) mod 5 = 0. Riders are
// shuffled (SHUFFLE=0: the files' order); DIGESTS as in attack-replay.

import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { unpackShare } from '../src/kernel/share/gist';
import { parseReplay } from '../src/kernel/ladder/replay';
import { simOfRace, startAt } from '../src/kernel/plan/live';
import { zpOfRace } from './zp-histories';
import { shuffleRiders } from './shuffle-riders';
import { behaviours } from '../src/kernel/plan/behaviour';
import { drawRun, GROUP_GAP_S, raceRun } from '../src/kernel/plan/racing';
import { masterOf, result } from '../src/kernel/plan/baseline';
import { RACE_SPREAD } from '../src/kernel/plan/hardtest';
import { setSimOptions, simOptions, X5, X4, type SimOptions } from '../src/kernel/plan/options';
import type { RaceDigest } from '../src/kernel/scout/digest';

const env = process.env;
const BASES: Record<string, SimOptions> = { X5, X4, W3: X5, W3_Q5: X4 }; // the old names too (renamed 13 Nov)
const base: SimOptions = { ...(BASES[env.BASE ?? 'X5'] ?? X5), ...(env.OPTS ? JSON.parse(env.OPTS) : {}) };
setSimOptions(base);
const RUNS = Number(env.RUNS ?? 60), SEED = Number(env.SEED ?? 1);
const [SL, SN] = (env.SLICE ?? '0/1').split('/').map(Number);
/** Start this long before the front group's first rider reaches the foot, s. */
const LEAD_S = 2;
/** The sim's lever: the context's intensity plus this, × CP. */
const HARD = 0.1;
const digestsOf = (id: string): RaceDigest[] => (env.DIGESTS && existsSync(`${env.DIGESTS}/${id}.json`) ? JSON.parse(readFileSync(`${env.DIGESTS}/${id}.json`, 'utf8')) : []);
const held = (id: string) => BigInt(`0x${createHash('md5').update(id).digest('hex')}`) % 5n === 0n;

interface Climb { race: string; fromM: number; toM: number; t0: number; I: number; ctx: number; riders: { id: number }[] }
const CLIMBS: Climb[] = readFileSync(env.CLIMBS!, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((c: Climb) => !env.HELD || held(c.race));

const r3 = (x: number) => (Number.isFinite(x) ? Math.round(x * 1000) / 1000 : null);
const median = (a: number[]) => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN; };

async function one(c: Climb) {
  const f = `${env.SHARES}/${c.race}.zra`;
  if (!existsSync(f)) return { race: c.race, error: 'no share' };
  const shared = await unpackShare(readFileSync(f, 'utf8'));
  const race = parseReplay(shared.replay);
  for (const r of race.riders) r.profile = shared.profiles.find((p) => p.id === r.id) ?? null;
  shuffleRiders(race, c.race);
  setSimOptions(base);
  const sim = simOfRace(race, zpOfRace(race));
  if (!sim) return { race: c.race, error: 'no course' };
  const { course, riders } = sim, n = riders.length, bs = behaviours(riders, digestsOf(c.race));
  const climb = (course.climbs ?? []).find((x) => Math.abs(x.fromM - c.fromM) < 30 && Math.abs(x.toM - c.toM) < 30);
  if (!climb) return { race: c.race, error: 'no climb' };
  const idx = new Map(riders.map((r, i) => [r.id, i]));
  const front = c.riders.map((r) => idx.get(r.id)).filter((i): i is number => i !== undefined);
  const st = startAt(race, riders, course.lengthM, Math.max(0, c.t0 - LEAD_S), course);
  const conds: [string, number | null][] = [['ctx', c.ctx], ['real', c.I], ['hard', c.ctx + HARD], ['own', null]];
  const out: Record<string, unknown> = {};
  for (const [name, f0] of conds) {
    setSimOptions(f0 === null ? base : { ...base, climbPace: [{ fromM: climb.fromM, toM: climb.toM, f: f0 }] });
    const master = masterOf(riders, SEED + Number(c.race));
    const place = new Float64Array(n), placeN = new Float64Array(n);
    let home = 0, win = 0;
    const I: number[] = [], drop: number[] = [], keptN = new Float64Array(n), keptOf = new Float64Array(n), wTop = new Float64Array(n), wTopN = new Float64Array(n);
    for (let k = 0; k < RUNS; k++) {
      const d = drawRun(course, riders, bs, simOptions().raceSpread ?? RACE_SPREAD, master);
      const pw = new Float64Array(n), cnt = new Float64Array(n), top = new Float64Array(n).fill(NaN);
      const run = raceRun(course, d, bs, null, null, st, (rc) => {
        for (const g of rc.groups) {
          const on = g.pos >= climb.fromM && g.pos < climb.toM, over = g.pos >= climb.toM;
          if (!on && !over) continue;
          for (const i of g.members) {
            if (on) { pw[i] += rc.power[i]; cnt[i]++; } else if (Number.isNaN(top[i])) { top[i] = rc.t; wTop[i] += rc.wbal[i] / rc.riders[i].wPrime; wTopN[i]++; }
          }
        }
      }, true);
      const fin = run.finish;
      for (let i = 0; i < n; i++) {
        if (!Number.isFinite(fin[i])) continue;
        let a = 0;
        for (let j = 0; j < n; j++) if (j !== i && fin[j] < fin[i]) a++;
        place[i] += a + 1; placeN[i]++;
      }
      const { team } = result(riders, fin);
      home += team.home;
      win += team.home > team.away ? 1 : team.home === team.away ? 0.5 : 0;
      I.push(median(front.filter((i) => cnt[i] > 0).map((i) => pw[i] / cnt[i] / riders[i].cp)));
      // Dropped on the climb: behind the first cluster of 2+ of the front group's riders at the top (as the real side).
      const ft = front.filter((i) => Number.isFinite(top[i])).sort((a, b) => top[a] - top[b]);
      if (ft.length >= 2) {
        const cl: number[][] = [];
        ft.forEach((i, j) => { if (j === 0 || top[i] - top[ft[j - 1]] >= GROUP_GAP_S) cl.push([]); cl[cl.length - 1].push(i); });
        let ki = cl.findIndex((x) => x.length >= 2);
        if (ki < 0) ki = 0;
        const kept = cl.slice(0, ki + 1).flat();
        drop.push(1 - kept.length / ft.length);
        for (const i of ft) { keptOf[i]++; if (kept.includes(i)) keptN[i]++; }
      }
    }
    out[name] = {
      f: f0, place: Object.fromEntries(riders.map((r, i) => [r.id, placeN[i] ? r3(place[i] / placeN[i]) : null])),
      home: r3(home / RUNS), win: r3(win / RUNS), I: r3(median(I)), drop: r3(drop.reduce((a, b) => a + b, 0) / Math.max(1, drop.length)),
      // The front group's riders: the share of runs kept on the climb, and W′ left at its top (share).
      kept: Object.fromEntries(front.map((i) => [riders[i].id, keptOf[i] ? r3(keptN[i] / keptOf[i]) : null])),
      wTop: Object.fromEntries(front.map((i) => [riders[i].id, wTopN[i] ? r3(wTop[i] / wTopN[i]) : null])),
    };
  }
  setSimOptions(base);
  return { race: c.race, n, start: st.t, groups: st.groups.length, inFront: front.length, ...out };
}

for (const c of CLIMBS.filter((_, k) => k % SN === SL)) {
  let row: unknown;
  try { row = await one(c); } catch (e) { row = { race: c.race, error: String(e instanceof Error ? e.stack : e) }; }
  appendFileSync(env.OUT!, `${JSON.stringify(row)}\n`);
}
