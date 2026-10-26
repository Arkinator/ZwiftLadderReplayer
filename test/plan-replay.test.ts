import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../src/kernel/ladder/replay';
import type { RaceData } from '../src/kernel/model/types';
import { DRAFT, resistance } from '../src/kernel/plan/engine';
import { CDA_75, type SimRider } from '../src/kernel/plan/rider';

// The simulation's physics against real ladder races: every second a rider rode on the flat, the
// power the model needs for their speed and acceleration, against what they put out. Alone (no one
// within 30 m ahead) that fits their drag; on a wheel (someone within 4 m), the draft. Saved replay
// pages hold other riders' personal data, so they stay out of git; skip without them.

const REPLAYS = ['replay1.html', 'replay3.html', 'replay-gist-43b8f5.html', 'replay-gist-749499.html', 'replay-gist-d075e6.html', 'replay-gist-d8e2fa.html', 'replay-gist-e92c29.html'];

function fixture(name: string): RaceData | null {
  const url = new URL(`../${name}`, import.meta.url);
  return existsSync(url) ? parseReplay(readFileSync(url, 'utf8')) : null;
}

/** Per flat second: actual power, and the model's power apart from drag, and for drag alone at the model's CdA. */
type Second = { p: number; rest: number; drag: number };

function seconds(race: RaceData) {
  const streams = race.riders.filter((r) => r.stream && r.weightKg);
  const out = { alone: [] as Second[], wheel: [] as Second[] };
  for (const r of streams) {
    const s = r.stream!, kg = r.weightKg!, sim = { weightKg: kg, cda: CDA_75 * (kg / 75) ** 0.425 } as SimRider;
    for (let i = 10; i < s.t.length - 10; i++) {
      if (r.lineTime && s.t[i] > r.lineTime) break;
      const v = s.speed[i], p = s.power[i], dd = s.d[i + 5] - s.d[i - 5];
      if (v < 3 || p < 50 || dd < 20) continue;
      const grade = (s.alt[i + 5] - s.alt[i - 5]) / dd;
      if (Math.abs(grade) > 0.02) continue;
      let gap = Infinity;
      for (const o of streams) {
        const os = o.stream!, j = Math.round(s.t[i] - os.t[0]);
        if (o === r || j < 0 || j >= os.d.length) continue;
        const g = os.d[j] - s.d[i];
        if (g > 0 && g < gap) gap = g;
      }
      const acc = (s.speed[i + 1] - s.speed[i - 1]) / 2;
      const rest = (resistance(sim, v, grade, 0) + (kg + 8) * acc) * v, drag = resistance(sim, v, grade, 1) * v - resistance(sim, v, grade, 0) * v;
      if (rest + drag < 50) continue;
      if (gap > 30) out.alone.push({ p, rest, drag });
      else if (gap < 4) out.wheel.push({ p, rest, drag });
    }
  }
  return out;
}

/** The factor on the model's drag that makes actual over model power 1 in the median. */
function dragFactor(xs: Second[]): number {
  let lo = 0.2, hi = 2;
  for (let k = 0; k < 40; k++) {
    const m = (lo + hi) / 2, ratios = xs.map((x) => x.p / (x.rest + m * x.drag)).sort((a, b) => a - b);
    if (ratios[ratios.length >> 1] > 1) lo = m; else hi = m;
  }
  return lo;
}

for (const name of REPLAYS) {
  const race = fixture(name);
  describe.skipIf(!race)(`plan physics against ${name}`, () => {
    const s = race ? seconds(race) : { alone: [], wheel: [] };
    const alone = dragFactor(s.alone), wheel = dragFactor(s.wheel);
    if (process.env.PLAN_FIT) console.log(`${name}: ${s.alone.length} s alone, drag ×${alone.toFixed(2)}; ${s.wheel.length} s on a wheel, draft ${((1 - wheel / alone) * 100).toFixed(0)}%`);

    it('has the drag of a rider alone', () => {
      expect(s.alone.length).toBeGreaterThan(500);
      expect(alone).toBeGreaterThan(0.9);
      expect(alone).toBeLessThan(1.1);
    });

    it('has the draft on a wheel', () => {
      expect(s.wheel.length).toBeGreaterThan(500);
      expect(Math.abs(1 - wheel / alone - DRAFT)).toBeLessThan(0.06);
    });
  });
}
