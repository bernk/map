import { haversine } from '../../model/geometry';
import type { GeoPoint, Segments } from '../../model/types';

export interface ProfilePoint extends GeoPoint {
  /** Cumulative distance from the start, in meters. Gaps between segments add no distance. */
  dist: number;
  /** Index of the segment this point belongs to. */
  seg: number;
}

export interface Climb {
  gain: number;
  loss: number;
}

export interface PathStats extends Partial<Climb> {
  distance: number;
  pointCount: number;
  start?: number;
  end?: number;
  /** End minus start, in ms. */
  totalTime?: number;
  /** Time spent moving (see MOVING_SPEED), in ms. */
  movingTime?: number;
  minEle?: number;
  maxEle?: number;
}

export interface PathProfile {
  points: ProfilePoint[];
  hasEle: boolean;
  hasTime: boolean;
  stats: PathStats;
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

const cache = new WeakMap<Segments, PathProfile>();

/** Per-point distances and summary stats from a path's own points. Cached per points array, which never changes. */
export function pathProfile(segments: Segments): PathProfile {
  let p = cache.get(segments);
  if (!p) {
    p = computeProfile(segments);
    cache.set(segments, p);
  }
  return p;
}

/** Total climb and descent, ignoring changes smaller than ELEVATION_THRESHOLD. */
export function climb(eles: number[]): Climb {
  let gain = 0, loss = 0;
  let ref = eles[0];
  for (const e of eles) {
    const d = e - ref;
    if (d >= ELEVATION_THRESHOLD) {
      gain += d;
      ref = e;
    } else if (d <= -ELEVATION_THRESHOLD) {
      loss -= d;
      ref = e;
    }
  }
  return { gain, loss };
}

export function computeProfile(segments: GeoPoint[][]): PathProfile {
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

  const stats: PathStats = { distance: dist, pointCount: points.length };

  const times = points.filter((p) => p.time !== undefined).map((p) => p.time!);
  if (times.length > 0) {
    stats.start = times[0];
    stats.end = times[times.length - 1];
    stats.totalTime = stats.end - stats.start;
    stats.movingTime = movingTime;
  }

  const eles = points.filter((p) => p.ele !== undefined).map((p) => p.ele!);
  if (eles.length > 0) {
    // A loop, not Math.min(...eles): spreading a long track's points can exceed the argument limit.
    let minEle = Infinity, maxEle = -Infinity;
    for (const e of eles) {
      if (e < minEle) minEle = e;
      if (e > maxEle) maxEle = e;
    }
    Object.assign(stats, climb(eles), { minEle, maxEle });
  }

  return { points, hasEle: eles.length > 0, hasTime: timed, stats };
}

export interface StretchStats extends Partial<Climb> {
  /** Distance along the path between the two points, in meters. */
  distance: number;
  /** Time between the two points, in ms (paths with times only). */
  time?: number;
}

/**
 * Stats for the stretch of path between two points, in either order. Gain and loss are
 * measured in the path's direction of travel (from the earlier point to the later one).
 */
export function stretchStats(profile: PathProfile, i: number, j: number): StretchStats {
  const { points } = profile;
  const a = Math.min(i, j), b = Math.max(i, j);
  const out: StretchStats = { distance: points[b].dist - points[a].dist };
  if (points[a].time !== undefined && points[b].time !== undefined) out.time = points[b].time! - points[a].time!;
  if (profile.hasEle) {
    const eles: number[] = [];
    for (let k = a; k <= b; k++) if (points[k].ele !== undefined) eles.push(points[k].ele!);
    if (eles.length > 0) Object.assign(out, climb(eles));
  }
  return out;
}

/**
 * Adds interpolated points so no two consecutive points within a segment are more than
 * `maxSpacing` meters apart. New points carry interpolated times but no elevation.
 * Used before sampling terrain elevation, so long straight legs still get a real profile.
 */
export function densify(segments: GeoPoint[][], maxSpacing: number): GeoPoint[][] {
  return segments.map((segment) => {
    const out: GeoPoint[] = [];
    segment.forEach((p, i) => {
      if (i > 0) {
        const prev = segment[i - 1];
        const n = Math.ceil(haversine(prev, p) / maxSpacing);
        for (let k = 1; k < n; k++) {
          const f = k / n;
          const q: GeoPoint = { lat: prev.lat + (p.lat - prev.lat) * f, lon: prev.lon + (p.lon - prev.lon) * f };
          if (prev.time !== undefined && p.time !== undefined) q.time = Math.round(prev.time + (p.time - prev.time) * f);
          out.push(q);
        }
      }
      out.push(p);
    });
    return out;
  });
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

/** Speed (m/s) along the path around a point, averaged over about ±windowMs to smooth GPS jitter. */
export function speedAt(points: ProfilePoint[], i: number, windowMs = 15000): number | undefined {
  const t = points[i]?.time;
  if (t === undefined) return undefined;
  const seg = points[i].seg;
  const ok = (j: number) => points[j].seg === seg && points[j].time !== undefined;
  let a = i, b = i;
  while (a > 0 && ok(a - 1) && t - points[a - 1].time! <= windowMs) a--;
  while (b < points.length - 1 && ok(b + 1) && points[b + 1].time! - t <= windowMs) b++;
  if (a === b) {
    // Sparse path: fall back to the neighbouring points.
    if (a > 0 && ok(a - 1)) a--;
    if (b < points.length - 1 && ok(b + 1)) b++;
  }
  const dt = (points[b].time! - points[a].time!) / 1000;
  return dt > 0 ? (points[b].dist - points[a].dist) / dt : undefined;
}

/** Index of the point nearest to a lon/lat (planar approximation, fine at path scale). */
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
