import type { Bests } from '../model/types';
import { ladderVar } from './extract';
import type { Lineup, LineupRider } from '../model/lineup';
import { FixtureParseError, numOr, readBests, stripTags } from './fixture';
import { cells, rows, text } from './html';

// Parses a ladder.cycleracing.club team page (/teamView/<team name>) into the scouting view's shape: the
// whole roster under `home`, with each rider's power bests and ladder activity. Only the roster's
// race and power fields are read; personal details in the page (Ladder.user, emails) are left alone.

interface RawTeam {
  id: number;
  name: string;
  club?: string | null;
  pld?: number | null;
  won?: number | null;
  lastRace?: string | null;
}

interface RawRosterRider {
  id: number; // Zwift id
  ZPName?: string;
  male?: number | null;
  ZPCategory?: string | null;
  zwiftCategory?: string | null;
  pld?: number | null;
  LastRace?: string | null;
  LastActiveTeam?: number | null;
  stats?: { currentTeamPld?: number | null } | null;
  zwiftFTP?: number | null;
  zpFTP?: number | null;
  weight?: number | null;
  zwiftCompetitionMetrics?: { weightInGrams?: number | null } | null;
  racingLicenseElo?: number | null;
  zrRawData?: { current?: { rating?: number | null } | null; max90?: { rating?: number | null } | null } | null;
}

export function isTeamPage(html: string): boolean {
  return /\bLadder\.thisteam\s*=\s*\{/.test(html) && /\bLadder\.roster\s*=\s*\[/.test(html);
}

export function parseTeam(html: string): Lineup {
  const team = ladderVar<RawTeam | null>(html, 'thisteam');
  const roster = ladderVar<RawRosterRider[]>(html, 'roster');
  if (!team || !Array.isArray(roster) || !roster.length) {
    throw new FixtureParseError('No team roster found. Open a team on ladder.cycleracing.club (…/teamView/<team name>).');
  }

  // Power bests from the roster's power table, by Zwift id.
  const bests = new Map<number, LineupRider['bests']>();
  const body = html.replace(/<script[\s\S]*?<\/script>/g, '');
  for (const table of body.match(/<table[^>]*newPowerTable[\s\S]*?<\/table>/g) ?? []) {
    for (const row of rows(table)) {
      const rid = Number(/data-rider-id="(\d+)"/.exec(row)?.[1]);
      if (rid && !bests.has(rid)) bests.set(rid, readBests(cells(row)));
    }
  }
  const nameCell = (id: number) => {
    for (const table of body.match(/<table[^>]*newPowerTable[\s\S]*?<\/table>/g) ?? []) {
      const row = rows(table).find((r) => r.includes(`data-rider-id="${id}"`));
      const c = row && cells(row).find((x) => /data-goto="\/profile\/\d+"/.test(x.attrs));
      if (c) return text(c.inner);
    }
    return null;
  };
  const empty = (): Bests => ({ wkg: {}, w: {} });

  const riders: LineupRider[] = roster.filter((r) => typeof r.id === 'number' && r.id > 0).map((r) => ({
    id: r.id,
    name: stripTags(r.ZPName || nameCell(r.id) || String(r.id)),
    side: 'home',
    notRacing: false,
    racesPlayed: r.stats?.currentTeamPld ?? null,
    bests: bests.get(r.id) ?? { d30: empty(), d90: empty(), all: empty() },
    gender: r.male === 1 ? 'male' : r.male === 0 ? 'female' : null,
    roster: {
      ladderRaces: r.pld ?? null,
      teamRaces: r.stats?.currentTeamPld ?? null,
      lastRace: r.LastRace ?? null,
      lastTeamId: r.LastActiveTeam ?? null,
      category: r.ZPCategory ?? r.zwiftCategory ?? null,
      ftp: pos(r.zwiftFTP) ?? pos(r.zpFTP),
      weightKg: pos(r.zwiftCompetitionMetrics?.weightInGrams) !== null ? r.zwiftCompetitionMetrics!.weightInGrams! / 1000 : pos(r.weight),
      elo: pos(r.racingLicenseElo) ?? pos(r.zrRawData?.max90?.rating),
      eloNow: pos(r.zrRawData?.current?.rating),
    },
  }));

  return {
    kind: 'team',
    id: team.id,
    teams: { home: { name: team.name }, away: { name: '' } },
    route: null,
    world: null,
    date: null,
    distanceM: null,
    riders,
    team: {
      id: team.id,
      club: team.club ?? null,
      races: numOr(team.pld?.toString()),
      won: numOr(team.won?.toString()),
      lastRace: team.lastRace ?? null,
    },
  };
}

/** A positive finite number, else null. */
function pos(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
}
