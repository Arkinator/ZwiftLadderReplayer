import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseProfile } from '../src/kernel/ladder/profile';
import { parseReplay } from '../src/kernel/ladder/replay';
import { ladderPath } from '../src/kernel/ladder/routes';
import type { ProfileRace, RiderProfile } from '../src/kernel/model/types';
import type { Fetcher } from '../src/kernel/pages/link';
import { Pages } from '../src/kernel/pages/pages';
import { racesToScout, runScout } from '../src/kernel/scout/run';

const NOW = Date.parse('2026-10-04T12:00:00Z');

function profile(id: number, races: [eventId: number | null, date: string][]): RiderProfile {
  return {
    id, name: `Rider ${id}`, category: null, categoryWomen: null, country: null, heightCm: null, racingAge: null,
    weightKg: [], ftp: [], zftp: [], zmap: [], vo2max: [], racingScore: [], velo1: [], velo2: [], wkg5min: [],
    races: races.map(([eventId, date], k) => ({ resultId: k, eventId, date, team: 'T', opponent: 'O', route: '', world: '', result: null, teamScore: null, opponentScore: null, position: null, points: null, avgWkg: null, avgHr: null, curveWkg: {}, curveW: {} }) satisfies ProfileRace),
  };
}

describe('racesToScout', () => {
  const profiles = new Map([
    [1, profile(1, [[11, '2026-10-01'], [12, '2026-09-20'], [null, '2026-09-15'], [13, '2026-06-01']])],
    [2, profile(2, [[12, '2026-09-20'], [14, '2026-09-10']])],
  ]);

  it('takes each rider\'s last races, shares races ridden together, newest first', () => {
    expect(racesToScout({ riders: [1, 2], perRider: 2, days: null, before: null }, profiles, NOW)).toEqual([11, 12, 14]);
  });

  it('keeps to the window and to races before the fixture', () => {
    expect(racesToScout({ riders: [1], perRider: 9, days: 30, before: null }, profiles, NOW)).toEqual([11, 12]);
    expect(racesToScout({ riders: [1], perRider: 9, days: null, before: '2026-10-01' }, profiles, NOW)).toEqual([12, 13]);
  });

  it('skips riders without a profile', () => {
    expect(racesToScout({ riders: [3], perRider: 5, days: null, before: null }, profiles, NOW)).toEqual([]);
  });
});

describe('runScout without pages', () => {
  const failing: Fetcher = { fetch: (path) => Promise.reject(new Error(`${path}: HTTP 500`)) };

  it('notes each profile that fails, by name, and fetches no replays', async () => {
    const res = await runScout(new Pages(failing, { parallel: 4, gapMs: 0 }), {
      riders: [1, 2], profileIds: [1, 2], perRider: 3, days: null, before: null, nameOf: (id) => `Rider ${id}`,
    });
    expect(res.stopped).toBe(false);
    expect(res.profiles.size).toBe(0);
    expect(res.digests).toEqual([]);
    expect(res.notes).toEqual(['Profile of Rider 1: /profile/1: HTTP 500', 'Profile of Rider 2: /profile/2: HTTP 500']);
  });

  it('stops quietly when aborted', async () => {
    const ctl = new AbortController();
    const slow: Fetcher = { fetch: () => new Promise(() => {}) };
    const run = runScout(new Pages(slow, { parallel: 1, gapMs: 0 }), {
      riders: [1, 2], profileIds: [1, 2], perRider: 3, days: null, before: null, nameOf: String,
    }, {}, ctl.signal);
    ctl.abort();
    const res = await run;
    expect(res.stopped).toBe(true);
    expect(res.notes).toEqual([]);
  });
});

// Saved pages hold personal data, so they stay out of git; skip without them.
const root = new URL('../', import.meta.url);
const saved = existsSync(root) ? readdirSync(root) : [];
const RIDERS = saved.filter((f) => /^rider\d.*\.html$/.test(f));
const REPLAYS = saved.filter((f) => /^replay\w+\.html$/.test(f));

describe.skipIf(!RIDERS.length || !REPLAYS.length)('runScout over saved pages', () => {
  const pages = new Map<string, string>();
  for (const f of RIDERS) {
    const html = readFileSync(new URL(f, root), 'utf8');
    pages.set(ladderPath.profile(parseProfile(html).id), html);
  }
  for (const f of REPLAYS) {
    const html = readFileSync(new URL(f, root), 'utf8');
    pages.set(ladderPath.replay(parseReplay(html).eventId), html);
  }
  const saved: Fetcher = { fetch: async (path) => { const html = pages.get(path); if (!html) throw new Error(`${path}: HTTP 404`); return html; } };
  const ids = [...pages.keys()].filter((p) => p.startsWith('/profile/')).map((p) => Number(p.split('/')[2]));

  it('loads every profile, digests the saved replays and counts the rest as missing', async () => {
    const digested: number[] = [];
    const res = await runScout(new Pages(saved, { parallel: 4, gapMs: 0 }), {
      riders: ids, profileIds: ids, perRider: 50, days: null, before: null, nameOf: String,
    }, { digests: (ds) => digested.push(...ds.map((d) => d.eventId)) });
    expect(res.profiles.size).toBe(ids.length);
    expect(res.digests.map((d) => d.eventId)).toEqual(digested);
    for (const d of res.digests) expect(ids).toContain(d.rider);
    const wanted = racesToScout({ riders: ids, perRider: 50, days: null, before: null }, res.profiles);
    const missing = wanted.filter((e) => !pages.has(ladderPath.replay(e))).length;
    if (missing) expect(res.notes[0]).toBe(`${missing} of ${wanted.length} replays aren't available on the ladder site; those races are left out.`);
    expect(res.notes.slice(missing ? 1 : 0)).toEqual([]);
  });
});
