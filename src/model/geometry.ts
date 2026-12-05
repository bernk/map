import type { GeoPoint, MapObject } from './types';

export type Bounds = [[number, number], [number, number]]; // [[west, south], [east, north]]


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
  if (objs.length === 0) return null;
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const o of objs) {
    const [ow, os, oe, on] = o.type === 'waypoint' ? [o.lon, o.lat, o.lon, o.lat] : o.summary.bbox;
    if (ow < w) w = ow;
    if (oe > e) e = oe;
    if (os < s) s = os;
    if (on > n) n = on;
  }
  return [[w, s], [e, n]];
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

/**
 * Points along the great circle from a to b (inclusive), so long lines drawn on the
 * Web Mercator map follow the path their haversine distance measures.
 */
export function greatCircle(a: GeoPoint, b: GeoPoint, n = 64): GeoPoint[] {
  const toRad = Math.PI / 180;
  const φ1 = a.lat * toRad, λ1 = a.lon * toRad, φ2 = b.lat * toRad, λ2 = b.lon * toRad;
  const d = haversine(a, b) / EARTH_RADIUS;
  if (d < 1e-9) return [a, b];
  const out: GeoPoint[] = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    const A = Math.sin((1 - f) * d) / Math.sin(d);
    const B = Math.sin(f * d) / Math.sin(d);
    const x = A * Math.cos(φ1) * Math.cos(λ1) + B * Math.cos(φ2) * Math.cos(λ2);
    const y = A * Math.cos(φ1) * Math.sin(λ1) + B * Math.cos(φ2) * Math.sin(λ2);
    const z = A * Math.sin(φ1) + B * Math.sin(φ2);
    out.push({ lat: Math.atan2(z, Math.hypot(x, y)) / toRad, lon: Math.atan2(y, x) / toRad });
  }
  // Keep longitudes continuous so lines crossing the antimeridian don't wrap the globe.
  for (let i = 1; i < out.length; i++) {
    while (out[i].lon - out[i - 1].lon > 180) out[i].lon -= 360;
    while (out[i].lon - out[i - 1].lon < -180) out[i].lon += 360;
  }
  return out;
}
