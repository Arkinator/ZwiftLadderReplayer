import { afterEach, describe, expect, it, vi } from 'vitest';
import { addNote, badToken, deleteShare, fetchNotes, findScoutShare, listShares, packScout, SCOUT_VERSION, type SharedScout } from '../src/kernel/share/gist';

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

describe('listShares and deleteShare', () => {
  it("lists the user's races and scouting reports, newest change first, and deletes one", async () => {
    const gist = (id: string, description: string, updated_at: string, file: string, comments = 0) => ({ id, description, created_at: '2026-10-01T10:00:00Z', updated_at, comments, owner: { login: 'me' }, files: { [file]: { raw_url: '' } } });
    const list = [
      gist('a'.repeat(32), 'Jarvis Seaside Sprint · 26 Oct', '2026-10-26T10:00:00Z', 'race.zra', 3),
      gist('b'.repeat(32), 'Scouting SZ Måne vs Coalition · 4 Oct', '2026-10-27T10:00:00Z', 'scout.zrs'),
      gist('c'.repeat(32), 'Scouting Coalition', '2026-10-02T10:00:00Z', 'scout.zrs'),
      gist('d'.repeat(32), 'Some other gist', '2026-10-28T10:00:00Z', 'notes.md'),
    ];
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      if (init?.method === 'DELETE') return new Response(null, { status: 204 });
      return new Response(JSON.stringify(list), { status: 200, headers: { 'content-type': 'application/json' } });
    });
    const me = { token: 't', login: 'me' };
    const got = await listShares(me);
    expect(got.map((x) => [x.gist.id[0], x.page, x.notes])).toEqual([['b', 'fixture', 0], ['a', 'replay', 3], ['c', 'team', 0]]);
    await deleteShare(me, got[1].gist);
    expect(calls.at(-1)).toBe(`DELETE https://api.github.com/gists/${'a'.repeat(32)}`);
  });
});

describe('a token GitHub turns down', () => {
  it('reads the notes without it, and says so when writing', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      const auth = new Headers(init?.headers).get('authorization');
      calls.push(`${init?.method ?? 'GET'} ${auth ? 'token' : 'none'}`);
      if (auth) return new Response(JSON.stringify({ message: 'Bad credentials' }), { status: 401 });
      return new Response(JSON.stringify([{ id: 1, body: '@1:05 hi', created_at: '2026-10-01T10:00:00Z', user: { login: 'x', avatar_url: '' } }]), { status: 200 });
    });
    const me = { token: 'old', login: 'me' };
    const g = { owner: 'x', id: 'a'.repeat(32) };
    expect((await fetchNotes(g, me)).map((n) => [n.t, n.text])).toEqual([[65, 'hi']]);
    expect(calls).toEqual(['GET token', 'GET none']);
    const e = await addNote(g, me, { t: null, rider: null, text: 'hi' }).catch((x: unknown) => x);
    expect(badToken(e)).toBe(true);
    expect((e as Error).message).toMatch(/no longer accepts the token saved for/);
  });
});
