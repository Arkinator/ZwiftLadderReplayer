// Runs per second of the search's scoring (search.ts scoreRange) on real races, with no plan and with
// each race's found plan (search-real's output). Also prints a checksum of the scores, which a change
// that only makes it faster must leave alone (TASK-31, doc-5 step 7).
//
//   node_modules/.bin/rolldown scripts/search-bench.ts --platform node --format esm --file /tmp/x/sb.mjs
//   IN=found.jsonl SHARES=…/shares-crawled DIGESTS=…/digests RUNS=200 node /tmp/x/sb.mjs

import { existsSync, readFileSync } from 'node:fs';
import { parseReplay } from '../src/kernel/ladder/replay';
import { unpackShare } from '../src/kernel/share/gist';
import { simOfRace } from '../src/kernel/plan/live';
import { behaviours } from '../src/kernel/plan/behaviour';
import { RACE_SPREAD } from '../src/kernel/plan/hardtest';
import { scoreRange } from '../src/kernel/plan/search';
import type { RaceDigest } from '../src/kernel/scout/digest';

const env = process.env, RUNS = Number(env.RUNS ?? 200);
let runs = 0, ms = 0, sum = 0;
for (const f of env.IN!.split(',')) for (const l of readFileSync(f, 'utf8').split('\n').filter(Boolean)) {
  const row = JSON.parse(l), id = row.race, plan = row.contenders[0].plan;
  const shared = await unpackShare(readFileSync(`${env.SHARES}/${id}.zra`, 'utf8'));
  const race = parseReplay(shared.replay);
  for (const r of race.riders) r.profile = shared.profiles.find((p) => p.id === r.id) ?? null;
  const { course, riders } = simOfRace(race)!;
  const dg: RaceDigest[] = existsSync(`${env.DIGESTS}/${id}.json`) ? JSON.parse(readFileSync(`${env.DIGESTS}/${id}.json`, 'utf8')) : [];
  const bs = behaviours(riders, dg, 'realistic', 'away');
  for (const p of [null, plan]) {
    const job = { plan: p, rivals: null, side: plan.side, spread: RACE_SPREAD, seed: 7, k0: 0, k1: RUNS };
    scoreRange(course, riders, bs, { ...job, k1: 5 }); // warm up
    const t0 = performance.now(), r = scoreRange(course, riders, bs, job), dt = performance.now() - t0;
    runs += r.rode; ms += dt;
    for (let k = 0; k < r.out.length; k++) sum = (sum * 31 + r.out[k] + 2 + (r.velo?.[k] ?? 0) * 5) % 1000000007;
    console.log(`${id} ${p ? 'plan' : 'none'}  ${r.rode} runs  ${(r.rode / (dt / 1000)).toFixed(0)} runs/s`);
  }
}
console.log(`total ${runs} runs in ${(ms / 1000).toFixed(1)} s: ${(runs / (ms / 1000)).toFixed(0)} runs/s  checksum ${sum}`);
