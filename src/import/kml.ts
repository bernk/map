import type { GeoPoint, NewMapObject } from '../model/types';
import type { Importer, ImportResult } from './importers';
import { hasExtension } from './fileUtils';

/**
 * KML (Google Earth, and exports from apps like Gaia GPS and CalTopo). Placemarks with a Point become
 * waypoints; LineStrings and gx:Tracks become tracks (routes if they have no times and are in a folder
 * or placemark marked as a route). Each enclosing <Folder>'s name becomes a tag.
 */
const kids = (el: Element, name: string) => Array.from(el.children).filter((c) => c.localName === name);
const kid = (el: Element, name: string) => Array.from(el.children).find((c) => c.localName === name);
const text = (el: Element, name: string) => kid(el, name)?.textContent?.trim() || undefined;

/** Descendants by local name, whatever their namespace or prefix (e.g. <gx:Track>). */
function descendants(el: Element | Document, name: string): Element[] {
  const out: Element[] = [];
  for (const e of Array.from(el.getElementsByTagName('*'))) if (e.localName === name) out.push(e);
  return out;
}

/** "lon,lat[,alt] lon,lat[,alt] …" */
function parseCoordinates(s: string | null | undefined): GeoPoint[] {
  const out: GeoPoint[] = [];
  for (const tuple of (s ?? '').trim().split(/\s+/)) {
    if (!tuple) continue;
    const [lon, lat, alt] = tuple.split(',').map(Number);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    const p: GeoPoint = { lat, lon };
    if (Number.isFinite(alt) && alt !== 0) p.ele = alt;
    out.push(p);
  }
  return out;
}

/** gx:Track: <when> times paired with <gx:coord> "lon lat alt" entries. */
function parseGxTrack(track: Element): GeoPoint[] {
  const whens = kids(track, 'when').map((w) => Date.parse(w.textContent ?? ''));
  const coords = kids(track, 'coord');
  const out: GeoPoint[] = [];
  coords.forEach((c, i) => {
    const [lon, lat, alt] = (c.textContent ?? '').trim().split(/\s+/).map(Number);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    const p: GeoPoint = { lat, lon };
    if (Number.isFinite(alt)) p.ele = alt;
    if (Number.isFinite(whens[i])) p.time = whens[i];
    out.push(p);
  });
  return out;
}

/** Names of the <Folder>s enclosing an element, outermost first. */
function folders(el: Element): string[] {
  const out: string[] = [];
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (p.localName === 'Folder') {
      const name = text(p, 'name');
      if (name) out.unshift(name);
    }
  }
  return out;
}

function kmlColor(placemark: Element, doc: Document): string | undefined {
  // KML colors are aabbggrr. Look in an inline style, or the shared style the placemark points to.
  let raw: string | undefined = descendants(placemark, 'color')[0]?.textContent?.trim();
  if (!raw) {
    const url = text(placemark, 'styleUrl')?.replace(/^#/, '');
    const style = url ? descendants(doc, 'Style').find((s) => s.getAttribute('id') === url) : undefined;
    if (style) raw = descendants(style, 'color')[0]?.textContent?.trim();
  }
  if (!raw || !/^[0-9a-f]{8}$/i.test(raw)) return undefined;
  return `#${raw.slice(6, 8)}${raw.slice(4, 6)}${raw.slice(2, 4)}`.toLowerCase();
}

export function parseKml(xml: string, fallbackName = 'Untitled'): ImportResult {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const root = doc.documentElement;
  if (root.getElementsByTagName('parsererror').length || root.localName !== 'kml') throw new Error("this isn't a valid KML file");
  const objects: NewMapObject[] = [];
  const warnings: string[] = [];
  let areas = 0;

  descendants(root, 'Placemark').forEach((pm, i) => {
    const name = text(pm, 'name') ?? `${fallbackName} ${i + 1}`;
    const notes = text(pm, 'description');
    const tagNames = folders(pm);
    const color = kmlColor(pm, doc);
    const base = { name, ...(notes ? { notes } : {}), ...(tagNames.length ? { tagNames } : {}), ...(color ? { color } : {}) };

    const segments: GeoPoint[][] = [];
    for (const ls of descendants(pm, 'LineString')) {
      const pts = parseCoordinates(text(ls, 'coordinates'));
      if (pts.length) segments.push(pts);
    }
    for (const tr of descendants(pm, 'Track')) {
      const pts = parseGxTrack(tr);
      if (pts.length) segments.push(pts);
    }
    if (segments.length) {
      const timed = segments.some((s) => s.some((p) => p.time !== undefined));
      const routeHint = /route/i.test(`${text(pm, 'styleUrl') ?? ''} ${folders(pm).join(' ')}`);
      objects.push({ type: !timed && routeHint ? 'route' : 'track', ...base, segments });
      return;
    }
    const point = descendants(pm, 'Point')[0];
    if (point) {
      const [p] = parseCoordinates(text(point, 'coordinates'));
      if (p) {
        const when = Date.parse(descendants(pm, 'when')[0]?.textContent ?? '');
        objects.push({ type: 'waypoint', ...base, ...p, ...(Number.isFinite(when) ? { time: when } : {}) });
      } else warnings.push('skipped a placemark with invalid coordinates');
      return;
    }
    if (descendants(pm, 'Polygon').length) areas++;
  });
  if (areas) warnings.push(`skipped ${areas} area${areas === 1 ? '' : 's'} (areas aren't supported yet)`);
  return { objects, warnings: warnings.length ? [...new Set(warnings)] : undefined };
}

export const kmlImporter: Importer = {
  label: 'KML',
  extensions: ['.kml'],
  accepts: (f) => hasExtension(f, '.kml'),
  parse: async (f) => parseKml(await f.text(), f.name.replace(/\.kml$/i, '')),
};
