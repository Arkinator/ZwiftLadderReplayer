import { describe, expect, it } from 'vitest';
import { draftNet, draftShare } from '../src/kernel/model/draft';
import { eraNote, physicsEra } from '../src/kernel/model/era';

describe("Zwift's physics eras", () => {
  it('reads the era from the race date, cutting over on 24 Nov and 1 Dec 2025', () => {
    expect(physicsEra('2025-11-23T19:00:00Z')).toBe('old');
    expect(physicsEra('2025-11-24T06:00:00Z')).toBe('transition');
    expect(physicsEra('2025-11-30T22:00:00Z')).toBe('transition');
    expect(physicsEra('2025-12-01T18:00:00Z')).toBe('current');
    expect(physicsEra(null)).toBe('current');
    expect(eraNote('current')).toBeNull();
    expect(eraNote('old')).toMatch(/before/);
  });

  it('keeps the part of the draft that shows in the speed, more of it climbing', () => {
    expect(draftNet('current', 0)).toBeCloseTo(0.47);
    expect(draftNet('current', 6)).toBeGreaterThan(draftNet('current', 0));
    expect(draftNet('current', -5)).toBeLessThan(draftNet('current', 0));
    // In between, in proportion.
    const mid = draftNet('current', 1.85);
    expect(mid).toBeGreaterThan(draftNet('current', 1.2));
    expect(mid).toBeLessThan(draftNet('current', 2.5));
  });

  it("is Zwift's shape: more riders ahead, closer and straighter behind, more draft", () => {
    expect(draftShare(3, 3, 0)).toBeGreaterThan(draftShare(1, 3, 0));
    expect(draftShare(1, 10, 0)).toBeLessThan(draftShare(1, 5, 0));
    expect(draftShare(1, 3, 2)).toBeLessThan(draftShare(1, 3, 0));
    expect(draftShare(0, 3, 0)).toBe(0);
  });
});
