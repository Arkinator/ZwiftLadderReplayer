import { useRef } from 'preact/hooks';
import type { RiderProfile } from '../../kernel/model/types';
import type { LineupRider } from '../../kernel/model/lineup';
import { stripTags } from '../../kernel/ladder/fixture';
import { valueAt } from '../../kernel/ladder/profile';
import { isSmall, SMALL_SAMPLE, type RiderScout, type Stat } from '../../kernel/scout/aggregate';
import { phenotype, type RiderType, type Unit } from '../../kernel/scout/phenotype';
import { Info, Warn } from '../../ui/kit/Info';
import { RIDING_COLOR, RIDING_INFO, TEAM_COLOR } from '../../ui/kit/theme';
import { DAY, cardId, genderOf } from './common';
import { PairRadar, type RadarScale } from './Radar';
import { BESTS_FROM, CardTools, PHENOTYPE_INFO, ProfileLinks, RaceLines, RacesFold, SAMPLE_WORD } from './RiderCard';

// The head to head as one card: two riders paired up (strongest against strongest), every number
// side by side, the stronger value in white with the longer bar, as in the teams' comparison.

export interface PairSide {
  fr: LineupRider;
  profile: RiderProfile | null;
  s: RiderScout;
}

/** Higher is better, lower is better, or neither (a style, not a strength). */
export type Dir = 1 | -1 | 0;

/** One measure for both riders: a value (null: none) and how to show it. */
export interface Duel {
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

  const groups: { title: string; info?: string; rows: Duel[] }[] = [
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
      rows: [
        { k: 'Dropped in', x: '% of races', dir: -1, a: droppedIn(A.s), b: droppedIn(B.s), f: pct },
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
  const sections = groups.filter((g) => g.title !== 'Riding').map((g) => ({ ...g, rows: g.rows.filter((r) => r.a !== null || r.b !== null).map(judge) })).filter((g) => g.rows.length);
  const riding = groups.find((g) => g.title === 'Riding')!;
  const dropped = judge(riding.rows[0]);
  const hasPower = Object.keys(A.fr.bests.d90.wkg).length + Object.keys(B.fr.bests.d90.wkg).length > 0;
  const who = (y: (typeof sides)[number], i: number) => (
    <div class={'vs-who ' + (i ? 'b' : 'a')}>
      <div class="vs-id">
        <div class="vs-nameline">
          <span class="vs-name" style={{ color: y.color }}>{y.name}</span>
          <ProfileLinks id={y.fr.id} name={y.name} />
        </div>
        <div class="vs-sub">{[y.profile?.category && `Cat ${y.profile.category}`, y.profile?.country?.toUpperCase(), y.fr.guess && 'not signed up'].filter(Boolean).join(' · ')}</div>
      </div>
      {y.type && <span class="vs-type" style={{ borderColor: y.color }} title={`${y.type.type}: strongest at ${y.type.best.label}`}><TypeIcon type={y.type.type} color={y.color} />{y.type.type}</span>}
    </div>
  );

  return (
    <article ref={card} class="panel scout-card pair-card vs-card" id={`${cardId(A.fr.id)}-${B.fr.id}`} tabIndex={-1} style={{ '--team-a': A.color, '--team-b': B.color }} aria-label={`${A.name} vs ${B.name}`}>
      <CardTools card={card} name={`${A.name} vs ${B.name}`} pairing={pairing} side="right" />
      <div class="vs-stripe" aria-hidden="true"><i /><i /></div>
      <header class="vs-head">
        {who(A, 0)}
        <div class="vs-badge" aria-label="versus">
          <svg width="56" height="56" viewBox="0 0 56 56" fill="none" aria-hidden="true">
            <path d="M28 3 49.5 15.5v25L28 53 6.5 40.5v-25z" stroke="#1E3550" stroke-width="1.5" fill="#0B1322" />
            <path d="M28 3 6.5 15.5v25L28 53" stroke={A.color} stroke-width="2" />
            <path d="M28 3 49.5 15.5v25L28 53" stroke={B.color} stroke-width="2" />
          </svg>
          <span>VS</span>
        </div>
        {who(B, 1)}
      </header>
      {few.length > 0 && <p class="hint">{few.map((y) => `${y.name}: only ${y.s.races.length} ${y.s.races.length === 1 ? 'race' : 'races'} scouted`).join(' · ')}. Read their numbers as a hint, not a pattern.</p>}

      <div class="vs-top">
        {hasPower && (
          <div class="vs-power">
            <div class="vs-sh"><Ico d={ICONS.power} />
              <span class="lbl">Power profile</span><Info title="Power profile" text={PHENOTYPE_INFO} />
            </div>
            <PairRadar riders={sides.map((y) => ({ name: y.name, d90: y.fr.bests.d90, d30: y.fr.bests.d30, gender: y.gender, color: y.color }))} hover note={`90 days · ${pUnit} · outer ring = best on this page`} scale={radarMax} unit={unit} onUnit={onUnit} />
            {sides.filter((y) => y.fr.bestsFrom).map((y) => <div key={y.fr.id} class="mono dim sc-bests-from"><span style={{ color: y.color }}>{y.name}</span>: {BESTS_FROM[y.fr.bestsFrom!]}</div>)}
          </div>
        )}

        <div class="vs-stats">
          <div class="vs-st vs-st-head"><span style={{ color: A.color }}>{A.name}</span><span /><span style={{ color: B.color }}>{B.name}</span></div>
          {riderRows.map(judge).map((r) => (
            <div key={r.k} class="vs-st" title={r.x}>
              <span class="va" style={{ color: r.ca }}>{r.fa}</span>
              <span class="vs-sl">{r.k}</span>
              <span class="vb" style={{ color: r.cb }}>{r.fb}</span>
            </div>
          ))}
        </div>

        <section class="vs-sec vs-riding" aria-label="Riding">
          <div class="vs-sh"><Ico d={ICONS.riding} /><span class="lbl">Riding</span><Info title="Riding" text={`${RIDING_INFO} Dropped: lost the front group for good before the first rider finished.`} /><span class="vs-edge">share of race time</span></div>
          {sides.map((y) => {
            const lead = Math.round(y.s.style.leadingPct.value ?? 0), shel = Math.round(y.s.style.shelteredPct.value ?? 0), solo = Math.round(y.s.style.soloPct.value ?? 0), drop = Math.round(y.s.style.droppedPct.value ?? 0);
            const wind = Math.max(0, 100 - lead - shel - solo - drop);
            return (
              <div key={y.fr.id} class="vs-ride">
                <div class="vs-ride-who" style={{ color: y.color }}>{y.name}</div>
                {y.s.races.length ? (
                  <>
                    <div class="vs-stack" role="img" aria-label={`${y.name}: leading ${lead} %, on a wheel ${shel} %, solo ${solo} %, dropped ${drop} %, in the wind ${wind} %`}>
                      <i style={{ width: `${lead}%`, background: RIDING_COLOR.leading }} /><i style={{ width: `${shel}%`, background: RIDING_COLOR.sheltered }} /><i style={{ width: `${solo}%`, background: RIDING_COLOR.solo }} /><i style={{ width: `${drop}%`, background: RIDING_COLOR.dropped }} /><i style={{ width: `${wind}%`, background: RIDING_COLOR.wind }} />
                    </div>
                    <div class="vs-rleg">
                      <span><i style={{ background: RIDING_COLOR.leading }} />leading <b>{lead} %</b></span>
                      <span><i style={{ background: RIDING_COLOR.sheltered }} />on a wheel <b>{shel} %</b></span>
                      <span><i style={{ background: RIDING_COLOR.solo }} />solo <b>{solo} %</b></span>
                      <span><i style={{ background: RIDING_COLOR.dropped }} />dropped <b>{drop} %</b></span>
                      <span><i style={{ background: RIDING_COLOR.wind }} />in the wind <b>{wind} %</b></span>
                    </div>
                  </>
                ) : <div class="vs-sub">No races scouted.</div>}
              </div>
            );
          })}
          <MRow r={dropped} />
        </section>
      </div>

      <div class="vs-grid">
        {sections.map((g) => (
          <section key={g.title} class="vs-sec" aria-label={g.title}>
            <div class="vs-sh">
              <Ico d={ICONS[g.title as keyof typeof ICONS]} />
              <span class="lbl">{g.title}</span>
              <span class="vs-edge">edge <b style={{ color: A.color }}>{g.rows.filter((r) => r.win === 1).length}</b> – <b style={{ color: B.color }}>{g.rows.filter((r) => r.win === -1).length}</b></span>
            </div>
            {g.rows.map((r) => <MRow key={r.k} r={r} />)}
          </section>
        ))}
      </div>

      <div class="vs-foot">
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
        <span class="vs-key">bright = better where a metric has a better side · dim = behind · both bright = style, not quality</span>
      </div>
    </article>
  );
}

/** A measure judged: shown values, who is ahead (1 A, −1 B, 0 neither) and the colours that follow. */
export interface Judged extends Duel { fa: string; fb: string; win: 1 | -1 | 0; ca: string; cb: string }

const DIM = '#7C8BA1';

export function judge(r: Duel): Judged {
  const fa = r.a === null ? '—' : r.f(r.a), fb = r.b === null ? '—' : r.f(r.b);
  // Ahead: better by the shown precision; a missing value never wins.
  const win: Judged['win'] = r.dir === 0 || r.a === null || r.b === null || fa === fb ? 0 : (r.dir > 0 ? r.a > r.b : r.a < r.b) ? 1 : -1;
  return { ...r, fa, fb, win, ca: win === -1 ? DIM : '#FFFFFF', cb: win === 1 ? DIM : '#FFFFFF' };
}

/** One measure in a section: name and unit, A's value, bars from the middle (the larger fills its half), B's value. */
export function MRow({ r }: { r: Judged }) {
  const na = Math.abs(r.a ?? 0), nb = Math.abs(r.b ?? 0), mx = Math.max(na, nb) || 1;
  const small = (s?: Stat) => s && isSmall(s) && s.of !== 'races' ? <Warn title="Small sample" text={`Based on ${s.n} ${s.n === 1 ? SAMPLE_WORD[s.of][0] : SAMPLE_WORD[s.of][1]}: read it as a hint, not a pattern.`} /> : null;
  return (
    <div class="vs-mrow">
      <span class="vs-mname">{r.k}<span class="vs-munit">{r.dir < 0 ? (r.x ? `${r.x.replace(/,? (lower|quicker) is better/, '')} · lower better` : 'lower better') : r.x}</span></span>
      <span class="va" style={{ color: r.ca }}>{r.fa}{small(r.sa)}</span>
      <div class="vs-bf" aria-hidden="true">
        <span class="vs-ha" style={{ width: `${((na / mx) * 50).toFixed(1)}%`, opacity: r.win === -1 ? 0.3 : 1 }} />
        <span class="vs-hb" style={{ width: `${((nb / mx) * 50).toFixed(1)}%`, opacity: r.win === 1 ? 0.3 : 1 }} />
      </div>
      <span class="vb" style={{ color: r.cb }}>{r.fb}{small(r.sb)}</span>
    </div>
  );
}

/** Section icons: an outline and an accent stroke. */
export const ICONS = {
  power: ['M4 17a8 8 0 1 1 16 0M4 17h16', 'M12 17l4-5M12 6v2M6.5 9.5l1.4 1.4M17.5 9.5l-1.4 1.4'],
  riding: ['M6 17m-3.5 0a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0M18 17m-3.5 0a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0', 'M6 17l4-8h6l2 8M10 9l4 8M14 6h3'],
  Attacks: ['M13 3 5 13.5h6L10 21l8-10.5h-6z', 'M2 8h3M1.5 12h3M2 16h3'],
  Counters: ['M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z', 'M9 12l2.2 2.2L15.5 10'],
  Sprint: ['M5 21V4M5 4h12l-2.5 4L17 12H5', 'M9 4v4M13 8v4M9 8h4'],
  Energy: ['M3 8h15v8H3zM18 11h2.5v2H18', 'M11.5 9.5 9 12.5h3l-2 3'],
} as const;

export function Ico({ d }: { d: readonly [string, string] }) {
  return (
    <span class="vs-ico" aria-hidden="true">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d={d[0]} stroke="#E6EEF8" /><path d={d[1]} stroke="#FC6719" /></svg>
    </span>
  );
}

/** The rider type's mark: an outline, and an accent in the rider's colour. */
const TYPE_ICONS: Record<RiderType, [string, string]> = {
  'Time trialist': ['M12 21a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15zM10 2.5h4M12 2.5v3', 'M12 9.5v4l2.5 1.8'],
  'All-rounder': ['M2 19l6.5-10 4 6 3-4.5L22 19z', 'M17 4.5l1 2.2 2.3.3-1.7 1.6.4 2.3-2-1.1-2 1.1.4-2.3-1.7-1.6 2.3-.3z'],
  Climber: ['M2 20 10 6l4 7 2.5-3.5L22 20z', 'M10 6v-3.5l3 1.2-3 1.2'],
  Sprinter: ['M4 20h16M6 20V9M18 20V9', 'M13.5 3 9 11h4l-2.5 6 5-8h-4z'],
  Puncheur: ['M2 19h6l5-9 3 5h6', 'M13 10l1.5-5M10.5 6.5l3 2M16.5 7.5l-3 1'],
  Pursuiter: ['M7 12a5 3 0 1 0 10 0a5 3 0 1 0 -10 0M3 12a9 6 0 1 0 18 0a9 6 0 1 0 -18 0', 'M12 6v3M18.5 12h2.5'],
};

function TypeIcon({ type, color }: { type: RiderType; color: string }) {
  const [d, acc] = TYPE_ICONS[type];
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={d} stroke="#E6EEF8" /><path d={acc} stroke={color} /></svg>;
}

