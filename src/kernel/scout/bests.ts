import type { Bests, RiderProfile } from '../model/types';
import type { LineupRider } from '../model/lineup';

// Power bests for riders the fixture or team page gave none recent for: from the best power of
// each of their ladder races on their profile, else (no race with power data in the window) their
// all-time bests.

const DAY = 24 * 3600 * 1000;

const has = (b: Bests) => Object.values(b.wkg).some((v) => v > 0);

/** The best of each duration over the profile's races since `since` and before `until` (ISO dates); empty without any. */
export function fromRaces(p: RiderProfile, since: string, until = '9999'): Bests {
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

/**
 * The rider with 90-day (and 30-day) bests filled in where the page had none: from their profile's
 * ladder races in that window, else their all-time bests; `bestsFrom` says which. `before`: a race
 * already ridden (ISO date), whose bests are those from the races before it.
 */
export function withBests(r: LineupRider, p: RiderProfile | undefined, now = Date.now(), before?: string): LineupRider {
  if (has(r.bests.d90)) return r;
  const at = before ? Math.min(now, Date.parse(before)) : now, until = before ?? '9999';
  const d90 = p ? fromRaces(p, new Date(at - 90 * DAY).toISOString(), until) : { wkg: {}, w: {} };
  if (has(d90)) {
    const d30 = fromRaces(p!, new Date(at - 30 * DAY).toISOString(), until);
    return { ...r, bests: { ...r.bests, d90, d30: has(r.bests.d30) ? r.bests.d30 : d30 }, bestsFrom: 'races' };
  }
  if (has(r.bests.all)) return { ...r, bests: { ...r.bests, d90: r.bests.all, d30: { wkg: {}, w: {} } }, bestsFrom: 'all' };
  return r;
}
