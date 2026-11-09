// courseBench's course table: each crawled race's route, date, length, laps, climbing and climbs, one jsonl line per race.
//   SHARES=../zwiftLadderBuddy/data/ladder/shares-crawled OUT=meta.jsonl [SLICE=k/n] node coursebench-meta.mjs
// The output holds race ids and courses only; keep it out of git all the same (scripts/coursebench.py reads it).
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import { parseReplay } from '../src/kernel/ladder/replay';
import { unpackShare } from '../src/kernel/share/gist';
import { lineupOfRace } from '../src/kernel/scout/fromRace';

const env = process.env, SH = env.SHARES!, [SL, SN] = (env.SLICE ?? '0/1').split('/').map(Number);
for (const f of readdirSync(SH).filter((x) => x.endsWith('.zra')).sort().filter((_, k) => k % SN === SL)) {
  try {
    const shared = await unpackShare(readFileSync(`${SH}/${f}`, 'utf8'));
    const race = parseReplay(shared.replay), lu = lineupOfRace(race), c = lu.course;
    if (!c) continue;
    const at = (m: number) => {
      const xs = c.km, a = c.alt; let k = 0;
      while (k + 1 < xs.length && xs[k + 1] * 1000 < m) k++;
      if (k + 1 >= xs.length) return a[a.length - 1];
      const u = (m - xs[k] * 1000) / Math.max(1e-6, (xs[k + 1] - xs[k]) * 1000);
      return a[k] + u * (a[k + 1] - a[k]);
    };
    const L = c.distanceKm * 1000;
    let up = 0; for (let x = 0; x < L; x += 25) { const d = at(x + 25) - at(x); if (d > 0) up += d; }
    appendFileSync(env.OUT!, JSON.stringify({ race: f.slice(0, -4), date: (lu.date ?? race.date).slice(0, 10), world: race.world ?? null, route: lu.route,
      km: c.distanceKm, laps: c.laps, lapKm: c.lapKm, leadInKm: c.leadInKm, up, upPerKm: up / c.distanceKm,
      climbs: c.climbs.map((x) => ({ from: x.fromKm, to: x.toKm, gain: x.gain, grade: x.grade })) }) + '\n');
  } catch { /* a share that doesn't parse: skipped */ }
}
