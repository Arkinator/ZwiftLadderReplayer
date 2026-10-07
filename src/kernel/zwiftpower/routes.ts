// zwiftpower.com in one place, like ladder/routes.ts: what the viewer may ask a ZwiftPower tab for.
// The viewer, the bookmarklet (filled in by scripts/bookmarklet-page.mjs) and the tests read it.
// Plain TypeScript without imports, so Node can load it as it is.

/** The ZwiftPower origin the bookmarklet runs on; messages from anywhere else are ignored. */
export const ZP_ORIGIN = 'https://zwiftpower.com';

/**
 * Paths the viewer may ask for: a rider's power profile, their results (every race), their rivals
 * (wins and losses against the riders they meet most), and their profile page (ranking, category).
 */
export const ZP_PATH = /^\/(?:api3\.php\?do=critical_power_profile&zwift_id=\d+&zwift_event_id=&type=watts|cache3\/profile\/\d+_all\.json|api3\.php\?do=profile_rider_compare&zwift_id=\d+|profile\.php\?z=\d+)$/;

/** ZwiftPower pages the bookmarklet starts on, as it hands them over: a rider's profile (their rider page), a race (its replay). */
export const ZP_START = /^\/(?:profile\.php\?z=\d+|events\.php\?zid=\d+)$/;

export const zpPath = {
  /** A rider's best power by duration over the last 30 and 90 days, with the race each came from. */
  powerProfile: (zwiftId: number) => `/api3.php?do=critical_power_profile&zwift_id=${zwiftId}&zwift_event_id=&type=watts`,
  /** Every race of a rider, newest first. */
  results: (zwiftId: number) => `/cache3/profile/${zwiftId}_all.json`,
  /** Wins and losses against the riders they meet most. */
  rivals: (zwiftId: number) => `/api3.php?do=profile_rider_compare&zwift_id=${zwiftId}`,
  /** The profile page: ranking, category, racing score, zFTP, weight. */
  profile: (zwiftId: number) => `/profile.php?z=${zwiftId}`,
  /** The event's page, to open for the bookmarklet. */
  event: (eventId: number) => `${ZP_ORIGIN}/events.php?zid=${eventId}`,
};
