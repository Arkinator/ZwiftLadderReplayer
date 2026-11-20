import { buildCourse, makeProjection, matchToCourse, type Projection, type RawRoute, type ReferenceTrack } from '../model/course';
import type { RaceData, Rider, Side, Stream, Team } from '../model/types';
import type { OpenVar } from '../zwift/convert';
import { ladderVar } from './extract';

// Parses a saved ladder.cycleracing.club replay page (/flybyfitfiles/<eventId>), or a zwift.com
// race written as one (zwift/convert.ts), which also has Ladder.open with the riders' categories.
// Only the data blobs are read; Ladder.user is touched for the viewer's Zwift id and nothing else.

interface RawStream {
  timeInSec: number[];
  distanceInCm: number[];
  latlng: [number, number][];
  powerInWatts: number[];
  heartRate: number[];
  cadencePerMin: number[];
  speedInCmPerSec: number[];
  altitudeInCm: number[];
}

interface RawScored {
  home: Side;
  zwiftId: number;
  ZPName: string;
  position: number;
  raceTime: number;
  score: number;
}

interface RawOriginal {
  profileId: number;
  criticalP?: { criticalP15Seconds: number; criticalP1Minute: number; criticalP5Minutes: number; criticalP20Minutes: number };
  sensorData?: { avgWatts?: number; powerType?: string; heartRateData?: { avgHeartRate?: number } };
  profileData?: { firstName?: string; lastName?: string; gender?: string; weightInGrams?: number; heightInCentimeters?: number };
  scoreHistory?: { newScore?: number };
}

interface RawResult {
  homeTeam: number;
  homeTeamName: string;
  homeScore: number;
  awayTeam: number;
  awayTeamName: string;
  awayScore: number;
  date: string;
  world: string;
  route: string;
  zwiftEventId: number;
  /** Zwift ids of disqualified riders; they also get position 0 in scoredPositions. */
  DQRiders?: number[];
  zwiftDirectData?: {
    laps?: number;
    name?: string;
    scoredPositions?: RawScored[];
    /** Usually { "<category>": [riders] }; seen with non-list values too. */
    originalPositions?: unknown;
  };
}

interface RawZResult {
  /** Same shape as originalPositions; carries profile data (weight, height) as well. */
  eventResults?: unknown;
  name?: string;
  distanceInMeters?: number;
}

/** Positions beyond this are the ladder's DNF placeholder (999). */
const DNF_POSITION = 900;

export class ReplayParseError extends Error {}

export function parseReplay(html: string): RaceData {
  const result = ladderVar<RawResult>(html, 'result');
  const rawRiders = ladderVar<Record<string, RawStream>>(html, 'riders');
  const route = ladderVar<RawRoute>(html, 'route');
  if (!result || !rawRiders || !route) {
    throw new ReplayParseError('No race replay data found. Save the replay page (ladder.cycleracing.club/flybyfitfiles/…) as HTML and drop that file.');
  }
  const zResult = ladderVar<RawZResult>(html, 'zResult') ?? {};
  const homeIds = ladderVar<number[]>(html, 'home') ?? [];
  const awayIds = ladderVar<number[]>(html, 'away') ?? [];
  const viewerId = ladderVar<{ zwiftid?: number }>(html, 'user')?.zwiftid ?? null;
  const open = ladderVar<OpenVar>(html, 'open');

  const zd = result.zwiftDirectData ?? {};
  const dqIds = new Set(Array.isArray(result.DQRiders) ? result.DQRiders : []);
  const laps = zd.laps ?? 1;
  const scored = zd.scoredPositions ?? [];
  const original = new Map<number, RawOriginal>();
  // Prefer originalPositions (has CP and sensor data), fall back to zResult.eventResults per rider.
  for (const o of [...riderEntries(zResult.eventResults), ...riderEntries(zd.originalPositions)]) original.set(o.profileId, { ...original.get(o.profileId), ...o });

  const center = route.lap[0] ?? route.leadIn[0];
  const project = makeProjection(center[0], center[1]);
  const ref = referenceTrack(rawRiders, scored, project);
  if (!ref) throw new ReplayParseError('This replay has no rider data to build the course from.');
  let course = buildCourse(route, laps, project, ref, zResult.distanceInMeters);

  const namesOf = (ids: number[]) => ids.map((id) => scored.find((sp) => sp.zwiftId === id)?.ZPName ?? '');
  const teams: Record<Side, Team> = open
    ? { home: { id: 0, name: result.homeTeamName, tag: '', score: 0 }, away: { id: 0, name: '', tag: '', score: 0 } }
    : {
        home: { id: result.homeTeam, name: result.homeTeamName, tag: teamTag(result.homeTeamName, namesOf(homeIds)), score: result.homeScore },
        away: { id: result.awayTeam, name: result.awayTeamName, tag: teamTag(result.awayTeamName, namesOf(awayIds)), score: result.awayScore },
      };

  const ids = new Set<number>([...homeIds, ...awayIds, ...scored.map((s) => s.zwiftId)]);
  const riders: Rider[] = [];
  for (const id of ids) {
    const sp = scored.find((s) => s.zwiftId === id);
    const op = original.get(id);
    const side: Side = homeIds.includes(id) ? 'home' : awayIds.includes(id) ? 'away' : (sp?.home ?? 'home');
    const dq = dqIds.has(id) || sp?.position === 0;
    const crossedLine = !!sp && sp.position < DNF_POSITION;
    const finished = crossedLine && !dq;
    const fullName = sp?.ZPName ?? ([op?.profileData?.firstName, op?.profileData?.lastName].filter(Boolean).join(' ') || String(id));
    const raw = rawRiders[String(id)];
    const finishTime = crossedLine ? sp!.raceTime : null;
    const gender = op?.profileData?.gender;
    const cp = op?.criticalP;
    riders.push({
      id,
      name: cleanName(fullName),
      fullName,
      side,
      ...(open ? { category: open.categories[id] ?? '?' } : {}),
      isViewer: id === viewerId,
      gender: gender === 'MALE' || gender === 'FEMALE' ? gender : null,
      weightKg: op?.profileData?.weightInGrams ? op.profileData.weightInGrams / 1000 : null,
      heightCm: op?.profileData?.heightInCentimeters ?? null,
      finishPos: finished ? sp!.position : null,
      dq,
      finishTime,
      lineTime: null,
      points: sp?.score ?? 0,
      critical: cp ? { p15s: cp.criticalP15Seconds, p1m: cp.criticalP1Minute, p5m: cp.criticalP5Minutes, p20m: cp.criticalP20Minutes } : null,
      avgWatts: op?.sensorData?.avgWatts ?? null,
      avgHr: op?.sensorData?.heartRateData?.avgHeartRate ?? null,
      racingScore: op?.scoreHistory?.newScore ?? null,
      powerType: op?.sensorData?.powerType ?? null,
      ftp: null,
      profile: null,
      energy: null,
      stream: raw ? toStream(raw, course, project) : null,
    });
  }
  // The stated length can be past the line (20 km for a 19.96 km route): finishers who stop
  // pedalling at the real line then never reach it. Cut the course where Zwift's finish times say.
  const line = finishLine(riders, course.total);
  if (line < course.total) {
    course = buildCourse(route, laps, project, ref, line, true);
    for (const r of riders) {
      const raw = rawRiders[String(r.id)];
      if (raw) r.stream = toStream(raw, course, project);
    }
  }
  course.origin = [center[0], center[1]];
  // A finisher whose data never reaches the line crossed it the race's clock offset before their finish time.
  const offset = clockOffset(riders, course.total);
  for (const r of riders) r.lineTime = r.finishTime !== null && r.stream ? lineCrossing(r.stream, course.total) ?? r.finishTime - offset : r.finishTime;
  // A race from Zwift's API has each rider's clock from their own activity's start, seconds (a
  // minute and more) apart: shifted so each finisher crosses the line at Zwift's finish time, on the
  // race's one clock. Further out than CLOCK_MAX_S the finish time is the less likely one (riders
  // who joined late): left as they are.
  // The ladder's own replays are on one clock only roughly (TASK-92): a rider's data runs up to a
  // second or two early or late. Their finish time overstates it (the speed test: a clock off by Δ puts
  // the rider Δ·speed off the group), so they are shifted LADDER_CLOCK_K of the way, at most
  // LADDER_CLOCK_MAX_S; only where the finish times agree on one clock within LADDER_CLOCK_FIT_S.
  const zwift = open?.source === 'zwift';
  if (zwift || clockSpread(riders, offset) < LADDER_CLOCK_FIT_S) {
    for (const r of riders) {
      if (r.finishTime === null || r.lineTime === null || !r.stream || r.dq) continue;
      const off = r.finishTime - offset - r.lineTime;
      const shift = zwift ? off : Math.sign(off) * Math.min(LADDER_CLOCK_K * Math.abs(off), LADDER_CLOCK_MAX_S);
      if (Math.abs(shift) < CLOCK_EPS_S || Math.abs(off) > (zwift ? CLOCK_MAX_S : LADDER_CLOCK_OUT_S)) continue;
      for (let i = 0; i < r.stream.t.length; i++) r.stream.t[i] += shift;
      r.lineTime += shift;
    }
  }
  // Places count per category in an open race: A's, then B's, and so on.
  const catIdx = (r: Rider) => (open && r.category ? open.labels.indexOf(r.category) : 0);
  riders.sort((a, b) => catIdx(a) - catIdx(b) || (a.finishPos ?? Infinity) - (b.finishPos ?? Infinity));

  return {
    eventId: result.zwiftEventId,
    eventName: zResult.name ?? zd.name ?? `Event ${result.zwiftEventId}`,
    date: result.date,
    world: result.world,
    routeName: result.route,
    laps,
    distance: zResult.distanceInMeters ?? course.total,
    teams,
    ...(open ? { categories: open.labels } : {}),
    riders,
    course,
  };
}

/** A Zwift rider's clock this close to the race's is left as it is, s. */
const CLOCK_EPS_S = 0.25;
/** …and one further out than this is left too: such a shift puts riders further from the riders around them, s. */
const CLOCK_MAX_S = 10;
/**
 * A ladder replay rider's clock is shifted this share of their finish time's disagreement, at most
 * LADDER_CLOCK_MAX_S (TASK-92: fitted on 36,314 finishers of 8,718 non-held crawled races, both
 * halves alike, so their gap to the group no longer grows with speed).
 */
const LADDER_CLOCK_K = 0.55;
const LADDER_CLOCK_MAX_S = 0.8;
/** Only where the finish times agree on one clock within this, s of mean spread… */
const LADDER_CLOCK_FIT_S = 1;
/**
 * …leaving out riders further off than this, s, and so left as they are (late joiners, odd finish
 * times: one or two riders spoil half the races that otherwise don't agree), if they are at most
 * LADDER_CLOCK_OUT_SHARE of the finishers.
 */
const LADDER_CLOCK_OUT_S = 3;
const LADDER_CLOCK_OUT_SHARE = 0.25;

/** Mean spread of the finishers' finish times less their line crossings around the race's offset, s; Infinity if too many are out. */
function clockSpread(riders: Rider[], offset: number): number {
  const o = timed(riders).filter((r) => r.lineTime !== null).map((r) => Math.abs(r.finishTime - offset - r.lineTime!));
  const inl = o.filter((x) => x <= LADDER_CLOCK_OUT_S);
  return inl.length && inl.length >= (1 - LADDER_CLOCK_OUT_SHARE) * o.length ? inl.reduce((a, x) => a + x, 0) / inl.length : Infinity;
}

/** A rider is on the line once their matched position is this close to it, m. */
const LINE_EPS_M = 1;

/** A finisher stopping this far short of the stated line says the line is somewhere before it, m. */
const SHORT_M = 10;
/** How far before the stated line the real one is looked for, m (the crawled races: up to ~400 m; lines found further back don't match where riders stop pedalling). */
const LINE_SEARCH_M = 400;
/**
 * When every finisher rolls past the stated line, the line still moves back if the finish times agree
 * this much better there, s of mean spread (TASK-91). In the crawled races, riders stop pedalling at
 * the moved line in 72 % of such races, at the stated one in 19 %; below it the two are ~15 m apart.
 */
const LINE_MOVE_S = 0.2;
/** A line found further back than SHORT_SEARCH_M is taken only if the finish times agree there within this, s of mean spread. */
const LINE_FIT_S = 1;
/** Without such a fit, finishers stopping short take the best line this far back (the search before TASK-91), m. */
const SHORT_SEARCH_M = 200;

/** Finishers with data: their stream, Zwift's finish time. */
const timed = (riders: Rider[]) => riders.filter((r): r is Rider & { stream: Stream; finishTime: number } => r.stream !== null && r.finishTime !== null && !r.dq);

/** Zwift's finish time less the crossing of `line`, per finisher who reaches it (sorted), and how many don't. */
function offsets(riders: Rider[], line: number): { o: number[]; short: number } {
  const o: number[] = [];
  let short = 0;
  for (const r of timed(riders)) {
    const c = lineCrossing(r.stream, line);
    if (c === null) short++; else o.push(r.finishTime - c);
  }
  return { o: o.sort((a, b) => a - b), short };
}

/** The race's clock offset: Zwift's finish times run this much behind the data's line crossings, s. */
function clockOffset(riders: Rider[], line: number): number {
  const { o } = offsets(riders, line);
  return o.length ? o[o.length >> 1] : 0;
}

/**
 * Where the finish line is, m: where every finisher's crossing is the same offset from Zwift's finish
 * time (one clock), searched to LINE_SEARCH_M before the stated length. Each finisher who never
 * reaches a candidate costs 30 s / finishers. Finishers stopping short of the stated length take the
 * best line found; when all roll past it, the line moves only if the times agree LINE_MOVE_S better.
 * Lines where the times don't agree within LINE_FIT_S (late joiners, odd finish times) count only
 * within SHORT_SEARCH_M.
 */
function finishLine(riders: Rider[], total: number): number {
  const fin = timed(riders);
  if (!fin.length) return total;
  const cost = (line: number) => {
    const o: number[] = [];
    let short = 0;
    for (const r of fin) {
      const c = crossingAt(r.stream, line);
      if (c === null) short++; else o.push(r.finishTime - c);
    }
    o.sort((a, b) => a - b);
    const med = o[o.length >> 1] ?? 0;
    return o.reduce((s, x) => s + Math.abs(x - med), 0) / Math.max(1, o.length) + (30 * short) / fin.length;
  };
  const stated = cost(total);
  // The best line overall, and the best within SHORT_SEARCH_M.
  let best = total, bestCost = stated, near = total, nearCost = stated;
  for (let line = Math.floor(total) - 1; line >= total - LINE_SEARCH_M; line--) {
    const c = cost(line);
    if (c < bestCost) { best = line; bestCost = c; }
    if (line >= total - SHORT_SEARCH_M && c < nearCost) { near = line; nearCost = c; }
  }
  const short = fin.some((r) => r.stream.d[r.stream.d.length - 1] < total - SHORT_M);
  if (bestCost < LINE_FIT_S && (short || stated - bestCost >= LINE_MOVE_S)) return best;
  return short ? near : total;
}

/** lineCrossing by bisection (d never falls): for the line search's many candidates. */
function crossingAt(s: Stream, x: number): number | null {
  const n = s.d.length, at = x - LINE_EPS_M;
  if (!n || s.d[n - 1] < at) return null;
  if (s.d[0] >= at) return s.t[0];
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (s.d[mid] >= at) hi = mid; else lo = mid;
  }
  const span = s.d[hi] - s.d[lo];
  return s.t[lo] + (span > 0 ? ((at - s.d[lo]) / span) * (s.t[hi] - s.t[lo]) : 0);
}

/** When the rider's course position reaches the finish line, s; null if it never does. */
function lineCrossing(s: Stream, total: number): number | null {
  for (let i = 0; i < s.d.length; i++) {
    if (s.d[i] < total - LINE_EPS_M) continue;
    if (!i) return s.t[0];
    const span = s.d[i] - s.d[i - 1];
    return s.t[i - 1] + (span > 0 ? ((total - LINE_EPS_M - s.d[i - 1]) / span) * (s.t[i] - s.t[i - 1]) : 0);
  }
  return null;
}

function toStream(raw: RawStream, course: RaceData['course'], project: Projection): Stream {  const n = Math.min(raw.timeInSec.length, raw.distanceInCm.length, raw.latlng.length);
  const f = (src: number[] | undefined, k = 1) => {
    const a = new Float64Array(n);
    if (src) for (let i = 0; i < n; i++) a[i] = (src[i] ?? 0) * k;
    return a;
  };
  const t = f(raw.timeInSec);
  const rawD = f(raw.distanceInCm, 0.01);
  const x = new Float64Array(n), y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const [px, py] = project(raw.latlng[i][0], raw.latlng[i][1]);
    x[i] = px;
    y[i] = py;
  }
  const power = f(raw.powerInWatts);
  const alt = f(raw.altitudeInCm, 0.01);
  const climbed = new Float64Array(n), work = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    climbed[i] = climbed[i - 1] + Math.max(0, alt[i] - alt[i - 1]);
    work[i] = work[i - 1] + (power[i] * (t[i] - t[i - 1])) / 1000;
  }
  return {
    t,
    // Zwift distance and the course share units (the course is a rider's own track), so no scaling.
    d: matchToCourse(course, x, y, rawD, 1),
    rawD,
    x,
    y,
    power,
    hr: f(raw.heartRate),
    cad: f(raw.cadencePerMin),
    speed: f(raw.speedInCmPerSec, 0.01),
    alt,
    climbed,
    work,
  };
}

/** Rider entries from { "<category>": [entries] }, a plain list, or anything else (none). */
function riderEntries(v: unknown): RawOriginal[] {
  const lists = Array.isArray(v) ? [v] : v && typeof v === 'object' ? Object.values(v) : [];
  return lists.flatMap((l) => (Array.isArray(l) ? l : [])).filter((o): o is RawOriginal => !!o && typeof (o as RawOriginal).profileId === 'number');
}

/** Track of the best-placed finisher with data; it defines the course from start to finish line. */
function referenceTrack(rawRiders: Record<string, RawStream>, scored: RawScored[], project: Projection): ReferenceTrack | null {
  // Position 0 marks a DQ: never use their track, they may have finished anywhere.
  const finishers = scored.filter((sp) => sp.position >= 1 && sp.position < DNF_POSITION && rawRiders[String(sp.zwiftId)]).sort((a, b) => a.position - b.position);
  const raw = finishers.length ? rawRiders[String(finishers[0].zwiftId)] : Object.values(rawRiders)[0];
  if (!raw) return null;
  const n = Math.min(raw.latlng.length, raw.distanceInCm.length, raw.altitudeInCm.length);
  const x = new Float64Array(n), y = new Float64Array(n);
  for (let i = 0; i < n; i++) [x[i], y[i]] = project(raw.latlng[i][0], raw.latlng[i][1]);
  return {
    x,
    y,
    d: Float64Array.from(raw.distanceInCm.slice(0, n), (v) => v / 100),
    ele: Float64Array.from(raw.altitudeInCm.slice(0, n), (v) => v / 100),
  };
}

/** "J Rider [SRT]" → "J Rider". */
export function cleanName(name: string): string {
  const s = name.replace(/\s*\[[^\]]*\]\s*/g, ' ').replace(/\s+/g, ' ').trim();
  return s || name;
}

/**
 * Short team tag. Riders usually carry it in their name ("J Rider [SRT]", "Ann (TNP)"),
 * so take the bracketed token most of the team shares; otherwise the team name's first word if it
 * looks like a tag ("SRT Surfers"), else its initials ("Team Not Pogi Flanders" → "TNPF").
 */
export function teamTag(teamName: string, riderNames: string[] = []): string {
  const counts = new Map<string, number>();
  for (const n of riderNames) {
    const tokens = new Set<string>();
    for (const m of n.matchAll(/[[(]([^\])]*)[\])]/g)) {
      for (const tok of m[1].split(/[\s/,]+/)) if (/^[A-Z0-9]{2,6}$/.test(tok)) tokens.add(tok);
    }
    for (const tok of tokens) counts.set(tok, (counts.get(tok) ?? 0) + 1);
  }
  let best = '', bestCount = 1;
  for (const [tok, c] of counts) if (c > bestCount) { best = tok; bestCount = c; }
  if (best) return best;
  const words = teamName.trim().split(/\s+/);
  if (/^[A-Z0-9]{2,6}$/.test(words[0] ?? '')) return words[0];
  return words.map((w) => w[0]).join('').toUpperCase().slice(0, 6) || teamName.slice(0, 6).toUpperCase();
}
