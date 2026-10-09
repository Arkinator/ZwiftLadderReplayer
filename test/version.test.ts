import { describe, expect, it } from 'vitest';
import { normalizeDigest, CURVE_BINS } from '../src/kernel/scout/digest';
import { Pages } from '../src/kernel/pages/pages';
import { BOOKMARKLET_ID, BUILD, bookmarkletVersion } from '../src/kernel/version';
import { zwiftPath } from '../src/kernel/zwift/routes';
import { zpPath } from '../src/kernel/zwiftpower/routes';
import { remoteOf } from '../src/shell/start';
// @ts-expect-error plain JS helper shared with the CLI
import { bookmarkletId, bookmarkletSource } from '../scripts/bookmarklet-page.mjs';

describe('versions', () => {
  it('knows this build and the bookmarklet it makes', () => {
    expect(BUILD).toMatch(/\S/);
    expect(BOOKMARKLET_ID).toBe(bookmarkletId());
    expect(BOOKMARKLET_ID).toMatch(/^\d+\+[0-9a-f]{8}$/);
    expect(bookmarkletVersion(BOOKMARKLET_ID)).toBeGreaterThanOrEqual(8);
  });

  it('builds the bookmarklet with its id, sent in its hello with what it fetches', () => {
    const src = bookmarkletSource() as string;
    expect(src).toContain(`const BUILD = '${BOOKMARKLET_ID}';`);
    expect(src).not.toMatch(/__BOOKMARKLET_ID__/);
    expect(src).toMatch(/build: BUILD, allowed: allowed\.source/);
    expect(() => new Function(src.replace('__VIEWER_URL__', 'https://example.com/'))).not.toThrow();
  });

  it('refuses what a bookmarklet said it won\'t fetch, and what older versions never did', () => {
    const now = remoteOf({ type: 'zra-hello', version: 8, page: '/', build: BOOKMARKLET_ID, allowed: '^\\/api\\/public\\/events\\/\\d+$' });
    expect(now(zwiftPath.event(1))).toBe(true);
    expect(now(zwiftPath.entrants(1, 0))).toBe(false);
    const v4 = remoteOf({ type: 'zra-hello', version: 4, page: '/' });
    expect(v4(zwiftPath.activities(1, 0))).toBe(true);
    expect(v4(zwiftPath.entrants(1, 0))).toBe(false);
    expect(v4(zpPath.results(1))).toBe(false);
    expect(remoteOf({ type: 'zra-hello', version: 3, page: '/' })(zwiftPath.activities(1, 0))).toBe(false);
    expect(remoteOf({ type: 'zra-hello', version: 7, page: '/' })(zpPath.results(1))).toBe(true);
  });

  it('asks the source whether it can fetch a page', () => {
    expect(new Pages(null).can('/x')).toBe(false);
    expect(new Pages({ fetch: async () => '' }).can('/x')).toBe(true);
    expect(new Pages({ fetch: async () => '', can: (p) => p === '/a' }).can('/b')).toBe(false);
  });

  it('fills in digests shared before they had today\'s fields', () => {
    const d = normalizeDigest({ eventId: 1, rider: 2, attacks: [], date: '2026-01-01' });
    expect(d.holds).toEqual([]);
    expect(d.chases).toEqual([]);
    expect(d.pressure).toEqual([]);
    expect(d.curve.hr).toHaveLength(CURVE_BINS);
    expect(d.curve.wbalPct.every((v) => v === null)).toBe(true);
    expect(d.date).toBe('2026-01-01');
  });
});
