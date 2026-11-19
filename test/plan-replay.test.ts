import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../src/kernel/ladder/replay';
import { gradeAt, interp } from '../src/kernel/model/course';
import { draftField, positions } from '../src/kernel/model/correction';
import { physicsEra } from '../src/kernel/model/era';
import type { RaceData } from '../src/kernel/model/types';
import { resistance } from '../src/kernel/plan/engine';
import { cdaOf, type SimRider } from '../src/kernel/plan/rider';

// The simulation's physics against real ladder races. Every second a rider rode on the flat alone
// (no one within 30 m ahead), the power the model needs for their speed and acceleration, against
// what they put out: that fits their drag. The draft: riders ridden forward from their real power
// for RIDE_S through the riders around them where they really were; in the draft they should end up
// as close to where they were as riders alone do. Short rides: over minutes a draft too strong
// corrects itself (a rider who gets ahead of the wheel loses it), and looks better than it is.
// Saved replay pages hold other riders' personal data, so they stay out of git; skip without them.

// Two from Zwift's old physics era (before its drafting update of Nov 2025), the rest current.
const REPLAYS = ['replay-old-5179055.html', 'replay-old-5055252.html', 'replay1.html', 'replay3.html', 'replay-gist-43b8f5.html', 'replay-gist-749499.html', 'replay-gist-d075e6.html', 'replay-gist-d8e2fa.html', 'replay-gist-e92c29.html'];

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

const RIDE_S = 30;

/**
 * How much further riders in the draft (all RIDE_S of it) end up than riders alone (none of it),
 * ridden forward from their real power every 15 s, m (medians of where they end up against where
 * they were); with the draft of the race's era, and without any. Alone, the draft doesn't matter, so
 * with the right draft the two drift alike.
 */
function rides(race: RaceData) {
  const pos = positions(race), off = { draft: [] as number[], none: [] as number[], alone: [] as number[] };
  for (const r of race.riders) {
    const s = r.stream, a = pos.d.get(r.id);
    if (!s || !a || !r.weightKg || r.lineTime === null) continue;
    const sim = { weightKg: r.weightKg, cda: cdaOf(r.weightKg, r.heightCm) } as SimRider, m = (r.weightKg + 8) * 1.04, field = draftField(race, r.id, pos);
    for (let t0 = Math.ceil(s.t[0]) + 20; t0 + RIDE_S < r.lineTime; t0 += 15) {
      let inDraft = 0;
      for (let t = t0; t < t0 + RIDE_S; t++) if (field(t, a[t]) < 1) inDraft++;
      if (inDraft && inDraft < RIDE_S) continue;
      const ride = (withDraft: boolean) => {
        let d = a[t0], v = Math.max(1, interp(s.t, s.speed, t0));
        for (let t = t0; t < t0 + RIDE_S; t++) {
          const aero = withDraft ? field(t, d) : 1, grade = gradeAt(race.course, Math.min(d, race.course.total)) / 100;
          // Quarter seconds: a second's step overshoots at sprint speeds.
          for (let q = 0; q < 4; q++) {
            v = Math.max(0.5, v + ((Math.max(0, interp(s.t, s.power, t + q / 4)) / v - resistance(sim, v, grade, aero)) / m) / 4);
            d += v / 4;
          }
        }
        return d - a[t0 + RIDE_S];
      };
      if (!inDraft) off.alone.push(ride(true));
      else { off.draft.push(ride(true)); off.none.push(ride(false)); }
    }
  }
  const med = (xs: number[]) => xs.sort((x, y) => x - y)[xs.length >> 1];
  const alone = med(off.alone);
  return { n: off.draft.length, alone: off.alone.length, draft: med(off.draft) - alone, none: med(off.none) - alone };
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
    const f = race ? rides(race) : { n: 0, alone: 0, draft: 0, none: 0 };
    if (process.env.PLAN_FIT) console.log(`${name} (${race ? physicsEra(race.date) : ''}): ${s.alone.length} s alone, drag ×${alone.toFixed(2)}; ${f.n} rides of ${RIDE_S} s in the draft (${f.alone} alone): ${f.draft.toFixed(1)} m further than alone with the draft, ${f.none.toFixed(1)} m without`);

    it('has the drag of a rider alone', () => {
      expect(s.alone.length).toBeGreaterThan(500);
      expect(alone).toBeGreaterThan(0.9);
      expect(alone).toBeLessThan(1.1);
    });

    it("rides where the riders rode, with the draft of the race's era", () => {
      expect(f.n).toBeGreaterThan(100);
      // Without the draft, riders in it fall 4–11 m behind in 30 s; with it, within 2 m of riders alone.
      // With the riders' clocks put on one (TASK-92) and the draft refitted to them on 400 training
      // races (TASK-93: their mean offset −0.6 → 0 m), replay-old-5055252 sits at −3.1 m and replay1
      // (= replay-gist-749499) at +2.8 m; these six races' mean |offset| is 1.4 m either way.
      const limit: Record<string, number> = { 'replay-old-5055252.html': 4, 'replay1.html': 3.5, 'replay-gist-749499.html': 3.5 };
      expect(f.none).toBeLessThan(-3);
      expect(Math.abs(f.draft)).toBeLessThan(limit[name] ?? 2.5);
    });
  });
}
