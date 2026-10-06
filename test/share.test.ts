import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../src/kernel/ladder/replay';
import { gistOf, noteBody, packShare, parseNoteBody, shareLink, slimReplay, unpackShare, SHARE_VERSION } from '../src/kernel/share/gist';

// Saved replay pages hold other riders' personal data, so they stay out of git; skip without them.
const page = new URL('../replay1.html', import.meta.url);

describe('shared race', () => {
  it.skipIf(!existsSync(page))('reads the same from the slimmed page as from the whole one, and packs small', async () => {
    const html = readFileSync(page, 'utf8');
    const slim = slimReplay(html);
    const a = parseReplay(html), b = parseReplay(slim);
    expect(b.eventId).toBe(a.eventId);
    expect(b.teams).toEqual(a.teams);
    expect(b.riders.map((r) => [r.id, r.lineTime, r.stream?.power.length])).toEqual(a.riders.map((r) => [r.id, r.lineTime, r.stream?.power.length]));
    expect(b.riders.some((r) => r.isViewer)).toBe(false);
    const packed = await packShare({ v: SHARE_VERSION, eventId: a.eventId, replay: slim, profiles: [], corrections: {} });
    expect(packed.length).toBeLessThan(html.length / 2);
    expect((await unpackShare(packed)).replay).toBe(slim);
  });

  it('round-trips profiles and corrections', async () => {
    const s = { v: SHARE_VERSION, eventId: 7, replay: '<script></script>', profiles: [], corrections: { 12: { 3: 250 } } };
    expect(await unpackShare(await packShare(s))).toEqual({ ...s, corrections: { '12': { '3': 250 } } });
  });

  it('reads links', () => {
    const g = { owner: 'some-one', id: 'aa0123456789abcdef0123456789abcd' };
    expect(gistOf(new URL(shareLink(g, 'https://example.org/ladderReplay/replay.html')).hash)).toEqual(g);
    expect(shareLink(g, 'https://example.org/ladderReplay/index.html')).toBe(`https://example.org/ladderReplay/replay.html#gist=some-one/${g.id}`);
    expect(gistOf('#gist=../evil')).toBeNull();
    expect(gistOf('')).toBeNull();
  });

  it('keeps a note\'s moment in its text', () => {
    expect(noteBody(754.6, 'went too early')).toBe('@12:34 went too early');
    expect(parseNoteBody('@12:34 went too early')).toEqual({ t: 754, text: 'went too early' });
    expect(parseNoteBody(noteBody(3725, 'x'))).toEqual({ t: 3725, text: 'x' });
    expect(parseNoteBody('just a note')).toEqual({ t: null, text: 'just a note' });
  });
});
