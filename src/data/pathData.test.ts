import { describe, expect, it } from 'vitest';
import type { GeoPoint } from '../model/types';
import { decodeSegments, describePath, encodeSegments, simplify } from './pathData';

/** A wiggly line ~2 km long with GPS-like noise. */
function wiggle(n: number): GeoPoint[] {
  return Array.from({ length: n }, (_, i) => ({
    lat: 46.8 + i * 2e-5 + Math.sin(i / 7) * 3e-5 + Math.sin(i * 12.9898) * 5e-6,
    lon: -121.7 + i * 1e-5,
    ele: 1500 + i * 0.3,
    time: Date.UTC(2026, 6, 4) + i * 5000,
  }));
}

describe('simplify', () => {
  it('keeps the ends and stays within the tolerance of every original point', () => {
    const pts = wiggle(1000);
    const flat = simplify(pts, 2);
    const kept: GeoPoint[] = [];
    for (let i = 0; i < flat.length; i += 2) kept.push({ lon: flat[i], lat: flat[i + 1] });
    expect(kept.length).toBeLessThan(pts.length / 2);
    expect(kept[0]).toEqual({ lon: pts[0].lon, lat: pts[0].lat });
    expect(kept.at(-1)).toEqual({ lon: pts.at(-1)!.lon, lat: pts.at(-1)!.lat });
    // Every original point is within the tolerance of the simplified line (distance to the nearest segment,
    // in a local planar projection).
    const kx = 111_320 * Math.cos((46.8 * Math.PI) / 180), ky = 110_540;
    const segDist = (p: GeoPoint, a: GeoPoint, b: GeoPoint) => {
      const ax = a.lon * kx, ay = a.lat * ky, bx = b.lon * kx - ax, by = b.lat * ky - ay;
      const px = p.lon * kx - ax, py = p.lat * ky - ay;
      const t = Math.max(0, Math.min(1, (px * bx + py * by) / (bx * bx + by * by || 1)));
      return Math.hypot(px - t * bx, py - t * by);
    };
    for (const p of pts) {
      let d = Infinity;
      for (let i = 1; i < kept.length; i++) d = Math.min(d, segDist(p, kept[i - 1], kept[i]));
      expect(d).toBeLessThanOrEqual(2.0001);
    }
  });

  it('handles tiny and degenerate inputs', () => {
    expect(Array.from(simplify([], 2))).toEqual([]);
    expect(Array.from(simplify([{ lat: 1, lon: 2 }], 2))).toEqual([2, 1]);
    const same = { lat: 1, lon: 2 };
    expect(Array.from(simplify([same, same, same], 2))).toEqual([2, 1, 2, 1]);
  });

  it('copes with very long tracks', () => {
    expect(simplify(wiggle(200_000), 2).length).toBeGreaterThan(4);
  });
});

describe('encodeSegments / decodeSegments', () => {
  it('round-trips points exactly, including missing elevation and time', () => {
    const segs: GeoPoint[][] = [
      [
        { lat: 46.786123456789, lon: -121.735987654321, ele: 1650.3, time: Date.UTC(2026, 6, 4, 16) },
        { lat: 46.787, lon: -121.736 },
        { lat: 46.788, lon: -121.737, ele: 1652.1 },
      ],
      [{ lat: 46.79, lon: -121.74 }],
    ];
    const enc = encodeSegments(segs);
    expect(enc[1].ele).toBeUndefined();
    expect(enc[1].time).toBeUndefined();
    expect(decodeSegments(enc)).toEqual(segs);
  });
});

describe('describePath', () => {
  it('summarizes without needing the points again', () => {
    const pts = wiggle(500);
    const { summary, preview } = describePath([pts.slice(0, 200), pts.slice(200)]);
    expect(summary.pointCount).toBe(500);
    expect(summary.segmentCount).toBe(2);
    expect(summary.distance).toBeGreaterThan(1000);
    expect(summary.start).toBe(pts[0].time);
    expect(summary.end).toBe(pts[499].time);
    expect(summary.gain).toBeGreaterThan(100);
    expect(summary.bbox[0]).toBe(pts[0].lon);
    expect(summary.bbox[2]).toBe(pts[499].lon);
    expect(preview).toHaveLength(2);
  });
});
