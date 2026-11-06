import type { Side } from '../model/types';
import type { RaceDigest } from '../scout/digest';
import { simOptions } from './options';

// How a rider races, from their past races' digests: how often and where they attack, how hard and
// for how long, how often they go with an opponent's attack, how readily they close a gap, and
// where they launch their sprint. Each number leans on the field's typical value until the rider
// has raced enough to show their own (shrunk towards TYPICAL by a few races' worth); riders with
// fewer than GUESS_RACES races are marked guessed.

export interface Behaviour {
  id: number;
  /** Races their numbers rest on, and whether that is too few to trust (GUESS_RACES). */
  races: number;
  guessed: boolean;
  /** Attacks per km raced. */
  attackPerKm: number;
  /** Where they attack: shares in the first, second and last third (before the last 10 %), and the last 10 %. */
  attackWhere: [number, number, number, number];
  /** Share of their attacks on a climb (2 % or steeper). */
  attackClimb: number;
  /** An attack: how long, s, and how hard, share of their CP. */
  attackS: number;
  attackPower: number;
  /** Share of opponents' attacks from their group they go with, and how quickly, s. */
  follow: number;
  latencyS: number;
  /** Readiness to close a gap to riders of the other team ahead, against the field's typical (1). */
  chase: number;
  /** Where they launch their sprint, m before the line. */
  sprintM: number;
  /** Their effort offsets in earlier races (effort.ts): the mean and how many races it rests on (TASK-33). */
  effort: number;
  effortRaces: number;
  /** The median of their earlier races' best 20 minutes, W, and how many (TASK-32); null: none. */
  raceCpW: number | null;
  raceCpRaces: number;
  /** How hard they fight for the wheel of a move they let go (R1, options.ts), against everyone's (1): the team's reaction level. */
  fight?: number;
}

/** Below this many races a rider's behaviour is mostly the field's: GUESSED. */
export const GUESS_RACES = 10;

/**
 * The field's typical behaviour: 77 riders in 8 ladder races (the shared races in
 * test/plan-baseline.test.ts, Innsbruckring to Triple Twist).
 */
export const TYPICAL = {
  attackPerKm: 0.074,
  attackWhere: [0.32, 0.38, 0.22, 0.08] as [number, number, number, number],
  attackClimb: 0.44,
  attackS: 34,
  attackPower: 1.36,
  follow: 0.36,
  latencyS: 7,
  closesPerRace: 0.66,
  sprintM: 290,
};

const TYPICAL_SHIPPED = TYPICAL;

/** How many races', attacks', chances' or sprints' worth of the typical value a rider's own numbers are mixed with. */
const PRIOR = { races: 3, attacks: 3, chances: 6, sprints: 2 };

/** A rival team's reaction to moves: their follow and chase readiness scaled by this. */
export type Reaction = 'passive' | 'realistic' | 'aggressive';
export const REACTION: Record<Reaction, number> = { passive: 0.5, realistic: 1, aggressive: 1.5 };

const shrink = (sum: number, n: number, typical: number, k: number) => (sum + typical * k) / (n + k);
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };

/** A rider's behaviour from their digests (any riders' digests may be passed; only theirs count). */
export function behaviourOf(id: number, digests: RaceDigest[]): Behaviour {
  const TYPICAL = { ...TYPICAL_SHIPPED, ...(simOptions().typical as Partial<typeof TYPICAL_SHIPPED> | undefined) };
  const races = digests.filter((d) => d.rider === id && !d.dq);
  const n = races.length, km = races.reduce((s, d) => s + d.distanceM / 1000, 0);
  const atk = races.flatMap((d) => d.attacks);
  const where = [0, 0, 0, 0];
  for (const a of atk) where[a.frac >= 0.9 ? 3 : Math.min(2, Math.floor(a.frac * 3))]++;
  const seen = races.reduce((s, d) => s + d.oppAttacksSeen, 0), went = races.reduce((s, d) => s + d.oppAttacksFollowed, 0);
  const sprints = races.flatMap((d) => (d.sprint?.toLineM != null ? [d.sprint.toLineM] : []));
  const closes = races.reduce((s, d) => s + d.closes.length, 0);
  const lat = median(races.flatMap((d) => d.follows.map((f) => f.latencyS)));
  const atkS = median(atk.map((a) => a.durS)), atkP = median(atk.map((a) => a.pctRef / 100));
  const offs = races.flatMap((d) => (d.effortOffset != null ? [d.effortOffset] : [])), b20 = races.flatMap((d) => (d.best20W ? [d.best20W] : []));
  return {
    id,
    races: n,
    guessed: n < GUESS_RACES,
    // Per km over their races, with PRIOR.races races of 20 km at the typical rate.
    attackPerKm: shrink(atk.length, km, TYPICAL.attackPerKm, PRIOR.races * 20),
    attackWhere: TYPICAL.attackWhere.map((t, k) => shrink(where[k], atk.length, t, PRIOR.attacks)) as Behaviour['attackWhere'],
    attackClimb: shrink(atk.filter((a) => a.gradePct >= 2).length, atk.length, TYPICAL.attackClimb, PRIOR.attacks),
    attackS: atk.length ? shrink(atkS * atk.length, atk.length, TYPICAL.attackS, PRIOR.attacks) : TYPICAL.attackS,
    attackPower: atk.length && Number.isFinite(atkP) ? shrink(atkP * atk.length, atk.length, TYPICAL.attackPower, PRIOR.attacks) : TYPICAL.attackPower,
    follow: shrink(went, seen, TYPICAL.follow, PRIOR.chances),
    latencyS: Number.isFinite(lat) ? shrink(lat * n, n, TYPICAL.latencyS, PRIOR.races) : TYPICAL.latencyS,
    chase: shrink(closes, n, TYPICAL.closesPerRace, PRIOR.races) / TYPICAL.closesPerRace,
    sprintM: shrink(sprints.reduce((s, x) => s + x, 0), sprints.length, TYPICAL.sprintM, PRIOR.sprints),
    effort: offs.length ? offs.reduce((s, x) => s + x, 0) / offs.length : 0,
    effortRaces: offs.length,
    raceCpW: b20.length ? median(b20) : null,
    raceCpRaces: b20.length,
  };
}

/** The behaviours with what these digests say of the riders' CP and effort (TASK-32/33), the rest as they are (the yardsticks: typical behaviour, riders' own history). */
export function withRaces(bs: Behaviour[], digests: RaceDigest[]): Behaviour[] {
  return bs.map((b) => {
    const h = behaviourOf(b.id, digests);
    return { ...b, effort: h.effort, effortRaces: h.effortRaces, raceCpW: h.raceCpW, raceCpRaces: h.raceCpRaces };
  });
}

/** The behaviour of a rider with no races: the field's. */
export const typicalBehaviour = (id: number): Behaviour => behaviourOf(id, []);

/** The behaviour scaled for a team's reaction level: follow and chase readiness. */
export function withReaction(b: Behaviour, level: Reaction): Behaviour {
  const k = REACTION[level];
  return { ...b, follow: Math.min(0.95, b.follow * k), chase: b.chase * k, fight: k };
}

/** A team's own racing, for the plan's team: its attacks (besides the plan's) scaled by this, and its readiness to follow and chase as REACTION. */
export const STYLE_ATTACKS: Record<Reaction, number> = { passive: 0.25, realistic: 1, aggressive: 1.5 };

/** The behaviour for a team's style: passive attacks rarely and seldom follows or chases (defensive), aggressive the other way. */
export function withStyle(b: Behaviour, level: Reaction): Behaviour {
  return { ...withReaction(b, level), attackPerKm: b.attackPerKm * STYLE_ATTACKS[level] };
}

/**
 * Each rider's behaviour, rivals' scaled by the reaction level (`rivals`: their side; null = both
 * teams); with `rivals`, the other team's (the plan's) by their style `ours`.
 */
export function behaviours(riders: { id: number; side: Side }[], digests: RaceDigest[], level: Reaction = 'realistic', rivals: Side | null = null, ours: Reaction = 'realistic'): Behaviour[] {
  return riders.map((r) => {
    const b = behaviourOf(r.id, digests);
    return rivals === null || r.side === rivals ? withReaction(b, level) : ours === 'realistic' ? b : withStyle(b, ours);
  });
}
