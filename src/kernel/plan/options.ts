// Switches for the sim's experiments, scored on the yardstick (scripts/sim-yardstick.ts) and the
// win-chance bench (scripts/winchance-bench.py, backlog doc-3). The default is X5. Generations: W0, W1, W2, then W3 in five stages renamed X1 to X5 (13 Nov); X5 (since 10 Nov): W1's form
// spread (w1.ts) with drops on the climbs by required power and the Ladder HUD's sprint model (w2.ts), rivals answering moves as fitted to real ones (R2) and groups within reach
// riding back up to the one ahead (regroup), riders 6.5 % stronger than scouted (TASK-26), no harder
// chase for having only rivals up the road and regroup within 5 s (TASK-34), the pace calibrated to real
// power and drops by required power (TASK-37); X4 is X5 before TASK-37, X3 before TASK-34,
// X2 before TASK-26, X1 as first shipped, { ...W1, w2: true } is W2, { ...W1 } is W1, {} is W0. Set
// once, before riding (riders are built with the options of the moment).

/** A table over bins: value at [i0][i1]… flattened, row-major, with each axis's bin edges (a value below edge 0 is bin 0). */
export interface BinTable {
  edges: number[][];
  values: number[];
}

/** Why a group is apart from the one ahead (racing.ts regroupOf, from engine.ts Race.why): out of a move by its draw, dropped on a climb, couldn't pay the pace, else. */
export type RegroupWhy = 'move' | 'climb' | 'legs' | 'other' | 'again';

export interface SimOptions {
  /** W1.1: the group's pace (power ÷ CP) by grade × race progress × group size, in place of PACE × (1 + 10 · grade). */
  paceTable?: BinTable;
  /** W1.3: form on the day, one standard deviation (default RACE_SPREAD). */
  raceSpread?: number;
  /** W1.4: CP and W′ as scouted, times these. */
  cpScale?: number;
  wPrimeScale?: number;
  /** W1.5: the field's typical behaviour (behaviour.ts TYPICAL), in part or whole. */
  typical?: Partial<Record<string, number | number[]>>;
  /** W1.6: with any group this close to the line, m, each second is ridden in this many steps. */
  subStepM?: number;
  subSteps?: number;
  /** W2: the Ladder HUD's drop and sprint models decide the climbs and the sprints (w2.ts). */
  w2?: boolean;
  /** W2: false rides the sim alone, without its share of runs in vELO's order (for the bench). */
  w2Velo?: boolean;
  /** W2: that share by race share, [share, weight] points (default W2_VELO_WEIGHT, w2.ts). */
  veloWeight?: [number, number][];
  /**
   * R1: how rivals answer a move, fitted to real moves ridden again in the sim (scripts/attack-replay.ts).
   * letGo: a rider letting a move go still pays up to this share above their own pace for the wheel
   * (0: their pace and no more); chase: how much harder a group chases opponents up the road (default
   * 0.15); bridge: with the group ahead this close, s, they chase this much harder instead (chase and
   * bridge times the rider's readiness to close gaps, letGo times the team's reaction level only).
   * R2 (TASK-25): fightS, the fight for the wheel falls by e every fightS seconds of the move.
   */
  react?: { letGo?: number; chase?: number; bridgeS?: number; bridge?: number; fightS?: number };
  /**
   * Regroup (TASK-24, by why and how far since TASK-74): the gap from a group to the last rider of the one ahead falls in bands
   * (reachS, nearest first; none beyond the last). Entering a band, a group decides once whether to ride up to it: with chance
   * p[why][band] by why its riders are apart the first time, p.again[band] after (racing.ts regroupOf; 1 when none is given),
   * times the team's reaction level. Riding up, it rides at the speed that closes the gap in closeS[band] s,
   * as far as W′ lets it; not riding up, at its own pace near the group ahead (racing.ts NEAR). No bands: no one rides up.
   * R2 (TASK-25): letMovesGo, not up to a group with a move under way in it (it is chased as usual, and decided on once the move
   * is over). sitters: riders with only teammates up the road ride up too instead of sitting in (real groups of them close small
   * gaps: 17 % within a minute).
   */
  regroup?: { reachS: number[]; closeS: number[]; p?: Partial<Record<RegroupWhy, number[]>>; letMovesGo?: boolean; sitters?: boolean };
  /**
   * TASK-28: the pace (paceTable, PACE) as a share of the scouted CP, not the scaled one (it was fitted
   * on it). More long moves stay away and the sim alone ranks better at the start, but too few groups
   * reach the line apart (real − sim +1.25 against +0.63): off until the finale's splits are in.
   */
  paceOnScouted?: boolean;
  /**
   * TASK-29: riders fade with the work already done. CP falls by k for each W′ (a full tank) spent
   * above CP so far, to floor (default 0.8): late in a race those who have worked are weaker.
   */
  fatigue?: { k: number; floor?: number };
  /** Diagnostic (TASK-26): riders with a role in the plan still make their own attacks (what silencing them is worth). */
  roledAttack?: boolean;
  /**
   * TASK-38 (the plan yardstick, scripts/plan-yardstick.ts): climbs ridden at a set intensity, power ÷ CP,
   * from fromM to toM by every group of 2+ on them, in place of the pace table's (as far as each rider's
   * legs go, not eased as W′ falls); the drops by required power there at that pace too. Off by default.
   */
  climbPace?: { fromM: number; toM: number; f: number }[];
  /**
   * TASK-42 (doc-6): long climbs select by the pace. Holding the wheel (W2's glue) costs W′ past
   * empty, into a debt of up to a full W′ (engine.ts), and on a climb of 3 min+ a rider whose debt
   * is full is let go (w2.ts w2Spent).
   */
  climbDebt?: boolean;
  /**
   * TASK-47: each rider on a power-duration model (model/pd.ts: Morton's 3 parameters, CP and W′ as the
   * 2-parameter fit's, Pmax from the whole bests curve): the most a rider can put out falls with the W′ left
   * (CP + (Pmax − CP) × share left), in place of CP + W′ up to the 5 s best.
   */
  pd?: boolean;
  /**
   * TASK-48 (doc-6): the win chance's temperature by race share (the leader's), [share, k] points:
   * the chance as counted, p, is shown as σ(k · logit p) (winChance). Fitted on training races.
   */
  winScale?: [number, number][];
  /**
   * TASK-49 (doc-6): each natural move's length and power drawn around the rider's medians (behaviour.ts
   * attackS, attackPower): ln(length) with sd lnDur, ln(power) with sd lnPow, correlated rho (longer moves
   * easier). None: every move at the medians.
   */
  attackSpread?: { lnDur: number; lnPow: number; rho: number };
  /**
   * TASK-78 (doc-6, racing.ts mover, rollOff): who launches a move. The riders' plans place the moves as before; at a plan's place
   * the mover is drawn from the group's riders by e^(β·x): their 1-min and 5-min bests ÷ CP and CP/kg (as scouted), W′ left, their
   * teammates' share of the others in the group and their own moves so far in the race (to againMax). And riding off the front
   * (`roll`): the front group lets one of its riders go, drawn by their CP/kg.
   */
  movers?: Movers;
}

export interface Movers {
  beta: { an: number; b3: number; cp: number; w: number; mates: number; again: number; againMax: number };
  roll?: { perKm: number[]; f: number; durS: number; from: number; toM: number; offM: number; beta: number; crit?: { perKm: number[]; small: number; third: number } };
}

import { W1 } from './w1';
import { PACE_67 } from './pace';

/**
 * R1 (4 Nov): rivals answer moves as real races do. Real first moves ridden again from the race as
 * it stood (scripts/attack-replay.ts, 150 training races): clear of every opponent from the group
 * at +60 / +180 / +300 s in 5.6 / 5.5 / 5.4 % of them, the sim with W2's reactions 15.7 / 11.9 /
 * 10.3 %, with these 5.8 / 6.2 / 5.9 % (250 other races: real 6.2 / 5.6 / 6.0 %, these 6.4 / 6.6 / 6.3 %).
 */
export const R1: NonNullable<SimOptions['react']> = { letGo: 1, bridgeS: 20, bridge: 1.5 };

/**
 * X1: R1's share of runs in vELO's order, refitted on its own runs (TASK-23): the weight with
 * the smallest Brier of (1 − w) · the sim alone + w · vELO's forecast per checkpoint on the training
 * races (scripts/winchance-bench.py *-velo-weight). Higher than W2's (0.38 at the start): with R1 the
 * sim alone ranks the teams less well at the start (AUC 0.79 against W2's 0.83).
 */
export const X1_VELO_WEIGHT: [number, number][] = [[0, 0.62], [0.25, 0.41], [0.5, 0.24], [0.75, 0.1], [0.9, 0.02], [1, 0.02]];

/** X1, W3 as first shipped (4 Nov): W2 with R1, and its own vELO weight. */
export const X1: SimOptions = { ...W1, w2: true, react: R1, veloWeight: X1_VELO_WEIGHT };

/**
 * R2 (TASK-25, doc-5 step 3): rivals let a long move go. They fight for the attacker's wheel as R1
 * does at first, but less the longer the move goes on (fightS); no bridging bonus.
 */
export const R2: NonNullable<SimOptions['react']> = { letGo: 1, fightS: 30 };

/**
 * Regroup (TASK-24): a group within 20 s of the one ahead rides it down in about a minute, but not
 * while a move is under way in it (R2). Fitted with R2 on attack-replay (150 races) and the group
 * yardstick (scripts/group-yardstick.ts, 2,458 training races).
 */
export const REGROUP: NonNullable<SimOptions['regroup']> = { reachS: [20], closeS: [60], letMovesGo: true };

/** R2's share of runs in vELO's order, fitted as X1's on its own runs. */
export const X2_VELO_WEIGHT: [number, number][] = [[0, 0.6], [0.25, 0.36], [0.5, 0.21], [0.75, 0.08], [0.9, 0.02], [1, 0.02]];

/**
 * X2: W2 with R2 and regroup (4 Nov evening), and its own vELO weight. Against X1: real moves ridden
 * again (250 check races) summed Brier 0.195 → 0.171; groups on held races, real − sim, 1.17 → 0.22
 * too many; the win-chance bench level (mean Brier 0.1227 against 0.1228).
 */
export const X2: SimOptions = { ...W1, w2: true, react: R2, regroup: REGROUP, veloWeight: X2_VELO_WEIGHT };

/** X3's share of runs in vELO's order, fitted as X1's on its own runs. */
export const X3_VELO_WEIGHT: [number, number][] = [[0, 0.61], [0.25, 0.37], [0.5, 0.23], [0.75, 0.09], [0.9, 0.02], [1, 0.02]];

/**
 * X3 (TASK-26, doc-5 step 4): X2 with CP and W′ 6.5 % above the scouted numbers. Real riders go
 * on after a long move with less W′ left than the scouted numbers allow (−0.18 of W′ 2 minutes after
 * moves of 2 min+), the sim's at 0 can only hold CP, so the sim's attacks cost the attacker places
 * real ones don't. With ×1.065 real and sim W′ after the move agree (0.21 / 0.22 after 2 min+
 * moves), the cost drops from +0.017 to +0.006 of the field; attack-replay 0.159 → 0.153; groups and
 * the bench level (mean Brier 0.1228 against 0.1227).
 */
export const X3: SimOptions = { ...X2, cpScale: 1.065, wPrimeScale: 1.065, veloWeight: X3_VELO_WEIGHT };

/**
 * R3 (TASK-34): no harder chase for having only rivals up the road. Real chasing groups ride as hard
 * behind a one-team break as behind any other (86 against 85 % of CP within 20 s); with the chase
 * X3 rode them down at 113 % and caught them 3–4 times as often (doc-5 "Teammate up the road").
 */
export const R3: NonNullable<SimOptions['react']> = { ...R2, chase: 0 };

/**
 * Regroup as fitted on real races (TASK-34): within 5 s of the group ahead (real groups at the line
 * between 3 and 5 s, real moves clear at about 4.5 s, real one-team breaks caught at 5 s), riders with
 * only teammates up the road riding up too. Chasing is the situation's: a rider's or team's chasing
 * in earlier races doesn't predict it (doc-5). Since TASK-71 (racing.ts) a group whose riders all lost the wheel on their legs
 * (couldn't pay the pace, or dropped on a climb) doesn't regroup: on TASK-63's folds riders 2–5 s behind the block 1 km on came back
 * 0.50 of the time against a real 0.38, and over a climb’s top 0.57–0.58 against 0.40–0.42; refitted, the reach stays 5 s (4 s
 * brings back too few over tops, 6 s too many everywhere).
 */
export const REGROUP_5: NonNullable<SimOptions['regroup']> = { ...REGROUP, reachS: [5], p: { move: [1], climb: [0], legs: [0], other: [1] }, sitters: true };

/**
 * TASK-49 (doc-6): moves as real ones spread. Real moves on the training races (34,426 in the digests):
 * sd of ln(length) 0.84 (p10 9 s, median 27 s, p90 83 s), of ln(power) 0.148, correlation −0.40.
 */
export const ATTACK_SPREAD: NonNullable<SimOptions['attackSpread']> = { lnDur: 0.84, lnPow: 0.148, rho: -0.4 };

/**
 * R4 (TASK-49): a rider letting a move go holds its wheel up to (1 + 3) × their own pace at first
 * (R3: 1 + 1), the fight falling by e every 30 s as before. Since TASK-37's calibrated pace (12 % easier
 * on the flat) R3's fight let moves go within seconds: a real move's group is still together 30 s on in
 * 79 % of moves, X5's in 46 %, and the sim lost riders from the front block at 1.8 × the real rate, on
 * early flats 2.5 ×. With ATTACK_SPREAD, fitted on 700 training races' moves (the group whole, the
 * others with the attacker, the attacker clear of every opponent, 30 s to 5 min on; letGo 1 to 4: 3).
 * The 2,785 held races tie (0.1185), crits better (−0.0026); the front block 1 km out is forecast
 * better (per-rider Brier 0.2018 → 0.1968).
 */
export const R4: NonNullable<SimOptions['react']> = { ...R3, letGo: 3 };

/**
 * R5 (TASK-65, doc-6): with TASK-64's measured following, riders letting a move go hold its wheel up to
 * (1 + 1.5) × their own pace at first (R4: 1 + 3). Retuned jointly with the rest of the model on training
 * races (1,400 + 1,400, common random numbers): the only parameter that moved. Win Brier ties (fold A
 * +0.0002, fold B −0.0003, n.s.); on 700 training races the front block 1 km out 4.46 → 4.04 (real 3.21),
 * per-rider Brier 0.2197 → 0.2124, move table RMSE 0.075 → 0.060, lone fronts at tops 0.17 → 0.20 (real
 * 0.40), back in the block from 2–5 s 500 m on 0.29 → 0.35 (real 0.36), and the riders who hold a move's
 * wheel 1.10 → 1.04 × CP (real 1.04).
 */
export const R5: NonNullable<SimOptions['react']> = { ...R3, letGo: 1.5 };

/**
 * R6 (TASK-67, doc-6): with the effort model (riders' W′ as real riders', the moves' W′ gates gone) the fight for a move's
 * wheel retuned jointly with the rest on training races (1,400 + 1,400, common random numbers): (1 + 2) × their own pace.
 */
export const R6: NonNullable<SimOptions['react']> = { ...R3, letGo: 2 };


/**
 * TASK-78 (doc-6): who launches a move (racing.ts mover). Fitted on TASK-63's training fold A (1,235 races with every rider's stream;
 * 13,111 moves from a launch group of 3+), checked on fold B: a conditional logit over each move's launch group. Real movers are the
 * punchy, not the strong: ln 1-min best ÷ CP +0.71, ln 5-min best ÷ CP +1.33, ln CP/kg +0.28 (n.s.; by CP/kg alone the weaker
 * move more: −1.0); W′ left +0.40; the share of teammates among the others −0.21; each move of their own so far in the race +0.62
 * (half the riders never move in a race, 15 % three times or more; the sim's draw per rider was Poisson: 0.33 never). The sim's
 * own mechanics (W′ spent, the moves' lengths) add to these: β set so the sim's movers read as the real ones on the same logit
 * (fold A: 0.35 / 0.69 / 1.49 / 0.44 / −0.24 / 0.64). `roll`: riding off the front by the stronger (fold A's 200 roll-offs: the
 * roller's ln CP/kg against the chain's +5.9, B +1.4 n.s.), at TASK-77's rate (the front chain on flat ground: real 0.032 per km),
 * beta set so the sim's rollers read as the real ones (2.6: +6.2 on the same logit). Retuned (TASK-79): the rate × 1.5 (0.165 / 0.084 / 0.084
 * per km), on TASK-63's training folds Δ mean Brier −0.0004 (A) / −0.0002 (B), flat lone leaders 0.25 → 0.33 per race-run (real 0.44).
 * TASK-80 (doc-6; not gated alone, TASK-82 retunes and gates it): `roll.crit`, on a crit (SimCourse.crit) the front lets small
 * groups go as well as riders alone. Real flat front chains on both training folds let 2–3 riders go together 0.018–0.022 per km
 * (crits 0.022), the sim 0.003; set so a crit's roll-offs read as the real ones (solo 0.037 per km, 2–3 riders 0.022; the sim's
 * crits 0.036 / 0.021). Crits on the training folds −0.0005 (A, 232 races) / −0.0011 * (B, 216); elsewhere small groups lost
 * (fold B +0.0004 *: the field there already ends in too many small fronts, TASK-81) and are not built. TASK-81 (not gated alone):
 * with the chase as REGROUP_81 has it the roll-offs off the crits are back at TASK-77's real rate (0.11 / 0.056 / 0.056 per km: the
 * flat front's head off 0.032 per km, real 0.032; × 1.5 read 0.042): on the training forecast against × 1.5 −0.0000 (A) / −0.0002 (B);
 * small groups off the crits too a tie again (+0.0001 / +0.0001), not built. Retuned (TASK-82) with REGROUP_82 and the chase's NEAR: back at
 * × 1.5 (0.165 / 0.084 / 0.084), the front 1 km out nearer real (doc-6 "TASK-82"); `crit` searched × 0.5 to × 1.5, flat on both folds.
 */
export const MOVERS: Movers = { beta: { an: 0.63, b3: 1.36, cp: 0.33, w: 0.05, mates: -0.21, again: 0.75, againMax: 3 }, roll: { perKm: [0.165, 0.084, 0.084], f: 0.95, durS: 60, from: 0.1, toM: 1500, offM: 250, beta: 2.6, crit: { perKm: [0.185, 0.094, 0.094], small: 0.35, third: 0.3 } } };

/**
 * TASK-67: the field's typical moves retuned with the effort model (TYPICAL's 0.074 attacks per km at 1.36 × the scouted CP
 * → 0.08 at 1.45), and CP and W′ × 1.03 of the scouted (TASK-26's 1.065, set so W′ after long moves matched real on the
 * engine's smooth power). TASK-72: where in the race the field moves, the training races' shares (thirds to 90 %, then the last
 * 10 %; TASK-54's 0.286 / 0.345 / 0.268 / 0.101 against behaviour.ts TYPICAL's 0.32 / 0.38 / 0.22 / 0.08), each spread over its
 * own length (racing.ts PART_LEN). TASK-82: 0.09 per km with REGROUP_82 (moves per race-run nearer the real 10.3; the front 1 km out
 * nearer real).
 */
export const TYPICAL_67 = { attackPerKm: 0.09, attackPower: 1.45, attackWhere: [0.286, 0.345, 0.268, 0.101] as [number, number, number, number] };

/**
 * TASK-81 (doc-6; not gated alone, TASK-82 retunes and gates it): the chase is the group's pace near the group ahead (racing.ts paceOf,
 * NEAR); no group rides up by a drawn decision and none holds a gap. TASK-74's regroup (REGROUP_74) had every group falling 2–5 s back
 * ride up, 0.15 of those falling 5–15 s back, 0.4 of those coming back within 5 s, and the rest hold the gap (riding no faster than the
 * group ahead). On TASK-63's training folds (every rider's stream, 250 m marks, flat ground) real chains 5–15 s behind the chain ahead
 * ride 0.85 × CP (the sim's held ones 0.73–0.79), real gaps behind a chain wander (sd 1.6–2.2 s per 250 m; a chain 10–15 s behind
 * another past the front 3.4 marks a race-run in the sim, its gap frozen (sd 1.0), real 1.3) and an established lone leader's lead
 * grows +0.2–0.5 s a km (the sim's +1.2 to +2.8). Without the ride-ups and the hold (fold A, B in brackets): a lone leader's lead
 * from 2–5 s +1.7 (+1.8) s a km 1 km on, real +1.6 (+1.5), REGROUP_74 +3.5 (+3.5); chains per rider in the last third 0.412 (0.413), real 0.414 (0.406), 0.437 (0.435); the
 * front 2–5 s apart 3.8 (3.7) marks a race-run, real 4.2 (4.2), 2.3 (2.2); the training forecast a tie (doc-6 "TASK-81"). Gaps that
 * have just opened close more slowly than real ones (a quarter of the time by the next 250 m mark, here an eighth).
 *
 * TASK-82 (doc-6): REGROUP_82, with the chase's NEAR for every chase (racing.ts paceOf) and NEAR refitted. A group falling within 5 s
 * of the group ahead for the first time since it last caught one rides up to it in 30 s with chance 0.6 (fresh gaps close as real ones
 * do); otherwise none rides up and none holds a gap. TASK-57's sit-up over a climb's top is gone (SIT_UP, searched q 0.9 / 0.5 / 0:
 * without it the block 1 km out 3.78 → 3.64, real 3.21, and the training forecast as good or better on both folds).
 */
export const REGROUP_82: NonNullable<SimOptions['regroup']> = { reachS: [5, 15], closeS: [30, 60], letMovesGo: true, sitters: true, p: { move: [0.6, 0], climb: [0.6, 0], legs: [0.6, 0], other: [0.6, 0], again: [0, 0] } };

/** X4's (and X5's) share of runs in vELO's order, fitted on its own runs (winchance-bench.py w3q5-velo-weight). */
export const X4_VELO_WEIGHT: [number, number][] = [[0, 0.61], [0.25, 0.36], [0.5, 0.2], [0.75, 0.08], [0.9, 0.02], [1, 0.02]];

/**
 * X5's win-chance temperature (TASK-48, winChance): early in a race the chance as counted is too
 * timid. Fitted on 3,200 training races on the TASK-47 engine (Brier over the six checkpoints; the
 * form, k alone by the leader's share and 1 from 75 % on, by 5-fold CV there). The 2,785 held
 * races: mean Brier 0.1187 → 0.1185, the start 0.1685 → 0.1681 (doc-6 "TASK-48"). Refitted (TASK-56, with
 * TASK-65) on the same 3,200 training races on today's engine, the same form: 1.05 / 1.11 / 1.10 → 1.2 / 1.2 / 1.16
 * (training mean Brier 0.11548 → 0.11536). Refitted again with TASK-67's model, the same races and form: 1.25 / 1.24 / 1.19
 * (5-fold CV −0.0005 [−0.0009, −0.0001] against none). Refitted with TASK-73's retune (the selection branch, CP and W′ × 1.065), the
 * same races and form: 1.06 / 1.13 / 1.12 (training mean Brier 0.11557 under 1.25 / 1.24 / 1.19 → 0.11541; 5-fold CV −0.0001 against none).
 * Refitted with TASK-76's retune (TASK-74 and 75 with SIT_UP and REGROUP_74 retuned), the same races and form: 1.10 / 1.15 / 1.14
 * (training mean Brier 0.11506 under 1.06 / 1.13 / 1.12 → 0.11505, none 0.11523; 5-fold CV −0.0001 against none).
 * Refitted with TASK-79's retune (TASK-77 and 78, the roll-offs' rate × 1.5), the same races and form: 1.26 / 1.24 / 1.19 (training
 * mean Brier 0.11380 under 1.10 / 1.15 / 1.14 → 0.11369, none 0.11421; 5-fold CV −0.0005 against none).
 * Refitted with TASK-82's retune (every chase on NEAR, REGROUP_82, no sit-up), the same races and form: 1.15 / 1.19 / 1.15 (training
 * mean Brier 0.11381 under 1.26 / 1.24 / 1.19 → 0.11376, none 0.11403; 5-fold CV −0.0002 against none).
 * Refitted with TASK-93 (the finish line and the riders' clocks from Zwift's finish times, the draft refitted to them), the same
 * races and form, scored against the ladder's own points: 1.21 / 1.17 / 1.08 (training mean Brier 0.11781 under 1.15 / 1.19 /
 * 1.15 → 0.11778, none 0.11805; 5-fold CV −0.0002 against none).
 */
export const X5_WIN_SCALE: [number, number][] = [[0, 1.21], [0.25, 1.17], [0.5, 1.08], [0.75, 1], [1, 1]];

/**
 * X4 (TASK-34, 6 Nov): X3 with R3 and REGROUP_5. Against X3: behind a one-team break real
 * 86 % of CP, +1.5 s a minute, caught 8 %; X3 114 %, −1.6 s, 29 %; this 93 %, +1.4 s, 8 %. Groups
 * at the line +0.60 → +0.26 too few, W′ 2 min after real moves 0.343 → 0.401 (real 0.423), the
 * moves' cost +0.007 → −0.001; bench with vELO on the held races 0.1228 → 0.1207. Since TASK-37 the
 * climbs' drops are by required power and the finale's climbs count for every W2-based set (w2.ts),
 * so this keeps only its pace (W1's table) and vELO weight.
 */
export const X4: SimOptions = { ...X3, react: R3, regroup: REGROUP_5, veloWeight: X4_VELO_WEIGHT };

/**
 * X5, the current sim (TASK-37, 10 Nov, and on): X4 with the pace table calibrated to real power (pace.ts), and in w2.ts
 * drops by required power on every climb, the finale's too, and only riders still together at the
 * line sharing out places. Riders reach the climbs with real W′ (later-dropped riders' median at the
 * foot 0.42 → 0.75, real 0.78), finale drops and gaps as real ones (doc-6 "TASK-37"). Its vELO
 * weight stays X4_VELO_WEIGHT: refitted on its own runs (0.45 / 0.20 / 0.10 / 0.04 / 0.02 / 0.01) it was
 * worse on the held races (mean Brier 0.1220 against 0.1211). Since TASK-47 (10 Nov) every rider rides on
 * Morton's power-duration model (pd): the 2,785 held races' mean Brier 0.1188 → 0.1187, the start
 * 0.1695 → 0.1686 (doc-6 "TASK-47"). Since TASK-48 its win chance is shown through X5_WIN_SCALE
 * (winChance): 0.1187 → 0.1185 there. Since TASK-49 its moves are R4's with ATTACK_SPREAD (doc-6 "TASK-49").
 * Since TASK-57 its fronts sit up over some climbs' tops (SIT_UP, doc-6 "TASK-57"). Since TASK-64 following is
 * the measured one (engine.ts, model/draft.ts; doc-6 "TASK-64"): the draft by intensity, place and gap, moves lined
 * out behind the attacker part of the time, the jump closed in the draft, and moves on the scouted CP (racing.ts).
 * Since TASK-65 the rest of the model is retuned to it: R5's fight for the wheel, X5_WIN_SCALE refitted. Since TASK-67
 * the effort model is the measured one (doc-6 "TASK-67"): power varies second to second around what the race costs
 * (engine.ts NOISE), a group's work falls to the stronger (WORK), listed climbs are ridden by their duration (effort.ts)
 * whatever W′ is left, and the pace table is recalibrated to it with an early race-share edge and the front group or not
 * (PACE_67); retuned on it: R6, the moves' W′ gates gone, TYPICAL_67, CP and W′ × 1.03, X5_WIN_SCALE refitted. Since TASK-68
 * the climbs' selection is the measured one (doc-6 "TASK-68"): the drop model refitted on real front blocks with one shock per
 * group (w2.ts needDrop), moves on a climb decided by its draw (w2Move), dropped riders on at their own pace. Not gated
 * alone; its retune (R4's fight, CP and W′ as scouted) did not land on the held races (2,785: 0.1144 → 0.1167).
 * Since TASK-71 riders who lose the wheel on their legs don't regroup by themselves (racing.ts paceOf), and SIT_UP's reach is 6 s.
 * Since TASK-72 moves off the listed climbs drop by their own draw (w2.ts MOVE_DROP). Since TASK-73 the branch is retuned and landed:
 * CP and W′ × 1.065 (holders of a move at the real 1.04 × CP, W′ at climbs' feet nearer real), X5_WIN_SCALE refitted (doc-6 "TASK-73").
 * Since TASK-74 who rides back up is decided by why and how far (REGROUP_74, racing.ts regroupOf), replacing the regroup
 * within 5 s, and SIT_UP refitted with it (doc-6 "TASK-74"). Since TASK-75 moves are as long as real ones by where they are
 * launched (racing.ts MOVE_LEN), launched where real ones are on a climb (CLIMB_AT), and a climb's drops are redrawn by its
 * moves (w2.ts CLIMB_MOVE; doc-6 "TASK-75"). Since TASK-76 both are retuned and landed (SIT_UP q 0.9, REGROUP_74's 5–15 s
 * band 0.15 and again 0.4, X5_WIN_SCALE refitted): the 2,785 held races' mean Brier 0.11435 → 0.11428 as shown, no course
 * type worse after Holm (doc-6 "TASK-76"). Since TASK-77 (not gated alone; TASK-79 retunes and gates it) a move's picks ride on as
 * one group once only they are left (racing.ts policy: they splintered into riders alone) and a lone attacker clear of the group
 * behind rides the rest of the move eased (racing.ts EASE; doc-6 "TASK-77"). Since TASK-78 (not gated alone) a move is launched by
 * the rider of its group a real one would come from, and the front lets its stronger riders roll off (MOVERS, racing.ts mover and
 * rollOff); a plan's place a rider passes while they can't move is gone (doc-6 "TASK-78"). Since TASK-80 (not gated alone; TASK-82)
 * the front of a crit lets small groups roll off as well as riders alone (MOVERS.roll.crit; doc-6 "TASK-80"). Since TASK-81 (not gated
 * alone; TASK-82) no group rides up by a drawn decision or holds a gap: the chase is its pace near the group ahead (REGROUP_81, racing.ts
 * paceOf), and the roll-offs off the crits are back at the real rate (MOVERS.roll.perKm; doc-6 "TASK-81"). Since TASK-82 every chase
 * rides its pace near the group ahead (NEAR, refitted), a fresh gap within 5 s is ridden up to with chance 0.6 (REGROUP_82), the
 * sit-up over tops is gone, roll-offs × 1.5 and moves 0.09 per km again, X5_WIN_SCALE refitted (doc-6 "TASK-82").
 */
export const X5: SimOptions = { ...X4, react: R6, attackSpread: ATTACK_SPREAD, paceTable: PACE_67, climbDebt: true, pd: true, winScale: X5_WIN_SCALE, regroup: REGROUP_82, cpScale: 1.065, wPrimeScale: 1.065, typical: TYPICAL_67, movers: MOVERS };

let opts: SimOptions = { ...X5 };

/** A [share, value] curve at a share of the race, linear between its points (flat outside them). */
export function atShare(pts: [number, number][], share: number): number {
  const f = Math.min(1, Math.max(0, share));
  if (f <= pts[0][0]) return pts[0][1];
  for (let k = 1; k < pts.length; k++) {
    const [x0, y0] = pts[k - 1], [x1, y1] = pts[k];
    if (f <= x1) return y0 + ((y1 - y0) * (f - x0)) / (x1 - x0);
  }
  return pts[pts.length - 1][1];
}

/**
 * The win chance as shown (TASK-48): runs won, drawn and lost from a share of the race on, with the
 * chance (a draw counted half) p taken to σ(k · logit p) by the option set's winScale; the draws stay,
 * the win and loss shares move. The same for either side (no intercept). 0 and 1 stay.
 */
export function winChance<T extends { win: number; draw: number; loss: number }>(c: T, share: number, pts = opts.winScale): T {
  const p = c.win + c.draw / 2;
  if (!pts?.length || p <= 0 || p >= 1) return c;
  const q = 1 / (1 + Math.pow((1 - p) / p, atShare(pts, share)));
  const win = Math.min(1 - c.draw, Math.max(0, q - c.draw / 2));
  return { ...c, win, loss: Math.max(0, 1 - c.draw - win) };
}

/** A win share alone (no draws: the plan search's), as shown at the start. */
export const winShown = (p: number, share = 0): number => winChance({ win: p, draw: 0, loss: 1 - p }, share).win;

export const simOptions = (): SimOptions => opts;
export function setSimOptions(o: SimOptions): void { opts = { ...o }; }

/** The set intensity at a point (climbPace), or null. */
export function climbPaceAt(pos: number): number | null {
  const c = opts.climbPace;
  if (!c) return null;
  for (const x of c) if (pos >= x.fromM && pos < x.toM) return x.f;
  return null;
}

const binOf = (x: number, e: number[]) => { let k = 0; while (k < e.length && x >= e[k]) k++; return k; };

/** A table's value at a point (one coordinate per axis). */
export function lookup(t: BinTable, xs: number[]): number {
  let k = 0;
  for (let a = 0; a < t.edges.length; a++) k = k * (t.edges[a].length + 1) + binOf(xs[a], t.edges[a]);
  return t.values[k];
}
