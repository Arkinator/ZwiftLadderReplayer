import { describe, expect, it } from 'vitest';
import { noteBody, parseNoteBody } from '../src/kernel/share/gist';
import type { Action } from '../src/features/replay/actions';
import { lanes, stepMove } from '../src/features/replay/MoveReview';
import { judge, parseReview, reviewForm, reviewTail, type Choice, type Review } from '../src/features/replay/Review';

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

describe('the move review window', () => {
  const act = (id: string, rider: number, t0: number, t1: number, type = 'escape') => ({ id, rider, t0, t1, type, move: { model: 'm', vocab: 'v0', form: 'jump', formP: 1, tactic: type, tacticP: 0.9, src: 'rise' } }) as unknown as Action;

  it('stacks overlapping moves on lanes', () => {
    const l = lanes([act('a', 1, 10, 40), act('b', 1, 20, 30), act('c', 1, 45, 50), act('d', 1, 25, 60)]);
    expect([l.get('a'), l.get('b'), l.get('c'), l.get('d')]).toEqual([0, 1, 0, 2]);
  });

  it('steps through the moves with a tactic in race order, past the reviewed ones when asked', () => {
    const all = [act('a', 2, 10, 20), act('b', 1, 10, 20), act('plain', 1, 15, 25, 'move'), act('c', 1, 30, 40)];
    expect(stepMove(all, [], false, null, 0, 1)!.id).toBe('b');
    expect(stepMove(all, [], false, all[1], 0, 1)!.id).toBe('a');
    expect(stepMove(all, [], false, all[0], 0, 1)!.id).toBe('c');
    expect(stepMove(all, [], false, all[3], 0, -1)!.id).toBe('a');
    const note = { id: 1, author: 'x', avatar: '', at: '', t: 10, rider: 2, text: '#review model=m seg=10-20 verdict=right tactic=escape form=jump' };
    expect(stepMove(all, [note], true, all[1], 0, 1)!.id).toBe('c');
  });
});

describe('editing a saved review', () => {
  it('puts it back in the form: row, what it was, marks and the note without its tail', () => {
    const text = 'held the gap\n#review model=m seg=1416-1445 verdict=wrong tactic=gap_control form=push read=none/push wattson=solo pick=other start=1410';
    expect(reviewForm(parseReview(text)!, text)).toEqual({
      choice: { pick: 'other', tactic: 'gap_control', form: 'push', noMove: false }, marks: { start: 1410 }, tags: { also: [], quality: [] }, text: 'held the gap',
    });
  });

  it('reads the first reviews (no pick) by their verdict', () => {
    const old = (v: string, rest = '') => { const t = `#review model=m seg=1-9 verdict=${v} ${rest} read=a/b`; return reviewForm(parseReview(t)!, t).choice; };
    expect(old('right', 'tactic=pull form=tempo').pick).toBe('model');
    expect(old('unsure', 'tactic=none form=none').pick).toBe('unsure');
    expect(old('wrong', 'tactic=sprint form=jump')).toEqual({ pick: 'other', tactic: 'sprint', form: 'jump', noMove: false });
    expect(old('no-move', 'tactic=none form=none')).toEqual({ pick: 'other', tactic: null, form: null, noMove: true });
  });
});

describe('more than one tag', () => {
  it('keeps a second tactic and how it went, and reads them back', () => {
    const r: Review = { model: 'm', t0: 660, t1: 690, verdict: 'right', tactic: 'escape', form: 'jump', read: 'escape/jump', pick: 'model', also: ['abort'], quality: ['half_hearted', 'wasted'] };
    expect(reviewTail(r)).toMatch(/ pick=model also=abort quality=half_hearted,wasted$/);
    expect(parseReview(reviewTail(r))).toEqual(r);
    const t = 'started it, stopped on purpose\n' + reviewTail(r);
    expect(reviewForm(parseReview(t)!, t).tags).toEqual({ also: ['abort'], quality: ['half_hearted', 'wasted'] });
    // Without them the tail is as before.
    expect(reviewTail({ ...r, also: [], quality: undefined })).not.toMatch(/also=|quality=/);
  });
});
