// Wattson's digests of the Ladder HUD's crawled races (shares-crawled/<id>.zra), every rider of
// each race, as the scouting makes them (digest.ts), without the power curve. The win-chance bench
// (scripts/winchance-bench.py) has the yardstick race each rider as the planner does: from their
// last races before that race (DIGESTS in sim-yardstick.ts). One JSON line per race.
//
//   node_modules/.bin/rolldown scripts/digest-crawled.ts --platform node --format esm --file X.mjs
//   SHARES=…/shares-crawled OUT=digests.jsonl SLICE=0/8 node X.mjs

import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import { parseReplay } from '../src/kernel/ladder/replay';
import { unpackShare } from '../src/kernel/share/gist';
import { attachProfiles } from '../src/kernel/ladder/profile';
import { withEnergy } from '../src/kernel/model/wbal';
import { analyzeRace } from '../src/kernel/analysis/index';
import { digestRace } from '../src/kernel/scout/digest';

const env = process.env;
const SHARES = env.SHARES!, OUT = env.OUT!;
const [SL, SN] = (env.SLICE ?? '0/1').split('/').map(Number);
const ids = readdirSync(SHARES).filter((f) => f.endsWith('.zra')).map((f) => f.slice(0, -4)).sort().filter((_, k) => k % SN === SL);

const t0 = Date.now();
for (const id of ids) {
  let line: object;
  try {
    const shared = await unpackShare(readFileSync(`${SHARES}/${id}.zra`, 'utf8'));
    const parsed = parseReplay(shared.replay);
    const race = { ...parsed, riders: withEnergy(attachProfiles(parsed.riders, shared.profiles, parsed.date), parsed.date) };
    const ds = digestRace(race, analyzeRace(race), race.riders.map((r) => r.id)).map((d) => ({ ...d, curve: undefined }));
    line = { race: id, date: parsed.date, digests: ds };
  } catch (e) {
    line = { race: id, error: String((e as Error).message ?? e).slice(0, 200) };
  }
  appendFileSync(OUT, JSON.stringify(line) + '\n');
}
console.log(`${ids.length} races in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
