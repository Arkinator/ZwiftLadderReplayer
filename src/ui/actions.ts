import type { Analysis, Interpretation, RaceEvent } from '../analysis';
import { interp } from '../model/course';
import { averagePower, smoothness } from '../model/power';
import type { RaceData, Rider } from '../model/types';
import * as fmt from './format';

// Timeline actions: the few things worth stepping through, built from the analysis. Every surge
// is read as an attack or as following one (documented interpretations); sprints (to the line)
// and solo spells are measured directly.

export type ActionType = 'attack' | 'follow' | 'sprint' | 'solo';

export const ACTION_STYLE: Record<ActionType, { label: string; short: string; color: string }> = {
  attack: { label: 'Attack', short: 'ATK', color: '#FF4D6D' },
  solo: { label: 'Solo', short: 'SOLO', color: '#FFB020' },
  sprint: { label: 'Sprint', short: 'SPR', color: '#B8F23A' },
  follow: { label: 'Following', short: 'FOL', color: '#C4B5FD' },
};

/** When a rider is in several actions at once, the badge and map ring show the first of these. */
const PRIORITY: ActionType[] = ['sprint', 'attack', 'follow', 'solo'];

export interface Action {
  id: string;
  rider: number;
  type: ActionType;
  t0: number;
  t1: number;
  note: string;
  outcome: string;
  avgW: number;
  /**
   * Normalized Power over the action, W, with the rolling average kept inside the action (a third
   * of its length, 5–30 s): the usual 30 s would pull in the easier riding before a short surge.
   */
  npW: number;
  peak5W: number;
  /** W' spent from the start to the low point within 10 s after the end, kJ; null without the model. */
  usedKj: number | null;
}

export function buildActions(race: RaceData, a: Analysis): Action[] {
  const riders = new Map(race.riders.map((r) => [r.id, r]));
  const name = (id: number) => riders.get(id)?.name ?? String(id);
  const byId = new Map(a.events.map((e) => [e.id, e]));
  const out: Action[] = [];
  const add = (r: Rider, type: ActionType, t0: number, t1: number, note: string, outcome: string, id: string) => {
    const s = r.stream;
    if (!s) return;
    out.push({ id, rider: r.id, type, t0, t1, note, outcome, avgW: averagePower(s, t0 - 1, t1), npW: smoothness(s, t0 - 1, t1)?.np ?? 0, peak5W: best5(r, t0, t1), usedKj: wPrimeUsed(r, t0, t1) });
  };

  const followers = new Map<string, Interpretation[]>();
  for (const i of a.interpretations) if (i.type === 'follow' && i.of) followers.set(i.of, [...(followers.get(i.of) ?? []), i]);
  for (const i of a.interpretations) {
    const r = riders.get(i.rider);
    const surge = byId.get(i.events[0]);
    if (!r || !surge) continue;
    if (i.type === 'attack') {
      const g = surge.groupBefore;
      const f = (followers.get(i.id) ?? []).sort((x, y) => x.latencyS! - y.latencyS!);
      const who = f.length ? `followed by ${f.map((x) => `${name(x.rider)} +${x.latencyS} s`).join(', ')}` : g && g.size > 1 ? 'nobody followed' : 'from a group of one';
      add(r, 'attack', i.t0, i.t1, `Surge${g ? ` from ${g.rank} of ${g.size}` : ''} · ${who}`, gapOutcome(surge, 'on the group'), i.id);
    } else {
      const led = byId.get(i.events[1]);
      const root = a.interpretations.find((x) => x.id === i.of);
      const via = led && root && led.rider !== root.rider ? ` (after ${name(led.rider)})` : '';
      add(r, 'follow', i.t0, i.t1, `Follows ${root ? name(root.rider) : '?'}'s attack +${i.latencyS} s${via}`, gapOutcome(surge, 'on the group'), i.id);
    }
  }
  for (const e of a.events) {
    const r = riders.get(e.rider);
    if (!r || e.type !== 'sprint') continue;
    const s = r.stream!;
    const toLine = Math.round(race.course.total - interp(s.t, s.d, e.t0));
    add(r, 'sprint', e.t0, e.t1, `To the line from ${toLine} m · best 5 s ${e.power.peak5} W${e.power.peak5PctPb !== null ? ` (${Math.round(e.power.peak5PctPb)} % of best)` : ''}`,
      r.finishPos ? `Crossed the line P${r.finishPos}` : r.dq ? 'Disqualified' : 'Crossed the line', e.id);
  }
  for (const [idStr, runs] of Object.entries(a.states)) {
    const r = riders.get(Number(idStr));
    if (!r) continue;
    runs.forEach((run, k) => {
      if (run.state !== 'solo' || run.t1 - run.t0 + 1 < a.config.states.soloSpellMinS) return;
      const next = runs[k + 1];
      const outcome = next && next.t0 === run.t1 + 1 ? `Back in a group after ${fmt.clock(run.t1 - run.t0 + 1)}` : r.lineTime !== null ? `Reached the line alone after ${fmt.clock(run.t1 - run.t0 + 1)}` : `Alone until the data ends`;
      add(r, 'solo', run.t0, run.t1, `Nobody within ${a.config.groupGapS} s ahead or behind`, outcome, `solo:${r.id}:${run.t0}`);
    });
  }
  return out.sort((x, y) => x.t0 - y.t0 || x.rider - y.rider || PRIORITY.indexOf(x.type) - PRIORITY.indexOf(y.type));
}

/** The action a rider is in at t, by priority; null if none. */
export function liveAction(actions: Action[], rider: number, t: number): Action | null {
  let best: Action | null = null;
  for (const x of actions) {
    if (x.rider !== rider || t < x.t0 || t > x.t1) continue;
    if (!best || PRIORITY.indexOf(x.type) < PRIORITY.indexOf(best.type)) best = x;
  }
  return best;
}

function gapOutcome(e: RaceEvent, what: string): string {
  const g30 = e.gaps.find((g) => g.afterS === 30)?.gapS ?? null, g60 = e.gaps.find((g) => g.afterS === 60)?.gapS ?? null;
  if (g30 === null) return 'Race over before 30 s';
  const f = (v: number) => (v > 0 ? '+' : '') + v.toFixed(1) + ' s';
  if (g60 !== null && g60 <= 0 && g30 > 0) return `${f(g30)} ${what} after 30 s, back together within a minute`;
  return `${f(g30)} ${what} after 30 s` + (g60 !== null ? ` · ${f(g60)} after 60 s` : '');
}

function best5(r: Rider, t0: number, t1: number): number {
  const s = r.stream!;
  let best = 0;
  for (let t = Math.floor(t0); t <= Math.max(Math.floor(t0), Math.floor(t1) - 4); t++) best = Math.max(best, averagePower(s, t - 1, t + 4));
  return best;
}

function wPrimeUsed(r: Rider, t0: number, t1: number): number | null {
  const e = r.energy, s = r.stream;
  if (!e || !s) return null;
  const start = interp(s.t, e.balance, t0);
  let low = start;
  for (let t = Math.floor(t0); t <= t1 + 10; t++) low = Math.min(low, interp(s.t, e.balance, t));
  return Math.max(0, (start - low) / 1000);
}

