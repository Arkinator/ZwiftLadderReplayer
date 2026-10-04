import { correctionModel, distanceAt, positions, standingWith, timeAt, type CorrectionModel, type Positions } from '../../kernel/model/correction';
import type { RaceData } from '../../kernel/model/types';

// Power corrections for one race: the models (built when first needed), the rides they give, and
// the saved ones, kept in this browser per race and rider.

const KEY = 'zra-corrections-v1';
/** A saved ghost stays on the map this long after it reached the line, s. */
const GHOST_AFTER_S = 20;

type Store = Record<string, Record<string, number[]>>;

function readStore(): Store {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return v && typeof v === 'object' ? (v as Store) : {};
  } catch {
    return {};
  }
}

export interface Ride {
  /** Arrival times at the model's checkpoints, s. */
  t: Float64Array;
  draft: number;
}

export class Corrections {
  /** Saved factors per km, by rider id. */
  saved: Map<number, number[]>;
  private pos: Positions | null = null;
  private models = new Map<number, CorrectionModel | null>();
  private rides = new Map<string, Ride>();

  constructor(private race: RaceData) {
    const mine = readStore()[String(race.eventId)] ?? {};
    this.saved = new Map();
    for (const [id, ratios] of Object.entries(mine)) {
      const m = this.model(Number(id));
      if (m && Array.isArray(ratios) && ratios.length === m.K && ratios.every((x) => typeof x === 'number' && x > 0)) this.saved.set(Number(id), ratios);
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

  ride(id: number, ratios: number[]): Ride | null {
    const m = this.model(id);
    if (!m) return null;
    const key = `${id}|${ratios.map((x) => x.toFixed(4)).join(',')}`;
    let r = this.rides.get(key);
    if (!r) {
      r = m.ride(ratios);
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

  /** Saves the rider's factors, or forgets them (null, or nothing changed). */
  save(id: number, ratios: number[] | null) {
    if (ratios && ratios.some((x) => Math.abs(x - 1) > 1e-3)) this.saved.set(id, ratios.slice());
    else this.saved.delete(id);
    try {
      const all = readStore();
      const mine: Record<string, number[]> = {};
      for (const [k, v] of this.saved) mine[String(k)] = v;
      if (Object.keys(mine).length) all[String(this.race.eventId)] = mine;
      else delete all[String(this.race.eventId)];
      localStorage.setItem(KEY, JSON.stringify(all));
    } catch {
      // Storage unavailable: kept for this visit only.
    }
  }

  /** Where each saved correction's ghost is at time t, m along the course. */
  ghosts(t: number): { id: number; d: number }[] {
    const out: { id: number; d: number }[] = [];
    for (const [id, ratios] of this.saved) {
      const m = this.model(id), r = this.ride(id, ratios);
      if (!m || !r) continue;
      const end = r.t[r.t.length - 1];
      if (t > end + GHOST_AFTER_S) continue;
      out.push({ id, d: distanceAt(m.xs, r.t, t) });
    }
    return out;
  }

  /** The saved correction's effect on the rider's finish: seconds and places, or null if none is saved. */
  effect(id: number): { dS: number; before: number | null; after: number | null } | null {
    const ratios = this.saved.get(id), m = this.model(id);
    const r = ratios && this.ride(id, ratios);
    if (!m || !r) return null;
    const dS = r.t[r.t.length - 1] - m.tRaced[m.tRaced.length - 1];
    return { dS, before: standingWith(this.race, id).place, after: standingWith(this.race, id, dS).place };
  }
}
