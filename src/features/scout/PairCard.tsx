import { useRef } from 'preact/hooks';
import type { RiderProfile } from '../../kernel/model/types';
import type { LineupRider } from '../../kernel/model/lineup';
import { stripTags } from '../../kernel/ladder/fixture';
import { valueAt } from '../../kernel/ladder/profile';
import { isSmall, SMALL_SAMPLE, type RiderScout, type Stat } from '../../kernel/scout/aggregate';
import { phenotype, type Unit } from '../../kernel/scout/phenotype';
import { Info, Warn } from '../../ui/kit/Info';
import { TEAM_COLOR } from '../../ui/kit/theme';
import { DAY, cardId, genderOf } from './common';
import { PairRadar, type RadarScale } from './Radar';
import { CardTools, PHENOTYPE_INFO, ProfileLinks, RaceLines, RacesFold, SAMPLE_WORD, Shares } from './RiderCard';

// The head to head as one card: two riders paired up (strongest against strongest), every number
// side by side, the stronger value in white with the longer bar, as in the teams' comparison.

export interface PairSide {
  fr: LineupRider;
  profile: RiderProfile | null;
  s: RiderScout;
}

/** Higher is better, lower is better, or neither (a style, not a strength). */
type Dir = 1 | -1 | 0;

/** One measure for both riders: a value (null: none) and how to show it. */
interface Duel {
  k: string;
  x?: string;
  dir: Dir;
  a: number | null;
  b: number | null;
  f(v: number): string;
  /** The stats behind the values, for small-sample marks. */
  sa?: Stat;
  sb?: Stat;
}

const stat = (st: Stat) => st.value;
const pct = (v: number) => `${Math.round(v)} %`;
const one = (v: number) => v.toFixed(1);

export function PairCard({ a, b, radarMax, unit, onUnit, onWatch, pairing }: {
  a: PairSide;
  b: PairSide;
  radarMax: RadarScale;
  unit: Unit;
  onUnit(u: Unit): void;
  onWatch(rider: number, eventId: number, t: number): void;
  pairing?: () => string;
}) {
  const card = useRef<HTMLElement>(null);
  const now = new Date().toISOString(), ago90 = new Date(Date.now() - 90 * DAY).toISOString();
  const sides = [a, b].map((x) => {
    const p = x.profile;
    const ftp = p ? valueAt(p.ftp, now) ?? valueAt(p.zftp, now) : null;
    const kg = p ? valueAt(p.weightKg, now) : null;
    const velo = p ? valueAt(p.velo1, now) : null;
    const velo90 = p ? valueAt(p.velo1, ago90) : null;
    const { gender } = genderOf(x.fr, x.s);
    return { ...x, name: stripTags(p?.name || x.fr.name), color: TEAM_COLOR[x.fr.side], ftp, kg, velo, velo90, gender, type: phenotype(x.fr.bests.d90, gender) };
  });
  const [A, B] = sides;
  const both = <T,>(f: (x: (typeof sides)[number]) => T): [T, T] => [f(A), f(B)];
  const st = (k: string, x: string | undefined, dir: Dir, get: (s: RiderScout) => Stat, f: (v: number) => string): Duel => {
    const [sa, sb] = both((y) => get(y.s));
    return { k, x, dir, a: stat(sa), b: stat(sb), f, sa, sb };
  };
  const sprintWon = (s: RiderScout) => (s.sprint.n ? (s.sprint.won / s.sprint.n) * 100 : null);
  const droppedIn = (s: RiderScout) => (s.races.length ? (s.races.filter((r) => r.dropped).length / s.races.length) * 100 : null);
  const ftpOf = (y: (typeof sides)[number]) => (y.ftp ? (unit === 'wkg' ? (y.kg ? y.ftp / y.kg : null) : y.ftp) : null);
  const pw = (v: number) => (unit === 'wkg' ? v.toFixed(2) : `${Math.round(v)}`);
  const pUnit = unit === 'wkg' ? 'W/kg' : 'W';

  // Beside the radar, each rider's own column.
  const riderRows: Duel[] = [
    { k: `FTP ${pUnit}`, x: `FTP, ${pUnit}`, dir: 1, a: ftpOf(A), b: ftpOf(B), f: pw },
    { k: 'Weight', x: 'Weight, kg', dir: 0, a: A.kg, b: B.kg, f: (v) => `${v.toFixed(1)} kg` },
    { k: 'vELO', x: 'vELO rating now', dir: 1, a: A.velo, b: B.velo, f: (v) => `${Math.round(v)}` },
    { k: 'Trend', x: 'vELO change over the last 90 days', dir: 1, a: A.velo && A.velo90 ? A.velo - A.velo90 : null, b: B.velo && B.velo90 ? B.velo - B.velo90 : null, f: (v) => `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v))}` },
    { k: 'Races', x: 'Races scouted', dir: 0, a: A.s.races.length, b: B.s.races.length, f: (v) => `${v}` },
    st('Place', 'Average finishing place', -1, (s) => s.avgPos, (v) => `P${v.toFixed(1)}`),
  ];

  const groups: { title: string; info?: string; top?: preact.JSX.Element; rows: Duel[] }[] = [
    {
      title: 'Attacks', rows: [
        st('Attacks', 'per race', 0, (s) => s.attacks.perRace, one),
        st('Sticks', 'clear 60 s later', 1, (s) => s.attacks.stuckPct, pct),
        st('Length', 's', 0, (s) => s.attacks.durS, (v) => `${Math.round(v)}`),
        st('Power', 'W/kg', 1, (s) => s.attacks.wkg, one),
        st('On climbs', '%', 0, (s) => s.attacks.climbPct, pct),
      ],
    },
    {
      title: 'Counters', rows: [
        st('Follows', 'per race', 0, (s) => s.follows.perRace, one),
        st('Reacts in', 's, quicker is better', -1, (s) => s.follows.latencyS, (v) => `${Math.round(v)}`),
        st('Marks attacks', 'goes with, %', 0, (s) => s.follows.responsePct, pct),
        st('Gap closes', 'per race', 0, (s) => s.closes.perRace, one),
      ],
    },
    {
      title: 'Sprint', rows: [
        { k: 'Sprints won', x: 'of group sprints', dir: 1, a: sprintWon(A.s), b: sprintWon(B.s), f: pct },
        st('Jumps', 'm to the line', 0, (s) => s.sprint.toLineM, (v) => `${Math.round(v)}`),
        st('Peak', 'W/kg', 1, (s) => s.sprint.peakWkg, one),
        st('In the wind', 'm', 0, (s) => s.sprint.windM, (v) => `${Math.round(v)}`),
      ],
    },
    {
      title: 'Riding',
      // Leading, on a wheel and solo: each rider's share of racing time as one bar, side by side.
      top: (
        <div class="pair-shares">
          {sides.map((y) => (
            <div key={y.fr.id}>
              <div class="pair-shares-who" style={{ color: y.color }}>{y.name}</div>
              {y.s.races.length
                ? <Shares lead={y.s.style.leadingPct.value ?? 0} shel={y.s.style.shelteredPct.value ?? 0} solo={y.s.style.soloPct.value ?? 0} />
                : <div class="mono dim">—</div>}
            </div>
          ))}
        </div>
      ),
      rows: [
        { k: 'Dropped', x: '% of races', dir: -1, a: droppedIn(A.s), b: droppedIn(B.s), f: pct },
      ],
    },
    {
      title: 'Energy', rows: [
        st('Anaerobic', '% of the work', 0, (s) => s.energy.anaerobicPct, pct),
        st('Smoothness', 'avg ÷ NP', 1, (s) => s.energy.smoothPct, pct),
        st('Under pressure', 'smoothness', 1, (s) => s.energy.pressureSmoothPct, pct),
        st('HR drift', '%, lower is better', -1, (s) => s.energy.driftPct, pct),
        st('Best 5 s', 'W/kg in a race', 1, (s) => s.power.best5sWkg, one),
      ],
    },
  ];

  const few = sides.filter((y) => y.s.races.length > 0 && y.s.races.length < SMALL_SAMPLE);
  return (
    <article ref={card} class="panel scout-card pair-card" id={`${cardId(A.fr.id)}-${B.fr.id}`} tabIndex={-1} style={{ '--team-a': A.color, '--team-b': B.color }} aria-label={`${A.name} vs ${B.name}`}>
      <CardTools card={card} name={`${A.name} vs ${B.name}`} pairing={pairing} side="right" />
      <header class="pair-head">
        {sides.map((y, i) => (
          <div key={y.fr.id} class={'pair-who ' + (i ? 'b' : 'a')}>
            <div class="cname withlinks" style={{ color: y.color }}><span class="cname-t">{y.name}</span><ProfileLinks id={y.fr.id} name={y.name} /></div>
            <div class="mono dim">{[y.profile?.category && `Cat ${y.profile.category}`, y.profile?.country?.toUpperCase(), y.fr.guess && 'not signed up'].filter(Boolean).join(' · ')}</div>
            {y.type && <div class="pair-type"><span class="ptype" style={{ '--team': y.color }}>{y.type.type}</span></div>}
          </div>
        ))}
        <div class="pair-vs h2">vs</div>
      </header>
      {few.length > 0 && <p class="hint">{few.map((y) => `${y.name}: only ${y.s.races.length} ${y.s.races.length === 1 ? 'race' : 'races'} scouted`).join(' · ')}. Read their numbers as a hint, not a pattern.</p>}

      {Object.keys(A.fr.bests.d90.wkg).length + Object.keys(B.fr.bests.d90.wkg).length > 0 && (
        <section class="sec">
          <div class="lbl">Power profile<Info title="Power profile" text={PHENOTYPE_INFO} /></div>
          <div class="pair-power">
            {(['a', 'b'] as const).map((k, i) => (
              <dl key={k} class={'pair-bests ' + k} style={{ gridColumn: i ? 3 : 1 }} aria-label={sides[i].name}>
                {riderRows.map((r) => {
                  const mine = i ? r.b : r.a, theirs = i ? r.a : r.b;
                  const fm = mine === null ? '—' : r.f(mine), ft = theirs === null ? '—' : r.f(theirs);
                  const ahead = r.dir !== 0 && mine !== null && theirs !== null && fm !== ft && (r.dir > 0 ? mine > theirs : mine < theirs);
                  const behind = r.dir !== 0 && mine !== null && theirs !== null && fm !== ft && !ahead;
                  return (
                    <div key={r.k} title={r.x}>
                      <dt class="mono dim">{r.k}</dt>
                      <dd class="mono" style={{ color: ahead ? '#fff' : behind ? 'var(--muted)' : 'var(--ink-2)' }}>{fm}</dd>
                    </div>
                  );
                })}
              </dl>
            ))}
            <div style={{ gridColumn: 2, gridRow: 1, minWidth: 0 }}>
              <PairRadar riders={sides.map((y) => ({ name: y.name, d90: y.fr.bests.d90, d30: y.fr.bests.d30, gender: y.gender, color: y.color }))} hover scale={radarMax} unit={unit} onUnit={onUnit} />
            </div>
          </div>
        </section>
      )}

      {groups.map((g) => {
        const rows = g.rows.filter((r) => r.a !== null || r.b !== null);
        if (!rows.length && !g.top) return null;
        return (
          <section key={g.title} class="sec">
            <div class="lbl">{g.title}{g.info && <Info title={g.title} text={g.info} />}</div>
            {g.top}
            {rows.map((r) => <DuelRow key={r.k} r={r} ca={A.color} cb={B.color} />)}
          </section>
        );
      })}

      {sides.some((y) => y.s.races.length > 0) && (
        <RacesFold n={A.s.races.length + B.s.races.length}>
          <div class="pair-races">
            {sides.map((y) => (
              <div key={y.fr.id} class="pair-races-col">
                <div class="pair-races-who" style={{ color: y.color }}>{y.name} <span class="mono dim">{y.s.races.length}</span></div>
                {y.s.races.length ? <RaceLines races={y.s.races} onWatch={(eventId, t) => onWatch(y.fr.id, eventId, t)} /> : <p class="hint">No races scouted.</p>}
              </div>
            ))}
          </div>
        </RacesFold>
      )}
    </article>
  );
}

/** One measure, both riders: values outside, bars growing from the middle, the stronger one bright. */
function DuelRow({ r, ca, cb }: { r: Duel; ca: string; cb: string }) {
  const fa = r.a === null ? '—' : r.f(r.a), fb = r.b === null ? '—' : r.f(r.b);
  // Ahead: better by the shown precision; a missing value never wins.
  const aWins = r.dir !== 0 && r.a !== null && r.b !== null && fa !== fb && (r.dir > 0 ? r.a > r.b : r.a < r.b);
  const bWins = r.dir !== 0 && r.a !== null && r.b !== null && fa !== fb && !aWins;
  const m = Math.max(Math.abs(r.a ?? 0), Math.abs(r.b ?? 0), 1e-9);
  const lo = Math.min(Math.abs(r.a ?? Infinity), Math.abs(r.b ?? Infinity));
  const len = (v: number | null) => (v === null ? 0 : r.dir < 0 ? (v === 0 ? 100 : (lo / Math.abs(v)) * 100) : (Math.abs(v) / m) * 100);
  const small = (s?: Stat) => s && isSmall(s) && s.of !== 'races' ? <Warn title="Small sample" text={`Based on ${s.n} ${s.n === 1 ? SAMPLE_WORD[s.of][0] : SAMPLE_WORD[s.of][1]}: read it as a hint, not a pattern.`} /> : null;
  const side = (v: number | null, f: string, wins: boolean, loses: boolean, color: string, cls: string, s?: Stat) => (
    <div class={'cmp-side ' + cls}>
      <span class="cmp-val mono" style={{ color: wins ? '#fff' : loses ? 'var(--muted)' : 'var(--ink-2)' }}>{f}{small(s)}</span>
      <div class="cmp-track"><div class="cmp-fill" style={{ width: `${len(v)}%`, background: color, opacity: loses ? 0.35 : 0.9 }} /></div>
    </div>
  );
  return (
    <div class="cmp-row">
      {side(r.a, fa, aWins, bWins, ca, 'a', r.sa)}
      <div class="cmp-mid"><div class="cmp-k">{r.k}</div>{r.x && <div class="mono dim">{r.x}</div>}</div>
      {side(r.b, fb, bWins, aWins, cb, 'b', r.sb)}
    </div>
  );
}
