// The shared race files list the riders in their real finishing order, and lineupOfRace keeps it.
// Anything in the sim that breaks ties by rider index could then copy the real result. The bench
// scripts shuffle each race's riders first, with a fixed seed per race (the same order every run).
// SHUFFLE=0: the files' order, as the runs before 9 Nov had it.

import type { RaceData } from '../src/kernel/model/types';
import { mulberry32 } from '../src/kernel/plan/random';

/** The race's riders in an order drawn from its id. */
export function shuffleRiders(race: RaceData, id: string): void {
  if (process.env.SHUFFLE === '0') return;
  let h = 2166136261;
  for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const rnd = mulberry32(h >>> 0), xs = race.riders;
  for (let i = xs.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [xs[i], xs[j]] = [xs[j], xs[i]];
  }
}
