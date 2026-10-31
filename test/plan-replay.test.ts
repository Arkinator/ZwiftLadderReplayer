import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../src/kernel/ladder/replay';
import { gradeAt, interp } from '../src/kernel/model/course';
import { draftField, positions } from '../src/kernel/model/correction';
import type { RaceData } from '../src/kernel/model/types';
import { resistance } from '../src/kernel/plan/engine';
import { cdaOf, type SimRider } from '../src/kernel/plan/rider';

// The simulation's physics against real ladder races. Every second a rider rode on the flat alone
// (no one within 30 m ahead), the power the model needs for their speed and acceleration, against
// what they put out: that fits their drag. The draft: every rider ridden forward from their real
// power for RIDE_S, through the riders around them where they really were, against the distance
// they really rode. A median ratio of power on a wheel to power alone can't measure it: it reads
// 9–14 % where Zwift's draft saves 30–40 % of the air drag in a group, and riding forward with
// that little draft falls far behind. Saved replay pages hold other riders' personal data, so
// they stay out of git; skip without them.

const REPLAYS = ['replay1.html', 'replay3.html', 'replay-gist-43b8f5.html', 'replay-gist-749499.html', 'replay-gist-d075e6.html', 'replay-gist-d8e2fa.html', 'replay-gist-e92c29.html'];

function fixture(name: string): RaceData | null {
  const url = new URL(`../${name}`, import.meta.url);
  return existsSync(url) ? parseReplay(readFileSync(url, 'utf8')) : null;
}

/** Per flat second: actual power, and the model's power apart from drag, and for drag alone at the model's CdA. */
type Second = { p: number; rest: number; drag: number };

function seconds(race: RaceData) {
  const streams = race.riders.filter((r) => r.stream && r.weightKg);
  const out = { alone: [] as Second[] };
  for (const r of streams) {
    const s = r.stream!, kg = r.weightKg!, sim = { weightKg: kg, cda: cdaOf(kg, r.heightCm) } as SimRider;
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
    }
  }
  return out;
}

const RIDE_S = 300;

/** Median distance off after RIDE_S, m, ridden forward from the real power every 60 s: with the draft, and without. */
function rides(race: RaceData) {
  const pos = positions(race), off = { draft: [] as number[], none: [] as number[] };
  for (const r of race.riders) {
    const s = r.stream, a = pos.d.get(r.id);
    if (!s || !a || !r.weightKg || r.lineTime === null) continue;
    const sim = { weightKg: r.weightKg, cda: cdaOf(r.weightKg, r.heightCm) } as SimRider, m = (r.weightKg + 8) * 1.04, field = draftField(race, r.id, pos);
    for (let t0 = Math.ceil(s.t[0]) + 20; t0 + RIDE_S < r.lineTime; t0 += 60) {
      for (const k of ['draft', 'none'] as const) {
        let d = a[t0], v = Math.max(1, interp(s.t, s.speed, t0));
        for (let t = t0; t < t0 + RIDE_S; t++) {
          const aero = k === 'draft' ? field(t, d) : 1, grade = gradeAt(race.course, Math.min(d, race.course.total)) / 100;
          // Quarter seconds: a second's step overshoots at sprint speeds.
          for (let q = 0; q < 4; q++) {
            v = Math.max(0.5, v + ((Math.max(0, interp(s.t, s.power, t + q / 4)) / v - resistance(sim, v, grade, aero)) / m) / 4);
            d += v / 4;
          }
        }
        off[k].push(Math.abs(d - a[t0 + RIDE_S]));
      }
    }
  }
  const med = (xs: number[]) => xs.sort((x, y) => x - y)[xs.length >> 1];
  return { n: off.draft.length, draft: med(off.draft), none: med(off.none) };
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
    const s = race ? seconds(race) : { alone: [] };
    const alone = dragFactor(s.alone);
    const f = race ? rides(race) : { n: 0, draft: 0, none: 0 };
    if (process.env.PLAN_FIT) console.log(`${name}: ${s.alone.length} s alone, drag ×${alone.toFixed(2)}; ${f.n} rides of ${RIDE_S} s, off by ${f.draft.toFixed(0)} m with the draft, ${f.none.toFixed(0)} m without`);

    it('has the drag of a rider alone', () => {
      expect(s.alone.length).toBeGreaterThan(500);
      expect(alone).toBeGreaterThan(0.9);
      expect(alone).toBeLessThan(1.1);
    });

    it('rides where the riders rode, with the draft', () => {
      expect(f.n).toBeGreaterThan(50);
      expect(f.draft).toBeLessThan(f.none * 0.6);
      expect(f.draft).toBeLessThan(40);
    });
  });
}
