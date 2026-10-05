import type { RiderProfile } from '../../kernel/model/types';
import type { LineupRider } from '../../kernel/model/lineup';
import { valueAt } from '../../kernel/ladder/profile';
import type { RiderScout } from '../../kernel/scout/aggregate';
import { ACTING, REACTING, type TeamHeat } from '../../kernel/scout/heat';
import type { Unit } from '../../kernel/scout/phenotype';
import type { RaceDigest } from '../../kernel/scout/digest';

// The two teams side by side in numbers only, no rider names: each row a measure, the team that
// comes out ahead in white with the longer bar.

export interface CompareTeam {
  name: string;
  color: string;
  riders: LineupRider[];
  scouts: RiderScout[];
  profiles: Map<number, RiderProfile>;
  heat: TeamHeat;
}

/** Which way is better: higher, lower, or neither (a style, not a strength). */
type Dir = 1 | -1 | 0;

interface Row { k: string; x: string; v: (t: CompareTeam) => number | null; dir: Dir; f: (v: number) => string }

/** A power row: in W/kg, and in watts when the page shows watts. */
interface PowerRow { wkg: Row; w: Row }

const mean = (xs: (number | null | undefined)[]): number | null => {
  const vs = xs.filter((v): v is number => v != null && Number.isFinite(v));
  return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null;
};
const max = (xs: (number | null | undefined)[]): number | null => {
  const vs = xs.filter((v): v is number => v != null && Number.isFinite(v));
  return vs.length ? Math.max(...vs) : null;
};
const raced = (t: CompareTeam) => t.scouts.filter((s) => s.races.length);
const watts = (v: number) => `${Math.round(v)}`;

/** FTP now from the profile, per kg or in watts. */
function ftpOf(t: CompareTeam, id: number, perKg: boolean): number | null {
  const p = t.profiles.get(id), now = new Date().toISOString();
  const ftp = p ? valueAt(p.ftp, now) : null, kg = p ? valueAt(p.weightKg, now) : null;
  return !ftp ? null : !perKg ? ftp : kg ? ftp / kg : null;
}

/** A rider's best over their races in watts: each race's W/kg times their weight in that race. */
function bestW(races: RaceDigest[], wkg: (r: RaceDigest) => number | null): number | null {
  return max(races.map((r) => { const v = wkg(r); return v !== null && r.weightKg ? v * r.weightKg : null; }));
}

const ROWS: (Row | PowerRow)[] = [
  { k: 'Avg vELO', x: 'rating now', dir: 1, f: (v) => Math.round(v).toLocaleString('en-US'),
    v: (t) => mean(t.riders.map((r) => { const p = t.profiles.get(r.id); return p ? valueAt(p.velo1, new Date().toISOString()) : null; })) },
  { wkg: { k: 'Avg FTP', x: 'W/kg · Zwift profile', dir: 1, f: (v) => v.toFixed(2), v: (t) => mean(t.riders.map((r) => ftpOf(t, r.id, true))) },
    w: { k: 'Avg FTP', x: 'W · Zwift profile', dir: 1, f: watts, v: (t) => mean(t.riders.map((r) => ftpOf(t, r.id, false))) } },
  { k: 'Avg weight', x: 'kg · Zwift profile', dir: 0, f: (v) => v.toFixed(1),
    v: (t) => mean(t.riders.map((r) => { const p = t.profiles.get(r.id); return p ? valueAt(p.weightKg, new Date().toISOString()) : null; })) },
  { wkg: { k: 'Best 5 s', x: 'W/kg · top rider', dir: 1, f: (v) => v.toFixed(1), v: (t) => max(raced(t).map((s) => s.power.best5sWkg.value)) },
    w: { k: 'Best 5 s', x: 'W · top rider', dir: 1, f: watts, v: (t) => max(raced(t).map((s) => bestW(s.races, (r) => r.best5sWkg))) } },
  { wkg: { k: 'Avg 1 min', x: 'W/kg · best in race', dir: 1, f: (v) => v.toFixed(1), v: (t) => mean(raced(t).map((s) => s.power.best1mWkg.value)) },
    w: { k: 'Avg 1 min', x: 'W · best in race', dir: 1, f: watts, v: (t) => mean(raced(t).map((s) => bestW(s.races, (r) => r.best1mWkg))) } },
  { wkg: { k: 'Avg 5 min', x: 'W/kg · 90-day best', dir: 1, f: (v) => v.toFixed(2), v: (t) => mean(t.riders.map((r) => r.bests.d90.wkg[300])) },
    w: { k: 'Avg 5 min', x: 'W · 90-day best', dir: 1, f: watts, v: (t) => mean(t.riders.map((r) => r.bests.d90.w[300])) } },
  { k: 'Avg finish', x: 'position · lower is better', dir: -1, f: (v) => 'P' + v.toFixed(1), v: (t) => mean(raced(t).map((s) => s.avgPos.value)) },
  { k: 'Sprints won', x: 'of group sprints', dir: 1, f: (v) => Math.round(v) + '%',
    v: (t) => { const n = raced(t).reduce((a, s) => a + s.sprint.n, 0); return n ? (raced(t).reduce((a, s) => a + s.sprint.won, 0) / n) * 100 : null; } },
  { k: 'Attacks', x: 'per rider per race', dir: 0, f: (v) => v.toFixed(1), v: (t) => mean(raced(t).map((s) => s.attacks.perRace.value)) },
  { k: 'Marks attacks', x: 'goes with, %', dir: 0, f: (v) => Math.round(v) + '%', v: (t) => mean(raced(t).map((s) => s.follows.responsePct.value)) },
  { k: 'Acting', x: 'share of moves', dir: 0, f: (v) => Math.round(v) + '%',
    v: (t) => {
      const sum = (kinds: typeof ACTING) => kinds.reduce((a, m) => a + t.heat.counts[m].reduce((x, y) => x + y, 0), 0);
      const acts = sum(ACTING), moves = acts + sum(REACTING);
      return moves ? (acts / moves) * 100 : null;
    } },
];

export function TeamCompare({ teams: [a, b], days, unit }: { teams: [CompareTeam, CompareTeam]; days: number | null; unit: Unit }) {
  const info = (t: CompareTeam) => {
    const races = new Set(raced(t).flatMap((s) => s.races.map((r) => r.eventId))).size;
    return `${t.riders.length} ${t.riders.length === 1 ? 'rider' : 'riders'} · ${races} races scouted · ${days === null ? 'any time' : `last ${days} days`}`;
  };
  const rows = ROWS.map((x) => ('wkg' in x ? x[unit] : x)).map((r) => ({ r, av: r.v(a), bv: r.v(b) })).filter(({ av, bv }) => av !== null || bv !== null);
  return (
    <section class="panel cmp" aria-label="Head to head">
      <div class="cmp-head">
        <div class="cmp-team a">
          <div class="cmp-name" style={{ color: a.color }}>{a.name}</div>
          <div class="mono dim">{info(a)}</div>
        </div>
        <h2 class="h2 cmp-title">Head to head</h2>
        <div class="cmp-team">
          <div class="cmp-name" style={{ color: b.color }}>{b.name}</div>
          <div class="mono dim">{info(b)}</div>
        </div>
      </div>
      {rows.map(({ r, av, bv }) => {
        const fa = av === null ? '–' : r.f(av), fb = bv === null ? '–' : r.f(bv);
        // Ahead: better by the shown precision; a missing value never wins.
        const aWins = r.dir !== 0 && av !== null && bv !== null && fa !== fb && (r.dir > 0 ? av > bv : av < bv);
        const bWins = r.dir !== 0 && av !== null && bv !== null && fa !== fb && !aWins;
        const m = Math.max(Math.abs(av ?? 0), Math.abs(bv ?? 0), 1e-9);
        const lo = Math.min(av ?? Infinity, bv ?? Infinity);
        // Bar length relative to the larger; for "lower is better" the smaller gets the full bar.
        const len = (v: number | null) => (v === null ? 0 : r.dir < 0 ? (lo / v) * 100 : (Math.abs(v) / m) * 100);
        const side = (v: number | null, f: string, wins: boolean, loses: boolean, color: string, cls: string) => (
          <div class={'cmp-side ' + cls}>
            <span class="cmp-val mono" style={{ color: wins ? '#fff' : loses ? 'var(--muted)' : 'var(--ink-2)' }}>{f}</span>
            <div class="cmp-track"><div class="cmp-fill" style={{ width: `${len(v)}%`, background: color, opacity: loses ? 0.35 : 0.9 }} /></div>
          </div>
        );
        return (
          <div key={r.k} class="cmp-row">
            {side(av, fa, aWins, bWins, a.color, 'a')}
            <div class="cmp-mid"><div class="cmp-k">{r.k}</div><div class="mono dim">{r.x}</div></div>
            {side(bv, fb, bWins, aWins, b.color, 'b')}
          </div>
        );
      })}
    </section>
  );
}
