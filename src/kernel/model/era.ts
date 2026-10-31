// Zwift's physics eras. Game 1.102 (the drafting update announced 2025-11-24) made the draft
// slope-aware; riders updated over the following week. Replays carry their era from the race date,
// so a race from before it is ridden with the draft of its time. Live races are all current.

export type Era = 'old' | 'transition' | 'current';

/** First day of the transition week, and of the current era (ISO dates). */
export const TRANSITION_FROM = '2025-11-24';
export const CURRENT_FROM = '2025-12-01';

/** The era of a race date (ISO); without a date, the current one. */
export function physicsEra(date: string | null | undefined): Era {
  const d = (date ?? '').slice(0, 10);
  if (!d || d >= CURRENT_FROM) return 'current';
  return d >= TRANSITION_FROM ? 'transition' : 'old';
}

/** How a replay's era reads, for the races that aren't current; null for current ones. */
export function eraNote(era: Era): string | null {
  return era === 'old'
    ? "Raced before Zwift's drafting update of 24 Nov 2025: ridden with the draft as replays of that time show it."
    : era === 'transition'
      ? "Raced in the week of Zwift's drafting update (24–30 Nov 2025), when riders were on both versions: ridden with a draft between the two."
      : null;
}
