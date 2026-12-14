// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { parseKml } from './kml';
import { parseGeoJson } from './geojson';
import { parseGpx } from './gpx';
import { toGeoJson, toGpx } from '../export/writers';
import { makeBackup, readBackup } from '../export/backup';
import { describePath } from '../data/pathData';
import type { MapObject, Segments, Tag } from '../model/types';

const KML = `<?xml version="1.0"?>
<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2"><Document>
  <Style id="s"><LineStyle><color>ff0000ff</color></LineStyle></Style>
  <Folder><name>Trips</name><Folder><name>2024</name>
    <Placemark><name>Camp</name><description>Water</description><Point><coordinates>-121.7,46.8,1500</coordinates></Point></Placemark>
    <Placemark><name>Walk</name><styleUrl>#s</styleUrl><MultiGeometry>
      <LineString><coordinates>-121.7,46.8,0 -121.69,46.81,0</coordinates></LineString>
      <LineString><coordinates>-121.68,46.82 -121.67,46.83</coordinates></LineString>
    </MultiGeometry></Placemark>
  </Folder></Folder>
  <Placemark><name>Planned route</name><LineString><coordinates>-121.7,46.8 -121.6,46.9</coordinates></LineString></Placemark>
  <Placemark><name>Bad</name><Point><coordinates>nope</coordinates></Point></Placemark>
</Document></kml>`;

describe('KML', () => {
  const { objects, warnings } = parseKml(KML);
  it('reads points and lines, with folders as tags', () => {
    expect(objects.map((o) => [o.type, o.name, o.tagNames])).toEqual([
      ['waypoint', 'Camp', ['Trips', '2024']],
      ['track', 'Walk', ['Trips', '2024']],
      ['track', 'Planned route', undefined],
    ]);
    expect(objects[0]).toMatchObject({ lat: 46.8, lon: -121.7, ele: 1500, notes: 'Water' });
    const walk = objects[1] as { segments: Segments; color: string };
    expect(walk.segments.map((s) => s.length)).toEqual([2, 2]);
    expect(walk.segments[0][0].ele).toBeUndefined(); // 0 altitude means "none" in KML
    expect(walk.color).toBe('#ff0000');
    expect(warnings).toEqual(['skipped a placemark with invalid coordinates']);
  });
  it('rejects other XML', () => {
    expect(() => parseKml('<gpx/>')).toThrow(/valid KML/);
  });
});

describe('GeoJSON', () => {
  it('reads features, recognizing other apps’ property names', () => {
    const { objects, warnings } = parseGeoJson(
      JSON.stringify({
        type: 'FeatureCollection',
        features: [
          { type: 'Feature', properties: { title: 'Peak', description: 'Top', folder: 'Summits', time: '2024-01-01T00:00:00Z' }, geometry: { type: 'Point', coordinates: [-121, 46, 2000] } },
          {
            type: 'Feature',
            properties: { name: 'Track', coordinateProperties: { times: ['2024-01-01T00:00:00Z', '2024-01-01T00:00:05Z'] } },
            geometry: { type: 'LineString', coordinates: [[-121, 46], [-121.001, 46.001]] },
          },
          { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [] } },
        ],
      }),
      'file',
    );
    expect(objects[0]).toMatchObject({ type: 'waypoint', name: 'Peak', notes: 'Top', tagNames: ['Summits'], ele: 2000, time: Date.UTC(2024, 0, 1) });
    expect(objects[1]).toMatchObject({ type: 'track', name: 'Track' });
    expect((objects[1] as { segments: Segments }).segments[0][1].time).toBe(Date.UTC(2024, 0, 1, 0, 0, 5));
    expect(warnings).toEqual(["skipped 1 area (areas aren't supported yet)"]);
  });
  it('rejects non-GeoJSON', () => {
    expect(() => parseGeoJson('{"hello":1}')).toThrow(/valid GeoJSON/);
    expect(() => parseGeoJson('nope')).toThrow(/valid GeoJSON/);
  });
});

const tags: Tag[] = [{ id: 't1', name: 'Fun & games', createdAt: 1, updatedAt: 1 }];
const segs: Segments = [
  [
    { lat: 46.8, lon: -121.7, ele: 1500, time: Date.UTC(2024, 5, 1, 10) },
    { lat: 46.801, lon: -121.701, ele: 1510, time: Date.UTC(2024, 5, 1, 10, 0, 5) },
  ],
  [{ lat: 46.802, lon: -121.702 }],
];
const base = { visible: true, color: '#e8590c', tags: ['t1'], createdAt: 5, updatedAt: 6 };
const track = { ...base, id: 'a', type: 'track', name: 'Walk <1>', notes: 'Fine', ...describePath(segs) } as MapObject;
const wpt = { ...base, id: 'b', type: 'waypoint', name: 'Camp', lat: 46.8, lon: -121.7, ele: 1500 } as MapObject;

describe('export', () => {
  it('writes GPX that imports back the same, tags and color included', () => {
    const gpx = toGpx([{ obj: track, segments: segs }, { obj: wpt }], tags, 'Test');
    const { objects } = parseGpx(gpx);
    expect(objects[0]).toMatchObject({ type: 'track', name: 'Walk <1>', notes: 'Fine', tagNames: ['Fun & games'], color: '#e8590c', segments: segs });
    expect(objects[1]).toMatchObject({ type: 'waypoint', name: 'Camp', lat: 46.8, lon: -121.7, ele: 1500, tagNames: ['Fun & games'] });
  });
  it('writes GeoJSON that imports back the same', () => {
    const { objects } = parseGeoJson(toGeoJson([{ obj: track, segments: segs }, { obj: wpt }], tags));
    expect(objects[0]).toMatchObject({ type: 'track', name: 'Walk <1>', tagNames: ['Fun & games'], color: '#e8590c' });
    expect((objects[0] as { segments: Segments }).segments).toEqual(segs);
    expect(objects[1]).toMatchObject({ type: 'waypoint', lat: 46.8, ele: 1500 });
  });
  it('round-trips a backup', () => {
    const backup = JSON.parse(JSON.stringify(makeBackup([track, wpt], tags, new Map([['a', segs]]))));
    const lib = readBackup(JSON.stringify(backup));
    expect(lib.tags).toEqual(tags);
    expect(lib.objects[0]).toMatchObject({ id: 'a', name: 'Walk <1>', tags: ['t1'], createdAt: 5, segments: segs });
    expect('preview' in lib.objects[0]).toBe(false);
    expect(lib.objects[1]).toMatchObject({ id: 'b', lat: 46.8 });
    expect(() => readBackup('{"format":"other"}')).toThrow(/isn't a Waymark backup/);
    expect(() => readBackup(JSON.stringify({ ...backup, version: 99 }))).toThrow(/newer version/);
  });
});
