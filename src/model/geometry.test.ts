import { describe, expect, it } from 'vitest';
import { greatCircle, haversine } from './geometry';

describe('greatCircle', () => {
  it('runs from a to b with evenly spaced points', () => {
    const a = { lat: 49.36, lon: -123.09 }, b = { lat: 46.85, lon: -121.76 };
    const pts = greatCircle(a, b, 10);
    expect(pts).toHaveLength(11);
    expect(pts[0].lat).toBeCloseTo(a.lat, 9);
    expect(pts[10].lon).toBeCloseTo(b.lon, 9);
    const legs = pts.slice(1).map((p, i) => haversine(pts[i], p));
    for (const l of legs) expect(l).toBeCloseTo(haversine(a, b) / 10, 3);
  });

  it('bows poleward on long east-west lines, like a real great circle', () => {
    const pts = greatCircle({ lat: 50, lon: -120 }, { lat: 50, lon: 0 }, 2);
    expect(pts[1].lat).toBeGreaterThan(60);
  });

  it('stays continuous across the antimeridian', () => {
    const pts = greatCircle({ lat: 0, lon: 170 }, { lat: 0, lon: -170 }, 4);
    expect(pts.map((p) => Math.round(p.lon))).toEqual([170, 175, 180, 185, 190]);
  });

  it('handles identical points', () => {
    expect(greatCircle({ lat: 1, lon: 2 }, { lat: 1, lon: 2 })).toHaveLength(2);
  });
});
