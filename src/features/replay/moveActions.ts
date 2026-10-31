import type { Analysis } from '../../kernel/analysis';
import type { RaceData } from '../../kernel/model/types';
import { moveInput, readMoves } from '../../kernel/moves';
import { actionPower, ACTION_STYLE, type Action, type ActionType } from './actions';

// The move model's readings (TASK-17) as timeline actions (TASK-18): every candidate segment it
// gives a tactic, coloured by the tactic, tagged with the form, as sure as its probability.
// 'none' (most of the segments: steady riding, efforts that weren't a move) isn't shown.

/** Form tags on the bars and badges. */
export const FORM_SHORT: Record<string, string> = { sprint: 'S', jump: 'J', push: 'P', tempo: 'T', steady: '·' };

export interface ModelActions {
  model: string;
  vocab: string;
  actions: Action[];
}

/** Null when the race can't be read (fewer than two riders with a CP from their ladder races). */
export function buildModelActions(race: RaceData, a: Analysis | null): ModelActions | null {
  const r = readMoves(moveInput(race, a));
  if (!r) return null;
  const riders = new Map(race.riders.map((x) => [x.id, x]));
  const actions: Action[] = [];
  for (const m of r.readings) {
    const rider = riders.get(m.rider);
    if (m.tactic === 'none' || !rider?.stream || !(m.tactic in ACTION_STYLE)) continue;
    const pct = (p: number) => `${Math.round(p * 100)} %`;
    actions.push({
      id: `mm:${m.rider}:${m.t0}:${m.t1}:${m.src}`,
      rider: m.rider, type: m.tactic as ActionType, t0: m.t0, t1: m.t1,
      note: `${cap(m.form)} (${pct(m.formP)}), ${m.tactic} (${pct(m.tacticP)}) · found by the ${m.src} detector`,
      outcome: `Move model ${r.model}`,
      ...actionPower(rider, m.t0, m.t1), reaction: null,
      move: { model: r.model, vocab: r.vocab, form: m.form, formP: m.formP, tactic: m.tactic, tacticP: m.tacticP, src: m.src },
    });
  }
  actions.sort((x, y) => x.t0 - y.t0 || x.rider - y.rider);
  return { model: r.model, vocab: r.vocab, actions };
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
