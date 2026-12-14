import type { GeoPoint, MapObject, Segments, Tag } from '../model/types';
import { isPath } from '../model/types';

/**
 * File writers for exports. They take objects with their full points (paths) and the library's tags, and
 * return text. Tags and colors ride along in GPX extensions and GeoJSON properties, and come back on
 * import.
 */
export type WithPoints = { obj: MapObject; segments?: Segments };

/** Our GPX extension namespace (tags and color). */
export const WM_NS = 'urn:waymark:gpx:1';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const iso = (t: number) => new Date(t).toISOString();
const num = (x: number, digits: number) => String(Math.round(x * 10 ** digits) / 10 ** digits);

function tagNames(obj: MapObject, tags: Map<string, Tag>): string[] {
  return obj.tags.map((t) => tags.get(t)?.name).filter((n): n is string => !!n);
}

function pointXml(tag: string, p: GeoPoint, indent: string, inner = ''): string {
  let s = `${indent}<${tag} lat="${num(p.lat, 7)}" lon="${num(p.lon, 7)}">`;
  if (p.ele !== undefined) s += `<ele>${num(p.ele, 1)}</ele>`;
  if (p.time !== undefined) s += `<time>${iso(p.time)}</time>`;
  return `${s}${inner}</${tag}>`;
}

function common(obj: MapObject, tags: Map<string, Tag>): string {
  let s = `<name>${esc(obj.name)}</name>`;
  if (obj.notes) s += `<desc>${esc(obj.notes)}</desc>`;
  const names = tagNames(obj, tags);
  s += `<extensions><wm:color>${esc(obj.color)}</wm:color>${names.map((n) => `<wm:tag>${esc(n)}</wm:tag>`).join('')}</extensions>`;
  return s;
}

export function toGpx(items: WithPoints[], tagList: Tag[], title: string): string {
  const tags = new Map(tagList.map((t) => [t.id, t]));
  const out: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<gpx version="1.1" creator="Waymark" xmlns="http://www.topografix.com/GPX/1/1" xmlns:wm="${WM_NS}">`,
    `  <metadata><name>${esc(title)}</name><time>${iso(Date.now())}</time></metadata>`,
  ];
  // GPX wants waypoints, then routes, then tracks.
  for (const { obj } of items) if (obj.type === 'waypoint') out.push(pointXml('wpt', obj, '  ', common(obj, tags)));
  for (const { obj, segments } of items) {
    if (obj.type !== 'route' || !segments) continue;
    out.push(`  <rte>${common(obj, tags)}`);
    for (const seg of segments) for (const p of seg) out.push(pointXml('rtept', p, '    '));
    out.push('  </rte>');
  }
  for (const { obj, segments } of items) {
    if (obj.type !== 'track' || !segments) continue;
    out.push(`  <trk>${common(obj, tags)}`);
    for (const seg of segments) {
      out.push('    <trkseg>');
      for (const p of seg) out.push(pointXml('trkpt', p, '      '));
      out.push('    </trkseg>');
    }
    out.push('  </trk>');
  }
  out.push('</gpx>', '');
  return out.join('\n');
}

const coord = (p: GeoPoint) => (p.ele !== undefined ? [round(p.lon, 7), round(p.lat, 7), round(p.ele, 1)] : [round(p.lon, 7), round(p.lat, 7)]);
const round = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d;

/**
 * GeoJSON. Tracks with several segments become MultiLineStrings. Point times go in
 * `coordinateProperties.times`, as other tools (e.g. togeojson) write them.
 */
export function toGeoJson(items: WithPoints[], tagList: Tag[]): string {
  const tags = new Map(tagList.map((t) => [t.id, t]));
  const features = items.flatMap(({ obj, segments }): object[] => {
    const properties: Record<string, unknown> = { name: obj.name, type: obj.type, color: obj.color, tags: tagNames(obj, tags) };
    if (obj.notes) properties.notes = obj.notes;
    if (!isPath(obj)) {
      if (obj.time !== undefined) properties.time = iso(obj.time);
      return [{ type: 'Feature', properties, geometry: { type: 'Point', coordinates: coord(obj) } }];
    }
    if (!segments) return [];
    const timed = segments.some((s) => s.some((p) => p.time !== undefined));
    const times = (s: GeoPoint[]) => s.map((p) => (p.time !== undefined ? iso(p.time) : null));
    if (timed) properties.coordinateProperties = { times: segments.length === 1 ? times(segments[0]) : segments.map(times) };
    const geometry =
      segments.length === 1
        ? { type: 'LineString', coordinates: segments[0].map(coord) }
        : { type: 'MultiLineString', coordinates: segments.map((s) => s.map(coord)) };
    return [{ type: 'Feature', properties, geometry }];
  });
  return JSON.stringify({ type: 'FeatureCollection', features });
}
