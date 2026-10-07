// Zwift's API responses as the viewer reads them: only the fields it uses, all optional where
// Zwift leaves them out. Seen on zwift.com's event and activity pages (us-or-rly101.zwift.com/api).

export interface ZSubgroup {
  id: number;
  /** "A" … "E". */
  subgroupLabel: string;
  routeId: number;
  laps: number;
  distanceInMeters?: number;
  eventSubgroupStart: string;
}

/** /api/public/events/<id> */
export interface ZEvent {
  id: number;
  name: string;
  eventStart: string;
  mapId?: number;
  routeId?: number;
  laps?: number;
  distanceInMeters?: number;
  eventSubgroups?: ZSubgroup[];
}

/** One rider in /api/race-results/entries: the same record the ladder keeps as originalPositions. */
export interface ZEntry {
  profileId: number;
  rank: number;
  eventSubgroupId?: number;
  lateJoin?: boolean;
  activityData?: {
    activityId?: string;
    durationInMilliseconds?: number;
    endDate?: string;
    segmentDistanceInMeters?: number;
  };
  criticalP?: { criticalP15Seconds: number; criticalP1Minute: number; criticalP5Minutes: number; criticalP20Minutes: number };
  sensorData?: { avgWatts?: number; powerType?: string; heartRateData?: { avgHeartRate?: number } };
  profileData?: { firstName?: string; lastName?: string; gender?: string; weightInGrams?: number; heightInCentimeters?: number };
  scoreHistory?: { newScore?: number };
}

export interface ZResults {
  entries?: ZEntry[];
}

/** /api/activities/<id> */
export interface ZActivity {
  id_str?: string;
  startDate?: string;
  /** Zwift spells it this way; eventSubgroupId just in case they fix it. */
  evenSubgroupId?: number;
  eventSubgroupId?: number;
  eventInfo?: { id?: number; eventId?: number };
  fitnessData?: { status?: string; fullDataUrl?: string; smallDataUrl?: string };
}

/** An activity in a rider's list (/api/profiles/<id>/activities). */
export interface ZListedActivity {
  id_str: string;
  sport?: string;
  name?: string;
  startDate?: string;
  movingTimeInMs?: number;
  avgWatts?: number;
  privateActivity?: boolean;
}

/** The activity's ride data (fitnessData.fullDataUrl): one sample a second, like the ladder's. */
export interface ZRideData {
  timeInSec: number[];
  distanceInCm: number[];
  latlng: [number, number][];
  powerInWatts: number[];
  heartRate: number[];
  cadencePerMin: number[];
  speedInCmPerSec: number[];
  altitudeInCm: number[];
}

/**
 * One rider signed up for a category (/api/events/subgroups/entrants/<id>): their Zwift profile.
 * Only the fields the viewer reads; weight and FTP are left out by riders who hide them.
 */
export interface ZEntrant {
  id: number;
  firstName?: string;
  lastName?: string;
  male?: boolean;
  countryAlpha3?: string;
  playerType?: string;
  /** g. */
  weight?: number;
  /** mm. */
  height?: number;
  ftp?: number;
  age?: number;
  privacy?: { displayWeight?: boolean };
  competitionMetrics?: { racingScore?: number; category?: string; categoryWomen?: string };
  eventCategory?: string;
}
