import { describe, expect, it } from 'vitest';
import type { SimRider } from '../src/kernel/plan/rider';
import type { PastRace } from '../src/kernel/scout/lineup';
import { courseWords, PANEL_LINEUPS, panelRoutes, panelSeed, planPanel, riderWords, standIn, whyWords, type PanelQuery, type PanelRider, type PanelRun } from '../src/kernel/scout/routePanel';
import { masterOf } from '../src/kernel/plan/baseline';
import { mulberry32 } from '../src/kernel/plan/random';
import { ROUTE_POOL, routeFeatures, SHORTLIST_K } from '../src/kernel/scout/routeScreen';
import { ridePanel } from '../src/features/scout/routePanelRun';
import { inThread, SimClient } from '../src/features/plan/simClient';

const AT = '2026-11-20T18:00:00.000Z';

/** A rider of `kg` with CP `wkg` W/kg; the rest in line with it. */
function sim(id: number, wkg: number, kg = 75, noData = false): SimRider {
  const cp = wkg * kg;
  return { id, name: `R${id}`, side: 'home', weightKg: kg, cp, wPrime: 160 * kg, p5: cp * 3.4, p15: cp * 2.8, cda: 0.265 * (kg / 75) ** 0.425, from: noData ? 'typical' : 'bests', noData, ml: null, velo: 1200 + wkg * 100 };
}

/** Each candidate rode the team's last `n` races (one every 3 days), the first `regulars` all of them, the rest every other one. */
function history(team: string, ids: number[], regulars: number, n = 10): Map<number, PastRace[]> {
  const out = new Map<number, PastRace[]>();
  ids.forEach((id, i) => out.set(id, Array.from({ length: n }, (_, k) => ({ key: `${team}${k}`, at: new Date(Date.parse(AT) - (k + 1) * 3 * 86400000).toISOString().slice(0, 10), team }))
    .filter((_, k) => i < regulars || k % 2 === 0)));
  return out;
}

function query(over: Partial<PanelQuery> = {}): PanelQuery {
  const ours = [1, 2, 3, 4, 5], theirs = [11, 12, 13, 14, 15, 16, 17, 18];
  const riders = new Map<number, PanelRider>([
    ...ours.map((id) => [id, { sim: sim(id, 3.4 + id * 0.05) }] as const),
    ...theirs.map((id) => [id, { sim: sim(id, 3.2 + (id - 10) * 0.06, 70) }] as const),
  ]);
  return {
    at: AT, riders, power: new Map(),
    history: new Map([...history('Us', ours, 5), ...history('Them', theirs, 3)]),
    ours: { team: 'Us', candidates: ours, declared: ours },
    theirs: { team: 'Them', candidates: theirs, declared: [] },
    ...over,
  };
}

const run = (home: number, win: number, ids: number[], pts = 5.5): PanelRun => ({ home, away: 55 - home, win, draw: 0, riders: ids.map((id) => ({ id, points: pts })) });

describe('route panel', () => {
  it('plans the full sim on the shortlist: their line-ups per route, the same seed for line-up k on every route', () => {
    const p = planPanel(query());
    expect(p.shortlist).toHaveLength(SHORTLIST_K);
    expect(p.screened).toHaveLength(ROUTE_POOL.routes.length);
    expect(p.jobs).toHaveLength(SHORTLIST_K * PANEL_LINEUPS);
    expect(p.ours).toEqual([[1, 2, 3, 4, 5]]);
    // The avoid list: the screen's bottom routes, worst first.
    expect(p.avoid.map((a) => a.route.routeId)).toEqual(p.screened.slice(-p.avoid.length).reverse().map((a) => a.route.routeId));
    for (const j of p.jobs) {
      expect(j.seed).toBe(j.k + 1);
      expect(j.riders.filter((r) => r.side === 'home').map((r) => r.id)).toEqual([1, 2, 3, 4, 5]);
      expect(j.riders.filter((r) => r.side === 'away').every((r) => r.id >= 11 || r.id < 0)).toBe(true);
      expect(new Set(j.riders.map((r) => r.id)).size).toBe(j.riders.length);
    }
  });

  it("guesses our line-up from the roster when nobody is declared, and keeps a rider on both sides apart", () => {
    const q = query();
    const p = planPanel({ ...q, ours: { ...q.ours, declared: [] }, theirs: { ...q.theirs, candidates: [...q.theirs.candidates, 3], declared: [3] } });
    expect(p.ours).toHaveLength(PANEL_LINEUPS);
    for (const j of p.jobs) {
      const home = j.riders.filter((r) => r.side === 'home').map((r) => r.id), away = j.riders.filter((r) => r.side === 'away').map((r) => r.id);
      expect(away).toContain(home.includes(3) ? -3 : 3);
      expect(new Set(j.riders.map((r) => r.id)).size).toBe(j.riders.length);
    }
  });

  it("puts a stand-in (their side's average) for riders nobody knows", () => {
    const q = query();
    q.riders.set(18, { sim: sim(18, 2, 75, true) });
    const s = standIn(-1, 'away', [sim(1, 3), sim(2, 4)]);
    expect(s.cp / s.weightKg).toBeCloseTo(3.5, 6);
    expect(s.noData).toBe(true);
    const p = planPanel({ ...q, theirs: { ...q.theirs, declared: [18] } });
    const r18 = p.jobs[0].riders.find((r) => Math.abs(r.id) === 18)!;
    expect(r18.noData).toBe(true);
    expect(r18.cp).toBeGreaterThan(sim(18, 2).cp);
  });

  it('ranks by the win chance against their stronger line-ups, and marks near-equal routes as ties', () => {
    const p = planPanel(query());
    const routes = [...new Set(p.jobs.map((j) => j.routeId))];
    // Route 0 wins evenly; route 1 wins more on average but loses badly to half their line-ups; route 2 is route 0 plus a little noise.
    const runs = p.jobs.map((j) => {
      const at = routes.indexOf(j.routeId), ids = j.riders.map((r) => r.id);
      if (at === 0) return run(30, 0.7, ids);
      if (at === 1) return run(31, j.k % 2 ? 0.95 : 0.5, ids);
      if (at === 2) return run(30, 0.7 + (j.k % 2 ? 0.01 : -0.01), ids);
      if (at === 3) return run(25, 0.3, ids, j.riders.find((r) => r.id === 1) ? 5.5 : 5.5);
      return undefined;
    });
    const r = panelRoutes(p, runs);
    expect(r.map((x) => x.route.routeId)).toEqual([routes[0], routes[2], routes[1], routes[3]]);
    expect(r[0].robust).toBeCloseTo(0.7, 8);
    expect(r[2].win).toBeCloseTo(0.725, 8);
    // Better on average, but against their stronger half 0.2 behind, more than 2 SE of the paired gaps (0.09).
    expect(r[2].robust).toBeCloseTo(0.5, 8);
    expect(r.map((x) => x.tie)).toEqual([true, true, false, false]);
    expect(r[0]).toMatchObject({ ours: 30, theirs: 25, done: PANEL_LINEUPS, spread: 0 });
    // Halfway through a route: shown with what's in.
    const half = panelRoutes(p, runs.map((x, i) => (p.jobs[i].routeId === routes[0] && p.jobs[i].k >= 4 ? undefined : x)));
    expect(half.find((x) => x.route.routeId === routes[0])!.done).toBe(4);
  });

  it("says who gains or loses: each rider's points against their average over the routes ridden", () => {
    const p = planPanel(query());
    const routes = [...new Set(p.jobs.map((j) => j.routeId))].slice(0, 2);
    const runs = p.jobs.map((j) => (routes.includes(j.routeId) ? {
      home: 30, away: 25, win: 0.6, draw: 0,
      riders: j.riders.map((r) => ({ id: r.id, points: r.id === 1 ? (j.routeId === routes[0] ? 8 : 4) : 5.5 })),
    } : undefined));
    const r = panelRoutes(p, runs), first = r.find((x) => x.route.routeId === routes[0])!;
    expect(first.riders.find((x) => x.id === 1)).toMatchObject({ side: 0, name: 'R1', points: 8, delta: 2 });
    expect(riderWords(first.riders)).toBe('R1 +2.0');
    expect(riderWords(r.find((x) => x.route.routeId === routes[1])!.riders)).toBe('R1 −2.0');
    expect(riderWords([{ id: 9, side: 1, name: 'X', points: 6, delta: 0.8 }, { id: 2, side: 0, name: 'Y', points: 5, delta: 0.1 }])).toBe('theirs: X +0.8');
  });

  it("fills our open places from the roster up to the team's usual size, and says why a route ranks where it does", () => {
    const q = query();
    const p = planPanel({ ...q, ours: { ...q.ours, declared: [1, 2, 3] } });
    expect(p.ours).toHaveLength(PANEL_LINEUPS);
    for (const l of p.ours) { expect(l.slice(0, 3)).toEqual([1, 2, 3]); expect(l).toHaveLength(5); }
    expect(planPanel({ ...q, ours: { ...q.ours, declared: [1, 2, 3], size: 3 } }).ours).toEqual([[1, 2, 3]]);
    // Their usual size here is 8 (the history's line-ups); as big as ours with sameSize.
    expect(p.jobs[0].riders.filter((r) => r.side === 'away')).toHaveLength(8);
    expect(planPanel({ ...q, sameSize: true }).jobs.every((j) => j.riders.filter((r) => r.side === 'away').length === 5)).toBe(true);
    // The screen's reasons for the shortlist and the avoided routes: our riders, and theirs.
    for (const r of [...p.shortlist, ...p.avoid]) {
      const ds = p.screenRiders.get(r.route.routeId)!;
      expect(ds.filter((d) => d.side === 0).map((d) => d.id).sort()).toEqual([1, 2, 3, 4, 5]);
      expect(ds.some((d) => d.side === 1)).toBe(true);
    }
    const a = { id: 1, side: 0 as const, name: 'A', points: 6, delta: 0.5 };
    expect(whyWords([a], [{ ...a, delta: -0.4 }])).toBe('Against an average ladder route: A +0.5. Against the other routes here: A −0.4.');
    expect(whyWords([{ ...a, delta: 0.1 }])).toBe('Nobody gains or loses much here.');
  });

  it('gives every line-up the same draws: the seed for these riders that cancels their ids in the master draw', () => {
    const a = [sim(1, 3), sim(123456, 3)], b = [sim(-101, 3), sim(5_998_877, 3), sim(-3, 4)];
    for (const s of [1, 2, 8]) {
      const want = mulberry32(s * 104729), x = masterOf(a, panelSeed(a, s)), y = masterOf(b, panelSeed(b, s));
      for (let i = 0; i < 5; i++) { const w = want(); expect(x()).toBe(w); expect(y()).toBe(w); }
    }
  });

  it('describes a course in a few words', () => {
    const mountain = ROUTE_POOL.routes.find((r) => r.climbs.some((c) => c.gain >= 150))!;
    expect(courseWords(mountain, routeFeatures(mountain))).toMatch(/^Mountain, [\d.]+ km, \d+ m up, biggest climb \d+ m/);
    const flat = ROUTE_POOL.routes.find((r) => r.climbM / r.distanceKm < 3 && r.climbs.every((c) => c.gain < 20) && !(r.lapKm <= 4.5 && r.laps >= 3))!;
    expect(courseWords(flat, routeFeatures(flat))).toMatch(/^Flat, /);
  });

  it('rides the jobs in sim workers (here in-thread), each result in its slot', async () => {
    const p = planPanel(query({ lineups: 2 }), 2);
    expect(p.jobs).toHaveLength(4);
    const got: PanelRun[] = [];
    const ok = await ridePanel(p.jobs, (i, r) => { got[i] = r; }, undefined, () => new SimClient(() => inThread()), 2);
    expect(ok).toBe(true);
    expect(got.filter(Boolean)).toHaveLength(4);
    for (const r of got) {
      expect(r.home + r.away).toBeGreaterThan(40);
      expect(r.win).toBeGreaterThanOrEqual(0);
      expect(r.riders).toHaveLength(p.jobs[got.indexOf(r)].riders.length);
    }
    const ranked = panelRoutes(p, got);
    expect(ranked).toHaveLength(2);
    // Stopped at once: nothing more comes in.
    const ctl = new AbortController();
    ctl.abort();
    expect(await ridePanel(p.jobs, () => { throw new Error('no run expected'); }, ctl.signal, () => new SimClient(() => inThread()), 2)).toBe(false);
  }, 60000);
});
