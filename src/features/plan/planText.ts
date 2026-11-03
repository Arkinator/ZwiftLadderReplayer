import type { Side } from '../../kernel/model/types';
import type { Behaviour } from '../../kernel/plan/behaviour';
import type { Fail, Intensity, Move, Order, Outcome, Plan, Reaction } from '../../kernel/plan/plan';
import { paceOnGrade } from '../../kernel/plan/racing';
import type { SimRider } from '../../kernel/plan/rider';
import type { RaceCourse } from '../../kernel/scout/course';

// The Plan tab's model and words: plans as the editor holds them (moves with ids, and the hard test,
// which is the editor's own), where things are on the course, and what the results say in words.

/** The hard test: everyone starts a stretch fresh and rides it flat out (kernel/plan/hardtest.ts); not part of the plan's runs. */
export type TestMove = { type: 'test'; fromM: number; toM: number };
/**
 * The other team's tactics, as the plan expects them to race: `riders` flat out up each stretch
 * in `at` (climbs, foot to top). The runs ride it as their attacks, besides how they usually race.
 */
export type RivalsMove = { type: 'rivals'; riders: number[]; at: [number, number][]; fromM: number };
export type UiMove = (Move | TestMove | RivalsMove) & { id: number };
export interface UiPlan {
  key: string;
  name: string;
  side: Side;
  moves: UiMove[];
  /** The attack (its id) the groups are read after; none, or gone: the first. */
  groupsAfter?: number | null;
}

/** What a click on the profile picked: a climb, a km range, or the finish. */
export interface Pick {
  fromM: number;
  toM: number;
  climb: number | null;
  finish?: boolean;
}

export const other = (s: Side): Side => (s === 'home' ? 'away' : 'home');
export const pct = (v: number) => `${Math.round(v * 100)}%`;
export const km = (m: number) => (m / 1000).toFixed(1);
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
/** A signed number: +1.2, −0.4, ±0.0. */
export const signed = (v: number, d = 1) => `${v > 0.5 * 10 ** -d ? '+' : v < -0.5 * 10 ** -d ? '−' : '±'}${Math.abs(v).toFixed(d)}`;
export const trend = (v: number, eps = 0.05) => (v > eps ? 'up' : v < -eps ? 'down' : 'flat');

/** A rider's short name, for tight places: the last word, without team tags. */
export function short(name: string): string {
  const words = (name.replace(/\s*[[(].*?[\])]\s*/g, ' ').trim() || name).split(/\s+/);
  // A trailing team tag, "Steve Trethewey SRT": not the name.
  while (words.length > 1 && /^[A-Z0-9]{2,5}$/.test(words[words.length - 1])) words.pop();
  const last = words[words.length - 1];
  return last.length > 14 ? `${last.slice(0, 13)}…` : last;
}

/** Where a move starts, m: an attack or orders from their km, the sprint from its launch, the test from its foot. */
export function startM(m: UiMove, lineM: number): number {
  return m.type === 'sprint' ? lineM - m.launchM : m.fromM;
}

export const inOrder = (moves: UiMove[], lineM: number) => [...moves].sort((a, b) => startM(a, lineM) - startM(b, lineM));

/** The rider the plan is for: the first attacker, else the sprinter. */
export function focusOf(moves: UiMove[]): number | null {
  for (const m of moves) if (m.type === 'attack' && m.riders.length) return m.riders[0];
  for (const m of moves) if (m.type === 'sprint') return m.sprinter;
  return null;
}

/** The plan as the sim takes it: in race order, without the hard test or an attack with no riders. */
export function toPlan(p: UiPlan, lineM: number): Plan {
  const moves = inOrder(p.moves, lineM).filter((m) => m.type !== 'test' && !(m.type === 'attack' && !m.riders.length) && !(m.type === 'rivals' && (!m.riders.length || !m.at.length)));
  // A rider with a job of their own (orders, the sprint, its lead-out) does it rather than follow an attack.
  const roled = new Set<number>();
  for (const m of moves) {
    if (m.type === 'orders') for (const o of m.orders) if (o.order.kind !== 'free') roled.add(o.rider);
    if (m.type === 'sprint') for (const r of [m.sprinter, ...m.leadOut]) roled.add(r);
  }
  let key: number | null = null;
  const out: Move[] = [];
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  for (const { id, ...m } of moves) {
    if (m.type === 'rivals') {
      out.push(...m.at.map(([a, b]): Move => ({ type: 'attack', riders: m.riders, fromM: a, intensity: { flat: true }, shape: 'steady', until: { m: b }, followers: [], rival: true })));
      continue;
    }
    if (id === p.groupsAfter && m.type === 'attack') key = out.length;
    out.push((m.type === 'attack' && m.followers ? { ...m, followers: m.followers.filter((r) => !roled.has(r) && !m.riders.includes(r)) } : m) as Move);
  }
  return { side: p.side, focus: focusOf(moves), moves: out, ...(key !== null ? { key } : {}) };
}

/** Altitude at a km, m: the profile, interpolated. */
export function altAt(c: RaceCourse, k: number): number {
  const xs = c.km;
  if (!xs.length) return 0;
  if (k <= xs[0]) return c.alt[0];
  for (let i = 1; i < xs.length; i++) {
    if (k <= xs[i]) { const t = (k - xs[i - 1]) / (xs[i] - xs[i - 1] || 1); return c.alt[i - 1] + (c.alt[i] - c.alt[i - 1]) * t; }
  }
  return c.alt[c.alt.length - 1];
}

/** Grade at a km, %, over the 200 m around it. */
export function gradeAtKm(c: RaceCourse, k: number): number {
  const a = Math.max(0, k - 0.1), b = Math.min(c.distanceKm, k + 0.1);
  return b > a ? ((altAt(c, b) - altAt(c, a)) / ((b - a) * 1000)) * 100 : 0;
}

export const climbAt = (c: RaceCourse, m: number) => c.climbs.findIndex((x) => m / 1000 >= x.fromKm - 0.02 && m / 1000 <= x.toKm + 0.02);

/** What the course is at a point, in words: "climb 2", "the descent of climb 1", "the run-in", "the flat". */
export function where(c: RaceCourse, m: number): string {
  const k = m / 1000, ci = climbAt(c, m);
  if (ci >= 0) return `climb ${ci + 1}`;
  if (c.distanceKm - k <= 2) return 'the run-in';
  const after = c.climbs.findIndex((x) => k > x.toKm && k - x.toKm < 2.5);
  if (after >= 0 && gradeAtKm(c, k) < -1) return `the descent of climb ${after + 1}`;
  return Math.abs(gradeAtKm(c, k)) < 1 ? 'the flat' : gradeAtKm(c, k) > 0 ? 'a rise' : 'a descent';
}

/** A km range, "km 18.3–19.6", or one km when it is narrow. */
export const kmRange = (a: number, b: number) => (b - a < 150 ? `km ${km(a)}` : `km ${km(a)}–${km(b)}`);

export const intensityText = (i: Intensity) => ('wkg' in i ? `${i.wkg.toFixed(1)} W/kg` : 'cp' in i ? `${Math.round(i.cp * 100)}% of CP` : 'flat out');

/** The bunch's pace up a grade (%), as a share of CP, fresh: an attack has to be well above it. */
export const bunchPace = (gradePct: number) => paceOnGrade(gradePct / 100);

export function orderText(o: Order, name: (id: number) => string): [string, string] {
  switch (o.kind) {
    case 'protect': return ['Protect', short(name(o.rider))];
    case 'cover': return ['Cover', 'moves'];
    case 'chase': return ['Chase', short(name(o.rider))];
    case 'sitIn': return ['Sit in', 'for the sprint'];
    default: return ['Free', 'role'];
  }
}

export const MOVE_TAG: Record<UiMove['type'], string> = { attack: 'Attack', orders: 'Team orders', sprint: 'Sprint', test: 'Hard test', rivals: 'Their attacks' };

/** The climbs of a stretch list, in words: "every climb", "climbs 3, 7 and 10". */
export function climbsText(c: RaceCourse, at: [number, number][]): string {
  const ns = at.map(([a]) => c.climbs.findIndex((x) => Math.abs(x.fromKm * 1000 - a) < 1) + 1).filter((n) => n > 0);
  if (c.climbs.length > 1 && ns.length === c.climbs.length) return `every climb (${ns.length})`;
  if (!ns.length) return at.length ? `${at.length} stretch${at.length > 1 ? 'es' : ''}` : 'no climb yet';
  return `climb${ns.length > 1 ? 's' : ''} ${ns.length > 1 ? `${ns.slice(0, -1).join(', ')} and ${ns.at(-1)}` : ns[0]}`;
}

/** A move in the list: title, the line under it, where. */
export function moveText(m: UiMove, name: (id: number) => string, c: RaceCourse): { title: string; sub: string; at: string } {
  switch (m.type) {
    case 'attack': {
      const who = m.riders.length ? m.riders.map((id) => short(name(id))).join(' + ') : 'No rider yet';
      const until = 'm' in m.until ? (climbAt(c, m.until.m) >= 0 ? 'to the top' : `to km ${km(m.until.m)}`) : `${m.until.s} s`;
      if ('flat' in m.intensity && m.riders.length > 1 && !m.followers?.length) return { title: 'The whole team flat out', sub: `${who} · ${until}`, at: `km ${km(m.fromM)}` };
      return { title: `${who} attack${m.riders.length > 1 ? '' : 's'}${m.followers?.length ? ', team follows' : ' solo'}`, sub: `${intensityText(m.intensity)}${'flat' in m.intensity ? '' : ` · ${m.shape === 'ramp' ? 'ramping' : 'steady'}`} · ${until}`, at: `km ${km(m.fromM)}` };
    }
    case 'orders': {
      const set = m.orders.filter((o) => o.order.kind !== 'free');
      const title = set.length ? set.slice(0, 2).map((o) => `${short(name(o.rider))} ${orderText(o.order, name).join(' ').toLowerCase()}`).join(', ') : 'Everyone free';
      return { title, sub: set.length > 2 ? `and ${set.length - 2} more` : 'the rest race as they do', at: m.fromM > 0 ? `from km ${km(m.fromM)}` : 'all race' };
    }
    case 'sprint':
      return { title: `${short(name(m.sprinter))} sprints${m.leadOut.length ? `, ${m.leadOut.map((id) => short(name(id))).join(' + ')} lead${m.leadOut.length > 1 ? '' : 's'} out` : ''}`, sub: `launch at ${m.launchM} m to go`, at: `${m.launchM} m` };
    case 'rivals':
      return { title: 'They go flat out', sub: `${climbsText(c, m.at)} · ${m.riders.length ? m.riders.map((id) => short(name(id))).join(' + ') : 'no rider yet'}`, at: m.at.length ? `km ${km(m.fromM)}` : '' };
    default:
      return { title: 'Everyone flat out', sub: `who is in front at the top of ${where(c, (m.fromM + m.toM) / 2)}`, at: `km ${km(m.fromM)}` };
  }
}

/** The other team flat out up every climb (from `at`'s on, if it's on one): their whole team. */
export function rivalsMove(id: number, side: Side, riders: SimRider[], c: RaceCourse, fromM = 0): UiMove {
  const at = c.climbs.filter((x) => x.toKm * 1000 > fromM).map((x): [number, number] => [x.fromKm * 1000, x.toKm * 1000]);
  return { id, type: 'rivals', riders: riders.filter((r) => r.side !== side).map((r) => r.id), at, fromM: at[0]?.[0] ?? 0 };
}

/** What each of the plan's riders is told, for the riders table: [what, detail]. */
export function ordersOf(p: UiPlan, name: (id: number) => string): Map<number, [string, string]> {
  const out = new Map<number, [string, string]>();
  for (const m of p.moves) {
    if (m.type === 'orders') for (const o of m.orders) if (o.order.kind !== 'free') out.set(o.rider, orderText(o.order, name));
  }
  for (const m of p.moves) {
    if (m.type === 'sprint') {
      out.set(m.sprinter, ['Sprint', `from ${m.launchM} m`]);
      for (const id of m.leadOut) out.set(id, ['Lead-out', `for ${short(name(m.sprinter))}`]);
    }
  }
  for (const m of p.moves) if (m.type === 'attack') for (const id of m.followers ?? []) if (!out.has(id)) out.set(id, ['On the wheel', `of ${m.riders.map((x) => short(name(x))).join(' + ')}, km ${km(m.fromM)}`]);
  for (const m of p.moves) if (m.type === 'attack') for (const id of m.riders) out.set(id, ['Attack', `km ${km(m.fromM)} · ${intensityText(m.intensity)}`]);
  return out;
}

/** A grouping after the move, in words. */
export function outcomeText(o: Outcome, lead: number | null, name: (id: number) => string): string {
  if (o.kind === 'together') return 'All together: rivals go with it';
  if (o.kind === 'dropped') return `${lead === null ? 'The attacker' : short(name(lead))} dropped`;
  if (!o.front.length) return 'Other splits';
  if (o.front.length === 1) return `${short(name(o.front[0]))} alone`;
  const names = o.front.slice(0, 3).map((id) => short(name(id)));
  return `${names.join(', ')}${o.front.length > 3 ? ` +${o.front.length - 3}` : ''} clear`;
}

/** Why it fails, in words: what and where, and as the headline's main risk. */
export function failText(f: Fail, lead: number | null, name: (id: number) => string, c: RaceCourse, chasers: number[]): { text: string; where: string; risk: string } {
  const who = lead === null ? 'the attacker' : short(name(lead));
  const range = kmRange(f.fromM, f.toM);
  switch (f.reason) {
    case 'caught': {
      const by = chasers.length ? `${chasers.slice(0, 2).map((id) => short(name(id))).join(' and ')} chase` : '';
      return { text: `Caught on ${where(c, f.atM)}`, where: `${range}${by ? ` · ${by}` : ''}`, risk: `caught on ${where(c, f.atM)}, ${range}` };
    }
    case 'together': return { text: 'Never splits: rivals go with it', where: `to km ${km(f.atM)}`, risk: 'rivals go with it' };
    case 'empty': return { text: `${who[0].toUpperCase()}${who.slice(1)} out of W′ before the end`, where: `${range} · W′ empty`, risk: `${who} runs out of W′, ${range}` };
    default: return { text: `${who[0].toUpperCase()}${who.slice(1)} dropped before it goes`, where: `by km ${km(f.atM)}`, risk: `${who} is dropped before it goes` };
  }
}

/** A rival's main reaction to the plan: what changes most against the race with no plan, in words, and how often. */
export function reactionText(r: Reaction): { what: string; note: string; share: number } {
  const opts = [
    { what: 'Goes with the attack', note: 'follows the plan\'s attack', share: r.followed, change: r.followed },
    { what: r.chased >= r.baseChased ? 'Chases' : 'Chases less', note: `${pct(r.baseChased)} with no plan`, share: r.chased, change: Math.abs(r.chased - r.baseChased) },
    { what: r.satIn >= r.baseSatIn ? 'Sits in' : 'Sits in less', note: `behind a teammate up the road · ${pct(r.baseSatIn)} with no plan`, share: r.satIn, change: Math.abs(r.satIn - r.baseSatIn) },
  ].sort((a, b) => b.change - a.change);
  const top = opts[0];
  return top.change < 0.03 ? { what: 'As with no plan', note: `chases in ${pct(r.chased)} of runs either way`, share: 0 } : top;
}

/** Riders who chase more with the plan than without it, most first. */
export const chasersOf = (rs: Reaction[]) => rs.filter((r) => r.chased - r.baseChased > 0.05).sort((a, b) => b.chased - b.baseChased - (a.chased - a.baseChased)).map((r) => r.id);

export type Flow = { from: number; to: 'away' | 'caught' | 'none'; share: number };

/** Groupings after the move to how it ends: the move stays away, is caught, or there was no split. */
export function flows(outcomes: Outcome[]): { flows: Flow[]; ends: Record<Flow['to'], number> } {
  const out: Flow[] = [], ends = { away: 0, caught: 0, none: 0 };
  outcomes.forEach((o, i) => {
    if (o.kind !== 'split') { out.push({ from: i, to: 'none', share: o.share }); ends.none += o.share; return; }
    out.push({ from: i, to: 'away', share: o.share * o.away }, { from: i, to: 'caught', share: o.share * (1 - o.away) });
    ends.away += o.share * o.away; ends.caught += o.share * (1 - o.away);
  });
  return { flows: out.filter((f) => f.share > 0.002), ends };
}

/** The strongest rider of a team by a measure: the default attacker (CP/kg) or sprinter (15 s/kg). */
export function best(riders: SimRider[], side: Side, by: 'climb' | 'sprint'): number | null {
  const team = riders.filter((r) => r.side === side);
  if (!team.length) return null;
  const v = (r: SimRider) => (by === 'climb' ? r.cp : r.p15) / r.weightKg;
  return team.reduce((a, b) => (v(b) > v(a) ? b : a)).id;
}

/** A new move of a type at the picked place, with sensible defaults. */
/**
 * The whole team flat out from `at` to its end (the top of its climb): every rider of the side
 * attacks together, each as hard as their W′ lasts to there. A plan move, ridden in the runs.
 */
export function teamFlatOut(id: number, at: Pick, side: Side, riders: SimRider[], c: RaceCourse): UiMove {
  const climb = at.climb !== null ? c.climbs[at.climb] : null;
  const toM = climb ? climb.toKm * 1000 : Math.max(at.toM, at.fromM + 200);
  return { id, type: 'attack', riders: riders.filter((r) => r.side === side).map((r) => r.id), fromM: at.fromM, intensity: { flat: true }, shape: 'steady', until: { m: Math.min(c.distanceKm * 1000, toM) }, followers: [] };
}

export function newMove(type: UiMove['type'], id: number, at: Pick, side: Side, riders: SimRider[], bs: Behaviour[], c: RaceCourse): UiMove {
  const lineM = c.distanceKm * 1000;
  switch (type) {
    case 'attack': {
      const climb = at.climb !== null ? c.climbs[at.climb] : null;
      // A good deal above the bunch's own pace up the climb; on the flat, a hard minute.
      const cp = Math.round(((climb ? bunchPace(climb.grade) : 1) + 0.3) * 20) / 20;
      const who = best(riders, side, 'climb');
      // The rest of the team is told (on the team's voice chat) and goes with it on the wheel: leaving someone out is the exception.
      return {
        id, type, riders: who === null ? [] : [who], fromM: at.fromM, intensity: { cp }, shape: 'steady',
        until: climb && !at.finish ? { m: climb.toKm * 1000 } : { s: 60 },
        followers: riders.filter((r) => r.side === side && r.id !== who).map((r) => r.id),
      };
    }
    case 'orders':
      return { id, type, fromM: at.climb !== null || at.finish ? at.fromM : 0, orders: riders.filter((r) => r.side === side).map((r) => ({ rider: r.id, order: { kind: 'free' } as Order })) };
    case 'rivals':
      return rivalsMove(id, side, riders, c);
    case 'sprint': {
      const who = best(riders, side, 'sprint') ?? riders[0].id;
      const b = bs.find((x) => x.id === who);
      return { id, type, sprinter: who, leadOut: [], launchM: Math.min(600, Math.max(150, Math.round((b?.sprintM ?? 250) / 25) * 25)) };
    }
    default: {
      const climb = at.climb !== null ? c.climbs[at.climb] : null;
      const from = climb ? climb.fromKm * 1000 : at.fromM, to = climb ? climb.toKm * 1000 : Math.max(at.toM, Math.min(lineM, at.fromM + 500));
      return { id, type, fromM: from, toM: to };
    }
  }
}
