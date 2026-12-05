import type { BBox, GeoPoint, PathSummary, Segments } from '../model/types';
import { computeProfile } from '../objects/path/profile';

/**
 * Deviation allowed when simplifying a path for its map preview, in meters: about 2 px at zoom 16, so
 * previews look right wherever a whole region is in view. The selected path is always drawn from its
 * full points. Real GPS tracks keep about a quarter of their points at this tolerance.
 */
export const PREVIEW_TOLERANCE = 5;

/** Summary and preview for a path's points; computed once, when the path is stored. */
export function describePath(segments: Segments): { summary: PathSummary; preview: Float64Array[] } {
  const { stats } = computeProfile(segments);
  const summary: PathSummary = {
    bbox: bboxOf(segments),
    pointCount: stats.pointCount,
    segmentCount: segments.length,
    distance: stats.distance,
  };
  for (const k of ['gain', 'loss', 'start', 'end', 'movingTime', 'minEle', 'maxEle'] as const) {
    if (stats[k] !== undefined) summary[k] = stats[k];
  }
  return { summary, preview: segments.map((s) => simplify(s, PREVIEW_TOLERANCE)) };
}

export function bboxOf(segments: Segments): BBox {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const seg of segments)
    for (const p of seg) {
      if (p.lon < w) w = p.lon;
      if (p.lon > e) e = p.lon;
      if (p.lat < s) s = p.lat;
      if (p.lat > n) n = p.lat;
    }
  return [w, s, e, n];
}

/**
 * Douglas–Peucker simplification to within `tolerance` meters, as a flat [lon, lat, …] array.
 * Iterative, so very long tracks can't overflow the stack.
 */
export function simplify(points: GeoPoint[], tolerance: number): Float64Array {
  const n = points.length;
  if (n <= 2) return flat(points);
  // Local planar projection in meters; accurate enough at the scale of one path.
  const lat0 = points[0].lat * (Math.PI / 180);
  const kx = 111_320 * Math.cos(lat0), ky = 110_540;
  const x = new Float64Array(n), y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = points[i].lon * kx;
    y[i] = points[i].lat * ky;
  }
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack = [0, n - 1];
  const tol2 = tolerance * tolerance;
  while (stack.length) {
    const b = stack.pop()!, a = stack.pop()!;
    const dx = x[b] - x[a], dy = y[b] - y[a];
    const len2 = dx * dx + dy * dy;
    let worst = -1, worstD = tol2;
    for (let i = a + 1; i < b; i++) {
      let px = x[i] - x[a], py = y[i] - y[a];
      if (len2 > 0) {
        const t = Math.max(0, Math.min(1, (px * dx + py * dy) / len2));
        px -= t * dx;
        py -= t * dy;
      }
      const d = px * px + py * py;
      if (d > worstD) {
        worstD = d;
        worst = i;
      }
    }
    if (worst >= 0) {
      keep[worst] = 1;
      stack.push(a, worst, worst, b);
    }
  }
  const out: GeoPoint[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(points[i]);
  return flat(out);
}

function flat(points: GeoPoint[]): Float64Array {
  const out = new Float64Array(points.length * 2);
  points.forEach((p, i) => {
    out[i * 2] = p.lon;
    out[i * 2 + 1] = p.lat;
  });
  return out;
}

/**
 * How a path's points are stored: one column per field per segment, as typed arrays (exact: all Float64). Compared with
 * arrays of point objects this is about a third of the size and five times faster to read back.
 * Missing elevations and times are NaN; a column with nothing in it is left out.
 */
export interface EncodedSegment {
  lat: Float64Array;
  lon: Float64Array;
  ele?: Float64Array;
  time?: Float64Array;
}

export function encodeSegments(segments: Segments): EncodedSegment[] {
  return segments.map((seg) => {
    const n = seg.length;
    const out: EncodedSegment = { lat: new Float64Array(n), lon: new Float64Array(n) };
    const hasEle = seg.some((p) => p.ele !== undefined);
    const hasTime = seg.some((p) => p.time !== undefined);
    if (hasEle) out.ele = new Float64Array(n);
    if (hasTime) out.time = new Float64Array(n);
    seg.forEach((p, i) => {
      out.lat[i] = p.lat;
      out.lon[i] = p.lon;
      if (out.ele) out.ele[i] = p.ele ?? NaN;
      if (out.time) out.time[i] = p.time ?? NaN;
    });
    return out;
  });
}

export function decodeSegments(encoded: EncodedSegment[]): Segments {
  return encoded.map(({ lat, lon, ele, time }) => {
    const out: GeoPoint[] = new Array(lat.length);
    for (let i = 0; i < lat.length; i++) {
      const p: GeoPoint = { lat: lat[i], lon: lon[i] };
      if (ele && !Number.isNaN(ele[i])) p.ele = ele[i];
      if (time && !Number.isNaN(time[i])) p.time = time[i];
      out[i] = p;
    }
    return out;
  });
}
