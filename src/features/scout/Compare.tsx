import type { RiderProfile } from '../../kernel/model/types';
import type { LineupRider } from '../../kernel/model/lineup';
import { valueAt } from '../../kernel/ladder/profile';
import type { RiderScout } from '../../kernel/scout/aggregate';
import { ACTING, REACTING, type TeamHeat } from '../../kernel/scout/heat';
import type { Meeting } from '../../kernel/scout/history';
import { AXES, type Unit } from '../../kernel/scout/phenotype';
import { ICONS, Ico, judge, MRow, type Duel, type Judged } from './PairCard';

// The two teams side by side, numbers only, no rider names (the "Team VS card" of the design
// canvas): rating, a team power profile and racing, each counting which team is ahead, and in the
// middle the overall edge and the teams' past meetings.

export interface CompareTeam {
  name: string;
  color: string;
  riders: LineupRider[];
  scouts: RiderScout[];
  profiles: Map<number, RiderProfile>;
  heat: TeamHeat;
}

const mean = (xs: (number | null | undefined)[]): number | null => {
  const vs = xs.filter((v): v is number => v != null && Number.isFinite(v));
  return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null;
};
const raced = (t: CompareTeam) => t.scouts.filter((s) => s.races.length);
const now = () => new Date().toISOString();

/** FTP now from the profile, per kg or in watts. */
function ftpOf(t: CompareTeam, id: number, perKg: boolean): number | null {
  const p = t.profiles.get(id);
  const ftp = p ? valueAt(p.ftp, now()) : null, kg = p ? valueAt(p.weightKg, now()) : null;
  return !ftp ? null : !perKg ? ftp : kg ? ftp / kg : null;
}

const DIM = '#7C8BA1';
/** The radar's values: lighter shades of the team colours, so they read on the dark ground. */
const LIGHT = ['#FFB48A', '#9BE9FF'];

export function TeamCompare({ teams: [a, b], days, unit, history }: { teams: [CompareTeam, CompareTeam]; days: number | null; unit: Unit; history: Meeting[] }) {
  const both = (f: (t: CompareTeam) => number | null) => [f(a), f(b)] as const;
  const duel = (k: string, x: string, dir: Duel['dir'], f: Duel['f'], get: (t: CompareTeam) => number | null): Judged => {
    const [va, vb] = both(get);
    return judge({ k, x, dir, a: va, b: vb, f });
  };
  const perKg = unit === 'wkg';
  const rating = [
    duel('Avg vELO', 'rating now', 1, (v) => Math.round(v).toLocaleString('en-US'), (t) => mean(t.riders.map((r) => { const p = t.profiles.get(r.id); return p ? valueAt(p.velo1, now()) : null; }))),
    duel('Avg FTP', `${perKg ? 'W/kg' : 'W'} · Zwift profile`, 1, (v) => (perKg ? v.toFixed(2) : `${Math.round(v)}`), (t) => mean(t.riders.map((r) => ftpOf(t, r.id, perKg)))),
    duel('Avg weight', 'kg · Zwift profile', 0, (v) => v.toFixed(1), (t) => mean(t.riders.map((r) => { const p = t.profiles.get(r.id); return p ? valueAt(p.weightKg, now()) : null; }))),
  ];
  const acting = (t: CompareTeam) => {
    const sum = (kinds: typeof ACTING) => kinds.reduce((s, m) => s + t.heat.counts[m].reduce((x, y) => x + y, 0), 0);
    const acts = sum(ACTING), moves = acts + sum(REACTING);
    return moves ? (acts / moves) * 100 : null;
  };
  const racing = [
    duel('Avg finish', 'position', -1, (v) => `P${v.toFixed(1)}`, (t) => mean(raced(t).map((s) => s.avgPos.value))),
    duel('Sprints won', 'of group sprints', 1, (v) => `${Math.round(v)} %`, (t) => { const n = raced(t).reduce((s, x) => s + x.sprint.n, 0); return n ? (raced(t).reduce((s, x) => s + x.sprint.won, 0) / n) * 100 : null; }),
    duel('Attacks', 'per rider per race', 0, (v) => v.toFixed(1), (t) => mean(raced(t).map((s) => s.attacks.perRace.value))),
    duel('Marks attacks', 'goes with', 0, (v) => `${Math.round(v)} %`, (t) => mean(raced(t).map((s) => s.follows.responsePct.value))),
    duel('Acting', 'share of moves', 0, (v) => `${Math.round(v)} %`, acting),
  ].filter((r) => r.a !== null || r.b !== null);
  // Team power profile: the riders' 90-day bests averaged per duration.
  const avg = (t: CompareTeam) => AXES.map(({ secs }) => mean(t.riders.map((r) => r.bests.d90[unit][secs] || null)));
  const pa = avg(a), pb = avg(b);
  const spokes = AXES.map((ax, k) => judge({ k: ax.label, dir: 1, a: pa[k], b: pb[k], f: (v) => (perKg ? (v < 4 ? v.toFixed(2) : v.toFixed(1)) : `${Math.round(v)}`) }));
  const hasPower = spokes.some((s) => s.a !== null || s.b !== null);
  const wins = (rows: Judged[]) => [rows.filter((r) => r.win === 1).length, rows.filter((r) => r.win === -1).length];
  const sections: { title: string; icon: readonly [string, string]; rows: Judged[]; radar?: boolean }[] = [
    { title: 'Rating', icon: ICONS.power, rows: rating.filter((r) => r.a !== null || r.b !== null) },
    ...(hasPower ? [{ title: 'Power profile', icon: ICONS.Attacks, rows: spokes, radar: true }] : []),
    ...(racing.length ? [{ title: 'Racing', icon: ICONS.Sprint, rows: racing }] : []),
  ];
  const total = sections.reduce((s, g) => { const [x, y] = wins(g.rows); return [s[0] + x, s[1] + y]; }, [0, 0]);

  const info = (t: CompareTeam) => {
    const races = new Set(raced(t).flatMap((s) => s.races.map((r) => r.eventId))).size;
    return `${t.riders.length} ${t.riders.length === 1 ? 'rider' : 'riders'} · ${races} races scouted · ${days === null ? 'any time' : `last ${days} days`}`;
  };
  const shield = (t: CompareTeam, i: number) => (
    <span class="vs-ico vs-shield" aria-hidden="true">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" stroke="#E6EEF8" />
        <path d={i ? 'M13 7.5 9.5 12.5h3l-1 4 3.5-5h-3z' : 'M7.5 13c1.5-1.5 3-1.5 4.5 0s3 1.5 4.5 0'} stroke={t.color} />
      </svg>
    </span>
  );
  const last = history.slice(-5);
  const hA = last.filter((m) => m.a > m.b).length, hB = last.filter((m) => m.a < m.b).length;

  return (
    <section class="panel vs-card team-vs" style={{ '--team-a': a.color, '--team-b': b.color }} aria-label="Teams head to head">
      <div class="vs-stripe" aria-hidden="true"><i /><i /></div>
      <header class="tvs-head">
        <div class="tvs-team a">
          <div class="tvs-id"><div class="tvs-name" style={{ color: a.color }} title={a.name}>{a.name}</div><div class="vs-sub">{info(a)}</div></div>
          {shield(a, 0)}
        </div>
        <div class="tvs-mid">
          <div class="vs-badge" aria-label="versus">
            <svg width="56" height="56" viewBox="0 0 56 56" fill="none" aria-hidden="true">
              <path d="M28 3 49.5 15.5v25L28 53 6.5 40.5v-25z" stroke="#1E3550" stroke-width="1.5" fill="#0B1322" />
              <path d="M28 3 6.5 15.5v25L28 53" stroke={a.color} stroke-width="2" />
              <path d="M28 3 49.5 15.5v25L28 53" stroke={b.color} stroke-width="2" />
            </svg>
            <span>VS</span>
          </div>
          <span class="lbl" style={{ fontSize: '10px' }}>Head to head</span>
          <span class="vs-edge" style={{ margin: 0 }}>edge <b style={{ color: a.color }}>{total[0]}</b> – <b style={{ color: b.color }}>{total[1]}</b></span>
          <div class="tvs-hist" aria-label={last.length ? `Their last ${last.length} ${last.length === 1 ? 'meeting' : 'meetings'}: ${a.name} won ${hA}, ${b.name} won ${hB}. ${last.map((m) => `${m.date.slice(0, 10)} ${m.a}–${m.b}`).join(', ')}` : 'No past meetings found'}>
            {last.length ? (
              <>
                <span class="tvs-hist-t">History <b class="mono" style={{ color: a.color }}>{hA}</b> – <b class="mono" style={{ color: b.color }}>{hB}</b> · last {last.length}</span>
                <div class="tvs-games" aria-hidden="true">
                  {last.map((m) => {
                    const d = m.a - m.b, w = d > 0 ? 0 : d < 0 ? 1 : -1;
                    return (
                      <span key={m.eventId ?? m.date} class="tvs-game mono" title={`${m.date.slice(0, 10)}: ${a.name} ${m.a} – ${m.b} ${b.name}`}
                        style={{ background: w === 0 ? 'rgba(252,103,25,.18)' : w === 1 ? 'rgba(63,215,255,.14)' : 'rgba(255,255,255,.04)', borderColor: w === 0 ? a.color : w === 1 ? b.color : 'rgba(110,160,210,.3)', color: w === 0 ? LIGHT[0] : w === 1 ? LIGHT[1] : '#B9C6D8' }}>
                        {d > 0 ? `+${d}` : d < 0 ? `−${-d}` : '='}
                      </span>
                    );
                  })}
                </div>
                <span class="tvs-hist-k">ladder points · oldest → newest</span>
              </>
            ) : <span class="tvs-hist-k">No past meetings in the scouted riders' races</span>}
          </div>
        </div>
        <div class="tvs-team b">
          {shield(b, 1)}
          <div class="tvs-id"><div class="tvs-name" style={{ color: b.color }} title={b.name}>{b.name}</div><div class="vs-sub">{info(b)}</div></div>
        </div>
      </header>

      <div class="tvs-grid">
        {sections.map((g) => {
          const [wa, wb] = wins(g.rows);
          return (
            <section key={g.title} class="vs-sec" aria-label={g.title}>
              <div class="vs-sh">
                <Ico d={g.icon} />
                <span class="lbl">{g.title}</span>
                <span class="vs-edge">edge <b style={{ color: a.color }}>{wa}</b> – <b style={{ color: b.color }}>{wb}</b></span>
              </div>
              {g.radar ? <TeamRadar spokes={g.rows} names={[a.name, b.name]} colors={[a.color, b.color]} unit={unit} /> : g.rows.map((r) => <MRow key={r.k} r={r} />)}
            </section>
          );
        })}
      </div>
      <div class="vs-key tvs-key">bright = better where a metric has a better side · dim = behind · both bright = style, not quality</div>
    </section>
  );
}

/** Both teams' average bests on one radar; each spoke's outer ring is the better of the two, both values under its label. */
function TeamRadar({ spokes, names, colors, unit }: { spokes: Judged[]; names: [string, string]; colors: [string, string]; unit: Unit }) {
  const cx = 180, cy = 148, R = 96, n = spokes.length;
  const pt = (k: number, f: number): [number, number] => { const ang = -Math.PI / 2 + (k * 2 * Math.PI) / n; return [cx + Math.cos(ang) * R * f, cy + Math.sin(ang) * R * f]; };
  const poly = (fs: number[]) => fs.map((f, k) => pt(k, f).map((v) => v.toFixed(1)).join(',')).join(' ');
  const frac = (v: number | null, k: number) => { const m = Math.max(spokes[k].a ?? 0, spokes[k].b ?? 0); return v && m ? v / m : 0; };
  const label = (k: string) => k.replace(/(\d+)s$/, '$1 sec').replace(/(\d+)m$/, '$1 min');
  return (
    <>
      <svg width="100%" viewBox="0 0 360 290" class="tvs-radar" role="img"
        aria-label={`Team average power profile, ${unit === 'wkg' ? 'W/kg' : 'watts'}: ${spokes.map((s) => `${label(s.k)}: ${names[0]} ${s.fa}, ${names[1]} ${s.fb}`).join('; ')}`}>
        {[0.25, 0.5, 0.75, 1].map((f) => <polygon key={f} points={poly(spokes.map(() => f))} fill="none" stroke="#1E3550" stroke-width="1" />)}
        {spokes.map((s, k) => {
          const e = pt(k, 1), l = pt(k, 1.3);
          return (
            <g key={s.k}>
              <line x1={cx} y1={cy} x2={e[0]} y2={e[1]} stroke="#1E3550" stroke-width="1" />
              <text x={l[0]} y={l[1] - 4} text-anchor="middle" font-family="Chakra Petch, sans-serif" font-size="14" font-weight="700" letter-spacing="0.5" fill="#FFFFFF">{label(s.k)}</text>
              <text x={l[0]} y={l[1] + 12} text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="11" font-weight="700">
                <tspan fill={s.win === -1 ? DIM : LIGHT[0]}>{s.fa}</tspan><tspan fill="#5F7290"> · </tspan><tspan fill={s.win === 1 ? DIM : LIGHT[1]}>{s.fb}</tspan>
              </text>
            </g>
          );
        })}
        <polygon points={poly(spokes.map((s, k) => frac(s.a, k)))} fill={colors[0]} fill-opacity="0.22" stroke={colors[0]} stroke-width="2" />
        <polygon points={poly(spokes.map((s, k) => frac(s.b, k)))} fill={colors[1]} fill-opacity="0.12" stroke={colors[1]} stroke-width="2" />
      </svg>
      <div class="radar-note">team average · {unit === 'wkg' ? 'W/kg' : 'watts'} · outer ring = better of the two</div>
    </>
  );
}
