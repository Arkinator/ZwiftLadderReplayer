import { valueAt } from '../ladder/profile';
import type { Bests, Dated, ProfileRace, RiderProfile } from '../model/types';
import { aggregate, type RiderScout, type Stat } from './aggregate';
import { fromRaces } from './bests';
import type { RaceDigest } from './digest';
import { AXES, scores, type Gender } from './phenotype';

// The rider page: one rider's profile and scouted races, read against the field they raced in.
// The field is everyone else in the same replays, so "average" means the riders they actually
// meet, not a category-wide figure nobody publishes.

const DAY = 24 * 3600 * 1000;

/** The tactics rows, by box: how to read each one off a rider's scouting, and which side is better. */
export interface Metric {
  key: string;
  group: 'Attacks' | 'Counters' | 'Sprint' | 'Energy';
  name: string;
  unit: string;
  /** 1: higher is better, −1: lower is better, 0: a style, neither. */
  better: 1 | -1 | 0;
  get(s: RiderScout): number | null;
  /** The stat behind the value, for small-sample marks. */
  stat?(s: RiderScout): Stat;
  f(v: number): string;
  /** The unit of a difference: " pts" for shares, " s", " m". */
  dUnit: string;
}

const one = (v: number) => v.toFixed(1);
const int = (v: number) => `${Math.round(v)}`;
const pct = (v: number) => `${Math.round(v)} %`;
const sprintWon = (s: RiderScout) => (s.sprint.n ? (s.sprint.won / s.sprint.n) * 100 : null);

export const METRICS: Metric[] = [
  { key: 'attacks', group: 'Attacks', name: 'Attacks', unit: 'per race', better: 0, get: (s) => s.attacks.perRace.value, stat: (s) => s.attacks.perRace, f: one, dUnit: '' },
  { key: 'sticks', group: 'Attacks', name: 'Sticks', unit: '% clear 60 s later', better: 1, get: (s) => s.attacks.stuckPct.value, stat: (s) => s.attacks.stuckPct, f: pct, dUnit: ' pts' },
  { key: 'alen', group: 'Attacks', name: 'Length', unit: 's', better: 0, get: (s) => s.attacks.durS.value, stat: (s) => s.attacks.durS, f: int, dUnit: ' s' },
  { key: 'apow', group: 'Attacks', name: 'Power', unit: 'W/kg in the attack', better: 1, get: (s) => s.attacks.wkg.value, stat: (s) => s.attacks.wkg, f: one, dUnit: '' },
  { key: 'aclimb', group: 'Attacks', name: 'On climbs', unit: '% of attacks', better: 0, get: (s) => s.attacks.climbPct.value, stat: (s) => s.attacks.climbPct, f: pct, dUnit: ' pts' },
  { key: 'follows', group: 'Counters', name: 'Follows', unit: 'per race', better: 0, get: (s) => s.follows.perRace.value, stat: (s) => s.follows.perRace, f: one, dUnit: '' },
  { key: 'react', group: 'Counters', name: 'Reacts in', unit: 's', better: -1, get: (s) => s.follows.latencyS.value, stat: (s) => s.follows.latencyS, f: int, dUnit: ' s' },
  { key: 'marks', group: 'Counters', name: 'Marks attacks', unit: '% goes with', better: 0, get: (s) => s.follows.responsePct.value, stat: (s) => s.follows.responsePct, f: pct, dUnit: ' pts' },
  { key: 'closes', group: 'Counters', name: 'Gap closes', unit: 'per race', better: 0, get: (s) => s.closes.perRace.value, stat: (s) => s.closes.perRace, f: one, dUnit: '' },
  { key: 'swon', group: 'Sprint', name: 'Sprints won', unit: '% of group sprints', better: 1, get: sprintWon, f: pct, dUnit: ' pts' },
  { key: 'jump', group: 'Sprint', name: 'Jumps', unit: 'm to the line', better: 0, get: (s) => s.sprint.toLineM.value, stat: (s) => s.sprint.toLineM, f: int, dUnit: ' m' },
  { key: 'peak', group: 'Sprint', name: 'Peak', unit: 'W/kg', better: 1, get: (s) => s.sprint.peakWkg.value, stat: (s) => s.sprint.peakWkg, f: one, dUnit: '' },
  { key: 'wind', group: 'Sprint', name: 'In the wind', unit: 'm before the line', better: 0, get: (s) => s.sprint.windM.value, stat: (s) => s.sprint.windM, f: int, dUnit: ' m' },
  { key: 'anaer', group: 'Energy', name: 'Anaerobic', unit: '% of the work', better: 0, get: (s) => s.energy.anaerobicPct.value, f: pct, dUnit: ' pts' },
  { key: 'smooth', group: 'Energy', name: 'Smoothness', unit: '% avg ÷ NP', better: 0, get: (s) => s.energy.smoothPct.value, f: pct, dUnit: ' pts' },
  { key: 'press', group: 'Energy', name: 'Under pressure', unit: '% smoothness', better: 1, get: (s) => s.energy.pressureSmoothPct.value, stat: (s) => s.energy.pressureSmoothPct, f: pct, dUnit: ' pts' },
  { key: 'drift', group: 'Energy', name: 'HR drift', unit: '%', better: -1, get: (s) => s.energy.driftPct.value, f: pct, dUnit: ' pts' },
  { key: 'best5', group: 'Energy', name: 'Best 5 s', unit: 'W/kg in a race', better: 1, get: (s) => s.power.best5sWkg.value, f: one, dUnit: '' },
];

/** Every other rider in these digests (each one's own scouting), for field averages. */
export function fieldScouts(digests: RaceDigest[], not: number[]): RiderScout[] {
  const ids = [...new Set(digests.map((d) => d.rider))].filter((id) => !not.includes(id));
  return ids.map((id) => aggregate(id, digests));
}

/** The field's average of a measure: the mean over riders who have it. */
export function fieldAverage(field: RiderScout[], get: (s: RiderScout) => number | null): number | null {
  const vs = field.map(get).filter((v): v is number => v !== null && Number.isFinite(v));
  return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null;
}

/** Attacks by where in the race they started, in `n` equal stretches of distance. */
export function attackBins(s: RiderScout, n = 10): number[] {
  const bins = new Array<number>(n).fill(0);
  for (const a of s.races.flatMap((r) => r.attacks)) bins[Math.min(n - 1, Math.floor(a.frac * n))]++;
  return bins;
}

/** Share of attacks from the last 30 % of the race, %; null without attacks. */
export function lateShare(s: RiderScout): number | null {
  const atk = s.races.flatMap((r) => r.attacks);
  return atk.length ? (atk.filter((a) => a.frac >= 0.7).length / atk.length) * 100 : null;
}

/** The gradient at the start of each attack: flat or downhill (under 0.5 %), rolling (to 2 %), climbing (2 % and up), %. */
export function terrainSplit(s: RiderScout): { flat: number; rolling: number; climb: number } | null {
  const atk = s.races.flatMap((r) => r.attacks);
  if (!atk.length) return null;
  const share = (f: (g: number) => boolean) => (atk.filter((a) => f(a.gradePct)).length / atk.length) * 100;
  return { flat: share((g) => g < 0.5), rolling: share((g) => g >= 0.5 && g < 2), climb: share((g) => g >= 2) };
}

/** Best power per duration over the profile's races in the window (since `since`, ISO; '' = all). */
export function bestsSince(p: RiderProfile, since: string): Bests {
  return fromRaces(p, since);
}

/** The profile's races since `since` (ISO date; '' = all), newest first. */
export function racesSince(p: RiderProfile, since: string): ProfileRace[] {
  return p.races.filter((r) => r.date >= since);
}

/** ISO date `days` before `now`; '' for all time (null). */
export function sinceDays(days: number | null, now = Date.now()): string {
  return days === null ? '' : new Date(now - days * DAY).toISOString().slice(0, 10);
}

/** The vELO ratings, without the days the site has none for (stored as 0). */
export function ratings(p: RiderProfile): Dated[] {
  return p.velo1.filter((e) => e.value > 0);
}

/** vELO change from a race: the rating after that race day against the one before it; null if not rated yet. */
export function veloDelta(p: RiderProfile, raceDate: string): number | null {
  const day = Date.parse(raceDate.slice(0, 10));
  if (!Number.isFinite(day)) return null;
  const end = day + DAY;
  let before: Dated | null = null, after: Dated | null = null;
  for (const e of ratings(p)) {
    const t = Date.parse(e.date);
    if (t < end && (!before || t >= Date.parse(before.date))) before = e;
    if (t >= end && (!after || t < Date.parse(after.date))) after = e;
  }
  return before && after ? after.value - before.value : null;
}

/** Estimated FTP in W/kg through time: the ladder site's estimate (else the profile FTP) over the weight then. */
export function ftpWkgSeries(p: RiderProfile): Dated[] {
  const src = p.zftp.length >= 2 ? p.zftp : p.ftp;
  return src.flatMap((e) => {
    const kg = valueAt(p.weightKg, e.date);
    return kg ? [{ date: e.date, value: e.value / kg }] : [];
  });
}

export type TypeName = 'Sprinter' | 'Puncheur' | 'Pursuiter' | 'Climber' | 'Time trialist';

/**
 * How the bests rank against cyclists of the rider's gender, 0–100, per kind of rider: sprinter
 * 5–30 s, puncheur 1–2 min, pursuiter 5 min (W/kg), climber 20 min per kg, time trialist 20 min in watts.
 */
export function typeScores(b: Bests, gender: Gender): { type: TypeName; score: number | null }[] {
  const wkg = scores(b, gender, 'wkg'), w = scores(b, gender, 'w');
  const at = (arr: (number | null)[], secs: number[]) => {
    const vs = secs.map((s) => arr[AXES.findIndex((a) => a.secs === s)]).filter((v): v is number => v !== null);
    return vs.length ? vs.reduce((x, y) => x + y, 0) / vs.length : null;
  };
  return [
    { type: 'Sprinter', score: at(wkg, [5, 15, 30]) },
    { type: 'Puncheur', score: at(wkg, [60, 120]) },
    { type: 'Pursuiter', score: at(wkg, [300]) },
    { type: 'Climber', score: at(wkg, [1200]) },
    { type: 'Time trialist', score: at(w, [1200]) },
  ];
}

/** Short tags for one scouted race: attacks, follows, sprint, solo, dropped. */
export function raceTags(d: RaceDigest): { kind: 'attack' | 'follow' | 'sprint' | 'solo' | 'dropped'; text: string }[] {
  const out: ReturnType<typeof raceTags> = [];
  if (d.attacks.length) out.push({ kind: 'attack', text: `ATK ×${d.attacks.length}` });
  if (d.follows.length) out.push({ kind: 'follow', text: `FOL ×${d.follows.length}` });
  if (d.sprint) out.push({ kind: 'sprint', text: d.sprint.place === 1 ? 'SPRINT WON' : `SPRINT ${d.sprint.place}/${d.sprint.groupSize}` });
  if (d.soloPct >= 10) out.push({ kind: 'solo', text: `SOLO ${Math.round(d.soloPct)} %` });
  if (d.dropped) out.push({ kind: 'dropped', text: 'DROPPED' });
  return out;
}

/** One finding of the scouting report: a headline, its number, and a sentence. */
export interface Insight {
  key: 'attacks' | 'timing' | 'sprint' | 'counters' | 'dropped' | 'riding' | 'terrain';
  title: string;
  stat: string;
  text: string;
  /** How far it stands out from the field, for picking the strongest. */
  weight: number;
}

const rel = (v: number | null, avg: number | null) => (v === null || avg === null || avg === 0 ? 0 : v / avg - 1);
const f1 = (v: number | null) => (v === null ? '—' : v.toFixed(1));
const f0 = (v: number | null) => (v === null ? '—' : `${Math.round(v)}`);

/** What stands out about the rider against the field, strongest first. */
export function insights(s: RiderScout, field: RiderScout[]): Insight[] {
  if (!s.races.length) return [];
  const avg = (get: (x: RiderScout) => number | null) => fieldAverage(field, get);
  const out: Insight[] = [];

  const ap = s.attacks.perRace.value, apF = avg((x) => x.attacks.perRace.value);
  const stuck = s.attacks.stuckPct.value, stuckF = avg((x) => x.attacks.stuckPct.value);
  if (ap !== null) {
    const r = rel(ap, apF);
    out.push({
      key: 'attacks',
      title: r > 0.25 ? (stuck !== null && stuckF !== null && stuck > stuckF ? 'Attacks often, and it sticks' : 'Attacks often') : r < -0.25 ? 'Rarely attacks' : 'Attacks as much as the field',
      stat: `${f1(ap)} / race`,
      text: `The field averages ${f1(apF)}.${stuck !== null ? ` ${f0(stuck)} % of their attacks are still clear after 60 s (field ${f0(stuckF)} %).` : ''}${s.attacks.durS.value !== null ? ` A typical attack lasts ${f0(s.attacks.durS.value)} s.` : ''}`,
      weight: Math.abs(r) + (s.attacks.total >= 3 ? 0.1 : -0.3),
    });
  }

  const late = lateShare(s), bins = attackBins(s, 3);
  if (late !== null && s.attacks.total >= 3) {
    const early = (bins[0] / s.attacks.total) * 100;
    const terr = terrainSplit(s)!;
    const where = terr.climb >= 50 ? 'mostly on climbs' : terr.climb <= 20 ? 'mostly on flat and rolling roads, not on climbs' : 'on climbs and flats alike';
    out.push(late >= 50
      ? { key: 'timing', title: 'Goes late', stat: `${f0(late)} % late`, text: `Most attacks come in the last 30 % of the race, ${where}.`, weight: late / 100 }
      : early >= 50
        ? { key: 'timing', title: 'Goes early', stat: `${f0(early)} % early`, text: `Most attacks come in the first third of the race, ${where}.`, weight: early / 100 }
        : { key: 'timing', title: 'Attacks all race', stat: `${f0(late)} % late`, text: `No part of the race stands out for their attacks; ${where}.`, weight: 0.15 });
  }

  const jump = s.sprint.toLineM.value, jumpF = avg((x) => x.sprint.toLineM.value);
  const peak = s.sprint.peakWkg.value, peakF = avg((x) => x.sprint.peakWkg.value);
  if (s.sprint.n > 0 && jump !== null) {
    const rj = rel(jump, jumpF), rp = rel(peak, peakF);
    const title = `${rj > 0.15 ? 'Long sprint' : rj < -0.15 ? 'Late jump' : 'Sprints at the usual distance'}${rp > 0.08 ? ', high peak' : rp < -0.08 ? ', low peak' : ''}`;
    out.push({
      key: 'sprint',
      title,
      stat: `${f0(jump)} m out`,
      text: `Jumps at ${f0(jump)} m (field ${f0(jumpF)} m) with ${f1(peak)} W/kg peak (field ${f1(peakF)}). Won ${s.sprint.won} of ${s.sprint.n} group sprints.`,
      weight: Math.abs(rj) + Math.abs(rp) + 0.05,
    });
  }

  const fo = s.follows.perRace.value, foF = avg((x) => x.follows.perRace.value);
  const resp = s.follows.responsePct.value;
  if (fo !== null) {
    const r = rel(fo, foF);
    out.push({
      key: 'counters',
      title: r > 0.25 ? 'Marks the moves' : r < -0.25 ? 'Rarely chases' : 'Follows like the field',
      stat: `${f1(fo)} follows`,
      text: `The field follows ${f1(foF)} per race.${resp !== null ? ` Goes with ${f0(resp)} % of the attacks from their group.` : ''}${s.follows.latencyS.value !== null ? ` Reacts in ${f0(s.follows.latencyS.value)} s.` : ''}`,
      weight: Math.abs(r),
    });
  }

  const dp = s.dropped.pct.value, dpF = avg((x) => x.dropped.pct.value);
  if (dp !== null) {
    const at = s.dropped.frac.value;
    out.push({
      key: 'dropped',
      title: dp >= 50 ? 'Often dropped' : dp <= 15 ? 'Hard to drop' : 'Sometimes dropped',
      stat: `${f0(dp)} % of races`,
      text: `Loses the front group in ${f0(dp)} % of races (field ${f0(dpF)} %)${at !== null ? `, typically at ${f0(at * 100)} % of the distance` : ''}.`,
      weight: Math.abs(rel(dp, dpF)) * 0.8 + (dp >= 50 || dp <= 15 ? 0.2 : 0),
    });
  }

  const lead = s.style.leadingPct.value, leadF = avg((x) => x.style.leadingPct.value);
  if (lead !== null) {
    const r = rel(lead, leadF);
    out.push({
      key: 'riding',
      title: r > 0.3 ? 'Rides on the front' : r < -0.3 ? 'Sits in the wheels' : 'Shares the work',
      stat: `${f0(lead)} % leading`,
      text: `Leads a group ${f0(lead)} % of the time (field ${f0(leadF)} %), on a wheel ${f0(s.style.shelteredPct.value)} %.`,
      weight: Math.abs(r) * 0.8,
    });
  }

  return out.sort((a, b) => b.weight - a.weight);
}

/** Up to three things to do in a race against them, from what stands out. */
export function racePlan(s: RiderScout, field: RiderScout[]): string[] {
  if (!s.races.length) return [];
  const avg = (get: (x: RiderScout) => number | null) => fieldAverage(field, get);
  const ideas: { w: number; text: string }[] = [];
  const late = lateShare(s);
  if (late !== null && s.attacks.total >= 3 && late >= 50) {
    ideas.push({ w: late / 100 + 0.2, text: 'Mark the late moves: from about 70 % of the distance, stay within two wheels of them.' });
  } else if (s.attacks.total >= 3 && attackBins(s, 3)[0] / s.attacks.total >= 0.5) {
    ideas.push({ w: 0.6, text: 'Expect them to go early. Let the field chase the first move and save your matches for the finale.' });
  }
  const fo = s.follows.perRace.value, foF = avg((x) => x.follows.perRace.value);
  const resp = s.follows.responsePct.value;
  if (fo !== null && foF !== null && fo < foF * 0.75) {
    ideas.push({ w: 1 - fo / foF + 0.2, text: `Make them chase. They follow less than the field (${f1(fo)} vs ${f1(foF)} per race), so a mid-race move with two riders can get clear while they wait.` });
  } else if (resp !== null && resp >= 50) {
    ideas.push({ w: resp / 100, text: `Don't attack alone from their group: they go with ${f0(resp)} % of the attacks. Go when they've just made an effort, or with a team-mate to follow up.` });
  }
  const jump = s.sprint.toLineM.value, jumpF = avg((x) => x.sprint.toLineM.value);
  const peak = s.sprint.peakWkg.value, peakF = avg((x) => x.sprint.peakWkg.value);
  if (s.sprint.n > 0 && jump !== null) {
    if (jumpF !== null && jump > jumpF * 1.1 && (peakF === null || peak === null || peak <= peakF * 1.05)) {
      ideas.push({ w: jump / jumpF - 0.7, text: `Sprint off their wheel: they open around ${f0(jump)} m out with ${f1(peak)} W/kg. Sit on and come round in the last 150 m.` });
    } else if (peak !== null && peakF !== null && peak > peakF * 1.08) {
      ideas.push({ w: peak / peakF - 0.8, text: `Don't take them to the line: their sprint peaks at ${f1(peak)} W/kg (field ${f1(peakF)}). Make the race hard before the finale or go long.` });
    }
  }
  const dp = s.dropped.pct.value, at = s.dropped.frac.value;
  if (dp !== null && dp >= 40) {
    ideas.push({ w: dp / 100, text: `Make it hard${at !== null ? ` around ${f0(at * 100)} % of the distance` : ''}: they lose the front group in ${f0(dp)} % of races.` });
  }
  const stuck = s.attacks.stuckPct.value, stuckF = avg((x) => x.attacks.stuckPct.value);
  if (stuck !== null && stuckF !== null && s.attacks.total >= 3 && stuck > stuckF + 15) {
    ideas.push({ w: (stuck - stuckF) / 100 + 0.3, text: `Close their attacks at once: ${f0(stuck)} % are still clear after 60 s (field ${f0(stuckF)} %).` });
  }
  return ideas.sort((a, b) => b.w - a.w).slice(0, 3).map((x) => x.text);
}
