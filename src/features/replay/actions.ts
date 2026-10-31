import type { Analysis, Interpretation, RaceEvent } from '../../kernel/analysis';
import { interp } from '../../kernel/model/course';
import { averagePower, smoothness } from '../../kernel/model/power';
import type { RaceData, Rider } from '../../kernel/model/types';
import * as fmt from '../../ui/kit/format';

// Timeline actions: the few things worth stepping through, built from the analysis. Every surge
// gets its reading (documented interpretations): offensive (attack, counter), defensive (follow,
// hold, chase), or the group going hard together. Sprints (to the line), losing the group, and solo
// spells, ahead of the group or dropped from it, are measured directly.

export type ActionType = 'attack' | 'counter' | 'follow' | 'hold' | 'chase' | 'group' | 'sprint' | 'solo' | 'dropped' | ModelOnly;
/** Tactics only the move model reads (moveActions.ts); its others share Wattson's colours. */
type ModelOnly = 'escape' | 'bridge' | 'pull' | 'joint' | 'move';

export const ACTION_STYLE: Record<ActionType, { label: string; short: string; color: string }> = {
  attack: { label: 'Attack', short: 'ATK', color: '#FF4D6D' },
  counter: { label: 'Counter', short: 'CTR', color: '#FF8A3D' },
  solo: { label: 'Solo ahead', short: 'SOLO', color: '#FFB020' },
  sprint: { label: 'Sprint', short: 'SPR', color: '#B8F23A' },
  follow: { label: 'Following', short: 'FOL', color: '#C4B5FD' },
  hold: { label: 'Hanging on', short: 'HOLD', color: '#8EA0BA' },
  group: { label: 'Group effort', short: 'GRP', color: '#7FD1C7' },
  chase: { label: 'Chasing', short: 'CHS', color: '#5B8DEF' },
  dropped: { label: 'Dropped', short: 'DROP', color: '#5A6B85' },
  escape: { label: 'Escape', short: 'ESC', color: '#FF4D6D' },
  bridge: { label: 'Bridge', short: 'BRG', color: '#F472B6' },
  pull: { label: 'Pull', short: 'PULL', color: '#E6C07B' },
  joint: { label: 'Joint effort', short: 'JNT', color: '#7FD1C7' },
  move: { label: 'Move', short: 'MOVE', color: '#9AA8BC' },
};

/** What each source puts on the timeline, in the key's order. */
export const WATTSON_KINDS: ActionType[] = ['attack', 'counter', 'solo', 'sprint', 'follow', 'hold', 'group', 'chase', 'dropped'];
export const MODEL_KINDS: ActionType[] = ['escape', 'counter', 'bridge', 'sprint', 'follow', 'hold', 'joint', 'chase', 'pull', 'move'];

/** When a rider is in several actions at once, the badge and map ring show the first of these. */
const PRIORITY: ActionType[] = ['sprint', 'attack', 'escape', 'counter', 'bridge', 'follow', 'chase', 'hold', 'pull', 'group', 'joint', 'move', 'solo', 'dropped'];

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
  /** For a follow or counter: how long after the attack it answers it started, s, and whose attack. */
  reaction: { s: number; to: string; via: string | null } | null;
  /** A move model reading (moveActions.ts), not Wattson's. */
  move?: MoveInfo;
}

export interface MoveInfo {
  model: string;
  vocab: string;
  form: string;
  formP: number;
  tactic: string;
  tacticP: number;
  /** Which detector found the segment. */
  src: string;
}

export function buildActions(race: RaceData, a: Analysis): Action[] {
  const riders = new Map(race.riders.map((r) => [r.id, r]));
  const name = (id: number) => riders.get(id)?.name ?? String(id);
  const byId = new Map(a.events.map((e) => [e.id, e]));
  const out: Action[] = [];
  const add = (r: Rider, type: ActionType, t0: number, t1: number, note: string, outcome: string, id: string, reaction: Action['reaction'] = null) => {
    const s = r.stream;
    if (!s) return;
    out.push({ id, rider: r.id, type, t0, t1, note, outcome, ...actionPower(r, t0, t1), reaction });
  };

  const followers = new Map<string, Interpretation[]>();
  for (const i of a.interpretations) if ((i.type === 'follow' || i.type === 'counter') && i.of) followers.set(i.of, [...(followers.get(i.of) ?? []), i]);
  for (const i of a.interpretations) {
    const r = riders.get(i.rider);
    const surge = byId.get(i.events[0]);
    if (!r || !surge) continue;
    const g = surge.groupBefore;
    const from = g ? (g.size > 1 ? ` from ${g.rank} of ${g.size}` : ' riding alone') : '';
    if (i.type === 'attack') {
      const f = (followers.get(i.id) ?? []).sort((x, y) => x.latencyS! - y.latencyS!);
      const who = f.length ? `followed by ${f.map((x) => `${name(x.rider)} +${x.latencyS} s`).join(', ')}` : g && g.size > 1 ? 'nobody followed' : 'ahead of the group';
      add(r, 'attack', i.t0, i.t1, `Surge${from} · ${who}`, gapOutcome(surge, 'on the group'), i.id);
    } else if (i.type === 'follow' || i.type === 'counter') {
      const led = byId.get(i.events[1]);
      const root = a.interpretations.find((x) => x.id === i.of);
      const via = led && root && led.rider !== root.rider ? ` (after ${name(led.rider)})` : '';
      const what = i.type === 'counter' ? `Counters ${root ? name(root.rider) : '?'}'s attack +${i.latencyS} s${via} and gets clear` : `Follows ${root ? name(root.rider) : '?'}'s attack +${i.latencyS} s${via}`;
      const reaction = i.latencyS !== null && root ? { s: i.latencyS, to: name(root.rider), via: via && led ? name(led.rider) : null } : null;
      add(r, i.type, i.t0, i.t1, what, gapOutcome(surge, 'on the group'), i.id, reaction);
    } else if (i.type === 'hold') {
      add(r, 'hold', i.t0, i.t1, `Surge${from}, answering no attack: keeping up with the pace`, gapOutcome(surge, 'on the group'), i.id);
    } else if (i.type === 'group') {
      add(r, 'group', i.t0, i.t1, `Surge${from}, most of the group going hard with them: nobody got away`, gapOutcome(surge, 'on the group'), i.id);
    } else {
      add(r, 'chase', i.t0, i.t1, 'Surge riding alone behind the group they were dropped from', chaseOutcome(a, i), i.id);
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
  // Losing the group: from the last second on its wheel to the split, and on through a solo spell
  // behind it that follows.
  const lost = new Map<number, Action[]>();
  for (const e of a.events) {
    if (e.type !== 'gap_open' || !e.open?.dropped) continue;
    const front = [...e.open.front.home, ...e.open.front.away].map(name);
    const ahead = front.length > 2 ? `${front.length} riders` : front.join(' and ');
    for (const id of [...e.open.back.home, ...e.open.back.away]) {
      const r = riders.get(id);
      if (!r) continue;
      add(r, 'dropped', e.open.lostT, e.t1, `Lost the wheel of ${ahead}: nobody ahead jumped`, `Gap ${gapAt(e, 30)} after 30 s`, `lost:${id}:${e.t1}`);
      lost.set(id, [...(lost.get(id) ?? []), out[out.length - 1]]);
    }
  }
  for (const [idStr, spells] of Object.entries(a.solo)) {
    const r = riders.get(Number(idStr));
    if (!r) continue;
    const runs = a.states[r.id] ?? [];
    for (const run of spells) {
      const next = runs.find((x) => x.t0 === run.t1 + 1);
      const len = fmt.clock(run.t1 - run.t0 + 1);
      const outcome = next ? `Back in a group after ${len}` : r.lineTime !== null ? `Reached the line alone after ${len}` : `Alone until the data ends`;
      const dropped = run.side === 'dropped';
      const before = dropped ? lost.get(r.id)?.find((x) => x.t0 <= run.t0 && x.t1 >= run.t0 - 1) : undefined;
      if (before) {
        before.t1 = Math.max(before.t1, run.t1);
        before.outcome = outcome;
        continue;
      }
      add(r, dropped ? 'dropped' : 'solo', run.t0, run.t1,
        dropped ? `Alone behind the group they rode in, nobody within ${a.config.groupGapS} s` : `Alone ahead of the group they rode in, nobody within ${a.config.groupGapS} s`,
        outcome, `solo:${r.id}:${run.t0}`);
    }
  }
  return out.sort((x, y) => x.t0 - y.t0 || x.rider - y.rider || PRIORITY.indexOf(x.type) - PRIORITY.indexOf(y.type));
}

/** The power numbers every action carries, over t0…t1. */
export function actionPower(r: Rider, t0: number, t1: number): Pick<Action, 'avgW' | 'npW' | 'peak5W' | 'usedKj'> {
  const s = r.stream!;
  return { avgW: averagePower(s, t0 - 1, t1), npW: smoothness(s, t0 - 1, t1)?.np ?? 0, peak5W: best5(r, t0, t1), usedKj: wPrimeUsed(r, t0, t1) };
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

/** For a chase: whether the rider got back in a group before the chase ended (or 10 s after). */
function chaseOutcome(a: Analysis, i: Interpretation): string {
  const back = (a.states[i.rider] ?? []).find((x) => x.state !== 'solo' && x.t0 > i.t0 && x.t0 <= i.t1 + 10);
  return back ? `Back in a group ${fmt.clock(back.t0 - i.t0)} after the start` : 'Still alone after it';
}

function gapOutcome(e: RaceEvent, what: string): string {
  const g30 = e.gaps.find((g) => g.afterS === 30)?.gapS ?? null, g60 = e.gaps.find((g) => g.afterS === 60)?.gapS ?? null;
  if (g30 === null) return 'Race over before 30 s';
  const f = (v: number) => (v > 0 ? '+' : '') + v.toFixed(1) + ' s';
  if (g60 !== null && g60 <= 0 && g30 > 0) return `${f(g30)} ${what} after 30 s, back together within a minute`;
  return `${f(g30)} ${what} after 30 s` + (g60 !== null ? ` · ${f(g60)} after 60 s` : '');
}

function gapAt(e: RaceEvent, afterS: number): string {
  const g = e.gaps.find((x) => x.afterS === afterS)?.gapS ?? null;
  return g === null ? '–' : `${g.toFixed(1)} s`;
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

