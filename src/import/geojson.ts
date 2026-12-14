import type { GeoPoint, NewMapObject } from '../model/types';
import type { Importer, ImportResult } from './importers';
import { hasExtension } from './fileUtils';

/**
 * GeoJSON. Points become waypoints, lines become tracks (or routes, if a feature says it's one).
 * Recognizes common property names from other apps: name/title, notes/description/desc, color,
 * tags (a list of names) or folder, and point times in coordinateProperties.times or coordTimes.
 */
type Json = Record<string, unknown>;

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

function point(c: unknown, time?: unknown): GeoPoint | null {
  if (!Array.isArray(c)) return null;
  const [lon, lat, ele] = c as number[];
  if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const p: GeoPoint = { lat, lon };
  if (typeof ele === 'number' && Number.isFinite(ele)) p.ele = ele;
  const t = typeof time === 'string' ? Date.parse(time) : typeof time === 'number' ? time : NaN;
  if (Number.isFinite(t)) p.time = t;
  return p;
}

function line(coords: unknown, times: unknown): GeoPoint[] {
  if (!Array.isArray(coords)) return [];
  const ts = Array.isArray(times) ? times : [];
  return coords.map((c, i) => point(c, ts[i])).filter((p): p is GeoPoint => p !== null);
}

export function parseGeoJson(json: string, fallbackName = 'Untitled'): ImportResult {
  let data: Json;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error("this isn't a valid GeoJSON file");
  }
  const features: Json[] =
    data?.type === 'FeatureCollection' && Array.isArray(data.features)
      ? (data.features as Json[])
      : data?.type === 'Feature'
        ? [data]
        : data && typeof data.type === 'string' && 'coordinates' in data
          ? [{ type: 'Feature', properties: {}, geometry: data }]
          : [];
  if (features.length === 0 && data?.type !== 'FeatureCollection') throw new Error("this isn't a valid GeoJSON file");

  const objects: NewMapObject[] = [];
  let areas = 0, invalid = 0;
  features.forEach((f, i) => {
    const props = (f.properties ?? {}) as Json;
    const geom = f.geometry as Json | null;
    if (!geom) return;
    const name = str(props.name) ?? str(props.title) ?? `${fallbackName} ${i + 1}`;
    const notes = str(props.notes) ?? str(props.description) ?? str(props.desc);
    const color = typeof props.color === 'string' && /^#[0-9a-f]{6}$/i.test(props.color) ? props.color.toLowerCase() : undefined;
    const tagNames = Array.isArray(props.tags) ? props.tags.map(str).filter((t): t is string => !!t) : str(props.folder) ? [str(props.folder)!] : [];
    const base = { name, ...(notes ? { notes } : {}), ...(color ? { color } : {}), ...(tagNames.length ? { tagNames } : {}) };
    const cp = props.coordinateProperties as Json | undefined;
    const times = cp?.times ?? props.coordTimes ?? props.times;

    switch (geom.type) {
      case 'Point': {
        const p = point(geom.coordinates, props.time);
        if (p) objects.push({ type: 'waypoint', ...base, ...p });
        else invalid++;
        break;
      }
      case 'LineString':
      case 'MultiLineString': {
        const parts = (geom.type === 'LineString' ? [geom.coordinates] : (geom.coordinates as unknown[])) as unknown[];
        const partTimes = geom.type === 'LineString' ? [times] : Array.isArray(times) && Array.isArray(times[0]) ? times : [];
        const segments = parts.map((c, k) => line(c, (partTimes as unknown[])[k])).filter((s) => s.length > 0);
        if (!segments.length) {
          invalid++;
          break;
        }
        const type = props.type === 'route' ? 'route' : 'track';
        objects.push({ type, ...base, segments: type === 'route' ? [segments.flat()] : segments });
        break;
      }
      case 'Polygon':
      case 'MultiPolygon':
        areas++;
        break;
    }
  });
  const warnings: string[] = [];
  if (areas) warnings.push(`skipped ${areas} area${areas === 1 ? '' : 's'} (areas aren't supported yet)`);
  if (invalid) warnings.push(`skipped ${invalid} feature${invalid === 1 ? '' : 's'} with invalid coordinates`);
  return { objects, warnings: warnings.length ? warnings : undefined };
}

export const geoJsonImporter: Importer = {
  label: 'GeoJSON',
  extensions: ['.geojson', '.json'],
  accepts: (f) => hasExtension(f, '.geojson', '.json'),
  parse: async (f) => parseGeoJson(await f.text(), f.name.replace(/\.(geo)?json$/i, '')),
};
