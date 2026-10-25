import { useRef } from 'preact/hooks';
import type { Bests, RiderProfile } from '../../kernel/model/types';
import type { LineupRider } from '../../kernel/model/lineup';
import { valueAt } from '../../kernel/ladder/profile';
import type { RiderScout } from '../../kernel/scout/aggregate';
import { ACTING, REACTING, type TeamHeat } from '../../kernel/scout/heat';
import { forecast, type Forecast } from '../../kernel/scout/forecast';
import type { Meeting } from '../../kernel/scout/history';
import { AXES, type Unit } from '../../kernel/scout/phenotype';
import { stripTags } from '../../kernel/ladder/fixture';
import * as fmt from '../../ui/kit/format';
import { tipHandlers, type TipContent } from '../../ui/kit/Info';
import { ICONS, Ico, judge, MRow, type Duel, type Judged } from './PairCard';
import { PairRadar, radarScale } from './Radar';
import { CardTools } from './RiderCard';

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

/** The radar's values: lighter shades of the team colours, so they read on the dark ground. */
const LIGHT = ['#FFB48A', '#9BE9FF'];

/** A past meeting on hover: who won by how much, where, and the scouted riders who rode it. */
function meetingTip(m: Meeting, [a, b]: [CompareTeam, CompareTeam]): TipContent {
  const d = m.a - m.b, by = Math.abs(d);
  const won = d > 0 ? a : d < 0 ? b : null;
  return {
    title: `${fmt.date(m.date)}${m.route ? ` · ${m.route}` : ''}`,
    text: won
      ? `${won.name} won by ${by} ladder ${by === 1 ? 'point' : 'points'}, ${Math.max(m.a, m.b)} – ${Math.min(m.a, m.b)}.${m.world ? ` In ${m.world}.` : ''}`
      : `A draw, ${m.a} – ${m.b}.${m.world ? ` In ${m.world}.` : ''}`,
    color: won?.color,
    rows: [
      [a.name, `${m.a} pts`],
      [b.name, `${m.b} pts`],
      ...m.riders.map((r): [string, string] => [stripTags(r.name), [r.position !== null && `P${r.position}`, r.points !== null && `${r.points} pts`, (r.side ? b : a).name].filter(Boolean).join(' · ')]),
    ],
  };
}

/** The two teams' racing riders and their vELO now, for the forecast. */
function expected([a, b]: [CompareTeam, CompareTeam]): Forecast | null {
  return forecast([a, b].flatMap((t, side) => t.riders.filter((r) => !r.notRacing).map((r) => {
    const p = t.profiles.get(r.id), v = p ? valueAt(p.velo1, now()) : null;
    return { id: r.id, side: side as 0 | 1, rating: v || null };
  })));
}

const pct = (x: number) => `${Math.round(x * 100)} %`;

/** The forecast on hover: both teams' expected points, the odds, and each rider's expected place. */
function forecastTip(f: Forecast, [a, b]: [CompareTeam, CompareTeam]): TipContent {
  const d = f.a - f.b, fav = Math.abs(d) < 0.5 ? null : d > 0 ? a : b;
  const name = (side: 0 | 1, id: number) => stripTags((side ? b : a).riders.find((r) => r.id === id)?.name ?? String(id));
  const guessed = f.riders.some((r) => r.guessed);
  return {
    title: 'Expected ladder score',
    text: `${fav ? `${fav.name} by about ${Math.round(Math.abs(d))} ${Math.round(Math.abs(d)) === 1 ? 'point' : 'points'}` : 'Too close to call'}. From the racing riders' vELO now: a higher rating finishes ahead more often (400 apart: 10 times in 11), the race simulated 4,000 times, 11 − place points each.${guessed ? ' Riders without a vELO count as their team\'s average (~).' : ''} A guide, not a result: turnout, tactics and the route are not in it.`,
    color: fav?.color,
    // Each team, then its riders by expected place.
    rows: ([a, b] as const).flatMap((t, side): [string, string][] => [
      [t.name, `${(side ? f.b : f.a).toFixed(1)} pts · win ${pct(side ? f.loss : f.win)}`],
      ...f.riders.filter((r) => r.side === side).sort((x, y) => x.place - y.place)
        .map((r): [string, string] => [`  ${name(r.side, r.id)}${r.guessed ? ' ~' : ''}`, `P${r.place.toFixed(1)} · ${r.points.toFixed(1)} pts`]),
    ]).concat(f.draw >= 0.005 ? [['Draw', pct(f.draw)]] : []),
  };
}

export function TeamCompare({ teams: [a, b], days, unit, onUnit, history }: { teams: [CompareTeam, CompareTeam]; days: number | null; unit: Unit; onUnit(u: Unit): void; history: Meeting[] }) {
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
  // Team power profile: the riders' bests averaged per duration, in both units.
  const teamBests = (t: CompareTeam, window: 'd90' | 'd30'): Bests => {
    const of = (u: Unit) => Object.fromEntries(AXES.flatMap(({ secs }) => { const v = mean(t.riders.map((r) => r.bests[window][u][secs] || null)); return v === null ? [] : [[secs, v]]; }));
    return { wkg: of('wkg'), w: of('w') };
  };
  const [ba, bb] = [a, b].map((t) => ({ d90: teamBests(t, 'd90'), d30: teamBests(t, 'd30') }));
  const pa = AXES.map(({ secs }) => ba.d90[unit][secs] ?? null), pb = AXES.map(({ secs }) => bb.d90[unit][secs] ?? null);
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
  const card = useRef<HTMLElement>(null);
  const fc = expected([a, b]);
  const last = history.slice(-5);
  const hA = last.filter((m) => m.a > m.b).length, hB = last.filter((m) => m.a < m.b).length;

  return (
    <section ref={card} class="panel scout-card pair-card vs-card team-vs" style={{ '--team-a': a.color, '--team-b': b.color }} aria-label="Teams head to head">
      <CardTools card={card} name={`${a.name} vs ${b.name}`} side="right" md={{ noun: 'team comparison', hint: 'both teams in numbers and their past meetings, to plan the race' }}
        pairing={() => teamMarkdown([a.name, b.name], sections, history, info, [a, b], days, unit, fc)} />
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
          {fc && (() => {
            const d = Math.round(fc.a - fc.b), w = d > 0 ? 0 : d < 0 ? 1 : -1;
            return (
              <div class="tvs-fc" tabIndex={0} {...tipHandlers(forecastTip(fc, [a, b]))}
                aria-label={`Expected score: ${a.name} ${fc.a.toFixed(1)}, ${b.name} ${fc.b.toFixed(1)}. ${a.name} wins ${pct(fc.win)}, ${b.name} ${pct(fc.loss)}.`}>
                <span class="tvs-hist-t">Expected <b class="mono" style={{ color: a.color }}>{Math.round(fc.a)}</b> – <b class="mono" style={{ color: b.color }}>{Math.round(fc.b)}</b></span>
                <span class="tvs-game mono" aria-hidden="true"
                  style={{ background: w === 0 ? 'rgba(252,103,25,.18)' : w === 1 ? 'rgba(63,215,255,.14)' : 'rgba(255,255,255,.04)', borderColor: w === 0 ? a.color : w === 1 ? b.color : 'rgba(110,160,210,.3)', color: w === 0 ? LIGHT[0] : w === 1 ? LIGHT[1] : '#B9C6D8', borderStyle: 'dashed' }}>
                  {d > 0 ? `+${d}` : d < 0 ? `−${-d}` : '='}
                </span>
                <span class="tvs-fc-odds" aria-hidden="true">
                  <i style={{ width: pct(fc.win).replace(' ', ''), background: a.color }} />
                  <i style={{ width: pct(fc.draw).replace(' ', ''), background: '#5B6B82' }} />
                  <i style={{ flex: 1, background: b.color }} />
                </span>
                <span class="tvs-hist-k">win <b style={{ color: LIGHT[0] }}>{pct(fc.win)}</b> – <b style={{ color: LIGHT[1] }}>{pct(fc.loss)}</b> · from vELO</span>
              </div>
            );
          })()}
          <div class="tvs-hist" aria-label={last.length ? `Their last ${last.length} ${last.length === 1 ? 'meeting' : 'meetings'}: ${a.name} won ${hA}, ${b.name} won ${hB}. ${last.map((m) => `${m.date.slice(0, 10)} ${m.a}–${m.b}`).join(', ')}` : 'No past meetings found'}>
            {last.length ? (
              <>
                <span class="tvs-hist-t">History <b class="mono" style={{ color: a.color }}>{hA}</b> – <b class="mono" style={{ color: b.color }}>{hB}</b> · last {last.length}</span>
                <div class="tvs-games" aria-hidden="true">
                  {last.map((m) => {
                    const d = m.a - m.b, w = d > 0 ? 0 : d < 0 ? 1 : -1;
                    return (
                      <span key={m.eventId ?? m.date} class="tvs-game mono" {...tipHandlers(meetingTip(m, [a, b]))}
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
              {g.radar ? (
                <PairRadar
                  riders={[{ name: a.name, ...ba, gender: 'male', color: a.color }, { name: b.name, ...bb, gender: 'male', color: b.color }]}
                  scale={radarScale([ba.d90, bb.d90])}
                  unit={unit}
                  onUnit={onUnit}
                  hover
                  what="team average"
                  note={`team average · 90 days · ${perKg ? 'W/kg' : 'watts'} · outer ring = better of the two`}
                />
              ) : g.rows.map((r) => <MRow key={r.k} r={r} />)}
            </section>
          );
        })}
      </div>
      <div class="vs-key tvs-key">bright = better where a metric has a better side · dim = behind · both bright = style, not quality</div>
    </section>
  );
}

/** The Team VS card as Markdown for an AI chat: one table per box, and the teams' past meetings. */
function teamMarkdown(names: [string, string], sections: { title: string; rows: Judged[] }[], history: Meeting[], info: (t: CompareTeam) => string, teams: [CompareTeam, CompareTeam], days: number | null, unit: Unit, fc: Forecast | null): string {
  const cell = (s: string) => s.replace(/\|/g, '\\|');
  const out = [
    `# ${names[0]} vs ${names[1]}: the teams compared`,
    '',
    `Zwift club ladder (ladder.cycleracing.club), from Wattson's scouting, ${days === null ? 'races of any date' : `races from the last ${days} days`}. ${names[0]}: ${info(teams[0])}. ${names[1]}: ${info(teams[1])}. Team values are averages over the riders scouted. "Ahead" marks the better team where a measure has a better side; style measures have none.`,
    '',
  ];
  for (const g of sections) {
    out.push(`## ${g.title}${g.title === 'Power profile' ? ` (team average of 90-day bests, ${unit === 'wkg' ? 'W/kg' : 'W'})` : ''}`, '', `| Measure | ${cell(names[0])} | ${cell(names[1])} | Ahead |`, '| --- | ---: | ---: | --- |');
    for (const r of g.rows) out.push(`| ${cell(r.k)}${r.x ? ` (${cell(r.x)})` : ''} | ${r.fa} | ${r.fb} | ${r.win === 1 ? cell(names[0]) : r.win === -1 ? cell(names[1]) : r.dir === 0 ? 'style' : '—'} |`);
    out.push('');
  }
  if (fc) {
    out.push('## Expected score', '', `From the racing riders' vELO now, the race simulated as an Elo finish order (11 − place points each): ${cell(names[0])} ${fc.a.toFixed(1)}, ${cell(names[1])} ${fc.b.toFixed(1)}. ${cell(names[0])} wins ${pct(fc.win)}, ${cell(names[1])} ${pct(fc.loss)}, draw ${pct(fc.draw)}.`, '');
  }
  out.push('## Past meetings', '');
  if (!history.length) out.push("None found in the scouted riders' ladder races.");
  else {
    out.push(`| Date | ${cell(names[0])} | ${cell(names[1])} |`, '| --- | ---: | ---: |');
    for (const m of history) out.push(`| ${m.date.slice(0, 10)} | ${m.a} | ${m.b} |`);
    out.push('', "Only meetings a scouted rider raced in are known.");
  }
  return out.join('\n') + '\n';
}
