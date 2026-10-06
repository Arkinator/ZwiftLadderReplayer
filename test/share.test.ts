import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../src/kernel/ladder/replay';
import { fromBase85, gistOf, noteBody, packScout, packShare, parseNoteBody, shareLink, slimReplay, toBase85, unpackScout, unpackShare, SCOUT_VERSION, SHARE_VERSION, type SharedScout } from '../src/kernel/share/gist';

// Saved replay pages hold other riders' personal data, so they stay out of git; skip without them.
const page = new URL('../replay1.html', import.meta.url);

describe('shared race', () => {
  it.skipIf(!existsSync(page))('reads the same from the packed share as from the whole page, at about a third of its size', async () => {
    const html = readFileSync(page, 'utf8');
    const a = parseReplay(html);
    const packed = await packShare({ v: SHARE_VERSION, eventId: a.eventId, replay: slimReplay(html), profiles: [], corrections: {} });
    const b = parseReplay((await unpackShare(packed)).replay);
    expect(b.eventId).toBe(a.eventId);
    expect(b.teams).toEqual(a.teams);
    expect(b.riders.some((r) => r.isViewer)).toBe(false);
    expect(b.riders.map((r) => [r.id, r.finishPos])).toEqual(a.riders.map((r) => [r.id, r.finishPos]));
    for (const [i, r] of a.riders.entries()) expect(Math.abs((b.riders[i].lineTime ?? 0) - (r.lineTime ?? 0))).toBeLessThan(0.01);
    for (const [i, r] of a.riders.entries()) {
      const s = r.stream, t = b.riders[i].stream;
      if (!s || !t) { expect(t).toBe(s); continue; }
      // Series to the ladder's 3 decimals, under its float noise.
      for (const key of ['power', 'hr', 'd', 't'] as const) expect(Math.max(...Array.from(s[key], (x, k) => Math.abs(x - t[key][k])))).toBeLessThan(0.01);
      expect(Math.max(...Array.from(s.x, (x, k) => Math.abs(x - t.x[k])))).toBeLessThan(0.01);
    }
    expect(Math.abs(b.course.total - a.course.total)).toBeLessThan(0.01);
    // The page gzipped and in base64 was 625 kB.
    expect(packed.length).toBeLessThan(220_000);
  });

  it('base85 round-trips any bytes', () => {
    for (const n of [0, 1, 2, 3, 4, 5, 255, 1000]) {
      const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 167 + 13) % 256);
      const text = toBase85(bytes);
      expect(text).not.toMatch(/["\\\s]/);
      expect(Array.from(fromBase85(text))).toEqual(Array.from(bytes));
    }
  });

  it('round-trips profiles and corrections', async () => {
    const replay = '<script>\nLadder.riders = {"5":{"timeInSec":[0,1,2],"syncTimeInSec":[0,1,2],"latlng":[[55.1234567,-5.1],[55.1234577,-5.2]],"powerInWatts":[100,null,3.5],"heartRate":[150.25,165.6170000000002],"hadErrors":false}};\nLadder.home = [5];\n</script>\n';
    const s = { v: SHARE_VERSION, eventId: 7, replay, profiles: [], corrections: { 12: { 3: 250 } } };
    const back = await unpackShare(await packShare(s));
    expect(back).toEqual({ ...s, replay: replay.replace('165.6170000000002', '165.617'), corrections: { '12': { '3': 250 } } });
  });

  it('round-trips a scouting report', async () => {
    const s = { v: SCOUT_VERSION, lineup: { kind: 'fixture', id: 42, teams: { home: { name: 'A' }, away: { name: 'B' } }, riders: [] }, profiles: [], digests: [], scouted: [1, 2], settings: { perRider: 5, days: 90 }, mine: 'home', notes: ['x'] } as unknown as SharedScout;
    expect(await unpackScout(await packScout(s))).toEqual(s);
    await expect(unpackScout(await packShare({ v: SHARE_VERSION, eventId: 1, replay: '<script>\n</script>\n', profiles: [], corrections: {} }))).rejects.toThrow(/scouting report/);
  });

  it('reads links', () => {
    const g = { owner: 'some-one', id: 'aa0123456789abcdef0123456789abcd' };
    expect(gistOf(new URL(shareLink(g, 'https://example.org/ladderReplay/replay.html')).hash)).toEqual(g);
    expect(shareLink(g, 'https://example.org/ladderReplay/index.html')).toBe(`https://example.org/ladderReplay/replay.html#gist=some-one/${g.id}`);
    expect(shareLink(g, 'https://example.org/ladderReplay/replay.html', 'fixture')).toBe(`https://example.org/ladderReplay/fixture.html#gist=some-one/${g.id}`);
    expect(gistOf('#gist=../evil')).toBeNull();
    expect(gistOf('')).toBeNull();
  });

  it('keeps a note\'s moment and rider in its text', () => {
    expect(noteBody({ t: 754.6, rider: null, text: 'went too early' })).toBe('@12:34 went too early');
    expect(parseNoteBody('@12:34 went too early')).toEqual({ t: 754, rider: null, text: 'went too early' });
    const body = noteBody({ t: 3725, rider: { id: 5871, name: 'A [Schleck] Day' }, text: 'x [1]: y' });
    expect(body).toBe('@1:02:05 A Schleck Day [5871]: x [1]: y');
    expect(parseNoteBody(body)).toEqual({ t: 3725, rider: 5871, text: 'x [1]: y' });
    expect(noteBody({ t: null, rider: { id: 1, name: 'a' }, text: 'whole race' })).toBe('whole race');
    expect(parseNoteBody('just a note')).toEqual({ t: null, rider: null, text: 'just a note' });
  });
});
