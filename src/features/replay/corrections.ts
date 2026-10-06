import { correctionModel, distanceAt, positions, standingWith, timeAt, type Changes, type CorrectionModel, type Positions } from '../../kernel/model/correction';
import type { RaceData } from '../../kernel/model/types';

// Power corrections for one race: the models (built when first needed), the rides they give, and
// the saved ones, kept in this browser per race and rider.

const KEY = 'zra-corrections-v4';
/** A saved ghost stays on the map this long after it reached the line, s. */
const GHOST_AFTER_S = 20;

type Store = Record<string, Record<string, Changes>>;

function readStore(): Store {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return v && typeof v === 'object' ? (v as Store) : {};
  } catch {
    return {};
  }
}

/** The corrections saved in this browser for a race, by rider id. */
export function savedCorrections(eventId: number): Record<string, Changes> {
  return readStore()[String(eventId)] ?? {};
}

/** A shared race's corrections, kept as this browser's unless it has its own for the race. */
export function adoptCorrections(eventId: number, shared: Record<string, Changes>) {
  if (!Object.keys(shared).length || Object.keys(savedCorrections(eventId)).length) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...readStore(), [String(eventId)]: shared }));
  } catch {
    // Storage unavailable: the shared corrections don't show.
  }
}

export interface Ride {
  /** Arrival times at the model's checkpoints, s. */
  t: Float64Array;
  /** Share of seconds in the draft, with the correction and as raced. */
  draft: number;
  draftRaced: number;
}

export class Corrections {
  /** Saved corrections, by rider id. */
  saved: Map<number, Changes>;
  private pos: Positions | null = null;
  private models = new Map<number, CorrectionModel | null>();
  private rides = new Map<string, Ride>();

  constructor(private race: RaceData) {
    const mine = readStore()[String(race.eventId)] ?? {};
    this.saved = new Map();
    for (const [id, ch] of Object.entries(mine)) {
      const m = this.model(Number(id));
      if (!m || !ch || typeof ch !== 'object') continue;
      const clean: Changes = {};
      for (const [k, w] of Object.entries(ch)) if (Number.isInteger(Number(k)) && typeof w === 'number' && w >= 0 && w <= m.peak + 1) clean[Number(k)] = w;
      if (m.changed(clean)) this.saved.set(Number(id), clean);
    }
  }

  /** Riders who can be corrected: everyone who reached the line with data. */
  get riders() {
    return this.race.riders.filter((r) => r.stream && r.lineTime !== null);
  }

  model(id: number): CorrectionModel | null {
    if (!this.models.has(id)) {
      const r = this.race.riders.find((x) => x.id === id);
      // Only build the position table when a rider can be corrected at all.
      this.models.set(id, r?.stream && r.lineTime !== null ? correctionModel(this.race, id, (this.pos ??= positions(this.race))) : null);
    }
    return this.models.get(id)!;
  }

  ride(id: number, changes: Changes): Ride | null {
    const m = this.model(id);
    if (!m) return null;
    const key = `${id}|${Object.entries(changes).map(([k, w]) => `${k}:${w.toFixed(2)}`).sort().join(',')}`;
    let r = this.rides.get(key);
    if (!r) {
      r = m.ride(changes);
      if (this.rides.size > 60) this.rides.delete(this.rides.keys().next().value!);
      this.rides.set(key, r);
    }
    return r;
  }

  /** When a rider (as raced) passed distance x, s; their line time at the finish, Infinity if they never got there. */
  arrival(id: number, x: number): number {
    const r = this.race.riders.find((y) => y.id === id);
    if (!r?.stream) return Infinity;
    if (x >= this.race.course.total) return r.lineTime ?? Infinity;
    const a = (this.pos ??= positions(this.race)).d.get(id);
    return a ? timeAt(a, x) : Infinity;
  }

  /** Saves the rider's correction, or forgets it (null, or nothing changed). */
  save(id: number, changes: Changes | null) {
    if (changes && Object.keys(changes).length) this.saved.set(id, { ...changes });
    else this.saved.delete(id);
    try {
      const all = readStore();
      const mine: Record<string, Changes> = {};
      for (const [k, v] of this.saved) mine[String(k)] = v;
      if (Object.keys(mine).length) all[String(this.race.eventId)] = mine;
      else delete all[String(this.race.eventId)];
      localStorage.setItem(KEY, JSON.stringify(all));
    } catch {
      // Storage unavailable: kept for this visit only.
    }
  }

  /** Where each saved correction's ghost is at time t, m along the course: from its first change on, until just after the line. */
  ghosts(t: number): { id: number; d: number }[] {
    const out: { id: number; d: number }[] = [];
    for (const [id, ch] of this.saved) {
      const m = this.model(id), c = m?.changed(ch);
      if (!m || !c || t < m.barStart(c[0])) continue;
      const r = this.ride(id, ch);
      if (!r) continue;
      const end = r.t[r.t.length - 1];
      if (t > end + GHOST_AFTER_S) continue;
      out.push({ id, d: distanceAt(m.xs, r.t, t) });
    }
    return out;
  }

  /** The saved correction's effect on the rider's finish: where it starts, seconds and places; null if none is saved. */
  effect(id: number): { start: number; dS: number; before: number | null; after: number | null } | null {
    const ch = this.saved.get(id), m = this.model(id);
    const c = ch && m?.changed(ch), r = ch && this.ride(id, ch);
    if (!m || !c || !r) return null;
    const dS = r.t[r.t.length - 1] - m.tRaced[m.tRaced.length - 1];
    return { start: m.barStart(c[0]), dS, before: standingWith(this.race, id).place, after: standingWith(this.race, id, dS).place };
  }
}
