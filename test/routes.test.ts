import { describe, expect, it } from 'vitest';
import { isResultPage, replayOfResult } from '../src/kernel/ladder/result';
import { kindOfPage } from '../src/kernel/ladder/sniff';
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

  it('opens a viewer page for each page the bookmarklet starts on', () => {
    expect(viewerOf('/flybyfitfiles/1')).toBe('replay.html');
    expect(viewerOf('/fixture/1')).toBe('fixture.html');
    expect(viewerOf('/teamView/435')).toBe('team.html');
    expect(viewerOf('/profile/1')).toBe('rider.html');
    expect(VIEWER_PAGES).toEqual(['index.html', 'replay.html', 'fixture.html', 'team.html', 'rider.html']);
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

describe('fixture result pages', () => {
  it('start the replay viewer, once in the build', () => {
    expect(kindOf('/result/17340')).toBe('replay');
    expect(viewerOf('/result/17340')).toBe('replay.html');
    expect(START_PATH.test('/result/17340')).toBe(true);
    expect(PAGE_PATH.test(ladderPath.result(17340))).toBe(true);
    expect(new Set(VIEWER_PAGES).size).toBe(VIEWER_PAGES.length);
  });

  it('find the replay a result page links to', () => {
    const page = '<!-- saved from url=(0044)https://ladder.cycleracing.club/result/17340 -->\n<a class="btn" href="https://zwiftracing.app/events/5716888">ZwiftRacing</a>\n<a class="btn" href="https://ladder.cycleracing.club/flybyfitfiles/5716888" target="_blank">Replay</a>';
    expect(isResultPage(page)).toBe(true);
    expect(replayOfResult(page)).toBe(5716888);
    expect(kindOfPage(page)).toBe('replay');
    expect(replayOfResult('<a href="https://ladder.cycleracing.club/result/1">x</a>')).toBeNull();
  });
});
