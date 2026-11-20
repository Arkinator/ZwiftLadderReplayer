import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { computeFrame, raceDuration } from '../src/kernel/model/frame';
import type { RaceData } from '../src/kernel/model/types';
import { cleanName, parseReplay, ReplayParseError, teamTag } from '../src/kernel/ladder/replay';
import { unpackShare } from '../src/kernel/share/gist';

// Saved replay pages hold other riders' personal data, so they stay out of git; skip without them.
function fixture(name: string): RaceData | null {
  const url = new URL(`../${name}`, import.meta.url);
  return existsSync(url) ? parseReplay(readFileSync(url, 'utf8')) : null;
}

/** Checks every race must pass, whatever the route's quirks. */
function commonChecks(race: RaceData) {
  it('builds a course matching the stated race distance', () => {
    expect(Math.abs(race.course.total - race.distance) / race.distance).toBeLessThan(0.025);
    expect(race.course.lapStarts).toHaveLength(race.laps);
  });

  it('map-matches every stream onto the course monotonically', () => {
    for (const r of race.riders) {
      const s = r.stream;
      if (!s) continue;
      for (let i = 1; i < s.d.length; i++) {
        const step = s.d[i] - s.d[i - 1];
        expect(step, `${r.name} at ${i}s`).toBeGreaterThanOrEqual(0);
        expect(step, `${r.name} at ${i}s`).toBeLessThan(30);
      }
    }
  });

  it('puts every finisher on the line a fixed time before their official time', () => {
    // The official clock runs a constant 25–41 s late per race; by position, every finisher must
    // reach the line that same offset earlier, give or take GPS noise.
    const lags = race.riders.filter((r) => r.stream && r.finishTime !== null).map((r) => r.finishTime! - r.lineTime!);
    expect(lags.length).toBeGreaterThan(0);
    for (const lag of lags) expect(lag).toBeGreaterThanOrEqual(0);
    expect(Math.max(...lags) - Math.min(...lags)).toBeLessThan(3);
  });

  it('ends on the official score and order', () => {
    const f = computeFrame(race, raceDuration(race));
    expect(f.score).toEqual({ home: race.teams.home.score, away: race.teams.away.score });
    const order = f.rows.map((r) => r.rider.finishPos).filter((p) => p !== null);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
}

const race1 = fixture('replay1.html');
describe.skipIf(!race1)('replay1.html (Rolling Highlands: lead-in, finish on the lap line)', () => {
  const race = race1!;
  commonChecks(race);

  it('reads event, teams and official result', () => {
    expect(race.routeName).toBe('Rolling Highlands');
    expect(race.laps).toBe(2);
    expect(race.teams.home).toMatchObject({ name: 'SRT Surfers', tag: 'SRT', score: 21 });
    expect(race.teams.away).toMatchObject({ name: 'ATGNI Alloy', tag: 'ATGNI', score: 28 });
  });

  it('reads all 8 riders, 7 with streams, the DNF without', () => {
    expect(race.riders).toHaveLength(8);
    expect(race.riders.filter((r) => r.stream)).toHaveLength(7);
    const dnf = race.riders.find((r) => !r.stream)!;
    expect(dnf.finishPos).toBeNull();
    const viewer = race.riders.filter((r) => r.isViewer);
    expect(viewer).toHaveLength(1);
    expect(viewer[0].name).toMatch(/\S/);
    expect(viewer[0].weightKg).toBeGreaterThan(30);
  });

  it('finds the lap line after the lead-in', () => {
    expect(race.course.lapStarts[0]).toBeGreaterThan(5000);
  });
});

const race3 = fixture('replay3.html');
describe.skipIf(!race3)('replay3.html (Glasgow Crit: starts on the line, finishes past it)', () => {
  const race = race3!;
  commonChecks(race);

  it('takes the team tag from rider names', () => {
    expect(race.teams.away).toMatchObject({ name: 'Team Not Pogi Flanders', tag: 'TNP' });
  });

  it('starts the first lap at the start', () => {
    expect(race.course.lapStarts[0]).toBeLessThan(100);
  });
});

const raceOld = fixture('replayOld1.html');
describe.skipIf(!raceOld)('replayOld1.html (older page format, 1 lap, a DQ)', () => {
  const race = raceOld!;
  commonChecks(race);

  it('marks the DQ: no place, no points', () => {
    const dq = race.riders.filter((r) => r.dq);
    expect(dq).toHaveLength(1);
    expect(dq[0]).toMatchObject({ finishPos: null, points: 0 });
    expect(dq[0].finishTime).toBeGreaterThan(0);
  });

  it('reads rider data from zResult.eventResults when originalPositions is a list', () => {
    expect(race.riders.every((r) => r.weightKg !== null && r.weightKg > 0)).toBe(true);
  });
});

const shortUrl = new URL('../replay-gist-191504.zra', import.meta.url);
const raceShort = existsSync(shortUrl) ? parseReplay((await unpackShare(readFileSync(shortUrl, 'utf8'))).replay) : null;

describe.skipIf(!raceShort)('replay-gist-191504.zra (stated 20 km, the line ~40 m before: finishers stop short of 20 km)', () => {
  const race = raceShort!;

  it('puts the line where Zwift timed it: every finisher crosses it, gaps as Zwift gives them', () => {
    expect(race.course.total).toBeLessThan(race.distance - 20);
    const fin = race.riders.filter((r) => r.finishTime !== null);
    for (const r of fin) expect(r.stream!.d[r.stream!.d.length - 1]).toBeGreaterThanOrEqual(race.course.total - 1);
    for (const r of fin) expect(Math.abs(r.lineTime! - fin[0].lineTime! - (r.finishTime! - fin[0].finishTime!))).toBeLessThan(1.5);
  });

  it('shows finishers on the line, not wherever they stopped', () => {
    const f = computeFrame(race, raceDuration(race));
    const end = [race.course.x[race.course.x.length - 1], race.course.y[race.course.y.length - 1]];
    for (const r of f.rows.filter((x) => x.state === 'finished')) expect(Math.hypot(r.x - end[0], r.y - end[1])).toBeLessThan(8);
  });
});

describe.skipIf(!race1)('parseReplay robustness', () => {
  const viewer = race1?.riders.find((r) => r.isViewer);
  it('survives non-list values in originalPositions ("list is not iterable")', () => {
    const html = readFileSync(new URL('../replay1.html', import.meta.url), 'utf8').replace('"originalPositions":{"E":', '"originalPositions":{"X":null,"Y":{"a":1},"E":');
    const race = parseReplay(html);
    expect(race.riders.find((r) => r.id === viewer!.id)?.weightKg).toBe(viewer!.weightKg);
  });

  it('falls back to zResult.eventResults for rider data', () => {
    const html = readFileSync(new URL('../replay1.html', import.meta.url), 'utf8').replace('"originalPositions":{"E":', '"originalPositions":{"E":[],"was":');
    expect(parseReplay(html).riders.find((r) => r.id === viewer!.id)?.weightKg).toBe(viewer!.weightKg);
  });
});

describe('parseReplay', () => {
  it('rejects pages without replay data', () => {
    expect(() => parseReplay('<html><body>profile</body></html>')).toThrow(ReplayParseError);
  });
});

describe('cleanName', () => {
  it('strips bracketed team tags', () => {
    expect(cleanName('J Rider [SRT]')).toBe('J Rider');
    expect(cleanName('Kim Example (Some Tri/SRT)')).toBe('Kim Example (Some Tri/SRT)');
    expect(cleanName('[ATGNI]')).toBe('[ATGNI]');
  });
});

describe('teamTag', () => {
  it('prefers the tag most riders carry', () => {
    expect(teamTag('Team Not Pogi Flanders', ['Ann (TNP)', 'Ben (TNP)', 'Cy (FWP/HERD)', 'Dan'])).toBe('TNP');
    expect(teamTag('SRT Surfers', ['E [SRT]', 'Fay (Some Tri/SRT)', 'Gus (SRT)'])).toBe('SRT');
  });
  it('falls back to the team name', () => {
    expect(teamTag('SRT Surfers')).toBe('SRT');
    expect(teamTag('Team Not Pogi Flanders')).toBe('TNPF');
  });
});

const pastUrl = new URL('../replay-gist-f80ac9.zra', import.meta.url);
const racePast = existsSync(pastUrl) ? parseReplay((await unpackShare(readFileSync(pastUrl, 'utf8'))).replay) : null;

describe.skipIf(!racePast)('replay-gist-f80ac9.zra (stated 19,939 m, the line ~110 m before: finishers roll on past the stated length)', () => {
  const race = racePast!;

  it('puts the line where Zwift timed it, though everyone rolls past the stated length', () => {
    expect(race.course.total).toBeGreaterThan(19800);
    expect(race.course.total).toBeLessThan(19860);
    // One clock: Zwift's finish times agree with the crossings to ~0.5 s on average (single riders' clocks are TASK-92's).
    const o = race.riders.filter((r) => r.finishTime !== null).map((r) => r.finishTime! - r.lineTime!).sort((a, b) => a - b);
    const med = o[o.length >> 1];
    expect(o.reduce((s, x) => s + Math.abs(x - med), 0) / o.length).toBeLessThan(0.7);
  });

  it("puts a rider whose data runs late part of the way back on the race's clock", () => {
    // Florian Peters' finish time says his data runs ~1.4 s late: shifted 0.55 of it, at most 0.8 s (TASK-92).
    const o = race.riders.filter((r) => r.finishTime !== null).map((r) => r.finishTime! - r.lineTime!).sort((a, b) => a - b);
    const florian = race.riders.find((r) => r.id === 4404849)!;
    expect(florian.finishTime! - florian.lineTime! - o[o.length >> 1]).toBeGreaterThan(-1);
    expect(florian.stream!.t[0]).toBeLessThan(-0.5);
  });
});
