import type { AnalysisConfig } from './config';
import type { RaceEvent } from './events';

// Readings of intent, each a documented combination of measured events (analysis.md). A surge is
// read by its context: who moved first, and where the rider ended up. Offensive readings (attack,
// counter) take the initiative; defensive ones (follow, hold, chase) answer someone else's. A group
// effort is neither: most of the group went hard together (a climb everyone rides hard), and nobody
// got away.

export type Reading = 'attack' | 'counter' | 'follow' | 'hold' | 'chase' | 'group';

/** Taking the initiative, and answering it. */
export const OFFENSIVE: Reading[] = ['attack', 'counter'];
export const DEFENSIVE: Reading[] = ['follow', 'hold', 'chase'];

export interface Interpretation {
  id: string;
  type: Reading;
  rider: number;
  t0: number;
  t1: number;
  /** The events it's built from: the surge, and for a follow or counter the surge it answered. */
  events: string[];
  /** For a follow or counter: the attack it answers (follows of follows trace back to the attack). */
  of: string | null;
  /** For a follow or counter: seconds after the attack it answers started. */
  latencyS: number | null;
  rule: string;
}

export const RULES = {
  attack: 'a surge by R that answers no group-mate’s attack (see follow), after which R is clear of everyone from the group (former_group gap ≥ attack.clearS 10 or 30 s after the start), or first in it without falling behind the group; or a surge by R riding alone ahead of the group R last rode in',
  counter: 'a surge by R that answers a group-mate’s attack (as for follow) and leaves R clear of everyone from the group, the attacker included',
  follow: 'a surge by R starting within attack.followWindowS after an attack, counter or follow by a rider who was in R’s group, unless it traces back to R’s own attack, and that doesn’t leave R clear',
  hold: 'a surge by R inside a group that answers no attack and leaves R neither clear nor first: keeping up with the pace',
  chase: 'a surge by R riding alone behind the group R last rode in: dropped, and chasing',
  group: 'a surge by R that answers no attack, while at least attack.groupShare of R’s group-mates jump within attack.followWindowS of R’s jump, after which R is not clear of the group by attack.groupClearS 30 or 60 s after the start: the group going hard together',
} as const;

/** Readings another rider's surge can answer. */
const ANSWERABLE: Reading[] = ['attack', 'counter', 'follow'];

export function interpret(events: RaceEvent[], config: AnalysisConfig): Interpretation[] {
  const surges = events.filter((e) => e.type === 'surge').sort((a, b) => a.t0 - b.t0 || a.position!.onsetT - b.position!.onsetT || a.rider - b.rider);
  const out: Interpretation[] = [];
  const bySurge = new Map<string, Interpretation>();
  const byId = new Map<string, Interpretation>();
  for (const s of surges) {
    const before = s.groupBefore;
    const alone = s.position?.alone ?? null;
    // From the start gun, or alone without having ridden in a group yet: nothing to read.
    if (!before || (before.size <= 1 && !alone)) continue;

    const clear = s.gaps.some((g) => (g.afterS === 10 || g.afterS === 30) && g.gapS !== null && g.gapS >= config.attack.clearS);
    const root = (x: Interpretation) => (x.type === 'follow' ? byId.get(x.of!)! : x);
    let reading: Interpretation;
    if (before.size <= 1) {
      reading = alone === 'dropped' ? read('chase', s) : read('attack', s);
    } else {
      // The earliest group-mate surge this one answers, and not a chain leading back to the rider's
      // own attack. Of surges starting in the same second (both ramping up where the road rose), the
      // one that jumped first led; jumping in the same second too, nobody led.
      const mates = new Set(before.riders);
      const led = surges.find((x) => {
        const r = bySurge.get(x.id);
        const first = x.t0 < s.t0 || (x.t0 === s.t0 && x.position!.onsetT < s.position!.onsetT);
        return r && ANSWERABLE.includes(r.type) && x.rider !== s.rider && first && s.t0 - x.t0 <= config.attack.followWindowS && mates.has(x.rider) && root(r).rider !== s.rider;
      });
      if (led) {
        const attack = root(bySurge.get(led.id)!);
        reading = { ...read(clear ? 'counter' : 'follow', s), events: [s.id, led.id], of: attack.id, latencyS: s.t0 - attack.t0 };
      } else if (groupEffort(s, surges, config)) {
        // Everyone went: only getting away is an attack, being first in the group isn't.
        const away = s.gaps.some((g) => (g.afterS === 30 || g.afterS === 60) && g.gapS !== null && g.gapS >= config.attack.groupClearS);
        reading = read(away ? 'attack' : 'group', s);
      } else {
        // First in the group counts only if the rider didn't lose the group while at it.
        const lost = s.gaps.some((g) => (g.afterS === 10 || g.afterS === 30) && g.gapS !== null && g.gapS < 0);
        reading = read(clear || (s.position?.bestRank === 1 && !lost) ? 'attack' : 'hold', s);
      }
    }
    bySurge.set(s.id, reading);
    byId.set(reading.id, reading);
    out.push(reading);
  }
  return out;
}

/** Most of the rider's group jumped within followWindowS of their jump. */
function groupEffort(s: RaceEvent, surges: RaceEvent[], config: AnalysisConfig): boolean {
  const before = s.groupBefore!;
  if (before.size < 3) return false;
  const mates = new Set(before.riders.filter((r) => r !== s.rider));
  const went = new Set(surges.filter((x) => mates.has(x.rider) && Math.abs(x.position!.onsetT - s.position!.onsetT) <= config.attack.followWindowS).map((x) => x.rider));
  return went.size >= config.attack.groupShare * mates.size;
}

function read(type: Reading, s: RaceEvent): Interpretation {
  return { id: `${type}:${s.rider}:${s.t0}`, type, rider: s.rider, t0: s.t0, t1: s.t1, events: [s.id], of: null, latencyS: null, rule: RULES[type] };
}
