import { log } from '../debug';
import bundled from './worlds.json';
import roads from './roads.json';

// What Zwift's API doesn't say about a route: its lead-in, its length and where its sprints and
// KOMs are, and each world's map. That comes from zwift-data (github.com/andipaetzold/zwift-data,
// MIT), the route database ZwiftMap uses, bundled (worlds.json, from
// scripts/zwift-data-extract.mjs). A route newer than the bundle is looked up in the latest 1.x
// on jsDelivr when a zwift.com race on it is opened.

const ZWIFT_DATA = 'https://cdn.jsdelivr.net/npm/zwift-data@1/lib/esm/';

export interface RouteSegment {
  name: string;
  type: 'sprint' | 'climb' | 'segment';
  /** Where it starts and ends, km from the end of the lead-in. */
  fromKm: number;
  toKm: number;
}

export interface RouteMeta {
  name: string;
  /** The world's name, "Watopia". */
  world: string;
  /** One lap, or the whole route if it isn't a lap, without the lead-in, km. */
  distanceKm: number;
  leadInKm: number;
  segments: RouteSegment[];
  /** Climbing of one lap and of the lead-in, m. */
  elevationM?: number;
  leadInElevationM?: number;
  /** Only ridden in events; needs a Zwift level. */
  eventOnly?: boolean;
  levelLocked?: boolean;
  links?: { zwiftInsider?: string; whatsOnZwift?: string; strava?: string };
}

interface ZdRoute {
  id?: number;
  name: string;
  world: string;
  distance: number;
  leadInDistance?: number;
  segmentsOnRoute?: { from: number; to: number; segment: string }[];
  elevation?: number;
  leadInElevation?: number;
  eventOnly?: boolean;
  levelLocked?: boolean;
  zwiftInsiderUrl?: string;
  whatsOnZwiftUrl?: string;
  stravaSegmentUrl?: string;
}
interface ZdSegment { slug: string; name: string; type: RouteSegment['type'] }
interface ZdWorld { id: number; slug: string; name: string }

/** A world's map image and the corners it covers, [[north, west], [south, east]] in degrees. */
export interface WorldMap {
  name: string;
  bounds: [[number, number], [number, number]];
  imageUrl: string;
}

const WORLDS = bundled.worlds as unknown as (WorldMap & ZdWorld)[];
const ROUTES = bundled.routes as ZdRoute[];
const SEGMENTS = bundled.segments as ZdSegment[];
const sameId = (a: number | undefined, b: number) => a !== undefined && (a === b || a >>> 0 === b >>> 0);

function worldOf(world: string): (WorldMap & ZdWorld) | null {
  const key = world.trim().toLowerCase();
  return WORLDS.find((w) => w.name.toLowerCase() === key || w.slug === key) ?? null;
}

/** The world's map, by its name as a race gives it ("Watopia", "Makuri Islands"). */
export function worldMap(world: string): WorldMap | null {
  return worldOf(world);
}

/**
 * The world's rideable roads, each a line of [lat, lng, lat, lng, …], from ZwiftMap's road network
 * (github.com/andipaetzold/zwiftmap, MIT; roads.json, from scripts/zwiftmap-roads.mjs).
 */
export function worldRoads(world: string): number[][] {
  const w = worldOf(world);
  return (w && (roads.worlds as Record<string, number[][]>)[w.slug]) || [];
}

/** A route by its name and world, as the race names them, with its sprints and KOMs. */
export function bundledRoute(name: string, world: string): RouteMeta | null {
  const w = worldOf(world);
  if (!w) return null;
  const key = name.trim().toLowerCase();
  const route = ROUTES.find((r) => r.world === w.slug && r.name.toLowerCase() === key);
  return route ? toMeta(route, SEGMENTS, w.name) : null;
}

/** The route's metadata, or null if zwift-data doesn't know it or can't be loaded. */
export async function routeMeta(routeId: number, mapId?: number): Promise<RouteMeta | null> {
  const own = ROUTES.find((r) => sameId(r.id, routeId));
  if (own) return toMeta(own, SEGMENTS, (WORLDS.find((w) => w.id === mapId) ?? WORLDS.find((w) => w.slug === own.world))?.name ?? own.world);
  try {
    const load = <T>(file: string) => import(/* @vite-ignore */ ZWIFT_DATA + file) as Promise<T>;
    const [{ routes }, { segments }, { worlds }] = await Promise.all([
      load<{ routes: ZdRoute[] }>('routes.js'),
      load<{ segments: ZdSegment[] }>('segments.js'),
      load<{ worlds: ZdWorld[] }>('worlds.js'),
    ]);
    const route = routes.find((r) => sameId(r.id, routeId));
    if (!route) {
      log(`zwift-data has no route ${routeId}`);
      return null;
    }
    const world = worlds.find((w) => w.id === mapId) ?? worlds.find((w) => w.slug === route.world);
    return toMeta(route, segments, world?.name ?? route.world);
  } catch (e) {
    log(`zwift-data could not be loaded: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}

/** A link as zwift-data has it, or as the bundle keeps it (without its common start). */
const url = (base: string, v: string | undefined) => (!v ? undefined : /^https?:/.test(v) ? v : base + v);

/** zwift-data's route as the converter needs it. */
export function toMeta(route: ZdRoute, segments: ZdSegment[], world: string): RouteMeta {
  return {
    name: route.name,
    world,
    distanceKm: route.distance,
    leadInKm: route.leadInDistance ?? 0,
    segments: (route.segmentsOnRoute ?? []).map((s) => {
      const seg = segments.find((x) => x.slug === s.segment);
      return { name: (seg?.name ?? s.segment).replace(/\s+Rev\.?$/i, ''), type: seg?.type ?? 'segment', fromKm: s.from, toKm: s.to };
    }),
    elevationM: route.elevation,
    leadInElevationM: route.leadInElevation,
    eventOnly: route.eventOnly,
    levelLocked: route.levelLocked,
    links: { zwiftInsider: url('https://zwiftinsider.com/route/', route.zwiftInsiderUrl), whatsOnZwift: url('https://whatsonzwift.com/world/', route.whatsOnZwiftUrl), strava: url('https://www.strava.com/segments/', route.stravaSegmentUrl) },
  };
}
