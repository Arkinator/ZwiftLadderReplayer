// Find a plan (kernel/plan/search.ts) on real fixtures: the race as the planner would scout it
// (the riders before the race day, their behaviour from their digests), searched for one team; one
// JSON line per race with no plan's win chance, the contenders ridden again on fresh draws, and
// how the best one wins (kernel/plan/plan.ts runPlan: the groups after its attack, whether it sticks,
// who followed). Outputs hold other riders' data: write them outside the repo.
//
//   node_modules/.bin/rolldown scripts/search-real.ts --platform node --format esm --file /tmp/x/search-real.mjs
//   RACES=ids.txt SHARES=…/shares-crawled DIGESTS=…/digests OUT=out.jsonl GENS=6 SIDE=home SLICE=0/4 node /tmp/x/search-real.mjs

import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { parseReplay } from '../src/kernel/ladder/replay';
import { unpackShare } from '../src/kernel/share/gist';
import { simOfRace } from '../src/kernel/plan/live';
import { behaviours } from '../src/kernel/plan/behaviour';
import { RACE_SPREAD } from '../src/kernel/plan/hardtest';
import { runPlan } from '../src/kernel/plan/plan';
import { localRider, search, SEARCH_DEFAULTS, spaceOf, type SearchConfig } from '../src/kernel/plan/search';
import type { RaceDigest } from '../src/kernel/scout/digest';
import type { Side } from '../src/kernel/model/types';

const env = process.env;
const RACES = readFileSync(env.RACES!, 'utf8').split('\n').map((x) => x.trim()).filter(Boolean);
const [SL, SN] = (env.SLICE ?? '0/1').split('/').map(Number);
const GENS = Number(env.GENS ?? 6), SIDE = (env.SIDE ?? 'home') as Side;
const digestsOf = (id: string): RaceDigest[] => (env.DIGESTS && existsSync(`${env.DIGESTS}/${id}.json`) ? JSON.parse(readFileSync(`${env.DIGESTS}/${id}.json`, 'utf8')) : []);

async function one(id: string) {
  const f = `${env.SHARES}/${id}.zra`;
  if (!existsSync(f)) return { race: id, error: 'no share' };
  const shared = await unpackShare(readFileSync(f, 'utf8'));
  const race = parseReplay(shared.replay);
  for (const r of race.riders) r.profile = shared.profiles.find((p) => p.id === r.id) ?? null;
  const sim = simOfRace(race);
  if (!sim) return { race: id, error: 'no course' };
  const { course, riders } = sim, bs = behaviours(riders, digestsOf(id), 'realistic', SIDE === 'home' ? 'away' : 'home');
  const cfg: SearchConfig = { ...SEARCH_DEFAULTS, riders: [], spread: RACE_SPREAD, minutes: null };
  const t0 = Date.now(), gens: { gen: number; best: number; se: number; n: number; median: number; novelty: number }[] = [];
  const r = (await search(cfg, spaceOf(course, riders, SIDE, cfg), { side: SIDE, moves: [] }, {
    ride: localRider(course, riders, bs), stopped: () => gens.length > GENS,
    onGen: (g) => gens.push({ gen: g.gen, best: g.best.dWin, se: g.best.se, n: g.best.n, median: g.median, novelty: g.novelty }),
  }))!;
  const top = r.contenders[0];
  const how = top ? runPlan(course, riders, bs, top.plan, 1000, RACE_SPREAD, 7) : null;
  const name = new Map(riders.map((x) => [x.id, x.name]));
  return {
    race: id, route: course.route, km: course.lengthM / 1000, climbs: course.climbs, n: riders.length, side: SIDE, ms: Date.now() - t0,
    riders: riders.map((x) => ({ id: x.id, side: x.side, wkg: +(x.cp / x.weightKg).toFixed(2), p15: Math.round(x.p15 / x.weightKg * 10) / 10, follow: +bs[riders.indexOf(x)].follow.toFixed(2), chase: +bs[riders.indexOf(x)].chase.toFixed(2) })),
    gens, plans: r.plans, runs: r.runs, baseWin: r.baseWin, contenders: r.contenders,
    how: how && { win: how.win, baseWin: how.baseWin, keyM: how.keyM, sticks: how.sticks, outcomes: how.outcomes, fails: how.fails, reactions: how.reactions },
    names: Object.fromEntries(name),
  };
}

const mine = RACES.filter((_, k) => k % SN === SL);
for (const id of mine) {
  let row: unknown;
  try { row = await one(id); } catch (e) { row = { race: id, error: String(e) }; }
  appendFileSync(env.OUT!, `${JSON.stringify(row)}\n`);
}
