import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyzeRace, type Analysis, type RiderState } from '../src/kernel/analysis';
import { DEFAULT_CONFIG, versionOf } from '../src/kernel/analysis/config';
import { withEnergy } from '../src/kernel/model/wbal';
import type { RaceData, RiderProfile } from '../src/kernel/model/types';
import { attachProfiles, parseProfile } from '../src/kernel/ladder/profile';
import { parseReplay } from '../src/kernel/ladder/replay';
import { unpackShare } from '../src/kernel/share/gist';

// Saved pages hold other riders' personal data, so they stay out of git; skip without them.
const root = new URL('../', import.meta.url);
const profiles: RiderProfile[] = readdirSync(root).filter((f) => /^rider.+\.html$/.test(f)).map((f) => parseProfile(readFileSync(new URL(f, root), 'utf8')));

const ids = (a: Analysis) => new Set(a.events.map((e) => e.id));

/** A saved replay page, or a shared race (.zra). */
async function race(name: string): Promise<RaceData | null> {
  const url = new URL(name, root);
  if (!existsSync(url)) return null;
  const text = readFileSync(url, 'utf8');
  const p = parseReplay(name.endsWith('.zra') ? (await unpackShare(text)).replay : text);
  return { ...p, riders: withEnergy(attachProfiles(p.riders, profiles, p.date), p.date) };
}

describe('analysis invariants', async () => {
  for (const name of ['replay1.html', 'replay3.html', 'replayOld1.html']) {
    const r = await race(name);
    describe.skipIf(!r)(name, () => {
      const a = analyzeRace(r!);

      it('is deterministic', () => {
        expect(JSON.stringify(analyzeRace(r!))).toBe(JSON.stringify(a));
      });

      it('gives every racing second exactly one state', () => {
        for (const s of a.summary) {
          const runs = a.states[s.rider];
          for (let k = 1; k < runs.length; k++) expect(runs[k].t0).toBeGreaterThan(runs[k - 1].t1);
          const covered = runs.reduce((n, x) => n + x.t1 - x.t0 + 1, 0);
          const counted = Object.values(s.states).reduce((n, x) => n + x.seconds, 0);
          expect(covered).toBe(counted);
          expect(covered).toBe(s.window[1] - s.window[0] + 1);
        }
      });

      it('ties every event to a time window inside the race', () => {
        const ids = new Set<string>();
        for (const e of a.events) {
          expect(e.t0).toBeGreaterThanOrEqual(0);
          expect(e.t1).toBeGreaterThanOrEqual(e.t0);
          expect(e.t1).toBeLessThanOrEqual(a.race.durationS);
          expect(ids.has(e.id)).toBe(false);
          ids.add(e.id);
        }
        for (const i of a.interpretations) for (const id of i.events) expect(ids.has(id)).toBe(true);
      });

      it('splits the finish into sprint groups that arrived together', () => {
        for (const g of a.finalSprint?.groups ?? []) {
          expect(g.riders.length).toBeGreaterThan(1);
          g.riders.forEach((x, k) => {
            expect(x.gapS).toBeGreaterThanOrEqual(0);
            if (k) expect(x.finishT - g.riders[k - 1].finishT).toBeLessThanOrEqual(a.config.finalSprint.arriveGapS);
            if (x.jump) expect(ids(a).has(x.jump.event)).toBe(true);
          });
        }
      });
    });
  }

  it('changes the version when a threshold changes', () => {
    const tweaked = { ...DEFAULT_CONFIG, surge: { ...DEFAULT_CONFIG.surge, startRatio: 1.6 } };
    expect(versionOf(tweaked)).not.toBe(versionOf(DEFAULT_CONFIG));
    expect(versionOf({ ...DEFAULT_CONFIG })).toBe(versionOf(DEFAULT_CONFIG));
  });
});

// Hand labels: test/labels/*.json, format in analysis.md. Each file names a replay in the project
// root; labelled states and events must match what the analysis finds.

interface Labels {
  replay: string;
  minStateAgreement?: number;
  states?: { rider: number; from: string; to: string; state: RiderState }[];
  events?: { rider: number; type: string; at: string; tolS?: number }[];
  noEvents?: { rider: number; from: string; to: string; types: string[] }[];
  readings?: { rider: number; type: string; from: string; to?: string; tolS?: number }[];
  noReadings?: { rider: number; from: string; to: string; types: string[] }[];
  solo?: { rider: number; at: string; side: 'dropped' | 'away' }[];
  /** Losing the group: a gap opening the rider is behind, from the last second on its wheel. */
  lost?: { rider: number; at: string }[];
  /** Never alone for a solo spell in the stretch: in a group the whole time. */
  noSolo?: { rider: number; from: string; to: string }[];
}

const labelDir = new URL('labels/', import.meta.url);
const labelFiles = existsSync(labelDir) ? readdirSync(labelDir).filter((f) => f.endsWith('.json')) : [];

/** "12:34" or "1:02:03" → seconds. */
function secs(s: string): number {
  return s.split(':').reduce((acc, p) => acc * 60 + Number(p), 0);
}

describe.skipIf(!labelFiles.length)('hand labels', async () => {
  for (const f of labelFiles) {
    const labels = JSON.parse(readFileSync(new URL(f, labelDir), 'utf8')) as Labels;
    const r = await race(labels.replay);
    describe.skipIf(!r)(f, () => {
      const a: Analysis = analyzeRace(r!);
      const stateAt = (rider: number, t: number) => a.states[rider]?.find((x) => x.t0 <= t && t <= x.t1)?.state ?? null;

      it.skipIf(!labels.states?.length)('matches the labelled states', () => {
        let agree = 0, total = 0;
        const misses: string[] = [];
        for (const l of labels.states!) {
          for (let t = secs(l.from); t <= secs(l.to); t++) {
            total++;
            const got = stateAt(l.rider, t);
            if (got === l.state) agree++;
            else if (misses.length < 20) misses.push(`${l.rider} ${t}s: labelled ${l.state}, got ${got}`);
          }
        }
        expect(agree / total, misses.join('\n')).toBeGreaterThanOrEqual(labels.minStateAgreement ?? 0.9);
      });

      it.skipIf(!labels.events?.length)('finds every labelled event', () => {
        for (const l of labels.events!) {
          const at = secs(l.at), tol = l.tolS ?? 5;
          const hit = a.events.find((e) => e.rider === l.rider && e.type === l.type && e.t0 <= at + tol && e.t1 >= at - tol);
          expect(hit, `${l.type} by ${l.rider} at ${l.at}`).toBeTruthy();
        }
      });

      it.skipIf(!labels.noEvents?.length)('finds nothing where the labels say nothing happened', () => {
        for (const l of labels.noEvents!) {
          const extra = a.events.filter((e) => e.rider === l.rider && l.types.includes(e.type) && e.t0 <= secs(l.to) && e.t1 >= secs(l.from));
          expect(extra.map((e) => e.id), `${l.rider} ${l.from}–${l.to}`).toEqual([]);
        }
      });

      // A labelled reading needs one reading of that type starting at `from` (± tolS) and, with
      // `to`, lasting until then (± tolS): one effort, not two.
      it.skipIf(!labels.readings?.length)('reads the labelled moves the same way', () => {
        for (const l of labels.readings!) {
          const from = secs(l.from), tol = l.tolS ?? 5;
          const hit = a.interpretations.find((i) => i.rider === l.rider && i.type === l.type && Math.abs(i.t0 - from) <= tol && (l.to === undefined || Math.abs(i.t1 - secs(l.to)) <= tol));
          const near = a.interpretations.filter((i) => i.rider === l.rider && i.t1 >= from - 30 && i.t0 <= (l.to ? secs(l.to) : from) + 30).map((i) => `${i.type} ${i.t0}–${i.t1}`);
          expect(hit, `${l.type} by ${l.rider} at ${l.from}${l.to ? `–${l.to}` : ''}; nearby: ${near.join(', ') || 'none'}`).toBeTruthy();
        }
      });

      it.skipIf(!labels.noReadings?.length)('reads nothing where the labels say so', () => {
        for (const l of labels.noReadings!) {
          const extra = a.interpretations.filter((i) => i.rider === l.rider && l.types.includes(i.type) && i.t0 >= secs(l.from) && i.t0 <= secs(l.to));
          expect(extra.map((i) => i.id), `${l.rider} ${l.from}–${l.to}`).toEqual([]);
        }
      });

      it.skipIf(!labels.lost?.length)('sees riders lose the group', () => {
        for (const l of labels.lost!) {
          const at = secs(l.at);
          const hit = a.events.find((e) => e.type === 'gap_open' && e.open!.dropped && [...e.open!.back.home, ...e.open!.back.away].includes(l.rider) && e.open!.lostT <= at && at <= e.t1);
          expect(hit, `${l.rider} losing the group at ${l.at}`).toBeTruthy();
        }
      });

      it.skipIf(!labels.solo?.length)('tells riding away from being dropped', () => {
        for (const l of labels.solo!) {
          const at = secs(l.at);
          const spell = a.solo[l.rider]?.find((x) => x.t0 <= at && at <= x.t1);
          expect(spell?.side, `${l.rider} alone at ${l.at}`).toBe(l.side);
        }
      });

      it.skipIf(!labels.noSolo?.length)('keeps riders in their group', () => {
        for (const l of labels.noSolo!) {
          const spell = a.solo[l.rider]?.find((x) => x.t0 <= secs(l.to) && secs(l.from) <= x.t1);
          expect(spell, `${l.rider} alone ${spell?.t0}-${spell?.t1}s, labelled in a group ${l.from}-${l.to}`).toBeUndefined();
        }
      });
    });
  }
});
