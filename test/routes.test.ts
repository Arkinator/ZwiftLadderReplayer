import { describe, expect, it } from 'vitest';
import { kindOf, ladderPath, PAGE_PATH, ROUTES, START_PATH, VIEWER_PAGES, viewerOf } from '../src/kernel/ladder/routes';
// @ts-expect-error plain JS helper shared with the CLI
import { installPage } from '../scripts/bookmarklet-page.mjs';

describe('ladder routes', () => {
  it('names the kind of every ladder path', () => {
    expect(kindOf('/flybyfitfiles/5719825')).toBe('replay');
    expect(kindOf('/fixture/17117')).toBe('fixture');
    expect(kindOf('/teamView/SRT%20Surfers')).toBe('team');
    expect(kindOf('/profile/123')).toBe('profile');
    expect(kindOf('/logout')).toBeNull();
    expect(kindOf('/fixture/17117/x')).toBeNull();
  });

  it('opens a viewer page for each page the bookmarklet starts on, and none for profiles', () => {
    expect(viewerOf('/flybyfitfiles/1')).toBe('replay.html');
    expect(viewerOf('/fixture/1')).toBe('fixture.html');
    expect(viewerOf('/teamView/435')).toBe('team.html');
    expect(viewerOf('/profile/1')).toBeNull();
    expect(VIEWER_PAGES).toEqual(['index.html', 'replay.html', 'fixture.html', 'team.html']);
    for (const r of ROUTES) expect(START_PATH.test(ladderPathFor(r.kind))).toBe(r.viewer !== null);
  });

  it('builds paths the routes accept', () => {
    expect(PAGE_PATH.test(ladderPath.team('SZ Måne'))).toBe(true);
    expect(ladderPath.team('SRT Surfers')).toBe('/teamView/SRT%20Surfers');
  });

  it('puts the same paths into the bookmarklet', () => {
    const page = installPage('https://example.com/race-replay/') as string;
    const source = JSON.parse(/const SOURCE = (.*);\n/.exec(page)![1]) as string;
    expect(source).toContain(`const PAGE = ${PAGE_PATH};`);
    expect(source).toContain(`const START = ${START_PATH};`);
    expect(source).not.toMatch(/__(PAGE|START)_PATH__/);
    expect(() => new Function(source)).not.toThrow();
  });
});

function ladderPathFor(kind: string): string {
  return kind === 'team' ? ladderPath.team('A Team') : (ladderPath as unknown as Record<string, (n: number) => string>)[kind](1);
}
