// Normalized race data. Everything the viewer renders comes from here, whatever the source
// (a ladder replay page, or a race from zwift.com written as one).

import type { Energy } from './wbal';

export type Side = 'home' | 'away';

/** Best power by duration in seconds: W/kg and watts. */
export interface Bests {
  wkg: Record<number, number>;
  w: Record<number, number>;
}

export interface Team {
  id: number;
  name: string;
  /** Short tag for tight spots, e.g. "SRT". */
  tag: string;
  /** Official final score. */
  score: number;
}

export interface CriticalPower {
  p15s: number;
  p1m: number;
  p5m: number;
  p20m: number;
}

/** Per-second samples, all arrays the same length. SI units. */
export interface Stream {
  t: Float64Array; // s since race start
  /** Distance along the course in m, map-matched onto the route and non-decreasing. */
  d: Float64Array;
  /** Raw distance from Zwift in m; drifts between riders with lane changes. */
  rawD: Float64Array;
  x: Float64Array; // local map coords in m (east)
  y: Float64Array; // local map coords in m (south, SVG orientation)
  power: Float64Array; // W
  hr: Float64Array; // bpm
  cad: Float64Array; // rpm
  speed: Float64Array; // m/s
  alt: Float64Array; // m
  /** Cumulative elevation gained, m. */
  climbed: Float64Array;
  /** Cumulative mechanical work, kJ; roughly equals kcal burned at ~24% efficiency. */
  work: Float64Array;
}

export interface Rider {
  id: number; // Zwift id
  /** Name with team tags like "[SRT]" stripped. */
  name: string;
  /** Name as Zwift shows it. */
  fullName: string;
  side: Side;
  /** Category (A–E) in an open race; none in a ladder race. */
  category?: string;
  isViewer: boolean;
  gender: 'MALE' | 'FEMALE' | null;
  weightKg: number | null;
  heightCm: number | null;
  /** Official result; null position means DNF or DQ, null time means they never crossed the line. */
  finishPos: number | null;
  /** Official finish time, s; sets the order and the ladder points. */
  finishTime: number | null;
  /**
   * When the rider actually reached the line by position, s. The official time comes 13–41 s later
   * in the replay data; everything about riding (states, positions, sprints) ends here.
   */
  lineTime: number | null;
  /** Disqualified: shown in the race, but scores nothing and takes no place. */
  dq: boolean;
  points: number;
  critical: CriticalPower | null;
  avgWatts: number | null;
  avgHr: number | null;
  racingScore: number | null;
  powerType: string | null;
  /** FTP at race date, from the rider's profile page once loaded. */
  ftp: number | null;
  profile: RiderProfile | null;
  /** Estimated CP, W' and W' balance through the race. */
  energy: Energy | null;
  stream: Stream | null;
}

/** A dated value from the profile page's history charts. */
export interface Dated {
  date: string; // ISO
  value: number;
}

/** One past ladder race from the profile page's race table. */
export interface ProfileRace {
  resultId: number;
  eventId: number | null; // Zwift event id, matches RaceData.eventId
  date: string; // ISO date
  team: string;
  opponent: string;
  route: string;
  world: string;
  result: 'W' | 'L' | 'D' | null;
  teamScore: number | null;
  opponentScore: number | null;
  position: number | null;
  points: number | null;
  avgWkg: number | null;
  avgHr: number | null;
  /** Best power in that race by duration in seconds. */
  curveWkg: Record<number, number>;
  curveW: Record<number, number>;
}

/** What a ladder.cycleracing.club rider profile page knows about a rider. */
export interface RiderProfile {
  id: number; // Zwift id
  name: string;
  category: string | null;
  categoryWomen: string | null;
  country: string | null; // ISO alpha-3
  heightCm: number | null;
  racingAge: number | null;
  weightKg: Dated[];
  ftp: Dated[]; // Zwift profile FTP, W
  zftp: Dated[]; // estimated FTP, W
  zmap: Dated[]; // estimated maximal aerobic power, W
  vo2max: Dated[];
  racingScore: Dated[]; // Zwift Racing Score
  velo1: Dated[];
  velo2: Dated[];
  wkg5min: Dated[];
  races: ProfileRace[]; // newest first
}

export interface CourseMark {
  d: number; // course distance in m
  label: string;
  kind: 'start' | 'finish' | 'lap' | 'banner';
  /** A banner's own place in map coords, where the route data puts it; the track passes it a few metres off. */
  at?: [number, number];
}

export interface Climb {
  from: number; // course distance in m
  to: number;
  gain: number; // m
  grade: number; // average, %
}

export interface Course {
  laps: number;
  /** Course distance where each lap begins (the lap line), m. */
  lapStarts: number[];
  total: number; // m, start to finish
  /** The race as ridden (a finisher's track) in local map coords, cumulative distance and elevation. */
  x: Float64Array;
  y: Float64Array;
  d: Float64Array;
  ele: Float64Array;
  /** Clean route polyline (lead-in + one lap) for drawing the map. */
  mapX: Float64Array;
  mapY: Float64Array;
  /** The latitude and longitude at map coords (0, 0), where the projection is centred. */
  origin?: [number, number];
  marks: CourseMark[];
  climbs: Climb[];
}

export interface RaceData {
  eventId: number;
  eventName: string;
  date: string; // ISO
  world: string;
  routeName: string;
  laps: number;
  distance: number; // m, as Zwift states it
  /** In a ladder race the two teams; in an open race only home is filled, with the event's name. */
  teams: Record<Side, Team>;
  /** An open race (from zwift.com, not the ladder): no teams or points, riders in these categories. */
  categories?: string[];
  riders: Rider[];
  course: Course;
}
