import { haversine } from '../../model/geometry';
import type { GeoPoint, Track } from '../../model/types';

export interface ProfilePoint extends GeoPoint {
  /** Cumulative distance from the start, in meters. Gaps between segments add no distance. */
  dist: number;
  /** Index of the segment this point belongs to. */
  seg: number;
}

export interface TrackStats {
  distance: number;
  pointCount: number;
  start?: number;
  end?: number;
  /** End minus start, in ms. */
  totalTime?: number;
  /** Time spent moving faster than MOVING_SPEED, in ms. */
  movingTime?: number;
  gain?: number;
  loss?: number;
  minEle?: number;
  maxEle?: number;
}

export interface TrackProfile {
  points: ProfilePoint[];
  hasEle: boolean;
  hasTime: boolean;
  stats: TrackStats;
}

/**
 * Moving vs stopped: net displacement over a ±MOVING_WINDOW ms window must exceed MOVING_SPEED m/s
 * (about 0.45 mph). Measuring net displacement over a window, rather than speed between
 * neighbouring points, keeps GPS drift while standing still from counting as movement,
 * while slow, steep climbing still counts.
 */
export const MOVING_SPEED = 0.2;
export const MOVING_WINDOW = 30_000;
/** GPS elevation is noisy; climbs and descents smaller than this (m) are ignored. */
export const ELEVATION_THRESHOLD = 5;

const cache = new WeakMap<GeoPoint[][], TrackProfile>();

/** Derived per-point distances and summary stats. Cached per track geometry, which the store never mutates. */
export function trackProfile(track: Track): TrackProfile {
  let p = cache.get(track.segments);
  if (!p) {
    p = computeProfile(track.segments);
    cache.set(track.segments, p);
  }
  return p;
}

export function computeProfile(segments: GeoPoint[][]): TrackProfile {
  const points: ProfilePoint[] = [];
  let dist = 0;
  let timed = false;

  segments.forEach((segment, seg) => {
    segment.forEach((pt, i) => {
      if (i > 0) dist += haversine(segment[i - 1], pt);
      if (pt.time !== undefined) timed = true;
      points.push({ ...pt, dist, seg });
    });
  });

  let movingTime = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if (a.seg !== b.seg || a.time === undefined || b.time === undefined || b.time <= a.time) continue;
    const v = intervalSpeed(points, i, MOVING_WINDOW);
    if (v !== undefined && v >= MOVING_SPEED) movingTime += b.time - a.time;
  }

  const stats: TrackStats = { distance: dist, pointCount: points.length };

  const times = points.filter((p) => p.time !== undefined).map((p) => p.time!);
  if (times.length > 0) {
    stats.start = times[0];
    stats.end = times[times.length - 1];
    stats.totalTime = stats.end - stats.start;
    stats.movingTime = movingTime;
  }

  const eles = points.filter((p) => p.ele !== undefined).map((p) => p.ele!);
  if (eles.length > 0) {
    let gain = 0, loss = 0, min = Infinity, max = -Infinity;
    let ref = eles[0];
    for (const e of eles) {
      if (e < min) min = e;
      if (e > max) max = e;
      const d = e - ref;
      if (d >= ELEVATION_THRESHOLD) {
        gain += d;
        ref = e;
      } else if (d <= -ELEVATION_THRESHOLD) {
        loss -= d;
        ref = e;
      }
    }
    Object.assign(stats, { gain, loss, minEle: min, maxEle: max });
  }

  return { points, hasEle: eles.length > 0, hasTime: timed, stats };
}

/** Bounds of the run of timed points within ±windowMs of point i, in the same segment. */
function timeWindow(points: ProfilePoint[], i: number, windowMs: number): [number, number] | undefined {
  const t = points[i]?.time;
  if (t === undefined) return undefined;
  const seg = points[i].seg;
  const ok = (j: number) => points[j].seg === seg && points[j].time !== undefined;
  let a = i, b = i;
  while (a > 0 && ok(a - 1) && t - points[a - 1].time! <= windowMs) a--;
  while (b < points.length - 1 && ok(b + 1) && points[b + 1].time! - t <= windowMs) b++;
  if (a === b) {
    // Sparse track: fall back to the neighbouring points.
    if (a > 0 && ok(a - 1)) a--;
    if (b < points.length - 1 && ok(b + 1)) b++;
  }
  return [a, b];
}

/**
 * Net straight-line speed (m/s) for the interval ending at point i, measured across all points
 * within ±windowMs of the interval's midpoint. With sparse points this is just the interval's own speed.
 */
function intervalSpeed(points: ProfilePoint[], i: number, windowMs: number): number | undefined {
  const seg = points[i].seg;
  const ok = (j: number) => points[j].seg === seg && points[j].time !== undefined;
  const mid = (points[i - 1].time! + points[i].time!) / 2;
  let a = i - 1, b = i;
  while (a > 0 && ok(a - 1) && mid - points[a - 1].time! <= windowMs) a--;
  while (b < points.length - 1 && ok(b + 1) && points[b + 1].time! - mid <= windowMs) b++;
  const dt = (points[b].time! - points[a].time!) / 1000;
  return dt > 0 ? haversine(points[a], points[b]) / dt : undefined;
}

/** Speed (m/s) along the track around a point, averaged over about ±windowMs to smooth GPS jitter. */
export function speedAt(points: ProfilePoint[], i: number, windowMs = 15000): number | undefined {
  const w = timeWindow(points, i, windowMs);
  if (!w) return undefined;
  const [a, b] = w;
  const dt = (points[b].time! - points[a].time!) / 1000;
  return dt > 0 ? (points[b].dist - points[a].dist) / dt : undefined;
}

/** Index of the point nearest to a lon/lat (planar approximation, fine at track scale). */
export function nearestIndex(points: GeoPoint[], lon: number, lat: number): number {
  const k = Math.cos((lat * Math.PI) / 180);
  let best = 0, bestD = Infinity;
  for (let i = 0; i < points.length; i++) {
    const dx = (points[i].lon - lon) * k;
    const dy = points[i].lat - lat;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}
