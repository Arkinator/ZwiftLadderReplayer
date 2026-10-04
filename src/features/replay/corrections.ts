import { BARS, correctionModel, distanceAt, positions, standingWith, timeAt, type CorrectionModel, type Edit, type Positions } from '../../kernel/model/correction';
import type { RaceData } from '../../kernel/model/types';

// Power corrections for one race: the models (built when first needed), the rides they give, and
// the saved ones, kept in this browser per race and rider.

const KEY = 'zra-corrections-v3';
/** A saved ghost stays on the map this long after it reached the line, s. */
const GHOST_AFTER_S = 20;

type Store = Record<string, Record<string, Edit>>;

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
  /** Share of seconds in the draft, with the correction and as raced. */
  draft: number;
  draftRaced: number;
}

export class Corrections {
  /** Saved corrections, by rider id. */
  saved: Map<number, Edit>;
  private pos: Positions | null = null;
  private models = new Map<number, CorrectionModel | null>();
  private rides = new Map<string, Ride>();

  constructor(private race: RaceData) {
    const mine = readStore()[String(race.eventId)] ?? {};
    this.saved = new Map();
    for (const [id, e] of Object.entries(mine)) {
      const m = this.model(Number(id));
      const ok = m && e && Number.isInteger(e.start) && Array.isArray(e.watts) && e.watts.length === BARS && e.watts.every((x) => typeof x === 'number' && x >= 0);
      if (ok && m.clampStart(e.start) === e.start) this.saved.set(Number(id), e);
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

  ride(id: number, edit: Edit): Ride | null {
    const m = this.model(id);
    if (!m) return null;
    const key = `${id}|${edit.start}|${edit.watts.map((x) => x.toFixed(2)).join(',')}`;
    let r = this.rides.get(key);
    if (!r) {
      r = m.ride(edit);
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

  /** Saves the rider's correction, or forgets it (null). */
  save(id: number, edit: Edit | null) {
    if (edit) this.saved.set(id, { start: edit.start, watts: edit.watts.slice() });
    else this.saved.delete(id);
    try {
      const all = readStore();
      const mine: Record<string, Edit> = {};
      for (const [k, v] of this.saved) mine[String(k)] = v;
      if (Object.keys(mine).length) all[String(this.race.eventId)] = mine;
      else delete all[String(this.race.eventId)];
      localStorage.setItem(KEY, JSON.stringify(all));
    } catch {
      // Storage unavailable: kept for this visit only.
    }
  }

  /** Where each saved correction's ghost is at time t, m along the course: from its window on, until just after the line. */
  ghosts(t: number): { id: number; d: number }[] {
    const out: { id: number; d: number }[] = [];
    for (const [id, edit] of this.saved) {
      if (t < edit.start) continue;
      const m = this.model(id), r = this.ride(id, edit);
      if (!m || !r) continue;
      const end = r.t[r.t.length - 1];
      if (t > end + GHOST_AFTER_S) continue;
      out.push({ id, d: distanceAt(m.xs, r.t, t) });
    }
    return out;
  }

  /** The saved correction's effect on the rider's finish: its window, seconds and places; null if none is saved. */
  effect(id: number): { start: number; dS: number; before: number | null; after: number | null } | null {
    const edit = this.saved.get(id), m = this.model(id);
    const r = edit && this.ride(id, edit);
    if (!m || !r) return null;
    const dS = r.t[r.t.length - 1] - m.tRaced[m.tRaced.length - 1];
    return { start: edit!.start, dS, before: standingWith(this.race, id).place, after: standingWith(this.race, id, dS).place };
  }
}
