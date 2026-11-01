import type { Bests, ProfileRace, RiderProfile } from '../model/types';
import type { LineupRider } from '../model/lineup';
import type { PowerRace } from '../zwiftpower/history';

// Power bests for riders the fixture or team page gave none recent for: from the best power of
// each of their ladder races on their profile, else (no race with power data in the window) their
// all-time bests. Their ZwiftPower races, where they could be had, raise every rider's bests: the
// page's come from the ladder alone, and most riders race far more than that.

const DAY = 24 * 3600 * 1000;

const has = (b: Bests) => Object.values(b.wkg).some((v) => v > 0);

/** The best of each duration over the races since `since` and before `until` (ISO dates); empty without any. */
export function fromRaces(p: RiderProfile | { races: Pick<ProfileRace, 'date' | 'curveW' | 'curveWkg'>[] }, since: string, until = '9999'): Bests {
  const out: Bests = { wkg: {}, w: {} };
  for (const r of p.races) {
    if (r.date < since || r.date >= until) continue;
    for (const u of ['wkg', 'w'] as const) {
      const c = u === 'wkg' ? r.curveWkg : r.curveW;
      for (const [k, v] of Object.entries(c)) if (v > 0 && v > (out[u][Number(k)] ?? 0)) out[u][Number(k)] = v;
    }
  }
  return out;
}

/** The better of the two at each duration. */
function best(a: Bests, b: Bests): Bests {
  const out: Bests = { wkg: { ...a.wkg }, w: { ...a.w } };
  for (const u of ['wkg', 'w'] as const) for (const [k, v] of Object.entries(b[u])) if (v > (out[u][Number(k)] ?? 0)) out[u][Number(k)] = v;
  return out;
}

/**
 * The rider with 90-day (and 30-day) bests filled in where the page had none: from their profile's
 * ladder races in that window, else their all-time bests; `bestsFrom` says which. `before`: a race
 * already ridden (ISO date), whose bests are those from the races before it. `zp`: their races on
 * ZwiftPower, whose bests count beside the page's (and stand in for all time where it had no recent ones).
 */
export function withBests(r: LineupRider, p: RiderProfile | undefined, now = Date.now(), before?: string, zp: PowerRace[] = []): LineupRider {
  const at = before ? Math.min(now, Date.parse(before)) : now, until = before ?? '9999';
  const since = (days: number) => new Date(at - days * DAY).toISOString();
  let out = r;
  if (!has(r.bests.d90)) {
    const d90 = p ? fromRaces(p, since(90), until) : { wkg: {}, w: {} };
    if (has(d90)) {
      const d30 = fromRaces(p!, since(30), until);
      out = { ...r, bests: { ...r.bests, d90, d30: has(r.bests.d30) ? r.bests.d30 : d30 }, bestsFrom: 'races' };
    } else if (has(r.bests.all)) out = { ...r, bests: { ...r.bests, d90: r.bests.all, d30: { wkg: {}, w: {} } }, bestsFrom: 'all' };
  }
  if (!zp.length) return out;
  const z = { races: zp }, z90 = fromRaces(z, since(90), until);
  // All time stood in for the 90 days: their recent ZwiftPower races do it better.
  const allTime = out.bestsFrom === 'all' && has(z90);
  const d90 = allTime ? r.bests.d90 : out.bests.d90, d30 = allTime ? r.bests.d30 : out.bests.d30;
  return {
    ...out,
    bests: { d90: best(d90, z90), d30: best(d30, fromRaces(z, since(30), until)), all: best(out.bests.all, fromRaces(z, '', until)) },
    bestsFrom: allTime ? 'races' : out.bestsFrom,
  };
}
