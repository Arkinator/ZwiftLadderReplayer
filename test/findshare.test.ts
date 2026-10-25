import { afterEach, describe, expect, it, vi } from 'vitest';
import { findScoutShare, packScout, SCOUT_VERSION, type SharedScout } from '../src/kernel/share/gist';

const report = (id: number) => ({ v: SCOUT_VERSION, lineup: { kind: 'fixture', id, teams: { home: { name: 'SZ Måne' }, away: { name: 'Coalition' } }, riders: [] }, profiles: [], digests: [], scouted: [1], settings: { perRider: 5, days: 90 }, mine: 'home', notes: [] }) as unknown as SharedScout;

afterEach(() => vi.unstubAllGlobals());

describe('findScoutShare', () => {
  it("finds the user's newest scouting gist of the fixture, checking the report inside", async () => {
    const gist = (id: string, description: string, updated_at: string, file = 'scout.zrs') => ({ id, description, updated_at, owner: { login: 'me' }, files: { [file]: { raw_url: '' } } });
    const list = [
      gist('a'.repeat(32), 'Scouting SZ Måne vs Coalition · 4 Oct', '2026-10-04T10:00:00Z'), // another fixture of the same teams
      gist('b'.repeat(32), 'Scouting SZ Måne vs Coalition · 4 Oct', '2026-10-03T10:00:00Z'),
      gist('c'.repeat(32), 'Scouting Other vs Coalition', '2026-10-05T10:00:00Z'),
      gist('d'.repeat(32), 'A race', '2026-10-05T10:00:00Z', 'race.zra'),
    ];
    const content: Record<string, string> = { ['a'.repeat(32)]: await packScout(report(7)), ['b'.repeat(32)]: await packScout(report(42)) };
    const fetched: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      fetched.push(url);
      const id = /\/gists\/([0-9a-f]+)$/.exec(url)?.[1];
      const body = id ? { id, owner: { login: 'me' }, files: { 'scout.zrs': { content: content[id], raw_url: '' } } } : list;
      return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    });
    const f = await findScoutShare({ token: 't', login: 'me' }, 'fixture', 42, ['SZ Måne', 'Coalition']);
    expect(f?.gist).toEqual({ owner: 'me', id: 'b'.repeat(32) });
    expect(f?.snap.lineup.id).toBe(42);
    expect(fetched.some((u) => u.includes('c'.repeat(32)) || u.includes('d'.repeat(32)))).toBe(false);
    expect(await findScoutShare({ token: 't', login: 'me' }, 'fixture', 99, ['SZ Måne', 'Coalition'])).toBeNull();
  });
});
