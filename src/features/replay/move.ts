import { gradeAt, interp } from '../../kernel/model/course';
import { computeFrame, streamEnd } from '../../kernel/model/frame';
import { averagePower } from '../../kernel/model/power';
import type { RaceData, Rider } from '../../kernel/model/types';
import * as fmt from '../../ui/kit/format';
import { ACTION_STYLE, liveAction, type Action } from './actions';

// "Export move": a stretch of the race for the chosen riders as Markdown for an AI chat. Riders'
// weights and estimates up front, what the analysis saw in the stretch, the road's gradient along
// it, then one CSV table per rider, second by second, in absolute watts.

/** Window lengths offered, s; 150 s is the default. */
export const MOVE_DURATIONS = [60, 150, 300, 600];
export const MOVE_DEFAULT_S = 150;
/** Row spacing offered, s. */
export const MOVE_STEPS = [1, 5] as const;
export type MoveStep = (typeof MOVE_STEPS)[number];
/** Spacing of the road gradient table, m. */
const ROAD_STEP_M = 100;

export interface MoveOptions {
  /** End of the window, s since the start: where the replay is. */
  t1: number;
  durS: number;
  /** Riders to export, in this order. */
  riders: number[];
  stepS: MoveStep;
  /** Rider the gap column is measured from. */
  ref: number;
}

/** The window, clipped to the race. */
export function moveWindow(t1: number, durS: number): [number, number] {
  const end = Math.max(0, Math.floor(t1));
  return [Math.max(0, end - durS), end];
}

/**
 * Riders picked by default: the one being followed, and everyone in their group (at the start or
 * the end of the window) who did something the analysis calls an action in it.
 */
export function defaultMoveRiders(race: RaceData, actions: Action[], tracked: number, t1: number, durS: number): number[] {
  const [t0, end] = moveWindow(t1, durS);
  const near = new Set<number>([tracked]);
  for (const t of [t0, end]) {
    const fr = computeFrame(race, t);
    const g = fr.rows.find((r) => r.rider.id === tracked)?.group;
    if (g === undefined) continue;
    for (const m of fr.groups[g]?.members ?? []) near.add(m.rider.id);
  }
  const active = new Set(actions.filter((a) => near.has(a.rider) && a.t1 >= t0 && a.t0 <= end).map((a) => a.rider));
  const order = computeFrame(race, end).rows.map((r) => r.rider.id);
  return [tracked, ...order.filter((id) => id !== tracked && active.has(id))];
}

export function moveMarkdown(race: RaceData, actions: Action[], o: MoveOptions): string {
  const [t0, t1] = moveWindow(o.t1, o.durS);
  const riders = o.riders.map((id) => race.riders.find((r) => r.id === id)).filter((r): r is Rider => !!r);
  const ref = race.riders.find((r) => r.id === o.ref) ?? riders[0];
  const team = (r: Rider) => race.teams[r.side].name || r.side;
  const tag = (r: Rider) => race.teams[r.side].tag || team(r);
  const out: string[] = [];

  out.push(`# Race move: ${fmt.clock(t0)}–${fmt.clock(t1)} (${t1 - t0} s)`);
  out.push('');
  out.push('A stretch of a Zwift club ladder race (team race: every finisher scores points for their team by place), exported from Race Replay. Power is absolute, in watts, from each rider\'s own power source; divide by the rider\'s weight for W/kg. Distances are along the course.');
  out.push('');
  out.push(`- Race: ${race.teams.home.name} vs ${race.teams.away.name} · ${race.eventName} · ${fmt.date(race.date)}`);
  out.push(`- Course: ${race.routeName} (${race.world}), ${race.laps} ${race.laps === 1 ? 'lap' : 'laps'}, ${fmt.km(race.course.total, 2)}`);
  out.push(`- Window: race clock ${fmt.clock(t0)} to ${fmt.clock(t1)}, ${t1 - t0} s, ${o.stepS === 1 ? 'one row per second' : `one row per ${o.stepS} s (averages over the ${o.stepS} s up to that time)`}`);

  // Where the riders were: the stretch of road the window covers.
  const spans = riders.flatMap((r) => (r.stream && covers(r, t0, t1) ? [[dAt(r, Math.max(t0, r.stream.t[0])), dAt(r, Math.min(t1, streamEnd(r.stream)))]] : []));
  const from = spans.length ? Math.min(...spans.map((s) => s[0])) : null;
  const to = spans.length ? Math.max(...spans.map((s) => s[1])) : null;
  if (from !== null && to !== null) {
    const climbs = race.course.climbs.filter((c) => c.to > from && c.from < to);
    out.push(`- Road: km ${km(from)} to km ${km(to)} of ${km(race.course.total)}${climbs.length ? `; climbs: ${climbs.map((c) => `km ${km(c.from)}–${km(c.to)} at ${c.grade.toFixed(1)} % average`).join(', ')}` : ''}`);
  }
  out.push('');

  out.push('## Riders');
  out.push('');
  out.push('| Rider | Team | Weight kg | FTP W | CP W | W′ kJ | Finish |');
  out.push('| --- | --- | --- | --- | --- | --- | --- |');
  for (const r of riders) {
    const e = r.energy;
    const finish = r.dq ? 'DQ' : r.finishPos ? `P${r.finishPos}` : 'DNF';
    out.push(`| ${r.name}${r === ref ? ' (reference)' : ''} | ${team(r)} | ${num(r.weightKg, 1)} | ${num(r.ftp, 0)} | ${num(e?.cp ?? null, 0)} | ${num(e ? e.wPrime / 1000 : null, 1)} | ${finish} |`);
  }
  out.push('');
  out.push('FTP from the rider\'s ladder profile at race date. CP (critical power) and W′ (work capacity above CP) are estimated from the rider\'s earlier races; "—" means unknown.');
  out.push('');

  out.push('## What the analysis saw');
  out.push('');
  const ids = new Set(riders.map((r) => r.id));
  const seen = actions.filter((a) => ids.has(a.rider) && a.t1 >= t0 && a.t0 <= t1);
  if (!seen.length) out.push('No attacks, follows, sprints or solo spells by these riders in this window.');
  for (const a of seen) {
    const r = race.riders.find((x) => x.id === a.rider)!;
    const used = a.usedKj !== null ? `, W′ used ${a.usedKj.toFixed(1)} kJ` : '';
    out.push(`- ${fmt.clock(a.t0)}–${fmt.clock(a.t1)} · ${r.name} · ${ACTION_STYLE[a.type].label}: ${a.note}. Average ${Math.round(a.avgW)} W, NP ${Math.round(a.npW)} W, best 5 s ${Math.round(a.peak5W)} W${used}. ${a.outcome}.`);
  }
  out.push('');

  if (from !== null && to !== null) {
    out.push('## Road');
    out.push('');
    out.push(`Gradient every ${ROAD_STEP_M} m along the stretch the riders covered (over the ${ROAD_STEP_M} m ahead).`);
    out.push('');
    out.push('```csv');
    out.push('km,elevation_m,grade_pct');
    const c = race.course;
    for (let d = Math.floor(from / ROAD_STEP_M) * ROAD_STEP_M; d < to; d += ROAD_STEP_M) {
      const b = Math.min(c.total, d + ROAD_STEP_M);
      const grade = b > d ? ((interp(c.d, c.ele, b) - interp(c.d, c.ele, d)) / (b - d)) * 100 : 0;
      out.push(`${km(d)},${interp(c.d, c.ele, d).toFixed(1)},${grade.toFixed(1)}`);
    }
    out.push('```');
    out.push('');
  }

  out.push('## Second by second');
  out.push('');
  out.push('Columns: `t` race clock · `km` distance along the course · `grade_pct` road gradient where the rider is · `power_w` power, W · `speed_kmh` · `hr_bpm` heart rate · `wbal_kj` estimated W′ left · ' +
    `\`gap_m\` metres ahead (+) or behind (−) of ${ref ? ref.name : 'the reference rider'} · \`action\` what the analysis calls the moment (empty: nothing in particular).`);
  out.push('');
  for (const r of riders) {
    const s = r.stream;
    out.push(`### ${r.name} (${tag(r)}, ${r.weightKg ? `${r.weightKg.toFixed(1)} kg` : 'weight unknown'}${r.ftp ? `, FTP ${Math.round(r.ftp)} W` : ''})`);
    out.push('');
    if (!s || !covers(r, t0, t1)) {
      out.push('No data in this window.');
      out.push('');
      continue;
    }
    out.push('```csv');
    out.push('t,km,grade_pct,power_w,speed_kmh,hr_bpm,wbal_kj,gap_m,action');
    const first = Math.max(t0 + o.stepS, Math.ceil(s.t[0])), last = Math.min(t1, Math.floor(streamEnd(s)));
    for (let t = first; t <= last; t += o.stepS) {
      const d = dAt(r, t);
      const hr = interp(s.t, s.hr, t);
      const wbal = r.energy ? interp(s.t, r.energy.balance, t) / 1000 : null;
      const gap = ref?.stream && ref !== r && covers(ref, t, t) ? d - dAt(ref, t) : ref === r ? 0 : null;
      const act = liveAction(actions, r.id, t);
      out.push([
        fmt.clock(t), km(d), gradeAt(race.course, d).toFixed(1), Math.round(averagePower(s, t - o.stepS, t)),
        (interp(s.t, s.speed, t) * 3.6).toFixed(1), hr > 0 ? Math.round(hr) : '', wbal === null ? '' : wbal.toFixed(1),
        gap === null ? '' : Math.round(gap), act ? ACTION_STYLE[act.type].label.toLowerCase() : '',
      ].join(','));
    }
    out.push('```');
    out.push('');
  }
  return out.join('\n');
}

/** File name for the download. */
export function moveFileName(race: RaceData, t1: number, durS: number): string {
  const [t0, end] = moveWindow(t1, durS);
  const slug = `${race.teams.home.tag || 'home'}-${race.teams.away.tag || 'away'}`.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase();
  return `move-${slug}-${fmt.clock(t0).replace(/:/g, '')}-${fmt.clock(end).replace(/:/g, '')}.md`;
}

function covers(r: Rider, t0: number, t1: number): boolean {
  return !!r.stream && r.stream.t[0] <= t1 && streamEnd(r.stream) >= t0;
}

function dAt(r: Rider, t: number): number {
  return interp(r.stream!.t, r.stream!.d, t);
}

function km(m: number): string {
  return (m / 1000).toFixed(2);
}

function num(v: number | null, digits: number): string {
  return v === null || !Number.isFinite(v) ? '—' : v.toFixed(digits);
}
