import type { RiderProfile, Side } from '../model/types';
import { stripTags } from '../ladder/fixture';
import type { Lineup, LineupRider } from '../model/lineup';
import { valueAt } from '../ladder/profile';
import { SMALL_SAMPLE, type RiderScout, type Stat } from './aggregate';
import { CURVE_BINS, type RaceDigest } from './digest';
import { ACTING, REACTING, initiativeSentence, teamHeat, type Band, type TeamHeat } from './heat';
import { AXES, phenotype, scores, type Gender } from './phenotype';
import { TURNOUT } from './turnout';
import { CHANCE_BANDS, type RiderChance } from './chance';

// The scouting page as Markdown for pasting into an LLM: plain sentences and small tables, units in
// every header, sample sizes next to every number, and a short glossary so the model reads the
// metrics the way the page means them. Only what the page shows; no Zwift ids, emails or raw pages.

export interface ExportInput {
  lineup: Lineup;
  /** The team sections shown, with their riders in page order. */
  sections: { side: Side; riders: number[] }[];
  scouts: Map<number, RiderScout>;
  profiles: Map<number, RiderProfile>;
  /** Each rider's chance to race (scout/chance.ts), where worked out. */
  chances: Map<number, RiderChance> | null;
  digests: RaceDigest[];
  settings: { perRider: number; days: number | null };
  /** For "generated" and the profile values; injectable for tests. */
  now?: Date;
}

/** Curve tables sample the race every this many bins (5 bins = every 10 %). */
const CURVE_STEP = 5;

export function scoutMarkdown(x: ExportInput): string {
  const { lineup: f } = x;
  const now = x.now ?? new Date();
  const isTeam = f.kind === 'team';
  const out: string[] = [];
  const title = isTeam ? f.teams.home.name : `${f.teams.home.name} vs ${f.teams.away.name}`;
  out.push(`# ${isTeam ? 'Team' : 'Opponent'} scouting: ${title}`, '');
  const facts = isTeam
    ? [f.team?.club && `club ${f.team.club}`, f.team?.races != null && `${f.team.races} ladder races, ${f.team.won ?? 0} won`, f.team?.lastRace && `last race ${day(f.team.lastRace)}`, `${f.riders.length} riders on the roster`]
    : [f.route && `route ${f.route}`, f.world && `world ${f.world}`, f.date && `date ${day(f.date)}`, f.distanceM && `${(f.distanceM / 1000).toFixed(1)} km`];
  out.push(`Zwift club ladder (ladder.cycleracing.club), ${isTeam ? 'team page' : 'fixture'}: ${facts.filter(Boolean).join(', ')}.`);
  out.push(`Scouted: up to ${x.settings.perRider} ladder races per rider, ${x.settings.days === null ? 'any date' : `from the last ${x.settings.days} days`}. Generated ${day(now.toISOString())} by Wattson.`, '');
  out.push(GLOSSARY, '');

  for (const { side, riders } of x.sections) {
    const team = f.teams[side].name;
    out.push(`## ${team}`, '');
    out.push(...initiative(teamHeat(x.digests.filter((d) => riders.includes(d.rider))), team));
    if (isTeam && x.chances) out.push(...lineUp(f, x.chances, x.profiles, riders));
    out.push(...strip(f, riders.map((id) => x.scouts.get(id)).filter((s): s is RiderScout => !!s), x.profiles));
    for (const id of riders) {
      const fr = f.riders.find((r) => r.id === id);
      const s = x.scouts.get(id);
      if (fr && s) out.push(...rider(fr, s, x.profiles.get(id) ?? null, x.chances?.get(id) ?? null, now));
    }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}

export interface PairingInput {
  lineup: Lineup;
  /** The two riders paired in the head to head, each with their team's scouted riders (for the team's initiative). */
  riders: { id: number; team: number[] }[];
  /** The side the reader rides for, if they said. */
  mine: Side | null;
  scouts: Map<number, RiderScout>;
  profiles: Map<number, RiderProfile>;
  digests: RaceDigest[];
  settings: { perRider: number; days: number | null };
  now?: Date;
}

/**
 * One pairing of the head to head (riders of the same rank by vELO, one per team) as Markdown for
 * an AI chat: the task first, then each rider in full with their team's initiative as context.
 */
export function pairingMarkdown(x: PairingInput): string {
  const { lineup: f } = x;
  const now = x.now ?? new Date();
  const riders = x.riders
    .map(({ id, team }) => ({ fr: f.riders.find((r) => r.id === id), s: x.scouts.get(id), team }))
    .filter((r): r is { fr: LineupRider; s: RiderScout; team: number[] } => !!r.fr && !!r.s);
  const label = (fr: LineupRider) => `${nameOf(fr, x.profiles)} (${f.teams[fr.side].name})`;
  const out: string[] = [];
  out.push(`# Head-to-head pairing: ${riders.map((r) => label(r.fr)).join(' vs ')}`, '');
  const facts = [f.route && `route ${f.route}`, f.world && `world ${f.world}`, f.date && `date ${day(f.date)}`, f.distanceM && `${(f.distanceM / 1000).toFixed(1)} km`];
  out.push(`Zwift club ladder (ladder.cycleracing.club) fixture ${f.teams.home.name} vs ${f.teams.away.name}: ${facts.filter(Boolean).join(', ')}.`);
  out.push('On the ladder the teams race each other as a whole; these two riders are paired because they rank the same by vELO in their teams, so they are likely to meet in the same group.');
  out.push(`Scouted: up to ${x.settings.perRider} ladder races per rider, ${x.settings.days === null ? 'any date' : `from the last ${x.settings.days} days`}. Generated ${day(now.toISOString())} by Wattson.`, '');
  const ours = riders.find((r) => r.fr.side === x.mine), theirs = riders.find((r) => r.fr.side !== x.mine);
  out.push('## Task', '');
  out.push(ours && theirs
    ? `I race for ${f.teams[ours.fr.side].name}. Work out how ${nameOf(ours.fr, x.profiles)} beats ${nameOf(theirs.fr, x.profiles)} in this race: where ${nameOf(theirs.fr, x.profiles)} is weak and strong, when to attack and when to follow, whether to take them to the line or drop them before it, and how to save energy until then. Base every point on the numbers below, say which ones, and say where the sample is too small to be sure.`
    : `Work out how each of these riders beats the other in this race: where each is weak and strong, when to attack and when to follow, whether to take it to the line or go before it, and how to save energy until then. Base every point on the numbers below, say which ones, and say where the sample is too small to be sure.`);
  out.push('');
  out.push(GLOSSARY, '');
  for (const { fr, s, team } of riders) {
    out.push(`## ${label(fr)}${fr.guess ? ' (not signed up: a guess from the roster)' : ''}`, '');
    // The rider's section without its own heading: the one above names them.
    out.push(...rider(fr, s, x.profiles.get(fr.id) ?? null, null, now).slice(2));
    out.push(...initiative(teamHeat(x.digests.filter((d) => team.includes(d.rider))), f.teams[fr.side].name).map((l) => l.replace(/^### Initiative \(whole team\)/, `### ${f.teams[fr.side].name}: initiative (whole team, for context)`)));
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}

const GLOSSARY = `### How to read this
- Attack: a surge that answers no group-mate's attack and gets the rider clear of the group or to its front; counter-attacks (answering an attack and getting clear of everyone, the attacker included) count as attacks. Sticks: still clear of the group they left 60 s later.
- Follow: a surge within 15 s of an attack from the rider's group that doesn't get them clear. "Goes with": share of the opponents' attacks out of the rider's group that they followed. Gap close: bridging to the group ahead.
- Hanging on: a hard surge inside the group that answers no attack and gets the rider neither clear nor to the front, i.e. keeping up with the pace. Chase: a surge while alone behind the group the rider was dropped from.
- Acting (offensive) = attacks and sprint launches; reacting (defensive) = follows, gap closes, hanging on and chases.
- Sprint: a group sprint at the line with the rider in the group. "Jumps": distance to the line where their sprint started. "In the wind": distance to the line ridden with no wheel ahead.
- Leading / sheltered / solo: share of racing time at the front of a group, on a wheel, and alone.
- Dropped: lost the front group for good before the first rider finished.
- Anaerobic: share of the race's work done above threshold (CP, else FTP). Smoothness: average power ÷ NP (100 % = perfectly even). Under pressure: smoothness in stretches at 88 % of FTP or more for 30 s+. HR drift: rise of HR relative to power over the race.
- HR curve: heart rate as % of the rider's own average in that race (100 = race average). W′: modelled W′ balance, 100 % = fresh.
- Power percentiles: vs cyclists of the same gender (Cycling Analytics tables). Rider type reads the shape of the bests, not the level.
- Chance to race: how likely the rider is in the team's next line-up (a fixture: this race's), guessed from the riders' ladder races (turnout, the year's races, other teams, power, the course); the chances add up to the usual line-up size, signed-up riders count 100 %. Likely ≥ ${Math.round(CHANCE_BANDS.likely * 100)} %, maybe ≥ ${Math.round(CHANCE_BANDS.maybe * 100)} %, unlikely ≥ ${Math.round(CHANCE_BANDS.unlikely * 100)} %, long shot below.
- Turnout: recency-weighted share of the team's ladder races in the last ${TURNOUT.windowDays / 7} weeks the rider rode.
- Positions in the race are % of the race distance (0 % start, 100 % finish).
- "(n=…)" after a number: it rests on fewer than ${SMALL_SAMPLE} events (attacks, sprints, …), so it is a hint, not a pattern. "Small sample" flags the same for races.`;

function initiative(h: TeamHeat, team: string): string[] {
  if (!h.n) return ['_No scouted races with replay data._', ''];
  const sum = (kinds: typeof ACTING) => kinds.reduce((s, m) => s + h.counts[m].reduce((a, b) => a + b, 0), 0);
  const acts = sum(ACTING), reacts = sum(REACTING), moves = acts + reacts;
  const out = ['### Initiative (whole team)', ''];
  out.push(`${moves} moves in ${h.n} rider-races (${h.riders} riders)${h.n < SMALL_SAMPLE ? ' (small sample)' : ''}: ${moves ? Math.round((acts / moves) * 100) : 0} % acting (${h.counts.attack.reduce((a, b) => a + b, 0)} attacks, ${h.counts.sprint.reduce((a, b) => a + b, 0)} sprint launches), ${moves ? 100 - Math.round((acts / moves) * 100) : 0} % reacting (${h.counts.follow.reduce((a, b) => a + b, 0)} follows, ${h.counts.close.reduce((a, b) => a + b, 0)} gap closes, ${h.counts.hold.reduce((a, b) => a + b, 0)} hanging on, ${h.counts.chase.reduce((a, b) => a + b, 0)} chases).`);
  out.push(initiativeSentence(team, h.phases), '');
  if (h.phases.length) {
    out.push('Phases:', '', '| Phase | Race distance | Acting moves | Reacting moves | Leans |', '|---|---|---|---|---|');
    for (const p of h.phases) {
      const lean = p.quiet ? 'quiet' : p.acts > p.reacts ? 'acts' : p.reacts > p.acts ? 'reacts' : 'even';
      out.push(`| ${p.where} | ${pc(p.from)}–${pc(p.to)} % | ${p.acts} | ${p.reacts} | ${lean} |`);
    }
    out.push('');
  }
  out.push(`Along the race (moves per rider-race, smoothed; HR and W′ team mean with the lowest–highest rider):`, '');
  out.push('| Race distance | Acting / race | Reacting / race | HR % of race avg | W′ left % |', '|---|---|---|---|---|');
  for (let k = 0; k < CURVE_BINS; k += CURVE_STEP) {
    const ks = Array.from({ length: CURVE_STEP }, (_, i) => k + i);
    const avg = (xs: number[]) => ks.reduce((s, i) => s + xs[i], 0);
    out.push(`| ${pc(k)}–${pc(k + CURVE_STEP)} % | ${avg(h.act).toFixed(2)} | ${avg(h.react).toFixed(2)} | ${bandAt(h.hr, ks)} | ${bandAt(h.wbal, ks)} |`);
  }
  out.push('');
  return out;
}

function bandAt(b: Band, ks: number[]): string {
  const m = (xs: (number | null)[]) => {
    const vs = ks.map((k) => xs[k]).filter((v): v is number => v !== null);
    return vs.length ? vs.reduce((a, c) => a + c, 0) / vs.length : null;
  };
  const mean = m(b.mean), lo = m(b.lo), hi = m(b.hi);
  if (mean === null) return '—';
  return lo !== null && hi !== null ? `${Math.round(mean)} (${Math.round(lo)}–${Math.round(hi)})` : `${Math.round(mean)}`;
}

function lineUp(f: Lineup, chances: Map<number, RiderChance>, profiles: Map<number, RiderProfile>, scouted: number[]): string[] {
  const rows = [...f.riders].sort((a, b) => (chances.get(b.id)?.p ?? -1) - (chances.get(a.id)?.p ?? -1) || (b.roster?.lastRace ?? '').localeCompare(a.roster?.lastRace ?? ''));
  const teamRaces = Math.max(0, ...rows.map((r) => chances.get(r.id)?.turnout?.teamRaces ?? 0));
  const out = ['### Likely line-up', '', `By chance to race the team's next race; rode: of the team's ${teamRaces} ladder races in the last ${TURNOUT.windowDays / 7} weeks.`, ''];
  out.push('| Rider | Chance to race | Rode | Last for team | Also rode for | Cat | ELO (90 d best / now) | FTP W | FTP W/kg | Weight kg | Type | Scouted |', '|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const r of rows) {
    const c = chances.get(r.id), t = c?.turnout, ro = r.roster;
    out.push(row([
      nameOf(r, profiles),
      c ? `${Math.round(c.p * 100)} % ${c.band}` : '—',
      t ? `${t.rode} / ${t.teamRaces}` : '—',
      t?.lastForTeam ? day(t.lastForTeam) : '—',
      t?.otherTeams.join(', ') || '—',
      ro?.category ?? '—',
      ro?.elo ? `${Math.round(ro.elo)}${ro.eloNow ? ` / ${Math.round(ro.eloNow)}` : ''}` : '—',
      ro?.ftp ? `${Math.round(ro.ftp)}` : '—',
      ro?.ftp && ro.weightKg ? (ro.ftp / ro.weightKg).toFixed(2) : '—',
      ro?.weightKg ? ro.weightKg.toFixed(1) : '—',
      phenotype(r.bests.d90, r.gender ?? 'male')?.type ?? '—',
      scouted.includes(r.id) ? 'yes' : 'no',
    ]));
  }
  out.push('');
  return out;
}

function strip(f: Lineup, scouts: RiderScout[], profiles: Map<number, RiderProfile>): string[] {
  const withRaces = scouts.filter((s) => s.races.length);
  if (!withRaces.length) return [];
  const name = (id: number) => { const r = f.riders.find((x) => x.id === id); return r ? nameOf(r, profiles) : '?'; };
  const top = (score: (s: RiderScout) => number | null) => {
    let best: RiderScout | null = null, bv = -Infinity;
    for (const s of withRaces) { const v = score(s); if (v !== null && v > bv) { bv = v; best = s; } }
    return best && bv > 0 ? best : null;
  };
  const attacker = top((s) => s.attacks.perRace.value);
  const sprinter = top((s) => (s.sprint.n ? s.sprint.won * 100 + (s.sprint.peakWkg.value ?? 0) : null));
  const marker = top((s) => s.follows.responsePct.value);
  const races = new Set(withRaces.flatMap((s) => s.races.map((r) => r.eventId))).size;
  const out = ['### Team summary', '', `- Races scouted: ${races}`];
  if (attacker) out.push(`- Most attacks: ${name(attacker.rider)}, ${attacker.attacks.perRace.value!.toFixed(1)} per race`);
  if (sprinter) out.push(`- Sprinter: ${name(sprinter.rider)}, won ${sprinter.sprint.won} of ${sprinter.sprint.n} group sprints`);
  if (marker) out.push(`- Marks attacks: ${name(marker.rider)}, goes with ${Math.round(marker.follows.responsePct.value!)} % of opponents' attacks`);
  out.push('');
  return out;
}

function rider(fr: LineupRider, s: RiderScout, p: RiderProfile | null, c: RiderChance | null, now: Date): string[] {
  const iso = now.toISOString();
  const ftp = p ? valueAt(p.ftp, iso) ?? valueAt(p.zftp, iso) : null;
  const kg = p ? valueAt(p.weightKg, iso) : null;
  const velo = p ? valueAt(p.velo1, iso) : null;
  const velo90 = p ? valueAt(p.velo1, new Date(now.getTime() - 90 * 864e5).toISOString()) : null;
  const n = s.races.length;
  const gender: Gender = fr.gender ?? (s.races.find((r) => r.gender)?.gender === 'FEMALE' ? 'female' : 'male');
  const out = [`### ${nameOf(fr, p)}${fr.guess ? ' (not signed up: a guess from the roster)' : ''}`, ''];
  out.push(`- ${[p?.category && `Cat ${p.category}`, p?.country && `country ${p.country.toUpperCase()}`, `FTP ${ftp ? `${Math.round(ftp)} W` : '—'}${ftp && kg ? ` (${(ftp / kg).toFixed(2)} W/kg)` : ''}`, `weight ${kg ? `${kg.toFixed(1)} kg` : '—'}`, `vELO ${velo ? Math.round(velo) : '—'}${velo && velo90 ? ` (${velo - velo90 >= 0 ? '+' : '−'}${Math.abs(Math.round(velo - velo90))} in 90 days)` : ''}`].filter(Boolean).join(', ')}`);
  out.push(`- Scouted: ${n} ${n === 1 ? 'race' : 'races'}${n ? `, team record W${s.record.w} L${s.record.l}${s.record.d ? ` D${s.record.d}` : ''}` : ''}${n > 0 && n < SMALL_SAMPLE ? ' (small sample: read the numbers below as hints)' : ''}`);
  const to = c?.turnout;
  if (c) out.push(`- Chance to race: ${c.band}, ${Math.round(c.p * 100)} %${to && !c.declared && !c.notRacing ? `; turnout ${to.pct === null ? '—' : `${Math.round(to.pct)} %`}, rode ${to.rode} of ${to.teamRaces} team races in ${TURNOUT.windowDays / 7} weeks; last for the team ${to.lastForTeam ? day(to.lastForTeam) : 'never'}${to.otherTeams.length ? `; also rode for ${to.otherTeams.join(', ')}` : ''}${c.moved ? '; moved to another team' : ''}` : ''}`);
  out.push(...power(fr, gender));

  if (!n) { out.push('', '_No races with replay data in the chosen window._', ''); return out; }
  const a = s.attacks, f = s.follows, sp = s.sprint;
  out.push(
    `- Attacks: ${v(a.perRace, (x) => x.toFixed(1))} per race (${a.total} in total); sticks ${v(a.stuckPct, pct)}; typical length ${v(a.durS, (x) => `${Math.round(x)} s`)} at ${v(a.wkg, (x) => `${x.toFixed(1)} W/kg`)}, ${v(a.pctRef, (x) => `${Math.round(x)} % of FTP`)}; ${v(a.climbPct, pct)} on climbs (≥ 2 %). Where: first third ${a.where[0]}, middle third ${a.where[1]}, last third ${a.where[2]}, final 10 % ${a.where[3]}.`,
    `- Counters: ${v(f.perRace, (x) => x.toFixed(1))} follows per race, reacting in ${v(f.latencyS, (x) => `${Math.round(x)} s`)}; goes with ${v(f.responsePct, pct)} of opponents' attacks; ${v(s.closes.perRace, (x) => x.toFixed(1))} gap closes per race; hangs on ${v(s.holds.perRace, (x) => x.toFixed(1))} and chases ${v(s.chases.perRace, (x) => x.toFixed(1))} per race.`,
    sp.n === 0
      ? '- Sprint: no group sprints in the scouted races.'
      : `- Sprint: won ${sp.won} of ${sp.n} group sprints${sp.n < SMALL_SAMPLE ? ' (small sample)' : ''}${sp.forWin ? `, ${sp.forWin} of them for the win` : ''}; jumps ${plain(sp.toLineM, (x) => `${Math.round(x)} m`)} from the line; peak ${plain(sp.peakWkg, (x) => `${x.toFixed(1)} W/kg`)}; ${plain(sp.windM, (x) => `${Math.round(x)} m`)} in the wind (medians).`,
    `- Riding: leading ${v(s.style.leadingPct, pct)}, sheltered ${v(s.style.shelteredPct, pct)}, solo ${v(s.style.soloPct, pct)}; behind the front group ${v(s.style.behindPct, pct)} of the race distance; dropped in ${s.races.filter((r) => r.dropped).length} of ${n}${s.dropped.frac.value !== null ? `, typically at ${v(s.dropped.frac, (x) => `${Math.round(x * 100)} %`)} of the race` : ''}; average place ${v(s.avgPos, (x) => x.toFixed(1))}.`,
    `- Energy: anaerobic share ${v(s.energy.anaerobicPct, pct)} (${v(s.energy.anaerobicKjKg, (x) => `${x.toFixed(1)} kJ/kg`)} above threshold); smoothness ${v(s.energy.smoothPct, pct)}, under pressure ${v(s.energy.pressureSmoothPct, pct)} (${s.energy.pressurePerRace.value !== null ? s.energy.pressurePerRace.value.toFixed(1) : '—'} pressure spells per race); HR drift ${v(s.energy.driftPct, pct)}.`,
    `- Race power: median average ${v(s.power.avgWkg, (x) => `${x.toFixed(2)} W/kg`)}; best 5 s ${v(s.power.best5sWkg, (x) => `${x.toFixed(1)} W/kg`)}; best 1 min ${v(s.power.best1mWkg, (x) => `${x.toFixed(1)} W/kg`)}.`,
    '',
    'Scouted races (newest first; positions are % of the race distance):',
    '',
    '| Date | For | Against | Result | Place | Attacks at | Follows at | Gap closes at | Sprint | Dropped at |',
    '|---|---|---|---|---|---|---|---|---|---|',
  );
  for (const r of s.races) {
    const at = (fs: number[]) => (fs.length ? fs.map((x) => `${Math.round(x * 100)}`).join(', ') : '—');
    const spr = r.sprint ? `${r.sprint.place} of ${r.sprint.groupSize}${r.sprint.forWin ? ' (for the win)' : ''}${r.sprint.toLineM != null ? `, from ${Math.round(r.sprint.toLineM)} m` : ''}` : '—';
    out.push(row([
      day(r.date), r.team, r.opponent, r.result,
      r.dq ? 'DQ' : r.finishPos ? `${r.finishPos} of ${r.finishers}` : 'DNF',
      at(r.attacks.map((x) => x.frac)), at(r.follows.map((x) => x.frac)), at(r.closes.map((x) => x.frac)),
      spr, r.dropped ? `${Math.round(r.dropped.frac * 100)} %` : '—',
    ]));
  }
  out.push('');
  return out;
}

function power(fr: LineupRider, gender: Gender): string[] {
  if (!Object.keys(fr.bests.d90.wkg).length) return [];
  const t = phenotype(fr.bests.d90, gender);
  const out: string[] = [];
  if (t) {
    out.push(`- Rider type: ${t.type}${t.type === 'All-rounder' ? ` (no duration stands out; best ${t.best.label}, +${Math.round(t.best.abovePct)} %)` : `, strongest at ${t.best.label}, ${Math.round(t.best.abovePct)} % above their own average`}${t.runnerUp && t.runnerUp.behind < 5 ? `; close to ${t.runnerUp.type.toLowerCase()}` : ''}`);
  }
  const p90 = scores(fr.bests.d90, gender, 'wkg'), p30 = scores(fr.bests.d30, gender, 'wkg');
  const cell = (b: Record<number, number>, secs: number, digits: number) => (b[secs] ? b[secs].toFixed(digits) : '—');
  out.push('', `Power bests (percentile vs ${gender === 'female' ? 'women' : 'men'}, by W/kg):`, '');
  out.push(`| | ${AXES.map((a) => a.label).join(' | ')} |`, `|---|${AXES.map(() => '---').join('|')}|`);
  out.push(`| 30 d W/kg | ${AXES.map((a) => cell(fr.bests.d30.wkg, a.secs, 2)).join(' | ')} |`);
  out.push(`| 90 d W/kg | ${AXES.map((a) => cell(fr.bests.d90.wkg, a.secs, 2)).join(' | ')} |`);
  out.push(`| All time W/kg | ${AXES.map((a) => cell(fr.bests.all.wkg, a.secs, 2)).join(' | ')} |`);
  out.push(`| 90 d W | ${AXES.map((a) => cell(fr.bests.d90.w, a.secs, 0)).join(' | ')} |`);
  out.push(`| 90 d percentile | ${p90.map((x) => (x === null ? '—' : Math.round(x))).join(' | ')} |`);
  out.push(`| 30 d percentile | ${p30.map((x) => (x === null ? '—' : Math.round(x))).join(' | ')} |`, '');
  return out;
}

/** A value with its sample size when that is small (few races is said once per rider). */
function v(s: Stat, f: (x: number) => string): string {
  if (s.value === null) return '—';
  return s.n < SMALL_SAMPLE && s.of !== 'races' ? `${f(s.value)} (n=${s.n})` : f(s.value);
}

/** A value whose sample size the sentence already gives. */
const plain = (s: Stat, f: (x: number) => string) => (s.value === null ? '—' : f(s.value));
const pct = (x: number) => `${Math.round(x)} %`;
const pc = (bin: number) => Math.round((bin / CURVE_BINS) * 100);
const day = (iso: string) => iso.slice(0, 10);
/** A table row; pipes in names would break the table. */
const row = (cells: string[]) => `| ${cells.map((c) => c.replace(/\|/g, '/')).join(' | ')} |`;

function nameOf(r: LineupRider, p: RiderProfile | Map<number, RiderProfile> | null): string {
  const prof = p instanceof Map ? p.get(r.id) : p;
  return stripTags(prof?.name || r.name);
}
