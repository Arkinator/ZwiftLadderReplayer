import type { RaceData, Rider, Side } from '../../kernel/model/types';

export const TEAM_COLOR: Record<Side, string> = { home: '#FC6719', away: '#3FD7FF' };

/** Zwift's category colours (A red, B green, C blue, D yellow, E purple), toned to the replay's. */
export const CATEGORY_COLOR: Record<string, string> = { A: '#FF5A4E', B: '#4ADE80', C: '#3FD7FF', D: '#F2C230', E: '#B79CFF' };
const OTHER_CATEGORY = '#C8D3E0';

/** A rider's colour in a race: their team's in a ladder race, their category's in an open one. */
export type ColorOf = (r: Rider) => string;

export function colorOf(race: RaceData): ColorOf {
  return race.categories ? (r) => CATEGORY_COLOR[r.category ?? ''] ?? OTHER_CATEGORY : (r) => TEAM_COLOR[r.side];
}

/** What a rider's colour stands for, short: the team tag or the category. */
export function tagOf(race: RaceData, r: Rider): string {
  return race.categories ? (r.category ?? '') : race.teams[r.side].tag;
}

/**
 * How a rider rode, as the replay shows it: leading a group (the tracking card, the timeline's
 * hatched stretches), on a wheel, alone, and in a group in the wind without leading it (the
 * analysis's "front" otherwise).
 */
export const RIDING_COLOR = { leading: '#7DD3FC', sheltered: '#4ADE80', solo: '#B79CFF', wind: '#F2B630', behind: '#8EA0BA' } as const;

/** What the riding shares mean, for the (i). */
export const RIDING_INFO = 'How they rode, as a share of racing time averaged over the scouted races. Leading: first in a group of two or more. On a wheel: in a group with a rider ahead within 6 m. Solo: alone, nobody within 2 s. In the wind: in a group, but neither first nor on a wheel (beside a rider, or with a gap to the one ahead). The thin bar under it is where they were: the share of the race distance ridden behind the front group after losing it for good (with a chase group or alone), averaged over races, 0 where they stayed with it.';
