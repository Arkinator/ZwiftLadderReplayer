import { log } from '../debug';

// What Zwift's API doesn't say about a route: its lead-in, its length and where its sprints and
// KOMs are. That comes from zwift-data (github.com/andipaetzold/zwift-data, MIT), the route
// database ZwiftMap uses, loaded from jsDelivr when a zwift.com race is opened: only then, and
// any 1.x version, so new routes arrive without a new build.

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
}

interface ZdRoute {
  id?: number;
  name: string;
  world: string;
  distance: number;
  leadInDistance?: number;
  segmentsOnRoute?: { from: number; to: number; segment: string }[];
}
interface ZdSegment { slug: string; name: string; type: RouteSegment['type'] }
interface ZdWorld { id: number; slug: string; name: string }

/** The route's metadata, or null if zwift-data doesn't know it or can't be loaded. */
export async function routeMeta(routeId: number, mapId?: number): Promise<RouteMeta | null> {
  try {
    const load = <T>(file: string) => import(/* @vite-ignore */ ZWIFT_DATA + file) as Promise<T>;
    const [{ routes }, { segments }, { worlds }] = await Promise.all([
      load<{ routes: ZdRoute[] }>('routes.js'),
      load<{ segments: ZdSegment[] }>('segments.js'),
      load<{ worlds: ZdWorld[] }>('worlds.js'),
    ]);
    const route = routes.find((r) => r.id === routeId || (r.id !== undefined && r.id >>> 0 === routeId >>> 0));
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
  };
}
