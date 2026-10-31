import { describe, expect, it } from 'vitest';
import { noteBody, parseNoteBody } from '../src/kernel/share/gist';
import { parseReview, reviewTail, type Review } from '../src/features/replay/Review';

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
