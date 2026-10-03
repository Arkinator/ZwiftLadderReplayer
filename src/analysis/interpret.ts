import type { AnalysisConfig } from './config';
import type { RaceEvent } from './events';

// Readings of intent, each a documented combination of measured events (analysis.md). Every surge
// that isn't a sprint to the line is read as either an attack or following one.

export interface Interpretation {
  id: string;
  type: 'attack' | 'follow';
  rider: number;
  t0: number;
  t1: number;
  /** The events it's built from: the surge, and for a follow the surge it answered. */
  events: string[];
  /** For a follow: the attack it follows (followed follows trace back to the attack). */
  of: string | null;
  /** For a follow: seconds after the attack it follows started. */
  latencyS: number | null;
  rule: string;
}

export const RULES = {
  attack: 'a surge by R that follows no other rider’s attack (see follow)',
  follow: 'a surge by R starting within attack.followWindowS after a surge by a rider who was in R’s group; it follows the attack that surge belongs to, unless that is R’s own',
} as const;

export function interpret(events: RaceEvent[], config: AnalysisConfig): Interpretation[] {
  const surges = events.filter((e) => e.type === 'surge').sort((a, b) => a.t0 - b.t0 || a.rider - b.rider);
  const out: Interpretation[] = [];
  const bySurge = new Map<string, Interpretation>();
  const attacks = new Map<string, Interpretation>();
  for (const s of surges) {
    const mates = new Set(s.groupBefore?.riders ?? []);
    const attackOf = (x: RaceEvent) => {
      const r = bySurge.get(x.id)!;
      return r.type === 'attack' ? r : attacks.get(r.of!)!;
    };
    // The earliest group-mate surge this one answered; ties at the same second don't count (nobody
    // led), and neither does a chain leading back to the rider's own attack.
    const led = surges.find((x) => x.rider !== s.rider && x.t0 < s.t0 && s.t0 - x.t0 <= config.attack.followWindowS && mates.has(x.rider) && attackOf(x).rider !== s.rider);
    const attack = led ? attackOf(led) : null;
    const reading: Interpretation = attack
      ? { id: `follow:${s.rider}:${s.t0}`, type: 'follow', rider: s.rider, t0: s.t0, t1: s.t1, events: [s.id, led!.id], of: attack.id, latencyS: s.t0 - attack.t0, rule: RULES.follow }
      : { id: `attack:${s.rider}:${s.t0}`, type: 'attack', rider: s.rider, t0: s.t0, t1: s.t1, events: [s.id], of: null, latencyS: null, rule: RULES.attack };
    if (reading.type === 'attack') attacks.set(reading.id, reading);
    bySurge.set(s.id, reading);
    out.push(reading);
  }
  return out;
}
