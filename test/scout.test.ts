import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseProfile } from '../src/kernel/ladder/profile';
import { aggregate, isSmall, SMALL_SAMPLE } from '../src/kernel/scout/aggregate';
import { analyseReplay, digestRace, PRESSURE, type RaceDigest } from '../src/kernel/scout/digest';
import { PAGE_PATH, START_PATH } from '../src/kernel/ladder/routes';
import { replayTtl, TTL } from '../src/kernel/pages/pages';
import { gaussian, initiativeSentence, phases, teamHeat, type MoveKind } from '../src/kernel/scout/heat';
import { CURVE_BINS } from '../src/kernel/scout/digest';
import { pairingMarkdown, scoutMarkdown } from '../src/kernel/scout/export';
import type { Lineup } from '../src/kernel/model/lineup';

// Saved pages hold personal data, so they stay out of git; skip without them.
const root = new URL('../', import.meta.url);
const REPLAYS = ['replay1.html', 'replay3.html', 'replayOld1.html'].filter((f) => existsSync(new URL(f, root)));
const PROFILES = existsSync(root) ? readdirSync(root).filter((f) => /^rider.+\.html$/.test(f)) : [];

describe.skipIf(REPLAYS.length < 2)('scouting digests from saved replays', () => {
  const profiles = PROFILES.map((f) => parseProfile(readFileSync(new URL(f, root), 'utf8')));
  const digests: RaceDigest[] = [];
  const everyone = new Set<number>();
  for (const f of REPLAYS) {
    const { race, analysis } = analyseReplay(readFileSync(new URL(f, root), 'utf8'), profiles);
    const ids = race.riders.map((r) => r.id);
    ids.forEach((id) => everyone.add(id));
    digests.push(...digestRace(race, analysis, ids));
  }

  it('digests every rider with data, once per race', () => {
    const keys = digests.map((d) => `${d.eventId}:${d.rider}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(digests.length).toBeGreaterThan(10);
  });

  it('keeps marks inside the race', () => {
    for (const d of digests) {
      for (const m of [...d.attacks, ...d.follows, ...d.closes]) {
        expect(m.frac).toBeGreaterThanOrEqual(0);
        expect(m.frac).toBeLessThanOrEqual(1);
        expect(m.t).toBeGreaterThanOrEqual(0);
      }
      if (d.dropped) expect(d.finishPos).not.toBe(1);
      for (const pct of [d.leadingPct, d.shelteredPct, d.soloPct]) {
        expect(pct).toBeGreaterThanOrEqual(0);
        expect(pct).toBeLessThanOrEqual(100);
      }
      expect(d.oppAttacksFollowed).toBeLessThanOrEqual(d.oppAttacksSeen);
      expect(['W', 'L', 'D']).toContain(d.result);
    }
  });

  it('splits work and finds pressure spells', () => {
    for (const d of digests) {
      if (d.anaerobicPct !== null) {
        expect(d.anaerobicPct).toBeGreaterThanOrEqual(0);
        expect(d.anaerobicPct).toBeLessThan(60);
      }
      expect(d.smoothPct).toBeGreaterThan(30);
      expect(d.smoothPct).toBeLessThanOrEqual(100);
      for (const p of d.pressure) {
        expect(p.durS).toBeGreaterThanOrEqual(PRESSURE.minS);
        expect(p.smoothPct).toBeGreaterThan(0);
        expect(p.smoothPct).toBeLessThanOrEqual(100);
      }
      // Spells don't overlap.
      for (let k = 1; k < d.pressure.length; k++) expect(d.pressure[k].t).toBeGreaterThan(d.pressure[k - 1].t + d.pressure[k - 1].durS - 1);
    }
    expect(digests.some((d) => d.pressure.length)).toBe(true);
    expect(digests.some((d) => d.anaerobicPct !== null && d.anaerobicPct > 0)).toBe(true);
  });

  it('weights pressure smoothness by spell, not by time', () => {
    const d = digests.find((x) => x.pressure.length >= 2)!;
    const s = aggregate(d.rider, digests);
    const spells = s.races.flatMap((r) => r.pressure);
    expect(s.energy.pressureSmoothPct.n).toBe(spells.length);
    expect(s.energy.pressureSmoothPct.value).toBeCloseTo(spells.reduce((a, p) => a + p.smoothPct, 0) / spells.length, 6);
  });

  it('finds attacks, follows and sprints across the races', () => {
    expect(digests.some((d) => d.attacks.length)).toBe(true);
    expect(digests.some((d) => d.follows.length)).toBe(true);
    expect(digests.some((d) => d.sprint?.forWin)).toBe(true);
    // The race winner wins the sprint for the win, if there was one.
    for (const d of digests) if (d.finishPos === 1 && d.sprint) expect(d.sprint.place).toBe(1);
  });

  it('combines a rider seen in several races', () => {
    const counts = new Map<number, number>();
    for (const d of digests) counts.set(d.rider, (counts.get(d.rider) ?? 0) + 1);
    const [id, n] = [...counts].sort((a, b) => b[1] - a[1])[0];
    expect(n).toBeGreaterThanOrEqual(2);
    const s = aggregate(id, digests);
    expect(s.races.length).toBe(n);
    expect(s.record.w + s.record.l + s.record.d).toBe(n);
    expect(s.attacks.perRace.n).toBe(n);
    expect(s.attacks.total).toBe(s.races.reduce((k, r) => k + r.attacks.length, 0));
    expect(s.attacks.where.reduce((a, b) => a + b, 0)).toBe(s.attacks.total);
    // Newest first.
    for (let k = 1; k < s.races.length; k++) expect(s.races[k - 1].date >= s.races[k].date).toBe(true);
    expect(isSmall(s.attacks.perRace)).toBe(n < SMALL_SAMPLE);
  });

  it('builds the team heat and curves along the race', () => {
    for (const d of digests) {
      expect(d.curve.hr).toHaveLength(CURVE_BINS);
      expect(d.curve.wbalPct).toHaveLength(CURVE_BINS);
    }
    const h = teamHeat(digests);
    expect(h.n).toBe(digests.length);
    const moves = digests.reduce((n, d) => n + d.attacks.length + d.follows.length + d.closes.length + (d.sprint?.toLineM != null ? 1 : 0), 0);
    const counted = (['attack', 'follow', 'close', 'sprint'] as const).reduce((n, k) => n + h.counts[k].reduce((a, b) => a + b, 0), 0);
    expect(counted).toBe(moves);
    expect(Math.max(...h.heat)).toBeGreaterThan(0);
    const hr = h.hr.mean.filter((v): v is number => v !== null), wb = h.wbal.mean.filter((v): v is number => v !== null);
    // Acting and reacting add up to all moves; the riders' range holds the mean.
    h.heat.forEach((v, k) => expect(v).toBeCloseTo(h.act[k] + h.react[k], 9));
    for (const b of [h.hr, h.wbal]) b.mean.forEach((m, k) => {
      if (m === null || b.lo[k] === null) return;
      expect(b.lo[k]!).toBeLessThanOrEqual(b.hi[k]!);
    });
    expect(h.riders).toBe(new Set(digests.map((d) => d.rider)).size);
    expect(hr.length).toBeGreaterThan(CURVE_BINS * 0.8);
    // HR relative to each race's average: around 100, some stretches above and some below.
    expect(Math.min(...hr)).toBeLessThan(100);
    expect(Math.max(...hr)).toBeGreaterThan(100);
    expect(Math.min(...hr)).toBeGreaterThan(50);
    expect(Math.max(...hr)).toBeLessThan(150);
    expect(wb.length).toBeGreaterThan(CURVE_BINS * 0.8);
    expect(Math.min(...wb)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...wb)).toBeLessThanOrEqual(100);
    // W′ starts nearly full and is lower at the finish than at the start.
    expect(wb[0]).toBeGreaterThan(80);
    expect(wb[wb.length - 1]).toBeLessThan(wb[0]);
  });

  it('finds the phases of the race and says where the team acts or reacts', () => {
    const zeros = () => new Array<number>(CURVE_BINS).fill(0);
    const counts: Record<MoveKind, number[]> = { attack: zeros(), follow: zeros(), close: zeros(), sprint: zeros(), hold: zeros(), chase: zeros() };
    // Attacks around 20 %, follows around 50 %, sprints at the line; nothing in between.
    counts.attack[10] = 4; counts.attack[11] = 2; counts.follow[11] = 1;
    counts.follow[25] = 4; counts.close[26] = 2; counts.hold[25] = 1;
    counts.sprint[49] = 6;
    const heat = gaussian(zeros().map((_, k) => counts.attack[k] + counts.follow[k] + counts.close[k] + counts.hold[k] + counts.sprint[k]), 1.5);
    const ps = phases(heat, counts);
    const busy = ps.filter((p) => !p.quiet);
    expect(busy.map((p) => p.where)).toEqual(['early', 'middle', 'finale']);
    expect(busy.map((p) => [p.acts, p.reacts])).toEqual([[6, 1], [0, 7], [6, 0]]);
    expect(ps.some((p) => p.quiet)).toBe(true);
    // Phases don't overlap and run in order.
    for (let k = 1; k < ps.length; k++) expect(ps[k].from).toBeGreaterThanOrEqual(ps[k - 1].to);
    expect(initiativeSentence('Otter Velo', ps)).toBe('Otter Velo takes the initiative early and in the finale, but reacts in the middle.');
    expect(initiativeSentence('Otter Velo', [])).toMatch(/hardly any moves/);
  });

  it('gives an empty profile for a rider with no races', () => {
    const s = aggregate(-1, digests);
    expect(s.races).toEqual([]);
    expect(s.attacks.perRace.value).toBeNull();
    expect(isSmall(s.attacks.perRace)).toBe(false);
  });

  it('exports the page as Markdown without ids or emails', () => {
    const team = digests[0].team;
    const ids = [...new Set(digests.filter((d) => d.team === team).map((d) => d.rider))];
    const blank = { wkg: {}, w: {} };
    const lineup: Lineup = {
      kind: 'fixture', id: 1, teams: { home: { name: team }, away: { name: digests[0].opponent } },
      route: 'Test route', world: 'Watopia', date: '2099-01-01', distanceM: 30000,
      riders: ids.map((id) => ({ id, name: `Rider ${id % 1000}`, side: 'home' as const, notRacing: false, racesPlayed: null, bests: { d30: blank, d90: blank, all: blank } })),
    };
    const md = scoutMarkdown({
      lineup, sections: [{ side: 'home', riders: ids }],
      scouts: new Map(ids.map((id) => [id, aggregate(id, digests)])),
      profiles: new Map(profiles.map((p) => [p.id, p])), turnouts: null, digests,
      settings: { perRider: 5, days: 90 }, now: new Date('2099-01-01'),
    });
    expect(md).toContain(`# Opponent scouting: ${team} vs`);
    expect(md).toContain('### Initiative');
    expect(md.match(/^### (?!How|Initiative|Team summary|Likely)/gm)?.length).toBe(ids.length);
    for (const id of ids) expect(md).not.toContain(String(id));
    expect(md).not.toMatch(/@|email/i);
    // Every table row has as many cells as its header.
    for (const table of md.split(/\n\n/).filter((b) => b.startsWith('|'))) {
      const rows = table.trimEnd().split('\n');
      const cells = (r: string) => r.split('|').length;
      for (const r of rows) expect(cells(r), JSON.stringify(r)).toBe(cells(rows[0]));
    }
  });

  it('exports a pairing for an AI chat, from the side of the team the reader rides for', () => {
    const team = digests[0].team;
    const home = [...new Set(digests.filter((d) => d.team === team).map((d) => d.rider))];
    const away = [...new Set(digests.filter((d) => d.team !== team).map((d) => d.rider))];
    const blank = { wkg: {}, w: {} };
    const r = (id: number, side: 'home' | 'away') => ({ id, name: `Rider ${id % 1000}`, side, notRacing: false, racesPlayed: null, bests: { d30: blank, d90: blank, all: blank } });
    const lineup: Lineup = {
      kind: 'fixture', id: 1, teams: { home: { name: team }, away: { name: 'The Others' } },
      route: 'Test route', world: 'Watopia', date: '2099-01-01', distanceM: 30000,
      riders: [...home.map((id) => r(id, 'home')), ...away.map((id) => r(id, 'away'))],
    };
    const md = pairingMarkdown({
      lineup, riders: [{ id: home[0], team: home }, { id: away[0], team: away }], mine: 'away',
      scouts: new Map([...home, ...away].map((id) => [id, aggregate(id, digests)])),
      profiles: new Map(), digests, settings: { perRider: 5, days: 90 }, now: new Date('2099-01-01'),
    });
    expect(md).toContain(`# Head-to-head pairing: Rider ${home[0] % 1000} (${team}) vs Rider ${away[0] % 1000} (The Others)`);
    expect(md).toContain(`I race for The Others. Work out how Rider ${away[0] % 1000} beats Rider ${home[0] % 1000}`);
    expect(md.match(/^## /gm)?.length).toBe(3); // the task and the two riders
    expect(md).toContain(`### ${team}: initiative`);
    for (const id of [home[0], away[0]]) expect(md).not.toContain(String(id));
  });
});

describe('replayTtl', () => {
  it('keeps old races for good and recent ones for an hour', () => {
    expect(replayTtl('"date":"2020-01-01T19:00:00.000Z"')).toBe(TTL.replay);
    expect(replayTtl(`"date":"${new Date().toISOString()}"`)).toBe(TTL.freshReplay);
    expect(replayTtl('no date')).toBe(TTL.freshReplay);
  });
});

describe('ladder page paths', () => {
  it('allows replays, profiles, fixtures and team pages by name or id', () => {
    for (const p of ['/profile/123', '/flybyfitfiles/5719825', '/fixture/17117', '/teamView/SRT%20Surfers', '/teamView/SZ%20M%C3%A5ne', '/teamView/435']) expect(PAGE_PATH.test(p)).toBe(true);
    // A ladder profile starts the rider page.
    for (const p of ['/fixture/17117', '/teamView/SRT%20Surfers', '/profile/123']) expect(START_PATH.test(p)).toBe(true);
  });

  it('allows nothing else', () => {
    for (const p of ['/logout', '/teamView/a/b', '/teamView/', '/teamView/x?y=1', '/profile/abc', '/editself', '/teamView/a b', 'https://evil.example/profile/1']) {
      expect(PAGE_PATH.test(p)).toBe(false);
    }
  });
});

describe('gaussian', () => {
  it('spreads a spike symmetrically and leaves flat input flat', () => {
    const spike = gaussian([0, 0, 0, 0, 10, 0, 0, 0, 0], 1);
    expect(spike[3]).toBeCloseTo(spike[5], 9);
    expect(spike[4]).toBeGreaterThan(spike[3]);
    expect(gaussian([2, 2, 2, 2], 1.5).every((v) => Math.abs(v - 2) < 1e-9)).toBe(true);
  });
});
