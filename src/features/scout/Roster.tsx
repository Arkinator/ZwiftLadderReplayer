import { type RiderProfile } from '../../kernel/model/types';
import { stripTags } from '../../kernel/ladder/fixture';
import { type Lineup } from '../../kernel/model/lineup';
import { phenotype } from '../../kernel/scout/phenotype';
import { TURNOUT, TURNOUT_MIN_RACES } from '../../kernel/scout/turnout';
import { CHANCE_BANDS, type ChanceBand, type RiderChance, type TeamChances } from '../../kernel/scout/chance';
import { Info, Warn } from '../../ui/kit/Info';
import { ago, jumpToCard } from './common';

export const pc = (p: number) => Math.round(p * 100);

export const CHANCE_INFO =
  "Chance to race: how likely the rider is in the team's next line-up (on a fixture page, this race's), guessed from the riders' ladder races. " +
  `It weighs how often they rode for the team lately (turnout: the share of the team's races in the last ${TURNOUT.windowDays / 7} weeks they rode, recent ones weighted more) and over the year, ` +
  'races for other teams, a move to another team, a race the day before, their power and, where the route is known, how it suits the course. ' +
  "The chances add up to the team's usual line-up size: riders compete for the places. Signed-up riders are in for sure. " +
  `Likely ≥ ${pc(CHANCE_BANDS.likely)} %, maybe ≥ ${pc(CHANCE_BANDS.maybe)} %, unlikely ≥ ${pc(CHANCE_BANDS.unlikely)} %, a long shot below. ` +
  'On past fixtures it came closer to who rode than turnout alone.';

export const bandClass = (b: ChanceBand) => 'tband ' + b.toLowerCase().replace(/\s+/g, '-');

/** Turnout's evidence behind a chance, in a few words: how often they rode, when last, for whom else. */
function evidence(c: RiderChance): string[] {
  const t = c.turnout;
  return [
    c.full && 'the signed-up riders fill the usual line-up',
    t ? `rode ${t.rode} of ${t.teamRaces} in ${TURNOUT.windowDays / 7} wk` : 'no profile',
    t && `last for the team ${t.lastForTeam ? ago(t.lastForTeam) : 'never'}`,
    t && t.otherTeams.length > 0 && `also rode for ${t.otherTeams.join(', ')}`,
    c.moved && 'moved to another team',
    c.justRaced && 'raced the day before',
  ].filter((x): x is string => !!x);
}

export function ChanceLine({ c }: { c: RiderChance }) {
  const t = c.turnout;
  return (
    <div class="sc-line">
      <span class={bandClass(c.band)}>{c.band}</span>{' '}
      chance to race <b class="mono">{pc(c.p)} %</b>
      {t && t.teamRaces > 0 && t.teamRaces < TURNOUT_MIN_RACES && <Warn title="Few team races" text={`The team rode only ${t.teamRaces} ladder ${t.teamRaces === 1 ? 'race' : 'races'} in the window.`} />}
      <Info title="Chance to race" text={CHANCE_INFO} />
      {!c.declared && !c.notRacing && <span class="dim"> · {evidence(c).join(' · ')}</span>}
    </div>
  );
}

/** The whole roster by its chance to race the team's next race: who is likely to line up, and what kind of rider they are. */
export function RosterTable({ lineup, chances, profiles, scouted }: { lineup: Lineup; chances: TeamChances; profiles: Map<number, RiderProfile>; scouted: number[] }) {
  const rows = lineup.riders
    .map((r) => ({ r, c: chances.riders.get(r.id) ?? null, type: phenotype(r.bests.d90, r.gender ?? 'male') }))
    .sort((a, b) => (b.c?.p ?? -1) - (a.c?.p ?? -1) || (b.r.roster?.lastRace ?? '').localeCompare(a.r.roster?.lastRace ?? ''));
  const { teamRaces } = chances;
  return (
    <div class="panel scout-roster">
      <div class="lbl">Likely line-up<Info title="Chance to race" text={CHANCE_INFO} />
        <span class="mono dim" style={{ marginLeft: '8px', letterSpacing: 0, textTransform: 'none' }}>
          {chances.size} riders expected{chances.pNew >= 0.5 ? `, about ${Math.round(chances.pNew)} of them new to the team` : ''} · {teamRaces} team races in {TURNOUT.windowDays / 7} weeks
        </span>
        {teamRaces < TURNOUT_MIN_RACES && <Warn title="Few team races" text={`Only ${teamRaces} team races in the window: the guess says little yet.`} />}
      </div>
      <table class="an-table">
        <thead><tr><th>Rider</th><th title="Chance to race the team's next race">Chance</th><th title={`Team races in the last ${TURNOUT.windowDays / 7} weeks they rode`}>Rode</th><th>Last for team</th><th>Cat</th><th title="Category ELO: zwiftracing.app rating, best of the last 90 days">ELO</th><th>FTP</th><th>Weight</th><th>Type</th><th>Card</th></tr></thead>
        <tbody>
          {rows.map(({ r, c, type }) => { const t = c?.turnout ?? null; return (
            <tr key={r.id}>
              <td>
                {scouted.includes(r.id) ? (
                  <button class="linkbtn rname" onClick={() => jumpToCard(r.id)} title="Go to their card">{stripTags(profiles.get(r.id)?.name || r.name)}</button>
                ) : (
                  stripTags(profiles.get(r.id)?.name || r.name)
                )}
              </td>
              <td>
                <div class="tbar"><i style={{ width: `${c ? pc(c.p) : 0}%` }} /></div>
                <span class="mono">{c ? `${pc(c.p)} %` : '—'}</span> {c && <span class={bandClass(c.band)} title={evidence(c).join(' · ')}>{c.band}</span>}
              </td>
              <td class="mono">{t ? `${t.rode} / ${t.teamRaces}` : '—'}</td>
              <td class="mono">{t?.lastForTeam ? ago(t.lastForTeam) : '—'}{t && t.otherTeams.length > 0 && <span class="tag" title={`Also rode for ${t.otherTeams.join(', ')}${c?.moved ? '; moved: their latest race was for another team' : ''}`}>+{t.otherTeams.length} team</span>}</td>
              <td class="mono">{r.roster?.category ?? '—'}</td>
              <td class="mono" title={r.roster?.eloNow ? `Now ${Math.round(r.roster.eloNow)}` : undefined}>{r.roster?.elo ? Math.round(r.roster.elo) : '—'}</td>
              <td class="mono">
                {r.roster?.ftp ? `${Math.round(r.roster.ftp)} W` : '—'}
                {r.roster?.ftp && r.roster.weightKg ? <span class="dim"> {(r.roster.ftp / r.roster.weightKg).toFixed(2)}</span> : null}
              </td>
              <td class="mono">{r.roster?.weightKg ? `${r.roster.weightKg.toFixed(1)} kg` : '—'}</td>
              <td>{type?.type ?? '—'}</td>
              <td class="dim">{scouted.includes(r.id) ? <button class="linkbtn" onClick={() => jumpToCard(r.id)}>card ↓</button> : 'not scouted'}</td>
            </tr>
          ); })}
        </tbody>
      </table>
    </div>
  );
}
