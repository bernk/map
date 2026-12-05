// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { parseGpx } from './gpx';

const GPX = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>Saturday hike</name></metadata>
  <wpt lat="46.80" lon="-121.727"><ele>2070</ele><name>Panorama Point</name><desc>Views</desc></wpt>
  <wpt lat="bad" lon="-121.7"><name>Broken</name></wpt>
  <rte><name>Plan</name><rtept lat="46.78" lon="-121.73"/><rtept lat="46.79" lon="-121.72"/></rte>
  <trk>
    <name>Skyline Loop</name>
    <trkseg>
      <trkpt lat="46.786" lon="-121.735"><ele>1650.5</ele><time>2026-07-04T16:00:00Z</time></trkpt>
      <trkpt lat="46.787" lon="-121.734"><ele>1655</ele><time>2026-07-04T16:00:10Z</time></trkpt>
    </trkseg>
    <trkseg>
      <trkpt lat="46.790" lon="-121.730"><ele>1700</ele></trkpt>
    </trkseg>
    <trkseg></trkseg>
  </trk>
  <trk><trkseg></trkseg></trk>
</gpx>`;

describe('parseGpx', () => {
  const { objects, warnings } = parseGpx(GPX, 'file');

  it('reads tracks with their segments, elevation and time', () => {
    const tracks = objects.filter((o) => o.type === 'track');
    expect(tracks).toHaveLength(1); // empty track skipped
    const t = tracks[0];
    if (t.type !== 'track') throw new Error();
    expect(t.name).toBe('Skyline Loop');
    expect(t.segments.map((s) => s.length)).toEqual([2, 1]);
    expect(t.segments[0][0]).toEqual({ lat: 46.786, lon: -121.735, ele: 1650.5, time: Date.UTC(2026, 6, 4, 16) });
    expect(t.segments[1][0].time).toBeUndefined();
  });

  it('reads routes and waypoints, skipping invalid points', () => {
    const route = objects.find((o) => o.type === 'route');
    expect(route && route.type === 'route' && route.segments[0]).toHaveLength(2);
    const wpts = objects.filter((o) => o.type === 'waypoint');
    expect(wpts).toHaveLength(1);
    expect(wpts[0]).toMatchObject({ name: 'Panorama Point', ele: 2070, notes: 'Views' });
    expect(warnings).toHaveLength(1);
  });

  it('works without a namespace and falls back to metadata name', () => {
    const r = parseGpx('<gpx><metadata><name>Meta</name></metadata><trk><trkseg><trkpt lat="1" lon="2"/></trkseg></trk></gpx>');
    expect(r.objects[0].name).toBe('Meta');
  });

  it('rejects non-GPX input', () => {
    expect(() => parseGpx('<kml></kml>')).toThrow(/valid GPX/);
    expect(() => parseGpx('not xml at all <')).toThrow(/valid GPX/);
  });
});
