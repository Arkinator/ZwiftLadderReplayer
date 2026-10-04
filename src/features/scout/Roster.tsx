import { type RiderProfile } from '../../kernel/model/types';
import { stripTags } from '../../kernel/ladder/fixture';
import { type Lineup } from '../../kernel/model/lineup';
import { phenotype } from '../../kernel/scout/phenotype';
import { band, TURNOUT, TURNOUT_MIN_RACES, type Turnout } from '../../kernel/scout/turnout';
import { Info, Warn } from '../../ui/kit/Info';
import { ago, jumpToCard } from './common';

export const TURNOUT_INFO =
  `Turnout: how likely the rider is to be in the line-up. The team's races are every ladder race any rider on the roster rode for this team in the last ${TURNOUT.windowDays / 7} weeks (from their profiles). ` +
  `Turnout is the share of those the rider rode, recent races weighted more (half the weight every ${TURNOUT.halfLifeDays / 7} weeks). ` +
  'Regular ≥ 66 %, often ≥ 40 %, sometimes ≥ 15 %, rarely below.';

export function TurnoutLine({ t }: { t: Turnout }) {
  const b = band(t);
  return (
    <div class="sc-line">
      <span class={'tband ' + b.toLowerCase().replace(/\s+/g, '-')}>{b}</span>{' '}
      turnout <b class="mono">{t.pct === null ? '—' : `${Math.round(t.pct)} %`}</b>
      {t.teamRaces > 0 && t.teamRaces < TURNOUT_MIN_RACES && <Warn title="Few team races" text={`The team rode only ${t.teamRaces} ladder ${t.teamRaces === 1 ? 'race' : 'races'} in the window.`} />}
      <Info title="Turnout" text={TURNOUT_INFO} />
      <span class="dim"> · rode {t.rode} of {t.teamRaces} in {TURNOUT.windowDays / 7} wk · last for the team {t.lastForTeam ? ago(t.lastForTeam) : 'never'}</span>
      {t.otherTeams.length > 0 && <span class="dim"> · also rode for {t.otherTeams.join(', ')}</span>}
    </div>
  );
}

/** The whole roster by turnout: who is likely to line up, and what kind of rider they are. */
export function RosterTable({ lineup, turnouts, profiles, scouted }: { lineup: Lineup; turnouts: Map<number, Turnout>; profiles: Map<number, RiderProfile>; scouted: number[] }) {
  const rows = lineup.riders
    .map((r) => ({ r, t: turnouts.get(r.id) ?? null, type: phenotype(r.bests.d90, r.gender ?? 'male') }))
    .sort((a, b) => (b.t?.pct ?? -1) - (a.t?.pct ?? -1) || (b.r.roster?.lastRace ?? '').localeCompare(a.r.roster?.lastRace ?? ''));
  const teamRaces = Math.max(0, ...rows.map((x) => x.t?.teamRaces ?? 0));
  return (
    <div class="panel scout-roster">
      <div class="lbl">Likely line-up<Info title="Turnout" text={TURNOUT_INFO} />
        <span class="mono dim" style={{ marginLeft: '8px', letterSpacing: 0, textTransform: 'none' }}>{teamRaces} team races in {TURNOUT.windowDays / 7} weeks</span>
        {teamRaces < TURNOUT_MIN_RACES && <Warn title="Few team races" text={`Only ${teamRaces} team races in the window: turnout says little yet.`} />}
      </div>
      <table class="an-table">
        <thead><tr><th>Rider</th><th>Turnout</th><th>Rode</th><th>Last for team</th><th>Cat</th><th title="Category ELO: zwiftracing.app rating, best of the last 90 days">ELO</th><th>FTP</th><th>Weight</th><th>Type</th><th>Card</th></tr></thead>
        <tbody>
          {rows.map(({ r, t, type }) => (
            <tr key={r.id}>
              <td>
                {scouted.includes(r.id) ? (
                  <button class="linkbtn rname" onClick={() => jumpToCard(r.id)} title="Go to their card">{stripTags(profiles.get(r.id)?.name || r.name)}</button>
                ) : (
                  stripTags(profiles.get(r.id)?.name || r.name)
                )}
              </td>
              <td>
                <div class="tbar"><i style={{ width: `${t?.pct ?? 0}%` }} /></div>
                <span class="mono">{t?.pct == null ? '—' : `${Math.round(t.pct)} %`}</span> <span class={'tband ' + (t ? band(t) : 'Not lately').toLowerCase().replace(/\s+/g, '-')}>{t ? band(t) : 'no profile'}</span>
              </td>
              <td class="mono">{t ? `${t.rode} / ${t.teamRaces}` : '—'}</td>
              <td class="mono">{t?.lastForTeam ? ago(t.lastForTeam) : '—'}{t && t.otherTeams.length > 0 && <span class="tag" title={`Also rode for ${t.otherTeams.join(', ')}`}>+{t.otherTeams.length} team</span>}</td>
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
          ))}
        </tbody>
      </table>
    </div>
  );
}
