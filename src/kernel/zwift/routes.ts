// zwift.com in one place, like ladder/routes.ts for the ladder site: the pages the bookmarklet can
// start on there and the API paths the viewer may ask it for. The viewer, the bookmarklet (filled
// in by scripts/bookmarklet-page.mjs), the dev server and the tests all read them from here.
// Plain TypeScript without imports, so Node can load it as it is.

/** The zwift.com origin the bookmarklet runs on; messages from anywhere else are ignored. */
export const ZWIFT_ORIGIN = 'https://www.zwift.com';

/** Zwift's API, which zwift.com's own pages call with the login they carry. */
export const ZWIFT_API = 'https://us-or-rly101.zwift.com';

/**
 * Pages the bookmarklet starts on, as it hands them over: an event (and the category picked on it)
 * or one rider's activity in an event. The bookmarklet drops zwift.com's locale prefix (/uk/…) and
 * any trailing tab number first.
 */
export const ZWIFT_START = /^\/(?:events\/view\/\d+(?:\/\d+)?|activity\/\d+)$/;

/** API paths the viewer may ask for; the bookmarklet checks the same list. */
export const ZWIFT_API_PATH = /^\/api\/(?:public\/events\/\d+|events\/subgroups\/entrants\/\d+\?participation=signed_up&limit=\d+&start=\d+&type=all|race-results\/entries\?event_subgroup_id=\d+&limit=\d+&start=\d+|activities\/\d+(?:\/file\/\d+)?|profiles\/\d+\/activities\?start=\d+&limit=\d+)$/;

/** The bookmarklet version from which it lets the viewer read riders' activity lists (their power history). */
export const ZWIFT_HISTORY_VERSION = 4;

/** The bookmarklet version from which it lets the viewer read who signed up for an event (scouting). */
export const ZWIFT_SCOUT_VERSION = 5;

/** API paths by what they return. */
export const zwiftPath = {
  /** An event with its categories; needs no login. */
  event: (eventId: number | string) => `/api/public/events/${eventId}`,
  /** One page of the riders signed up for a category; needs the login. */
  entrants: (subgroupId: number | string, start: number, limit = 100) => `/api/events/subgroups/entrants/${subgroupId}?participation=signed_up&limit=${limit}&start=${start}&type=all`,
  /** One page of a category's results. */
  results: (subgroupId: number | string, start: number, limit = 50) => `/api/race-results/entries?event_subgroup_id=${subgroupId}&limit=${limit}&start=${start}`,
  /** A rider's activity, with the link to its ride data. */
  activity: (activityId: number | string) => `/api/activities/${activityId}`,
  /** A rider's activities, newest first: the public ones, or all of them for riders who follow each other. */
  activities: (profileId: number | string, start: number, limit = 30) => `/api/profiles/${profileId}/activities?start=${start}&limit=${limit}`,
};

/** The start page as the bookmarklet hands it over, or null: /uk/events/view/1/2/1 → /events/view/1/2; tagged lists too (/events/tag/x/view/1). */
export function zwiftStart(pathname: string): string | null {
  const ev = /\/events\/(?:[^/]+\/)*?view\/(\d+)(?:\/(\d+))?/.exec(pathname);
  if (ev) return `/events/view/${ev[1]}${ev[2] ? `/${ev[2]}` : ''}`;
  const act = /\/activit(?:y|ies)\/(\d+)/.exec(pathname);
  return act ? `/activity/${act[1]}` : null;
}

/** Dev only: the file a saved API answer goes in (vite.config.ts), /api/activities/1/file/2 → activities_1_file_2.json. */
export function devZwiftFile(path: string): string {
  return path.replace(/^\/api\//, '').replace(/[^A-Za-z0-9]+/g, '_') + '.json';
}
