import { describe, expect, it } from 'vitest';
import { noteBody, parseNoteBody } from '../src/kernel/share/gist';
import { judge, parseReview, reviewTail, type Choice, type Review } from '../src/features/replay/Review';

describe('move reviews as notes', () => {
  const r: Review = { model: 'classifier-v0-v0', t0: 1982, t1: 2064, verdict: 'wrong', tactic: 'follow', form: 'jump', read: 'escape/push' };

  it('writes the tail TASK-19 asks for', () => {
    expect(reviewTail(r)).toBe('#review model=classifier-v0-v0 seg=1982-2064 verdict=wrong tactic=follow form=jump read=escape/push');
    expect(reviewTail({ ...r, verdict: 'no-move', tactic: null, form: null })).toMatch(/verdict=no-move tactic=none form=none/);
  });

  it('reads back through the note format, the free text first', () => {
    const body = noteBody({ t: 1982, rider: { id: 7575529, name: 'SchleckLegDay' }, text: 'went with the move, never led\n' + reviewTail(r) });
    const n = parseNoteBody(body);
    expect(n.t).toBe(1982);
    expect(n.rider).toBe(7575529);
    expect(n.text.startsWith('went with the move')).toBe(true);
    expect(parseReview(n.text)).toEqual(r);
    expect(parseReview('just a note')).toBeNull();
    expect(parseReview('#review model=x seg=1-2 verdict=maybe')).toBeNull();
  });
});

describe('who read the move right', () => {
  const read = { tactic: 'joint', form: 'push' };
  const c = (x: Partial<Choice>): Choice => ({ pick: null, tactic: null, form: null, noMove: false, ...x });

  it('the model: its own reading confirmed', () => {
    expect(judge(c({ pick: 'model' }), read, 'attack')).toEqual({ verdict: 'right', tactic: 'joint', form: 'push', wattson: 'attack', pick: 'model' });
  });

  it("Wattson: its reading as the vocabulary's tactic, the form unknown", () => {
    expect(judge(c({ pick: 'wattson' }), read, 'attack')).toEqual({ verdict: 'wrong', tactic: 'escape', form: null, wattson: 'attack', pick: 'wattson' });
    // The same tactic as the model: the model was right.
    expect(judge(c({ pick: 'wattson' }), read, 'group')!.verdict).toBe('right');
    // Wattson saw nothing: not a move; dropped is letting go.
    expect(judge(c({ pick: 'wattson' }), read, null)).toMatchObject({ verdict: 'no-move', wattson: 'none' });
    expect(judge(c({ pick: 'wattson' }), read, 'dropped')).toMatchObject({ verdict: 'wrong', tactic: null, form: 'let_go' });
  });

  it('something else: both picked (or not a move), from the whole vocabulary', () => {
    expect(judge(c({ pick: 'other', tactic: 'disrupt' }), read, null)).toBeNull();
    expect(judge(c({ pick: 'other', tactic: 'disrupt', form: 'jump' }), read, null)).toMatchObject({ verdict: 'wrong', tactic: 'disrupt', form: 'jump', pick: 'other' });
    expect(judge(c({ pick: 'other', noMove: true }), read, 'hold')).toMatchObject({ verdict: 'no-move', pick: 'other' });
    expect(judge(c({ pick: 'unsure' }), read, 'hold')).toMatchObject({ verdict: 'unsure', tactic: null });
    expect(judge(c({}), read, 'hold')).toBeNull();
  });

  it('keeps who said what in the tail', () => {
    const r = { model: 'm', t0: 1, t1: 9, read: 'joint/push', ...judge(c({ pick: 'wattson' }), read, 'attack')! };
    expect(reviewTail(r)).toBe('#review model=m seg=1-9 verdict=wrong tactic=escape form=none read=joint/push wattson=attack pick=wattson');
    expect(parseReview(reviewTail(r))).toEqual({ ...r, form: null });
  });
});

describe('timing corrections', () => {
  it('are fields in the tail: start and end, race seconds, only when marked', () => {
    const r: Review = { model: 'm', t0: 1295, t1: 1322, verdict: 'wrong', tactic: null, form: 'let_go', read: 'chase/jump', wattson: 'dropped', pick: 'wattson', start: 1262, end: 1330 };
    expect(reviewTail(r)).toMatch(/ pick=wattson start=1262 end=1330$/);
    expect(parseReview(reviewTail(r))).toEqual(r);
    const { start: _s, end: _e, ...plain } = r;
    expect(reviewTail(plain)).not.toMatch(/start=|end=/);
    expect(parseReview(reviewTail({ ...plain, start: 1700 }))).toMatchObject({ start: 1700 });
  });
});
