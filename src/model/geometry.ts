import type { GeoPoint, MapObject } from './types';

export type Bounds = [[number, number], [number, number]]; // [[west, south], [east, north]]

/** All coordinates of an object, flattened. */
export function objectPoints(obj: MapObject): GeoPoint[] {
  switch (obj.type) {
    case 'waypoint':
      return [obj];
    case 'track':
      return obj.segments.flat();
    case 'route':
      return obj.points;
  }
}

export function boundsOf(points: GeoPoint[]): Bounds | null {
  if (points.length === 0) return null;
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const p of points) {
    if (p.lon < w) w = p.lon;
    if (p.lon > e) e = p.lon;
    if (p.lat < s) s = p.lat;
    if (p.lat > n) n = p.lat;
  }
  return [[w, s], [e, n]];
}

export function objectsBounds(objs: MapObject[]): Bounds | null {
  return boundsOf(objs.flatMap(objectPoints));
}

const EARTH_RADIUS = 6371008.8;

/** Great-circle distance in meters. */
export function haversine(a: GeoPoint, b: GeoPoint): number {
  const toRad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toRad;
  const dLon = (b.lon - a.lon) * toRad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toRad) * Math.cos(b.lat * toRad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(h)));
}
