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
