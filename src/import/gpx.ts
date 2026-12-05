import type { GeoPoint, NewMapObject } from '../model/types';
import type { Importer, ImportResult } from './importers';
import { hasExtension } from './fileUtils';

const child = (el: Element, name: string) => {
  for (const c of Array.from(el.children)) if (c.localName === name) return c;
  return undefined;
};
const text = (el: Element, name: string) => child(el, name)?.textContent?.trim() || undefined;
/** Descendants by local name, so namespaced and prefixed GPX files (e.g. <gpx:trk>) both work. */
function all(el: Element, name: string): Element[] {
  const out: Element[] = [];
  const walk = (e: Element) => {
    for (const c of Array.from(e.children)) {
      if (c.localName === name) out.push(c);
      else walk(c);
    }
  };
  walk(el);
  return out;
}

function parsePoint(el: Element): GeoPoint | null {
  const lat = parseFloat(el.getAttribute('lat') ?? '');
  const lon = parseFloat(el.getAttribute('lon') ?? '');
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const p: GeoPoint = { lat, lon };
  const ele = parseFloat(text(el, 'ele') ?? '');
  if (Number.isFinite(ele)) p.ele = ele;
  const time = Date.parse(text(el, 'time') ?? '');
  if (Number.isFinite(time)) p.time = time;
  return p;
}

const points = (els: Element[]) => els.map(parsePoint).filter((p): p is GeoPoint => p !== null);

export function parseGpx(xml: string, fallbackName = 'Untitled'): ImportResult {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const root = doc.documentElement;
  if (root.getElementsByTagName('parsererror').length || root.localName !== 'gpx') {
    throw new Error("this isn't a valid GPX file");
  }

  const metaName = (() => {
    const meta = child(root, 'metadata');
    return meta ? text(meta, 'name') : undefined;
  })();
  const objects: NewMapObject[] = [];
  const warnings: string[] = [];

  const trks = all(root, 'trk');
  trks.forEach((trk, i) => {
    const segments = all(trk, 'trkseg')
      .map((s) => points(all(s, 'trkpt')))
      .filter((s) => s.length > 0);
    if (segments.length === 0) return;
    objects.push({
      type: 'track',
      name: text(trk, 'name') ?? metaName ?? (trks.length > 1 ? `${fallbackName} ${i + 1}` : fallbackName),
      notes: text(trk, 'desc') ?? text(trk, 'cmt'),
      segments,
    });
  });

  const rtes = all(root, 'rte');
  rtes.forEach((rte, i) => {
    const pts = points(all(rte, 'rtept'));
    if (pts.length === 0) return;
    objects.push({
      type: 'route',
      name: text(rte, 'name') ?? (rtes.length > 1 ? `${fallbackName} route ${i + 1}` : `${fallbackName} route`),
      notes: text(rte, 'desc') ?? text(rte, 'cmt'),
      segments: [pts],
    });
  });

  all(root, 'wpt').forEach((wpt, i) => {
    const p = parsePoint(wpt);
    if (!p) return warnings.push(`skipped a waypoint with invalid coordinates`);
    objects.push({
      type: 'waypoint',
      name: text(wpt, 'name') ?? `Waypoint ${i + 1}`,
      notes: text(wpt, 'desc') ?? text(wpt, 'cmt'),
      ...p,
    });
  });

  return { objects, warnings: warnings.length ? [...new Set(warnings)] : undefined };
}

export const gpxImporter: Importer = {
  label: 'GPX',
  extensions: ['.gpx'],
  accepts: (f) => hasExtension(f, '.gpx'),
  parse: async (f) => parseGpx(await f.text(), f.name.replace(/\.gpx$/i, '')),
};
