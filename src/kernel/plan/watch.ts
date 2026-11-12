import { interp } from '../model/course';
import type { RawRoute } from '../model/course';
import type { Side } from '../model/types';
import type { RaceCourse } from '../scout/course';
import { masterOf, result } from './baseline';
import type { Behaviour } from './behaviour';
import type { SimCourse } from './course';
import type { Race } from './engine';
import { compile, keyOf, ownMoves, rivalsOf, type Plan } from './plan';
import { drawRun, raceRun } from './racing';
import type { SimRider } from './rider';

// One run of the sim, to watch in the replay viewer: run k ridden again (the same draw as the
// planner's run k, plan.ts rideRange), every rider's place, speed, power and W′ each second, then
// written as a ladder replay page (as zwift/convert.ts writes a zwift.com race), so the replay
// page reads it like any race. Map positions come from the route's track where there is one;
// without, the laps go round a circle on no map.

/** Every rider's second-by-second ride in one run. */
export interface Trace {
  /** Per rider: metres from the start, speed (m/s), power (W) and W′ left (J), one per second from 0. */
  pos: number[][];
  v: number[][];
  power: number[][];
  wbal: number[][];
  /** Seconds to the line per rider; NaN: never got there. */
  finish: Float64Array;
}

/**
 * The sim rides a group as one point; drawn so, its riders sit on top of each other. Watched, a
 * group is a line, its riders SLOT_M apart: the freshest (most of their W′ left) at the front, in
 * the wind, those nearest their limit at the back, where a drop starts. Riders move through it at
 * up to SHUFFLE_MS; over the last CLOSE_M the line closes up, so riders cross the line at the
 * sim's times. Only the drawing: the sim shares the wind out evenly (engine.ts aeroShare).
 */
const SLOT_M = 2, SHUFFLE_MS = 0.5, CLOSE_M = 300;

/**
 * Run k of the planner's runs, second by second: with the plan (`mine`) or its baseline (no plan,
 * or the other team's tactics alone), as rideRange rides them.
 */
export function watchRun(course: SimCourse, riders: SimRider[], bs: Behaviour[], plan: Plan | null, spread: number, seed: number, k: number, mine: boolean): Trace {
  const own = mine && ownMoves(plan) ? plan : plan && rivalsOf(plan).moves.length ? rivalsOf(plan) : null;
  const rp = own ? compile(own, riders, course.lengthM) : null;
  const keyM = own ? keyOf(own, riders, course.lengthM) : null;
  const master = masterOf(riders, seed);
  for (let j = 0; j < k; j++) master();
  const d = drawRun(course, riders, bs, spread, master);
  const n = riders.length;
  const tr: Trace = { pos: [], v: [], power: [], wbal: [], finish: new Float64Array(n) };
  for (let i = 0; i < n; i++) { tr.pos.push([0]); tr.v.push([10]); tr.power.push([0]); tr.wbal.push([d.day[i].wPrime]); }
  // Where each rider is drawn: their group's place less their offset in it (see SLOT_M).
  const off = new Float64Array(n);
  const onStep = (race: Race) => {
    for (const g of race.groups) {
      // Freshest first: by W′ left, as a share of the rider's own, in steps of 5 % (power varies second to second, TASK-67:
      // W′ flickers, and riders within a step keep their places).
      const fresh = (i: number) => Math.round((20 * race.wbal[i]) / riders[i].wPrime);
      const order = g.members.length > 1 ? [...g.members].sort((a, b) => fresh(b) - fresh(a) || off[a] - off[b]) : g.members;
      const fade = Math.min(1, Math.max(0, (course.lengthM - g.pos) / CLOSE_M));
      order.forEach((i, slot) => {
        // The offset goes with the rider into a group of their own or one they join, and moves towards their slot in it.
        off[i] += Math.max(-SHUFFLE_MS, Math.min(SHUFFLE_MS, slot * SLOT_M - off[i]));
        tr.pos[i].push(g.pos - off[i] * fade); tr.v[i].push(g.v); tr.power[i].push(race.power[i]); tr.wbal[i].push(Math.max(0, race.wbal[i]));
      });
    }
  };
  const run = raceRun(course, d, bs, rp, keyM, null, onStep);
  tr.finish.set(run.finish);
  return tr;
}

/** Seconds every finisher rides on past the line, easing up: the replay's data goes on past it too. */
const AFTER_S = 20;
/** Map coordinates: 6 decimals, about 0.1 m. */
const r6 = (x: number) => Math.round(x * 1e6) / 1e6;

type Pt = [number, number, number];

function haversine(a: Pt | [number, number], b: Pt | [number, number]): number {
  const R = 6371000, rad = Math.PI / 180, dLat = (b[0] - a[0]) * rad, dLon = (b[1] - a[1]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/** A polyline to find points along by share of its length. */
function along(pts: Pt[]) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + haversine(pts[i - 1], pts[i]));
  const len = cum[cum.length - 1];
  return (f: number): Pt => {
    const at = Math.min(1, Math.max(0, f)) * len;
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= at) lo = mid; else hi = mid; }
    const span = cum[hi] - cum[lo], u = span > 0 ? (at - cum[lo]) / span : 0;
    return [pts[lo][0] + (pts[hi][0] - pts[lo][0]) * u, pts[lo][1] + (pts[hi][1] - pts[lo][1]) * u, pts[lo][2] + (pts[hi][2] - pts[lo][2]) * u];
  };
}

/**
 * Where on the map a distance into the race is: the lead-in, then the lap over and over, each
 * stretched to the course's own lengths (the profile's km, which the sim rides). Without a track:
 * the lead-in a straight road into a round lap. Altitude: the track's where there is one (finer
 * than the profile), else the profile's.
 */
export function placer(c: RaceCourse, track: RawRoute | null): { at(m: number): Pt; route: RawRoute } {
  // No lap known (a course taken as flat): the whole race one lap.
  const leadM = c.leadInKm * 1000, lapM = c.lapKm >= 0.1 ? c.lapKm * 1000 : Math.max(100, c.distanceKm * 1000 - leadM);
  let route: RawRoute;
  if (track && track.lap.length >= 2) route = { leadIn: track.leadIn, lap: track.lap };
  else {
    // A circle of the lap's length (in degrees near the equator: 1° ≈ 111.32 km), the lead-in coming in from the south.
    const deg = 1 / 111320, R = (lapM / (2 * Math.PI)) * deg, N = 120;
    const lap: Pt[] = Array.from({ length: N + 1 }, (_, i) => { const a = (i / N) * 2 * Math.PI; return [r6(R * Math.sin(a)), r6(R * (Math.cos(a) - 1)), 0]; });
    route = { leadIn: leadM > 0 ? [[r6(-leadM * deg), 0, 0], [0, 0, 0]] : [], lap };
  }
  const lead = route.leadIn.length >= 2 ? along(route.leadIn) : null, lap = along(route.lap);
  const xs = c.km.map((k) => k * 1000), L = c.distanceKm * 1000, real = !!track && track.lap.length >= 2;
  return {
    route,
    at(m: number): Pt {
      let p: Pt;
      if (lead && m < leadM) p = lead(m / leadM);
      else { const r = (m - (lead ? leadM : 0)) / lapM; p = lap(r - Math.floor(r)); }
      return real ? p : [p[0], p[1], interp(xs, c.alt, Math.min(L, m))];
    },
  };
}

export interface WatchMeta {
  /** What the run is, for the replay's title: "Plan A · a typical SRT win". */
  title: string;
  teams: Record<Side, string>;
  date: string | null;
  world: string | null;
  route: string | null;
  /** Heights where known (the profiles'), cm. */
  heights?: Map<number, number>;
}

/** The run written as a ladder replay page (the variables parseReplay reads). */
export function replayPage(tr: Trace, riders: SimRider[], c: RaceCourse, track: RawRoute | null, meta: WatchMeta): string {
  const L = c.distanceKm * 1000, { at, route } = placer(c, track);
  const { order, pts, team } = result(riders, tr.finish);
  const place = new Map(order.map((i, k) => [i, k + 1]));
  const streams: Record<string, unknown> = {};
  riders.forEach((r, i) => {
    const pos = [...tr.pos[i]], v = [...tr.v[i]], p = [...tr.power[i]];
    const f = tr.finish[i];
    if (!Number.isNaN(f)) {
      // Over the line at its time, then on past it, easing up.
      let m = L, sp = v[v.length - 1] || 10;
      for (let s = 0; s < AFTER_S; s++) { sp = Math.max(4, sp * 0.95); m += sp; pos.push(m); v.push(sp); p.push(r.cp * 0.4); }
    }
    const n = pos.length, ll = pos.map(at);
    streams[String(r.id)] = {
      timeInSec: pos.map((_, s) => s),
      distanceInCm: pos.map((m) => Math.round(m * 100)),
      latlng: ll.map(([a, b]) => [r6(a), r6(b)]),
      powerInWatts: p.map(Math.round),
      heartRate: new Array<number>(n).fill(0),
      cadencePerMin: p.map((w) => (w > 20 ? 90 : 0)),
      speedInCmPerSec: v.map((x) => Math.round(x * 100)),
      altitudeInCm: ll.map((q) => Math.round(q[2] * 100)),
    };
  });
  const scored = riders.map((r, i) => ({
    home: r.side, zwiftId: r.id, ZPName: r.name,
    position: Number.isNaN(tr.finish[i]) ? 999 : place.get(i)!,
    raceTime: Number.isNaN(tr.finish[i]) ? 0 : Math.round(tr.finish[i] * 1000) / 1000,
    score: pts[i],
  }));
  const original = riders.map((r) => ({
    profileId: r.id,
    profileData: { firstName: r.name, weightInGrams: Math.round(r.weightKg * 1000), ...(meta.heights?.get(r.id) ? { heightInCentimeters: meta.heights.get(r.id) } : {}) },
  }));
  const vars: Record<string, unknown> = {
    result: {
      homeTeam: 0, homeTeamName: meta.teams.home, homeScore: team.home,
      awayTeam: 0, awayTeamName: meta.teams.away, awayScore: team.away,
      date: meta.date ?? new Date().toISOString(),
      world: track ? meta.world ?? 'Zwift' : 'Simulated',
      route: meta.route ?? 'Route',
      // A sim has no Zwift event: a negative id of its own, so nothing kept for a real race is taken for it.
      zwiftEventId: -Math.floor(Date.now() / 1000),
      DQRiders: [],
      zwiftDirectData: { laps: c.laps + (c.partialKm > 0.05 ? 1 : 0), name: meta.title, scoredPositions: scored, originalPositions: { sim: original } },
    },
    riders: streams,
    route,
    zResult: { name: meta.title, distanceInMeters: L },
    home: riders.filter((r) => r.side === 'home').map((r) => r.id),
    away: riders.filter((r) => r.side === 'away').map((r) => r.id),
  };
  return `<script>\n${Object.entries(vars).map(([k, v]) => `Ladder.${k} = ${JSON.stringify(v)};`).join('\n')}\n</script>\n`;
}
