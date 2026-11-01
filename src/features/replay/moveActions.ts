import type { Analysis } from '../../kernel/analysis';
import type { RaceData } from '../../kernel/model/types';
import { moveInput, readMoves } from '../../kernel/moves';
import type { CpFrom } from '../../kernel/moves/input';
import type { PowerRace } from '../../kernel/zwiftpower/history';
import { actionPower, ACTION_STYLE, type Action, type ActionType } from './actions';

// The move model's readings (TASK-17) as timeline actions (TASK-18): one per move (its candidates
// overlap; readMoves keeps the surest of them), coloured by the tactic, tagged with the form, as sure
// as its probability. A move with a form but no tactic (a jump the model can't place) is a plain 'move'.

/** Form tags on the bars and badges. */
export const FORM_SHORT: Record<string, string> = { sprint: 'S', jump: 'J', push: 'P', tempo: 'T', steady: '·' };

export interface ModelActions {
  model: string;
  vocab: string;
  actions: Action[];
  /** The riders the model reads, with their CP and power by second (W, NaN off the road): the review's traces. */
  riders: { id: number; cp: number; cpFrom: CpFrom; power: Float64Array }[];
}

/** Null when the race can't be read (fewer than two riders it can fit); `zp`: the riders' ZwiftPower races, for their CP. */
export function buildModelActions(race: RaceData, a: Analysis | null, zp?: Map<number, PowerRace[]>): ModelActions | null {
  const inp = moveInput(race, a, 'all', zp);
  const r = readMoves(inp);
  if (!r) return null;
  const riders = new Map(race.riders.map((x) => [x.id, x]));
  const actions: Action[] = [];
  for (const m of r.moves) {
    const rider = riders.get(m.rider);
    const type = (m.tactic === 'none' ? 'move' : m.tactic) as ActionType;
    if (!rider?.stream || !(type in ACTION_STYLE)) continue;
    const pct = (p: number) => `${Math.round(p * 100)} %`;
    actions.push({
      id: `mm:${m.rider}:${m.t0}:${m.t1}:${m.src}`,
      rider: m.rider, type, t0: m.t0, t1: m.t1,
      note: `${cap(m.form)} (${pct(m.formP)}), ${m.tactic === 'none' ? 'no tactic' : m.tactic} (${pct(m.tacticP)}) · found by the ${m.src} proposer`,
      outcome: `Move model ${r.model}`,
      ...actionPower(rider, m.t0, m.t1), reaction: null,
      move: { model: r.model, vocab: r.vocab, form: m.form, formP: m.formP, tactic: m.tactic, tacticP: m.tacticP, src: m.src },
    });
  }
  actions.sort((x, y) => x.t0 - y.t0 || x.rider - y.rider);
  return { model: r.model, vocab: r.vocab, actions, riders: inp.ids.map((id, i) => ({ id, cp: inp.cp[i], cpFrom: inp.cpFrom[i], power: inp.power[i] })) };
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
