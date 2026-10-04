import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyzeRace } from '../src/kernel/analysis';
import { attachProfiles, parseProfile } from '../src/kernel/ladder/profile';
import { parseReplay } from '../src/kernel/ladder/replay';
import type { RaceData, Rider, Side, Stream } from '../src/kernel/model/types';
import { withEnergy } from '../src/kernel/model/wbal';
import { buildActions, type Action } from '../src/features/replay/actions';
import { defaultMoveRiders, moveFileName, moveMarkdown, moveWindow } from '../src/features/replay/move';

// A 10 km course, flat but for a 5 % climb from 2 to 3 km, and riders at steady speeds.
const N = 10001;
const course = {
  laps: 1, lapStarts: [0], total: 10000,
  x: Float64Array.from({ length: N }, (_, i) => i), y: new Float64Array(N),
  d: Float64Array.from({ length: N }, (_, i) => i),
  ele: Float64Array.from({ length: N }, (_, i) => (i < 2000 ? 0 : i < 3000 ? (i - 2000) * 0.05 : 50)),
  mapX: new Float64Array(2), mapY: new Float64Array(2), marks: [], climbs: [{ from: 2000, to: 3000, gain: 50, grade: 5 }],
};

function rider(id: number, side: Side, speed: number, watts: (t: number) => number, weightKg: number | null): Rider {
  const T = 1200;
  const t = Float64Array.from({ length: T + 1 }, (_, i) => i);
  const d = Float64Array.from(t, (x) => Math.min(10000, x * speed));
  const stream: Stream = {
    t, d, rawD: d, x: d, y: new Float64Array(T + 1), power: Float64Array.from(t, watts), hr: Float64Array.from(t, () => 150),
    cad: new Float64Array(T + 1), speed: Float64Array.from(t, () => speed), alt: new Float64Array(T + 1), climbed: new Float64Array(T + 1), work: new Float64Array(T + 1),
  };
  return {
    id, name: `R${id}`, fullName: `R${id}`, side, isViewer: false, gender: 'MALE', weightKg, heightCm: null, finishPos: null, finishTime: null, lineTime: null,
    dq: false, points: 0, critical: null, avgWatts: null, avgHr: null, racingScore: null, powerType: null, ftp: id === 1 ? 300 : null, profile: null, energy: null, stream,
  };
}

const race: RaceData = {
  eventId: 1, eventName: 'Test race', date: '2026-10-04T18:00:00Z', world: 'Watopia', routeName: 'Test route', laps: 1, distance: 10000,
  teams: { home: { id: 1, name: 'Home Team', tag: 'HOM', score: 0 }, away: { id: 2, name: 'Away Team', tag: 'AWY', score: 0 } },
  riders: [rider(1, 'home', 10, (t) => (t >= 200 && t < 210 ? 600 : 250), 70), rider(2, 'away', 10, () => 260, 80), rider(3, 'away', 5, () => 150, null)],
  course,
};

const attack: Action = { id: 'a1', rider: 1, type: 'attack', t0: 200, t1: 209, note: 'Surge from 2 of 2 · nobody followed', outcome: '+1.0 s on the group after 30 s', avgW: 600, npW: 600, peak5W: 600, usedKj: null };

describe('move export', () => {
  const md = moveMarkdown(race, [attack], { t1: 250, durS: 150, riders: [1, 2, 3], stepS: 1, ref: 1 });
  const rows = (name: string) => {
    const at = md.indexOf(`### ${name} `);
    const block = md.slice(at, md.indexOf('```\n', md.indexOf('```csv', at) + 6));
    return block.split('\n').filter((l) => /^\d+:\d\d,/.test(l));
  };

  it('covers the window up to where the replay is', () => {
    expect(moveWindow(250, 150)).toEqual([100, 250]);
    expect(moveWindow(60, 150)).toEqual([0, 60]);
    expect(md).toContain('# Race move: 1:40–4:10 (150 s)');
    expect(rows('R1')).toHaveLength(150);
    expect(rows('R1')[0].startsWith('1:41,')).toBe(true);
    expect(rows('R1').at(-1)!.startsWith('4:10,')).toBe(true);
  });

  it('lists each rider with weight and FTP, unknowns as —', () => {
    expect(md).toContain('| R1 (reference) | Home Team | 70.0 | 300 | — | — | DNF |');
    expect(md).toContain('| R3 | Away Team | — | — | — | — | DNF |');
    expect(md).toContain('### R2 (AWY, 80.0 kg)');
  });

  it('gives absolute power, the gradient where the rider is, and the gap to the reference', () => {
    // R1 at 2:05 (125 s) is at 1250 m, flat; at 3:25 (205 s) at 2050 m on the climb, attacking.
    expect(rows('R1').find((l) => l.startsWith('2:05,'))).toBe('2:05,1.25,0.0,250,36.0,150,,0,');
    expect(rows('R1').find((l) => l.startsWith('3:25,'))).toBe('3:25,2.05,5.0,600,36.0,150,,0,attack');
    // R3 rides at half the speed: 1025 m behind R1 at 3:25.
    expect(rows('R3').find((l) => l.startsWith('3:25,'))).toBe('3:25,1.02,0.0,150,18.0,150,,-1025,');
  });

  it('averages power over the step', () => {
    const md5 = moveMarkdown(race, [attack], { t1: 250, durS: 150, riders: [1], stepS: 5, ref: 1 });
    const r = md5.split('\n').filter((l) => /^\d+:\d\d,/.test(l));
    expect(r).toHaveLength(30);
    expect(r.find((l) => l.startsWith('3:25,'))!.split(',')[3]).toBe('600');
    expect(r.find((l) => l.startsWith('3:20,'))!.split(',')[3]).toBe('320'); // 4 s at 250, 1 s at 600
  });

  it('tells what the analysis saw and the road it covered', () => {
    expect(md).toContain('- 3:20–3:29 · R1 · Attack: Surge from 2 of 2 · nobody followed. Average 600 W, NP 600 W, best 5 s 600 W. +1.0 s on the group after 30 s.');
    expect(md).toContain('climbs: km 2.00–3.00 at 5.0 % average');
    expect(md).toMatch(/\n2\.00,0\.0,5\.0\n/);
    expect(md).toMatch(/\n1\.90,0\.0,0\.0\n/);
  });

  it('picks the rider followed and the riders in their group who did something', () => {
    // R1 and R2 ride together, R3 is far behind; only R1 has an action, R2 has none.
    expect(defaultMoveRiders(race, [attack], 2, 250, 150)).toEqual([2, 1]);
    expect(defaultMoveRiders(race, [attack], 1, 250, 150)).toEqual([1]);
    expect(defaultMoveRiders(race, [{ ...attack, rider: 3 }], 1, 250, 150)).toEqual([1]);
  });

  it('names the file after the teams and the window', () => {
    expect(moveFileName(race, 250, 150)).toBe('move-hom-awy-140-410.md');
  });
});

const root = new URL('../', import.meta.url);
const saved = existsSync(new URL('replay1.html', root));

describe.skipIf(!saved)('move export from a saved replay', () => {
  const profiles = readdirSync(root).filter((f) => /^rider\d.*\.html$/.test(f)).map((f) => parseProfile(readFileSync(new URL(f, root), 'utf8')));
  const p = parseReplay(readFileSync(new URL('replay1.html', root), 'utf8'));
  const r: RaceData = { ...p, riders: withEnergy(attachProfiles(p.riders, profiles, p.date), p.date) };
  const actions = buildActions(r, analyzeRace(r));

  it('exports a stretch with an action in it for its rider and group', () => {
    const a = actions.find((x) => x.type === 'attack') ?? actions[0];
    const t1 = a.t1 + 20;
    const ids = defaultMoveRiders(r, actions, a.rider, t1, 150);
    expect(ids[0]).toBe(a.rider);
    const md = moveMarkdown(r, actions, { t1, durS: 150, riders: ids, stepS: 1, ref: a.rider });
    expect(md).toContain(`${r.riders.find((x) => x.id === a.rider)!.name} · ${a.type === 'attack' ? 'Attack' : ''}`);
    for (const id of ids) expect(md).toContain(`### ${r.riders.find((x) => x.id === id)!.name} (`);
    const lines = md.split('\n').filter((l) => /^\d+:\d\d,/.test(l));
    for (const l of lines) {
      const c = l.split(',');
      expect(c).toHaveLength(9);
      expect(Number(c[3])).toBeGreaterThanOrEqual(0);
      expect(Math.abs(Number(c[2]))).toBeLessThan(25);
    }
  });
});
