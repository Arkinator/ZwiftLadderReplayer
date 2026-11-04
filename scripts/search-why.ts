// Diagnostic: the best plan found per race (search-real's output) ridden under other switches.
import { existsSync, readFileSync } from 'node:fs';
import { parseReplay } from '../src/kernel/ladder/replay';
import { unpackShare } from '../src/kernel/share/gist';
import { simOfRace } from '../src/kernel/plan/live';
import { behaviours } from '../src/kernel/plan/behaviour';
import { RACE_SPREAD } from '../src/kernel/plan/hardtest';
import { runPlan } from '../src/kernel/plan/plan';
import { setSimOptions, W3, type SimOptions } from '../src/kernel/plan/options';
import type { RaceDigest } from '../src/kernel/scout/digest';
const env = process.env;
const V1 = { ...W3, w2: false };
const all: Record<string, SimOptions> = {
  W3, 'W3 roles still attack': { ...W3, roledAttack: true },
  'W3 CP/W′ ×1.065': { ...W3, cpScale: 1.065, wPrimeScale: 1.065 }, 'W3 CP/W′ ×1.065 roles still attack': { ...W3, cpScale: 1.065, wPrimeScale: 1.065, roledAttack: true }, 'W3 no vELO runs': { ...W3, w2Velo: false }, 'W1 physics + R1 (no drop/sprint models)': V1,
  'W1 + let-go only': { ...V1, react: { letGo: 1 } }, 'W1 + bridge only': { ...V1, react: { bridgeS: 20, bridge: 1.5 } }, 'W1 + no R1': { ...V1, react: undefined },
};
const variants = env.ONLY ? Object.fromEntries(Object.entries(all).filter(([k]) => env.ONLY!.split(',').includes(k))) : all;
for (const l of readFileSync(env.IN!, 'utf8').split('\n').filter(Boolean)) {
  const row = JSON.parse(l), id = row.race, found = row.contenders[0].plan;
  // HARMLESS: the same riders and roles, each attack an easy 5 s at CP (what the roles alone do).
  // NOTHING: one easy 10 s at CP at 100 m by the found plan's first attacker, the team on the wheel (a plan that does nothing).
  const first = found.moves.find((m: { type: string }) => m.type === 'attack');
  const nothing = first && { ...found, moves: [{ ...first, fromM: 100, intensity: { cp: 1 }, until: { s: 10 }, shape: 'steady' }], sprint: undefined, orders: undefined };
  const plan = env.NOTHING ? nothing : env.HARMLESS ? { ...found, moves: found.moves.map((m: { type: string }) => (m.type === 'attack' ? { ...m, intensity: { cp: 1 }, until: { s: 5 }, shape: 'steady' } : m)) } : found;
  if (!plan) { console.log(id, 'no attack in the found plan'); continue; }
  const shared = await unpackShare(readFileSync(`${env.SHARES}/${id}.zra`, 'utf8'));
  const race = parseReplay(shared.replay);
  for (const r of race.riders) r.profile = shared.profiles.find((p) => p.id === r.id) ?? null;
  const dg: RaceDigest[] = existsSync(`${env.DIGESTS}/${id}.json`) ? JSON.parse(readFileSync(`${env.DIGESTS}/${id}.json`, 'utf8')) : [];
  const out: string[] = [];
  for (const [k, o] of Object.entries(variants)) {
    setSimOptions(o);
    // The riders per variant: CP and W′ scales apply when they are built.
    const { course, riders } = simOfRace(race)!;
    const bs = behaviours(riders, dg, 'realistic', 'away');
    const r = runPlan(course, riders, bs, plan, 800, RACE_SPREAD, 5);
    out.push(`${k}: ${r.baseWin.toFixed(2)}→${r.win.toFixed(2)} (${(r.win - r.baseWin) >= 0 ? '+' : ''}${(r.win - r.baseWin).toFixed(3)})`);
    if (env.DETAIL) for (const x of r.riders) out.push(`\n   ${x.side} ${x.id} cp ${(riders.find((y) => y.id === x.id)!.cp / riders.find((y) => y.id === x.id)!.weightKg).toFixed(2)} pts ${x.basePoints.toFixed(2)}→${x.points.toFixed(2)} W′ sprint ${x.baseWSprint.toFixed(2)}→${x.wSprint.toFixed(2)} win ${x.basePlaces[0].toFixed(2)}→${x.places[0].toFixed(2)}`);
    if (env.DETAIL) out.push(`\n   reactions ${JSON.stringify(r.reactions.map((q) => [q.id, q.followed, q.chased, q.baseChased]))}\n   outcomes ${JSON.stringify(r.outcomes.map((o) => [o.kind, o.front.length, +o.share.toFixed(2), +o.away.toFixed(2)]))}`);
  }
  setSimOptions(W3);
  console.log(id, out.join(' | '));
}
