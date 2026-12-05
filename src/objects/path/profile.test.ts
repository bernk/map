import { describe, expect, it } from 'vitest';
import { computeProfile, densify, nearestIndex, speedAt, stretchStats } from './profile';
import { haversine } from '../../model/geometry';
import type { GeoPoint } from '../../model/types';

// ~111.2 m per 0.001° of latitude.
const pt = (i: number, ele: number, t: number | undefined): GeoPoint => ({ lat: i * 0.001, lon: 0, ele, time: t });

describe('computeProfile', () => {
  it('accumulates distance within segments but not across gaps', () => {
    const p = computeProfile([[pt(0, 0, 0), pt(1, 0, 60_000)], [pt(5, 0, 600_000), pt(6, 0, 660_000)]]);
    expect(p.points.map((x) => x.seg)).toEqual([0, 0, 1, 1]);
    expect(p.stats.distance).toBeCloseTo(222.4, 0);
    expect(p.points[2].dist).toBeCloseTo(111.2, 0);
  });

  it('computes total and moving time', () => {
    // moving for 60 s, standing still for 600 s, moving for 60 s
    const p = computeProfile([[pt(0, 0, 0), pt(1, 0, 60_000), pt(1, 0, 660_000), pt(2, 0, 720_000)]]);
    expect(p.stats.totalTime).toBe(720_000);
    expect(p.stats.movingTime).toBe(120_000);
    expect(p.hasTime).toBe(true);
  });

  it('does not count GPS drift while stopped as moving, but does count slow climbing', () => {
    const pts: GeoPoint[] = [];
    let t = 0;
    // 5 min walking at 1.1 m/s, sampled every 5 s
    for (let i = 0; i < 60; i++, t += 5000) pts.push({ lat: i * 0.00005, lon: 0, time: t });
    const stopLat = pts[pts.length - 1].lat;
    // 10 min stopped, position jittering ±4 m every 5 s (~1.6 m/s point-to-point)
    for (let i = 0; i < 120; i++, t += 5000) pts.push({ lat: stopLat + (i % 2 ? 0.000036 : -0.000036), lon: 0, time: t });
    // 5 min slow steep climbing at ~0.3 m/s
    for (let i = 0; i < 60; i++, t += 5000) pts.push({ lat: stopLat + i * 0.0000135, lon: 0, time: t });
    const p = computeProfile([pts]);
    const minutes = p.stats.movingTime! / 60000;
    expect(minutes).toBeGreaterThan(9);
    expect(minutes).toBeLessThan(11.5);
  });

  it('ignores elevation noise below the threshold', () => {
    const eles = [100, 103, 100, 104, 101, 110, 106, 110, 100];
    const p = computeProfile([eles.map((e, i) => pt(i, e, undefined))]);
    expect(p.stats.gain).toBe(10);
    expect(p.stats.loss).toBe(10);
    expect(p.stats.minEle).toBe(100);
    expect(p.stats.maxEle).toBe(110);
    expect(p.hasTime).toBe(false);
    expect(p.stats.totalTime).toBeUndefined();
  });
});

describe('speedAt / nearestIndex', () => {
  const p = computeProfile([Array.from({ length: 11 }, (_, i) => pt(i, 0, i * 100_000))]);
  it('averages speed over neighbours', () => {
    expect(speedAt(p.points, 5)).toBeCloseTo(1.112, 2); // 111.2 m per 100 s
  });
  it('finds the nearest point', () => {
    expect(nearestIndex(p.points, 0.0001, 0.0042)).toBe(4);
  });
});

describe('stretchStats', () => {
  // 0.001° lat ≈ 111.2 m; one point per minute; up 30 m, down 20 m, up 10 m
  const eles = [100, 110, 120, 130, 120, 110, 120];
  const p = computeProfile([eles.map((e, i) => pt(i, e, i * 60_000))]);

  it('measures distance along the path, time, gain and loss between two points', () => {
    const s = stretchStats(p, 1, 5);
    expect(s.distance).toBeCloseTo(4 * 111.2, 0);
    expect(s.time).toBe(4 * 60_000);
    expect(s.gain).toBe(20);
    expect(s.loss).toBe(20);
  });

  it('gives the same result whichever point is the reference', () => {
    expect(stretchStats(p, 5, 1)).toEqual(stretchStats(p, 1, 5));
  });

  it('is zero for a single point', () => {
    expect(stretchStats(p, 3, 3)).toEqual({ distance: 0, time: 0, gain: 0, loss: 0 });
  });

  it('omits time for paths without times, and climb for paths without elevation', () => {
    const route = computeProfile([[{ lat: 0, lon: 0 }, { lat: 0.001, lon: 0 }]]);
    expect(stretchStats(route, 0, 1)).toEqual({ distance: expect.closeTo(111.2, 0) });
  });

  it('does not count the gap between track segments as distance', () => {
    const t = computeProfile([[pt(0, 0, 0), pt(1, 0, 60_000)], [pt(10, 0, 600_000), pt(11, 0, 660_000)]]);
    expect(stretchStats(t, 0, 3).distance).toBeCloseTo(2 * 111.2, 0);
    expect(stretchStats(t, 0, 3).time).toBe(660_000);
  });
});

describe('densify', () => {
  it('splits long legs so no gap exceeds the spacing, interpolating time', () => {
    const [seg] = densify([[{ lat: 0, lon: 0, time: 0, ele: 5 }, { lat: 0.01, lon: 0, time: 1000 }]], 100);
    expect(seg.length).toBe(13); // 1112 m / 100 m → 12 legs
    for (let i = 1; i < seg.length; i++) expect(haversine(seg[i - 1], seg[i])).toBeLessThanOrEqual(100);
    expect(seg[0]).toEqual({ lat: 0, lon: 0, time: 0, ele: 5 });
    expect(seg[6].time).toBe(500);
    expect(seg[6].ele).toBeUndefined();
  });

  it('leaves short legs alone', () => {
    const pts = [{ lat: 0, lon: 0 }, { lat: 0.0001, lon: 0 }];
    expect(densify([pts], 100)).toEqual([pts]);
  });
});
