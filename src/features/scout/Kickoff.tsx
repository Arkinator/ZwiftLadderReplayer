import type { RiderProfile } from '../../kernel/model/types';

// The fixture's start in the viewer's own time, and on hover in a few prominent time zones and in
// the zones of the riders' home countries (a guess from the country on their ladder profile; a
// country spanning several zones shows its main ones).

/** Zones every viewer gets. */
const PROMINENT: [string, string][] = [
  ['UTC', 'UTC'], ['Europe/London', 'London'], ['Europe/Berlin', 'Berlin'],
  ['America/New_York', 'New York'], ['America/Los_Angeles', 'Los Angeles'], ['Australia/Sydney', 'Sydney'],
];

/** ISO 3166 alpha-3 country → its main time zones, as the ladder profiles give countries. */
const COUNTRY_TZ: Record<string, [string, string][]> = {
  GBR: [['Europe/London', 'London']], IRL: [['Europe/Dublin', 'Dublin']], ISL: [['Atlantic/Reykjavik', 'Reykjavík']], PRT: [['Europe/Lisbon', 'Lisbon']],
  FRA: [['Europe/Paris', 'Paris']], BEL: [['Europe/Brussels', 'Brussels']], NLD: [['Europe/Amsterdam', 'Amsterdam']], LUX: [['Europe/Luxembourg', 'Luxembourg']],
  DEU: [['Europe/Berlin', 'Berlin']], AUT: [['Europe/Vienna', 'Vienna']], CHE: [['Europe/Zurich', 'Zurich']], ITA: [['Europe/Rome', 'Rome']],
  ESP: [['Europe/Madrid', 'Madrid']], DNK: [['Europe/Copenhagen', 'Copenhagen']], NOR: [['Europe/Oslo', 'Oslo']], SWE: [['Europe/Stockholm', 'Stockholm']],
  POL: [['Europe/Warsaw', 'Warsaw']], CZE: [['Europe/Prague', 'Prague']], SVK: [['Europe/Bratislava', 'Bratislava']], HUN: [['Europe/Budapest', 'Budapest']],
  SVN: [['Europe/Ljubljana', 'Ljubljana']], HRV: [['Europe/Zagreb', 'Zagreb']], SRB: [['Europe/Belgrade', 'Belgrade']], MLT: [['Europe/Malta', 'Malta']],
  FIN: [['Europe/Helsinki', 'Helsinki']], EST: [['Europe/Tallinn', 'Tallinn']], LVA: [['Europe/Riga', 'Riga']], LTU: [['Europe/Vilnius', 'Vilnius']],
  GRC: [['Europe/Athens', 'Athens']], ROU: [['Europe/Bucharest', 'Bucharest']], BGR: [['Europe/Sofia', 'Sofia']], UKR: [['Europe/Kyiv', 'Kyiv']],
  CYP: [['Asia/Nicosia', 'Nicosia']], TUR: [['Europe/Istanbul', 'Istanbul']], ISR: [['Asia/Jerusalem', 'Jerusalem']], ZAF: [['Africa/Johannesburg', 'Johannesburg']],
  USA: [['America/New_York', 'New York'], ['America/Chicago', 'Chicago'], ['America/Denver', 'Denver'], ['America/Los_Angeles', 'Los Angeles']],
  CAN: [['America/Toronto', 'Toronto'], ['America/Vancouver', 'Vancouver']], MEX: [['America/Mexico_City', 'Mexico City']],
  BRA: [['America/Sao_Paulo', 'São Paulo']], ARG: [['America/Argentina/Buenos_Aires', 'Buenos Aires']], CHL: [['America/Santiago', 'Santiago']], COL: [['America/Bogota', 'Bogotá']],
  AUS: [['Australia/Sydney', 'Sydney'], ['Australia/Brisbane', 'Brisbane'], ['Australia/Perth', 'Perth']], NZL: [['Pacific/Auckland', 'Auckland']],
  JPN: [['Asia/Tokyo', 'Tokyo']], KOR: [['Asia/Seoul', 'Seoul']], CHN: [['Asia/Shanghai', 'Shanghai']], HKG: [['Asia/Hong_Kong', 'Hong Kong']], TWN: [['Asia/Taipei', 'Taipei']],
  SGP: [['Asia/Singapore', 'Singapore']], MYS: [['Asia/Kuala_Lumpur', 'Kuala Lumpur']], THA: [['Asia/Bangkok', 'Bangkok']], IDN: [['Asia/Jakarta', 'Jakarta']], PHL: [['Asia/Manila', 'Manila']],
  IND: [['Asia/Kolkata', 'India']], ARE: [['Asia/Dubai', 'Dubai']],
};

const valid = (tz: string) => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; } };

interface Row { tz: string; place: string; countries: Map<string, number> }

export function Kickoff({ at, profiles }: { at: string; profiles: RiderProfile[] }) {
  const t = new Date(at);
  const mine = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const time = (tz: string) => t.toLocaleTimeString(undefined, { timeZone: tz, hour: '2-digit', minute: '2-digit' });
  const day = (tz: string) => t.toLocaleDateString('en-CA', { timeZone: tz });
  const weekday = (tz: string) => t.toLocaleDateString(undefined, { timeZone: tz, weekday: 'short' });
  const zone = (tz: string) => t.toLocaleTimeString('en-US', { timeZone: tz, timeZoneName: 'short' }).split(' ').pop() ?? '';

  // The riders' zones, with how many riders from which country; then the prominent ones.
  const rows = new Map<string, Row>();
  const add = (tz: string, place: string, country?: string) => {
    if (!valid(tz)) return;
    const r = rows.get(tz) ?? { tz, place, countries: new Map<string, number>() };
    if (country) r.countries.set(country, (r.countries.get(country) ?? 0) + 1);
    rows.set(tz, r);
  };
  for (const p of profiles) {
    const c = p.country?.toUpperCase();
    for (const [tz, place] of (c && COUNTRY_TZ[c]) || []) add(tz, place, c);
  }
  const riders = [...rows.values()];
  for (const [tz, place] of PROMINENT) add(tz, place);
  // East to west by the start's local clock: the furthest ahead first.
  const order = (r: Row) => -Date.parse(t.toLocaleString('en-US', { timeZone: r.tz }));
  const list = [...rows.values()].sort((a, b) => order(a) - order(b));

  return (
    <span class="kickoff" tabIndex={0} aria-label={`Starts ${t.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })} your time`}>
      <b>{time(mine)}</b>
      <span class="kickoff-pop" role="tooltip">
        <span class="lbl">Start · your time {time(mine)} {zone(mine)}</span>
        {list.map((r) => {
          const other = day(r.tz) !== day(mine);
          return (
            <span key={r.tz} class={'kickoff-row' + (riders.includes(r) ? ' riders' : '')}>
              <span class="kickoff-place">{r.place}</span>
              <span class="mono kickoff-zone">{zone(r.tz)}</span>
              <span class="mono kickoff-time">{other && <span class="dim">{weekday(r.tz)} </span>}{time(r.tz)}</span>
              <span class="mono dim kickoff-who">{[...r.countries].map(([c, n]) => `${c} ×${n}`).join(' ')}</span>
            </span>
          );
        })}
        {riders.length > 0 && <span class="kickoff-note dim">Riders' zones are a guess from the country on their ladder profile.</span>}
      </span>
    </span>
  );
}
