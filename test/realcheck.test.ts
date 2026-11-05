import { describe, expect, it } from 'vitest';
import { stretches } from '../src/kernel/plan/course';
import type { Move } from '../src/kernel/plan/plan';
import { kindOf, realChecks } from '../src/kernel/plan/realcheck';

// 20 km: flat, a 6 % climb from 10 to 12 km, a 2 % drag from 14 to 16 km, flat to the line.
const sim = stretches([[10000, 0], [2000, 0.06], [2000, 0], [2000, 0.02], [4000, 0]]);
const attack = (fromM: number, until: { s: number } | { m: number }, rival = false): Move => ({ type: 'attack', riders: [1], fromM, intensity: { cp: 1.5 }, shape: 'steady', until, ...(rival ? { rival } : {}) });

describe('realcheck: the kind of a planned move', () => {
  it('a climb first, then a long move, then where it starts', () => {
    expect(kindOf(attack(10200, { m: 11800 }), sim)).toBe('climb');
    expect(kindOf(attack(5000, { s: 180 }), sim)).toBe('long');
    expect(kindOf(attack(1000, { s: 20 }), sim)).toBe('early');
    expect(kindOf(attack(6000, { s: 20 }), sim)).toBe('mid');
    expect(kindOf(attack(16000, { s: 20 }), sim)).toBe('late');
    expect(kindOf(attack(14100, { m: 15000 }), sim)).toBe('mid');
  });

  it('the plan\'s own attacks and its sprint, one check per kind', () => {
    expect(kindOf(attack(1000, { s: 20 }, true), sim)).toBeNull();
    expect(kindOf({ type: 'sprint', sprinter: 1, leadOut: [], launchM: 300 }, sim)).toBe('sprint');
    expect(kindOf({ type: 'orders', fromM: 0, orders: [] }, sim)).toBeNull();
    const c = realChecks({ side: 'home', moves: [attack(1000, { s: 20 }), attack(2000, { s: 15 }), attack(10200, { m: 11800 })] }, sim);
    expect(c.map((x) => [x.kind, x.verdict])).toEqual([['early', 'untested'], ['climb', 'yes']]);
  });
});
