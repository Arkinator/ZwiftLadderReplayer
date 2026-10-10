import type { Lineup, LineupRider } from '../model/lineup';
import type { Side } from '../model/types';

// A fixture shared early, when little of the line-ups was known, and the fixture as it is now: who
// has signed up since, who has dropped out, and the report brought up to date.

export interface LineupChange {
  /** Signed up now, not when shared. */
  joined: LineupRider[];
  /** Signed up when shared, not any more. */
  left: LineupRider[];
  /** Signed up both times, but now marked as not racing, or racing again. */
  flipped: LineupRider[];
}

const signedUp = (l: Lineup) => new Map(l.riders.filter((r) => !r.guess).map((r) => [r.id, r]));

export function lineupChange(before: Lineup, now: Lineup): LineupChange {
  const was = signedUp(before), is = signedUp(now);
  return {
    joined: [...is.values()].filter((r) => !was.has(r.id)),
    left: [...was.values()].filter((r) => !is.has(r.id)),
    flipped: [...is.values()].filter((r) => was.has(r.id) && was.get(r.id)!.notRacing !== r.notRacing),
  };
}

export const changed = (c: LineupChange) => c.joined.length + c.left.length + c.flipped.length > 0;

/**
 * The line-up to share again: the fixture as it is now, then everyone else the report had, as
 * roster guesses (those who dropped out among them), so no rider it looked at goes missing.
 */
export function updatedLineup(before: Lineup, now: Lineup): Lineup {
  const ids = new Set(now.riders.map((r) => r.id));
  const rest = before.riders
    .filter((r) => !ids.has(r.id))
    .map((r): LineupRider => (r.guess ? r : { ...r, notRacing: false, guess: { teamId: before.team?.id ?? 0 } }));
  return { ...now, riders: [...now.riders, ...rest] };
}

/** Riders to look at again: those the report had, and who signed up since on a side it looked at. */
export function ridersToUpdate(before: { lineup: Lineup; scouted: number[] }, change: LineupChange): number[] {
  const sideOf = new Map(before.lineup.riders.map((r) => [r.id, r.side]));
  const sides = new Set(before.scouted.map((id) => sideOf.get(id)).filter((s): s is Side => !!s));
  const joined = change.joined.filter((r) => sides.has(r.side)).map((r) => r.id);
  return [...new Set([...before.scouted, ...joined])];
}
